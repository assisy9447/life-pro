import crypto from 'node:crypto';

/**
 * Schema & normalizer matching https://github.com/mcnaveen/health-connect-webhook
 * Supports all 33 documented Health Connect payload keys, aggregate & raw sample shapes,
 * record metadata, and Changes API `deleted` entries.
 */

export const HC_WEBHOOK_DATA_TYPES = [
  'steps',
  'sleep',
  'heart_rate',
  'heart_rate_variability',
  'distance',
  'active_calories',
  'total_calories',
  'weight',
  'height',
  'blood_pressure',
  'blood_glucose',
  'oxygen_saturation',
  'body_temperature',
  'skin_temperature',
  'respiratory_rate',
  'resting_heart_rate',
  'exercise',
  'hydration',
  'nutrition',
  'basal_metabolic_rate',
  'body_fat',
  'lean_body_mass',
  'body_water_mass',
  'vo2_max',
  'bone_mass',
  'menstruation_flow',
  'menstruation_period',
  'intermenstrual_bleeding',
  'ovulation_test',
  'cervical_mucus',
  'sexual_activity',
  'basal_body_temperature',
  'mindfulness',
] as const;

export type HcWebhookDataType = (typeof HC_WEBHOOK_DATA_TYPES)[number];

export interface HcRecordMetadata {
  id?: string;
  data_origin?: string;
  recording_method?: string;
  last_modified_time?: string;
  zone_offset_seconds?: number;
  start_zone_offset_seconds?: number;
  end_zone_offset_seconds?: number;
  client_record_id?: string;
  client_record_version?: number;
  device?: {
    manufacturer?: string;
    model?: string;
    type?: string;
  };
}

export interface HcDeletedRecord {
  type: string;
  id: string;
}

export interface HcWebhookPayload {
  timestamp?: string;
  app_version?: string;
  deleted?: HcDeletedRecord[];
  [key: string]: unknown;
}

export interface HcDeliveryLog {
  id: string;
  receivedAt: string;
  payloadTimestamp: string | null;
  appVersion: string | null;
  syncType: 'webhook' | 'test';
  recordCount: number;
  deletedCount: number;
  counts: Partial<Record<HcWebhookDataType, number>>;
}

export interface HcWebhookNormalized {
  receivedAt: string;
  payloadTimestamp: string | null;
  appVersion: string | null;
  counts: Partial<Record<HcWebhookDataType, number>>;
  deleted: HcDeletedRecord[];
  metrics: {
    steps?: { today: number; week: number[]; totalInPayload: number };
    distanceMeters?: number;
    sleep?: { bed?: number; wake?: number; nights: number[]; lastDurationHours?: number; stagesCount?: number };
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
    workouts?: Array<{
      id: string;
      type: 'run' | 'walk' | 'cycle' | 'swim' | 'yoga' | 'strength';
      rawType: string;
      name: string;
      minutes: number;
      calories: number;
      distanceMeters?: number;
      avgHeartRate?: number;
      maxHeartRate?: number;
      at: string;
      startTime: string;
    }>;
    nutrition?: Array<{
      id: string;
      name: string;
      kcal: number;
      carbs: number;
      protein: number;
      fat: number;
      meal: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
      at: string;
    }>;
    cycleRecords?: {
      menstruationFlow: number;
      menstruationPeriod: number;
      intermenstrualBleeding: number;
      ovulationTest: number;
      cervicalMucus: number;
      sexualActivity: number;
      basalBodyTempC?: number;
    };
  };
  dataOrigins: string[];
}

interface HcGlobalStore {
  __hcWebhookLatest?: HcWebhookNormalized | null;
  __hcWebhookLogs?: HcDeliveryLog[];
  __hcWebhookTotalDeliveries?: number;
  __hcWebhookLastRaw?: HcWebhookPayload | null;
}

const g = globalThis as typeof globalThis & HcGlobalStore;
if (!g.__hcWebhookLogs) g.__hcWebhookLogs = [];
if (typeof g.__hcWebhookTotalDeliveries !== 'number') g.__hcWebhookTotalDeliveries = 0;

