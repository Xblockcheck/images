(function () {
  try {
    var s = document.currentScript;
    var v = s && s.getAttribute('data-v');
    if (!v) return;
    var q = new URLSearchParams(location.search);
    var body = JSON.stringify({
      t: 'lpv', v: v,
      us: (q.get('utm_source') || '').slice(0, 40),
      um: (q.get('utm_medium') || '').slice(0, 40),
      uc: (q.get('utm_content') || '').slice(0, 60)
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/track.php', new Blob([body], { type: 'application/json' }));
    } else {
      fetch('/track.php', { method: 'POST', body: body, headers: { 'Content-Type': 'application/json' }, keepalive: true });
    }
  } catch (e) {}
})();
