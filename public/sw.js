/*
 * WHYTRL Code service worker (v3.6.0) — offline app shell.
 *
 * Strategy:
 * - Navigations: network-first (a new deploy is picked up at once when
 *   online), falling back to the cached shell when offline.
 * - Hashed build assets (/_next/static/): cache-first; their URLs
 *   change every deploy, so they can never go stale.
 * - Other same-origin GETs (icons, manifest): stale-while-revalidate.
 * - Never cached: /api/* (FIDARAR AI answers), non-GET requests, and
 *   cross-origin requests (e.g. the Pyodide CDN — the browser HTTP
 *   cache handles those).
 *
 * Bump CACHE_VERSION on every release: old caches are deleted on
 * activate. Keep in sync with PWA_CACHE_VERSION in src/lib/pwa.ts.
 */
"use strict";

var CACHE_VERSION = "whytrl-code-v3.6.0";
var SHELL_URLS = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then(function (cache) {
        return cache.addAll(SHELL_URLS);
      })
      .then(function () {
        return self.skipWaiting();
      })
      .catch(function () {
        // Precache is best-effort; runtime caching still applies.
      }),
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key !== CACHE_VERSION;
            })
            .map(function (key) {
              return caches.delete(key);
            }),
        );
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isCacheable(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.indexOf("/api/") === 0) return false;
  return true;
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  var url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (!isCacheable(request, url)) return;

  // Page navigations: network-first, cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          var copy = response.clone();
          caches.open(CACHE_VERSION).then(function (cache) {
            cache.put("/", copy);
          });
          return response;
        })
        .catch(function () {
          return caches.match("/", { ignoreSearch: true }).then(function (cached) {
            return (
              cached ||
              new Response(
                "WHYTRL Code is offline and the app shell is not cached yet. Reconnect once, then it will open offline.",
                { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } },
              )
            );
          });
        }),
    );
    return;
  }

  // Hashed build assets: cache-first (immutable URLs).
  if (url.pathname.indexOf("/_next/static/") === 0) {
    event.respondWith(
      caches.match(request).then(function (cached) {
        if (cached) return cached;
        return fetch(request).then(function (response) {
          if (response.ok) {
            var copy = response.clone();
            caches.open(CACHE_VERSION).then(function (cache) {
              cache.put(request, copy);
            });
          }
          return response;
        });
      }),
    );
    return;
  }

  // Everything else same-origin: stale-while-revalidate.
  event.respondWith(
    caches.match(request).then(function (cached) {
      var network = fetch(request)
        .then(function (response) {
          if (response.ok) {
            var copy = response.clone();
            caches.open(CACHE_VERSION).then(function (cache) {
              cache.put(request, copy);
            });
          }
          return response;
        })
        .catch(function () {
          return cached;
        });
      return cached || network;
    }),
  );
});
