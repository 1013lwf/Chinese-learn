const CACHE_NAME = "chinese-learn-v10";
const ASSET_VERSION = "20261221-3";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css?v=" + ASSET_VERSION,
  "./chapters.js?v=" + ASSET_VERSION,
  "./questions-extra.js?v=" + ASSET_VERSION,
  "./questions-exam.js?v=" + ASSET_VERSION,
  "./readings-analog.js?v=" + ASSET_VERSION,
  "./questions-deepen.js?v=" + ASSET_VERSION,
  "./questions-skills.js?v=" + ASSET_VERSION,
  "./questions-clarity.js?v=" + ASSET_VERSION,
  "./app.js?v=" + ASSET_VERSION,
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png"
];

function isGrade3Cache(key) {
  return key.indexOf("chinese-learn-") === 0 && key.indexOf("chinese-learn-g5-") !== 0;
}

function shouldBypassHttpCache(request) {
  const url = new URL(request.url);
  if (request.mode === "navigate" || request.destination === "document") return true;
  if (request.destination === "script" || request.destination === "style") return true;
  return /\.(?:html|js|css)$/i.test(url.pathname) || url.pathname.endsWith("/");
}

function networkFetch(request) {
  if (shouldBypassHttpCache(request)) {
    return fetch(request.url, {
      cache: "no-store",
      credentials: "same-origin"
    });
  }
  return fetch(request);
}

function putCache(request, response) {
  if (!response || !response.ok) return;
  const copy = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
}

function matchCached(request) {
  return caches.match(request).then((hit) => hit || caches.match(request, { ignoreSearch: true }));
}

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => isGrade3Cache(k) && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.pathname.includes("/grade5/")) return;
  e.respondWith(
    networkFetch(e.request).then((resp) => {
      putCache(e.request, resp);
      return resp;
    }).catch(() =>
      matchCached(e.request).then((cached) => cached || caches.match("./index.html", { ignoreSearch: true }))
    )
  );
});
