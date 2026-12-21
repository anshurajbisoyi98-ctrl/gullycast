/* Built by vite.config.ts, which fills in the file list and version. */
const FILES = __FILES__;
const ANY = { ignoreVary: true }; // some hosts mark files as varying by origin, which would hide our own copies
const API = '__API__'; // empty when the site and the API share an address
const CACHE = 'gullycast-__VERSION__';

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k !== 'scorecards') await caches.delete(k);
  await self.clients.claim(); // the page saves its own scorecard, so nothing here waits for the server
})()));

async function saveScorecard(url) {
  const res = await fetch(url);
  if (res.ok) await (await caches.open('scorecards')).put(url, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && url.origin !== API)) return;
  // The newest scorecard when online, the last one we saw when not.
  if (/^\/api\/matches\/[\w-]+$/.test(url.pathname)) e.respondWith(saveScorecard(API + url.pathname).catch(async () => (await caches.match(API + url.pathname, ANY)) ?? Response.error()));
  else if (url.pathname.startsWith('/api/')) return;
  else if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/index.html', ANY)));
  else e.respondWith(caches.match(e.request, ANY).then((hit) => hit ?? fetch(e.request)));
});

self.addEventListener('push', (e) => {
  const d = e.data.json();
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, tag: d.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: d.url }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => c.url.includes(e.notification.data));
    return open ? open.focus() : self.clients.openWindow(e.notification.data);
  })());
});
