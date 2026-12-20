"use client";

import { registerStore } from "../kv";
import { healthStore, normalizeHealth, type FoodEntry, type LoggedWorkout } from "./health";

export interface HcDeliveryLog {
  id: string;
  receivedAt: string;
  payloadTimestamp: string | null;
  appVersion: string | null;
  syncType: "webhook" | "test" | "local_http";
  recordCount: number;
  deletedCount: number;
  counts: Record<string, number>;
}

export interface HcWebhookWorkout {
  id: string;
  type: "run" | "walk" | "cycle" | "swim" | "yoga" | "strength";
  rawType: string;
  name: string;
  minutes: number;
  calories: number;
  distanceMeters?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  at: string;
  startTime: string;
}

export interface HcWebhookMetrics {
  steps?: { today: number; week: number[]; totalInPayload: number };
  distanceMeters?: number;
  sleep?: {
    bed?: number;
    wake?: number;
    nights: number[];
    lastDurationHours?: number;
    stagesCount?: number;
  };
  heartRate?: { current: number; resting?: number; min: number; max: number; history: number[] };
  hrvMs?: number;
  respiratoryRate?: number;
  activeCalories?: number;
  totalCalories?: number;
  hydrationLiters?: number;
  spo2?: { value: number; updatedAt: string };
  bp?: { systolic: number; diastolic: number; updatedAt: string };
  bloodGlucoseMmol?: number;
  bodyTempC?: number;
  skinTempDeltaC?: number;
  weightKg?: number;
  heightCm?: number;
  bodyFatPct?: number;
  leanBodyMassKg?: number;
  bodyWaterMassKg?: number;
  boneMassKg?: number;
  vo2Max?: number;
  bmrWatts?: number;
  mindfulnessMinutes?: number;
  workouts?: HcWebhookWorkout[];
  nutrition?: FoodEntry[];
  cycleRecords?: {
    menstruationFlow: number;
    menstruationPeriod: number;
    intermenstrualBleeding: number;
    ovulationTest: number;
    cervicalMucus: number;
    sexualActivity: number;
    basalBodyTempC?: number;
  };
}

export interface HcWebhookNormalized {
  receivedAt: string;
  payloadTimestamp: string | null;
  appVersion: string | null;
  counts: Record<string, number>;
  deleted: Array<{ type: string; id: string }>;
  metrics: HcWebhookMetrics;
  dataOrigins: string[];
}

export interface HcWebhookSnapshotResponse {
  configured: boolean;
  totalDeliveries: number;
  latest: HcWebhookNormalized | null;
  logs: HcDeliveryLog[];
  supportedTypesCount: number;
}

export interface HcWebhookClientState {
  lastSyncedAt: string | null;
  lastAppVersion: string | null;
  lastSource: "webhook" | "local_http" | "test" | null;
  lastCounts: Record<string, number>;
  extended: HcWebhookMetrics;
  dataOrigins: string[];
  /** LAN URL only — auth token is never persisted in localStorage/Firestore. */
  localServerUrl: string;
}

export const EMPTY_HC_WEBHOOK: HcWebhookClientState = {
  lastSyncedAt: null,
  lastAppVersion: null,
  lastSource: null,
  lastCounts: {},
  extended: {},
  dataOrigins: [],
  localServerUrl: "",
};

export const hcWebhookStore = registerStore<HcWebhookClientState>(
  "dayline_hc_webhook_v1",
  EMPTY_HC_WEBHOOK,
);

