'use strict';
// Offline copy of the practice page and its question banks. Network first, so a deploy or a new
// question shows at once; the cache only answers when the network does not.

// v2: the retired CCAR-F practical test bank leaves the cache when this version activates.
// v3: fonts are served from this site, so the shell keeps them for offline use.
const CACHE = 'claude-cert-practice-v3';
const SHELL = ['/practice/', '/css/site.css', '/css/fonts.css', '/fonts/epilogue-latin.woff2', '/fonts/jetbrains-mono-latin.woff2', '/favicon.svg'];
const BANKS = 'https://paullarionov.github.io/claude-certified-architect/exams/';
const API = 'https://cert-prep-api.paul-larionov.workers.dev/v1/';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// The cache key; null for requests that are not kept. Same-origin keys drop the query string,
// so a Dodo redirect with ?license_key= is stored as the plain page and the key never lands in the cache.
function keyFor(request) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  if (url.origin === location.origin) {
    const path = url.pathname.replace(/index\.html$/, '');
    return path.startsWith('/practice/') || path.startsWith('/fonts/') || SHELL.includes(path) ? url.origin + path : null;
  }
  if (url.href.startsWith(BANKS)) return url.href;
  if (url.href.startsWith(API + 'bank/') || url.href === API + 'catalog') return url.href;
  return null;
}

self.addEventListener('fetch', event => {
  const key = keyFor(event.request);
  if (!key) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(key, copy)));
    }
    return response;
  }, () => caches.match(key).then(cached => cached || Response.error())));
});
