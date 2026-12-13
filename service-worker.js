// Build injects key, prefix, files and the expected index digest.
self.oninstall = (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      const requests = files.map(
        (path) =>
          new Request(new URL(path, registration.scope), {
            cache: "reload",
            ...(path === "index.html" ? { integrity: indexIntegrity } : {}),
          }),
      );
      try {
        await cache.addAll(requests);
      } catch (error) {
        await caches.delete(key);
        throw error;
      }
    })(),
  );
self.onmessage = (event) => {
  if (event.data === "activate") event.waitUntil(self.skipWaiting());
};
async function olderCaches() {
  return (await caches.keys()).filter((k) => k.startsWith(prefix) && k !== key);
}
self.onactivate = (event) =>
  event.waitUntil(
    (async () => {
      // A navigation already in progress can still use the previous HTML.
      const older = await olderCaches();
      for (const name of older.slice(0, -1)) await caches.delete(name);
      await clients.claim();
    })(),
  );
async function respond(request) {
  const current = await caches.open(key);
  const cached = await current.match(
    request.mode === "navigate" ? "index.html" : request,
    { ignoreVary: true },
  );
  if (cached) return cached;
  if (request.url.startsWith(registration.scope + "assets/")) {
    for (const name of await olderCaches()) {
      const old = await caches.match(request, {
        cacheName: name,
        ignoreVary: true,
      });
      if (old) return old;
    }
  }
  return fetch(request);
}
self.onfetch = (event) => {
  const req = event.request;
  if (req.method === "GET" && req.url.startsWith(registration.scope))
    event.respondWith(respond(req));
};
