/* 离线缓存
   规则：
   - 页面、文字内容、样式、脚本：先联网，联网失败才用缓存（这样你在外地改了故事，她下次打开就能看到新的）
   - 音频、图片、图标：先用缓存，没有才联网（听过的集数，没网也能再听）
*/
const CACHE = "hist-v2";

const SHELL = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "data.js",
  "audio/durations.js",
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

const CONTENT_FILES = /(data\.js|app\.js|style\.css|durations\.js|index\.html|manifest\.webmanifest)$/;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  const isContent = req.mode === "navigate" || CONTENT_FILES.test(url.pathname);

  if (isContent) {
    // 先联网拿最新的，拿不到再用旧的
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined))
        )
    );
    return;
  }

  // 音频、图片：缓存优先
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
    )
  );
});
