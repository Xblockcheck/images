/* uravid service worker: Web Push notifications (2026-12-06) */
self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  var title = data.title || 'uravid';
  var options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'uravid-new',
    data: { url: data.url || 'https://uravid.com/#/favorites' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || 'https://uravid.com/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url.indexOf('https://uravid.com') === 0 && 'focus' in c) {
          if ('navigate' in c) { c.navigate(url); }
          return c.focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});
