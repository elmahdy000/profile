// Service Worker for Dr. Mahmoud Elmahdy PWA
// Version — bump this to force cache refresh
const CACHE_VERSION = "drelmahdy-v7-fast-assets";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const DYNAMIC_CACHE = `${CACHE_VERSION}-dynamic`;

// Assets to cache on install (app shell)
const PRECACHE_URLS = [
  "/",
  "/site.webmanifest",
  "/favicon-96x96.png",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/web-app-manifest-192x192.png",
  "/web-app-manifest-512x512.png",
];

// ── Install: cache app shell ─────────────────────────────────────────────────
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

// ── Activate: clean up old caches ────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== DYNAMIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// ── Fetch: network-first for API, cache-first for assets ─────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and cross-origin requests
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Skip Range requests (audio/video partial 206 responses cannot be cached)
  if (request.headers.has("range")) return;

  // API calls & SSE streams: network only (never cache)
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first for immutable hashed bundles, fonts, and images so repeat visits
  // load instantly even on very slow mobile connections. HTML navigation stays
  // network-first below, so new deploys are always picked up immediately.
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/fonts/") ||
    /\.(png|jpg|jpeg|webp|svg|ico|woff2?|ttf)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response && response.status === 200 && response.type === "basic") {
              const cloned = response.clone();
              caches
                .open(DYNAMIC_CACHE)
                .then((cache) => cache.put(request, cloned))
                .catch(() => {});
            }
            return response;
          })
          .catch(() => Response.error());
      }),
    );
    return;
  }

  // Audio/media: network-first, cache only full 200 responses (never 206 partial)
  if (/\.(mp3|wav)$/.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === "basic") {
            const cloned = response.clone();
            caches
              .open(DYNAMIC_CACHE)
              .then((cache) => cache.put(request, cloned))
              .catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || Response.error())),
    );
    return;
  }

  // HTML navigation: network-first (no HTTP cache), fallback to cached index.html (SPA)
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, { cache: "no-store" }).catch(() =>
        caches.match("/").then((cached) => cached || Response.error()),
      ),
    );
    return;
  }
});

// ── Web Push Notifications (active even when browser/site is closed!) ────────
self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { title: "أكاديمية د. محمود المهدي", body: event.data.text() };
    }
  }

  const title = data.title || "أكاديمية د. محمود المهدي";
  const options = {
    body: data.body || "لديك إشعار وتحديث جديد في حسابك",
    icon: data.icon || "/web-app-manifest-192x192.png",
    badge: data.badge || "/favicon-96x96.png",
    dir: "rtl",
    lang: "ar",
    vibrate: [250, 100, 250],
    tag: data.tag || `drelmahdy-${Date.now()}`,
    renotify: true,
    data: {
      url: data.url || "/platform",
      timestamp: Date.now(),
    },
    actions: [
      { action: "open", title: "فتح المنصة 🚀" },
    ],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/platform";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      // Focus existing tab if open
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          if ("navigate" in client) {
            client.navigate(targetUrl);
          }
          return client.focus();
        }
      }
      // Otherwise open a new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
