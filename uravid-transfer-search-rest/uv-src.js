/* uv_src first-touch attribution: localStorage 30 days (2026-12-11).
   Priority: stored UTM > current UTM > stored referrer > current referrer > direct.
   A 'direct' record is weak and is replaced by any later UTM/referrer touch. */
(function () {
  function classifyRf() {
    try {
      if (!document.referrer) return '';
      var rh = new URL(document.referrer).hostname;
      if (!rh || rh === location.hostname) return '';
      if (rh.indexOf('google') !== -1) return 'google';
      if (rh.indexOf('yahoo') !== -1) return 'yahoo';
      if (rh.indexOf('bing') !== -1) return 'bing';
      if (rh === 't.co' || rh.indexOf('x.com') !== -1) return 'x';
      if (rh.indexOf('bsky') !== -1) return 'bluesky';
      return rh.slice(0, 60);
    } catch (e) { return ''; }
  }
  function hasUtm(o) { return !!(o && (o.us || o.um || o.uc)); }
  function readStored() {
    var raw = null;
    try { raw = localStorage.getItem('uv_src'); } catch (e) {}
    if (!raw) { try { raw = sessionStorage.getItem('uv_src'); } catch (e) {} }
    if (!raw) return null;
    try {
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return null;
      var now = Date.now();
      if (o.ts && now - o.ts > 30 * 24 * 3600 * 1000) return null; // expired
      if (!o.ts) o.ts = now; // legacy record: start the 30-day window at migration
      return o;
    } catch (e) { return null; }
  }
  function save(o) {
    try { localStorage.setItem('uv_src', JSON.stringify(o)); } catch (e) {}
    try { sessionStorage.setItem('uv_src', JSON.stringify(o)); } catch (e) {}
  }
  try {
    var sp = new URLSearchParams(location.search);
    var cur = {
      us: sp.get('utm_source') || '', um: sp.get('utm_medium') || '',
      uc: sp.get('utm_campaign') || sp.get('utm_content') || '',
      ucmp: sp.get('utm_campaign') || '', ucon: sp.get('utm_content') || '',
      rf: classifyRf(), ts: Date.now()
    };
    var stored = readStored();
    var out;
    if (hasUtm(stored)) {
      out = stored;
      if (cur.us && cur.us === stored.us) { // same source: fill blanks only
        out.um = out.um || cur.um; out.uc = out.uc || cur.uc;
        out.ucmp = out.ucmp || cur.ucmp; out.ucon = out.ucon || cur.ucon;
      }
      out.rf = out.rf || cur.rf;
    } else if (hasUtm(cur)) {
      out = cur;
    } else if (stored && stored.rf && stored.rf !== 'direct') {
      out = stored;
    } else if (cur.rf) {
      out = cur;
    } else if (stored && stored.rf === 'direct') {
      out = stored;
    } else {
      out = { us: '', um: '', uc: '', ucmp: '', ucon: '', rf: 'direct', ts: Date.now() };
    }
    save(out);
    window.__uvSrc = out;
  } catch (e) {}
})();
