import { test, expect } from "@playwright/test";

const app = "/toolkit/props-designer/";

test("the introduction opens from the Production page without downloading the video first", async ({ page }) => {
  const videos = [];
  page.on("request", request => request.url().endsWith(".mp4") && videos.push(request.url()));
  await page.goto(app);
  await page.getByRole("button", { name: "Watch the introduction", exact: true }).click();
  const intro = page.getByRole("dialog", { name: "Introduction to Props Designer" });
  await expect(intro.getByRole("button", { name: "Play the introduction" })).toBeVisible();
  expect(videos).toEqual([]);
  const src = await intro.locator("video").evaluate(video => video.src);
  expect((await page.request.head(src)).ok()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(intro).toHaveCount(0);
});

test("notes on the design drawings stay inside the folio page", async ({ page }) => {
  await page.goto(app);
  await page.getByRole("tab", { name: "Folio", exact: true }).click();
  for (const spread of ["20", "22", "24"]) {
    await page.getByRole("slider", { name: "Go to page" }).fill(spread);
    const notes = page.locator(".fdesign [data-note] text:first-of-type");
    await expect(notes.first()).toBeVisible();
    const boxes = await notes.evaluateAll(list => list.map(text => {
      const box = text.getBBox();
      return { left: box.x, right: box.x + box.width };
    }));
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(840);
    }
  }
});
