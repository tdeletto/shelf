// Sign-out: forget tokens AND everything cached on this device.
import * as auth from './auth.js';
import * as library from './library.js';
import * as player from './player.js';
import * as sdk from './sdk.js';
import * as api from './api.js';
import { clearCatalogCache } from './catalog.js';
import { LS } from './config.js';

export async function signOut() {
  player.stop();
  sdk.stop();
  auth.signOut();
  api.clearMemoryCache();
  clearCatalogCache();
  localStorage.removeItem(LS.quota);
  localStorage.removeItem(LS.sdkBlocked);
  localStorage.removeItem('shelf.recentSearches');
  localStorage.removeItem('shelf.scopePrompt');
  await library.clear().catch(() => {});
  if (self.caches) for (const k of await caches.keys()) if (k.startsWith('shelf-art')) await caches.delete(k);
}
