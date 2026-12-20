"use client";

import { registerStore } from "../kv";

export interface StravaAthlete {
  id: number;
  name: string;
  username?: string;
  avatar?: string;
}

export interface StravaActivity {
  id: number;
  name: string;
  sport_type: string;
  start_date_local: string;
  distance: number; // meters
  moving_time: number; // seconds
  elapsed_time: number; // seconds
  total_elevation_gain: number; // meters
  average_speed: number; // m/s
  average_heartrate?: number;
  max_heartrate?: number;
  calories?: number;
}

export interface StravaRateLimit {
  limit15m: number;
  usage15m: number;
  limitDaily: number;
  usageDaily: number;
  nearLimit: boolean;
  updatedAt: string;
}

export interface StravaStreams {
  activityId: number;
  latlng?: [number, number][];
  heartrate?: number[];
  time?: number[];
  altitude?: number[];
  distance?: number[];
}

export interface StravaStatusResponse {
  configured: boolean;
  hasClientId?: boolean;
  hasClientSecret?: boolean;
  hasWebhookToken?: boolean;
  connected: boolean;
  athlete: StravaAthlete | null;
  scope?: string | null;
  lastSyncedAt: string | null;
  rateLimit: StravaRateLimit | null;
}

export interface StravaSyncResponse {
  syncedAt: string;
  addedOrUpdated: number;
  activities: StravaActivity[];
  deletedIds?: number[];
  pagesFetched: number;
  rateLimit: StravaRateLimit | null;
  rateLimitPaused?: boolean;
  message?: string;
}

export interface StravaClientState {
  /** Activities synced from Strava (no OAuth tokens are ever stored client-side). */
  activities: StravaActivity[];
  lastSyncedAt: string | null;
  lastSyncEpochSec: number | null;
  rateLimit: StravaRateLimit | null;
}

export const EMPTY_STRAVA: StravaClientState = {
  activities: [],
  lastSyncedAt: null,
  lastSyncEpochSec: null,
  rateLimit: null,
};

/**
 * Synced to Firestore per signed-in Dayline user via registerStore.
 * Strictly stores activity metadata only — never OAuth tokens or secrets.
 */
export const stravaStore = registerStore<StravaClientState>("dayline_strava_v1", EMPTY_STRAVA);

export function mergeStravaActivities(
  existing: StravaActivity[],
  incoming: StravaActivity[],
  deletedIds: number[] = [],
): StravaActivity[] {
  const deletedSet = new Set(deletedIds);
  const byId = new Map<number, StravaActivity>();
  for (const act of existing) {
    if (!deletedSet.has(act.id)) byId.set(act.id, act);
  }
  for (const act of incoming) {
    if (!deletedSet.has(act.id)) byId.set(act.id, act);
  }
  return Array.from(byId.values()).sort((a, b) =>
    b.start_date_local.localeCompare(a.start_date_local),
  );
}

export function clearStravaLocalData() {
  stravaStore.update(() => EMPTY_STRAVA);
}

export function sportLabel(sportType: string): string {
  return sportType.replace(/([a-z])([A-Z])/g, "$1 $2").trim() || "Workout";
}

export function isPaceSport(sportType: string): boolean {
  const s = sportType.toLowerCase();
  return s.includes("run") || s.includes("walk") || s.includes("hike") || s.includes("swim");
}

export function formatDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0.0 km";
  const km = meters / 1000;
  return km >= 100 ? `${km.toFixed(0)} km` : `${km.toFixed(km >= 10 ? 1 : 2)} km`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
  return `${rem}s`;
}

export function formatElevation(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0 m";
  return `${Math.round(meters).toLocaleString()} m`;
}

export function formatPaceOrSpeed(activity: StravaActivity): string {
  const speed = activity.average_speed;
  if (!Number.isFinite(speed) || speed <= 0.1) return "—";
  if (activity.sport_type.toLowerCase().includes("swim")) {
    const secPer100m = 100 / speed;
    const mins = Math.floor(secPer100m / 60);
    const secs = Math.round(secPer100m % 60);
    return `${mins}:${String(secs === 60 ? 0 : secs).padStart(2, "0")} /100m`;
  }
  if (isPaceSport(activity.sport_type)) {
    const secPerKm = 1000 / speed;
    let mins = Math.floor(secPerKm / 60);
    let secs = Math.round(secPerKm % 60);
    if (secs === 60) {
      mins += 1;
      secs = 0;
    }
    return `${mins}:${String(secs).padStart(2, "0")} /km`;
  }
  return `${(speed * 3.6).toFixed(1)} km/h`;
}

export function formatActivityDate(startDateLocal: string): string {
  // Strava start_date_local is ISO-like local time ("2026-05-01T07:12:00Z"); strip trailing Z
  const cleaned = startDateLocal.replace(/Z$/, "");
  const d = new Date(cleaned);
  if (Number.isNaN(d.getTime())) return startDateLocal;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatActivityTime(startDateLocal: string): string {
  const cleaned = startDateLocal.replace(/Z$/, "");
  const d = new Date(cleaned);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export interface WeeklyStravaSummary {
  distanceMeters: number;
  movingTimeSeconds: number;
  elevationMeters: number;
  count: number;
  weekStartLabel: string;
}

export function computeWeeklySummary(
  activities: StravaActivity[],
  referenceDate: Date = new Date(),
): WeeklyStravaSummary {
  const start = new Date(referenceDate);
  const dow = (start.getDay() + 6) % 7; // Monday = 0
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - dow);

  const end = new Date(start);
  end.setDate(end.getDate() + 7);

  let distanceMeters = 0;
  let movingTimeSeconds = 0;
  let elevationMeters = 0;
  let count = 0;

  for (const act of activities) {
    const d = new Date(act.start_date_local.replace(/Z$/, ""));
    if (Number.isNaN(d.getTime())) continue;
    if (d >= start && d < end) {
      distanceMeters += act.distance || 0;
      movingTimeSeconds += act.moving_time || 0;
      elevationMeters += act.total_elevation_gain || 0;
      count += 1;
    }
  }

  return {
    distanceMeters,
    movingTimeSeconds,
    elevationMeters,
    count,
    weekStartLabel: start.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
  };
}
