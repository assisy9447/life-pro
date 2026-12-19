"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Link2,
  LogOut,
  RefreshCw,
  Watch,
} from "lucide-react";
import { healthStore, normalizeHealth, type LoggedWorkout } from "../data/health";

interface AuthStatus {
  configured: boolean;
  connected: boolean;
  grantedScopes: string[];
}

type MetricStatusState = "ok" | "empty" | "denied" | "error";

interface SyncResponse {
  syncedAt: string;
  metrics: {
    steps?: { today: number; week: number[] };
    sleep?: { bed?: number; wake?: number; nights: number[] };
    heartRate?: { current: number; resting?: number; min: number; max: number; history: number[] };
    activeMinutes?: number;
    activeCalories?: number;
    spo2?: { value: number; updatedAt: string };
    weightKg?: number;
    waterGlasses?: number;
    recentWorkouts?: LoggedWorkout[];
  };
  statuses: Record<string, { state: MetricStatusState; detail?: string }>;
}

const METRIC_LABELS: Record<string, string> = {
  steps: "Steps",
  sleep: "Sleep",
  heartRate: "Heart rate",
  activeMinutes: "Active min",
  calories: "Calories",
  spo2: "SpO₂",
  weight: "Weight",
  water: "Water",
  workouts: "Workouts",
};

const SYNC_META_KEY = "dayline_google_health_meta_v1";

function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

function readSyncMeta(): { lastSyncedAt: string | null } {
  try {
    const raw = localStorage.getItem(SYNC_META_KEY);
    if (!raw) return { lastSyncedAt: null };
    const parsed = JSON.parse(raw) as { lastSyncedAt?: string };
    return { lastSyncedAt: typeof parsed.lastSyncedAt === "string" ? parsed.lastSyncedAt : null };
  } catch {
    return { lastSyncedAt: null };
  }
}

