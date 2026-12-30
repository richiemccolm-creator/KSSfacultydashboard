import { test, expect } from "@playwright/test";

// Only synthetic sessions and local storage. No real provider or Supabase requests.
test("Podcast Studio keeps the player mounted and separates personal records", async ({
  page,
  baseURL,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (["/config.js", "/allowlist-check.js"].includes(url.pathname))
      return route.fulfill({ contentType: "text/javascript", body: "" });
    if (url.pathname === "/supabase-init.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: `(()=>{
 const id=new URLSearchParams(location.search).get('account')||'head'
 const user={id,email:id+'@example.invalid'}
 window.checkAllowlist=async()=>({allowed:true,canManageSchool:id==='head',isFacultyHead:id==='head'})
 const empty=new Proxy(()=>empty,{get(t,k){return k==='then'?resolve=>resolve({data:[]}):empty}})
 window.supabase={auth:{getSession:async()=>({data:{session:{user}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>empty},channel:()=>empty,rpc:()=>empty,from(table){
 if(!table.startsWith('podcast_'))return empty
 const key=table==='podcast_personal'?id:'catalogue'
 const rows=()=>JSON.parse(localStorage.getItem(key)||'{}')
 return {select:()=>table==='podcast_catalogue'?{data:Object.values(rows())}:{eq:(_,owner)=>({data:owner===id?Object.values(rows()):[]})},upsert:async row=>{
 if(row.owner_id&&row.owner_id!==id)return {error:true}
 const old=rows()[row.episode_id]
 if(old&&old.record.revision!==row.record.previous)return {error:{message:'podcast_revision_conflict'}}
 localStorage.setItem(key,JSON.stringify({...rows(),[row.episode_id||row.id]:row}));return {error:false}
 }}
 }}
 })()`,
      });
    return route.continue();
  });
  const studio = page.locator("#embed-podcasts"),
    dock = page.locator("#podcast-dock");
  const url = "/faculty-hub.html?panel=embed-podcasts";
  await page.goto("/faculty-hub.html?panel=home", {
    waitUntil: "domcontentloaded",
  });
  const widget = page.locator("#home-podcasts");
  // All external image hosts are blocked by this test.
  const loaded = (images) =>
    images.evaluateAll(
      (nodes) => nodes.filter((img) => img.naturalWidth > 0).length,
    );
  await expect.poll(() => loaded(widget.locator("img"))).toBe(1);
  await widget.locator(".pod-next").click();
  await widget.locator(".pod-open").click();
  await expect(studio.locator("h1")).toHaveText("Powering Up Pedagogy");
  await studio.locator("[data-id=studio-1]").click();
  await expect(studio.locator(".row")).toHaveCount(10);
  await expect.poll(() => loaded(studio.locator(".row img"))).toBe(10);
  await expect.poll(() => loaded(studio.locator("main img"))).toBe(1);
  const reflection = studio.locator("[name=reflection]");
  await reflection.fill("Test reflection A");
  await studio.locator("[name=minutes]").fill("12");
  await expect(studio.locator("#state")).toHaveText("Draft saved");
  // Simulate a second device saving a new revision to the shared test store.
  const remoteSave = (impact) =>
    page.evaluate((value) => {
      const rows = JSON.parse(localStorage.getItem("head"));
      const record = rows["studio-1"].record;
      record.revision = crypto.randomUUID();
      record.draft.impact = value;
      localStorage.setItem("head", JSON.stringify(rows));
    }, impact);
  await remoteSave("First review");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const impact = studio.locator("[name=impact]");
  await expect(impact).toHaveValue("First review");
  await remoteSave("Newer review");
  await impact.fill("Older review");
  await expect(studio.locator("#state")).toContainText("Newer version");
  await expect(impact).toHaveValue("Older review");
  page.once("dialog", (dialog) => dialog.accept());
  await studio.locator("#latest").click();
  await expect(impact).toHaveValue("Newer review");
  await studio.locator("#copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "Test reflection A",
  );
  await studio.locator("#open").click();
  const frame = await dock.locator("iframe").elementHandle();
  await page.evaluate(() => window.showPanel("home"));
  await expect(dock.getByText("Publisher", { exact: false })).toBeVisible();
  await dock.locator("#reload").click();
  expect(await frame.evaluate((el) => el.isConnected)).toBe(false);
  const retry = await dock.locator("iframe").elementHandle();
  await dock.locator("#return").click();
  expect(await retry.evaluate((el) => el.isConnected)).toBe(true);
  await studio.locator("[data-id=studio-2]").click();
  await expect(reflection).toHaveValue("");
  await studio.locator("#open").click();
  await expect(dock.locator("iframe")).toHaveAttribute(
    "title",
    /Apple Podcasts/,
  );
  await dock.locator("#close").click();
  await studio.locator("#manage").click();
  await studio.locator("dialog form button").click();
  await expect(studio.locator("#preview button")).toBeVisible();
  await studio.locator("dialog [name=archived]").check();
  await expect(studio.locator("#preview button")).toHaveCount(0);
  await studio.locator("dialog form button").click();
  await studio.locator("#preview button").click();
  await expect(studio.locator(".row")).toHaveCount(9);
  await page.goto(url + "&account=teacher", { waitUntil: "domcontentloaded" });
  await expect(reflection).toHaveValue("");
  await expect(studio.locator("#manage")).toHaveCount(0);
  await expect(studio.locator(".row")).toHaveCount(9);
  await reflection.fill("Test reflection B");
  await expect(studio.locator("#state")).toHaveText("Draft saved");
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await expect(reflection).toHaveValue("Test reflection A");
  await page.setViewportSize({ width: 390, height: 844 });
  await studio.locator("[data-page=cpd]").click();
  await expect(reflection).toBeVisible();
});
