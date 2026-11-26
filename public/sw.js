const CACHE = "myplanner-assets-v2";
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll([
        "/offline.html",
        "/icons/icon-192.png",
        "/icons/icon-512.png",
      ]);
      const response = await fetch("/offline", {
        credentials: "omit",
        cache: "reload",
      });
      if (!response.ok) throw Error("Offline shell unavailable");
      const html = await response.clone().text();
      const assets = new Set(
        Array.from(
          html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),
          (m) => m[1].replaceAll("&amp;", "&"),
        ),
      );
      await cache.addAll([...assets]);
      await cache.put("/offline", response);
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("myplanner-assets-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE);
        if (url.pathname !== "/offline" && (await cache.match("/offline")))
          return Response.redirect(new URL("/offline", url), 302);
        return (
          (await cache.match("/offline")) ||
          (await cache.match("/offline.html")) ||
          Response.error()
        );
      }),
    );
    return;
  }
  if (
    !url.pathname.startsWith("/_next/static/") &&
    !url.pathname.startsWith("/icons/")
  )
    return;
  event.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const response = await fetch(req);
      if (response.ok) await c.put(req, response.clone());
      return response;
    }),
  );
});
