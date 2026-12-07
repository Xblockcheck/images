(function () {
  try {
    if (/(?:^|;\s*)uravid_admin=1(?:;|$)/.test(document.cookie)) return;
    var s = document.currentScript;
    var v = s && s.getAttribute('data-v');
    if (!v) return;
    function send(obj) {
      var body = JSON.stringify(obj);
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/track.php', new Blob([body], { type: 'application/json' }));
      } else {
        fetch('/track.php', { method: 'POST', body: body, headers: { 'Content-Type': 'application/json' }, keepalive: true });
      }
    }
    var key = 'uv_lpv_' + v;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      var q = new URLSearchParams(location.search);
      send({
        t: 'lpv', v: v,
        us: (q.get('utm_source') || '').slice(0, 40),
        um: (q.get('utm_medium') || '').slice(0, 40),
        uc: (q.get('utm_content') || '').slice(0, 60)
      });
    }
    var lastClick = 0;
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      var h = a.getAttribute('href') || '';
      if (h.indexOf('mfco.link') === -1 && h.indexOf('myfans.jp') === -1) return;
      var now = Date.now();
      if (now - lastClick < 30000) return;
      lastClick = now;
      var uv=null;try{uv=JSON.parse(sessionStorage.getItem('uv_src')||'null');}catch(e){} send({ t: 'click', v: v, p: '/v/', us:(uv&&uv.us)||'', um:(uv&&uv.um)||'', uc:(uv&&uv.uc)||'', rf:(uv&&uv.rf)||'' });
    }, true);
  } catch (e) {}
})();
