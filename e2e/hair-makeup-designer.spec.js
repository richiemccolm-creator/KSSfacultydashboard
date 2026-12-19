import { test, expect } from "@playwright/test";

const app = "/toolkit/hair-makeup-designer/";

test("the introduction opens from My folios on a phone without downloading the video first", async ({ page }) => {
  const videos = [];
  page.on("request", request => request.url().endsWith(".mp4") && videos.push(request.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(app);
  await page.getByRole("button", { name: "My folios", exact: true }).click();
  await page.getByRole("button", { name: /^Watch the introduction/ }).click();
  const intro = page.getByRole("dialog", { name: "Introduction to Hair & Make-up Designer" });
  await expect(intro.getByRole("button", { name: "Play the introduction" })).toBeVisible();
  expect(videos).toEqual([]);
  const src = await intro.locator("video").evaluate(video => video.src);
  expect((await page.request.head(src)).ok()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(intro).toHaveCount(0);
});
