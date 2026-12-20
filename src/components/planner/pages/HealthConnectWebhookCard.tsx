"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FlaskConical,
  RefreshCw,
  Smartphone,
  Trash2,
  Webhook,
  Wifi,
} from "lucide-react";
import {
  HC_TYPE_LABELS,
  applyHcNormalizedToHealthStore,
  hcWebhookStore,
  normalizeLocalHcPayload,
  type HcWebhookSnapshotResponse,
} from "../data/hcWebhook";

const HC_ACCENT = "#0284c7";
const REPO_URL = "https://github.com/mcnaveen/health-connect-webhook";

function fmtTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function HealthConnectWebhookCard({
  defaultExpanded = false,
}: {
  defaultExpanded?: boolean;
}) {
  const local = hcWebhookStore.use();
  const [snap, setSnap] = useState<HcWebhookSnapshotResponse | null>(null);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [mode, setMode] = useState<"webhook" | "local">("webhook");
  const [syncing, setSyncing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Local HTTP pull mode (same Wi-Fi, optional bearer token kept in memory only)
  const [localUrl, setLocalUrl] = useState("");
  const [localToken, setLocalToken] = useState("");
  const [localDays, setLocalDays] = useState("7");
  const [pingOk, setPingOk] = useState<boolean | null>(null);

  useEffect(() => {
    if (local?.localServerUrl && !localUrl) {
      setLocalUrl(local.localServerUrl);
    }
  }, [local?.localServerUrl, localUrl]);

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/hc-webhook/ingest`
      : "/api/hc-webhook/ingest";

  const fetchLatest = useCallback(async (applyToDashboard = false) => {
    setError(null);
    if (applyToDashboard) setSyncing(true);
    try {
      const resp = await fetch("/api/hc-webhook/latest", { credentials: "include" });
      if (!resp.ok) return null;
      const data = (await resp.json()) as HcWebhookSnapshotResponse;
      setSnap(data);
      if (applyToDashboard && data.latest) {
        applyHcNormalizedToHealthStore(data.latest, "webhook");
        const total = Object.values(data.latest.counts).reduce((s, n) => s + n, 0);
        setNotice(
          `Synced ${total} record${total === 1 ? "" : "s"} across ${Object.keys(data.latest.counts).length} types into Health.`,
        );
      } else if (applyToDashboard && !data.latest) {
        setNotice("No webhook payload received yet. Send one from the Android app or run Test sample.");
      }
      return data;
    } catch {
      if (applyToDashboard) setError("Could not reach the webhook server.");
      return null;
    } finally {
      if (applyToDashboard) setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void fetchLatest(false);
  }, [fetchLatest]);

  const handleTestSample = async () => {
    setError(null);
    setNotice(null);
    setTesting(true);
    try {
      const resp = await fetch("/api/hc-webhook/test", {
        method: "POST",
        credentials: "include",
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        latest?: HcWebhookSnapshotResponse["latest"];
        error?: string;
      };
      if (!resp.ok || !data.latest) {
        throw new Error(data.error || "Sample test failed.");
      }
      applyHcNormalizedToHealthStore(data.latest, "test");
      await fetchLatest(false);
      setNotice("Sample Health Connect payload applied to your Health widgets.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run sample test.");
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    setError(null);
    setNotice(null);
    try {
      const resp = await fetch("/api/hc-webhook/clear", {
        method: "POST",
        credentials: "include",
      });
      if (!resp.ok) throw new Error("Could not clear webhook logs.");
      await fetchLatest(false);
      setNotice("Cleared server webhook history.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear logs.");
    }
  };

  const normalizedLocalBase = (raw: string) => raw.trim().replace(/\/+$/, "");

  const handleLocalPing = async () => {
    setError(null);
    setNotice(null);
    setPingOk(null);
    const base = normalizedLocalBase(localUrl);
    if (!base) {
      setError("Enter your phone's Local HTTP URL (e.g. http://192.168.1.25:8787).");
      return;
    }
    try {
      const headers: Record<string, string> = {};
      if (localToken.trim()) headers["Authorization"] = `Bearer ${localToken.trim()}`;
      const resp = await fetch(`${base}/ping`, { headers });
      if (!resp.ok) throw new Error(`Phone responded with HTTP ${resp.status}.`);
      setPingOk(true);
      hcWebhookStore.update((prev) => ({ ...prev, localServerUrl: base }));
      setNotice("Connected to HC Webhook local server on your Wi-Fi.");
    } catch (err) {
      setPingOk(false);
      setError(
        err instanceof Error
          ? `${err.message} (Note: HTTPS pages may block plain http:// LAN requests in some browsers.)`
          : "Could not reach phone local server.",
      );
    }
  };

  const handleLocalPull = async () => {
    setError(null);
    setNotice(null);
    const base = normalizedLocalBase(localUrl);
    if (!base) {
      setError("Enter your phone's Local HTTP URL first.");
      return;
    }
    setSyncing(true);
    try {
      const headers: Record<string, string> = {};
      if (localToken.trim()) headers["Authorization"] = `Bearer ${localToken.trim()}`;
      const days = Number(localDays) || 7;
      const resp = await fetch(`${base}/?days=${encodeURIComponent(String(days))}`, { headers });
      if (!resp.ok) {
        if (resp.status === 401) throw new Error("Unauthorized — check your Bearer token in HC Webhook.");
        throw new Error(`Phone responded with HTTP ${resp.status}.`);
      }
      const raw = (await resp.json()) as Record<string, unknown>;
      const normalized = normalizeLocalHcPayload(raw);
      applyHcNormalizedToHealthStore(normalized, "local_http");
      hcWebhookStore.update((prev) => ({ ...prev, localServerUrl: base }));
      const total = Object.values(normalized.counts).reduce((s, n) => s + n, 0);
      setNotice(`Pulled ${total} record${total === 1 ? "" : "s"} directly from your phone.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to pull from Local HTTP server. Check Wi-Fi, port 8787, or use Webhook Push.",
      );
    } finally {
      setSyncing(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const ext = local?.extended ?? {};
  const lastSyncedAt = local?.lastSyncedAt || snap?.latest?.receivedAt || null;
  const lastCounts =
    Object.keys(snap?.latest?.counts ?? {}).length > 0
      ? snap!.latest!.counts
      : local?.lastCounts ?? {};

  const extendedTiles = [
    ext.hrvMs !== undefined ? { label: "HRV", value: `${ext.hrvMs} ms` } : null,
    ext.heartRate?.resting !== undefined
      ? { label: "Resting HR", value: `${ext.heartRate.resting} bpm` }
      : null,
    ext.respiratoryRate !== undefined
      ? { label: "Resp. rate", value: `${ext.respiratoryRate} /min` }
      : null,
    ext.vo2Max !== undefined ? { label: "VO₂ max", value: `${ext.vo2Max}` } : null,
    ext.bloodGlucoseMmol !== undefined
      ? { label: "Glucose", value: `${ext.bloodGlucoseMmol} mmol/L` }
      : null,
    ext.bodyTempC !== undefined ? { label: "Body temp", value: `${ext.bodyTempC} °C` } : null,
    ext.skinTempDeltaC !== undefined
      ? {
          label: "Skin Δ temp",
          value: `${ext.skinTempDeltaC > 0 ? "+" : ""}${ext.skinTempDeltaC} °C`,
        }
      : null,
    ext.distanceMeters !== undefined
      ? { label: "Distance", value: `${(ext.distanceMeters / 1000).toFixed(2)} km` }
      : null,
    ext.totalCalories !== undefined
      ? { label: "Total kcal", value: `${ext.totalCalories.toLocaleString()}` }
      : null,
    ext.bmrWatts !== undefined ? { label: "BMR", value: `${ext.bmrWatts} W` } : null,
    ext.boneMassKg !== undefined ? { label: "Bone mass", value: `${ext.boneMassKg} kg` } : null,
    ext.bodyWaterMassKg !== undefined
      ? { label: "Body water", value: `${ext.bodyWaterMassKg} kg` }
      : null,
  ].filter((t): t is { label: string; value: string } => Boolean(t));

  return (
    <div
      className="rounded-2xl border px-4 py-3.5 transition-colors"
      style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
            style={{ background: HC_ACCENT }}
          >
            <Smartphone className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[13.5px] font-semibold text-[var(--dl-ink)]">
                Health Connect Webhook
              </p>
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                style={{
                  background: lastSyncedAt
                    ? "color-mix(in srgb, #10b981 16%, transparent)"
                    : snap?.configured
                      ? "color-mix(in srgb, #0284c7 15%, transparent)"
                      : "color-mix(in srgb, #f59e0b 16%, transparent)",
                  color: lastSyncedAt ? "#10b981" : snap?.configured ? HC_ACCENT : "#f59e0b",
                }}
              >
                {lastSyncedAt
                  ? "Connected"
                  : snap?.configured
                    ? "Ready to receive"
                    : "Key needed"}
              </span>
            </div>
            <p className="truncate text-[12px] text-[var(--dl-ink-3)]">
              {lastSyncedAt
                ? `Last updated ${fmtTime(lastSyncedAt)} · ${Object.keys(lastCounts).length} of ${snap?.supportedTypesCount ?? 33} Health Connect types`
                : "Samsung Health, Google Fit, Fitbit & Garmin via HC Webhook app"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchLatest(true)}
            disabled={syncing}
            className="dl-btn dl-btn-sm whitespace-nowrap text-white disabled:opacity-60"
            style={{ background: HC_ACCENT }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Pull latest"}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
          >
            {expanded ? "Hide setup" : "Configure"}
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2.5 text-[12px] font-medium text-rose-500">
          {error}
        </p>
      )}
      {notice && !error && (
        <p className="mt-2 text-[12px] font-medium text-emerald-500">{notice}</p>
      )}

      {/* Extended vitals summary strip (only rendered once data arrives) */}
      {extendedTiles.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {extendedTiles.map((tile) => (
            <div
              key={tile.label}
              className="rounded-xl px-2.5 py-2"
              style={{ background: "var(--dl-surface-2)" }}
            >
              <p className="truncate text-[10px] font-semibold tracking-[0.08em] text-[var(--dl-ink-3)] uppercase">
                {tile.label}
              </p>
              <p className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-[var(--dl-ink)]">
                {tile.value}
              </p>
            </div>
          ))}
        </div>
      )}

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div
              className="mt-3.5 space-y-4 border-t pt-3.5"
              style={{ borderColor: "var(--dl-line)" }}
            >
              {/* Mode selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex rounded-full p-1"
                  style={{ background: "var(--dl-surface-2)" }}
                  role="tablist"
                  aria-label="Health Connect connection mode"
                >
                  {[
                    { id: "webhook" as const, label: "Webhook Push (HTTPS)", Icon: Webhook },
                    { id: "local" as const, label: "Local HTTP Pull (Wi-Fi)", Icon: Wifi },
                  ].map((tab) => {
                    const on = mode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => {
                          setMode(tab.id);
                          setError(null);
                          setNotice(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors"
                        style={{
                          background: on ? "var(--dl-surface)" : "transparent",
                          color: on ? "var(--dl-ink)" : "var(--dl-ink-3)",
                          boxShadow: on ? "0 1px 3px rgba(14,21,48,0.08)" : undefined,
                        }}
                      >
                        <tab.Icon className="h-3.5 w-3.5" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold transition-opacity hover:opacity-80"
                  style={{ color: HC_ACCENT }}
                >
                  mcnaveen/health-connect-webhook
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {mode === "webhook" ? (
                <div className="space-y-3">
                  {/* Endpoint URL */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold tracking-[0.08em] text-[var(--dl-ink-3)] uppercase">
                      1. Webhook URL (POST JSON)
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <code
                        className="min-w-0 flex-1 truncate rounded-xl px-3 py-2 text-[12px] text-[var(--dl-ink-2)]"
                        style={{ background: "var(--dl-surface-2)" }}
                      >
                        {webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText("hc-url", webhookUrl)}
                        className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
                      >
                        {copiedKey === "hc-url" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === "hc-url" ? "Copied" : "Copy URL"}
                      </button>
                    </div>
                  </div>

                  {/* Header secret status */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold tracking-[0.08em] text-[var(--dl-ink-3)] uppercase">
                        2. Custom Header in HC Webhook App
                      </p>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                        style={{
                          background: snap?.configured
                            ? "color-mix(in srgb, #10b981 18%, transparent)"
                            : "color-mix(in srgb, #f43f5e 16%, transparent)",
                          color: snap?.configured ? "#10b981" : "#f43f5e",
                        }}
                      >
                        {snap?.configured
                          ? "HEALTH_CONNECT_WEBHOOK_KEY set"
                          : "HEALTH_CONNECT_WEBHOOK_KEY not set"}
                      </span>
                    </div>
                    <div
                      className="rounded-xl px-3 py-2.5 text-[12px] leading-relaxed text-[var(--dl-ink-2)]"
                      style={{ background: "var(--dl-surface-2)" }}
                    >
                      Set <code className="font-mono font-semibold">HEALTH_CONNECT_WEBHOOK_KEY</code>{" "}
                      in <strong>Settings &gt; Secrets</strong>, then add header{" "}
                      <code className="font-mono">x-api-key: &lt;same secret&gt;</code> (or{" "}
                      <code className="font-mono">Authorization: Bearer &lt;same secret&gt;</code>)
                      in the <strong>HC Webhook</strong> Android app under{" "}
                      <strong>Webhooks → Custom headers</strong>.
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleTestSample()}
                        disabled={testing}
                        className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap disabled:opacity-60"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        {testing ? "Testing..." : "Test sample payload"}
                      </button>
                      {(snap?.logs?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleClear()}
                          className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear logs
                        </button>
                      )}
                    </div>
                    <p className="text-[11.5px] text-[var(--dl-ink-3)]">
                      Supports all {snap?.supportedTypesCount ?? 33} Health Connect types + edits & deletions
                    </p>
                  </div>

                  {/* Recent deliveries log */}
                  {snap?.logs && snap.logs.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold tracking-[0.08em] text-[var(--dl-ink-3)] uppercase">
                        Recent deliveries ({snap.totalDeliveries} total)
                      </p>
                      <div className="space-y-1.5">
                        {snap.logs.slice(0, 5).map((entry) => (
                          <div
                            key={entry.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-[12px]"
                            style={{ background: "var(--dl-surface-2)" }}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{
                                  background: entry.syncType === "test" ? "#8b5cf6" : "#10b981",
                                }}
                              />
                              <span className="font-semibold text-[var(--dl-ink)]">
                                {entry.recordCount} records
                              </span>
                              <span className="text-[var(--dl-ink-3)]">
                                · {Object.keys(entry.counts).length} types
                                {entry.deletedCount > 0 ? ` · ${entry.deletedCount} deleted` : ""}
                                {entry.syncType === "test" ? " · sample test" : ""}
                              </span>
                            </div>
                            <span className="tabular-nums text-[11px] text-[var(--dl-ink-3)]">
                              {fmtTime(entry.receivedAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[12.5px] leading-relaxed text-[var(--dl-ink-3)]">
                    Pull directly from HC Webhook&apos;s on-device Local HTTP server (default port{" "}
                    <code className="text-[11.5px]">8787</code>) while on the same Wi-Fi.
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_96px]">
                    <input
                      type="url"
                      value={localUrl}
                      onChange={(e) => {
                        setLocalUrl(e.target.value);
                        setPingOk(null);
                      }}
                      placeholder="http://192.168.1.25:8787"
                      className="rounded-xl border px-3 py-2 text-[13px] outline-none"
                      style={{
                        background: "var(--dl-surface-2)",
                        borderColor: "var(--dl-line)",
                        color: "var(--dl-ink)",
                      }}
                    />
                    <select
                      value={localDays}
                      onChange={(e) => setLocalDays(e.target.value)}
                      className="rounded-xl border px-3 py-2 text-[13px] outline-none"
                      style={{
                        background: "var(--dl-surface-2)",
                        borderColor: "var(--dl-line)",
                        color: "var(--dl-ink)",
                      }}
                      aria-label="Days to pull"
                    >
                      <option value="1">1 day</option>
                      <option value="2">2 days</option>
                      <option value="7">7 days</option>
                      <option value="14">14 days</option>
                    </select>
                  </div>
                  <input
                    type="password"
                    value={localToken}
                    onChange={(e) => setLocalToken(e.target.value)}
                    placeholder="Optional Local HTTP Bearer token (session only, never saved)"
                    className="w-full rounded-xl border px-3 py-2 text-[12.5px] outline-none"
                    style={{
                      background: "var(--dl-surface-2)",
                      borderColor: "var(--dl-line)",
                      color: "var(--dl-ink)",
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLocalPing()}
                      className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
                    >
                      <Wifi className="h-3.5 w-3.5" />
                      {pingOk === true ? "Ping OK" : pingOk === false ? "Retry ping" : "Ping phone"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLocalPull()}
                      disabled={syncing}
                      className="dl-btn dl-btn-sm whitespace-nowrap text-white disabled:opacity-60"
                      style={{ background: HC_ACCENT }}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                      Fetch from phone
                    </button>
                  </div>
                </div>
              )}

              {/* Synced data types pills */}
              {Object.keys(lastCounts).length > 0 && (
                <div className="space-y-1.5 border-t pt-3" style={{ borderColor: "var(--dl-line)" }}>
                  <p className="text-[11px] font-semibold tracking-[0.08em] text-[var(--dl-ink-3)] uppercase">
                    Last received types
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(lastCounts).map(([key, count]) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                        style={{
                          background: "var(--dl-surface-2)",
                          color: "var(--dl-ink-2)",
                        }}
                      >
                        <span>{HC_TYPE_LABELS[key] ?? key}</span>
                        <span className="tabular-nums text-[var(--dl-ink-3)]">{count}</span>
                      </span>
                    ))}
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
