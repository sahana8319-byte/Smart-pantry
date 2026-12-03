/* global importScripts, firebase, self */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

let fcmInitialized = false;

function buildAlarmNotificationOptions(payload) {
  return {
    body: payload?.notification?.body || 'Check your pantry for items nearing expiry.',
    tag: payload?.data?.notificationId || 'smart-pantry-expiry-alarm',
    renotify: true,
    requireInteraction: true,
    vibrate: [300, 150, 300, 150, 300],
    actions: [
      { action: 'open-alarm', title: 'Open Alarm' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
    data: {
      url: '/?alarm=1',
      notificationId: payload?.data?.notificationId || '',
    },
  };
}

try {
  const params = new URL(self.location.href).searchParams;
  const apiKey = params.get('apiKey');
  const authDomain = params.get('authDomain');
  const projectId = params.get('projectId');
  const storageBucket = params.get('storageBucket');
  const messagingSenderId = params.get('messagingSenderId');
  const appId = params.get('appId');

  if (apiKey && projectId && messagingSenderId && appId) {
    if (!firebase.apps.length) {
      firebase.initializeApp({
        apiKey,
        authDomain: authDomain || undefined,
        projectId,
        storageBucket: storageBucket || undefined,
        messagingSenderId,
        appId,
      });
    }
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const title = payload?.notification?.title || 'Smart Pantry Expiry Alarm';
      return self.registration.showNotification(title, buildAlarmNotificationOptions(payload));
    });
    fcmInitialized = true;
  }
} catch (err) {
  console.error('FCM service worker initialization error:', err);
}

self.addEventListener('push', (event) => {
  if (fcmInitialized || !event.data) return;
  try {
    const payload = event.data.json();
    const title = payload?.notification?.title || 'Smart Pantry Expiry Alarm';
    event.waitUntil(
      self.registration.showNotification(title, buildAlarmNotificationOptions(payload))
    );
  } catch {
    // Fallback when push payload is non-JSON
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetUrl = event.notification?.data?.url || '/?alarm=1';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus().then(() => {
            if ('navigate' in client) {
              return client.navigate(targetUrl);
            }
            return undefined;
          });
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
