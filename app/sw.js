"use strict";

const APP_CACHE = "patrick-tech-app-v3";
const scope = new URL(self.registration.scope);
const files = ["", "index.html", "styles.css", "app.js", "install.js", "workspace.js",
  "manifest.webmanifest", "icon-192.png", "icon-512.png"].map(file => new URL(file, scope).href);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(APP_CACHE).then(cache => cache.addAll(files)));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("patrick-tech-app-") && name !== APP_CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  url.hash = "";
  if (event.request.method !== "GET" || !files.includes(url.href)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response.ok) {
        const cache = await caches.open(APP_CACHE);
        await cache.put(url.href, response.clone());
      }
      return response;
    } catch {
      return (await caches.match(url.href)) || Response.error();
    }
  })());
});
