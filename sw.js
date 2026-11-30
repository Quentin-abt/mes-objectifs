/* =====================================================================
   Service worker — Mes Objectifs
   - Pré-charge les fichiers de l'app pour l'ouverture hors ligne.
   - Pages : réseau d'abord (pour avoir la dernière version), cache sinon.
   - Fichiers statiques : cache immédiat + mise à jour en arrière-plan.
   - Les appels à Supabase ne sont jamais mis en cache.
   Pensez à changer CACHE_VERSION quand vous modifiez l'app.
   ===================================================================== */
const CACHE_VERSION = 'mes-objectifs-v4';
const SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(ASSETS);
    // Le client Supabase vient d'un CDN : on tente de le mettre en cache sans bloquer l'installation.
    try { await cache.add(new Request(SUPABASE_CDN, { mode: 'cors' })); } catch (e) { /* hors ligne */ }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // API Supabase : toujours le réseau (pas de cache).
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return;

  // Navigation (ouverture de l'app) : réseau d'abord, sinon la page en cache.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE_VERSION);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (e) {
        return (await caches.match('./index.html')) || (await caches.match('./'));
      }
    })());
    return;
  }

  // Autres fichiers (même origine, CDN, police Google) : cache d'abord, rafraîchi en arrière-plan.
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin === self.location.origin || req.url === SUPABASE_CDN || isFont) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      return cached || (await network) || Response.error();
    })());
  }
});
