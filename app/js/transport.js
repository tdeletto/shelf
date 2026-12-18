// The single network seam. Real mode uses fetch; mock mode swaps in a fixture-backed fetch,
// so every module above this (auth, api, library, player) runs the same code in both modes.
let impl = (url, opts) => fetch(url, opts);
export const transport = {
  fetch: (url, opts) => impl(url, opts),
  set(fn) { impl = fn; },
};
