const SHELL_CACHE = "ruzmah-offline-shell-v1";
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(["/offline.html", "/offline-player.js"]);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("ruzmah-offline-shell-") && key !== SHELL_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/offline-player.js") {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const saved = await cache.match("/offline-player.js");
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) await cache.put("/offline-player.js", response.clone());
      return response;
    })());
    return;
  }
  if (request.mode !== "navigate") return;
  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch {
      const cache = await caches.open(SHELL_CACHE);
      return await cache.match("/offline.html") || new Response(
        "<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><title>رُزمة دون إنترنت</title><body><h1>أنت غير متصل</h1><p>اتصل بالإنترنت مرة واحدة لفتح مشغل الفيديوهات المحفوظة.</p></body></html>",
        { headers: { "Content-Type": "text/html; charset=utf-8" }, status: 503 }
      );
    }
  })());
});