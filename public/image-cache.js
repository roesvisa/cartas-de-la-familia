// Only public WebP artwork. Never intercept navigation, auth or application data.
const storage = 'https://bkkyustjpclrssqrkrck.supabase.co/storage/v1/object/public/';
const cacheName = 'cartas-familia-public-webp-v1';
const lifetime = 30 * 24 * 60 * 60 * 1000;

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.destination !== 'image' ||
      !request.url.startsWith(storage) || request.headers.has('range') ||
      request.headers.has('authorization') || request.cache === 'no-store') return;
  const path = request.url.slice(storage.length);
  if (!/^(avatars|cards)\/[^?#]+\.webp$/i.test(path)) return;
  const result = loadImage(request);
  event.respondWith(result.then(({ image }) => image).catch(() => fetch(request)));
  event.waitUntil(result.then(({ write }) => write).catch(() => {}));
});

async function loadImage(request) {
  const cache = await caches.open(cacheName);
  const url = request.url;
  const hit = await cache.match(url);
  if (hit && request.cache !== 'reload' && request.cache !== 'no-cache') {
    const age = Date.now() - Number(hit.headers.get('x-cached-at'));
    if (age >= 0 && age < lifetime) return { image: hit };
  }
  // A readable public response lets us check MIME type and avoid caching errors.
  const response = await fetch(url, { credentials: 'omit', cache: request.cache });
  if (response.status !== 200 || response.redirected ||
      response.headers.get('content-type') !== 'image/webp' ||
      !/\bpublic\b/i.test(response.headers.get('cache-control') || '') ||
      /private|no-store|no-cache/i.test(response.headers.get('cache-control'))) {
    return { image: response, write: hit && cache.delete(url) };
  }
  const headers = new Headers(response.headers);
  headers.set('x-cached-at', String(Date.now()));
  const copy = new Response(response.clone().body, { headers });
  return { image: response, write: cache.put(url, copy) };
}
