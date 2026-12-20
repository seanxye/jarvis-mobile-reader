"use strict";

// Include the scope so two independent copies on one origin cannot collide.
// Bump the version whenever the asset list or any of its contents changes.
const prefix = "jarvis-mobile|" + self.registration.scope + "|";
const cacheName = prefix + "v1";
const assets = [
  "./index.html", "./console.css", "./reader.js", "./manifest.webmanifest",
  "./art/reactor.svg", "./art/icon.svg", "./art/apple-180.png",
  "./art/icon-192.png", "./art/icon-512.png", "./art/maskable-512.png"
].map((path) => new URL(path, self.registration.scope).href);
const allowed = new Set(assets);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map((url) => new Request(url, {
      cache: "reload", credentials: "omit", redirect: "error"
    })));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const index = new URL("./index.html", self.registration.scope).href;
  const path = url.href === self.registration.scope && event.request.mode === "navigate" ? index : url.href;
  if (!allowed.has(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(path);
    return cached || fetch(path, { credentials: "omit", redirect: "error" });
  })());
});