export const HC_TYPE_LABELS: Record<string, string> = {
  steps: "Steps",
  sleep: "Sleep",
  heart_rate: "Heart rate",
  heart_rate_variability: "HRV",
  distance: "Distance",
  active_calories: "Active kcal",
  total_calories: "Total kcal",
  weight: "Weight",
  height: "Height",
  blood_pressure: "Blood pressure",
  blood_glucose: "Blood glucose",
  oxygen_saturation: "SpO₂",
  body_temperature: "Body temp",
  skin_temperature: "Skin temp",
  respiratory_rate: "Resp. rate",
  resting_heart_rate: "Resting HR",
  exercise: "Workouts",
  hydration: "Hydration",
  nutrition: "Nutrition",
  basal_metabolic_rate: "BMR",
  body_fat: "Body fat",
  lean_body_mass: "Lean mass",
  body_water_mass: "Body water",
  vo2_max: "VO₂ max",
  bone_mass: "Bone mass",
  menstruation_flow: "Cycle flow",
  menstruation_period: "Cycle period",
  intermenstrual_bleeding: "Spotting",
  ovulation_test: "Ovulation",
  cervical_mucus: "Cervical mucus",
  sexual_activity: "Activity",
  basal_body_temperature: "Basal temp",
  mindfulness: "Mindfulness",
};

/** Apply normalized HC Webhook data directly into Dayline's Health dashboard store. */
export function applyHcNormalizedToHealthStore(
  normalized: HcWebhookNormalized,
  source: "webhook" | "local_http" | "test",
) {
  const m = normalized.metrics;

  healthStore.update((prev) => {
    const cur = normalizeHealth(prev);
    const workouts: LoggedWorkout[] | undefined = m.workouts?.map((w) => ({
      id: w.id,
      type: w.type,
      name: w.name,
      minutes: w.minutes,
      calories: w.calories,
      at: w.at,
    }));
    const activeMinFromWorkouts = m.workouts
      ? m.workouts.reduce((sum, w) => sum + w.minutes, 0)
      : undefined;

    return {
      ...cur,
      steps: m.steps
        ? {
            ...cur.steps,
            today: m.steps.today > 0 ? m.steps.today : cur.steps.today,
            week: m.steps.week.some((v) => v > 0) ? m.steps.week : cur.steps.week,
          }
        : cur.steps,
      sleep: m.sleep
        ? {
            bed: m.sleep.bed ?? cur.sleep.bed,
            wake: m.sleep.wake ?? cur.sleep.wake,
            nights: m.sleep.nights.some((n) => n > 0) ? m.sleep.nights : cur.sleep.nights,
          }
        : cur.sleep,
      heartRate: m.heartRate
        ? {
            current: m.heartRate.current || cur.heartRate.current,
            resting: m.heartRate.resting ?? cur.heartRate.resting,
            min: m.heartRate.min || cur.heartRate.min,
            max: m.heartRate.max || cur.heartRate.max,
            history:
              m.heartRate.history.length > 0 ? m.heartRate.history : cur.heartRate.history,
          }
        : cur.heartRate,
      activity: {
        ...cur.activity,
        activeMin:
          activeMinFromWorkouts !== undefined && activeMinFromWorkouts > 0
            ? activeMinFromWorkouts
            : cur.activity.activeMin,
        calories: m.activeCalories !== undefined ? m.activeCalories : cur.activity.calories,
      },
      water:
        m.hydrationLiters !== undefined && m.hydrationLiters > 0
          ? {
              ...cur.water,
              glasses: Math.max(0, Math.round(m.hydrationLiters * 4)), // 250 ml per glass
              last: new Date().getHours() * 60 + new Date().getMinutes(),
            }
          : cur.water,
      spo2: m.spo2 ?? cur.spo2,
      bp: m.bp ?? cur.bp,
      body: {
        weightKg: m.weightKg ?? cur.body.weightKg,
        heightCm: m.heightCm ?? cur.body.heightCm,
        bodyFatPct: m.bodyFatPct ?? cur.body.bodyFatPct,
        muscleKg: m.leanBodyMassKg ?? cur.body.muscleKg,
      },
      mindfulness:
        m.mindfulnessMinutes !== undefined
          ? { ...cur.mindfulness, minutes: m.mindfulnessMinutes }
          : cur.mindfulness,
      nutrition:
        m.nutrition && m.nutrition.length > 0
          ? { ...cur.nutrition, foods: m.nutrition }
          : cur.nutrition,
      recentWorkouts:
        workouts && workouts.length > 0 ? workouts : cur.recentWorkouts,
    };
  });

  hcWebhookStore.update((prev) => ({
    ...prev,
    lastSyncedAt: normalized.receivedAt,
    lastAppVersion: normalized.appVersion,
    lastSource: source,
    lastCounts: normalized.counts,
    extended: { ...prev.extended, ...m },
    dataOrigins: normalized.dataOrigins.length > 0 ? normalized.dataOrigins : prev.dataOrigins,
  }));
}

