import { test, expect } from "@playwright/test";

const app = "/toolkit/costume-designer/";
const collections = ["Three-piece suits", "Police", "Army", "Doctors & nurses", "Pirates"];

test("the Lookbook offers six editable costumes per new collection on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(app);
  await page.getByRole("button", { name: "Lookbook", exact: true }).first().click();
  const gallery = page.getByRole("dialog", { name: "Costume lookbook" });
  for (const name of collections) {
    await gallery.getByLabel("Collection", { exact: true }).selectOption(name);
    const designs = gallery.locator(".book-grid button");
    await expect(designs).toHaveCount(6);
    await expect(designs.first()).toHaveAttribute("aria-pressed", "true");
    await expect(gallery.locator(".fit-edit h3")).toHaveText(await designs.first().locator("strong").innerText());
  }
  await gallery.getByRole("button", { name: /Pirate captain/ }).click();
  await gallery.getByRole("button", { name: "Create new idea" }).click();
  await page.getByRole("button", { name: "Open colours and layers" }).click();
  await expect(page.locator(".layer__name").getByText("Ruffled pirate shirt", { exact: true })).toBeVisible();
});

test("the jacket collar stays behind the neck and each front can change independently", async ({ page }) => {
  await page.goto(app);
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const layer = name => page.locator(".layer__main").getByText(name, { exact: true });
  const option = (group, name) => page.getByRole("group", { name: group }).getByRole("button", { name, exact: true });
  await button("Lookbook").click();
  await button("Three-piece suits").click();
  await page.locator(".book-grid").getByRole("button", { name: /Midnight blue/ }).click();
  await button("Create new idea").click();
  for (const name of ["Shirt", "Waistcoat", "Suit jacket", "Tailored trousers"]) {
    await expect(layer(name)).toHaveCount(1);
  }

  const figure = page.locator(".studio__canvas");
  const lapel = figure.locator('[data-region="lapels"]').first();
  const jacketId = await lapel.getAttribute("data-layer");
  const jacketCollar = figure.locator(`[data-layer="${jacketId}"][data-region="collar"]`);
  const openLapel = await lapel.getAttribute("d");
  await expect(jacketCollar).toHaveCount(0);
  await layer("Suit jacket").click();
  await expect(option("Jacket front", "Open")).toHaveAttribute("aria-pressed", "true");
  await option("Jacket front", "Closed").click();
  await expect(lapel).not.toHaveAttribute("d", openLapel);
  await expect(jacketCollar).toHaveCount(0);
  await page.getByRole("tab", { name: "Back", exact: true }).click();
  await expect(jacketCollar).toHaveCount(1);
  await page.getByRole("tab", { name: "Front", exact: true }).click();

  await layer("Shirt").click();
  const collar = figure.locator('[data-region="collar"]');
  const paths = new Set();
  for (const style of ["Buttoned", "Open", "Wide open"]) {
    await option("Shirt collar", style).click();
    await expect(option("Shirt collar", style)).toHaveAttribute("aria-pressed", "true");
    paths.add(await collar.getAttribute("d"));
  }
  expect(paths.size).toBe(3);
  await layer("Suit jacket").click();
  await expect(option("Jacket front", "Closed")).toHaveAttribute("aria-pressed", "true");
  await option("Jacket front", "Open").click();
  await expect(lapel).toHaveAttribute("d", openLapel);
});

test("the introduction opens from the Cast page without downloading the video first", async ({ page }) => {
  const videos = [];
  page.on("request", request => request.url().endsWith(".mp4") && videos.push(request.url()));
  await page.goto(app);
  await page.getByRole("button", { name: "Watch the introduction", exact: true }).click();
  const intro = page.getByRole("dialog", { name: "Introduction to Costume Designer" });
  await expect(intro.getByRole("button", { name: "Play the introduction" })).toBeVisible();
  expect(videos).toEqual([]);
  const src = await intro.locator("video").evaluate(video => video.src);
  expect((await page.request.head(src)).ok()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(intro).toHaveCount(0);
});
