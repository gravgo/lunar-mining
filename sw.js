// 登陆月球 v2.4.0 PWA Service Worker：首次访问后离线可玩（需 https 或 localhost）
var CACHE = "lunar-v2-cache-33";
var ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./src/config.js",
  "./src/terrain.js",
  "./src/physics.js",
  "./src/progress.js",
  "./src/meteor.js",
  "./src/shipImgData.js",
  "./src/shipArt.js",
  "./src/shareCopy.js",
  "./src/shareCard.js",
  "./src/aiAdvisor.js",
  "./src/leaderboard.js",
  "./src/ads.js",
  "./src/game.js",
  "./src/spaceBg.js",
  "./src/starBg.js",
  "./src/renderer.js",
  "./src/main.js",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/favicon-32.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(ASSETS.map(function (u) {
        return c.add(new Request(u, { cache: "reload" })).catch(function () { /* 单个资源失败不阻塞安装 */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(e.request).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match("./index.html");
      });
    })
  );
});