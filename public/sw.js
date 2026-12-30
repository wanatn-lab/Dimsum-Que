// รายชื่อไฟล์และเลขรุ่นถูกเติมตอน build (ดู vite.config.js)
const CACHE = 'dimsum-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dimsum-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.mode === 'navigate') {
    // มีเน็ตใช้ของใหม่ ไม่มีเน็ต (หรือช้าเกิน 4 วิ) ใช้ของที่เก็บไว้
    event.respondWith(
      fetch(request, { signal: AbortSignal.timeout?.(4000) })
        .then((res) => (res.ok ? res : caches.match('/')))
        .catch(() => caches.match('/')),
    );
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
