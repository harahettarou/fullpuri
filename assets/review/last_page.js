const root = new URL('../../', import.meta.url);
const storageKey = 'fullprism:last-page:' + root.pathname;

function pageURL(value, key) {
  const url = new URL(value, root);
  if (url.origin !== root.origin || !url.pathname.startsWith(new URL('pages/', root).pathname) ||
      !url.pathname.endsWith('.html') || !/^[a-zA-Z0-9_-]+$/.test(key || '')) return null;
  url.search = '';
  url.hash = '';
  url.searchParams.set('page', key);
  return url;
}

function readPage(pathname) {
  try {
    const value = localStorage.getItem(storageKey + pathname) || localStorage.getItem(storageKey);
    if (!value) return null;
    const saved = new URL(value, root);
    if (saved.pathname !== pathname) return null;
    return pageURL(saved, saved.searchParams.get('page'));
  } catch {
    return null;
  }
}

function makeLink() {
  const link = document.createElement('a');
  link.className = 'lastPageLink';
  link.textContent = '前回開いたページ';
  return link;
}

function setTarget(link, target) {
  if (target) {
    link.href = target.href;
    link.removeAttribute('aria-disabled');
  } else {
    link.removeAttribute('href');
    link.setAttribute('aria-disabled', 'true');
  }
}

export function showLastPageOnIndex(grid) {
  if (!grid) return;
  function refresh() {
    for (const card of grid.querySelectorAll('.unitCard')) {
      const unit = card.querySelector('.card');
      if (!unit) continue;
      const saved = readPage(new URL(unit.href).pathname);
      let link = card.querySelector('.lastPageLink');
      if (!saved) {
        link?.remove();
        continue;
      }
      if (!link) {
        link = makeLink();
        (card.querySelector('.unitActions') || card).append(link);
      }
      setTarget(link, saved);
    }
  }
  refresh();
  grid.addEventListener('fullprism:rendered', refresh);
  addEventListener('pageshow', refresh);
  addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(storageKey)) refresh();
  });
}

export function trackLastPage(container, getPage) {
  if (!container) return;
  const link = makeLink();
  setTarget(link, null);
  container.append(link);
  let current = null;
  function record() {
    const next = pageURL(location.href, getPage()?.key);
    if (!next || next.href === current) return;
    const saved = readPage(next.pathname);
    if (saved?.href !== next.href) setTarget(link, saved);
    current = next.href;
    try {
      localStorage.setItem(storageKey + next.pathname, current);
    } catch {
      // Browsing still works if the browser disables local storage.
    }
  }
  record();
  document.addEventListener('kopuri:page', record);
  addEventListener('pageshow', event => {
    if (!event.persisted) return;
    current = null;
    record();
  });
}
