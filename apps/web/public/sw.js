/// <reference lib="webworker" />

const CACHE_NAME = "buildtrack-offline-v1";

// Cache necessary UI assets so the app skeleton loads offline
const STATIC_ASSETS = [
  "/",
  "/index.html",
  // In a real app we'd inject Vite's manifest here
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // If fetching blueprint metadata and we're offline, we let the hook handle it via idb
  // The service worker focuses on serving the static app shell so the React app can boot.
  
  // For API requests, network first, fallback to offline UI (if we had one)
  if (url.pathname.startsWith("/api/v1")) {
    event.respondWith(
      fetch(event.request).catch(() => {
        return new Response(
          JSON.stringify({ success: false, error: "Offline" }), 
          { headers: { "Content-Type": "application/json" } }
        );
      })
    );
    return;
  }

  // For static assets, network first then cache
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const resClone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, resClone));
        return response;
      })
      .catch(() => caches.match(event.request).then(res => res || new Response("Offline")))
  );
});
