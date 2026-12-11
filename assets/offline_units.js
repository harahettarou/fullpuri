import {API_URL} from './review/config_v1.js';

const root = new URL('../', import.meta.url);
const prefix = 'fullprism-offline:' + root.pathname + ':';
const marker = new URL('offline-unit-record', root).href;
const worker = new URL('offline_worker.js', root);
const activeDownloads = new Set();

function localURL(ref, base) {
  const url = new URL(ref, base);
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) {
    throw Error('単元のファイルを確認できませんでした。');
  }
  url.hash = '';
  return url.href;
}

async function download(url) {
  const response = await fetch(url, {cache: 'reload', credentials: 'omit'});
  if (!response.ok) throw Error('読み込みに失敗しました（' + response.status + '）。');
  return response;
}

async function savedUnits() {
  const records = new Map();
  for (const name of (await caches.keys()).reverse()) {
    if (!name.startsWith(prefix)) continue;
    const response = await (await caches.open(name)).match(marker);
    if (!response) continue;
    const {id} = await response.json();
    const names = records.get(id) || [];
    names.push(name);
    records.set(id, names);
  }
  return records;
}

function documentAssets(html, url) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('script[src], link[rel="stylesheet"][href], link[rel~="icon"][href], img[src]')]
    .map(node => localURL(node.getAttribute('src') || node.getAttribute('href'), url));
}

function moduleAssets(source, url) {
  const refs = source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|new\s+URL\(\s*)['"](\.{1,2}\/[^'"\r\n]+)['"]/g);
  return [...refs].map(match => localURL(match[1], url))
    .filter(ref => /\.(?:m?js|css)$/.test(new URL(ref).pathname));
}

function styleAssets(source, url) {
  const refs = source.matchAll(/\burl\(\s*(['"]?)([^'")\s]+)\1\s*\)/g);
  return [...refs].map(match => match[2]).filter(ref => !/^(?:data:|#)/.test(ref))
    .map(ref => localURL(ref, url));
}

async function saveUnit(range, report) {
  const unitURL = localURL(range.file, root);
  const homeURL = localURL('index.html', root);
  const name = prefix + range.id + ':' + crypto.randomUUID();
  const cache = await caches.open(name);
  try {
    const [unit, home] = await Promise.all([download(unitURL), download(homeURL)]);
    const [unitHTML, homeHTML] = await Promise.all([unit.clone().text(), home.clone().text()]);
    const pages = JSON.parse(unitHTML.match(/^const PAGES=(\[.*\]);$/m)?.[1] || '[]');
    if (!pages.length || pages.some(page => !page.base || !page.key)) throw Error('プリント画像の一覧を取得できませんでした。');
    const snapshot = new URL(API_URL.replace(/\/$/, '') + '/classic-edits/_unit?pages=' + pages.map(page => page.key).join(','));
    const shared = [
      localURL('manifest.json', root), localURL('assets/offline_units.js', root),
      ...documentAssets(unitHTML, unitURL), ...documentAssets(homeHTML, homeURL)
    ];
    const photos = new Set(pages.flatMap(page => [page.base, page.baseOff].filter(Boolean).map(ref => localURL(ref, unitURL))));
    await cache.put(unitURL, unit);
    await cache.put(homeURL, home);
    const seen = new Set([unitURL, homeURL]);
    async function cacheAsset(url) {
      if (seen.has(url)) return;
      seen.add(url);
      const response = await download(url);
      const pathname = new URL(url).pathname;
      const discover = /\.m?js$/.test(pathname) ? moduleAssets : pathname.endsWith('.css') ? styleAssets : null;
      const dependencies = discover ? discover(await response.clone().text(), url) : [];
      await cache.put(url, response);
      await Promise.all(dependencies.map(cacheAsset));
    }
    await Promise.all([...shared, snapshot.href].map(cacheAsset));
    let done = 0;
    const images = [...photos];
    for (let index = 0; index < images.length; index += 4) {
      const batch = await Promise.allSettled(images.slice(index, index + 4).map(cacheAsset));
      const failure = batch.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      done += batch.length;
      report('画像を保存中（' + done + '/' + images.length + '）');
    }
    await cache.put(marker, new Response(JSON.stringify({id: range.id})));
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
}

export async function enableOffline({grid, ranges, filter, render}) {
  if (!('serviceWorker' in navigator) || !('caches' in window)) return;
  const note = document.getElementById('offlineStatus');
  let records = new Map();
  let ready = false;
  const allowed = range => navigator.onLine || !ready || records.has(range.id);
  async function refresh() {
    records = await savedUnits();
    filter(allowed);
    render();
  }
  grid.addEventListener('click', async event => {
    const button = event.target.closest('button[data-offline-id]');
    if (!button) return;
    const range = ranges.find(item => item.id === button.dataset.offlineId);
    if (!ready || !range || activeDownloads.has(range.id)) return;
    const saved = records.get(range.id);
    if (saved && !confirm('この単元のオフライン保存を解除しますか？')) return;
    activeDownloads.add(range.id);
    button.disabled = true;
    try {
      if (saved) {
        await Promise.all(saved.map(name => caches.delete(name)));
        note.textContent = range.title + 'のオフライン保存を解除しました。';
      } else {
        note.textContent = range.title + 'を保存中…';
        await saveUnit(range, progress => {note.textContent = range.title + ' · ' + progress;});
        note.textContent = range.title + 'をオフラインに保存しました。';
      }
    } catch (error) {
      note.textContent = error.name === 'QuotaExceededError'
        ? '端末の保存容量が不足しています。'
        : (saved ? '保存を解除できませんでした。' : '単元を保存できませんでした。通信を確認して再試行してください。');
      console.error(error);
    } finally {
      activeDownloads.delete(range.id);
      await refresh();
    }
  });
  grid.addEventListener('fullprism:rendered', () => {
    for (const button of grid.querySelectorAll('button[data-offline-id]')) {
      const id = button.dataset.offlineId;
      const saved = records.has(id);
      button.hidden = !ready;
      button.disabled = activeDownloads.has(id) || (!saved && !navigator.onLine);
      button.textContent = saved ? 'オフライン保存済み' : 'オフラインに保存';
      if (saved) button.setAttribute('aria-label', 'オフライン保存済み。押すと保存を解除できます');
      else button.removeAttribute('aria-label');
    }
  });
  const networkChanged = () => {
    note.textContent = navigator.onLine ? '' : 'オフライン · 保存した単元を表示しています。';
    refresh().catch(console.error);
  };
  addEventListener('online', networkChanged);
  addEventListener('offline', networkChanged);
  const existing = await navigator.serviceWorker.getRegistration(root);
  if (!existing) await navigator.serviceWorker.register(worker, {type: 'module'});
  await navigator.serviceWorker.ready;
  ready = true;
  await refresh();
  if (!navigator.onLine) note.textContent = 'オフライン · 保存した単元を表示しています。';
}
