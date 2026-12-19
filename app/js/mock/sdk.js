// Fake Web Playback SDK (same interface subset Shelf uses), backed by the mock server.
import * as server from './server.js';

class Player {
  constructor(opts) { this.opts = opts; this.l = {}; this.reg = null; }
  addListener(ev, fn) { (this.l[ev] ||= []).push(fn); return true; }
  removeListener(ev) { delete this.l[ev]; return true; }
  emit(ev, arg) { for (const fn of this.l[ev] || []) fn(arg); }
  connect() {
    return new Promise((resolve) => {
      this.opts.getOAuthToken((token) => {
        if (!token) { this.emit('authentication_error', { message: 'No token' }); resolve(false); return; }
        // Like the real SDK: the token must carry streaming, user-read-email and user-read-private.
        const sc = server.tokenScopes(token);
        if (!['streaming', 'user-read-email', 'user-read-private'].every((x) => sc.includes(x))) {
          setTimeout(() => this.emit('authentication_error', { message: 'Invalid token scopes' }), 30); resolve(true); return;
        }
        if (localStorage.getItem('shelf.mock.sdkNoPremium')) { setTimeout(() => this.emit('account_error', { message: 'Premium required' }), 30); resolve(true); return; }
        const reg = server.registerSdk(this.opts.name, (s) => this.emit('player_state_changed', s));
        this.reg = reg;
        setTimeout(() => { if (this.reg === reg) this.emit('ready', { device_id: reg.id }); }, 60);
        resolve(true);
      });
    });
  }
  disconnect() { this.reg?.off(); this.reg = null; }
  getCurrentState() { return Promise.resolve(server.sdkStateNow()); }
  activateElement() { return Promise.resolve(); }
  togglePlay() { server.sdkCommand('toggle'); return Promise.resolve(); }
  pause() { server.sdkCommand('pause'); return Promise.resolve(); }
  resume() { server.sdkCommand('resume'); return Promise.resolve(); }
  nextTrack() { server.sdkCommand('next'); return Promise.resolve(); }
  previousTrack() { server.sdkCommand('prev'); return Promise.resolve(); }
  seek(ms) { server.sdkCommand('seek', ms); return Promise.resolve(); }
  setVolume(v) { server.sdkCommand('volume', v); return Promise.resolve(); }
  getVolume() { return Promise.resolve(0.8); }
}
window.Spotify = { Player };
