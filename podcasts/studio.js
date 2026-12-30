import { provider, safe } from "./urls.js";
import { edit } from "./editor.js";
const panel = document.querySelector("#embed-podcasts"),
  dock = document.querySelector("#podcast-dock");
const root = panel.attachShadow({ mode: "open" }),
  bar = dock.attachShadow({ mode: "open" });
const css = '<link rel="stylesheet" href="podcasts/studio.css">';
const $ = (selector) => root.querySelector(selector);
export const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
// Match by publisher URL so edits to a cover always take precedence.
const bundledCovers = new Map();
export function art(e) {
  const source = safe(e.art, true);
  const local = bundledCovers.get(source);
  return `<img referrerpolicy="no-referrer" alt="" src="${esc(local || source)}" data-cover-source="${esc(source)}">`;
}
function recoverCover(event) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.dataset.coverSource)
    return;
  if (image.src !== image.dataset.coverSource) {
    image.src = image.dataset.coverSource;
  } else {
    // Keep the adjacent episode title visible without a broken-image icon.
    image.remove();
  }
}
const link = (e) =>
  `<a href="${esc(safe(e.source))}" target="_blank" rel="noopener noreferrer">Publisher ↗</a>`;
const paths = {
  play: "M6 4v16l14-8z",
  library: "M4 4v16M9 4v16M14 4l6 16",
  note: "M5 3h14v18H5zM9 8h6M9 12h6M9 16h3",
  bookmark: "M6 4h12v17l-6-4-6 4z",
  close: "M5 5l14 14M19 5L5 19",
  search: "M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M16 15l5 6",
};
const icon = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${k === "play" ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[k]}"/></svg>`;
const tabs = ["Overview", "Key Takeaways", "Reflection Questions", "Quiz"];
const fields = {
  title: "Activity title",
  show: "Provider / podcast",
  date: "Date",
  minutes: "Time spent (minutes)",
  type: "Type of professional learning",
  focus: "Professional learning focus",
  synopsis: "Synopsis",
  reflection: "What have I learned?",
  application: "How might I use this in my classroom?",
  impact: "What difference has this made, or how will I evaluate the impact?",
  standards: "Professional standards (optional)",
};
let db,
  uid,
  head,
  episodes = [],
  current,
  playing,
  tab = 0,
  started = false,
  timeout;
const personal = new Map(),
  pending = new Map(),
  states = new Map();
