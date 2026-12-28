// Tagged's service worker: shows the daily "due today" alert (web push) and opens Tagged when
// it's tapped, and keeps the grocery list opening with no signal (in a store with bad reception).
// The only page it keeps a copy of is /meals/groceries (fresh from the network whenever there is
// one), plus the app's own script and style files, which never change once built. Every other
// page and all data load exactly as before.
const PAGES = "tagged-pages-v1";
const STATIC = "tagged-static-v1";
const OFFLINE_PAGES = ["/meals/groceries"];

const isOfflinePage = (url) => OFFLINE_PAGES.includes(url.pathname);

// Saves a fresh copy of an offline page, plus the script and style files it uses.
async function keepPage(path) {
  const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  // Logged out: the login page came back instead; don't keep that.
  if (!res.ok || new URL(res.url).pathname !== path) return;
  const html = await res.clone().text();
  await (await caches.open(PAGES)).put(path, res);
  const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
  const cache = await caches.open(STATIC);
  await Promise.all(assets.map(async (a) => (await cache.match(a)) || cache.add(a).catch(() => {})));
}

// Old builds' files pile up; keep the newest few hundred.
async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > 400) await Promise.all(keys.slice(0, keys.length - 300).map((k) => cache.delete(k)));
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "keep-offline-pages") event.waitUntil(Promise.all(OFFLINE_PAGES.map((p) => keepPage(p).catch(() => {}))));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Built script and style files: their names change with every build, so a kept copy is always right.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone()).then(() => trim(cache));
        return res;
      }),
    );
    return;
  }
  // The grocery list: the network first; the kept copy only when there's no signal.
  if (req.mode === "navigate" && isOfflinePage(url)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && new URL(res.url).pathname === url.pathname) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(url.pathname, { cacheName: PAGES })) || Response.error()),
    );
  }
});
self.addEventListener("push", (event) => {
  let data = { title: "Tagged", body: "", url: "/projects?l=today" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    // Not JSON: show it as plain text.
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url },
    }),
  );
});

// Take over open pages right away, so tapping an alert can move them to Today. Old copies from
// an earlier version of this file are dropped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("tagged-") && ![PAGES, STATIC].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/projects?l=today";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          // navigate() only works on a page this worker controls; otherwise open a new one.
          return Promise.resolve(c.navigate ? c.navigate(url).catch(() => null) : null).then((moved) =>
            moved ? moved.focus() : self.clients.openWindow(url),
          );
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
