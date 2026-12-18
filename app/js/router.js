// Hash router (works on static hosting under any sub-path) with back-stack and scroll restore.
const routes = [];
const stack = [];
const scrolls = new Map();
let container;
let guard = () => null;
let cleanup = null;
let renderId = 0;
let current = '';

export function route(pattern, load) {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ re, keys, load });
}

export function parse(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}

export function setTitle(text) {
  document.title = text ? `${text} · Shelf` : 'Shelf';
  const t = document.getElementById('app-title');
  if (t) t.textContent = text || 'Shelf';
}

export const go = (hash) => { location.hash = hash; };
export function back() {
  if (stack.length > 1) history.back();
  else go('#/');
}
/** Update the query of the current route without adding history (e.g. search text). */
export function replaceQuery(query) {
  const { path } = parse();
  const qs = new URLSearchParams(query).toString();
  const hash = `#${path}${qs ? `?${qs}` : ''}`;
  history.replaceState(history.state, '', hash);
  current = hash;
  if (stack.length) stack[stack.length - 1] = hash;
}

async function render() {
  const hash = location.hash || '#/';
  if (current) scrolls.set(current, scrollY);
  let isBack = false;
  if (stack.length > 1 && stack[stack.length - 2] === hash) { stack.pop(); isBack = true; }
  else if (stack[stack.length - 1] !== hash) stack.push(hash);
  current = hash;
  document.body.classList.toggle('at-home', parse(hash).path === '/');

  const id = ++renderId;
  const { path, query } = parse(hash);
  const redirect = guard(path);
  let match = null;
  let params = {};
  if (redirect) match = routes.find((r) => r.re.test(redirect));
  else for (const r of routes) { const m = path.match(r.re); if (m) { match = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; } }
  if (!match) match = routes.find((r) => r.re.test('/'));

  const mod = await match.load();
  if (id !== renderId) return;
  try { cleanup?.(); } catch { /* ignore */ }
  cleanup = null;
  const el = document.createElement('div');
  el.className = 'view';
  container.replaceChildren(el);
  try {
    cleanup = (await mod.default(el, params, query)) || null;
  } catch (e) {
    console.warn(e);
    el.textContent = e.message || 'Something went wrong.';
  }
  if (id !== renderId) return;
  window.scrollTo(0, isBack ? scrolls.get(hash) || 0 : 0);
  if (isBack) requestAnimationFrame(() => window.scrollTo(0, scrolls.get(hash) || 0));
  if (!isBack) el.querySelector('h1, .view-title')?.focus?.({ preventScroll: true });
}

export function start(el, { guard: g } = {}) {
  container = el;
  if (g) guard = g;
  addEventListener('hashchange', render);
  render();
}
export const rerender = () => { current = ''; stack.pop(); render(); };
