/* global innerHeight, getComputedStyle, visualViewport, Event */
import { URL } from "node:url";
import { test, expect } from "@playwright/test";

// Exercise the real Hub markup and dialog code without signing in or sending
// requests to account services. Run in WebKit as well as Chromium: Safari
// used to give these dialog bodies just their padding (18px).
test.use({ hasTouch: true, reducedMotion: "reduce" });

test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    if (/\/(?:config|supabase-init|allowlist-check|auth-guard|fh-access|[^/]+-service)\.js$/.test(url.pathname)) {
      return route.fulfill({ contentType: "application/javascript", body: "" });
    }
    return route.continue();
  });
  await page.clock.setFixedTime(new Date(2027, 0, 11, 9, 10));
  await page.goto("/faculty_head_hub.html");
});

async function visibleHeight(locator) {
  return locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    let top = Math.max(0, r.top);
    let bottom = Math.min(innerHeight, r.bottom);
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === "visible") continue;
      const bounds = p.getBoundingClientRect();
      top = Math.max(top, bounds.top);
      bottom = Math.min(bottom, bounds.bottom);
    }
    return bottom - top;
  });
}

test("Tools and briefing remain usable across iPad rotation and a short window", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1052 });
  await page.locator("#dbToolsOpen").tap();
  const dialog = page.locator("#dbDialog");
  await expect.poll(() => visibleHeight(dialog.locator(".db-tools"))).toBeGreaterThan(260);
  await dialog.getByRole("button", { name: /Weekly briefing/ }).tap();
  const editor = dialog.getByRole("textbox", { name: "Briefing text" });
  await expect.poll(() => visibleHeight(editor)).toBeGreaterThan(250);
  const text = "Update for the week\n".repeat(70) + "Last item";
  await editor.fill(text);
  await dialog.locator('[data-week="1"]').tap();
  await dialog.locator('[data-week="0"]').tap();
  await expect(editor).toHaveValue(text);
  for (const size of [{ width: 1180, height: 710 }, { width: 1024, height: 384 }, { width: 390, height: 640 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => visibleHeight(editor)).toBeGreaterThan(95);
    await expect(dialog.locator("[data-draft]")).toBeInViewport({ ratio: 0.99 });
    await expect(dialog.locator("[data-copy]")).toBeInViewport({ ratio: 0.99 });
    await expect(dialog.locator("[data-close]")).toBeInViewport({ ratio: 0.99 });
    await expect(editor).toHaveValue(text);
  }
  await dialog.locator("[data-close]").tap();
  await expect(dialog).toBeHidden();
});

test("the iPad keyboard leaves the briefing, save and close controls within reach", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.locator("#dbToolsOpen").tap();
  const dialog = page.locator("#dbDialog");
  await dialog.getByRole("button", { name: /Weekly briefing/ }).tap();
  const editor = dialog.getByRole("textbox", { name: "Briefing text" });
  await editor.fill("First line\n" + "Meeting update\n".repeat(55) + "Final point");
  const full = await visibleHeight(editor);

  // iPad Safari keeps the layout at 820px and pans the visible 398px
  // above the keyboard. Playwright doesn't provide a software keyboard.
  await page.evaluate(() => {
    Object.defineProperties(visualViewport, {
      height: { value: 398, configurable: true },
      offsetTop: { value: 236, configurable: true }
    });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  const bounds = await dialog.boundingBox();
  expect(bounds.y).toBeGreaterThanOrEqual(236);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(236 + 398);
  await expect.poll(() => visibleHeight(editor)).toBeGreaterThan(120);
  for (const button of ["[data-draft]", "[data-close]", "[data-copy]"]) {
    expect(await visibleHeight(dialog.locator(button))).toBeGreaterThanOrEqual(44);
  }
  await editor.press("End");
  await editor.pressSequentially(" edited");
  await page.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await expect.poll(() => visibleHeight(editor)).toBeCloseTo(full, 0);
  await expect(editor).toHaveValue(/Final point edited$/);
});

test("iPad search results and other scrolling tools have room for their content", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.locator("#dbSearch").tap();
  await expect.poll(() => visibleHeight(page.locator("#dbOptions"))).toBeGreaterThan(100);
  await page.keyboard.press("Escape");
  await page.locator("#dbCoverOpen").tap();
  await expect.poll(() => visibleHeight(page.locator("#dbDialog .db-dlg-body"))).toBeGreaterThan(90);
});
