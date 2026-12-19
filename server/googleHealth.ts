/**
 * Google Health API v4 (https://health.googleapis.com/v4) client.
 * Fetches live user metrics using OAuth 2.0 Bearer tokens and handles partial
 * consent gracefully (each metric fails independently without breaking sync).
 */

export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const GOOGLE_HEALTH_BASE = 'https://health.googleapis.com/v4';

export const GOOGLE_HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
  'https://www.googleapis.com/auth/googlehealth.nutrition.readonly',
];

export type MetricStatusState = 'ok' | 'empty' | 'denied' | 'error';

export interface MetricSyncStatus {
  state: MetricStatusState;
  detail?: string;
}

export interface SyncedWorkoutItem {
  id: string;
  type: 'run' | 'walk' | 'cycle' | 'swim' | 'yoga' | 'strength';
  name: string;
  minutes: number;
  calories: number;
  at: string;
}

export interface SyncedHealthMetrics {
  steps?: { today: number; week: number[] };
  sleep?: { bed?: number; wake?: number; nights: number[] };
  heartRate?: { current: number; resting?: number; min: number; max: number; history: number[] };
  activeMinutes?: number;
  activeCalories?: number;
  spo2?: { value: number; updatedAt: string };
  weightKg?: number;
  waterGlasses?: number;
  recentWorkouts?: SyncedWorkoutItem[];
}

export interface HealthSyncResult {
  syncedAt: string;
  metrics: SyncedHealthMetrics;
  statuses: Record<string, MetricSyncStatus>;
}

type AnyRec = Record<string, unknown>;

function asRecord(v: unknown): AnyRec | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as AnyRec) : null;
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function parseDurationSeconds(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const m = /^([\d.]+)s$/i.exec(v.trim());
    if (m) return Number(m[1]);
  }
  return null;
}

function formatLocalHHMM(iso: string | undefined, tzOffsetMin: number): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - tzOffsetMin * 60 * 1000);
  const hh = String(local.getUTCHours()).padStart(2, '0');
  const mm = String(local.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function toLocalMinutesOfDay(iso: string | undefined, tzOffsetMin: number): number | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const local = new Date(date.getTime() - tzOffsetMin * 60 * 1000);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

function localDateKey(date: Date, tzOffsetMin: number): string {
  const local = new Date(date.getTime() - tzOffsetMin * 60 * 1000);
  const y = local.getUTCFullYear();
  const m = String(local.getUTCMonth() + 1).padStart(2, '0');
  const d = String(local.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalCivilDateParts(date: Date, tzOffsetMin: number) {
  const local = new Date(date.getTime() - tzOffsetMin * 60 * 1000);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
  };
}

function getStartOfLocalDayIso(daysAgo: number, tzOffsetMin: number): string {
  const now = new Date();
  const local = new Date(now.getTime() - tzOffsetMin * 60 * 1000);
  const utcMidnightOfLocal = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() - daysAgo,
    0,
    0,
    0,
  );
  return new Date(utcMidnightOfLocal + tzOffsetMin * 60 * 1000).toISOString();
}

/** Return Mon..Sun keys for the current local week and index of today (0=Mon..6=Sun). */
function getCurrentWeekContext(tzOffsetMin: number) {
  const now = new Date();
  const local = new Date(now.getTime() - tzOffsetMin * 60 * 1000);
  const jsDay = local.getUTCDay(); // 0=Sun..6=Sat
  const monIndex = (jsDay + 6) % 7; // 0=Mon..6=Sun
  const keys: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - monIndex + i),
    );
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    keys.push(`${y}-${m}-${day}`);
  }
  return { keys, todayIndex: monIndex, todayKey: keys[monIndex] };
}

