import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import firebaseConfig from '../../firebase-applet-config.json';
import { app, db, handleFirestoreError, OperationType } from './config';

export interface PushRegistrationResult {
  ok: boolean;
  status: 'registered' | 'browser-only' | 'denied' | 'unsupported';
  fcmSynced: boolean;
  message: string;
}

let foregroundListenerBound = false;

export function getConfiguredVapidKey(): string {
  return ((import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) ?? '').trim();
}

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export async function hasSyncedFcmToken(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  try {
    const snap = await getDoc(doc(db, 'user_fcm_tokens', userId));
    if (!snap.exists()) return false;
    const data = snap.data();
    return Array.isArray(data.tokens) && data.tokens.length > 0;
  } catch {
    return false;
  }
}

function buildMessagingServiceWorkerUrl(): string {
  const params = new URLSearchParams({
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId,
    appId: firebaseConfig.appId,
  });
  return `/firebase-messaging-sw.js?${params.toString()}`;
}

export async function registerPushMessaging(
  userId: string | null,
  isVerifiedFirebaseUser: boolean
): Promise<PushRegistrationResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      status: 'unsupported',
      fcmSynced: false,
      message: 'This browser does not support desktop or push notifications.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission !== 'granted') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    const inIframe = isRunningInIframe();
    return {
      ok: false,
      status: 'denied',
      fcmSynced: false,
      message: inIframe
        ? 'Notification permission was blocked inside the embedded preview frame. Open the app URL directly in a new browser tab to grant notification permissions and sync FCM.'
        : 'Notification permission was denied or dismissed. Allow notifications for this site in your browser settings and try again.',
    };
  }

  const vapidKey = getConfiguredVapidKey();
  const messagingSupported = await isSupported().catch(() => false);

  if (!isVerifiedFirebaseUser || !userId) {
    return {
      ok: true,
      status: 'browser-only',
      fcmSynced: false,
      message:
        'Browser notifications are active for this session. Sign in with a verified Google or Email account to sync an FCM push token.',
    };
  }

  if (!messagingSupported) {
    return {
      ok: true,
      status: 'browser-only',
      fcmSynced: false,
      message:
        'Browser notifications are enabled, but this browser environment does not support background Web Push (FCM).',
    };
  }

  if (!vapidKey) {
    return {
      ok: true,
      status: 'browser-only',
      fcmSynced: false,
      message:
        'Active-tab browser notifications are enabled. To sync a Firebase Cloud Messaging (FCM) token for closed-tab push alerts, add VITE_FIREBASE_VAPID_KEY in Settings > Secrets.',
    };
  }

  if (!('serviceWorker' in navigator)) {
    return {
      ok: true,
      status: 'browser-only',
      fcmSynced: false,
      message: 'Active-tab browser notifications enabled (Service Workers unavailable here).',
    };
  }

  try {
    const swUrl = buildMessagingServiceWorkerUrl();
    const registration = await navigator.serviceWorker.register(swUrl);
    const readyRegistration = await navigator.serviceWorker.ready;
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: readyRegistration || registration,
    });

    if (!token) {
      return {
        ok: true,
        status: 'browser-only',
        fcmSynced: false,
        message: 'Browser notifications enabled, but Firebase did not return an FCM token.',
      };
    }

    const tokenPath = `user_fcm_tokens/${userId}`;
    const tokenRef = doc(db, 'user_fcm_tokens', userId);
    try {
      const existing = await getDoc(tokenRef);
      if (!existing.exists()) {
        await setDoc(tokenRef, {
          userId,
          tokens: [token],
          updatedAt: serverTimestamp(),
        });
      } else {
        const currentTokens = Array.isArray(existing.data()?.tokens)
          ? (existing.data().tokens as unknown[]).filter((t): t is string => typeof t === 'string')
          : [];
        const dedupedTokens = [...currentTokens.filter((t) => t !== token), token].slice(-10);
        await updateDoc(tokenRef, {
          tokens: dedupedTokens,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, tokenPath);
      } catch {
        // Logged cleanly via handleFirestoreError; surfaced in return value below
      }
      return {
        ok: true,
        status: 'browser-only',
        fcmSynced: false,
        message:
          'Browser notifications are active, but saving your FCM token to Firestore was rejected.',
      };
    }

    if (!foregroundListenerBound) {
      foregroundListenerBound = true;
      onMessage(messaging, (payload) => {
        const title = payload.notification?.title ?? 'Smart Pantry Reminder';
        const body = payload.notification?.body ?? 'Check items approaching expiry.';
        void showBrowserNotification(title, body);
      });
    }

    return {
      ok: true,
      status: 'registered',
      fcmSynced: true,
      message: 'Browser notifications and Firebase Cloud Messaging (FCM) token synced successfully.',
    };
  } catch (err) {
    return {
      ok: true,
      status: 'browser-only',
      fcmSynced: false,
      message:
        err instanceof Error
          ? `Browser notifications enabled, but FCM token sync failed: ${err.message}`
          : 'Browser notifications enabled, but FCM token sync could not complete.',
    };
  }
}

export function showBrowserNotification(
  title: string,
  body: string,
  tag?: string
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, tag ? { body, tag } : { body });
    return true;
  } catch {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, tag ? { body, tag } : { body }))
        .catch(() => {});
      return true;
    }
    return false;
  }
}
