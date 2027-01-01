import { Capacitor } from '@capacitor/core';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { handleLocalApiRequest } from './localApi.ts';
import { getOrCreateDeviceSessionKey } from './securityClient.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(input: string): string {
  if (/^https?:\/\//i.test(input)) return input;
  const normalizedPath = input.startsWith('/') ? input : `/${input}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export interface GoogleSignInResult {
  redirected: boolean;
  credential?: UserCredential;
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  if (isNativeApp()) {
    await signInWithRedirect(auth, googleAuthProvider);
    return { redirected: true };
  }

  try {
    const credential = await signInWithPopup(auth, googleAuthProvider);
    return { redirected: false, credential };
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleAuthProvider);
      return { redirected: true };
    }
    throw err;
  }
}

export const completeRedirectSignIn = () => getRedirectResult(auth);

export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email.trim(), password);

export const createAccountWithEmail = (email: string, password: string) =>
  createUserWithEmailAndPassword(auth, email.trim(), password);

export const sendPasswordReset = (email: string) => sendPasswordResetEmail(auth, email.trim());

export const logOut = () => signOut(auth);

export function formatFirebaseAuthError(err: unknown): string {
  const code = getFirebaseErrorCode(err);
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for sign-in yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/network-request-failed':
      return 'Network request failed. Connect to the internet to sign in or create an account.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing. You can try again or use Email / Password.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Redirecting automatically—or use Email / Password below.';
    default:
      if (err instanceof Error && err.message.trim()) {
        return err.message;
      }
      return 'Sign-in failed. Please try again.';
  }
}

let backendDownUntil = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    backendDownUntil = 0;
  });
}

function isUnreachablePreviewOrigin(): boolean {
  if (!API_BASE_URL || typeof window === 'undefined') return false;
  try {
    const targetHost = new URL(API_BASE_URL).hostname;
    const currentHost = window.location.hostname;
    // AI Studio's `ais-pre-*` proxy requires an interactive Google preview cookie and cannot serve
    // unauthenticated cross-origin fetches from external hosts (Vercel) or native Capacitor WebViews.
    if (targetHost.startsWith('ais-pre-') && targetHost !== currentHost) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function isUsingLocalFallback(): boolean {
  return Date.now() < backendDownUntil || isUnreachablePreviewOrigin();
}

export function resetBackendCircuitBreaker(): void {
  backendDownUntil = 0;
}

function isLocalApiPath(input: string): boolean {
  if (input.startsWith('/api/v1/')) return true;
  if (API_BASE_URL && input.startsWith(`${API_BASE_URL}/api/v1/`)) return true;
  return false;
}

function normalizeRelativeApiPath(input: string): string {
  if (API_BASE_URL && input.startsWith(`${API_BASE_URL}/`)) {
    return input.slice(API_BASE_URL.length);
  }
  return input.startsWith('/') ? input : `/${input}`;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const localEligible = isLocalApiPath(input);

  const runLocalFallback = async (): Promise<Response> => {
    const uid = user?.uid || 'local-device-user';
    const email = user?.email || '';
    const displayName = user?.displayName || '';
    return handleLocalApiRequest(
      { userId: uid, email, displayName },
      normalizeRelativeApiPath(input),
      init,
    );
  };

  if (!user) {
    if (localEligible) {
      return runLocalFallback();
    }
    throw new Error('Please sign in to continue.');
  }

  // Skip doomed cross-origin preflights when external Vercel/APK builds point at an auth-gated ais-pre proxy,
  // or while the recent failure circuit breaker is active.
  if (localEligible && (Date.now() < backendDownUntil || isUnreachablePreviewOrigin())) {
    return runLocalFallback();
  }

  // If browser explicitly reports offline, skip doomed network call cleanly
  if (localEligible && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return runLocalFallback();
  }

  const getRequestTimeoutMs = (url: string): number => {
    const isSlowEndpoint =
      url.includes('/ai/') ||
      url.includes('/github-sync/') ||
      url.includes('/files') ||
      url.includes('/security/export-encrypted') ||
      url.includes('/export');
    if (isSlowEndpoint) return 30_000;
    return isNativeApp() ? 5_000 : 8_000;
  };

  const doRequest = async (forceRefresh: boolean): Promise<Response> => {
    const token = await user.getIdToken(forceRefresh);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('X-CareerOS-Session')) {
      headers.set('X-CareerOS-Session', getOrCreateDeviceSessionKey());
    }
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const controller = new AbortController();
    const timeoutMs = getRequestTimeoutMs(input);
    const timeoutId = localEligible ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fetch(resolveApiUrl(input), {
        ...init,
        headers,
        signal: init.signal || controller.signal,
      });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };

  try {
    let res = await doRequest(false);
    if (res.status === 401) {
      res = await doRequest(true);
    }

    if (localEligible) {
      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const isContentRoute = input.includes('/content') || input.includes('/watcher-script');
      const isGatewayOutage = res.status === 502 || res.status === 503 || res.status === 504 || res.status === 0;
      const isMissingApiProxy = res.status === 405 || (!isJson && (res.status === 404 || res.status === 200) && !isContentRoute);
      const isNonJsonResponse = !isContentRoute && !isJson;

      if (isGatewayOutage || isMissingApiProxy || isNonJsonResponse) {
        backendDownUntil = Date.now() + 30_000;
        return runLocalFallback();
      }

      // Live backend responded normally with JSON (including 4xx/500 API errors)
      backendDownUntil = 0;
    }

    return res;
  } catch {
    if (localEligible) {
      backendDownUntil = Date.now() + 30_000;
      return runLocalFallback();
    }
    throw new Error('Unable to reach server. Please try again.');
  }
}
