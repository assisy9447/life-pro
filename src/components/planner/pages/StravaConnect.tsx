"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  LogOut,
  RefreshCw,
  Webhook,
} from "lucide-react";
import {
  clearStravaLocalData,
  mergeStravaActivities,
  stravaStore,
  type StravaRateLimit,
  type StravaStatusResponse,
  type StravaSyncResponse,
} from "../data/strava";

export const STRAVA_ORANGE = "#FC4C02";

export function StravaGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
    </svg>
  );
}

export function PoweredByStravaBadge({ className = "" }: { className?: string }) {
  return (
    <a
      href="https://www.strava.com"
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-1.5 text-[10.5px] font-bold tracking-[0.09em] uppercase transition-opacity hover:opacity-80 ${className}`}
      style={{ color: STRAVA_ORANGE }}
    >
      <StravaGlyph className="h-3.5 w-3.5" />
      <span>Powered by Strava</span>
    </a>
  );
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

interface StravaConnectProps {
  compact?: boolean;
  onStatusChange?: (status: StravaStatusResponse | null) => void;
  onSynced?: (res: StravaSyncResponse) => void;
}

export default function StravaConnect({
  compact = false,
  onStatusChange,
  onSynced,
}: StravaConnectProps) {
  const local = stravaStore.use();
  const [status, setStatus] = useState<StravaStatusResponse | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [webhookNotice, setWebhookNotice] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/strava/callback`
      : "/api/strava/callback";
  const callbackDomain =
    typeof window !== "undefined" ? window.location.hostname : "your-domain.com";
  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/strava/webhook`
      : "/api/strava/webhook";

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchStatus = useCallback(async (): Promise<StravaStatusResponse | null> => {
    try {
      const resp = await fetch("/api/strava/status", { credentials: "include" });
      if (!resp.ok) return null;
      const data = (await resp.json()) as StravaStatusResponse;
      setStatus(data);
      onStatusChange?.(data);
      return data;
    } catch {
      return null;
    }
  }, [onStatusChange]);

  const handleSync = useCallback(
    async (full = false) => {
      setError(null);
      setSyncNotice(null);
      setSyncing(true);
      try {
        const current = stravaStore.get();
        const after = !full && current.lastSyncEpochSec ? current.lastSyncEpochSec : undefined;
        const resp = await fetch("/api/strava/sync", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ after, full }),
        });

        const data = (await resp.json().catch(() => ({}))) as Partial<StravaSyncResponse> & {
          error?: string;
          rateLimit?: StravaRateLimit | null;
        };

        if (resp.status === 401) {
          setStatus((prev) => (prev ? { ...prev, connected: false, athlete: null } : prev));
          setError(data.error || "Your Strava authorization expired. Please reconnect Strava.");
          return;
        }
        if (!resp.ok) {
          if (data.rateLimit) {
            stravaStore.update((prev) => ({ ...prev, rateLimit: data.rateLimit ?? null }));
          }
          throw new Error(data.error || "Could not sync Strava activities.");
        }

        const syncedAt = data.syncedAt || new Date().toISOString();
        const syncEpochSec = Math.max(1, Math.floor(new Date(syncedAt).getTime() / 1000) - 120);
        const incoming = Array.isArray(data.activities) ? data.activities : [];
        const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];

        stravaStore.update((prev) => ({
          activities: mergeStravaActivities(prev.activities, incoming, deletedIds),
          lastSyncedAt: syncedAt,
          lastSyncEpochSec: data.rateLimitPaused ? prev.lastSyncEpochSec : syncEpochSec,
          rateLimit: data.rateLimit ?? prev.rateLimit,
        }));

        if (data.message) {
          setSyncNotice(data.message);
        } else {
          setSyncNotice(
            incoming.length > 0
              ? `Synced ${incoming.length} ${incoming.length === 1 ? "activity" : "activities"}.`
              : "Everything is already up to date.",
          );
        }

        onSynced?.({
          syncedAt,
          addedOrUpdated: data.addedOrUpdated ?? incoming.length,
          activities: incoming,
          deletedIds,
          pagesFetched: data.pagesFetched ?? 1,
          rateLimit: data.rateLimit ?? null,
          rateLimitPaused: data.rateLimitPaused,
          message: data.message,
        });
        void fetchStatus();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Network error while syncing Strava activities.",
        );
      } finally {
        setSyncing(false);
      }
    },
    [fetchStatus, onSynced],
  );

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === "STRAVA_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void fetchStatus().then((st) => {
          if (st?.connected) void handleSync(true);
        });
      } else if (event.data?.type === "STRAVA_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(
          typeof event.data.error === "string"
            ? event.data.error
            : "Strava authorization failed.",
        );
      }
    };
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      stopPolling();
    };
  }, [fetchStatus, handleSync, stopPolling]);

  const handleConnect = async () => {
    setError(null);
    setSyncNotice(null);
    setConnecting(true);
    try {
      const resp = await fetch("/api/strava/url", { credentials: "include" });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setShowDetails(true);
        throw new Error(
          data.error ||
            "Strava credentials are not set yet. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in Settings > Secrets.",
        );
      }

      const popup = window.open(data.url, "strava_oauth_popup", "width=620,height=740");
      if (!popup) {
        setConnecting(false);
        setError("Pop-up blocked. Allow pop-ups for this site and try again.");
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        const st = await fetchStatus();
        if (st?.connected) void handleSync(true);
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : "Could not start Strava sign-in.");
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setSyncNotice(null);
    try {
      const resp = await fetch("/api/strava/disconnect", {
        method: "POST",
        credentials: "include",
      });
      if (!resp.ok) throw new Error("Could not disconnect Strava.");
      clearStravaLocalData();
      setStatus((prev) =>
        prev ? { ...prev, connected: false, athlete: null, lastSyncedAt: null } : prev,
      );
      onStatusChange?.(status ? { ...status, connected: false, athlete: null } : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect Strava.");
    }
  };

  const handleSubscribeWebhook = async () => {
    setWebhookNotice(null);
    setError(null);
    setSubscribing(true);
    try {
      const resp = await fetch("/api/strava/webhook/subscribe", {
        method: "POST",
        credentials: "include",
      });
      const data = (await resp.json().catch(() => ({}))) as {
        id?: number;
        error?: string;
        details?: { message?: string };
      };
      if (!resp.ok) {
        throw new Error(
          data.error ||
            data.details?.message ||
            "Strava rejected the webhook subscription. Ensure this app is on a public HTTPS URL.",
        );
      }
      setWebhookNotice(`Webhook subscription active${data.id ? ` (ID #${data.id})` : ""}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create webhook subscription.");
    } finally {
      setSubscribing(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const isConnected = Boolean(status?.connected);
  const athlete = status?.athlete;
  const lastSyncedAt = local?.lastSyncedAt || status?.lastSyncedAt || null;
  const rateLimit = local?.rateLimit || status?.rateLimit || null;

  return (
    <div
      className="rounded-2xl border px-4 py-3.5 transition-colors"
      style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {isConnected && athlete?.avatar ? (
            <img
              src={athlete.avatar}
              alt={athlete.name}
              referrerPolicy="no-referrer"
              className="h-10 w-10 shrink-0 rounded-full border object-cover"
              style={{ borderColor: "var(--dl-line)" }}
            />
          ) : (
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
              style={{ background: STRAVA_ORANGE }}
            >
              {isConnected && athlete?.name ? (
                <span className="text-[15px] font-bold">
                  {athlete.name.charAt(0).toUpperCase()}
                </span>
              ) : (
                <StravaGlyph className="h-5 w-5" />
              )}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-[14px] font-semibold text-[var(--dl-ink)]">
                {isConnected && athlete ? athlete.name : "Strava"}
              </p>
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                style={{
                  background: isConnected
                    ? "color-mix(in srgb, #10b981 16%, transparent)"
                    : "var(--dl-surface-2)",
                  color: isConnected ? "#10b981" : "var(--dl-ink-3)",
                }}
              >
                {isConnected ? "Connected" : "Not connected"}
              </span>
            </div>
            <p className="truncate text-[12px] text-[var(--dl-ink-3)]">
              {isConnected
                ? lastSyncedAt
                  ? `Last synced at ${formatSyncTime(lastSyncedAt)}${
                      rateLimit?.nearLimit ? " · rate limit almost reached" : ""
                    }`
                  : "Authorized for read & activity sync"
                : status && !status.configured
                  ? "Set STRAVA_CLIENT_ID & SECRET in Settings > Secrets"
                  : "Sync runs, rides, elevation, pace & heart rate"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isConnected ? (
            <>
              <button
                type="button"
                onClick={() => void handleSync(false)}
                disabled={syncing}
                className="dl-btn dl-btn-sm whitespace-nowrap text-white disabled:opacity-60"
                style={{ background: STRAVA_ORANGE }}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Sync now"}
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-[10px] px-4 py-2 text-[13px] font-semibold tracking-tight text-white shadow-sm transition-transform hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
              style={{ background: STRAVA_ORANGE }}
            >
              <StravaGlyph className="h-4 w-4" />
              {connecting ? "Connecting..." : "Connect with Strava"}
            </button>
          )}

          {!compact && (
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)]"
              aria-label={showDetails ? "Hide Strava setup details" : "Show Strava setup details"}
            >
              {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2.5 text-[12px] font-medium text-rose-500">
          {error}
        </p>
      )}
      {syncNotice && !error && (
        <p className="mt-2 text-[12px] font-medium text-emerald-500">{syncNotice}</p>
      )}
      {webhookNotice && !error && (
        <p className="mt-2 text-[12px] font-medium text-emerald-500">{webhookNotice}</p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <PoweredByStravaBadge />
        {isConnected && rateLimit && (
          <span className="text-[11px] tabular-nums text-[var(--dl-ink-3)]">
            API quota: {rateLimit.usage15m}/{rateLimit.limit15m} (15m) · {rateLimit.usageDaily}/
            {rateLimit.limitDaily} (day)
          </span>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showDetails && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div
              className="mt-3 space-y-3 border-t pt-3"
              style={{ borderColor: "var(--dl-line)" }}
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { key: "domain", label: "Authorization Callback Domain", value: callbackDomain },
                  { key: "callback", label: "Backend OAuth Callback URL", value: callbackUrl },
                ].map((item) => (
                  <div key={item.key} className="space-y-1">
                    <p className="text-[11px] font-semibold tracking-[0.08em] text-[var(--dl-ink-3)] uppercase">
                      {item.label}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <code
                        className="min-w-0 flex-1 truncate rounded-lg px-2.5 py-1.5 text-[11.5px] text-[var(--dl-ink-2)]"
                        style={{ background: "var(--dl-surface-2)" }}
                      >
                        {item.value}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText(item.key, item.value)}
                        className="shrink-0 rounded-lg p-1.5 text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)]"
                        aria-label={`Copy ${item.label}`}
                      >
                        {copiedKey === item.key ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <p className="text-[11px] font-semibold tracking-[0.08em] text-[var(--dl-ink-3)] uppercase">
                  Webhook URL (public HTTPS required)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code
                    className="min-w-0 flex-1 truncate rounded-lg px-2.5 py-1.5 text-[11.5px] text-[var(--dl-ink-2)]"
                    style={{ background: "var(--dl-surface-2)" }}
                  >
                    {webhookUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText("webhook", webhookUrl)}
                    className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
                  >
                    {copiedKey === "webhook" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSubscribeWebhook()}
                    disabled={subscribing || !status?.hasWebhookToken || !status?.configured}
                    className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap disabled:opacity-50"
                    title="Create one-time Strava push subscription"
                  >
                    <Webhook className="h-3.5 w-3.5" />
                    {subscribing ? "Registering..." : "Subscribe webhook"}
                  </button>
                </div>
              </div>

              {isConnected && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <p className="text-[11.5px] text-[var(--dl-ink-3)]">
                    Need to re-import all historical workouts?
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleSync(true)}
                    disabled={syncing}
                    className="text-[12px] font-semibold transition-opacity hover:opacity-80 disabled:opacity-50"
                    style={{ color: STRAVA_ORANGE }}
                  >
                    Run full sync
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
