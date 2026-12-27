const files=["./app.js","./cyrillic.woff2","./GPL-3.0.txt","./icon-192.png","./icon-512.png","./index.html","./knight.webp","./latin.woff2","./LICENSE-chess.txt","./licenses.txt","./manifest.webmanifest","./mark.svg","./OFL.txt","./sakura.webp","./sources.txt","./stockfish-19-lite-single.js","./stockfish-19-lite-single.wasm","./style.css","./cburnett/bB.svg","./cburnett/bK.svg","./cburnett/bN.svg","./cburnett/bP.svg","./cburnett/bQ.svg","./cburnett/bR.svg","./cburnett/wB.svg","./cburnett/wK.svg","./cburnett/wN.svg","./cburnett/wP.svg","./cburnett/wQ.svg","./cburnett/wR.svg","./merida/bB.svg","./merida/bK.svg","./merida/bN.svg","./merida/bP.svg","./merida/bQ.svg","./merida/bR.svg","./merida/wB.svg","./merida/wK.svg","./merida/wN.svg","./merida/wP.svg","./merida/wQ.svg","./merida/wR.svg"], version="ka4ok-chess-28a5ea3f1585";
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      await cache.addAll(files.map((path) => new Request(path, { cache: 'reload' })))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('ka4ok-chess-') && key !== version) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (!url.href.startsWith(self.registration.scope) || event.request.method !== 'GET') return
  const path = url.pathname === new URL(self.registration.scope).pathname ? './index.html' : event.request
  event.respondWith(
    caches.open(version).then(async (cache) => (await cache.match(path)) || fetch(event.request)),
  )
})
