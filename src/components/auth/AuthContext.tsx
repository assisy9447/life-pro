"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import { auth, googleProvider, syncUserProfile } from "../../lib/firebase";
import { startCloudSync, stopCloudSync } from "../../lib/cloudSync";

const REDIRECT_FLAG_KEY = "dayline_pending_google_redirect";

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isInIframe(): boolean {
  try {
    return typeof window !== "undefined" && window.self !== window.top;
  } catch {
    return true;
  }
}

function getAuthErrorCode(err: unknown): string {
  return err && typeof err === "object" && "code" in err
    ? String((err as { code: unknown }).code)
    : "";
}

function friendlyAuthError(err: unknown): string {
  const code = getAuthErrorCode(err);
  if (code === "auth/popup-closed-by-user") return "Sign-in cancelled before finishing.";
  if (code === "auth/popup-blocked") {
    return isInIframe()
      ? "Pop-up was blocked. Allow pop-ups for this site or open the app in a new tab."
      : "Pop-up was blocked. Allow pop-ups or use redirect sign-in below.";
  }
  if (code === "auth/network-request-failed") return "Network error. Check your connection and try again.";
  if (code === "auth/unauthorized-domain") {
    return "This domain isn't authorized for Google Sign-In yet in Firebase Auth.";
  }
  return err instanceof Error ? err.message : "Could not sign in with Google.";
}

function setRedirectFlag(pending: boolean) {
  try {
    if (pending) sessionStorage.setItem(REDIRECT_FLAG_KEY, "1");
    else sessionStorage.removeItem(REDIRECT_FLAG_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function consumeRedirectFlag(): boolean {
  try {
    const val = sessionStorage.getItem(REDIRECT_FLAG_KEY) === "1";
    sessionStorage.removeItem(REDIRECT_FLAG_KEY);
    return val;
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let redirectSettled = false;
    let latestUser: User | null = null;
    let authStateSeen = false;
    const hadPendingRedirect = consumeRedirectFlag();

    const maybeFinishBoot = () => {
      if (!active) return;
      if (redirectSettled && authStateSeen) {
        setAuthReady(true);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return;
      latestUser = nextUser;
      authStateSeen = true;
      setUser(nextUser);
      if (nextUser) {
        startCloudSync(nextUser);
      } else {
        stopCloudSync();
      }
      maybeFinishBoot();
    });

    // Resolve any pending Google redirect before revealing the login screen
    void getRedirectResult(auth)
      .then((cred) => {
        if (!active) return;
        if (cred?.user) {
          setUser(cred.user);
          latestUser = cred.user;
          void syncUserProfile(cred.user).catch((syncErr) => {
            console.error("Profile sync failed:", syncErr);
          });
        } else if (hadPendingRedirect && !latestUser && !auth.currentUser) {
          // Browsers that partition third-party storage drop cross-origin redirect sessions
          setAuthError(
            "Your browser blocked the sign-in session from returning after redirect. Allow pop-ups for this site and tap Continue with Google (or set up same-origin auth on Vercel).",
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(friendlyAuthError(err));
      })
      .finally(() => {
        redirectSettled = true;
        maybeFinishBoot();
      });

    // Safety net so the app never hangs on a slow/blocked redirect check
    const fallbackTimer = window.setTimeout(() => {
      if (active) setAuthReady(true);
    }, 3500);

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  const signInWithGoogleRedirect = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    setRedirectFlag(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setRedirectFlag(false);
      setAuthError(friendlyAuthError(err));
      setSigningIn(false);
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        // Persist user profile & isolated PII record cleanly without blocking UI login
        void syncUserProfile(cred.user).catch((syncErr) => {
          console.error("Profile sync failed:", syncErr);
        });
      }
      setSigningIn(false);
    } catch (err) {
      const code = getAuthErrorCode(err);
      const shouldRedirect =
        !isInIframe() &&
        (code === "auth/popup-blocked" ||
          code === "auth/operation-not-supported-in-this-environment");

      if (shouldRedirect) {
        setRedirectFlag(true);
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setRedirectFlag(false);
          setAuthError(friendlyAuthError(redirectErr));
          setSigningIn(false);
          return;
        }
      }

      setAuthError(friendlyAuthError(err));
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setRedirectFlag(false);
    stopCloudSync();
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(friendlyAuthError(err));
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        signInWithGoogleRedirect,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
