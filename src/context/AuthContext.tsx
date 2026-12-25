import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  authFetch,
  completeRedirectSignIn,
  createAccountWithEmail,
  formatFirebaseAuthError,
  logOut,
  sendPasswordReset,
  signInWithEmail as firebaseSignInWithEmail,
  signInWithGoogle,
} from '../lib/firebase.ts';
import { clearUserOfflineData, fetchWithOfflineCache, runFullSync } from '../lib/syncEngine.ts';
import { clearDeviceSessionKey, getOrCreateDeviceSessionKey } from '../lib/securityClient.ts';
import type { Profile } from '../types/career.ts';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  authBusy: boolean;
  isRedirecting: boolean;
  authError: string | null;
  authNotice: string | null;
  clearAuthFeedback: () => void;
  signIn: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (email: string, password: string) => Promise<boolean>;
  resetPassword: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const redirectCheckedRef = useRef(false);

  const fetchProfile = async (uidOverride?: string) => {
    const uid = uidOverride || user?.uid || auth.currentUser?.uid || null;
    try {
      const result = await fetchWithOfflineCache<{ profile: Profile | null }>(uid, 'profile', '/api/v1/me');
      setProfile(result.data.profile ?? null);
    } catch {
      // Offline with no cached profile yet; keep session active
    }
  };

  useEffect(() => {
    let active = true;
    let authSettled = false;
    let redirectSettled = redirectCheckedRef.current;

    const finishLoading = () => {
      if (active && authSettled && redirectSettled) {
        setLoading(false);
      }
    };

    if (!redirectCheckedRef.current) {
      redirectCheckedRef.current = true;
      completeRedirectSignIn()
        .then((res) => {
          if (!active) return;
          if (res?.user) {
            setAuthError(null);
            setAuthNotice(null);
          }
        })
        .catch((err) => {
          if (!active) return;
          setAuthError(formatFirebaseAuthError(err));
        })
        .finally(() => {
          redirectSettled = true;
          finishLoading();
        });
    }

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      if (nextUser) {
        setIsRedirecting(false);
        setAuthNotice(null);
        await fetchProfile(nextUser.uid);
      } else {
        setProfile(null);
      }
      authSettled = true;
      finishLoading();
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Device session heartbeat & automatic idle-expiration/revocation enforcement
  useEffect(() => {
    if (!user) return;
    let active = true;
    const pingSession = async () => {
      if (!active || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      try {
        const res = await authFetch('/api/v1/security/sessions/heartbeat', {
          method: 'POST',
          body: JSON.stringify({ sessionKey: getOrCreateDeviceSessionKey() }),
        });
        if (res.status === 401) {
          const j = await res.json().catch(() => ({}));
          if (j?.revoked || j?.expired) {
            clearDeviceSessionKey();
            await logOut();
            setProfile(null);
            setAuthNotice(j.error || 'Your session ended. Please sign in again.');
          }
        }
      } catch {
        // Ignore transient offline errors
      }
    };
    pingSession();
    const id = window.setInterval(pingSession, 5 * 60_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [user]);

  const clearAuthFeedback = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const signIn = async () => {
    setAuthError(null);
    setAuthNotice(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError('You appear to be offline. Connect to the internet to sign in with Google.');
      return;
    }
    setAuthBusy(true);
    try {
      const result = await signInWithGoogle();
      if (result.redirected) {
        setIsRedirecting(true);
        setAuthNotice('Continuing with Google sign-in…');
      }
    } catch (err) {
      setIsRedirecting(false);
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const signInWithEmail = async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError('You appear to be offline. Connect to the internet to sign in.');
      return false;
    }
    setAuthBusy(true);
    try {
      await firebaseSignInWithEmail(email, password);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const signUpWithEmail = async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError('You appear to be offline. Connect to the internet to create an account.');
      return false;
    }
    setAuthBusy(true);
    try {
      await createAccountWithEmail(email, password);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const resetPassword = async (email: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError('You appear to be offline. Connect to the internet to request a password reset.');
      return false;
    }
    setAuthBusy(true);
    try {
      await sendPasswordReset(email);
      setAuthNotice('Password reset link sent. Check your inbox and spam folder.');
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const signOut = async () => {
    const uid = user?.uid || auth.currentUser?.uid || '';
    if (uid && typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        await runFullSync(uid);
      } catch {
        // Best-effort flush before clearing local device cache
      }
    }
    if (uid) {
      await clearUserOfflineData(uid);
    }
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('careeros_offline_activity_queue_v1');
        window.localStorage.removeItem('careeros_focus_timer_v1');
      }
    } catch {
      // Ignore storage errors
    }
    clearDeviceSessionKey();
    await logOut();
    setProfile(null);
    setAuthError(null);
    setAuthNotice(null);
    setIsRedirecting(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        authBusy,
        isRedirecting,
        authError,
        authNotice,
        clearAuthFeedback,
        signIn,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        signOut,
        refreshProfile: () => fetchProfile(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