const MAX_LOGS = 40;

export function getHcWebhookApiKey(): string {
  return (process.env['HEALTH_CONNECT_WEBHOOK_KEY'] || '').trim();
}

export function verifyHcWebhookApiKey(xApiKey?: string, authHeader?: string): boolean {
  const expected = getHcWebhookApiKey();
  if (!expected) return false;

  let candidate = (xApiKey || '').trim();
  if (!candidate && authHeader) {
    const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) candidate = match[1].trim();
  }
  if (!candidate) return false;

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(candidate, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function asNum(v: unknown): number | null {
  const n = Number(v);
  return typeof v !== 'boolean' && v !== null && v !== '' && Number.isFinite(n) ? n : null;
}

function asStr(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function asArray(v: unknown): Record<string, unknown>[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object');
}

function parseTimeMs(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function formatHm(v: unknown): string {
  const ms = parseTimeMs(v);
  const d = ms !== null ? new Date(ms) : new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dayIndexMon0(ms: number): number {
  const d = new Date(ms);
  return (d.getDay() + 6) % 7;
}

function isSameLocalDay(aMs: number, bMs: number): boolean {
  const a = new Date(aMs);
  const b = new Date(bMs);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function latestRecord(records: Record<string, unknown>[], key = 'time'): Record<string, unknown> | null {
  if (records.length === 0) return null;
  let best = records[0];
  let bestMs = parseTimeMs(best[key]) ?? parseTimeMs(best['end_time']) ?? parseTimeMs(best['start_time']) ?? 0;
  for (let i = 1; i < records.length; i++) {
    const r = records[i];
    const ms = parseTimeMs(r[key]) ?? parseTimeMs(r['end_time']) ?? parseTimeMs(r['start_time']) ?? 0;
    if (ms >= bestMs) {
      best = r;
      bestMs = ms;
    }
  }
  return best;
}

function mapExerciseType(rawType: string): 'run' | 'walk' | 'cycle' | 'swim' | 'yoga' | 'strength' {
  const t = rawType.toLowerCase();
  if (t.includes('run') || t.includes('jog') || t.includes('treadmill')) return 'run';
  if (t.includes('walk') || t.includes('hik')) return 'walk';
  if (t.includes('bik') || t.includes('cycl') || t.includes('spin')) return 'cycle';
  if (t.includes('swim') || t.includes('row') || t.includes('water')) return 'swim';
  if (t.includes('yoga') || t.includes('pilates') || t.includes('stretch')) return 'yoga';
  return 'strength';
}

function prettyExerciseName(rawType: string): string {
  const cleaned = rawType
    .replace(/^EXERCISE_TYPE_/i, '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .trim();
  if (!cleaned) return 'Workout';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function mapMealType(raw: string | null): 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' {
  const m = (raw || '').toLowerCase();
  if (m === 'breakfast') return 'Breakfast';
  if (m === 'lunch') return 'Lunch';
  if (m === 'dinner') return 'Dinner';
  return 'Snack';
}

function startOfCurrentWeekMs(nowMs: number): number {
  const d = new Date(nowMs);
  const dow = (d.getDay() + 6) % 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export function normalizeHcWebhookPayload(payload: HcWebhookPayload): HcWebhookNormalized {
  const nowMs = Date.now();
  const weekStartMs = startOfCurrentWeekMs(nowMs);
  const receivedAt = new Date(nowMs).toISOString();
  const payloadTimestamp = asStr(payload.timestamp);
  const appVersion = asStr(payload.app_version);

  const counts: Partial<Record<HcWebhookDataType, number>> = {};
  const originSet = new Set<string>();

  for (const key of HC_WEBHOOK_DATA_TYPES) {
    const arr = asArray(payload[key]);
    if (arr.length > 0) {
      counts[key] = arr.length;
      for (const rec of arr) {
        const meta = rec['metadata'] as HcRecordMetadata | undefined;
        if (meta?.data_origin && typeof meta.data_origin === 'string') {
          originSet.add(meta.data_origin);
        }
      }
    }
  }

  const deleted: HcDeletedRecord[] = Array.isArray(payload.deleted)
    ? payload.deleted
        .filter(
          (d): d is HcDeletedRecord =>
            Boolean(d) && typeof d === 'object' && typeof d.type === 'string' && typeof d.id === 'string',
        )
        .slice(0, 500)
    : [];

  const metrics: HcWebhookNormalized['metrics'] = {};

  // 1. Steps
  const stepsArr = asArray(payload['steps']);
  if (stepsArr.length > 0) {
    const week: number[] = [0, 0, 0, 0, 0, 0, 0];
    let today = 0;
    let totalInPayload = 0;
    for (const r of stepsArr) {
      const c = asNum(r['count']);
      if (c === null || c < 0) continue;
      totalInPayload += c;
      const ms = parseTimeMs(r['end_time']) ?? parseTimeMs(r['start_time']) ?? nowMs;
      if (ms >= weekStartMs && ms < weekStartMs + 7 * 86_400_000) {
        week[dayIndexMon0(ms)] += c;
      }
      if (isSameLocalDay(ms, nowMs)) {
        today += c;
      }
    }
    if (today === 0 && !week.some((v) => v !== 0)) {
      today = Math.round(totalInPayload);
      week[dayIndexMon0(nowMs)] = today;
    }
    metrics.steps = {
      today: Math.round(today),
      week: week.map((v) => Math.round(v)),
      totalInPayload: Math.round(totalInPayload),
    };
  }

  // 2. Distance (meters)
  const distArr = asArray(payload['distance']);
  if (distArr.length > 0) {
    let todayDist = 0;
    let totalDist = 0;
    for (const r of distArr) {
      const m = asNum(r['meters']);
      if (m === null || m < 0) continue;
      totalDist += m;
      const ms = parseTimeMs(r['end_time']) ?? parseTimeMs(r['start_time']) ?? nowMs;
      if (isSameLocalDay(ms, nowMs)) todayDist += m;
    }
    metrics.distanceMeters = Math.round(todayDist > 0 ? todayDist : totalDist);
  }

  // 3. Sleep
  const sleepArr = asArray(payload['sleep']);
  if (sleepArr.length > 0) {
    const nights: number[] = [0, 0, 0, 0, 0, 0, 0];
    let bestEndMs = 0;
    let bestDurSec = 0;
    let stagesCount = 0;
    for (const r of sleepArr) {
      const durSec = asNum(r['duration_seconds']) ?? 0;
      const endMs = parseTimeMs(r['session_end_time']) ?? nowMs;
      const hrs = Math.round((durSec / 3600) * 10) / 10;
      if (hrs > 0 && endMs >= weekStartMs && endMs < weekStartMs + 7 * 86_400_000) {
        nights[dayIndexMon0(endMs)] = Math.max(nights[dayIndexMon0(endMs)], hrs);
      }
      if (endMs >= bestEndMs && durSec > 0) {
        bestEndMs = endMs;
        bestDurSec = durSec;
        stagesCount = Array.isArray(r['stages']) ? r['stages'].length : 0;
      }
    }
    if (bestEndMs > 0) {
      const wakeDate = new Date(bestEndMs);
      const bedDate = new Date(bestEndMs - bestDurSec * 1000);
      const lastHrs = Math.round((bestDurSec / 3600) * 10) / 10;
      if (!nights.some((n) => n !== 0)) nights[dayIndexMon0(nowMs)] = lastHrs;
      metrics.sleep = {
        bed: bedDate.getHours() * 60 + bedDate.getMinutes(),
        wake: wakeDate.getHours() * 60 + wakeDate.getMinutes(),
        nights,
        lastDurationHours: lastHrs,
        stagesCount,
      };
    }
  }

  // 4. Heart rate (supports both sample `{ bpm }` and N-minute aggregate `{ avg, min, max, bpm }`)
  const hrArr = asArray(payload['heart_rate']);
  const restingArr = asArray(payload['resting_heart_rate']);
  const latestResting = latestRecord(restingArr);
  const restingBpm = latestResting ? asNum(latestResting['bpm']) : null;

  if (hrArr.length > 0 || restingBpm !== null) {
    const bpms: number[] = [];
    let minHr = Infinity;
    let maxHr = -Infinity;
    for (const r of hrArr) {
      const avg = asNum(r['avg']) ?? asNum(r['bpm']);
      const lo = asNum(r['min']) ?? avg;
      const hi = asNum(r['max']) ?? avg;
      if (avg !== null && avg > 0) bpms.push(Math.round(avg));
      if (lo !== null && lo > 0 && lo < minHr) minHr = lo;
      if (hi !== null && hi > 0 && hi > maxHr) maxHr = hi;
    }
    // Downsample to max 24 points for crisp chart display
    const step = Math.max(1, Math.floor(bpms.length / 24));
    const history: number[] = [];
    for (let i = 0; i < bpms.length; i += step) history.push(bpms[i]);
    if (history.length > 24) history.length = 24;

    const latestHr = latestRecord(hrArr);
    const current =
      (latestHr ? asNum(latestHr['avg']) ?? asNum(latestHr['bpm']) : null) ??
      bpms[bpms.length - 1] ??
      restingBpm ??
      0;

    metrics.heartRate = {
      current: Math.round(current),
      ...(restingBpm !== null ? { resting: Math.round(restingBpm) } : {}),
      min: Number.isFinite(minHr) ? Math.round(minHr) : Math.round(current),
      max: Number.isFinite(maxHr) ? Math.round(maxHr) : Math.round(current),
      history: history.length > 0 ? history : current > 0 ? [Math.round(current)] : [],
    };
  }

  // 5. HRV, Respiratory Rate, SpO2, BP, Glucose, Temp
  const hrvLatest = latestRecord(asArray(payload['heart_rate_variability']));
  if (hrvLatest) {
    const v = asNum(hrvLatest['avg']) ?? asNum(hrvLatest['rmssd_millis']);
    if (v !== null) metrics.hrvMs = Math.round(v * 10) / 10;
  }

  const respLatest = latestRecord(asArray(payload['respiratory_rate']));
  if (respLatest) {
    const v = asNum(respLatest['avg']) ?? asNum(respLatest['rate']);
    if (v !== null) metrics.respiratoryRate = Math.round(v * 10) / 10;
  }

  const spo2Latest = latestRecord(asArray(payload['oxygen_saturation']));
  if (spo2Latest) {
    const v = asNum(spo2Latest['avg']) ?? asNum(spo2Latest['percentage']);
    if (v !== null) {
      metrics.spo2 = {
        value: Math.round(v * 10) / 10,
        updatedAt: formatHm(spo2Latest['time']),
      };
    }
  }

  const bpLatest = latestRecord(asArray(payload['blood_pressure']));
  if (bpLatest) {
    const sys = asNum(bpLatest['systolic']);
    const dia = asNum(bpLatest['diastolic']);
    if (sys !== null && dia !== null) {
      metrics.bp = {
        systolic: Math.round(sys),
        diastolic: Math.round(dia),
        updatedAt: formatHm(bpLatest['time']),
      };
    }
  }

  const glucoseLatest = latestRecord(asArray(payload['blood_glucose']));
  if (glucoseLatest) {
    const v = asNum(glucoseLatest['mmol_per_liter']);
    if (v !== null) metrics.bloodGlucoseMmol = Math.round(v * 100) / 100;
  }

  const bodyTempLatest = latestRecord(asArray(payload['body_temperature']));
  if (bodyTempLatest) {
    const v = asNum(bodyTempLatest['celsius']);
    if (v !== null) metrics.bodyTempC = Math.round(v * 10) / 10;
  }

  const skinTempLatest = latestRecord(asArray(payload['skin_temperature']));
  if (skinTempLatest) {
    const v = asNum(skinTempLatest['avg_delta_celsius']) ?? asNum(skinTempLatest['delta_celsius']);
    if (v !== null) metrics.skinTempDeltaC = Math.round(v * 100) / 100;
  }

  // 6. Calories
  const actCalArr = asArray(payload['active_calories']);
  if (actCalArr.length > 0) {
    let todayCal = 0;
    let totalCal = 0;
    for (const r of actCalArr) {
      const c = asNum(r['calories']);
      if (c === null || c < 0) continue;
      totalCal += c;
      const ms = parseTimeMs(r['end_time']) ?? parseTimeMs(r['start_time']) ?? nowMs;
      if (isSameLocalDay(ms, nowMs)) todayCal += c;
    }
    metrics.activeCalories = Math.round(todayCal > 0 ? todayCal : totalCal);
  }

  const totCalArr = asArray(payload['total_calories']);
  if (totCalArr.length > 0) {
    let todayCal = 0;
    let totalCal = 0;
    for (const r of totCalArr) {
      const c = asNum(r['calories']);
      if (c === null || c < 0) continue;
      totalCal += c;
      const ms = parseTimeMs(r['end_time']) ?? parseTimeMs(r['start_time']) ?? nowMs;
      if (isSameLocalDay(ms, nowMs)) todayCal += c;
    }
    metrics.totalCalories = Math.round(todayCal > 0 ? todayCal : totalCal);
  }

  // 7. Hydration
  const hydrationArr = asArray(payload['hydration']);
  if (hydrationArr.length > 0) {
    let todayL = 0;
    let totalL = 0;
    for (const r of hydrationArr) {
      const l = asNum(r['liters']);
      if (l === null || l < 0) continue;
      totalL += l;
      const ms = parseTimeMs(r['end_time']) ?? parseTimeMs(r['start_time']) ?? nowMs;
      if (isSameLocalDay(ms, nowMs)) todayL += l;
    }
    metrics.hydrationLiters = Math.round((todayL > 0 ? todayL : totalL) * 100) / 100;
  }

  // 8. Body composition & fitness
  const weightLatest = latestRecord(asArray(payload['weight']));
  if (weightLatest) {
    const kg = asNum(weightLatest['kilograms']);
    if (kg !== null && kg > 0) metrics.weightKg = Math.round(kg * 10) / 10;
  }

  const heightLatest = latestRecord(asArray(payload['height']));
  if (heightLatest) {
    const m = asNum(heightLatest['meters']);
    if (m !== null && m > 0) metrics.heightCm = Math.round(m * 1000) / 10;
  }

  const bodyFatLatest = latestRecord(asArray(payload['body_fat']));
  if (bodyFatLatest) {
    const pct = asNum(bodyFatLatest['percentage']);
    if (pct !== null && pct >= 0) metrics.bodyFatPct = Math.round(pct * 10) / 10;
  }

  const leanLatest = latestRecord(asArray(payload['lean_body_mass']));
  if (leanLatest) {
    const kg = asNum(leanLatest['kilograms']);
    if (kg !== null && kg > 0) metrics.leanBodyMassKg = Math.round(kg * 10) / 10;
  }

  const waterMassLatest = latestRecord(asArray(payload['body_water_mass']));
  if (waterMassLatest) {
    const kg = asNum(waterMassLatest['kilograms']);
    if (kg !== null && kg > 0) metrics.bodyWaterMassKg = Math.round(kg * 10) / 10;
  }

  const boneLatest = latestRecord(asArray(payload['bone_mass']));
  if (boneLatest) {
    const kg = asNum(boneLatest['kilograms']);
    if (kg !== null && kg > 0) metrics.boneMassKg = Math.round(kg * 100) / 100;
  }

  const vo2Latest = latestRecord(asArray(payload['vo2_max']));
  if (vo2Latest) {
    const v = asNum(vo2Latest['ml_per_kg_per_min']);
    if (v !== null && v > 0) metrics.vo2Max = Math.round(v * 10) / 10;
  }

  const bmrLatest = latestRecord(asArray(payload['basal_metabolic_rate']));
  if (bmrLatest) {
    const w = asNum(bmrLatest['watts']);
    if (w !== null && w > 0) metrics.bmrWatts = Math.round(w * 10) / 10;
  }

  // 9. Mindfulness
  const mindfulnessArr = asArray(payload['mindfulness']);
  if (mindfulnessArr.length > 0) {
    let sec = 0;
    for (const r of mindfulnessArr) {
      const d = asNum(r['duration_seconds']);
      if (d !== null && d > 0) sec += d;
    }
    if (sec > 0) metrics.mindfulnessMinutes = Math.round(sec / 60);
  }

  // 10. Exercise sessions
  const exerciseArr = asArray(payload['exercise']);
  if (exerciseArr.length > 0) {
    metrics.workouts = exerciseArr.slice(0, 30).map((r, i) => {
      const rawType = asStr(r['type']) ?? 'Workout';
      const meta = r['metadata'] as HcRecordMetadata | undefined;
      const durSec = asNum(r['duration_seconds']) ?? 0;
      const minutes = Math.max(1, Math.round(durSec / 60));
      const startTime = asStr(r['start_time']) ?? receivedAt;
      const avgHr = asNum(r['avg_heart_rate_bpm']);
      const maxHr = asNum(r['max_heart_rate_bpm']);
      const dist = asNum(r['distance_meters']);
      return {
        id: meta?.id || `hcw-${i}-${startTime}`,
        type: mapExerciseType(rawType),
        rawType,
        name: prettyExerciseName(rawType),
        minutes,
        calories: 0,
        ...(dist !== null && dist > 0 ? { distanceMeters: Math.round(dist) } : {}),
        ...(avgHr !== null && avgHr > 0 ? { avgHeartRate: Math.round(avgHr) } : {}),
        ...(maxHr !== null && maxHr > 0 ? { maxHeartRate: Math.round(maxHr) } : {}),
        at: formatHm(startTime),
        startTime,
      };
    });
  }

  // 11. Nutrition
  const nutritionArr = asArray(payload['nutrition']);
  if (nutritionArr.length > 0) {
    metrics.nutrition = nutritionArr.slice(0, 40).map((r, i) => {
      const meta = r['metadata'] as HcRecordMetadata | undefined;
      const startTime = asStr(r['start_time']) ?? receivedAt;
      const meal = mapMealType(asStr(r['meal_type']));
      return {
        id: meta?.id || `hcn-${i}-${startTime}`,
        name: asStr(r['name']) ?? meal,
        kcal: Math.round(asNum(r['calories']) ?? 0),
        carbs: Math.round(asNum(r['carbs_grams']) ?? 0),
        protein: Math.round(asNum(r['protein_grams']) ?? 0),
        fat: Math.round(asNum(r['fat_grams']) ?? 0),
        meal,
        at: formatHm(startTime),
      };
    });
  }

  // 12. Cycle / reproductive health counts
  const bbtLatest = latestRecord(asArray(payload['basal_body_temperature']));
  const cycleCounts = {
    menstruationFlow: asArray(payload['menstruation_flow']).length,
    menstruationPeriod: asArray(payload['menstruation_period']).length,
    intermenstrualBleeding: asArray(payload['intermenstrual_bleeding']).length,
    ovulationTest: asArray(payload['ovulation_test']).length,
    cervicalMucus: asArray(payload['cervical_mucus']).length,
    sexualActivity: asArray(payload['sexual_activity']).length,
    ...(bbtLatest && asNum(bbtLatest['celsius']) !== null
      ? { basalBodyTempC: Math.round(Number(bbtLatest['celsius']) * 100) / 100 }
      : {}),
  };
  if (
    cycleCounts.menstruationFlow +
      cycleCounts.menstruationPeriod +
      cycleCounts.intermenstrualBleeding +
      cycleCounts.ovulationTest +
      cycleCounts.cervicalMucus +
      cycleCounts.sexualActivity >
      0 ||
    cycleCounts.basalBodyTempC !== undefined
  ) {
    metrics.cycleRecords = cycleCounts;
  }

  return {
    receivedAt,
    payloadTimestamp,
    appVersion,
    counts,
    deleted,
    metrics,
    dataOrigins: Array.from(originSet).slice(0, 20),
  };
}

export function ingestHcWebhookPayload(
  payload: HcWebhookPayload,
  syncType: 'webhook' | 'test' = 'webhook',
): { normalized: HcWebhookNormalized; log: HcDeliveryLog } {
  const normalized = normalizeHcWebhookPayload(payload);
  const recordCount = Object.values(normalized.counts).reduce((sum, n) => sum + (n ?? 0), 0);

  const log: HcDeliveryLog = {
    id: crypto.randomBytes(8).toString('hex'),
    receivedAt: normalized.receivedAt,
    payloadTimestamp: normalized.payloadTimestamp,
    appVersion: normalized.appVersion,
    syncType,
    recordCount,
    deletedCount: normalized.deleted.length,
    counts: normalized.counts,
  };

  g.__hcWebhookLatest = normalized;
  g.__hcWebhookLastRaw = payload;
  g.__hcWebhookTotalDeliveries = (g.__hcWebhookTotalDeliveries ?? 0) + 1;
  g.__hcWebhookLogs = [log, ...(g.__hcWebhookLogs ?? [])].slice(0, MAX_LOGS);

  return { normalized, log };
}

export function getHcWebhookSnapshot() {
  return {
    configured: Boolean(getHcWebhookApiKey()),
    totalDeliveries: g.__hcWebhookTotalDeliveries ?? 0,
    latest: g.__hcWebhookLatest ?? null,
    logs: g.__hcWebhookLogs ?? [],
    supportedTypesCount: HC_WEBHOOK_DATA_TYPES.length,
  };
}

export function clearHcWebhookData() {
  g.__hcWebhookLatest = null;
  g.__hcWebhookLastRaw = null;
  g.__hcWebhookLogs = [];
  g.__hcWebhookTotalDeliveries = 0;
}

export function buildSampleHcWebhookPayload(): HcWebhookPayload {
  const now = new Date();
  const iso = (minAgo: number) => new Date(now.getTime() - minAgo * 60_000).toISOString();
  return {
    timestamp: now.toISOString(),
    app_version: 'sample-test',
    steps: [{ count: 7420, start_time: iso(600), end_time: iso(1) }],
    distance: [{ meters: 5340, start_time: iso(600), end_time: iso(1) }],
    active_calories: [{ calories: 385, start_time: iso(600), end_time: iso(1) }],
    total_calories: [{ calories: 2040, start_time: iso(600), end_time: iso(1) }],
    sleep: [{ session_end_time: iso(420), duration_seconds: 26400, stages: [{ stage: 'deep', start_time: iso(780), end_time: iso(700), duration_seconds: 4800 }] }],
    heart_rate: [
      { time: iso(180), avg: 62, min: 56, max: 70, bpm: 62 },
      { time: iso(120), avg: 78, min: 66, max: 98, bpm: 78 },
      { time: iso(60), avg: 124, min: 96, max: 152, bpm: 124 },
      { time: iso(5), avg: 68, min: 62, max: 74, bpm: 68 },
    ],
    resting_heart_rate: [{ bpm: 56, time: iso(420) }],
    heart_rate_variability: [{ rmssd_millis: 54.2, time: iso(420) }],
    oxygen_saturation: [{ percentage: 98, time: iso(30) }],
    respiratory_rate: [{ rate: 14.5, time: iso(420) }],
    blood_pressure: [{ systolic: 118, diastolic: 76, time: iso(180) }],
    weight: [{ kilograms: 71.2, time: iso(400) }],
    hydration: [{ liters: 1.5, start_time: iso(500), end_time: iso(15) }],
    vo2_max: [{ ml_per_kg_per_min: 44.5, time: iso(60) }],
    mindfulness: [{ session_type: 'breathing', title: 'Box breathing', start_time: iso(200), end_time: iso(190), duration_seconds: 600 }],
    exercise: [
      {
        type: 'running',
        start_time: iso(95),
        end_time: iso(60),
        duration_seconds: 2100,
        distance_meters: 5100,
        avg_heart_rate_bpm: 148,
        max_heart_rate_bpm: 168,
      },
    ],
  };
}
