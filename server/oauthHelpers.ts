import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface SessionEntry {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number; // epoch ms when Google access_token expires
  grantedScopes: string[];
  expiresAt: number; // epoch ms when local session expires
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __oauthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());
const sessions = (globalStore.__oauthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const STATE_CTX_COOKIE_NAME = 'oauth_state_ctx';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'];
  if (raw && raw.trim() && raw.trim() !== 'MY_APP_URL') {
    return raw.trim().replace(/\/+$/, '');
  }
  const vercelProd = process.env['VERCEL_PROJECT_PRODUCTION_URL'];
  if (vercelProd && vercelProd.trim()) {
    return `https://${vercelProd.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  const vercelUrl = process.env['VERCEL_URL'];
  if (vercelUrl && vercelUrl.trim()) {
    return `https://${vercelUrl.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  return 'http://localhost:3000';
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Derive a 32-byte encryption key for stateless serverless cookies (Vercel + AI Studio). */
function getCookieCipherKey(): Buffer | null {
  const secret =
    (process.env['SESSION_SECRET'] || '').trim() ||
    (process.env['GOOGLE_HEALTH_CLIENT_SECRET'] || '').trim() ||
    (process.env['STRAVA_CLIENT_SECRET'] || '').trim();
  if (!secret) return null;
  return crypto.createHash('sha256').update(`dayline-gh-v1:${secret}`, 'utf8').digest();
}

export function sealJson(payload: unknown): string | null {
  const key = getCookieCipherKey();
  if (!key) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${base64UrlEncode(iv)}.${base64UrlEncode(tag)}.${base64UrlEncode(encrypted)}`;
}

export function unsealJson<T>(token: string | undefined): T | null {
  if (!token) return null;
  const key = getCookieCipherKey();
  if (!key) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function createOAuthState(): {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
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
  const codeVerifier = base64UrlEncode(crypto.randomBytes(48));
  const codeChallenge = base64UrlEncode(
    crypto.createHash('sha256').update(codeVerifier, 'ascii').digest(),
  );
  const nonceHash = sha256Hex(nonce);
  const expiresAt = now + STATE_TTL_MS;

  pendingStates.set(state, { nonceHash, codeVerifier, expiresAt });

  const sealedCtx = sealJson({ state, nonceHash, codeVerifier, expiresAt });
  return { state, nonce, codeVerifier, codeChallenge, sealedCtx };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  sealedCtxCookie?: string | undefined,
): { valid: true; codeVerifier: string } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };

  // Check in-memory store first (single-use in persistent Node server)
  const memEntry = pendingStates.get(incomingState);
  if (memEntry) {
    pendingStates.delete(incomingState);
    if (memEntry.expiresAt <= Date.now()) return { valid: false };
    const expectedBuf = Buffer.from(memEntry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    if (expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      return { valid: true, codeVerifier: memEntry.codeVerifier };
    }
    return { valid: false };
  }

  // Fallback for stateless serverless invocations (e.g., Vercel lambdas across instances)
  const ctx = unsealJson<{
    state?: string;
    nonceHash?: string;
    codeVerifier?: string;
    expiresAt?: number;
  }>(sealedCtxCookie);
  if (!ctx || !ctx.state || !ctx.nonceHash || !ctx.codeVerifier || !ctx.expiresAt) {
    return { valid: false };
  }
  if (ctx.expiresAt <= Date.now()) return { valid: false };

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

  if (!stateMatch || !nonceMatch) return { valid: false };
  return { valid: true, codeVerifier: ctx.codeVerifier };
}

export function encodeSessionCookie(
  sessionId: string,
  data: Omit<SessionEntry, 'expiresAt'>,
): string {
  const full: SessionEntry = { ...data, expiresAt: Date.now() + SESSION_TTL_MS };
  saveSession(sessionId, data);
  // If an encryption secret is available, seal the session into the HttpOnly cookie
  // so Vercel serverless cold starts / multiple instances share sessions seamlessly.
  const sealed = sealJson({ sid: sessionId, session: full });
  return sealed ?? sessionId;
}

export function saveSession(
  sessionId: string,
  data: Omit<SessionEntry, 'expiresAt'>,
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, { ...data, expiresAt: now + SESSION_TTL_MS });
}

export function resolveSessionFromCookie(
  cookieValue: string | undefined,
): { sessionId: string; session: SessionEntry } | null {
  if (!cookieValue) return null;

  // In-memory lookup (plain session ID or already-cached sealed cookie)
  const mem = getSession(cookieValue);
  if (mem) return { sessionId: cookieValue, session: mem };

  // Stateless encrypted cookie fallback (Vercel serverless)
  const unsealed = unsealJson<{ sid?: string; session?: SessionEntry }>(cookieValue);
  if (!unsealed?.sid || !unsealed.session) return null;
  if (unsealed.session.expiresAt <= Date.now()) return null;
  return { sessionId: unsealed.sid, session: unsealed.session };
}

export function getSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  options?: {
    providerName?: string;
    successType?: string;
    errorType?: string;
  },
): string {
  const providerName = options?.providerName ?? 'Google Health';
  const successType = options?.successType ?? 'OAUTH_AUTH_SUCCESS';
  const errorType = options?.errorType ?? 'OAUTH_AUTH_ERROR';

  const payload = success
    ? { type: successType }
    : { type: errorType, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeProvider = providerName.replace(/[<>&"]/g, '');
  const statusText = success
    ? `${safeProvider} connected. This window will close automatically.`
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>${safeProvider} OAuth</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
