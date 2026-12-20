"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Cloud,
  Copy,
  Database,
  KeyRound,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { forceSyncNow, useCloudSyncStatus } from "../../../lib/cloudSync";
import { RiseText } from "../motion";
import { resetDay } from "../store";
import { RESETTERS } from "../kv";
import { toggleTheme, useTheme } from "../theme";
import GoogleHealthConnect from "./GoogleHealthConnect";
import HealthConnectWebhookCard from "./HealthConnectWebhookCard";
import StravaConnect, { STRAVA_ORANGE, StravaGlyph } from "./StravaConnect";
import type { StravaStatusResponse } from "../data/strava";
import PWAInstallButton from "../../pwa/PWAInstallButton";

interface AuthStatusResponse {
  configured: boolean;
  hasClientId?: boolean;
  hasClientSecret?: boolean;
  connected: boolean;
  grantedScopes: string[];
}

const GOOGLE_HEALTH_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.nutrition.readonly",
];

export default function SettingsPage({ onClearAll }: { onClearAll: () => void }) {
  const { user, signOutUser } = useAuth();
  const sync = useCloudSyncStatus();
  const dark = useTheme() === "dark";
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [stravaStatus, setStravaStatus] = useState<StravaStatusResponse | null>(null);
  const [demoRestored, setDemoRestored] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const callbackUrl =
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : "/auth/callback";

  useEffect(() => {
    let active = true;
    fetch("/api/auth/status", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AuthStatusResponse | null) => {
        if (active && data) setAuthStatus(data);
      })
      .catch(() => {
        // ignore fetch error
      });
    fetch("/api/strava/status", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: StravaStatusResponse | null) => {
        if (active && data) setStravaStatus(data);
      })
      .catch(() => {
        // ignore fetch error
      });
    return () => {
      active = false;
    };
  }, []);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRestoreDemo = () => {
    resetDay();
    RESETTERS.forEach((r) => r());
    setDemoRestored(true);
    window.setTimeout(() => setDemoRestored(false), 2600);
  };

  const hasId = authStatus?.hasClientId ?? authStatus?.configured ?? false;
  const hasSecret = authStatus?.hasClientSecret ?? authStatus?.configured ?? false;

  return (
    <div className="space-y-5 pb-10">
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="pt-1"
      >
        <p className="text-[11px] font-semibold tracking-[0.18em] text-[var(--dl-ink-3)] uppercase">
          Settings
        </p>
        <h1 className="dl-display mt-1.5 text-[38px] leading-[1.02] tracking-[-0.02em] text-[var(--dl-ink)] sm:text-[48px]">
          <RiseText text="Preferences & data" />
        </h1>
        <p className="mt-2 max-w-[560px] text-[13.5px] leading-relaxed text-[var(--dl-ink-3)]">
          Manage your Google Health API credentials status, demo data, reset controls, and appearance.
        </p>
      </motion.header>

      {/* Signed-in Google Account */}
      {user && (
        <section
          className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border p-5 sm:p-6"
          style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || "Profile"}
                referrerPolicy="no-referrer"
                className="h-12 w-12 shrink-0 rounded-2xl object-cover shadow-sm"
              />
            ) : (
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[18px] font-bold text-white"
                style={{ background: "var(--dl-primary)" }}
              >
                {(user.displayName || user.email || "U").charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-[var(--dl-ink)]">
                {user.displayName || "Google User"}
              </p>
              <p className="truncate text-[12.5px] text-[var(--dl-ink-3)]">
                {user.email}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-medium">
                <Cloud
                  className={`h-3.5 w-3.5 ${
                    sync.state === "synced"
                      ? "text-emerald-500"
                      : sync.state === "error"
                        ? "text-rose-500"
                        : "text-[var(--dl-primary)]"
                  }`}
                />
                <span
                  className={
                    sync.state === "synced"
                      ? "text-emerald-500"
                      : sync.state === "error"
                        ? "text-rose-500"
                        : "text-[var(--dl-ink-3)]"
                  }
                >
                  {sync.state === "syncing"
                    ? "Syncing across devices…"
                    : sync.state === "synced"
                      ? "Synced across devices"
                      : sync.state === "error"
                        ? "Sync paused — tap Sync now"
                        : "Cloud sync ready"}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={sync.state === "syncing"}
              onClick={() => void forceSyncNow()}
              className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sync.state === "syncing" ? "animate-spin" : ""}`} />
              Sync now
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </section>
      )}

      {/* Install Android App / PWA */}
      <PWAInstallButton variant="card" />

      {/* Google Health OAuth & Server Secrets Status */}
      <section
        className="rounded-[24px] border p-5 sm:p-6"
        style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: "var(--dl-primary-soft)", color: "var(--dl-primary)" }}
            >
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--dl-ink)]">
                Google Health API credentials
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--dl-ink-3)]">
                Server-side OAuth environment variables for <code className="text-[12px]">health.googleapis.com</code>.
              </p>
            </div>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold"
            style={{
              background:
                hasId && hasSecret
                  ? "color-mix(in srgb, #10b981 16%, transparent)"
                  : "color-mix(in srgb, #f59e0b 16%, transparent)",
              color: hasId && hasSecret ? "#10b981" : "#f59e0b",
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {authStatus === null
              ? "Checking..."
              : hasId && hasSecret
                ? "Server secrets set"
                : "Action needed"}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            { name: "GOOGLE_HEALTH_CLIENT_ID", ok: hasId, label: "OAuth 2.0 Web Client ID" },
            { name: "GOOGLE_HEALTH_CLIENT_SECRET", ok: hasSecret, label: "OAuth 2.0 Client Secret" },
          ].map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
              style={{ background: "var(--dl-surface-2)", borderColor: "var(--dl-line)" }}
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-[12px] font-semibold text-[var(--dl-ink)]">
                  {item.name}
                </p>
                <p className="mt-0.5 text-[11.5px] text-[var(--dl-ink-3)]">{item.label}</p>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  background: item.ok
                    ? "color-mix(in srgb, #10b981 18%, transparent)"
                    : "color-mix(in srgb, #f43f5e 16%, transparent)",
                  color: item.ok ? "#10b981" : "#f43f5e",
                }}
              >
                {authStatus === null ? "—" : item.ok ? "Configured" : "Not set"}
              </span>
            </div>
          ))}
        </div>

        <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--dl-ink-3)]">
          For security, client secrets are never entered or stored in the browser. To update{" "}
          <span className="font-mono text-[11.5px] text-[var(--dl-ink-2)]">GOOGLE_HEALTH_CLIENT_ID</span>{" "}
          or{" "}
          <span className="font-mono text-[11.5px] text-[var(--dl-ink-2)]">GOOGLE_HEALTH_CLIENT_SECRET</span>,
          open <strong>AI Studio → Settings &gt; Secrets</strong> (or{" "}
          <strong>Vercel → Project Settings → Environment Variables</strong>).
        </p>

        <div className="mt-4 space-y-2 border-t pt-4" style={{ borderColor: "var(--dl-line)" }}>
          <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--dl-ink-3)] uppercase">
            Authorized redirect URI
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate rounded-xl px-3 py-2 text-[12px] text-[var(--dl-ink-2)]"
              style={{ background: "var(--dl-surface-2)" }}
            >
              {callbackUrl}
            </code>
            <button
              type="button"
              onClick={() => copyText("redirect", callbackUrl)}
              className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
            >
              {copiedKey === "redirect" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "redirect" ? "Copied" : "Copy URI"}
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-2 border-t pt-4" style={{ borderColor: "var(--dl-line)" }}>
          <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--dl-ink-3)] uppercase">
            Required Google Health scopes
          </p>
          <div className="space-y-1.5">
            {GOOGLE_HEALTH_SCOPES.map((scope) => (
              <div
                key={scope}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2"
                style={{ background: "var(--dl-surface-2)" }}
              >
                <code className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--dl-ink-2)]">
                  {scope}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(scope, scope)}
                  className="shrink-0 rounded-lg p-1.5 text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface)] hover:text-[var(--dl-ink)]"
                  title="Copy scope"
                  aria-label={`Copy ${scope}`}
                >
                  {copiedKey === scope ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <GoogleHealthConnect />
        </div>
      </section>

      {/* Health Connect Webhook (mcnaveen/health-connect-webhook) */}
      <section
        className="rounded-[24px] border p-5 sm:p-6"
        style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
      >
        <div className="mb-4">
          <h2 className="text-[16px] font-semibold text-[var(--dl-ink)]">
            Health Connect Webhook
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--dl-ink-3)]">
            Connect Samsung Health, Google Fit, Fitbit, Garmin & more through the open-source{" "}
            <a
              href="https://github.com/mcnaveen/health-connect-webhook"
              target="_blank"
              rel="noreferrer"
              className="underline decoration-dotted hover:text-[var(--dl-ink)]"
            >
              health-connect-webhook
            </a>{" "}
            app.
          </p>
        </div>
        <HealthConnectWebhookCard defaultExpanded />
      </section>

      {/* Strava Integration */}
      <section
        className="rounded-[24px] border p-5 sm:p-6"
        style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white shadow-xs"
              style={{ background: STRAVA_ORANGE }}
            >
              <StravaGlyph className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--dl-ink)]">
                Strava integration
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--dl-ink-3)]">
                Server-side OAuth credentials and webhook setup for{" "}
                <code className="text-[12px]">strava.com/settings/api</code>.
              </p>
            </div>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold"
            style={{
              background: stravaStatus?.configured
                ? "color-mix(in srgb, #10b981 16%, transparent)"
                : "color-mix(in srgb, #f59e0b 16%, transparent)",
              color: stravaStatus?.configured ? "#10b981" : "#f59e0b",
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {stravaStatus === null
              ? "Checking..."
              : stravaStatus.configured
                ? "Server secrets set"
                : "Action needed"}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            {
              name: "STRAVA_CLIENT_ID",
              ok: Boolean(stravaStatus?.hasClientId),
              label: "Strava App Client ID",
            },
            {
              name: "STRAVA_CLIENT_SECRET",
              ok: Boolean(stravaStatus?.hasClientSecret),
              label: "Strava App Client Secret",
            },
            {
              name: "STRAVA_WEBHOOK_VERIFY_TOKEN",
              ok: Boolean(stravaStatus?.hasWebhookToken),
              label: "Optional webhook verify token",
            },
          ].map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3"
              style={{ background: "var(--dl-surface-2)", borderColor: "var(--dl-line)" }}
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-[11.5px] font-semibold text-[var(--dl-ink)]">
                  {item.name}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[var(--dl-ink-3)]">{item.label}</p>
              </div>
              <span
                className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                style={{
                  background: item.ok
                    ? "color-mix(in srgb, #10b981 18%, transparent)"
                    : "color-mix(in srgb, #f43f5e 16%, transparent)",
                  color: item.ok ? "#10b981" : "#f43f5e",
                }}
              >
                {stravaStatus === null ? "—" : item.ok ? "Set" : "Not set"}
              </span>
            </div>
          ))}
        </div>

        <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--dl-ink-3)]">
          Strava secrets stay strictly on the server and are never exposed to the browser. Add them in{" "}
          <strong>AI Studio → Settings &gt; Secrets</strong> (or{" "}
          <strong>Vercel → Project Settings → Environment Variables</strong>).
        </p>

        <div className="mt-4">
          <StravaConnect onStatusChange={setStravaStatus} />
        </div>
      </section>

      {/* Data & Demo controls */}
      <section
        className="rounded-[24px] border p-5 sm:p-6"
        style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
      >
        <div className="flex items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{ background: "var(--dl-surface-2)", color: "var(--dl-ink-2)" }}
          >
            <Database className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--dl-ink)]">Data & demo controls</h2>
            <p className="mt-0.5 text-[13px] text-[var(--dl-ink-3)]">
              Restore the sample demo workspace or wipe all saved planner records to start fresh from 0.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div
            className="flex flex-col justify-between gap-3 rounded-2xl border p-4"
            style={{ background: "var(--dl-surface-2)", borderColor: "var(--dl-line)" }}
          >
            <div>
              <p className="text-[14px] font-semibold text-[var(--dl-ink)]">Restore demo data</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--dl-ink-3)]">
                Reloads sample tasks, habits, health stats, money budgets, books, and journal entries.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRestoreDemo}
                className="dl-btn dl-btn-sm whitespace-nowrap"
                style={{
                  background: "var(--dl-surface)",
                  color: "var(--dl-ink)",
                  border: "1px solid var(--dl-line)",
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Load demo data
              </button>
              {demoRestored && (
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-500">
                  <Check className="h-3.5 w-3.5" /> Restored
                </span>
              )}
            </div>
          </div>

          <div
            className="flex flex-col justify-between gap-3 rounded-2xl border p-4"
            style={{
              background: "color-mix(in srgb, var(--dl-coral-soft) 55%, var(--dl-surface-2))",
              borderColor: "color-mix(in srgb, var(--dl-coral) 30%, var(--dl-line))",
            }}
          >
            <div>
              <p className="text-[14px] font-semibold text-[var(--dl-ink)]">Clear all data</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--dl-ink-3)]">
                Clears tasks, blocks, habits, notes, calendar events, health logs, money, Ledger Pro accounts & entries, library, and journal.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={onClearAll}
                className="dl-btn dl-btn-sm whitespace-nowrap text-white"
                style={{ background: "var(--dl-coral)" }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all data (start from 0)
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Appearance */}
      <section
        className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border p-5 sm:p-6"
        style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
      >
        <div className="flex items-center gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{ background: "var(--dl-surface-2)", color: "var(--dl-ink-2)" }}
          >
            {dark ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--dl-ink)]">Appearance</h2>
            <p className="text-[12.5px] text-[var(--dl-ink-3)]">
              Currently using {dark ? "dark" : "light"} mode.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="dl-btn dl-btn-sm"
          style={{
            background: "var(--dl-surface-2)",
            color: "var(--dl-ink)",
            border: "1px solid var(--dl-line)",
          }}
        >
          {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          Switch to {dark ? "light" : "dark"} mode
        </button>
      </section>
    </div>
  );
}
