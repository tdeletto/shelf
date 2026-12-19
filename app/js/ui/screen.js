// Screen chrome: top bar (back / title / actions), offline banner slot and the scroll area.
import { h, icon } from './dom.js';
import * as router from '../router.js';
import * as library from '../library.js';

/**
 * screen(ctx, { title, wordmark, backLabel, right, fadeTitle, noBar, scrollClass, search })
 * Returns { scroll, bar, titleEl, setTitle }.
 */
export function screen(ctx, opts = {}) {
  const { title = '', wordmark = false, right = [], fadeTitle = false, noBar = false, scrollClass = '' } = opts;
  router.setTitle(title);
  const inPane = ctx.desktop && ctx.slot === 'pane';
  const showLabel = opts.backLabel ?? true;
  let bar = null;
  let titleEl = null;
  if (!noBar && !inPane) {
    const isHome = ctx.path === '/';
    const backBtn = !isHome && opts.back !== false
      ? h('button.back', {
        type: 'button', 'aria-label': `Back to ${ctx.back.label}`,
        on: { click: () => (ctx.desktop && ctx.slot === 'menu' ? router.menuBack() : router.back()) },
      }, icon('chevron-left'), showLabel ? h('span', ctx.back.label) : null)
      : null;
    titleEl = wordmark ? h('div.tb-t', h('span.wordmark', 'Shelf')) : h('div.tb-t', { class: fadeTitle ? 'fade' : '' }, title);
    const extra = [...right];
    if (ctx.desktop && ctx.slot === 'menu' && opts.search !== false && ctx.path !== '/search') {
      extra.unshift(h('a.iconbtn', { href: '#/search', 'aria-label': 'Search' }, icon('search')));
    }
    const left = h('div.tb-l', backBtn);
    bar = h('header.topbar', left, titleEl, h('div.tb-r', extra));
    ctx.el.append(bar);
    // Back label: ellipsize inside its grid cell; below 48px of label room show the chevron alone.
    if (backBtn && showLabel) {
      // Room for the label = the left grid column minus the chevron (20 + 2) and the button padding
      // (4 + 12). The column's width doesn't depend on the label, so this can't oscillate. A label
      // that fits is shown whole; one that would be cut to under 48px shows the chevron alone
      // (R7-2), never a clipped "Alb…". The accessible name is always "Back to <full name>".
      const label = backBtn.querySelector('span');
      let natural = 0;
      const fit = () => {
        const col = parseFloat(getComputedStyle(bar).gridTemplateColumns) || left.clientWidth;
        const room = col - 38;
        if (!backBtn.classList.contains('icon-only') && label.scrollWidth) natural = label.scrollWidth; // hidden when icon-only
        backBtn.classList.toggle('icon-only', natural > room && room < 48);
      };
      const ro = new ResizeObserver(() => requestAnimationFrame(fit));
      ro.observe(bar); ro.observe(titleEl);
    }
  }
  if (!inPane) ctx.el.append(h('div.banner', icon('offline'), h('span', 'Offline. Your saved library is still here.')));
  if (noBar) ctx.el.classList.add('no-bar');
  const scroll = h('div.scroll', { class: scrollClass });
  ctx.el.append(scroll);
  return {
    scroll, bar, titleEl,
    setTitle(t) { router.setTitle(t); if (titleEl && !wordmark) titleEl.textContent = t; },
  };
}

/** Pull to refresh (library lists): a 2px accent line grows at the top; no spinner. */
export function pullToRefresh(scroll) {
  const line = h('div.ptr', { 'aria-hidden': 'true' });
  scroll.parentElement?.append(line);
  let y0 = null;
  let dy = 0;
  scroll.addEventListener('touchstart', (e) => { y0 = scroll.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  scroll.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0) { line.style.width = '0'; return; }
    line.style.width = `${Math.min(100, (dy / 90) * 100)}%`;
  }, { passive: true });
  scroll.addEventListener('touchend', () => {
    if (y0 != null && dy > 90) library.sync().catch(() => {});
    y0 = null;
    line.style.width = '0';
  });
  line.style.top = `${scroll.offsetTop}px`;
}
