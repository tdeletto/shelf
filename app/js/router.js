// Hash router with three outlets, for static hosting under any sub-path.
//  Phone/tablet: one drill-down column (#menu); Now Playing and Up next slide up in #np-layer.
//  Desktop (≥1024): the menu column keeps list screens; the pane shows the highlighted item
//  (album/artist/playlist), Now Playing or Up next. Selecting in the menu replaces the history
//  entry with the pane's hash, so Back always steps back through the menu.
const routes = [];
const slots = { menu: null, pane: null, layer: null };
const memo = new Map(); // hash -> { scroll, sel, pane, ... } kept for back navigation
let outlets = {};
let guard = () => null;
let depth = 0;
let lastHash = '';
let renderSeq = 0;
export const desktopMQ = matchMedia('(min-width: 1024px)');
export const isDesktop = () => desktopMQ.matches;

/** route('/album/:id', loader, { area: 'menu'|'pane'|'np', back: (params) => ({ label, hash }), bare }) */
export function route(pattern, load, opts = {}) {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ pattern, re, keys, load, area: opts.area || 'menu', back: opts.back || (() => ({ label: 'Music', hash: '#/' })), bare: !!opts.bare });
}

export function parse(hash = location.hash) {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}
export function match(hash) {
  const norm = hash && hash !== '#' ? hash : '#/';
  const { path, query } = parse(norm);
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => { try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = m[i + 1]; } });
      return { route: r, params, query, path, hash: norm };
    }
  }
  return match('#/');
}
export const isPaneHref = (hash) => { const m = match(hash); return m.route.area !== 'menu'; };
export const current = () => ({ menu: slots.menu?.hash || '', pane: slots.pane?.hash || '', layer: slots.layer?.hash || '' });
export const backOf = (hash) => { const m = match(hash); return m.route.back(m.params); };

let pageTitle = '';
export function setTitle(text) { pageTitle = text || ''; document.title = text ? `${text} · Shelf` : 'Shelf'; }
// Phone back label: the screen it came from (DESIGN §2.4.1), kept in the history entry.
const fromHere = () => ({ label: pageTitle || 'Music', hash: location.hash || '#/' });

// ---- navigation ----
export function navigate(hash, { replace = false } = {}) {
  if (!hash.startsWith('#')) hash = `#${hash}`;
  if (hash === location.hash && !replace) return;
  if (replace) history.replaceState({ d: depth, from: history.state?.from }, '', hash);
  else { const from = fromHere(); depth += 1; history.pushState({ d: depth, from }, '', hash); }
  render(replace ? null : 'fwd');
}
export const go = (hash) => navigate(hash);

/** Phone/tablet back: history when there is somewhere to go back to, else the parent screen. */
export function back() {
  if (depth > 0) { history.back(); return; }
  const target = slots.layer?.hash && !isDesktop() ? (slots.menu?.hash || '#/') : backOf(location.hash).hash;
  history.replaceState({ d: 0 }, '', target);
  render('back');
}
/** Desktop menu-column back: the parent of the list shown in the menu column. */
export function menuBack() {
  const hash = slots.menu?.hash || '#/';
  if (match(hash).path === '/') return;
  const target = backOf(hash).hash;
  depth += 1;
  history.pushState({ d: depth }, '', target);
  render('back');
}
/** Desktop: show an item in the pane without leaving the current menu list. */
export function select(hash, { focus = false } = {}) {
  if (!isDesktop()) { navigate(hash); return; }
  const menuHash = slots.menu?.hash;
  if (menuHash) memo.set(menuHash, { ...(memo.get(menuHash) || {}), pane: hash });
  if (location.hash !== hash) history.replaceState({ d: depth }, '', hash);
  lastHash = hash;
  return show('pane', match(hash), 'fade').then(() => { if (focus) focusPane(); });
}
// ---- Now Playing opener (focus goes to play/pause on open, back to the opener on close) ----
let npOpener = null;
const shown = (x) => x && (x.offsetParent !== null || x.getClientRects().length > 0);
const notBody = (a) => (a && a !== document.body && a !== document.documentElement ? a : null);
/** Shift+N and the bar: open Now Playing and focus its play/pause button (phone and desktop). */
export function openNowPlaying() {
  if (!isDesktop()) { navigate('#/now'); return; }
  const a = notBody(document.activeElement);
  if (!a?.closest?.('#pane')) npOpener = a;
  Promise.resolve(select('#/now')).then(() => requestAnimationFrame(() => {
    const p = slots.pane?.el;
    if (!p) return;
    const f = [p.querySelector('.np-play'), ...p.querySelectorAll('.np a[href], .np button'), p.querySelector('h1[tabindex]')].find(shown);
    f?.focus?.({ preventScroll: true });
  }));
}
/** Desktop: Esc/back from the Now Playing pane returns focus to what opened it. */
export function restoreNpOpener() {
  if (!slots.pane?.hash?.startsWith('#/now')) return false;
  const o = npOpener;
  npOpener = null;
  if (!o?.isConnected || !shown(o) || o.closest('[inert]')) return false;
  o.focus({ preventScroll: true });
  return true;
}
export function focusPane() {
  const s = slots.pane?.el;
  if (!s) return;
  (s.querySelector('.tracks[role="listbox"], [role="listbox"]') || s.querySelector('h1') || s).focus?.({ preventScroll: true });
}
export function focusMenu() {
  const s = slots.menu?.el;
  (s?.querySelector('[role="listbox"]') || s?.querySelector('h1'))?.focus?.({ preventScroll: true });
}
export const memoFor = (hash) => memo.get(hash) || {};
export const setMemo = (hash, patch) => memo.set(hash, { ...(memo.get(hash) || {}), ...patch });

