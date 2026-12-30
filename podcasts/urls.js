const players = {
  "open.spotify.com": [/^\/embed\/episode\/[a-zA-Z0-9]{22}$/, "Spotify", 80],
  "embed.podcasts.apple.com": [
    /^\/[a-z]{2}\/episode\/\d+$/,
    "Apple Podcasts",
    150,
  ],
  "www.podbean.com": [/^\/player-v2\/$/, "Podbean", 140],
  "html5-player.libsyn.com": [
    /^\/embed\/episode\/id\/\d+\/height\/90\/[\w/:-]+$/,
    "Libsyn",
    90,
  ],
  "play.libsyn.com": [
    /^\/embed\/episode\/id\/\d+\/height\/192\/[\w/:-]+$/,
    "Libsyn",
    192,
  ],
};
export function provider(value) {
  const url = new URL(value),
    entry = Object.hasOwn(players, url.hostname) && players[url.hostname];
  if (
    !entry ||
    url.origin !== "https://" + url.hostname ||
    url.username ||
    url.password ||
    url.hash ||
    !entry[0].test(url.pathname) ||
    (entry[1] === "Podbean"
      ? !/^\?i=[\w-]+(&square=1)?$/.test(url.search)
      : url.search)
  )
    throw Error(
      "Use an official episode embed from Spotify, Apple Podcasts, Podbean or Libsyn.",
    );
  return { name: entry[1], height: entry[2] };
}
export function safe(value, art = false) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !u.hostname.includes(".") ||
    /\.\d+$/.test(u.hostname)
  )
    throw Error("Use a public HTTPS address.");
  if (
    art &&
    ![
      "image-cdn-ak.spotifycdn.com",
      "image-cdn-fa.spotifycdn.com",
      "i.scdn.co",
      "is1-ssl.mzstatic.com",
      "pbcdn1.podbean.com",
      "www.omnycontent.com",
      "i0.wp.com",
      "ssl-static.libsyn.com",
      "cdn.podfollow.com",
    ].includes(u.hostname)
  )
    throw Error("Use artwork from a supported podcast image host.");
  return u.href;
}
