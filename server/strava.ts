import crypto from 'node:crypto';
import { sealJson, unsealJson } from './oauthHelpers.ts';

export const STRAVA_AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize';
export const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
export const STRAVA_DEAUTHORIZE_URL = 'https://www.strava.com/oauth/deauthorize';
export const STRAVA_API_BASE = 'https://www.strava.com/api/v3';
export const STRAVA_SCOPES = 'read,activity:read_all';

export const STRAVA_SESSION_COOKIE = 'strava_oauth_session';
export const STRAVA_STATE_COOKIE = 'strava_state_nonce';
export const STRAVA_STATE_CTX_COOKIE = 'strava_state_ctx';

export const STRAVA_BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

export const STRAVA_STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/api/strava/callback',
};

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (refresh token handles 6h access token renewal)
const MAX_SESSIONS = 5000;
const REFRESH_BUFFER_SECONDS = 5 * 60; // Refresh if expires_at is within 5 minutes
const MAX_SYNC_PAGES = 10; // Safety cap per manual sync (up to 500 activities per request)

export interface StravaAthlete {
  id: number;
  name: string;
  username?: string;
  avatar?: string;
}

export interface StravaSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix epoch SECONDS (Strava convention)
  athlete: StravaAthlete;
  scope?: string;
  sessionExpiresAt: number; // Unix epoch MS for local cookie/session TTL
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
  average_speed: number; // meters / second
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

export interface StravaWebhookEvent {
  object_type?: string;
  object_id?: number;
  aspect_type?: string;
  updates?: Record<string, unknown>;
  owner_id?: number;
  subscription_id?: number;
  event_time?: number;
}

interface PendingStravaState {
  nonceHash: string;
  expiresAt: number;
}

type StravaGlobalStore = typeof globalThis & {
  __stravaPendingStates?: Map<string, PendingStravaState>;
  __stravaSessions?: Map<string, StravaSession>;
  __stravaSessionIdByAthlete?: Map<number, string>;
  __stravaActivitiesByAthlete?: Map<number, Map<number, StravaActivity>>;
  __stravaDeletedIdsByAthlete?: Map<number, Set<number>>;
  __stravaLastSyncedByAthlete?: Map<number, string>;
  __stravaRateLimitByAthlete?: Map<number, StravaRateLimit>;
};

const g = globalThis as StravaGlobalStore;
const pendingStates = (g.__stravaPendingStates ??= new Map<string, PendingStravaState>());
const sessions = (g.__stravaSessions ??= new Map<string, StravaSession>());
const sessionIdByAthlete = (g.__stravaSessionIdByAthlete ??= new Map<number, string>());
const activitiesByAthlete = (g.__stravaActivitiesByAthlete ??= new Map<number, Map<number, StravaActivity>>());
const deletedIdsByAthlete = (g.__stravaDeletedIdsByAthlete ??= new Map<number, Set<number>>());
const lastSyncedByAthlete = (g.__stravaLastSyncedByAthlete ??= new Map<number, string>());
const rateLimitByAthlete = (g.__stravaRateLimitByAthlete ??= new Map<number, StravaRateLimit>());

export type StravaErrorCode =
  | 'unauthorized'
  | 'rate_limit'
  | 'network'
  | 'not_found'
  | 'config'
  | 'api';

export class StravaApiError extends Error {
  status: number;
  code: StravaErrorCode;
  rateLimit?: StravaRateLimit | null;

  constructor(
    message: string,
    status: number,
    code: StravaErrorCode,
    rateLimit?: StravaRateLimit | null,
  ) {
    super(message);
    this.name = 'StravaApiError';
    this.status = status;
    this.code = code;
    this.rateLimit = rateLimit;
  }
}

export function getStravaCredentials(): { clientId: string; clientSecret: string } {
  return {
    clientId: (process.env['STRAVA_CLIENT_ID'] || '').trim(),
    clientSecret: (process.env['STRAVA_CLIENT_SECRET'] || '').trim(),
  };
}

export function getStravaVerifyToken(): string {
  return (process.env['STRAVA_WEBHOOK_VERIFY_TOKEN'] || '').trim();
}