// ---- rendering ----
async function show(slotName, m, dir) {
  const outlet = outlets[slotName];
  const old = slots[slotName];
  if (old && old.hash === m.hash && !old.stale) return;
  if (old) {
    try { old.save?.(); } catch { /* ignore */ }
    const sc = old.el.querySelector('.scroll, .np');
    setMemo(old.hash, { scroll: sc ? sc.scrollTop : 0 });
    try { old.cleanup?.(); } catch (e) { console.warn(e); }
    const el = old.el;
    if (dir && el.isConnected && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.classList.add(dir === 'fade' ? 'out-fade' : dir === 'back' ? 'out-back' : 'out-fwd');
      el.setAttribute('aria-hidden', 'true');
      el.inert = true;
      setTimeout(() => el.remove(), 200);
    } else el.remove();
  }
  const el = document.createElement('section');
  el.className = 'screen';
  if (dir) el.classList.add(dir === 'fade' ? 'in-fade' : dir === 'back' ? 'in-back' : 'in-fwd');
  const slot = { hash: m.hash, el, cleanup: null, save: null };
  slots[slotName] = slot;
  outlet.append(el);
  const isBack = dir === 'back';
  const ctx = {
    el, slot: slotName, area: m.route.area, params: m.params, query: m.query, hash: m.hash, path: m.path,
    desktop: isDesktop(), isBack, memo: isBack || dir === null ? memoFor(m.hash) : {},
    back: (!isDesktop() && history.state?.from?.label && history.state.from.hash !== m.hash ? history.state.from : null) || m.route.back(m.params),
    onSave: (fn) => { slot.save = fn; },
    alive: () => slots[slotName] === slot,
  };
  try {
    const mod = await m.route.load();
    if (slots[slotName] !== slot) return;
    slot.cleanup = (await mod.default(ctx)) || null;
  } catch (e) {
    console.warn(e);
    if (slots[slotName] === slot) el.textContent = 'Something went wrong. Reload Shelf to try again.';
  }
  if (slots[slotName] !== slot) return;
  const sc = el.querySelector('.scroll, .np');
  if (sc && ctx.memo.scroll) sc.scrollTop = ctx.memo.scroll;
}

function clearSlot(name) {
  const s = slots[name];
  if (!s) return;
  try { s.save?.(); s.cleanup?.(); } catch { /* ignore */ }
  s.el.remove();
  slots[name] = null;
}

let layerTimer = 0;
function openLayer(open) {
  const layer = outlets.layer;
  clearTimeout(layerTimer);
  if (open) {
    layer.hidden = false;
    requestAnimationFrame(() => layer.classList.add('open'));
    outlets.app.inert = true;
    outlets.app.setAttribute('aria-hidden', 'true');
  } else {
    layer.classList.remove('open');
    outlets.app.inert = false;
    outlets.app.removeAttribute('aria-hidden');
    layerTimer = setTimeout(() => { if (!layer.classList.contains('open')) clearSlot('layer'); }, 300);
  }
}

