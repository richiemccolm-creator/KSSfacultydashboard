import { provider, safe } from "./urls.js";
import { esc } from "./studio.js";
const labels = {
  title: "Episode title",
  show: "Show / provider",
  guest: "Presenters or guests",
  source: "Publisher URL",
  embed: "Official embed URL",
  art: "Cover URL",
  duration: "Duration",
  position: "Sort position",
  tags: "Collections · comma separated, enter a new name to create",
  focus: "Learning focus",
  synopsis: "Publisher-based synopsis",
  ideas: "Ideas / takeaways · one per line",
  questions: "Reflection questions · one per line",
  quiz: "Optional verified quiz · four lines (question, correct answer, alternative, explanation)",
};
const multi = ["synopsis", "ideas", "questions", "quiz"];
export function edit(dialog, episodes, selected, publish) {
  dialog.innerHTML = `<header>Manage library<button id="cancel">Close</button></header><select aria-label="Edit episode"><option value="">Add episode</option>${episodes.map((e) => `<option value="${esc(e.id)}">${e.archived ? "Archived · " : ""}${esc(e.title)}</option>`).join("")}</select><form></form><p role="alert"></p><div id="preview"></div>`;
  const form = dialog.querySelector("form"),
    pick = dialog.querySelector("select"),
    preview = dialog.querySelector("#preview"),
    error = dialog.querySelector("[role=alert]");
  dialog.querySelector("#cancel").onclick = () => dialog.close();
  function reset() {
    preview.replaceChildren();
    error.textContent = "";
  }
  function load() {
    reset();
    const episode = episodes.find((e) => e.id === pick.value) || {
      id: crypto.randomUUID(),
      position: episodes.length + 1,
    };
    form.innerHTML =
      Object.entries(labels)
        .map(([key, label]) => {
          const raw = episode[key],
            v = esc(
              Array.isArray(raw) ? raw.join(key === "tags" ? ", " : "\n") : raw,
            );
          const attr = `name="${key}" ${["guest", "quiz"].includes(key) ? "" : "required"}`;
          return (
            "<label>" +
            label +
            (multi.includes(key)
              ? `<textarea rows="4" ${attr}>${v}</textarea>`
              : `<input ${attr} type="${key === "position" ? "number" : ["source", "embed", "art"].includes(key) ? "url" : "text"}" value="${v}">`) +
            "</label>"
          );
        })
        .join("") +
      ["featured", "archived"]
        .map(
          (k) =>
            `<label><input type="checkbox" name="${k}" ${episode[k] ? "checked" : ""}> ${k}</label>`,
        )
        .join("") +
      '<button class="primary">Preview changes</button>';
    form.oninput = reset;
    form.onsubmit = (ev) => {
      ev.preventDefault();
      reset();
      try {
        const data = new FormData(form),
          e = { id: episode.id };
        for (const k of Object.keys(labels)) {
          const v = data.get(k).trim();
          if (!v && !["guest", "quiz"].includes(k))
            throw Error("Complete " + labels[k]);
          e[k] = ["tags", "ideas", "questions", "quiz"].includes(k)
            ? v
                .split(k === "tags" ? "," : "\n")
                .map((x) => x.trim())
                .filter(Boolean)
            : v;
        }
        if (!e.tags.length || !e.questions.length || !e.ideas.length)
          throw Error("Include a collection, a takeaway and a question.");
        if (e.quiz.length && e.quiz.length !== 4)
          throw Error("Enter four quiz lines or leave the quiz blank.");
        e.position = Number(e.position);
        e.featured = data.has("featured");
        e.archived = data.has("archived");
        const p = provider(e.embed);
        safe(e.art, true);
        safe(e.source);
        preview.innerHTML = `<div class="hero"><img alt="" referrerpolicy="no-referrer" src="${esc(e.art)}"><div><h2>${esc(e.title)}</h2>${esc(e.show)} · ${esc(e.duration)}<small>${esc(e.guest)}</small></div></div><p>${esc(e.tags.join(" · "))}</p><p>${esc(e.focus)}</p><p>${esc(e.synopsis)}</p>${[...e.ideas, ...e.questions, ...e.quiz].map((t) => "<p>" + esc(t) + "</p>").join("")}<iframe title="${p.name} preview" referrerpolicy="no-referrer" height="${p.height}" src="podcasts/player.html#${encodeURIComponent(e.embed)}"></iframe><button class="primary">${e.archived ? "Save to archive" : "Publish to library"}</button>`;
        const button = preview.querySelector("button");
        button.onclick = async () => {
          button.disabled = true;
          try {
            await publish(e);
          } catch (err) {
            error.textContent = err.message;
            button.disabled = false;
          }
        };
        preview.scrollIntoView();
      } catch (err) {
        error.textContent = err.message;
      }
    };
  }
  pick.onchange = load;
  pick.value = selected?.id || "";
  load();
  dialog.onclose = reset;
  dialog.showModal();
}
