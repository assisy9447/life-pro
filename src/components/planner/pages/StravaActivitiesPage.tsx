"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Bike,
  Clock,
  Dumbbell,
  ExternalLink,
  Footprints,
  MapPin,
  Mountain,
  RefreshCw,
  Route,
  Waves,
  X,
} from "lucide-react";
import { RiseText } from "../motion";
import {
  computeWeeklySummary,
  formatActivityDate,
  formatActivityTime,
  formatDistanceKm,
  formatDuration,
  formatElevation,
  formatPaceOrSpeed,
  isPaceSport,
  mergeStravaActivities,
  sportLabel,
  stravaStore,
  type StravaActivity,
  type StravaRateLimit,
  type StravaStatusResponse,
  type StravaStreams,
} from "../data/strava";
import StravaConnect, { PoweredByStravaBadge, STRAVA_ORANGE, StravaGlyph } from "./StravaConnect";

function sportVisual(sportType: string): { Icon: typeof Activity; tint: string } {
  const s = sportType.toLowerCase();
  if (s.includes("ride") || s.includes("cycle") || s.includes("bike")) {
    return { Icon: Bike, tint: "#0ea5e9" };
  }
  if (s.includes("run") || s.includes("walk") || s.includes("hike")) {
    return { Icon: Footprints, tint: STRAVA_ORANGE };
  }
  if (s.includes("swim") || s.includes("row") || s.includes("kayak") || s.includes("surf")) {
    return { Icon: Waves, tint: "#06b6d4" };
  }
  if (s.includes("weight") || s.includes("crossfit") || s.includes("workout")) {
    return { Icon: Dumbbell, tint: "#8b5cf6" };
  }
  return { Icon: Activity, tint: "#10b981" };
}