export function verifyStravaWebhookToken(candidate: string | undefined): boolean {
  const expected = getStravaVerifyToken();
  if (!expected || !candidate) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(candidate, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createStravaOAuthState(): {
  state: string;
  nonce: string;
  sealedCtx: string | null;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const nonceHash = sha256Hex(nonce);
  const expiresAt = now + STATE_TTL_MS;

  pendingStates.set(state, { nonceHash, expiresAt });
  const sealedCtx = sealJson({ state, nonceHash, expiresAt });
  return { state, nonce, sealedCtx };
}

export function consumeStravaOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  sealedCtxCookie?: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;

  const memEntry = pendingStates.get(incomingState);
  if (memEntry) {
    pendingStates.delete(incomingState);
    if (memEntry.expiresAt <= Date.now()) return false;
    const expectedBuf = Buffer.from(memEntry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  const ctx = unsealJson<{ state?: string; nonceHash?: string; expiresAt?: number }>(sealedCtxCookie);
  if (!ctx || !ctx.state || !ctx.nonceHash || !ctx.expiresAt) return false;
  if (ctx.expiresAt <= Date.now()) return false;

  const stateExpected = Buffer.from(ctx.state, 'utf8');
  const stateActual = Buffer.from(incomingState, 'utf8');
  const nonceExpected = Buffer.from(ctx.nonceHash, 'utf8');
  const nonceActual = Buffer.from(sha256Hex(cookieNonce), 'utf8');

  const stateMatch =
    stateExpected.length === stateActual.length &&
    crypto.timingSafeEqual(stateExpected, stateActual);
  const nonceMatch =
    nonceExpected.length === nonceActual.length &&
    crypto.timingSafeEqual(nonceExpected, nonceActual);

  return stateMatch && nonceMatch;
}

export function saveStravaSession(
  sessionId: string,
  data: Omit<StravaSession, 'sessionExpiresAt'>,
): StravaSession {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.sessionExpiresAt <= now) {
      if (sessionIdByAthlete.get(entry.athlete.id) === key) {
        sessionIdByAthlete.delete(entry.athlete.id);
      }
      sessions.delete(key);
    }
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    const old = sessions.get(oldestKey);
    if (old && sessionIdByAthlete.get(old.athlete.id) === oldestKey) {
      sessionIdByAthlete.delete(old.athlete.id);
    }
    sessions.delete(oldestKey);
  }

  const full: StravaSession = {
    ...data,
    sessionExpiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(sessionId, full);
  if (full.athlete.id > 0) {
    sessionIdByAthlete.set(full.athlete.id, sessionId);
  }
  return full;
}

export function encodeStravaSessionCookie(
  sessionId: string,
  data: Omit<StravaSession, 'sessionExpiresAt'>,
): string {
  const full = saveStravaSession(sessionId, data);
  const sealed = sealJson({ sid: sessionId, session: full });
  return sealed ?? sessionId;
}

export function getStravaSessionById(sessionId: string | undefined): StravaSession | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.sessionExpiresAt <= Date.now()) {
    sessions.delete(sessionId);
    if (sessionIdByAthlete.get(entry.athlete.id) === sessionId) {
      sessionIdByAthlete.delete(entry.athlete.id);
    }
    return null;
  }
  return entry;
}

export function resolveStravaSessionFromCookie(
  cookieValue: string | undefined,
): { sessionId: string; session: StravaSession } | null {
  if (!cookieValue) return null;

  // Plain session ID lookup
  const mem = getStravaSessionById(cookieValue);
  if (mem) return { sessionId: cookieValue, session: mem };

  // Encrypted stateless cookie fallback (survives serverless cold starts)
  const unsealed = unsealJson<{ sid?: string; session?: StravaSession }>(cookieValue);
  if (!unsealed?.sid || !unsealed.session) return null;
  if (unsealed.session.sessionExpiresAt <= Date.now()) return null;

  // Hydrate in-memory index so webhook lookups see the latest tokens
  const existing = getStravaSessionById(unsealed.sid);
  if (!existing) {
    sessions.set(unsealed.sid, unsealed.session);
    if (unsealed.session.athlete?.id > 0) {
      sessionIdByAthlete.set(unsealed.session.athlete.id, unsealed.sid);
    }
    return { sessionId: unsealed.sid, session: unsealed.session };
  }
  return { sessionId: unsealed.sid, session: existing };
}

export function deleteStravaAthleteData(athleteId: number): void {
  const sid = sessionIdByAthlete.get(athleteId);
  if (sid) sessions.delete(sid);
  sessionIdByAthlete.delete(athleteId);
  activitiesByAthlete.delete(athleteId);
  deletedIdsByAthlete.delete(athleteId);
  lastSyncedByAthlete.delete(athleteId);
  rateLimitByAthlete.delete(athleteId);
}

