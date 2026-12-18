/* Sign-in (build 12): one LivingSeed sign-in for everything.
   The LivingSeed session is kept on this site (liberialabors.github.io) by LivingSeed Meetings.
   This file asks LivingSeed Meetings for a short Outreach pass and sends it with every call.
   Nobody signs in here any more: without a LivingSeed session the app opens the LivingSeed sign-in page. */
(function () {
  'use strict';
  var cfg = window.OT_CONFIG || {}, LS_KEY = 'ls_session', PASS_KEY = 'ot.pass';
  var listeners = { signedIn: null, lost: null };
  var getting = null;

  function store(name) { try { return window[name]; } catch (e) { return null; } }
  function lsSession() {
    try { return JSON.parse((store('sessionStorage') && sessionStorage.getItem(LS_KEY)) || (store('localStorage') && localStorage.getItem(LS_KEY)) || 'null'); } catch (e) { return null; }
  }
  function where() { var s = lsSession(); return s && s.notMine ? 'sessionStorage' : 'localStorage'; }
  function loadPass() { try { return JSON.parse(sessionStorage.getItem(PASS_KEY) || localStorage.getItem(PASS_KEY) || 'null'); } catch (e) { return null; } }
  function savePass(p) { try { window[where()].setItem(PASS_KEY, JSON.stringify(p)); } catch (e) { /* private mode: memory only */ } }
  function clearPass() { pass = null; try { sessionStorage.removeItem(PASS_KEY); localStorage.removeItem(PASS_KEY); } catch (e) { /* ignore */ } }
  function clearLs() { try { sessionStorage.removeItem(LS_KEY); localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ } }
  var pass = loadPass();

  function claims(p) {
    try { var b = String(p.pass).split('.')[0].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(b)))); } catch (e) { return {}; }
  }
  function fail(code, message) { var e = new Error(message); e.code = code; return e; }

  /** A pass that is still good for 5 minutes, or a fresh one from LivingSeed. */
  function getPass(force) {
    var s = lsSession();
    if (!s || !s.token) return Promise.resolve(null);
    if (!force && pass && pass.exp > Date.now() + 5 * 60000) return Promise.resolve(pass);
    if (getting) return getting;
    getting = fetch(cfg.LS_API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', credentials: 'omit', cache: 'no-store',
      body: JSON.stringify({ fn: 'outreachPass', args: [], token: s.token })
    }).then(function (r) { return r.json(); }, function () {
      getting = null;
      if (pass && pass.exp > Date.now()) return { ok: true, result: pass };   // offline: keep using a pass that has not run out
      throw fail('OFFLINE', 'No connection to the server. Check your internet and try again.');
    }).then(function (j) {
      getting = null;
      if (j.ok) {
        pass = j.result; savePass(pass);
        return pass;
      }
      if (j.code === 'AUTH') { clearLs(); clearPass(); throw fail('AUTH_REQUIRED', j.error || 'Please sign in again.'); }
      if (j.code === 'DENIED') { clearPass(); throw fail('NOT_REGISTERED', j.error || 'You have no access to the Outreach Tracker.'); }
      throw fail('SERVER_ERROR', j.error || 'LivingSeed did not answer. Try again.');
    }, function (e) { getting = null; throw e; });
    return getting;
  }
  function wire(p) { return p ? { type: 'livingseed', token: p.pass } : null; }

  window.Auth = {
    on: function (name, fn) { listeners[name] = fn; },
    has: function () { var s = lsSession(); return !!(s && s.token); },
    isShared: function () { var s = lsSession(); return !!(s && s.notMine); },
    sessionToken: function () { return null; },
    googleAvailable: function () { return false; },
    /** Calls the LivingSeed Meetings API with this phone's LivingSeed sign-in (e.g. 'geo' for Region › Zone › Field). */
    hub: function (fn) {
      var ses = lsSession();
      if (!ses || !ses.token) return Promise.reject(new Error('Sign in to LivingSeed first.'));
      return fetch(cfg.LS_API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', credentials: 'omit', cache: 'no-store',
        body: JSON.stringify({ fn: fn, args: [], token: ses.token }) })
        .then(function (r) { return r.json(); }, function () { throw new Error('No connection to LivingSeed. Try again.'); })
        .then(function (j) { if (!j.ok) throw new Error(j.error || 'LivingSeed did not answer.'); return j.result; });
    },
    /** True when this person also uses LivingSeed Meetings (for the link back). */
    usesMeetings: function () { return !!(pass && claims(pass).m); },
    loginUrl: function () { return cfg.LS_LOGIN_URL || '../meetings/'; },
    /** The auth object for the next API call. */
    current: function () {
      return getPass(false).then(wire, function (e) {
        if (e.code === 'AUTH_REQUIRED' || e.code === 'NOT_REGISTERED') window.Auth.lost(e);
        throw e;
      });
    },
    renew: function () { return getPass(true).then(wire, function () { return null; }); },
    renderGoogleButton: function () { return Promise.reject(new Error('Sign in through LivingSeed.')); },
    startSession: function () { /* sign-in happens in LivingSeed Meetings */ },
    /** Signing out here signs out of LivingSeed on this phone too (one sign-in). */
    signOut: function () {
      clearPass(); clearLs();
      if (window.Api && window.Api.store) window.Api.store.clear();
    },
    /** The Outreach server refused the pass. The LivingSeed session stays (LivingSeed ends it itself), so the reason can be shown. */
    lost: function (err) {
      clearPass();
      if (listeners.lost) listeners.lost(err);
    }
  };
})();
