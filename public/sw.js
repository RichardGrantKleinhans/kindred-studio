// ============================================================
// KINDRED STUDIO — Service Worker
// Goal: the app shell (HTML/JS/CSS/fonts/icons) works offline
// so a teacher in a classroom with flaky wifi can still open
// saved plans and drafts (those live in IndexedDB, not here).
//
// PRIVACY RULES (enforced below):
//   - NEVER cache or intercept api.anthropic.com — lesson
//     generation requests/responses must not be persisted.
//   - Only same-origin GET requests and the two font CDNs are
//     ever cached. Nothing else.
// ============================================================

const CACHE = "kindred-shell-v1";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) =>
      c.addAll(["/", "/manifest.webmanifest", "/icon.svg"]).catch(() => {})
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Hard privacy boundary: never touch API traffic.
  if (url.hostname.endsWith("anthropic.com") || url.pathname.startsWith("/api/")) return;

  const sameOrigin = url.origin === self.location.origin;
  const isFont = FONT_HOSTS.includes(url.hostname);
  if (!sameOrigin && !isFont) return;

  // Navigations: network-first so updates land, cache fallback offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  // Hashed Vite assets + fonts: cache-first (immutable in practice).
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && (res.type === "basic" || isFont)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
