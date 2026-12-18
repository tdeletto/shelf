// Appearance: Match system (no data-theme), Light or Dark. Stored locally; theme-color follows.
const KEY = 'shelf.theme';
export const get = () => localStorage.getItem(KEY) || 'system';
export function apply(mode = get()) {
  const root = document.documentElement;
  if (mode === 'light' || mode === 'dark') root.dataset.theme = mode; else delete root.dataset.theme;
  const color = getComputedStyle(root).getPropertyValue('--theme-color').trim() || '#F1EEE8';
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    if (mode === 'system') m.content = m.media.includes('dark') ? '#12110F' : '#F1EEE8';
    else m.content = color;
  }
}
export function set(mode) { if (mode === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, mode); apply(mode); }