export function deleteStravaSession(sessionId: string | undefined, athleteId?: number): void {
  if (sessionId) {
    const existing = sessions.get(sessionId);
    if (existing) {
      if (existing.athlete?.id > 0) {
        deleteStravaAthleteData(existing.athlete.id);
      }
      sessions.delete(sessionId);
    }
  }
  if (athleteId && athleteId > 0) {
    deleteStravaAthleteData(athleteId);
  }
}

export function getAthleteLastSyncedAt(athleteId: number): string | null {
  return lastSyncedByAthlete.get(athleteId) ?? null;
}

export function getAthleteRateLimit(athleteId: number): StravaRateLimit | null {
  return rateLimitByAthlete.get(athleteId) ?? null;
}

export function getAthleteCachedActivities(athleteId: number): {
  activities: StravaActivity[];
  deletedIds: number[];
  lastSyncedAt: string | null;
  rateLimit: StravaRateLimit | null;
} {
  const map = activitiesByAthlete.get(athleteId);
  const activities: StravaActivity[] = map
    ? Array.from<StravaActivity>(map.values()).sort((a, b) =>
        b.start_date_local.localeCompare(a.start_date_local),
      )
    : [];
  const deletedSet = deletedIdsByAthlete.get(athleteId);
  const deletedIds: number[] = deletedSet ? Array.from<number>(deletedSet) : [];
  return {
    activities,
    deletedIds,
    lastSyncedAt: lastSyncedByAthlete.get(athleteId) ?? null,
    rateLimit: rateLimitByAthlete.get(athleteId) ?? null,
  };
}

export function upsertAthleteActivities(athleteId: number, items: StravaActivity[]): void {
  let map = activitiesByAthlete.get(athleteId);
  if (!map) {
    map = new Map();
    activitiesByAthlete.set(athleteId, map);
  }
  const deletedSet = deletedIdsByAthlete.get(athleteId);
  for (const act of items) {
    map.set(act.id, act);
    if (deletedSet) deletedSet.delete(act.id);
  }
}

export function normalizeAthlete(raw: unknown): StravaAthlete {
  const a = (raw && typeof raw === 'object' ? raw : {}) as {
    id?: unknown;
    firstname?: unknown;
    lastname?: unknown;
    username?: unknown;
    profile?: unknown;
    profile_medium?: unknown;
  };
  const id = Number(a.id) || 0;
  const first = typeof a.firstname === 'string' ? a.firstname.trim() : '';
  const last = typeof a.lastname === 'string' ? a.lastname.trim() : '';
  const username = typeof a.username === 'string' ? a.username.trim() : undefined;
  const name = [first, last].filter(Boolean).join(' ') || username || `Athlete #${id || ''}`.trim();
  const avatarCandidate =
    (typeof a.profile_medium === 'string' && a.profile_medium.startsWith('http')
      ? a.profile_medium
      : undefined) ||
    (typeof a.profile === 'string' && a.profile.startsWith('http') ? a.profile : undefined);
  return { id, name, username, avatar: avatarCandidate };
}

export function normalizeActivity(raw: unknown): StravaActivity | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const id = Number(a['id']);
  if (!Number.isFinite(id) || id <= 0) return null;

  const sportRaw =
    typeof a['sport_type'] === 'string' && a['sport_type'].trim()
      ? a['sport_type']
      : typeof a['type'] === 'string' && a['type'].trim()
        ? a['type']
        : 'Workout';

  const startDateLocal =
    typeof a['start_date_local'] === 'string' && a['start_date_local']
      ? a['start_date_local']
      : typeof a['start_date'] === 'string' && a['start_date']
        ? a['start_date']
        : new Date().toISOString();

  const activity: StravaActivity = {
    id,
    name: typeof a['name'] === 'string' && a['name'].trim() ? a['name'].trim() : sportRaw,
    sport_type: sportRaw,
    start_date_local: startDateLocal,
    distance: Number.isFinite(Number(a['distance'])) ? Number(a['distance']) : 0,
    moving_time: Number.isFinite(Number(a['moving_time'])) ? Math.round(Number(a['moving_time'])) : 0,
    elapsed_time: Number.isFinite(Number(a['elapsed_time']))
      ? Math.round(Number(a['elapsed_time']))
      : 0,
    total_elevation_gain: Number.isFinite(Number(a['total_elevation_gain']))
      ? Number(a['total_elevation_gain'])
      : 0,
    average_speed: Number.isFinite(Number(a['average_speed'])) ? Number(a['average_speed']) : 0,
  };

  if (typeof a['average_heartrate'] === 'number' && Number.isFinite(a['average_heartrate'])) {
    activity.average_heartrate = Math.round(a['average_heartrate']);
  }
  if (typeof a['max_heartrate'] === 'number' && Number.isFinite(a['max_heartrate'])) {
    activity.max_heartrate = Math.round(a['max_heartrate']);
  }
  if (typeof a['calories'] === 'number' && Number.isFinite(a['calories']) && a['calories'] > 0) {
    activity.calories = Math.round(a['calories']);
  }

  return activity;
}

