import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

// Made-up account and data, with a deliberately slow database. Nothing real is contacted.
const OLD = process.env.HUB_OLD_HTML; // optional: another copy of the page, to compare timings
const stub = (role) => `(()=>{
 const id=new URLSearchParams(location.search).get('account')||'a';
 const user={id,email:id+'@example.invalid'};
 window.__reads={};
 const wait=(ms,v)=>new Promise(r=>setTimeout(()=>r(v),ms));
 window.checkAllowlist=()=>wait(2500,{allowed:true,isAdmin:${role === "head"},role:'${role}',canManageSchool:${role === "head"}});
 const pad=n=>String(n).padStart(2,'0'), d=new Date(Date.now()+3*864e5);
 const soon=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
 const rows={announcements:[{id:'n1',title:'Prelim rooms '+id,body:'Check the list',status:'published',created_at:new Date().toISOString()}],
  shared_calendar_events:[{id:'e1',title:'Faculty meeting test',date:soon,category:'meeting'}]};
 function query(table){
  let type='',single=false;
  const q=new Proxy(()=>{}, {get(_,k){
   if(k==='then') return (ok,no)=>{const key=table+(type?':'+type:'');window.__reads[key]=(window.__reads[key]||0)+1;
     return wait(800,{data:single?(type==='teacherTasksV1'?{data:{tasks:[{id:'t1',title:'Order costume rails',status:'todo'}]}}:null):(rows[table]||[]),error:null}).then(ok,no)};
   if(k==='catch') return ()=>q;
   return (...a)=>{if(k==='eq'&&a[0]==='data_type')type=a[1];if(/ingle$/.test(k))single=true;return q};
  }});return q}
 const nothing=new Proxy(()=>nothing,{get:(_,k)=>k==='then'?undefined:nothing});
 window.supabase={auth:{getSession:async()=>({data:{session:{user}}}),getUser:async()=>({data:{user}}),signOut:async()=>({}),
  onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},channel:()=>nothing,removeChannel(){},rpc:()=>query('rpc'),from:query};
})()`;

async function open(page, baseURL, role = "teacher", html = "") {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (["/config.js", "/allowlist-check.js"].includes(url.pathname))
      return route.fulfill({ contentType: "text/javascript", body: "" });
    if (url.pathname === "/supabase-init.js")
      return route.fulfill({ contentType: "text/javascript", body: stub(role) });
    if (html && url.pathname.startsWith("/faculty-hub"))
      return route.fulfill({ contentType: "text/html", body: html });
    return route.continue();
  });
  return errors;
}
test("Home shows without waiting for a slow sign-in check, and reads once", async ({ page, baseURL }) => {
  const errors = await open(page, baseURL);
  await page.goto("/faculty-hub.html");
  const t = {};
  for (const [k, sel, text] of [["calendar", "#homeUpcomingEvents", "Faculty meeting test"], ["announcements", "#homeSuperAnnouncement", "Prelim rooms a"], ["tasks", "#homeTaskListScroll", "Order costume rails"]]) {
    await expect(page.locator(sel)).toContainText(text);
    t[k] = Math.round(await page.evaluate(() => performance.now()));
  }
  expect(await page.evaluate(() => window.__authReady)).toBe(false);
  await page.waitForTimeout(4500);
  const reads = await page.evaluate(() => window.__reads);
  console.log("NEW first open", t, reads);
  expect(reads.announcements).toBe(1);
  expect(reads["pupil_data:plannerTimetable"]).toBe(1);
  await expect(page.locator("#admin-console-link")).toBeHidden();

  // A refresh draws the last view before any database read has come back.
  await page.reload();
  await expect(page.locator("#homeSuperAnnouncement")).toContainText("Prelim rooms a");
  await expect(page.locator("#homeUpcomingEvents")).toContainText("Faculty meeting test");
  console.log("NEW refresh", await page.evaluate(() => Math.round(performance.now())));

  // Someone else signing in on this tab never sees the previous person's view.
  await page.goto("/faculty-hub.html?account=b", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#homeSuperAnnouncement")).toContainText("Prelim rooms");
  await expect(page.locator("#homeSuperAnnouncement")).toContainText("Prelim rooms b");
  expect(errors).toEqual([]);
});

test("Faculty head links appear once the role is known", async ({ page, baseURL }) => {
  const errors = await open(page, baseURL, "head");
  await page.goto("/faculty-hub.html");
  await expect.poll(() => page.locator("#admin-console-link").evaluate((e) => e.style.display)).toBe("flex");
  expect(errors).toEqual([]);
});

test("compare with the old page", async ({ page, baseURL }) => {
  test.skip(!OLD, "needs HUB_OLD_HTML");
  await open(page, baseURL, "teacher", readFileSync(OLD, "utf8"));
  for (const run of ["first open", "refresh"]) {
    await (run === "refresh" ? page.reload() : page.goto("/faculty-hub.html"));
    await expect(page.locator("#homeSuperAnnouncement")).toContainText("Prelim rooms", { timeout: 15000 });
    const t = await page.evaluate(() => Math.round(performance.now()));
    await page.waitForTimeout(4500);
    console.log("OLD", run, t, await page.evaluate(() => window.__reads));
  }
});