async function healthFetch(
  path: string,
  accessToken: string,
  init?: RequestInit,
): Promise<{ ok: true; data: AnyRec } | { ok: false; status: number; message: string }> {
  const url = `${GOOGLE_HEALTH_BASE}${path}`;
  try {
    const resp = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const text = await resp.text();
    let json: AnyRec = {};
    if (text) {
      try {
        json = JSON.parse(text) as AnyRec;
      } catch {
        json = {};
      }
    }
    if (!resp.ok) {
      const errObj = asRecord(json['error']);
      const msg =
        (typeof errObj?.['message'] === 'string' && errObj['message']) ||
        `HTTP ${resp.status}`;
      return { ok: false, status: resp.status, message: msg };
    }
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

function classifyError(status: number, message: string): MetricSyncStatus {
  if (status === 403) return { state: 'denied', detail: message };
  if (status === 404) return { state: 'empty', detail: 'No data type available' };
  return { state: 'error', detail: message };
}

function getPointTimestamp(dp: AnyRec, subKey: string): string | undefined {
  const sub = asRecord(dp[subKey]);
  const interval = asRecord(sub?.['interval']) ?? asRecord(dp['interval']);
  const candidates = [
    sub?.['sampleTime'],
    sub?.['sample_time'],
    sub?.['startTime'],
    sub?.['start_time'],
    interval?.['startTime'],
    interval?.['start_time'],
    interval?.['endTime'],
    interval?.['end_time'],
    dp['sampleTime'],
    dp['createTime'],
    dp['updateTime'],
  ];
  for (const c of candidates) {
    if (typeof c === 'string') return c;
  }
  return undefined;
}

function extractPoints(data: AnyRec): AnyRec[] {
  const arr = data['dataPoints'];
  return Array.isArray(arr) ? arr.filter((x): x is AnyRec => Boolean(asRecord(x))) : [];
}

function mapWorkoutType(raw: string): SyncedWorkoutItem['type'] {
  const s = raw.toLowerCase();
  if (s.includes('run') || s.includes('jog') || s.includes('sprint')) return 'run';
  if (s.includes('cycl') || s.includes('bik') || s.includes('spin')) return 'cycle';
  if (s.includes('swim') || s.includes('pool')) return 'swim';
  if (s.includes('yoga') || s.includes('stretch') || s.includes('pilates')) return 'yoga';
  if (
    s.includes('strength') ||
    s.includes('weight') ||
    s.includes('gym') ||
    s.includes('lift') ||
    s.includes('hiit') ||
    s.includes('circuit')
  ) {
    return 'strength';
  }
  return 'walk';
}

function prettifyExerciseName(raw: string): string {
  const cleaned = raw.replace(/^EXERCISE_TYPE_/i, '').replace(/[_-]+/g, ' ').trim();
  if (!cleaned) return 'Workout';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

export async function syncGoogleHealthData(
  accessToken: string,
  tzOffsetMin: number,
): Promise<HealthSyncResult> {
  const clampedOffset = Number.isFinite(tzOffsetMin)
    ? Math.max(-840, Math.min(840, Math.round(tzOffsetMin)))
    : 0;

  const metrics: SyncedHealthMetrics = {};
  const statuses: Record<string, MetricSyncStatus> = {};
  const { keys: weekKeys, todayKey } = getCurrentWeekContext(clampedOffset);

  const now = new Date();
  const startTodayIso = getStartOfLocalDayIso(0, clampedOffset);
  const start7DaysIso = getStartOfLocalDayIso(6, clampedOffset);
  const start1DayIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  // Compute civil date range for steps dailyRollUp (7 days through tomorrow end-exclusive)
  const startParts = getLocalCivilDateParts(new Date(getStartOfLocalDayIso(6, clampedOffset)), clampedOffset);
  const endParts = getLocalCivilDateParts(new Date(getStartOfLocalDayIso(-1, clampedOffset)), clampedOffset);

  const tasks: Promise<void>[] = [];

  // 1. Steps (Mon–Sun current week + today)
  tasks.push(
    (async () => {
      const rollup = await healthFetch('/users/me/dataTypes/steps/dataPoints:dailyRollUp', accessToken, {
        method: 'POST',
        body: JSON.stringify({
          range: {
            start: { date: startParts },
            end: { date: endParts },
          },
          windowSizeDays: 1,
        }),
      });

      const byDay = new Map<string, number>();

      if (rollup.ok) {
        const rows = rollup.data['rollupDataPoints'];
        if (Array.isArray(rows)) {
          for (const rawRow of rows) {
            const row = asRecord(rawRow);
            if (!row) continue;
            const dateObj = asRecord(asRecord(asRecord(row['range'])?.['start'])?.['date']);
            const valObj = asRecord(row['value']);
            const stepObj = asRecord(valObj?.['stepsRollupValue']) ?? asRecord(valObj?.['steps']);
            const count = asNumber(stepObj?.['countSum']) ?? asNumber(stepObj?.['count']);
            if (dateObj && count !== null) {
              const y = asNumber(dateObj['year']);
              const m = asNumber(dateObj['month']);
              const d = asNumber(dateObj['day']);
              if (y && m && d) {
                const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                byDay.set(key, Math.round(count));
              }
            }
          }
        }
      } else {
        // Fallback to raw dataPoints list
        const filter = encodeURIComponent(`steps.interval.start_time >= "${start7DaysIso}"`);
        const raw = await healthFetch(
          `/users/me/dataTypes/steps/dataPoints?pageSize=1000&filter=${filter}`,
          accessToken,
        );
        if (!raw.ok) {
          statuses['steps'] = classifyError(raw.status, raw.message);
          return;
        }
        for (const dp of extractPoints(raw.data)) {
          const stepObj = asRecord(dp['steps']);
          const count = asNumber(stepObj?.['count']) ?? asNumber(dp['count']);
          const ts = getPointTimestamp(dp, 'steps');
          if (count !== null && ts) {
            const key = localDateKey(new Date(ts), clampedOffset);
            byDay.set(key, (byDay.get(key) ?? 0) + Math.round(count));
          }
        }
      }

      if (byDay.size === 0) {
        statuses['steps'] = { state: 'empty' };
        return;
      }

      const week = weekKeys.map((k) => byDay.get(k) ?? 0);
      const today = byDay.get(todayKey) ?? 0;
      metrics.steps = { today, week };
      statuses['steps'] = { state: 'ok' };
    })(),
  );

  // 2. Active energy burned (today)
  tasks.push(
    (async () => {
      const filter = encodeURIComponent(`active_energy_burned.interval.start_time >= "${startTodayIso}"`);
      const res = await healthFetch(
        `/users/me/dataTypes/active-energy-burned/dataPoints?pageSize=500&filter=${filter}`,
        accessToken,
      );
      if (!res.ok) {
        // Fallback to total-calories if active-energy-burned isn't available
        const fallback = await healthFetch(
          `/users/me/dataTypes/active-calories/dataPoints?pageSize=500`,
          accessToken,
        );
        if (!fallback.ok) {
          statuses['calories'] = classifyError(res.status, res.message);
          return;
        }
        let sum = 0;
        let found = false;
        for (const dp of extractPoints(fallback.data)) {
          const ts = getPointTimestamp(dp, 'activeCalories');
          if (ts && localDateKey(new Date(ts), clampedOffset) !== todayKey) continue;
          const obj = asRecord(dp['activeCalories']) ?? asRecord(dp['calories']);
          const kcal = asNumber(obj?.['kcal']) ?? asNumber(obj?.['kilocalories']) ?? asNumber(obj?.['value']);
          if (kcal !== null) {
            sum += kcal;
            found = true;
          }
        }
        if (!found) {
          statuses['calories'] = { state: 'empty' };
          return;
        }
        metrics.activeCalories = Math.round(sum);
        statuses['calories'] = { state: 'ok' };
        return;
      }

      let total = 0;
      let found = false;
      for (const dp of extractPoints(res.data)) {
        const obj = asRecord(dp['activeEnergyBurned']);
        const kcal =
          asNumber(obj?.['kcal']) ??
          asNumber(obj?.['kilocalories']) ??
          asNumber(obj?.['energyKcal']) ??
          (asNumber(obj?.['calories']) !== null ? asNumber(obj?.['calories'])! / 1000 : null);
        if (kcal !== null) {
          total += kcal;
          found = true;
        }
      }
      if (!found) {
        statuses['calories'] = { state: 'empty' };
        return;
      }
      metrics.activeCalories = Math.round(total);
      statuses['calories'] = { state: 'ok' };
    })(),
  );

  // 3. Active minutes (today)
  tasks.push(
    (async () => {
      const filter = encodeURIComponent(`active_minutes.interval.start_time >= "${startTodayIso}"`);
      const res = await healthFetch(
        `/users/me/dataTypes/active-minutes/dataPoints?pageSize=500&filter=${filter}`,
        accessToken,
      );
      if (!res.ok) {
        statuses['activeMinutes'] = classifyError(res.status, res.message);
        return;
      }
      let totalMin = 0;
      let found = false;
      for (const dp of extractPoints(res.data)) {
        const obj = asRecord(dp['activeMinutes']);
        const directMin = asNumber(obj?.['minutes']) ?? asNumber(obj?.['activeMinutes']);
        if (directMin !== null) {
          totalMin += directMin;
          found = true;
          continue;
        }
        const durSec = parseDurationSeconds(obj?.['duration']);
        if (durSec !== null) {
          totalMin += durSec / 60;
          found = true;
          continue;
        }
        // Derive from interval length if present
        const interval = asRecord(obj?.['interval']);
        if (typeof interval?.['startTime'] === 'string' && typeof interval?.['endTime'] === 'string') {
          const diff = new Date(interval['endTime']).getTime() - new Date(interval['startTime']).getTime();
          if (diff > 0) {
            totalMin += diff / 60000;
            found = true;
          }
        }
      }
      if (!found) {
        statuses['activeMinutes'] = { state: 'empty' };
        return;
      }
      metrics.activeMinutes = Math.round(totalMin);
      statuses['activeMinutes'] = { state: 'ok' };
    })(),
  );

  // 4. Sleep (last 7 nights)
  tasks.push(
    (async () => {
      const res = await healthFetch('/users/me/dataTypes/sleep/dataPoints?pageSize=30', accessToken);
      if (!res.ok) {
        statuses['sleep'] = classifyError(res.status, res.message);
        return;
      }
      const pts = extractPoints(res.data);
      const nightsByDay = new Map<string, { hours: number; bed?: number; wake?: number; endMs: number }>();

      for (const dp of pts) {
        const sObj = asRecord(dp['sleep']) ?? dp;
        const interval = asRecord(sObj['interval']) ?? asRecord(dp['interval']);
        const startIso =
          (typeof interval?.['startTime'] === 'string' && interval['startTime']) ||
          (typeof sObj['startTime'] === 'string' && sObj['startTime']) ||
          undefined;
        const endIso =
          (typeof interval?.['endTime'] === 'string' && interval['endTime']) ||
          (typeof sObj['endTime'] === 'string' && sObj['endTime']) ||
          undefined;

        let hours: number | null = null;
        const summary = asRecord(sObj['summary']);
        const secFromSummary =
          parseDurationSeconds(summary?.['totalSleepDuration']) ??
          parseDurationSeconds(summary?.['minutesAsleep'] ? `${summary['minutesAsleep']}s` : null);
        const minsAsleep = asNumber(summary?.['minutesAsleep']) ?? asNumber(sObj['minutesAsleep']);
        if (minsAsleep !== null && minsAsleep > 0) {
          hours = minsAsleep / 60;
        } else if (secFromSummary !== null && secFromSummary > 0) {
          hours = secFromSummary / 3600;
        } else if (startIso && endIso) {
          const diffMs = new Date(endIso).getTime() - new Date(startIso).getTime();
          if (diffMs > 0) hours = diffMs / 3600000;
        }

        if (hours === null || hours <= 0 || !endIso) continue;
        const endMs = new Date(endIso).getTime();
        const key = localDateKey(new Date(endIso), clampedOffset);
        const prev = nightsByDay.get(key);
        if (!prev || hours > prev.hours) {
          nightsByDay.set(key, {
            hours: Math.round(hours * 10) / 10,
            bed: toLocalMinutesOfDay(startIso, clampedOffset) ?? undefined,
            wake: toLocalMinutesOfDay(endIso, clampedOffset) ?? undefined,
            endMs,
          });
        }
      }

      if (nightsByDay.size === 0) {
        statuses['sleep'] = { state: 'empty' };
        return;
      }

      const sorted = Array.from(nightsByDay.entries())
        .sort((a, b) => a[1].endMs - b[1].endMs)
        .slice(-7);
      const nights = sorted.map(([, v]) => v.hours);
      while (nights.length < 7) nights.unshift(0);
      const latest = sorted[sorted.length - 1][1];
      metrics.sleep = {
        bed: latest.bed,
        wake: latest.wake,
        nights,
      };
      statuses['sleep'] = { state: 'ok' };
    })(),
  );

  // 5. Heart rate + Resting heart rate (last 24h)
  tasks.push(
    (async () => {
      const filter = encodeURIComponent(`heart_rate.sample_time >= "${start1DayIso}"`);
      const [hrRes, rhrRes] = await Promise.all([
        healthFetch(
          `/users/me/dataTypes/heart-rate/dataPoints?pageSize=200&filter=${filter}`,
          accessToken,
        ),
        healthFetch('/users/me/dataTypes/resting-heart-rate/dataPoints?pageSize=10', accessToken),
      ]);

      if (!hrRes.ok && !rhrRes.ok) {
        statuses['heartRate'] = classifyError(hrRes.status, hrRes.message);
        return;
      }

      const bpmSamples: { bpm: number; t: number }[] = [];
      if (hrRes.ok) {
        for (const dp of extractPoints(hrRes.data)) {
          const obj = asRecord(dp['heartRate']);
          const bpm =
            asNumber(obj?.['beatsPerMinute']) ??
            asNumber(obj?.['bpm']) ??
            asNumber(dp['beatsPerMinute']);
          const ts = getPointTimestamp(dp, 'heartRate');
          if (bpm !== null && bpm > 20 && bpm < 250) {
            bpmSamples.push({ bpm: Math.round(bpm), t: ts ? new Date(ts).getTime() : 0 });
          }
        }
      }
      bpmSamples.sort((a, b) => a.t - b.t);

      let resting: number | undefined;
      if (rhrRes.ok) {
        const rhrPoints = extractPoints(rhrRes.data);
        for (const dp of rhrPoints) {
          const obj = asRecord(dp['restingHeartRate']);
          const bpm = asNumber(obj?.['beatsPerMinute']) ?? asNumber(obj?.['bpm']);
          if (bpm !== null && bpm > 25 && bpm < 200) {
            resting = Math.round(bpm);
          }
        }
      }

      if (bpmSamples.length === 0 && resting === undefined) {
        statuses['heartRate'] = { state: 'empty' };
        return;
      }

      const values = bpmSamples.map((s) => s.bpm);
      const current = values.length > 0 ? values[values.length - 1] : resting!;
      const min = values.length > 0 ? Math.min(...values) : resting!;
      const max = values.length > 0 ? Math.max(...values) : resting!;

      // Downsample up to 12 evenly spaced points for the hourly sparkline
      let history: number[] = [];
      if (values.length <= 12) {
        history = values;
      } else {
        for (let i = 0; i < 12; i++) {
          const idx = Math.round((i * (values.length - 1)) / 11);
          history.push(values[idx]);
        }
      }

      metrics.heartRate = { current, resting, min, max, history };
      statuses['heartRate'] = { state: 'ok' };
    })(),
  );

  // 6. Blood oxygen (SpO2)
  tasks.push(
    (async () => {
      const res = await healthFetch('/users/me/dataTypes/oxygen-saturation/dataPoints?pageSize=10', accessToken);
      if (!res.ok) {
        statuses['spo2'] = classifyError(res.status, res.message);
        return;
      }
      const pts = extractPoints(res.data);
      let latest: { value: number; t: number; iso?: string } | null = null;
      for (const dp of pts) {
        const obj = asRecord(dp['oxygenSaturation']);
        const pct = asNumber(obj?.['percentage']) ?? asNumber(obj?.['value']);
        const ts = getPointTimestamp(dp, 'oxygenSaturation');
        const t = ts ? new Date(ts).getTime() : 0;
        if (pct !== null && pct > 50 && pct <= 100 && (!latest || t >= latest.t)) {
          latest = { value: Math.round(pct * 10) / 10, t, iso: ts };
        }
      }
      if (!latest) {
        statuses['spo2'] = { state: 'empty' };
        return;
      }
      metrics.spo2 = { value: latest.value, updatedAt: formatLocalHHMM(latest.iso, clampedOffset) };
      statuses['spo2'] = { state: 'ok' };
    })(),
  );

  // 7. Body weight
  tasks.push(
    (async () => {
      const res = await healthFetch('/users/me/dataTypes/weight/dataPoints?pageSize=10', accessToken);
      if (!res.ok) {
        statuses['weight'] = classifyError(res.status, res.message);
        return;
      }
      let latest: { kg: number; t: number } | null = null;
      for (const dp of extractPoints(res.data)) {
        const obj = asRecord(dp['weight']);
        const grams = asNumber(obj?.['weightGrams']);
        const kgDirect = asNumber(obj?.['weightKg']) ?? asNumber(obj?.['kilograms']);
        const kg = kgDirect !== null ? kgDirect : grams !== null ? grams / 1000 : null;
        const ts = getPointTimestamp(dp, 'weight');
        const t = ts ? new Date(ts).getTime() : 0;
        if (kg !== null && kg > 10 && kg < 400 && (!latest || t >= latest.t)) {
          latest = { kg: Math.round(kg * 10) / 10, t };
        }
      }
      if (!latest) {
        statuses['weight'] = { state: 'empty' };
        return;
      }
      metrics.weightKg = latest.kg;
      statuses['weight'] = { state: 'ok' };
    })(),
  );

  // 8. Hydration / water (today)
  tasks.push(
    (async () => {
      const res = await healthFetch('/users/me/dataTypes/hydration-log/dataPoints?pageSize=50', accessToken);
      if (!res.ok) {
        statuses['water'] = classifyError(res.status, res.message);
        return;
      }
      let totalMl = 0;
      let found = false;
      for (const dp of extractPoints(res.data)) {
        const ts = getPointTimestamp(dp, 'hydrationLog');
        if (ts && localDateKey(new Date(ts), clampedOffset) !== todayKey) continue;
        const obj = asRecord(dp['hydrationLog']) ?? asRecord(dp['hydration']);
        const ml =
          asNumber(obj?.['amountMilliliters']) ??
          asNumber(obj?.['volumeMl']) ??
          (asNumber(obj?.['volumeLiters']) !== null ? asNumber(obj?.['volumeLiters'])! * 1000 : null);
        if (ml !== null && ml > 0) {
          totalMl += ml;
          found = true;
        }
      }
      if (!found) {
        statuses['water'] = { state: 'empty' };
        return;
      }
      // Match Dayline's 250 ml per glass scale
      metrics.waterGlasses = Math.round(totalMl / 250);
      statuses['water'] = { state: 'ok' };
    })(),
  );

  // 9. Recent workouts / exercise sessions
  tasks.push(
    (async () => {
      const res = await healthFetch('/users/me/dataTypes/exercise/dataPoints?pageSize=10', accessToken);
      if (!res.ok) {
        statuses['workouts'] = classifyError(res.status, res.message);
        return;
      }
      const list: SyncedWorkoutItem[] = [];
      for (const dp of extractPoints(res.data)) {
        const obj = asRecord(dp['exercise']);
        if (!obj) continue;
        const interval = asRecord(obj['interval']) ?? asRecord(dp['interval']);
        const startIso = typeof interval?.['startTime'] === 'string' ? interval['startTime'] : undefined;
        const endIso = typeof interval?.['endTime'] === 'string' ? interval['endTime'] : undefined;
        const durSec =
          parseDurationSeconds(obj['activeDuration']) ?? parseDurationSeconds(obj['duration']);
        let minutes = 0;
        if (durSec !== null) minutes = Math.round(durSec / 60);
        else if (startIso && endIso) {
          minutes = Math.max(1, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000));
        }
        const rawType =
          (typeof obj['exerciseType'] === 'string' && obj['exerciseType']) ||
          (typeof obj['displayName'] === 'string' && obj['displayName']) ||
          'Workout';
        const displayName =
          (typeof obj['displayName'] === 'string' && obj['displayName']) ||
          prettifyExerciseName(rawType);
        const cal =
          asNumber(asRecord(obj['metricsSummary'])?.['caloriesKcal']) ??
          asNumber(obj['caloriesKcal']) ??
          asNumber(obj['calories']) ??
          0;
        const idRaw = typeof dp['name'] === 'string' ? dp['name'] : `gh-${startIso || list.length}`;
        list.push({
          id: idRaw.slice(-48),
          type: mapWorkoutType(rawType),
          name: displayName,
          minutes,
          calories: Math.round(cal),
          at: formatLocalHHMM(startIso, clampedOffset),
        });
      }
      if (list.length === 0) {
        statuses['workouts'] = { state: 'empty' };
        return;
      }
      metrics.recentWorkouts = list.slice(0, 8);
      statuses['workouts'] = { state: 'ok' };
    })(),
  );

  await Promise.allSettled(tasks);

  return {
    syncedAt: new Date().toISOString(),
    metrics,
    statuses,
  };
}
