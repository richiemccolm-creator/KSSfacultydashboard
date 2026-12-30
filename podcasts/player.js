import { provider } from "./urls.js";
const url = decodeURIComponent(location.hash.slice(1));
const { name, height } = provider(url);
const frame = document.createElement("iframe");
frame.title = name + " episode";
frame.allow = "encrypted-media; autoplay";
frame.referrerPolicy = "no-referrer";
frame.height = height;
const report = (state) =>
  parent.postMessage({ type: "studio-player", state }, location.origin);
frame.onload = () => report("ready");
frame.onerror = () => report("failed");
frame.src = url;
document.body.replaceChildren(frame);
