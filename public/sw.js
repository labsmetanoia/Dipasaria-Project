/* Dipasaria service worker: app shell + offline fallback, and order updates as app notifications (web push). Network-first for pages (prices change daily),
   cache-first for static assets. Never caches checkout, admin or API responses. */
// Bump VERSION whenever icons, brand files or photos change: activation deletes every older cache.
const VERSION = "dp-2026-11-push";
const SHELL = ["/offline", "/icons/icon.svg?v=4", "/icons/icon-192.png?v=4"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/checkout") || url.pathname.startsWith("/api")) return;

  const isStatic = url.pathname.startsWith("/_next/static") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/images/");
  if (isStatic) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })),
    );
    return;
  }

  if (req.mode === "navigate") {
    // Pages are network-only: they carry prices, stock and sometimes personal data (account, order tracking),
    // so they are never stored on the device. When offline, show the offline page.
    e.respondWith(fetch(req).catch(() => caches.match("/offline")));
  }
});

// Order updates sent as app notifications: { title, body, url, tag }. Same tag replaces the earlier notification.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Dipasaria", {
    body: d.body || "",
    tag: d.tag || undefined,
    icon: "/icons/icon-192.png?v=4",
    badge: "/icons/icon-192.png?v=4",
    data: { url: d.url && /^\/(?!\/)/.test(String(d.url)) ? d.url : "/" }, // a path on this site only
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url === url && "focus" in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
