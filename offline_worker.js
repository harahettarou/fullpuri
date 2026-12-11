import {API_URL} from './assets/review/config_v1.js';

const root = new URL(self.registration.scope);
const prefix = 'fullprism-offline:' + root.pathname + ':';
const marker = new URL('offline-unit-record', root).href;
const publicUnit = new URL(API_URL.replace(/\/$/, '') + '/classic-edits/_unit');

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));

async function savedResponse(url) {
  for (const name of (await caches.keys()).reverse()) {
    if (!name.startsWith(prefix)) continue;
    const cache = await caches.open(name);
    if (!await cache.match(marker)) continue;
    const value = await cache.match(url);
    if (value) return value;
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const siteRequest = url.origin === root.origin && url.pathname.startsWith(root.pathname);
  const publicSnapshot = url.origin === publicUnit.origin && url.pathname === publicUnit.pathname &&
    !request.headers.has('Authorization');
  if (request.method !== 'GET' || (!siteRequest && !publicSnapshot)) return;
  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch (error) {
      if (request.mode === 'navigate') {
        url.search = '';
        if (url.pathname === root.pathname) url.pathname += 'index.html';
      }
      const saved = await savedResponse(url.href);
      if (saved) return saved;
      if (request.mode !== 'navigate') throw error;
      const home = url.pathname === new URL('index.html', root).pathname;
      const link = home ? '' : '<a href="' + root.pathname + '">保存済みの単元を開く</a>';
      return new Response('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>オフライン｜古プリ</title><p>このページはオフラインに保存されていません。</p>' + link, {
        status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}
      });
    }
  })());
});