export function parseRateLimitHeaders(headers: Headers): StravaRateLimit | null {
  const limitHeader = headers.get('x-ratelimit-limit');
  const usageHeader = headers.get('x-ratelimit-usage');
  if (!limitHeader || !usageHeader) return null;

  const [limit15m, limitDaily] = limitHeader.split(',').map((s) => Number(s.trim()));
  const [usage15m, usageDaily] = usageHeader.split(',').map((s) => Number(s.trim()));

  if (
    !Number.isFinite(limit15m) ||
    !Number.isFinite(limitDaily) ||
    !Number.isFinite(usage15m) ||
    !Number.isFinite(usageDaily) ||
    limit15m <= 0 ||
    limitDaily <= 0
  ) {
    return null;
  }

  // Stop gracefully once we're within 10% of the 15-min cap or 5% of the daily cap
  const nearLimit =
    usage15m >= Math.floor(limit15m * 0.9) || usageDaily >= Math.floor(limitDaily * 0.95);

  return {
    limit15m,
    usage15m,
    limitDaily,
    usageDaily,
    nearLimit,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Return a valid Strava access token for the user.
 * Refreshes automatically if expires_at is within 5 minutes (Strava tokens expire every 6 hours).
 */
export async function getValidStravaToken(
  sessionId: string,
  session: StravaSession,
): Promise<{ accessToken: string; session: StravaSession; updatedCookie?: string } | null> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec < session.expiresAt - REFRESH_BUFFER_SECONDS) {
    return { accessToken: session.accessToken, session };
  }

  if (!session.refreshToken) {
    deleteStravaSession(sessionId, session.athlete.id);
    return null;
  }

  const { clientId, clientSecret } = getStravaCredentials();
  if (!clientId || !clientSecret) return null;

  try {
    const resp = await fetch(STRAVA_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
      }),
    });

    if (resp.status === 400 || resp.status === 401) {
      deleteStravaSession(sessionId, session.athlete.id);
      return null;
    }

    const data = (await resp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      athlete?: unknown;
    };

    if (!resp.ok || !data.access_token) {
      if (resp.status >= 400 && resp.status < 500) {
        deleteStravaSession(sessionId, session.athlete.id);
      }
      return null;
    }

    const nextExpiresAt =
      typeof data.expires_at === 'number' && Number.isFinite(data.expires_at)
        ? data.expires_at
        : nowSec + (data.expires_in ?? 21600);

    const updatedData: Omit<StravaSession, 'sessionExpiresAt'> = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || session.refreshToken,
      expiresAt: nextExpiresAt,
      athlete: data.athlete ? normalizeAthlete(data.athlete) : session.athlete,
      scope: session.scope,
    };

    const updatedCookie = encodeStravaSessionCookie(sessionId, updatedData);
    const updatedSession = getStravaSessionById(sessionId) ?? {
      ...updatedData,
      sessionExpiresAt: Date.now() + SESSION_TTL_MS,
    };
    return {
      accessToken: updatedSession.accessToken,
      session: updatedSession,
      updatedCookie,
    };
  } catch (err) {
    console.error('Strava token refresh network error:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function stravaApiFetch(
  path: string,
  accessToken: string,
  athleteId: number,
  init?: RequestInit,
): Promise<{ data: unknown; rateLimit: StravaRateLimit | null }> {
  let resp: Response;
  try {
    resp = await fetch(`${STRAVA_API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new StravaApiError(
      'Could not reach Strava right now. Check your connection and try again.',
      503,
      'network',
    );
  }

  const rateLimit = parseRateLimitHeaders(resp.headers);
  if (rateLimit && athleteId > 0) {
    rateLimitByAthlete.set(athleteId, rateLimit);
  }

  if (resp.status === 401) {
    throw new StravaApiError(
      'Your Strava authorization expired or was revoked. Please reconnect Strava.',
      401,
      'unauthorized',
      rateLimit,
    );
  }

  if (resp.status === 429) {
    throw new StravaApiError(
      'Strava rate limit reached. Please wait a few minutes and try syncing again.',
      429,
      'rate_limit',
      rateLimit,
    );
  }

  if (resp.status === 404) {
    throw new StravaApiError('Activity not found on Strava.', 404, 'not_found', rateLimit);
  }

  if (!resp.ok) {
    throw new StravaApiError(
      `Strava returned an unexpected error (${resp.status}). Please try again later.`,
      resp.status >= 500 ? 500 : resp.status,
      'api',
      rateLimit,
    );
  }

  const data = await resp.json().catch(() => null);
  return { data, rateLimit };
}

export async function fetchStravaActivities(
  accessToken: string,
  options: { after?: number; athleteId: number; maxPages?: number },
): Promise<{
  activities: StravaActivity[];
  rateLimit: StravaRateLimit | null;
  rateLimitPaused: boolean;
  pagesFetched: number;
  syncedAt: string;
}> {
  const maxPages = Math.min(Math.max(1, options.maxPages ?? MAX_SYNC_PAGES), MAX_SYNC_PAGES);
  const collected: StravaActivity[] = [];
  let latestLimit: StravaRateLimit | null = rateLimitByAthlete.get(options.athleteId) ?? null;
  let rateLimitPaused = false;
  let pagesFetched = 0;

  for (let page = 1; page <= maxPages; page++) {
    if (page > 1 && latestLimit?.nearLimit) {
      rateLimitPaused = true;
      break;
    }

    const params = new URLSearchParams({
      per_page: '50',
      page: String(page),
    });
    if (typeof options.after === 'number' && Number.isFinite(options.after) && options.after > 0) {
      params.set('after', String(Math.floor(options.after)));
    }

    const { data, rateLimit } = await stravaApiFetch(
      `/athlete/activities?${params.toString()}`,
      accessToken,
      options.athleteId,
    );
    pagesFetched += 1;
    if (rateLimit) latestLimit = rateLimit;

    if (!Array.isArray(data) || data.length === 0) {
      break;
    }

    for (const item of data) {
      const normalized = normalizeActivity(item);
      if (normalized) collected.push(normalized);
    }

    if (data.length < 50) {
      break;
    }

    if (latestLimit?.nearLimit) {
      rateLimitPaused = true;
      break;
    }
  }

  if (collected.length > 0 && options.athleteId > 0) {
    upsertAthleteActivities(options.athleteId, collected);
  }

  const syncedAt = new Date().toISOString();
  if (options.athleteId > 0) {
    lastSyncedByAthlete.set(options.athleteId, syncedAt);
  }

  return {
    activities: collected,
    rateLimit: latestLimit,
    rateLimitPaused,
    pagesFetched,
    syncedAt,
  };
}

export async function fetchStravaActivityById(
  accessToken: string,
  activityId: number,
  athleteId: number,
): Promise<{ activity: StravaActivity | null; rateLimit: StravaRateLimit | null }> {
  const { data, rateLimit } = await stravaApiFetch(
    `/activities/${encodeURIComponent(String(activityId))}`,
    accessToken,
    athleteId,
  );
  const activity = normalizeActivity(data);
  if (activity && athleteId > 0) {
    upsertAthleteActivities(athleteId, [activity]);
  }
  return { activity, rateLimit };
}

/**
 * Fetch GPS / HR / time / altitude / distance streams on demand for a SINGLE activity.
 * Never call this in bulk during sync.
 */
export async function fetchStravaActivityStreams(
  accessToken: string,
  activityId: number,
  athleteId: number,
): Promise<{ streams: StravaStreams; rateLimit: StravaRateLimit | null }> {
  const existingLimit = rateLimitByAthlete.get(athleteId);
  if (existingLimit?.nearLimit) {
    throw new StravaApiError(
      'Strava rate limit is almost full for this window. Wait a few minutes before loading GPS & HR streams.',
      429,
      'rate_limit',
      existingLimit,
    );
  }

  try {
    const params = new URLSearchParams({
      keys: 'latlng,heartrate,time,altitude,distance',
      key_by_type: 'true',
    });
    const { data, rateLimit } = await stravaApiFetch(
      `/activities/${encodeURIComponent(String(activityId))}/streams?${params.toString()}`,
      accessToken,
      athleteId,
    );

    const payload = (data && typeof data === 'object' ? data : {}) as Record<
      string,
      { data?: unknown } | undefined
    >;

    const numArray = (raw: unknown): number[] | undefined => {
      if (!Array.isArray(raw)) return undefined;
      const out = raw.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      return out.length > 0 ? out : undefined;
    };

    const latlngArray = (raw: unknown): [number, number][] | undefined => {
      if (!Array.isArray(raw)) return undefined;
      const out = raw.filter(
        (pt): pt is [number, number] =>
          Array.isArray(pt) &&
          pt.length === 2 &&
          typeof pt[0] === 'number' &&
          typeof pt[1] === 'number' &&
          Number.isFinite(pt[0]) &&
          Number.isFinite(pt[1]),
      );
      return out.length > 0 ? out : undefined;
    };

    return {
      streams: {
        activityId,
        latlng: latlngArray(payload['latlng']?.data),
        heartrate: numArray(payload['heartrate']?.data),
        time: numArray(payload['time']?.data),
        altitude: numArray(payload['altitude']?.data),
        distance: numArray(payload['distance']?.data),
      },
      rateLimit,
    };
  } catch (err) {
    if (err instanceof StravaApiError && err.code === 'not_found') {
      // Manual / indoor activities commonly have no streams on Strava
      return {
        streams: { activityId },
        rateLimit: err.rateLimit ?? null,
      };
    }
    throw err;
  }
}

/**
 * Process a single Strava webhook event asynchronously after returning 200 OK.
 */
export async function processStravaWebhookEvent(event: StravaWebhookEvent): Promise<void> {
  const objectType = event.object_type;
  const aspectType = event.aspect_type;
  const ownerId = Number(event.owner_id);
  const objectId = Number(event.object_id);

  if (!Number.isFinite(ownerId) || ownerId <= 0) return;

  // Handle athlete deauthorization: wipe tokens & cached Strava data
  if (objectType === 'athlete' && event.updates && event.updates['authorized'] === false) {
    deleteStravaAthleteData(ownerId);
    return;
  }

  if (objectType !== 'activity' || !Number.isFinite(objectId) || objectId <= 0) return;

  if (aspectType === 'delete') {
    const map = activitiesByAthlete.get(ownerId);
    if (map) map.delete(objectId);
    let delSet = deletedIdsByAthlete.get(ownerId);
    if (!delSet) {
      delSet = new Set();
      deletedIdsByAthlete.set(ownerId, delSet);
    }
    delSet.add(objectId);
    return;
  }

  if (aspectType === 'create' || aspectType === 'update') {
    const sid = sessionIdByAthlete.get(ownerId);
    const session = getStravaSessionById(sid);
    if (!sid || !session) return;

    const existingLimit = rateLimitByAthlete.get(ownerId);
    if (existingLimit?.nearLimit) return;

    const tokenResult = await getValidStravaToken(sid, session);
    if (!tokenResult) return;

    try {
      await fetchStravaActivityById(tokenResult.accessToken, objectId, ownerId);
    } catch (err) {
      if (err instanceof StravaApiError && err.code === 'unauthorized') {
        deleteStravaAthleteData(ownerId);
      } else {
        console.error('Strava webhook activity fetch failed:', err instanceof Error ? err.message : err);
      }
    }
  }
}

export async function createStravaWebhookSubscription(
  callbackUrl: string,
  verifyToken: string,
): Promise<{ id?: number; status: number; body: unknown }> {
  const { clientId, clientSecret } = getStravaCredentials();
  if (!clientId || !clientSecret) {
    throw new StravaApiError(
      'STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET must be set on the server first.',
      400,
      'config',
    );
  }
  if (!verifyToken) {
    throw new StravaApiError(
      'STRAVA_WEBHOOK_VERIFY_TOKEN must be set on the server before subscribing.',
      400,
      'config',
    );
  }

  const resp = await fetch(`${STRAVA_API_BASE}/push_subscriptions`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      callback_url: callbackUrl,
      verify_token: verifyToken,
    }),
  });

  const body = (await resp.json().catch(() => ({}))) as { id?: number; message?: string };
  return { id: body.id, status: resp.status, body };
}