function asNum(v: unknown): number | null {
  const n = Number(v);
  return typeof v !== "boolean" && v !== null && v !== "" && Number.isFinite(n) ? n : null;
}

function asArr(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
    : [];
}

function parseMs(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function fmtHm(v: unknown): string {
  const ms = parseMs(v);
  const d = ms !== null ? new Date(ms) : new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function latestRec(arr: Record<string, unknown>[]): Record<string, unknown> | null {
  if (arr.length === 0) return null;
  let best = arr[0];
  let bestMs = parseMs(best["time"]) ?? parseMs(best["end_time"]) ?? parseMs(best["start_time"]) ?? 0;
  for (let i = 1; i < arr.length; i++) {
    const ms =
      parseMs(arr[i]["time"]) ?? parseMs(arr[i]["end_time"]) ?? parseMs(arr[i]["start_time"]) ?? 0;
    if (ms >= bestMs) {
      best = arr[i];
      bestMs = ms;
    }
  }
  return best;
}

function mapExerciseType(rawType: string): HcWebhookWorkout["type"] {
  const t = rawType.toLowerCase();
  if (t.includes("run") || t.includes("jog") || t.includes("treadmill")) return "run";
  if (t.includes("walk") || t.includes("hik")) return "walk";
  if (t.includes("bik") || t.includes("cycl") || t.includes("spin")) return "cycle";
  if (t.includes("swim") || t.includes("row")) return "swim";
  if (t.includes("yoga") || t.includes("pilates") || t.includes("stretch")) return "yoga";
  return "strength";
}

function prettyName(rawType: string): string {
  const s = rawType.replace(/^EXERCISE_TYPE_/i, "").replace(/_/g, " ").toLowerCase().trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Workout";
}

/**
 * Client-side normalizer for HC Webhook's direct LAN Local HTTP endpoint
 * (`GET http://<phone-ip>:8787/?days=7`, same JSON schema as webhooks).
 */
export function normalizeLocalHcPayload(payload: Record<string, unknown>): HcWebhookNormalized {
  const nowMs = Date.now();
  const weekStart = new Date(nowMs);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekStartMs = weekStart.getTime();
  const isToday = (ms: number) => {
    const a = new Date(ms);
    const b = new Date(nowMs);
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  };

  const counts: Record<string, number> = {};
  const originSet = new Set<string>();
  for (const key of Object.keys(HC_TYPE_LABELS)) {
    const arr = asArr(payload[key]);
    if (arr.length > 0) {
      counts[key] = arr.length;
      for (const r of arr) {
        const meta = r["metadata"] as { data_origin?: string } | undefined;
        if (meta?.data_origin) originSet.add(meta.data_origin);
      }
    }
  }

  const metrics: HcWebhookMetrics = {};

  const stepsArr = asArr(payload["steps"]);
  if (stepsArr.length > 0) {
    const week = [0, 0, 0, 0, 0, 0, 0];
    let today = 0;
    let total = 0;
    for (const r of stepsArr) {
      const c = asNum(r["count"]);
      if (c === null || c < 0) continue;
      total += c;
      const ms = parseMs(r["end_time"]) ?? parseMs(r["start_time"]) ?? nowMs;
      if (ms >= weekStartMs && ms < weekStartMs + 7 * 86_400_000) {
        week[(new Date(ms).getDay() + 6) % 7] += c;
      }
      if (isToday(ms)) today += c;
    }
    metrics.steps = {
      today: Math.round(today > 0 ? today : total),
      week: week.map((v) => Math.round(v)),
      totalInPayload: Math.round(total),
    };
  }

  const distArr = asArr(payload["distance"]);
  if (distArr.length > 0) {
    const total = distArr.reduce((s, r) => s + Math.max(0, asNum(r["meters"]) ?? 0), 0);
    metrics.distanceMeters = Math.round(total);
  }

  const sleepArr = asArr(payload["sleep"]);
  if (sleepArr.length > 0) {
    const nights = [0, 0, 0, 0, 0, 0, 0];
    let bestEnd = 0;
    let bestDur = 0;
    for (const r of sleepArr) {
      const dur = asNum(r["duration_seconds"]) ?? 0;
      const endMs = parseMs(r["session_end_time"]) ?? nowMs;
      const hrs = Math.round((dur / 3600) * 10) / 10;
      if (hrs > 0 && endMs >= weekStartMs && endMs < weekStartMs + 7 * 86_400_000) {
        const idx = (new Date(endMs).getDay() + 6) % 7;
        nights[idx] = Math.max(nights[idx], hrs);
      }
      if (endMs >= bestEnd && dur > 0) {
        bestEnd = endMs;
        bestDur = dur;
      }
    }
    if (bestEnd > 0) {
      const wake = new Date(bestEnd);
      const bed = new Date(bestEnd - bestDur * 1000);
      metrics.sleep = {
        bed: bed.getHours() * 60 + bed.getMinutes(),
        wake: wake.getHours() * 60 + wake.getMinutes(),
        nights,
        lastDurationHours: Math.round((bestDur / 3600) * 10) / 10,
      };
    }
  }

  const hrArr = asArr(payload["heart_rate"]);
  const restingRec = latestRec(asArr(payload["resting_heart_rate"]));
  const restingBpm = restingRec ? asNum(restingRec["bpm"]) : null;
  if (hrArr.length > 0 || restingBpm !== null) {
    const vals = hrArr
      .map((r) => asNum(r["avg"]) ?? asNum(r["bpm"]))
      .filter((v): v is number => v !== null && v > 0)
      .map((v) => Math.round(v));
    const step = Math.max(1, Math.floor(vals.length / 24));
    const history = vals.filter((_, i) => i % step === 0).slice(0, 24);
    const current = vals[vals.length - 1] ?? (restingBpm !== null ? Math.round(restingBpm) : 0);
    metrics.heartRate = {
      current,
      ...(restingBpm !== null ? { resting: Math.round(restingBpm) } : {}),
      min: vals.length > 0 ? Math.min(...vals) : current,
      max: vals.length > 0 ? Math.max(...vals) : current,
      history: history.length > 0 ? history : current > 0 ? [current] : [],
    };
  }

  const hrvRec = latestRec(asArr(payload["heart_rate_variability"]));
  if (hrvRec) {
    const v = asNum(hrvRec["avg"]) ?? asNum(hrvRec["rmssd_millis"]);
    if (v !== null) metrics.hrvMs = Math.round(v * 10) / 10;
  }
  const respRec = latestRec(asArr(payload["respiratory_rate"]));
  if (respRec) {
    const v = asNum(respRec["avg"]) ?? asNum(respRec["rate"]);
    if (v !== null) metrics.respiratoryRate = Math.round(v * 10) / 10;
  }
  const spo2Rec = latestRec(asArr(payload["oxygen_saturation"]));
  if (spo2Rec) {
    const v = asNum(spo2Rec["avg"]) ?? asNum(spo2Rec["percentage"]);
    if (v !== null) metrics.spo2 = { value: Math.round(v * 10) / 10, updatedAt: fmtHm(spo2Rec["time"]) };
  }
  const bpRec = latestRec(asArr(payload["blood_pressure"]));
  if (bpRec) {
    const s = asNum(bpRec["systolic"]);
    const d = asNum(bpRec["diastolic"]);
    if (s !== null && d !== null) {
      metrics.bp = { systolic: Math.round(s), diastolic: Math.round(d), updatedAt: fmtHm(bpRec["time"]) };
    }
  }
  const gluRec = latestRec(asArr(payload["blood_glucose"]));
  if (gluRec) {
    const v = asNum(gluRec["mmol_per_liter"]);
    if (v !== null) metrics.bloodGlucoseMmol = Math.round(v * 100) / 100;
  }
  const wtRec = latestRec(asArr(payload["weight"]));
  if (wtRec && asNum(wtRec["kilograms"]) !== null) {
    metrics.weightKg = Math.round(Number(wtRec["kilograms"]) * 10) / 10;
  }
  const htRec = latestRec(asArr(payload["height"]));
  if (htRec && asNum(htRec["meters"]) !== null) {
    metrics.heightCm = Math.round(Number(htRec["meters"]) * 1000) / 10;
  }
  const bfRec = latestRec(asArr(payload["body_fat"]));
  if (bfRec && asNum(bfRec["percentage"]) !== null) {
    metrics.bodyFatPct = Math.round(Number(bfRec["percentage"]) * 10) / 10;
  }
  const leanRec = latestRec(asArr(payload["lean_body_mass"]));
  if (leanRec && asNum(leanRec["kilograms"]) !== null) {
    metrics.leanBodyMassKg = Math.round(Number(leanRec["kilograms"]) * 10) / 10;
  }
  const vo2Rec = latestRec(asArr(payload["vo2_max"]));
  if (vo2Rec && asNum(vo2Rec["ml_per_kg_per_min"]) !== null) {
    metrics.vo2Max = Math.round(Number(vo2Rec["ml_per_kg_per_min"]) * 10) / 10;
  }
  const actCal = asArr(payload["active_calories"]);
  if (actCal.length > 0) {
    metrics.activeCalories = Math.round(
      actCal.reduce((s, r) => s + Math.max(0, asNum(r["calories"]) ?? 0), 0),
    );
  }
  const totCal = asArr(payload["total_calories"]);
  if (totCal.length > 0) {
    metrics.totalCalories = Math.round(
      totCal.reduce((s, r) => s + Math.max(0, asNum(r["calories"]) ?? 0), 0),
    );
  }
  const hyd = asArr(payload["hydration"]);
  if (hyd.length > 0) {
    metrics.hydrationLiters =
      Math.round(hyd.reduce((s, r) => s + Math.max(0, asNum(r["liters"]) ?? 0), 0) * 100) / 100;
  }
  const mind = asArr(payload["mindfulness"]);
  if (mind.length > 0) {
    const sec = mind.reduce((s, r) => s + Math.max(0, asNum(r["duration_seconds"]) ?? 0), 0);
    if (sec > 0) metrics.mindfulnessMinutes = Math.round(sec / 60);
  }
  const exArr = asArr(payload["exercise"]);
  if (exArr.length > 0) {
    metrics.workouts = exArr.slice(0, 30).map((r, i) => {
      const rawType = typeof r["type"] === "string" ? r["type"] : "Workout";
      const startTime = typeof r["start_time"] === "string" ? r["start_time"] : new Date().toISOString();
      return {
        id: `hcl-${i}-${startTime}`,
        type: mapExerciseType(rawType),
        rawType,
        name: prettyName(rawType),
        minutes: Math.max(1, Math.round((asNum(r["duration_seconds"]) ?? 0) / 60)),
        calories: 0,
        distanceMeters: asNum(r["distance_meters"]) ?? undefined,
        avgHeartRate: asNum(r["avg_heart_rate_bpm"]) ?? undefined,
        maxHeartRate: asNum(r["max_heart_rate_bpm"]) ?? undefined,
        at: fmtHm(startTime),
        startTime,
      };
    });
  }

  return {
    receivedAt: new Date(nowMs).toISOString(),
    payloadTimestamp: typeof payload["timestamp"] === "string" ? payload["timestamp"] : null,
    appVersion: typeof payload["app_version"] === "string" ? payload["app_version"] : null,
    counts,
    deleted: [],
    metrics,
    dataOrigins: Array.from(originSet),
  };
}