async function render(dir = null) {
  const seq = ++renderSeq;
  const layerWasOpen = !!outlets.layer?.classList.contains('open');
  const menuBefore = slots.menu?.hash;
  const focusedBefore = notBody(document.activeElement);
  let hash = location.hash || '#/';
  let m = match(hash);
  const redirect = guard(m.path, m);
  if (redirect && redirect !== m.hash) {
    history.replaceState({ d: depth }, '', redirect);
    hash = redirect;
    m = match(redirect);
    dir = null;
  }
  lastHash = hash;
  outlets.app.classList.toggle('signed-out', m.route.bare);
  document.body.classList.toggle('signed-out-body', m.route.bare);
  const desk = isDesktop();
  const area = m.route.area;
  const tasks = [];
  if (!desk && area === 'np' && !layerWasOpen) npOpener = focusedBefore && !focusedBefore.closest('#np-layer') ? focusedBefore : null;
  if (m.route.bare) {
    clearSlot('pane'); if (slots.layer) openLayer(false);
    tasks.push(show('menu', m, slots.menu ? 'fade' : null));
  } else if (desk) {
    if (slots.layer) { openLayer(false); clearSlot('layer'); }
    if (area === 'menu') {
      const menuWas = slots.menu?.hash;
      tasks.push(show('menu', m, slots.menu ? dir || 'fade' : null));
      if (menuWas !== m.hash || !slots.pane || slots.pane.stale) tasks.push(show('pane', match(memoFor(m.hash).pane || '#/now'), slots.pane ? 'fade' : null));
    } else {
      tasks.push(show('pane', m, slots.pane ? 'fade' : null));
      if (!slots.menu || match(slots.menu.hash).route.bare) tasks.push(show('menu', match(m.route.back(m.params).hash), null));
      else if (slots.menu.stale) tasks.push(show('menu', match(slots.menu.hash), null));
    }
  } else {
    clearSlot('pane');
    if (area === 'np') {
      if (!slots.menu || match(slots.menu.hash).route.bare) tasks.push(show('menu', match('#/'), null));
      else if (slots.menu.stale) tasks.push(show('menu', match(slots.menu.hash), null));
      tasks.push(show('layer', m, slots.layer ? 'fade' : null));
      openLayer(true);
    } else {
      if (slots.layer) openLayer(false);
      tasks.push(show('menu', m, slots.menu ? dir : null));
    }
  }
  await Promise.all(tasks);
  if (seq !== renderSeq) return;
  // Opening the phone/tablet Now Playing layer by any route (tap, Shift+N, deep link) focuses it,
  // because the app behind it is inert.
  if (!desk && area === 'np' && !slots.layer?.el.contains(document.activeElement)) {
    // Wait until the layer is visible (its class is added on the next frame) before focusing.
    const layerEl = outlets.layer;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!layerEl.classList.contains('open') || layerEl.contains(document.activeElement)) return;
      const live = [...layerEl.querySelectorAll('.screen')].filter((x) => !x.inert).pop() || layerEl;
      // Play/pause when something plays; otherwise the first visible control (e.g. Close).
      const cands = ['.playbtn', '.np-title', 'h1[tabindex]', '[role="listbox"]', 'button, a[href]'].flatMap((q) => [...live.querySelectorAll(q)]);
      cands.find((x) => x.offsetParent !== null || x.getClientRects().length)?.focus?.({ preventScroll: true });
    }));
    return;
  }
  // Closing the phone layer returns focus to what opened it (once the app behind is no longer inert).
  if (!desk && area !== 'np' && layerWasOpen && m.hash !== menuBefore) npOpener = null; // left for a new screen
  if (!desk && area !== 'np' && layerWasOpen && npOpener && m.hash === menuBefore) {
    const o = npOpener;
    npOpener = null;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (o.isConnected && shown(o) && !o.closest('[inert]')) o.focus({ preventScroll: true });
      else (slots.menu?.el.querySelector('[role="listbox"], .lb-list [data-primary][tabindex="0"]') || slots.menu?.el.querySelector('h1'))?.focus?.({ preventScroll: true });
    }));
    return;
  }
  if (dir === 'fwd' || dir === 'back') {
    const target = !desk && area === 'np' ? slots.layer : desk && area !== 'menu' ? slots.pane : slots.menu;
    const f = target?.el.querySelector('[data-autofocus]') || target?.el.querySelector('[role="listbox"]') || target?.el.querySelector('h1');
    f?.focus?.({ preventScroll: true });
  }
}

export function start(o, { guard: g } = {}) {
  outlets = o;
  if (g) guard = g;
  depth = history.state?.d ?? 0;
  if (!history.state) history.replaceState({ d: 0 }, '', location.hash || '#/');
  addEventListener('popstate', (e) => {
    const d = e.state?.d ?? 0;
    const dir = d < depth ? 'back' : 'fwd';
    depth = d;
    if (location.hash === lastHash) return;
    render(dir);
  });
  addEventListener('hashchange', () => {
    if (location.hash === lastHash) return;
    depth += 1;
    history.replaceState({ d: depth }, '', location.hash);
    render('fwd');
  });
  // In-app links navigate through the router (keeps depth and transitions).
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    const href = a.getAttribute('href');
    if (!href.startsWith('#/')) return;
    e.preventDefault();
    if (isDesktop() && isPaneHref(href) && a.closest('.col')) select(href);
    else navigate(href);
  });
  desktopMQ.addEventListener('change', () => rerender());
  render(null);
}

/** Re-render every outlet (breakpoint change, sign-in state change). */
export function rerender() {
  for (const k of Object.keys(slots)) if (slots[k]) slots[k].stale = true;
  if (!isDesktop()) clearSlot('pane');
  if (isDesktop() && slots.layer) { openLayer(false); clearSlot('layer'); }
  render(null);
}
