self.addEventListener('push', function (event) {
  if (!event.data) return;
  let payload = { title: 'FinSpace Alert', body: 'You have a new update.', url: '/notifications' };
  try {
    payload = Object.assign(payload, event.data.json());
  } catch (e) {
    payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/brand/finspace-emblem.png',
      badge: '/brand/finspace-emblem.png',
      data: { url: payload.url || '/notifications' },
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/notifications';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
