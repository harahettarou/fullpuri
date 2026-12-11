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

function readPage() {
  try {
    const current = localStorage.getItem(storageKey);
    if (!current) return null;
    const saved = new URL(current, root);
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

export function showLastPageOnIndex(header) {
  if (!header) return;
  const row = document.createElement('div');
  row.className = 'lastPageRow';
  const link = makeLink();
  row.append(link);
  header.after(row);
  const refresh = () => {
    const saved = readPage();
    setTarget(link, saved);
    row.hidden = !saved;
  };
  refresh();
  addEventListener('pageshow', refresh);
  addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) refresh();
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
    const saved = readPage();
    if (saved?.href !== next.href) setTarget(link, saved);
    current = next.href;
    try {
      localStorage.setItem(storageKey, current);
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