function saveSyncMeta(lastSyncedAt: string | null) {
  try {
    if (lastSyncedAt) {
      localStorage.setItem(SYNC_META_KEY, JSON.stringify({ lastSyncedAt }));
    } else {
      localStorage.removeItem(SYNC_META_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function GoogleHealthConnect() {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => readSyncMeta().lastSyncedAt);
  const [metricStatuses, setMetricStatuses] = useState<SyncResponse["statuses"] | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [copied, setCopied] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl =
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : "/auth/callback";

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const resp = await fetch("/api/auth/status", { credentials: "include" });
      if (!resp.ok) return null;
      const data = (await resp.json()) as AuthStatus;
      setStatus(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  const handleSync = useCallback(async () => {
    setError(null);
    setSyncing(true);
    try {
      const tzOffset = new Date().getTimezoneOffset();
      const resp = await fetch(`/api/health/sync?tzOffset=${encodeURIComponent(String(tzOffset))}`, {
        credentials: "include",
      });
      if (resp.status === 401) {
        setStatus((prev) => (prev ? { ...prev, connected: false, grantedScopes: [] } : prev));
        setError("Google Health session expired. Please reconnect.");
        return;
      }
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Sync failed");
      }

      const data = (await resp.json()) as SyncResponse;
      const m = data.metrics;

      healthStore.update((prev) => {
        const cur = normalizeHealth(prev);
        return {
          ...cur,
          steps: m.steps
            ? {
                ...cur.steps,
                today: m.steps.today,
                week: m.steps.week.length === 7 ? m.steps.week : cur.steps.week,
              }
            : cur.steps,
          sleep: m.sleep
            ? {
                bed: m.sleep.bed ?? cur.sleep.bed,
                wake: m.sleep.wake ?? cur.sleep.wake,
                nights: m.sleep.nights.length === 7 ? m.sleep.nights : cur.sleep.nights,
              }
            : cur.sleep,
          heartRate: m.heartRate
            ? {
                current: m.heartRate.current,
                resting: m.heartRate.resting ?? cur.heartRate.resting,
                min: m.heartRate.min,
                max: m.heartRate.max,
                history: m.heartRate.history.length > 0 ? m.heartRate.history : cur.heartRate.history,
              }
            : cur.heartRate,
          activity: {
            ...cur.activity,
            activeMin: m.activeMinutes !== undefined ? m.activeMinutes : cur.activity.activeMin,
            calories: m.activeCalories !== undefined ? m.activeCalories : cur.activity.calories,
          },
          spo2: m.spo2 ?? cur.spo2,
          body: m.weightKg !== undefined ? { ...cur.body, weightKg: m.weightKg } : cur.body,
          water:
            m.waterGlasses !== undefined
              ? {
                  ...cur.water,
                  glasses: m.waterGlasses,
                  last: new Date().getHours() * 60 + new Date().getMinutes(),
                }
              : cur.water,
          recentWorkouts:
            m.recentWorkouts && m.recentWorkouts.length > 0
              ? m.recentWorkouts
              : cur.recentWorkouts,
        };
      });

      setLastSyncedAt(data.syncedAt);
      saveSyncMeta(data.syncedAt);
      setMetricStatuses(data.statuses);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync Google Health data.");
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void fetchStatus().then((st) => {
          if (st?.connected) void handleSync();
        });
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(typeof event.data.error === "string" ? event.data.error : "Authorization failed");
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
    setConnecting(true);
    try {
      const resp = await fetch("/api/auth/url", { credentials: "include" });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setShowDetails(true);
        throw new Error(
          data.error || "OAuth credentials are not configured yet. Add them in Settings > Secrets.",
        );
      }

      const popup = window.open(data.url, "oauth_popup", "width=600,height=720");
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
        if (st?.connected) {
          void handleSync();
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : "Could not start Google Health sign-in.");
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    try {
      const resp = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      if (!resp.ok) throw new Error("Disconnect failed");
      setStatus((prev) => (prev ? { ...prev, connected: false, grantedScopes: [] } : prev));
      setMetricStatuses(null);
      setLastSyncedAt(null);
      saveSyncMeta(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect.");
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const isConnected = Boolean(status?.connected);
  const syncedCount = metricStatuses
    ? Object.values(metricStatuses).filter((s) => s.state === "ok").length
    : 0;
  const totalChecked = metricStatuses ? Object.keys(metricStatuses).length : 0;

  return (
    <div
      className="rounded-2xl border px-4 py-3 transition-colors"
      style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            style={{
              background: isConnected
                ? "color-mix(in srgb, #10b981 18%, transparent)"
                : "var(--dl-surface-2)",
              color: isConnected ? "#10b981" : "var(--dl-ink-2)",
            }}
          >
            <Watch className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-[13.5px] font-semibold text-[var(--dl-ink)]">Google Health API</p>
              {isConnected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-500">
                  Connected
                </span>
              )}
            </div>
            <p className="truncate text-[12px] text-[var(--dl-ink-3)]">
              {isConnected
                ? lastSyncedAt
                  ? `Last synced at ${formatSyncTime(lastSyncedAt)}${
                      totalChecked > 0 ? ` · ${syncedCount}/${totalChecked} metrics updated` : ""
                    }`
                  : "Authorized via health.googleapis.com · ready to sync"
                : status && !status.configured
                  ? "Add GOOGLE_HEALTH_CLIENT_ID & SECRET in Settings > Secrets to connect"
                  : "Connect via OAuth to sync steps, sleep, heart rate, SpO₂, weight & workouts"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isConnected ? (
            <>
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="dl-btn dl-btn-sm dl-btn-primary whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Sync now"}
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting}
              className="dl-btn dl-btn-sm dl-btn-primary whitespace-nowrap disabled:opacity-60"
            >
              <Link2 className="h-3.5 w-3.5" />
              {connecting ? "Connecting..." : "Connect Google Health"}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)]"
            aria-label={showDetails ? "Hide OAuth details" : "Show OAuth setup details"}
            title={showDetails ? "Hide details" : "Setup & sync details"}
          >
            {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2.5 text-[12px] font-medium text-rose-500">
          {error}
        </p>
      )}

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
              <div className="space-y-1.5">
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--dl-ink-3)]">
                  Authorized Redirect URI
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code
                    className="flex-1 truncate rounded-lg px-2.5 py-1.5 text-[12px] text-[var(--dl-ink-2)]"
                    style={{ background: "var(--dl-surface-2)" }}
                  >
                    {callbackUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              {metricStatuses && (
                <div className="space-y-1.5">
                  <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--dl-ink-3)]">
                    Last Sync Breakdown
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
                    {Object.entries(metricStatuses).map(([key, st]) => {
                      const label = METRIC_LABELS[key] ?? key;
                      const dotColor =
                        st.state === "ok"
                          ? "#10b981"
                          : st.state === "empty"
                            ? "#94a3b8"
                            : st.state === "denied"
                              ? "#f59e0b"
                              : "#f43f5e";
                      const statusText =
                        st.state === "ok"
                          ? "Synced"
                          : st.state === "empty"
                            ? "No data"
                            : st.state === "denied"
                              ? "No access"
                              : "Error";
                      return (
                        <div
                          key={key}
                          title={st.detail}
                          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px]"
                          style={{ background: "var(--dl-surface-2)" }}
                        >
                          <span className="truncate font-medium text-[var(--dl-ink-2)]">{label}</span>
                          <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-[var(--dl-ink-3)]">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: dotColor }}
                            />
                            {statusText}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
