import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { provider, safe } from "./urls.js";
const episodes = JSON.parse(
  readFileSync(new URL("./episodes.json", import.meta.url)),
);
test("seed catalogue and official embeds", () => {
  assert.equal(new Set(episodes.map((e) => e.id)).size, 10);
  for (const e of episodes) {
    assert.ok(provider(e.embed).height > 0);
    safe(e.art, true);
    safe(e.source);
    assert.ok(e.questions.length >= 3 && e.questions.length <= 5);
    assert.ok([0, 4].includes(e.quiz.length));
  }
});
test("reject unrelated players, credentials, query injection and insecure artwork", () => {
  for (const value of [
    "https://open.spotify.com.evil.invalid/embed/episode/483IJlmGRZ9LnkK7yEAEn4",
    "https://open.spotify.com/embed/album/483IJlmGRZ9LnkK7yEAEn4",
    "https://teacher@www.podbean.com/player-v2/?i=abcd",
    "https://www.podbean.com/player-v2/?i=abcd&url=foo",
    "http://embed.podcasts.apple.com/gb/episode/123",
    "javascript:alert(1)",
  ])
    assert.throws(() => provider(value));
  assert.throws(() => safe("https://example.invalid/photo", true));
  assert.throws(() => safe("javascript:alert(1)"));
});
