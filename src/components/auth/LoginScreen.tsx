"use client";

import { motion } from "framer-motion";
import { Loader2, Moon, Sun } from "lucide-react";
import { useAuth } from "./AuthContext";
import { toggleTheme, useTheme } from "../planner/theme";

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export default function LoginScreen() {
  const { signInWithGoogle, signInWithGoogleRedirect, signingIn, authError } = useAuth();
  const dark = useTheme() === "dark";
  const canRedirect = (() => {
    try {
      return typeof window !== "undefined" && window.self === window.top;
    } catch {
      return false;
    }
  })();

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden p-5"
      style={{ background: "var(--dl-bg)", color: "var(--dl-ink)" }}
    >
      {/* Ambient soft color glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full opacity-35 blur-3xl"
        style={{ background: "radial-gradient(circle, #3b5bdb 0%, transparent 70%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -bottom-24 h-[420px] w-[420px] rounded-full opacity-25 blur-3xl"
        style={{ background: "radial-gradient(circle, #10b981 0%, transparent 70%)" }}
      />

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
        className="fixed top-[max(16px,env(safe-area-inset-top))] right-[max(16px,env(safe-area-inset-right))] z-10 flex h-11 w-11 items-center justify-center rounded-full border transition-colors hover:bg-[var(--dl-surface-2)]"
        style={{
          background: "var(--dl-surface)",
          borderColor: "var(--dl-line)",
          color: "var(--dl-ink-2)",
        }}
      >
        {dark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
      </button>

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="dl-glass-sheet relative z-10 w-full max-w-[420px] rounded-[28px] border p-7 shadow-2xl sm:p-9"
      >
        <div className="mb-4 flex items-center gap-2.5">
          <img
            src="/pwa-192x192.png"
            alt="Dayline app icon"
            className="h-10 w-10 rounded-[12px] shadow-md"
          />
          <p className="text-[11.5px] font-semibold tracking-[0.2em] text-[var(--dl-ink-3)] uppercase">
            Dayline
          </p>
        </div>
        <h1 className="dl-display text-[clamp(2.2rem,10vw,3rem)] leading-[1.03] tracking-[-0.02em] text-[var(--dl-ink)]">
          Your calm day, waiting.
        </h1>
        <p className="mt-3 text-[14px] leading-relaxed text-[var(--dl-ink-3)]">
          Sign in with your Google account to open your planner, health dashboard, library, and Ledger Pro.
        </p>

        <motion.button
          type="button"
          onClick={() => void signInWithGoogle()}
          disabled={signingIn}
          whileHover={{ y: -2, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          transition={{ type: "spring", stiffness: 380, damping: 24 }}
          className="mt-7 flex h-12 w-full items-center justify-center gap-3 rounded-2xl border px-5 text-[14.5px] font-semibold shadow-sm transition-shadow hover:shadow-md disabled:cursor-not-allowed disabled:opacity-65"
          style={{
            background: "var(--dl-surface-2)",
            borderColor: "var(--dl-line)",
            color: "var(--dl-ink)",
          }}
        >
          {signingIn ? (
            <Loader2 className="h-5 w-5 animate-spin text-[var(--dl-primary)]" />
          ) : (
            <GoogleGlyph />
          )}
          {signingIn ? "Signing in…" : "Continue with Google"}
        </motion.button>

        {authError && (
          <div className="mt-3 text-center">
            <p role="alert" className="text-[12.5px] font-medium text-rose-500">
              {authError}
            </p>
            {canRedirect && (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogleRedirect()}
                className="mt-2 text-[12.5px] font-semibold text-[var(--dl-primary)] underline underline-offset-4 transition-opacity hover:opacity-80 disabled:opacity-50"
              >
                Sign in without pop-up
              </button>
            )}
          </div>
        )}

        <p className="mt-5 text-center text-[11.5px] text-[var(--dl-ink-3)]">
          Protected by Google Sign-In
        </p>
      </motion.div>
    </div>
  );
}