function RoutePolyline({ points }: { points: [number, number][] }) {
  const path = useMemo(() => {
    if (points.length < 2) return null;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const [lat, lng] of points) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
    const latSpan = Math.max(0.0001, maxLat - minLat);
    const lngSpan = Math.max(0.0001, maxLng - minLng);
    const w = 320;
    const h = 150;
    const pad = 14;
    const scale = Math.min((w - pad * 2) / lngSpan, (h - pad * 2) / latSpan);
    const xOff = (w - lngSpan * scale) / 2;
    const yOff = (h - latSpan * scale) / 2;

    const coords = points.map(([lat, lng]) => {
      const x = xOff + (lng - minLng) * scale;
      const y = h - (yOff + (lat - minLat) * scale);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const start = coords[0].split(",").map(Number);
    const end = coords[coords.length - 1].split(",").map(Number);
    return { d: `M ${coords.join(" L ")}`, start, end };
  }, [points]);

  if (!path) return null;
  return (
    <svg
      viewBox="0 0 320 150"
      className="h-[150px] w-full rounded-xl"
      style={{ background: "var(--dl-surface-2)" }}
      role="img"
      aria-label="GPS activity route"
    >
      <path
        d={path.d}
        fill="none"
        stroke={STRAVA_ORANGE}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={path.start[0]} cy={path.start[1]} r="4.5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
      <circle cx={path.end[0]} cy={path.end[1]} r="4.5" fill="#ef4444" stroke="#fff" strokeWidth="1.5" />
    </svg>
  );
}

function HeartRateChart({ values }: { values: number[] }) {
  const chart = useMemo(() => {
    if (values.length < 2) return null;
    // Downsample gently for crisp SVG rendering
    const maxPts = 120;
    const step = Math.max(1, Math.floor(values.length / maxPts));
    const sampled: number[] = [];
    for (let i = 0; i < values.length; i += step) sampled.push(values[i]);

    const min = Math.min(...sampled);
    const max = Math.max(...sampled);
    const span = Math.max(10, max - min);
    const w = 320;
    const h = 100;
    const padY = 10;

    const coords = sampled.map((v, i) => {
      const x = (i / Math.max(1, sampled.length - 1)) * w;
      const y = h - padY - ((v - min) / span) * (h - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const avg = Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
    return {
      line: `M ${coords.join(" L ")}`,
      area: `M 0,${h} L ${coords.join(" L ")} L ${w},${h} Z`,
      min: Math.round(min),
      max: Math.round(max),
      avg,
    };
  }, [values]);

  if (!chart) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11.5px] text-[var(--dl-ink-3)]">
        <span className="font-semibold text-[var(--dl-ink-2)]">Heart rate</span>
        <span className="tabular-nums">
          Min {chart.min} · Avg {chart.avg} · Max {chart.max} bpm
        </span>
      </div>
      <svg
        viewBox="0 0 320 100"
        className="h-[100px] w-full rounded-xl"
        style={{ background: "var(--dl-surface-2)" }}
        role="img"
        aria-label="Heart rate stream chart"
      >
        <path d={chart.area} fill="rgba(244,63,94,0.14)" />
        <path
          d={chart.line}
          fill="none"
          stroke="#f43f5e"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export default function StravaActivitiesPage({ now }: { now: Date }) {
  const state = stravaStore.use();
  const [status, setStatus] = useState<StravaStatusResponse | null>(null);
  const [sportFilter, setSportFilter] = useState<string>("all");
  const [selected, setSelected] = useState<StravaActivity | null>(null);
  const [streams, setStreams] = useState<Record<number, StravaStreams>>({});
  const [streamsLoading, setStreamsLoading] = useState(false);
  const [streamsError, setStreamsError] = useState<string | null>(null);

  const activities = state?.activities ?? [];
  const weekly = useMemo(() => computeWeeklySummary(activities, now), [activities, now]);

  const sports = useMemo(() => {
    const set = new Set<string>();
    for (const a of activities) set.add(a.sport_type);
    return Array.from(set).sort();
  }, [activities]);

  const filtered = useMemo(() => {
    if (sportFilter === "all") return activities;
    return activities.filter((a) => a.sport_type === sportFilter);
  }, [activities, sportFilter]);

  // Pull any webhook-updated / deleted activities cached on the server when opening Activities
  const pullServerCache = useCallback(async () => {
    try {
      const resp = await fetch("/api/strava/activities", { credentials: "include" });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        activities?: StravaActivity[];
        deletedIds?: number[];
        lastSyncedAt?: string | null;
        rateLimit?: StravaRateLimit | null;
      };
      const incoming = Array.isArray(data.activities) ? data.activities : [];
      const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];
      if (incoming.length > 0 || deletedIds.length > 0) {
        stravaStore.update((prev) => ({
          activities: mergeStravaActivities(prev.activities, incoming, deletedIds),
          lastSyncedAt: data.lastSyncedAt ?? prev.lastSyncedAt,
          lastSyncEpochSec: prev.lastSyncEpochSec,
          rateLimit: data.rateLimit ?? prev.rateLimit,
        }));
      }
    } catch {
      // Ignore cache pull errors silently
    }
  }, []);

  useEffect(() => {
    if (status?.connected) {
      void pullServerCache();
    }
  }, [status?.connected, pullServerCache]);

  const handleLoadStreams = async (activity: StravaActivity) => {
    setStreamsError(null);
    setStreamsLoading(true);
    try {
      const resp = await fetch(`/api/strava/activities/${activity.id}/streams`, {
        credentials: "include",
      });
      const data = (await resp.json().catch(() => ({}))) as {
        streams?: StravaStreams;
        rateLimit?: StravaRateLimit | null;
        error?: string;
      };
      if (data.rateLimit) {
        stravaStore.update((prev) => ({ ...prev, rateLimit: data.rateLimit ?? null }));
      }
      if (!resp.ok || !data.streams) {
        throw new Error(data.error || "Could not load GPS & heart rate streams.");
      }
      setStreams((prev) => ({ ...prev, [activity.id]: data.streams! }));
    } catch (err) {
      setStreamsError(err instanceof Error ? err.message : "Could not load streams.");
    } finally {
      setStreamsLoading(false);
    }
  };

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const selectedStream = selected ? streams[selected.id] : undefined;

  return (
    <div className="space-y-5 pb-10">
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-wrap items-end justify-between gap-3 pt-1"
      >
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[var(--dl-ink-3)] uppercase">
            Strava Activities
          </p>
          <h1 className="dl-display mt-1.5 text-[38px] leading-[1.02] tracking-[-0.02em] text-[var(--dl-ink)] sm:text-[48px]">
            <RiseText text="Activities" />
          </h1>
          <p className="mt-2 max-w-[540px] text-[13.5px] leading-relaxed text-[var(--dl-ink-3)]">
            Weekly training volume, workouts synced incrementally from Strava, and on-demand GPS & heart rate streams.
          </p>
        </div>
        <PoweredByStravaBadge />
      </motion.header>

      {/* Connect / Athlete status / Sync bar */}
      <StravaConnect onStatusChange={setStatus} />

      {/* Weekly Summary Cards */}
      <section aria-label="This week summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Distance",
            value: formatDistanceKm(weekly.distanceMeters),
            sub: `Week of ${weekly.weekStartLabel}`,
            Icon: Route,
            tint: STRAVA_ORANGE,
          },
          {
            label: "Moving time",
            value: formatDuration(weekly.movingTimeSeconds),
            sub: "Active duration",
            Icon: Clock,
            tint: "#0ea5e9",
          },
          {
            label: "Elevation",
            value: formatElevation(weekly.elevationMeters),
            sub: "Total climb",
            Icon: Mountain,
            tint: "#10b981",
          },
          {
            label: "Workouts",
            value: String(weekly.count),
            sub: weekly.count === 1 ? "1 activity logged" : `${weekly.count} activities logged`,
            Icon: Activity,
            tint: "#8b5cf6",
          },
        ].map((card, idx) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05, duration: 0.35 }}
            className="rounded-[22px] border p-4"
            style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--dl-ink-3)] uppercase">
                {card.label}
              </p>
              <span
                className="flex h-8 w-8 items-center justify-center rounded-xl"
                style={{
                  background: `color-mix(in srgb, ${card.tint} 15%, transparent)`,
                  color: card.tint,
                }}
              >
                <card.Icon className="h-4 w-4" />
              </span>
            </div>
            <p className="dl-display mt-2 text-[28px] leading-none tabular-nums text-[var(--dl-ink)] sm:text-[32px]">
              {card.value}
            </p>
            <p className="mt-1.5 text-[11.5px] text-[var(--dl-ink-3)]">{card.sub}</p>
          </motion.div>
        ))}
      </section>

      {/* Sport Filter Chips */}
      {sports.length > 1 && (
        <div className="dl-scroll flex items-center gap-1.5 overflow-x-auto pb-1">
          {["all", ...sports].map((sp) => {
            const active = sportFilter === sp;
            return (
              <button
                key={sp}
                type="button"
                onClick={() => setSportFilter(sp)}
                className="shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors"
                style={{
                  background: active ? STRAVA_ORANGE : "var(--dl-surface)",
                  color: active ? "#fff" : "var(--dl-ink-2)",
                  border: `1px solid ${active ? STRAVA_ORANGE : "var(--dl-line)"}`,
                }}
              >
                {sp === "all" ? `All (${activities.length})` : sportLabel(sp)}
              </button>
            );
          })}
        </div>
      )}

      {/* Activity List */}
      <section
        className="overflow-hidden rounded-[24px] border"
        style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
      >
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm"
              style={{ background: STRAVA_ORANGE }}
            >
              <StravaGlyph className="h-6 w-6" />
            </span>
            <p className="mt-4 text-[16px] font-semibold text-[var(--dl-ink)]">
              {status?.connected ? "No activities synced yet" : "Connect Strava to view activities"}
            </p>
            <p className="mt-1 max-w-[380px] text-[13px] leading-relaxed text-[var(--dl-ink-3)]">
              {status?.connected
                ? "Tap Sync now above to pull your latest runs, rides, hikes, and workouts from Strava."
                : "Link your Strava account with read-only activity access to see your weekly distance, elevation, pace, and routes here."}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: "var(--dl-line)" }}>
            {filtered.map((act) => {
              const { Icon, tint } = sportVisual(act.sport_type);
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => {
                    setStreamsError(null);
                    setSelected(act);
                  }}
                  className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-[var(--dl-surface-2)] sm:px-5"
                  style={{ borderColor: "var(--dl-line)" }}
                >
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                    style={{
                      background: `color-mix(in srgb, ${tint} 15%, transparent)`,
                      color: tint,
                    }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-semibold text-[var(--dl-ink)]">
                      {act.name}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-[var(--dl-ink-3)]">
                      {sportLabel(act.sport_type)} · {formatActivityDate(act.start_date_local)} at{" "}
                      {formatActivityTime(act.start_date_local)}
                    </p>
                  </div>

                  <div className="hidden shrink-0 items-center gap-5 sm:flex">
                    <div className="text-right">
                      <p className="text-[13.5px] font-semibold tabular-nums text-[var(--dl-ink)]">
                        {formatDistanceKm(act.distance)}
                      </p>
                      <p className="text-[11px] text-[var(--dl-ink-3)]">Distance</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[13.5px] font-semibold tabular-nums text-[var(--dl-ink)]">
                        {formatDuration(act.moving_time)}
                      </p>
                      <p className="text-[11px] text-[var(--dl-ink-3)]">Time</p>
                    </div>
                    <div className="min-w-[74px] text-right">
                      <p className="text-[13.5px] font-semibold tabular-nums text-[var(--dl-ink)]">
                        {formatPaceOrSpeed(act)}
                      </p>
                      <p className="text-[11px] text-[var(--dl-ink-3)]">
                        {isPaceSport(act.sport_type) ? "Pace" : "Speed"}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right sm:hidden">
                    <p className="text-[13.5px] font-semibold tabular-nums text-[var(--dl-ink)]">
                      {formatDistanceKm(act.distance)}
                    </p>
                    <p className="text-[11.5px] tabular-nums text-[var(--dl-ink-3)]">
                      {formatDuration(act.moving_time)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex justify-center pt-1">
        <PoweredByStravaBadge />
      </div>

      {/* Activity Detail Sheet / Drawer */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelected(null)}
            className="fixed inset-0 z-[75] flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={selected.name}
              initial={{ y: 40, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 40, opacity: 0, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="dl-scroll max-h-[88dvh] w-full max-w-[540px] overflow-y-auto rounded-t-[28px] border p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px] sm:p-6"
              style={{
                background: "var(--dl-surface)",
                borderColor: "var(--dl-line)",
                color: "var(--dl-ink)",
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {(() => {
                    const { Icon, tint } = sportVisual(selected.sport_type);
                    return (
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                        style={{
                          background: `color-mix(in srgb, ${tint} 15%, transparent)`,
                          color: tint,
                        }}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                    );
                  })()}
                  <div className="min-w-0">
                    <h2 className="truncate text-[18px] font-semibold tracking-tight">
                      {selected.name}
                    </h2>
                    <p className="text-[12.5px] text-[var(--dl-ink-3)]">
                      {sportLabel(selected.sport_type)} · {formatActivityDate(selected.start_date_local)} at{" "}
                      {formatActivityTime(selected.start_date_local)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close activity details"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {[
                  { label: "Distance", value: formatDistanceKm(selected.distance) },
                  { label: "Moving time", value: formatDuration(selected.moving_time) },
                  { label: "Elapsed time", value: formatDuration(selected.elapsed_time) },
                  {
                    label: isPaceSport(selected.sport_type) ? "Avg pace" : "Avg speed",
                    value: formatPaceOrSpeed(selected),
                  },
                  { label: "Elevation gain", value: formatElevation(selected.total_elevation_gain) },
                  ...(selected.average_heartrate
                    ? [{ label: "Avg HR", value: `${selected.average_heartrate} bpm` }]
                    : []),
                  ...(selected.max_heartrate
                    ? [{ label: "Max HR", value: `${selected.max_heartrate} bpm` }]
                    : []),
                  ...(selected.calories
                    ? [{ label: "Calories", value: `${selected.calories} kcal` }]
                    : []),
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl px-3.5 py-2.5"
                    style={{ background: "var(--dl-surface-2)" }}
                  >
                    <p className="text-[10.5px] font-semibold tracking-[0.1em] text-[var(--dl-ink-3)] uppercase">
                      {stat.label}
                    </p>
                    <p className="mt-1 text-[16px] font-semibold tabular-nums text-[var(--dl-ink)]">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* On-demand streams section (never bulk-fetched) */}
              <div className="mt-5 space-y-3 border-t pt-4" style={{ borderColor: "var(--dl-line)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" style={{ color: STRAVA_ORANGE }} />
                    <p className="text-[13px] font-semibold text-[var(--dl-ink)]">
                      GPS route & heart rate stream
                    </p>
                  </div>
                  {status?.connected && !selectedStream && (
                    <button
                      type="button"
                      onClick={() => void handleLoadStreams(selected)}
                      disabled={streamsLoading}
                      className="dl-btn dl-btn-sm whitespace-nowrap text-white disabled:opacity-60"
                      style={{ background: STRAVA_ORANGE }}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${streamsLoading ? "animate-spin" : ""}`} />
                      {streamsLoading ? "Loading..." : "Load streams"}
                    </button>
                  )}
                </div>

                {streamsError && (
                  <p role="alert" className="text-[12px] font-medium text-rose-500">
                    {streamsError}
                  </p>
                )}

                {selectedStream ? (
                  <div className="space-y-3">
                    {selectedStream.latlng && selectedStream.latlng.length > 1 ? (
                      <RoutePolyline points={selectedStream.latlng} />
                    ) : null}
                    {selectedStream.heartrate && selectedStream.heartrate.length > 1 ? (
                      <HeartRateChart values={selectedStream.heartrate} />
                    ) : null}
                    {!selectedStream.latlng?.length && !selectedStream.heartrate?.length && (
                      <p className="rounded-xl px-3.5 py-3 text-[12.5px] text-[var(--dl-ink-3)]" style={{ background: "var(--dl-surface-2)" }}>
                        No GPS or heart rate stream data is attached to this activity on Strava.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-[12px] leading-relaxed text-[var(--dl-ink-3)]">
                    Streams are fetched on demand for one activity at a time to protect your Strava API rate limit.
                  </p>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4" style={{ borderColor: "var(--dl-line)" }}>
                <PoweredByStravaBadge />
                <a
                  href={`https://www.strava.com/activities/${selected.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-opacity hover:opacity-80"
                  style={{ color: STRAVA_ORANGE }}
                >
                  View on Strava
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