function size() {
  const style = document.body.style;
  style.setProperty("--studio-dock", dock.offsetHeight + "px");
  style.setProperty(
    "--studio-offset",
    document.querySelector(".topbar").offsetHeight + "px",
  );
}
const resize = new ResizeObserver(size);
resize.observe(dock);
resize.observe(document.querySelector(".topbar"));
function record(e) {
  if (!personal.has(e.id)) personal.set(e.id, {});
  return personal.get(e.id);
}
const conflict = "Newer version on another device. Your changes are unsaved.";
const revisions = new Map();
let refreshSequence = 0;
function acceptRow({ episode_id: id, record: row }) {
  const { revision, previous, ...values } = row;
  revisions.set(id, revision);
  personal.set(id, values);
  states.delete(id);
}
async function refreshRecords() {
  if (!uid || !$(".studio") || !panel.classList.contains("active")) return;
  const owner = uid,
    sequence = ++refreshSequence;
  try {
    const { data, error } = await db
      .from("podcast_personal")
      .select("*")
      .eq("owner_id", owner);
    if (owner !== uid || sequence !== refreshSequence) return;
    if (error) throw error;
    for (const row of data) {
      const id = row.episode_id;
      if (
        pending.has(id) ||
        timers.has(id) ||
        ["Save failed", conflict].includes(states.get(id))
      )
        continue;
      if (personal.has(id) && revisions.get(id) === row.record.revision)
        continue;
      acceptRow(row);
      if (current?.id === id) {
        const form = $("form");
        const draft = record(current).draft;
        if (draft) {
          for (const [key, value] of Object.entries(draft)) {
            const input = form.elements.namedItem(key);
            if (input) input.value = value;
          }
          form.onchange();
        }
        $("#save").innerHTML =
          icon("bookmark") + (record(current).saved ? "Saved" : "Save");
        $("#save").setAttribute("aria-pressed", !!record(current).saved);
        $("#result").textContent = "";
        status();
      }
    }
    list();
    if ($("#sync")) $("#sync").textContent = "";
  } catch {
    if ($("#sync"))
      $("#sync").textContent =
        "Could not check other devices. Reconnect and reopen Studio.";
  }
}
function status() {
  if (!current || !$("#state")) return;
  $("#state").textContent =
    states.get(current.id) ||
    (record(current).draft ? "Draft saved" : "New draft");
  $("#retry").hidden = states.get(current.id) !== "Save failed";
  $("#latest").hidden = states.get(current.id) !== conflict;
}
const timers = new Map();
function schedule(e) {
  if (states.get(e.id) === conflict) return;
  clearTimeout(timers.get(e.id));
  states.set(e.id, "Saving…");
  status();
  timers.set(
    e.id,
    setTimeout(() => save(e), 450),
  );
}
function save(e) {
  clearTimeout(timers.get(e.id));
  timers.delete(e.id);
  if (!uid || states.get(e.id) === conflict) return;
  const id = e.id,
    owner_id = uid,
    data = structuredClone(record(e));
  states.set(id, "Saving…");
  status();
  // Serialize writes per episode so slower responses cannot overwrite newer drafts.
  const task = (pending.get(id) || Promise.resolve()).then(async () => {
    if (uid !== owner_id || states.get(id) === conflict) {
      if (pending.get(id) === task) pending.delete(id);
      return;
    }
    const revision = crypto.randomUUID();
    const previous = revisions.get(id) ?? null;
    try {
      const { error } = await db
        .from("podcast_personal")
        .upsert({
          owner_id,
          episode_id: id,
          record: { ...data, previous, revision },
        });
      if (error?.message === "podcast_revision_conflict") {
        clearTimeout(timers.get(id));
        timers.delete(id);
        states.set(id, conflict);
      } else {
        if (error) throw error;
        revisions.set(id, revision);
        ++refreshSequence;
      }
      if (
        states.get(id) !== conflict &&
        pending.get(id) === task &&
        !timers.has(id)
      )
        states.set(id, data.draft ? "Draft saved" : "Saved");
    } catch {
      if (pending.get(id) === task && !timers.has(id))
        states.set(id, "Save failed");
    }
    if (pending.get(id) === task) {
      pending.delete(id);
      status();
    }
  });
  pending.set(id, task);
}
function list() {
  const term = $("#search").value.toLowerCase().trim(),
    mode = $("#mode").value,
    category = $("#category").value;
  const items = episodes.filter(
    (e) =>
      !e.archived &&
      (!category || e.tags.includes(category)) &&
      (!mode || record(e)[mode]) &&
      [e.title, e.show, e.guest, e.focus, e.synopsis, ...e.tags]
        .join(" ")
        .toLowerCase()
        .includes(term),
  );
  if (mode === "played")
    items.sort((a, b) => record(b).played - record(a).played);
  $("#count").textContent = items.length;
  $("#items").innerHTML =
    items
      .map(
        (e) =>
          `<button class="row" data-id="${esc(e.id)}" aria-current="${e === current}">${art(e)}<span><b>${esc(e.title)}</b><small>${e.featured ? "Featured · " : ""}${esc(e.show)}</small>${mode === "played" ? "<small>" + new Date(record(e).played).toLocaleDateString("en-GB") + "</small>" : ""}</span></button>`,
      )
      .join("") || "<p>No matching episodes.</p>";
}
function view(v) {
  $(".studio").dataset.view = v;
  root
    .querySelectorAll("[data-page]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.page === v));
}
function flush() {
  for (const id of timers.keys()) save({ id });
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush();
  else refreshRecords();
});
window.addEventListener("focus", refreshRecords);
matchMedia("(max-width:768px)").addEventListener("change", (event) => {
  if (event.matches && panel.classList.contains("active"))
    window.setSidebarOpen(false);
});
function select(e) {
  flush();
  current = e;
  tab = 0;
  list();
  view("episode");
  const main = $("main"),
    aside = $("aside");
  main.scrollTop = aside.scrollTop = 0;
  if (!e) {
    main.textContent = "No published episodes.";
    aside.innerHTML = "";
    return;
  }
  main.innerHTML = `<div class="hero">${art(e)}<div><small class="over">Episode · ${esc(e.duration)}</small><h1>${esc(e.title)}</h1><b>${esc(e.show)}</b><small>${esc(e.guest)}</small></div></div>
 <div class="actions"><button class="primary" id="open">${icon("play")} Open player</button><button id="save"></button>${link(e)}</div>
 <div class="tags">${e.tags.map((t) => "<span>" + esc(t) + "</span>").join("")}</div>
 <div class="tabs">${tabs.map((t, i) => `<button data-tab="${i}">${t}</button>`).join("")}</div><article></article>`;
  $("#open").onclick = () => play(e);
  const bookmark = () => {
    $("#save").innerHTML =
      icon("bookmark") + (record(e).saved ? "Saved" : "Save");
    $("#save").setAttribute("aria-pressed", !!record(e).saved);
  };
  bookmark();
  $("#save").onclick = () => {
    record(e).saved = !record(e).saved;
    save(e);
    bookmark();
    list();
  };
  $(".tabs").onclick = (ev) => {
    const b = ev.target.closest("button");
    if (b) {
      tab = Number(b.dataset.tab);
      article();
    }
  };
  article();
  const values = {
    title: e.title,
    show: e.show,
    date: new Date().toLocaleDateString("sv-SE"),
    type: "Professional listening",
    focus: e.focus,
    synopsis: e.synopsis,
    ...record(e).draft,
  };
  const field = (k) =>
    `<label>${fields[k]}${["reflection", "application", "impact", "synopsis"].includes(k) ? `<textarea rows="3" name="${k}">${esc(values[k])}</textarea>` : `<input name="${k}" value="${esc(values[k])}" type="${k === "date" ? "date" : k === "minutes" ? "number" : "text"}" ${k === "minutes" ? 'min="1" required' : ""}>`}</label>`;
  aside.innerHTML = `<header>${icon("note")} Professional learning</header><div class="status"><span role="status" id="state"></span><button id="retry" hidden>Retry</button><button id="latest" hidden>Load latest</button> · Private to you<small id="sync" role="status"></small></div>
 <form><details><summary>${esc(values.title)}<small>${esc(values.show)}</small></summary>${["title", "show", "type", "focus", "synopsis"].map(field).join("")}</details>
 <div class="pair">${field("date")}${field("minutes")}</div>
 <small>Enter your actual learning time. Omit pupil names.</small>
 ${["reflection", "application", "impact", "standards"].map(field).join("")}</form>
 <footer><button class="primary" id="copy">Copy to CPD Manager</button><small role="status" id="result"></small></footer>`;
  const form = $("form"),
    read = () => Object.fromEntries(new FormData(form));
  form.onsubmit = (ev) => ev.preventDefault();
  form.oninput = () => {
    record(e).draft = read();
    schedule(e);
    $("#result").textContent = "";
  };
  form.onchange = () => {
    const v = read();
    $("summary").innerHTML =
      esc(v.title) + "<small>" + esc(v.show) + "</small>";
  };
  $("#retry").onclick = () => save(e);
  $("#latest").onclick = async () => {
    if (
      !confirm(
        "Replace this unsaved copy with the version saved to your account? Copy any text you want to keep first.",
      )
    )
      return;
    const local = JSON.stringify(record(e));
    try {
      const { data, error } = await db
        .from("podcast_personal")
        .select("*")
        .eq("owner_id", uid);
      const row = data?.find((r) => r.episode_id === e.id);
      if (error || !row) throw Error();
      if (current !== e || local !== JSON.stringify(record(e))) return;
      acceptRow(row);
      select(e);
    } catch {
      if (current === e)
        $("#sync").textContent = "Could not load the latest draft. Try again.";
    }
  };
  status();
  $("#copy").onclick = async () => {
    if (!form.reportValidity()) return;
    const v = read(),
      txt =
        Object.entries(fields)
          .filter(([k]) => v[k].trim())
          .map(([k, label]) => label + "\n" + v[k].trim())
          .join("\n\n") +
        "\n\nSource\n" +
        e.source;
    const result = $("#result");
    try {
      await navigator.clipboard.writeText(txt);
      result.textContent = "Copied. Paste into CPD Manager.";
    } catch {
      result.innerHTML = "<textarea readonly>" + esc(txt) + "</textarea>";
      result.firstChild.select();
    }
  };
}
function article() {
  const e = current;
  root
    .querySelectorAll("[data-tab]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", Number(b.dataset.tab) === tab),
    );
  const points = (items) =>
    "<ol>" + items.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ol>";
  const a = $("article");
  if (tab === 0)
    a.innerHTML =
      "<h2>About this episode</h2><p>" +
      esc(e.synopsis) +
      "</p><h2>While you listen</h2>" +
      points(e.questions);
  if (tab === 1)
    a.innerHTML = "<h2>Ideas to try in the faculty</h2>" + points(e.ideas);
  if (tab === 2)
    a.innerHTML = "<h2>Reflection questions</h2>" + points(e.questions);
  if (tab === 3) {
    const [question, correct, other, why] = e.quiz;
    a.innerHTML = question
      ? "<h2>" +
        esc(question) +
        "</h2>" +
        [correct, other]
          .sort()
          .map((t) => '<button class="answer">' + esc(t) + "</button>")
          .join("") +
        '<p role="status"></p>'
      : "No verified quiz for this episode.";
    a.querySelectorAll("button").forEach(
      (b) =>
        (b.onclick = () =>
          (a.querySelector("p").textContent =
            (b.textContent === correct ? "Correct. " : "Try again. ") + why)),
    );
  }
}
function closePlayer() {
  clearTimeout(timeout);
  bar.replaceChildren();
  dock.hidden = true;
  playing = null;
  size();
}
function play(e) {
  if (playing === e) {
    if (dock.classList.contains("mini")) bar.querySelector("#min").click();
    bar.querySelector("iframe").focus();
    return;
  }
  closePlayer();
  playing = e;
  const { name, height } = provider(e.embed);
  dock.hidden = false;
  dock.classList.remove("mini");
  bar.innerHTML =
    css +
    `<div class="dock"><button id="return">${art(e)}<span><b>${esc(e.title)}</b><small>Podcast Studio · ${name}</small></span></button>
 <iframe title="${name} player" height="${height}" allow="autoplay; encrypted-media" referrerpolicy="no-referrer" src="podcasts/player.html#${encodeURIComponent(e.embed)}"></iframe>
 <div class="tools"><small role="status">Loading…</small><button id="listened" title="Add to private listening history without changing CPD time">Log listen</button>${link(e)}<button id="reload">Retry</button></div>
 <button id="min" aria-label="Collapse player">−</button><button id="close" aria-label="Close player">${icon("close")}</button></div>`;
  const b = (s) => bar.querySelector(s);
  b("iframe").onerror = () => {
    clearTimeout(timeout);
    b("[role=status]").textContent = "Player unavailable";
  };
  b("#return").onclick = () => {
    window.showPanel(panel.id);
    if (current !== e) select(e);
    view("episode");
    window.scrollTo(0, 0);
  };
  b("#close").onclick = closePlayer;
  b("#min").onclick = () => {
    const mini = dock.classList.toggle("mini");
    b("#min").textContent = mini ? "+" : "−";
    b("#min").setAttribute(
      "aria-label",
      mini ? "Expand player" : "Collapse player",
    );
  };
  b("#reload").onclick = () => {
    closePlayer();
    play(e);
  };
  b("#listened").onclick = () => {
    record(e).played = Date.now();
    save(e);
    list();
    b("#listened").textContent = "Listen logged";
  };
  timeout = setTimeout(
    () => (b("[role=status]").textContent = "Slow or blocked? Try publisher."),
    12000,
  );
}
window.addEventListener("message", (ev) => {
  if (
    ev.origin !== location.origin ||
    !playing ||
    ev.source !== bar.querySelector("iframe")?.contentWindow ||
    ev.data?.type !== "studio-player"
  )
    return;
  clearTimeout(timeout);
  bar.querySelector("[role=status]").textContent =
    ev.data.state === "ready" ? "" : "Player unavailable";
});
const home = document.querySelector("#home-podcasts");
for (const target of [root, bar, home]) {
  target.addEventListener("error", recoverCover, true);
}
let catalogueRequest, requestedEpisode;
function catalogue() {
  // Home only reads the shared catalogue. Personal records load inside Studio.
  return (catalogueRequest ??= Promise.all([
    fetch("podcasts/episodes.json").then((r) => r.json()),
    db.from("podcast_catalogue").select("*"),
  ])
    .then(([seed, overrides]) => {
      if (overrides.error) throw overrides.error;
      for (const episode of seed) {
        if (
          episode.coverFile &&
          /^studio-\d+\.(jpg|png)$/.test(episode.coverFile)
        ) {
          bundledCovers.set(
            safe(episode.art, true),
            "podcasts/covers/" + episode.coverFile,
          );
        }
      }
      const rows = new Map(seed.map((e) => [e.id, e]));
      overrides.data.forEach(({ id, episode }) =>
        rows.set(id, { ...episode, id }),
      );
      episodes = [...rows.values()];
      episodes.forEach((e) => {
        provider(e.embed);
        safe(e.art, true);
        safe(e.source);
      });
      updateHome();
    })
    .catch((error) => {
      catalogueRequest = null;
      throw error;
    }));
}
function updateHome() {
  episodes.sort(
    (a, b) =>
      Number(b.featured) - Number(a.featured) || a.position - b.position,
  );
  const available = episodes.filter((e) => !e.archived);
  home.hidden = !available.length;
  if (home.hidden) return;
  function show(e) {
    home.innerHTML = `<button class="pod-episode">${art(e)}<span>
      <strong>Podcast Studio${e.featured ? " · Featured" : ""}</strong>
      <b>${esc(e.title)}</b><small>${esc(e.show)} · ${esc(e.duration)}</small>
      </span></button>
      <button class="pod-next" aria-label="Next podcast" title="Next podcast"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 5 7 7-7 7"/></svg></button>
      <button class="pod-open">Open Studio</button>`;
    const open = () => {
      requestedEpisode = e.id;
      window.showPanel(panel.id);
      if ($(".studio")) select(e);
      window.scrollTo(0, 0);
    };
    home.querySelector(".pod-episode").onclick = open;
    home.querySelector(".pod-open").onclick = open;
    const next = home.querySelector(".pod-next");
    next.hidden = available.length < 2;
    next.onclick = () => {
      show(available[(available.indexOf(e) + 1) % available.length]);
      home.querySelector(".pod-next").focus({ preventScroll: true });
    };
  }
  show(available[0]);
}
function render(id) {
  updateHome();
  const categories = [
    ...new Set(episodes.filter((e) => !e.archived).flatMap((e) => e.tags)),
  ];
  root.innerHTML =
    css +
    `<div class="studio"><nav>${["Library", "Episode", "CPD"].map((t, i) => '<button data-page="' + ["library", "episode", "cpd"][i] + '">' + t + "</button>").join("")}</nav>
 <section><header>${icon("library")} Library <small id="count"></small>${head ? '<button id="manage">Manage</button>' : ""}</header>
 <div class="search">${icon("search")}<input type="search" id="search" aria-label="Search podcasts" placeholder="Title, presenter or topic"></div>
 <select id="category" aria-label="Collection"><option value="">All collections</option>${categories.map((c) => "<option>" + esc(c) + "</option>").join("")}</select>
 <select id="mode" aria-label="Library view"><option value="">All episodes</option><option value="saved">Saved episodes</option><option value="played">Listening history · recent first</option></select>
 <div id="items"></div></section><main></main><aside></aside></div><dialog></dialog>`;
  $("#search").oninput = $("#category").onchange = $("#mode").onchange = list;
  $("#items").onclick = (ev) => {
    const b = ev.target.closest("button");
    if (b) select(episodes.find((e) => e.id === b.dataset.id));
  };
  root
    .querySelectorAll("[data-page]")
    .forEach((b) => (b.onclick = () => view(b.dataset.page)));
  if (head)
    $("#manage").onclick = () =>
      edit($("dialog"), episodes, current, async (e) => {
        const { error } = await db
          .from("podcast_catalogue")
          .upsert({ id: e.id, episode: e });
        if (error) throw Error("Could not save catalogue changes.");
        episodes = episodes.filter((x) => x.id !== e.id).concat(e);
        $("dialog").close();
        render(e.id);
      });
  select(
    episodes.find((e) => !e.archived && e.id === id) ||
      episodes.find((e) => !e.archived),
  );
  if (!current) view("library");
  size();
}
async function start() {
  if (started || !window.__authReady || !panel.classList.contains("active"))
    return;
  started = true;
  db = window.supabase;
  root.textContent = "Loading Podcast Studio…";
  try {
    const {
      data: { session },
    } = await db.auth.getSession();
    uid = session.user.id;
    head = window.__authGuardCanManageSchool;
    const [, privateRows] = await Promise.all([
      catalogue(),
      db.from("podcast_personal").select("*").eq("owner_id", uid),
    ]);
    if (!uid || privateRows.error) throw Error();
    privateRows.data.forEach(acceptRow);
    render(requestedEpisode);
  } catch {
    root.innerHTML =
      "<p>Podcast Studio could not load. Check your connection and access.</p><button>Retry</button>";
    $("button").onclick = () => {
      started = false;
      start();
    };
  }
}
new MutationObserver(() => {
  if (!panel.classList.contains("active")) flush();
  else if (started) refreshRecords();
  else start();
}).observe(panel, { attributes: true, attributeFilter: ["class"] });
function ready() {
  db = window.supabase;
  catalogue().catch(() => {
    home.hidden = true;
  });
  window.supabase.auth.onAuthStateChange((event, session) => {
    if (uid && session?.user.id !== uid) {
      uid = null;
      timers.forEach(clearTimeout);
      timers.clear();
      personal.clear();
      states.clear();
      closePlayer();
      root.replaceChildren();
      location.reload();
    }
  });
  start();
}
if (window.__authReady) ready();
else window.addEventListener("auth-guard-ready", ready, { once: true });
window.addEventListener("beforeunload", (event) => {
  if (
    timers.size ||
    pending.size ||
    [...states.values()].some((s) => s === "Save failed" || s === conflict)
  ) {
    event.preventDefault();
    event.returnValue = true;
  }
});
