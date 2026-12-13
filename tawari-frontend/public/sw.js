/* Service Worker — طوارئ
 * بيخلّي الموقع يفتح من غير إنترنت (هيكل الصفحات + الملفات الثابتة + قايمة الجهات وأنواع المشاكل)
 * مهم: ما بنخزّنش أي بيانات خاصة بمستخدم (بلاغات، حساب، إشعارات، رسائل) — دي بتيجي من الشبكة بس.
 * لو غيّرتي VERSION، النسخ المخزّنة القديمة بتتمسح تلقائيًا. */
const VERSION = 'v1'
const SHELL = `tawari-shell-${VERSION}`
const ASSETS = `tawari-assets-${VERSION}`
const DATA = `tawari-data-${VERSION}`
const FONTS = `tawari-fonts-${VERSION}`
const KEEP = [SHELL, ASSETS, DATA, FONTS]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((c) => Promise.all(['/', '/manifest.webmanifest', '/icons/icon-192.png'].map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(req, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName)
  try {
    const res = await fetch(req)
    if (res && res.ok) cache.put(fallbackKey || req, res.clone())
    return res
  } catch (err) {
    const hit = (await cache.match(fallbackKey || req)) || (fallbackKey ? await cache.match('/') : null)
    if (hit) return hit
    throw err
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res && res.ok) cache.put(req, res.clone())
  return res
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(req)
  const net = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res }).catch(() => null)
  return hit || (await net) || Response.error()
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // صفحات التطبيق (SPA): من الشبكة، ولو مفيش نت نفتح الهيكل المحفوظ
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, SHELL, '/index.html'))
    return
  }

  // بيانات عامة بس: قايمة الجهات وأنواع المشاكل (عشان نموذج البلاغ يشتغل أوفلاين)
  if (/^\/api\/agencies(\/\d+\/subtypes)?\/?$/.test(url.pathname)) {
    event.respondWith(networkFirst(req, DATA))
    return
  }
  // أي API تاني: من الشبكة بس، ولا يتخزّن أبدًا
  if (url.pathname.startsWith('/api/')) return

  // ملفات الموقع الثابتة
  if (url.origin === self.location.origin &&
      (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') ||
       url.pathname === '/manifest.webmanifest' || /\.(png|jpe?g|svg|webp|woff2?)$/.test(url.pathname))) {
    event.respondWith(cacheFirst(req, ASSETS))
    return
  }

  // خطوط جوجل (Cairo)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req, FONTS))
  }
})
