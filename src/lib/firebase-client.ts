'use client';

import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInWithCustomToken,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  emulatorHost?: string;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let emulatorConnected = false;

export function isFirebaseClientConfigured(config?: FirebasePublicConfig | null): boolean {
  return Boolean(config?.apiKey && config?.projectId);
}

export function getFirebaseClientAuth(config: FirebasePublicConfig): Auth {
  if (!isFirebaseClientConfigured(config)) {
    throw new Error('Firebase Authentication の公開設定が不足しています。');
  }
  if (!cachedApp) {
    const existing = getApps();
    cachedApp =
      existing.length > 0
        ? existing[0]
        : initializeApp({
            apiKey: config.apiKey,
            authDomain: config.authDomain,
            projectId: config.projectId,
            appId: config.appId,
          });
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  const emulatorHost = config.emulatorHost?.trim();
  if (emulatorHost && !emulatorConnected) {
    const url = emulatorHost.startsWith('http') ? emulatorHost : `http://${emulatorHost}`;
    connectAuthEmulator(cachedAuth, url, { disableWarnings: true });
    emulatorConnected = true;
  }
  return cachedAuth;
}

export async function signInWithGoogleFirebase(config: FirebasePublicConfig): Promise<string> {
  const auth = getFirebaseClientAuth(config);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const credential = await signInWithPopup(auth, provider);
    return await credential.user.getIdToken(true);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, provider);
      return '';
    }
    throw err;
  }
}

export async function refreshFirebaseIdToken(
  config: FirebasePublicConfig | null | undefined
): Promise<string | null> {
  if (!isFirebaseClientConfigured(config)) return null;
  try {
    const auth = getFirebaseClientAuth(config!);
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken(true);
  } catch {
    return null;
  }
}

export async function signOutFirebaseClient(
  config: FirebasePublicConfig | null | undefined
): Promise<void> {
  if (!isFirebaseClientConfigured(config)) return;
  try {
    const auth = getFirebaseClientAuth(config!);
    await signOut(auth);
  } catch {
    // Ignore client signOut errors when already signed out
  }
}

async function createBffSessionFromIdToken<TUser>(
  idToken: string
): Promise<{ user?: TUser; error?: string }> {
  const res = await fetch('/api/auth/session', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'X-Requested-With': 'estatescope-web',
    },
    body: JSON.stringify({}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    authenticated?: boolean;
    user?: TUser;
    error?: string;
  };
  if (!res.ok || !data.authenticated || !data.user) {
    return { error: data.error || 'セッションの確立に失敗しました。再度お試しください。' };
  }
  return { user: data.user };
}

export async function loginWithGoogleAndCreateSession<TUser>(
  config: FirebasePublicConfig
): Promise<{ user?: TUser; error?: string; redirected?: boolean }> {
  try {
    const idToken = await signInWithGoogleFirebase(config);
    if (!idToken) {
      return { redirected: true };
    }
    return await createBffSessionFromIdToken<TUser>(idToken);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { error: 'ログインがキャンセルされました。' };
    }
    const msg =
      err instanceof Error ? err.message : 'Google 認証に失敗しました。再度お試しください。';
    return { error: msg };
  }
}

export async function signInWithCustomTokenAndCreateSession<TUser>(
  config: FirebasePublicConfig,
  customToken: string
): Promise<{ user?: TUser; error?: string }> {
  try {
    const auth = getFirebaseClientAuth(config);
    const credential = await signInWithCustomToken(auth, customToken);
    const idToken = await credential.user.getIdToken(true);
    return await createBffSessionFromIdToken<TUser>(idToken);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'LINE 認証のセッション確立に失敗しました。';
    return { error: msg };
  }
}
