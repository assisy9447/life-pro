import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import {
  GOOGLE_AUTHORIZE_URL,
  GOOGLE_HEALTH_SCOPES,
  GOOGLE_REVOKE_URL,
  GOOGLE_TOKEN_URL,
  syncGoogleHealthData,
} from './googleHealth.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  STATE_CTX_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  encodeSessionCookie,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  resolveSessionFromCookie,
  type SessionEntry,
} from './oauthHelpers.ts';
import {
  STRAVA_AUTHORIZE_URL,
  STRAVA_BASE_COOKIE_OPTIONS,
  STRAVA_DEAUTHORIZE_URL,
  STRAVA_SCOPES,
  STRAVA_SESSION_COOKIE,
  STRAVA_STATE_COOKIE,
  STRAVA_STATE_COOKIE_BASE,
  STRAVA_STATE_CTX_COOKIE,
  STRAVA_TOKEN_URL,
  StravaApiError,
  consumeStravaOAuthState,
  createStravaOAuthState,
  createStravaWebhookSubscription,
  deleteStravaSession,
  encodeStravaSessionCookie,
  fetchStravaActivities,
  fetchStravaActivityStreams,
  getAthleteCachedActivities,
  getAthleteLastSyncedAt,
  getAthleteRateLimit,
  getStravaCredentials,
  getStravaVerifyToken,
  getValidStravaToken,
  normalizeAthlete,
  processStravaWebhookEvent,
  resolveStravaSessionFromCookie,
  verifyStravaWebhookToken,
  type StravaWebhookEvent,
} from './strava.ts';
import {
  buildSampleHcWebhookPayload,
  clearHcWebhookData,
  getHcWebhookApiKey,
  getHcWebhookSnapshot,
  ingestHcWebhookPayload,
  verifyHcWebhookApiKey,
  type HcWebhookPayload,
} from './healthConnectWebhook.ts';

const app = express();
// CRITICAL: Nginx (AI Studio) and Vercel both terminate TLS and forward X-Forwarded-Proto: https.
app.set('trust proxy', 1);
// Allow larger payloads for Health Connect Webhook batches (which can include many HR/step samples)
app.use('/api/hc-webhook/ingest', express.json({ limit: '8mb' }));
app.use(express.json());
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function getClientCredentials() {
  return {
    clientId: (process.env['GOOGLE_HEALTH_CLIENT_ID'] || '').trim(),
    clientSecret: (process.env['GOOGLE_HEALTH_CLIENT_SECRET'] || '').trim(),
  };
}

async function ensureValidAccessToken(
  sessionId: string,
  session: SessionEntry,
): Promise<{ accessToken: string; updatedCookie?: string } | null> {
  // Refresh if expiring within 2 minutes
  if (Date.now() < session.tokenExpiresAt - 2 * 60 * 1000) {
    return { accessToken: session.accessToken };
  }
  if (!session.refreshToken) {
    deleteSession(sessionId);
    return null;
  }
  const { clientId, clientSecret } = getClientCredentials();
  if (!clientId || !clientSecret) return null;

  try {
    const resp = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: session.refreshToken,
      }),
    });
    const data = (await resp.json()) as {
      access_token?: string;
      expires_in?: number;
      scope?: string;
      refresh_token?: string;
    };
    if (!resp.ok || !data.access_token) {
      deleteSession(sessionId);
      return null;
    }
    const updated: Omit<SessionEntry, 'expiresAt'> = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || session.refreshToken,
      tokenExpiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      grantedScopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : session.grantedScopes,
    };
    const updatedCookie = encodeSessionCookie(sessionId, updated);
    return { accessToken: updated.accessToken, updatedCookie };
  } catch (err) {
    console.error('Google Health token refresh error:', err);
    return null;
  }
}

// 1. Return Google OAuth 2.0 authorization URL with PKCE + browser-bound CSRF state
app.get('/api/auth/url', (_req, res) => {
  const { clientId, clientSecret } = getClientCredentials();
  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        'GOOGLE_HEALTH_CLIENT_ID and GOOGLE_HEALTH_CLIENT_SECRET are not configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce, codeChallenge, sealedCtx } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });
  if (sealedCtx) {
    res.cookie(STATE_CTX_COOKIE_NAME, sealedCtx, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: GOOGLE_HEALTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  res.json({ url: `${GOOGLE_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. OAuth callback handler — register BOTH with and without trailing slash
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;
  const stateCtx = req.cookies?.[STATE_CTX_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);
  res.clearCookie(STATE_CTX_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error));
    return;
  }

  const stateCheck = consumeOAuthState(state, stateNonce, stateCtx);
  if (!code || !stateCheck.valid) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Invalid or expired OAuth state'));
    return;
  }

  const { clientId, clientSecret } = getClientCredentials();
  if (!clientId || !clientSecret) {
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'OAuth credentials missing on server'));
    return;
  }

  try {
    const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        code_verifier: stateCheck.codeVerifier,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    const cookieValue = encodeSessionCookie(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      tokenExpiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      grantedScopes: tokenData.scope ? tokenData.scope.split(/\s+/).filter(Boolean) : [],
    });

    res.cookie(SESSION_COOKIE_NAME, cookieValue, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Google Health OAuth callback error:', err);
    // Avoid 502/503/504 (intercepted by AI Studio Nginx warmup.html)
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
  }
});

// 3. Connection status (never returns tokens or secrets)
app.get('/api/auth/status', (req, res) => {
  const { clientId, clientSecret } = getClientCredentials();
  const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const resolved = resolveSessionFromCookie(rawCookie);
  res.json({
    configured: Boolean(clientId && clientSecret),
    hasClientId: Boolean(clientId),
    hasClientSecret: Boolean(clientSecret),
    connected: Boolean(resolved),
    grantedScopes: resolved?.session.grantedScopes ?? [],
  });
});

// 4. Sync live health metrics from health.googleapis.com/v4
app.get('/api/health/sync', async (req, res) => {
  const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const resolved = resolveSessionFromCookie(rawCookie);
  if (!resolved) {
    res.status(401).json({ error: 'Not connected to Google Health.' });
    return;
  }

  const tokenResult = await ensureValidAccessToken(resolved.sessionId, resolved.session);
  if (!tokenResult) {
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.status(401).json({ error: 'Session expired. Please reconnect Google Health.' });
    return;
  }
  if (tokenResult.updatedCookie) {
    res.cookie(SESSION_COOKIE_NAME, tokenResult.updatedCookie, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  const tzParam = Number(req.query['tzOffset'] ?? 0);
  try {
    const result = await syncGoogleHealthData(tokenResult.accessToken, tzParam);
    res.json(result);
  } catch (err) {
    console.error('Google Health sync error:', err);
    res.status(500).json({ error: 'Failed to sync data from Google Health API.' });
  }
});

// 5. Disconnect (Origin-verified CSRF protection for SameSite=None cookie mutation)
app.post('/api/auth/logout', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const resolved = resolveSessionFromCookie(rawCookie);
  if (resolved?.session.accessToken) {
    try {
      await fetch(GOOGLE_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: resolved.session.accessToken }),
      });
    } catch {
      // Best-effort revoke
    }
    deleteSession(resolved.sessionId);
  }
  deleteSession(rawCookie);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// =============================================================================
// Strava OAuth, Sync, Streams & Webhook Routes
// =============================================================================

const STRAVA_CALLBACK_HTML_OPTS = {
  providerName: 'Strava',
  successType: 'STRAVA_AUTH_SUCCESS',
  errorType: 'STRAVA_AUTH_ERROR',
};

const STRAVA_SESSION_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

// S1. Return Strava OAuth authorization URL with browser-bound CSRF state
app.get('/api/strava/url', (_req, res) => {
  const { clientId, clientSecret } = getStravaCredentials();
  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        'STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are not configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce, sealedCtx } = createStravaOAuthState();
  res.cookie(STRAVA_STATE_COOKIE, nonce, {
    ...STRAVA_STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });
  if (sealedCtx) {
    res.cookie(STRAVA_STATE_CTX_COOKIE, sealedCtx, {
      ...STRAVA_STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/api/strava/callback'),
    response_type: 'code',
    approval_prompt: 'auto',
    scope: STRAVA_SCOPES,
    state,
  });

  res.json({ url: `${STRAVA_AUTHORIZE_URL}?${params.toString()}` });
});

// S2. Strava OAuth callback handler — register both with and without trailing slash
app.get(['/api/strava/callback', '/api/strava/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const grantedScope = typeof req.query['scope'] === 'string' ? req.query['scope'] : undefined;
  const stateNonce = req.cookies?.[STRAVA_STATE_COOKIE] as string | undefined;
  const stateCtx = req.cookies?.[STRAVA_STATE_CTX_COOKIE] as string | undefined;

  res.clearCookie(STRAVA_STATE_COOKIE, STRAVA_STATE_COOKIE_BASE);
  res.clearCookie(STRAVA_STATE_CTX_COOKIE, STRAVA_STATE_COOKIE_BASE);

  if (error) {
    const friendly =
      error === 'access_denied' ? 'You cancelled Strava authorization.' : error;
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, friendly, STRAVA_CALLBACK_HTML_OPTS));
    return;
  }

  const validState = consumeStravaOAuthState(state, stateNonce, stateCtx);
  if (!code || !validState) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'Invalid or expired Strava OAuth state. Please try connecting again.',
          STRAVA_CALLBACK_HTML_OPTS,
        ),
      );
    return;
  }

  const { clientId, clientSecret } = getStravaCredentials();
  if (!clientId || !clientSecret) {
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'Strava OAuth credentials are missing on the server.',
          STRAVA_CALLBACK_HTML_OPTS,
        ),
      );
    return;
  }

  try {
    const tokenResp = await fetch(STRAVA_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      athlete?: unknown;
      message?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token || !tokenData.refresh_token) {
      throw new Error(tokenData.message || 'Strava token exchange failed');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt =
      typeof tokenData.expires_at === 'number' && Number.isFinite(tokenData.expires_at)
        ? tokenData.expires_at
        : nowSec + (tokenData.expires_in ?? 21600);

    const athlete = normalizeAthlete(tokenData.athlete);
    const sessionId = crypto.randomBytes(32).toString('hex');
    const cookieValue = encodeStravaSessionCookie(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt,
      athlete,
      scope: grantedScope,
    });

    res.cookie(STRAVA_SESSION_COOKIE, cookieValue, {
      ...STRAVA_BASE_COOKIE_OPTIONS,
      maxAge: STRAVA_SESSION_COOKIE_MAX_AGE,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, undefined, STRAVA_CALLBACK_HTML_OPTS));
  } catch (err) {
    console.error('Strava OAuth callback error:', err instanceof Error ? err.message : err);
    // Avoid 502/503/504 (intercepted by AI Studio Nginx warmup.html)
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'Could not complete Strava sign-in. Please verify your Client ID and Secret.',
          STRAVA_CALLBACK_HTML_OPTS,
        ),
      );
  }
});

// S3. Strava connection status (never returns tokens or secrets)
app.get('/api/strava/status', (req, res) => {
  const { clientId, clientSecret } = getStravaCredentials();
  const hasWebhookToken = Boolean(getStravaVerifyToken());
  const rawCookie = req.cookies?.[STRAVA_SESSION_COOKIE] as string | undefined;
  const resolved = resolveStravaSessionFromCookie(rawCookie);
  const athleteId = resolved?.session.athlete?.id ?? 0;

  res.json({
    configured: Boolean(clientId && clientSecret),
    hasClientId: Boolean(clientId),
    hasClientSecret: Boolean(clientSecret),
    hasWebhookToken,
    connected: Boolean(resolved),
    athlete: resolved ? resolved.session.athlete : null,
    scope: resolved?.session.scope ?? null,
    lastSyncedAt: athleteId > 0 ? getAthleteLastSyncedAt(athleteId) : null,
    rateLimit: athleteId > 0 ? getAthleteRateLimit(athleteId) : null,
  });
});

// S4. Pull server-cached activities & webhook updates/deletes for the connected athlete
app.get('/api/strava/activities', (req, res) => {
  const rawCookie = req.cookies?.[STRAVA_SESSION_COOKIE] as string | undefined;
  const resolved = resolveStravaSessionFromCookie(rawCookie);
  if (!resolved) {
    res.status(401).json({ error: 'Not connected to Strava.' });
    return;
  }
  const athleteId = resolved.session.athlete.id;
  res.json(getAthleteCachedActivities(athleteId));
});

// S5. Incremental activity sync from Strava API (paginated, per_page=50, rate-limit aware)
app.post('/api/strava/sync', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const rawCookie = req.cookies?.[STRAVA_SESSION_COOKIE] as string | undefined;
  const resolved = resolveStravaSessionFromCookie(rawCookie);
  if (!resolved) {
    res.status(401).json({ error: 'Not connected to Strava. Connect your account to sync.' });
    return;
  }

  const tokenResult = await getValidStravaToken(resolved.sessionId, resolved.session);
  if (!tokenResult) {
    res.clearCookie(STRAVA_SESSION_COOKIE, STRAVA_BASE_COOKIE_OPTIONS);
    res
      .status(401)
      .json({ error: 'Your Strava session expired or was revoked. Please reconnect.' });
    return;
  }
  if (tokenResult.updatedCookie) {
    res.cookie(STRAVA_SESSION_COOKIE, tokenResult.updatedCookie, {
      ...STRAVA_BASE_COOKIE_OPTIONS,
      maxAge: STRAVA_SESSION_COOKIE_MAX_AGE,
    });
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    after?: unknown;
    full?: unknown;
  };
  const afterRaw = body.full ? undefined : Number(body.after);
  const after =
    typeof afterRaw === 'number' && Number.isFinite(afterRaw) && afterRaw > 0
      ? Math.floor(afterRaw)
      : undefined;

  const athleteId = tokenResult.session.athlete.id;
  try {
    const syncResult = await fetchStravaActivities(tokenResult.accessToken, {
      after,
      athleteId,
    });
    const cached = getAthleteCachedActivities(athleteId);
    res.json({
      syncedAt: syncResult.syncedAt,
      addedOrUpdated: syncResult.activities.length,
      activities: syncResult.activities,
      deletedIds: cached.deletedIds,
      pagesFetched: syncResult.pagesFetched,
      rateLimit: syncResult.rateLimit,
      rateLimitPaused: syncResult.rateLimitPaused,
      message: syncResult.rateLimitPaused
        ? 'Sync paused early to stay safely inside Strava rate limits. Try again in a few minutes.'
        : undefined,
    });
  } catch (err) {
    if (err instanceof StravaApiError) {
      if (err.code === 'unauthorized') {
        deleteStravaSession(resolved.sessionId, athleteId);
        res.clearCookie(STRAVA_SESSION_COOKIE, STRAVA_BASE_COOKIE_OPTIONS);
      }
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        rateLimit: err.rateLimit ?? null,
      });
      return;
    }
    console.error('Strava sync error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Failed to sync activities from Strava. Please try again.' });
  }
});

// S6. On-demand single-activity streams (GPS, HR, time, altitude, distance)
app.get('/api/strava/activities/:id/streams', async (req, res) => {
  const activityId = Number(req.params['id']);
  if (!Number.isFinite(activityId) || activityId <= 0) {
    res.status(400).json({ error: 'Invalid Strava activity ID.' });
    return;
  }

  const rawCookie = req.cookies?.[STRAVA_SESSION_COOKIE] as string | undefined;
  const resolved = resolveStravaSessionFromCookie(rawCookie);
  if (!resolved) {
    res.status(401).json({ error: 'Not connected to Strava.' });
    return;
  }

  const tokenResult = await getValidStravaToken(resolved.sessionId, resolved.session);
  if (!tokenResult) {
    res.clearCookie(STRAVA_SESSION_COOKIE, STRAVA_BASE_COOKIE_OPTIONS);
    res.status(401).json({ error: 'Your Strava session expired. Please reconnect.' });
    return;
  }
  if (tokenResult.updatedCookie) {
    res.cookie(STRAVA_SESSION_COOKIE, tokenResult.updatedCookie, {
      ...STRAVA_BASE_COOKIE_OPTIONS,
      maxAge: STRAVA_SESSION_COOKIE_MAX_AGE,
    });
  }

  const athleteId = tokenResult.session.athlete.id;
  try {
    const result = await fetchStravaActivityStreams(
      tokenResult.accessToken,
      activityId,
      athleteId,
    );
    res.json(result);
  } catch (err) {
    if (err instanceof StravaApiError) {
      if (err.code === 'unauthorized') {
        deleteStravaSession(resolved.sessionId, athleteId);
        res.clearCookie(STRAVA_SESSION_COOKIE, STRAVA_BASE_COOKIE_OPTIONS);
      }
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        rateLimit: err.rateLimit ?? null,
      });
      return;
    }
    console.error('Strava streams error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Could not load activity streams from Strava.' });
  }
});

// S7. Disconnect Strava (Origin-verified, calls /oauth/deauthorize, deletes stored tokens & data)
app.post('/api/strava/disconnect', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const rawCookie = req.cookies?.[STRAVA_SESSION_COOKIE] as string | undefined;
  const resolved = resolveStravaSessionFromCookie(rawCookie);
  if (resolved) {
    const tokenResult = await getValidStravaToken(resolved.sessionId, resolved.session).catch(
      () => null,
    );
    const tokenToRevoke = tokenResult?.accessToken ?? resolved.session.accessToken;
    if (tokenToRevoke) {
      try {
        await fetch(STRAVA_DEAUTHORIZE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ access_token: tokenToRevoke }),
        });
      } catch {
        // Best-effort remote deauthorization
      }
    }
    deleteStravaSession(resolved.sessionId, resolved.session.athlete.id);
  }
  deleteStravaSession(rawCookie);
  res.clearCookie(STRAVA_SESSION_COOKIE, STRAVA_BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// S8. Strava Webhook subscription validation (GET)
app.get('/api/strava/webhook', (req, res) => {
  const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : undefined;
  const verifyToken =
    typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : undefined;
  const challenge =
    typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : undefined;

  if (!getStravaVerifyToken()) {
    res.status(500).json({ error: 'STRAVA_WEBHOOK_VERIFY_TOKEN is not configured.' });
    return;
  }

  if (mode === 'subscribe' && challenge && verifyStravaWebhookToken(verifyToken)) {
    res.json({ 'hub.challenge': challenge });
    return;
  }

  res.status(403).json({ error: 'Invalid webhook verify token.' });
});

// S9. Strava Webhook event receiver (POST) — respond 200 immediately, process asynchronously
// Note: Strava servers do not send a browser Origin header here.
app.post('/api/strava/webhook', (req, res) => {
  const event = (req.body && typeof req.body === 'object' ? req.body : {}) as StravaWebhookEvent;
  res.status(200).json({ ok: true });
  setImmediate(() => {
    void processStravaWebhookEvent(event);
  });
});

// S10. One-time helper endpoint to register the Strava push subscription
app.post('/api/strava/webhook/subscribe', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const verifyToken = getStravaVerifyToken();
  const callbackUrl = getRedirectUri('/api/strava/webhook');

  try {
    const result = await createStravaWebhookSubscription(callbackUrl, verifyToken);
    if (result.status >= 200 && result.status < 300) {
      res.json({ ok: true, id: result.id, callbackUrl, details: result.body });
      return;
    }
    res.status(result.status >= 400 && result.status < 600 ? result.status : 400).json({
      error: 'Strava rejected the webhook subscription request.',
      callbackUrl,
      details: result.body,
    });
  } catch (err) {
    if (err instanceof StravaApiError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('Strava webhook subscribe error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Could not register Strava webhook subscription.' });
  }
});

// =============================================================================
// Health Connect Webhook (https://github.com/mcnaveen/health-connect-webhook)
// =============================================================================

// H1. Status & delivery metadata (never exposes HEALTH_CONNECT_WEBHOOK_KEY)
app.get('/api/hc-webhook/status', (_req, res) => {
  const snap = getHcWebhookSnapshot();
  res.json({
    configured: snap.configured,
    totalDeliveries: snap.totalDeliveries,
    supportedTypesCount: snap.supportedTypesCount,
    latestReceivedAt: snap.latest?.receivedAt ?? null,
    latestAppVersion: snap.latest?.appVersion ?? null,
    latestCounts: snap.latest?.counts ?? {},
    logs: snap.logs.slice(0, 15),
  });
});

// H2. Webhook ingest endpoint (POST from Android/iOS HC Webhook app)
// Accepts custom header `x-api-key: <secret>` or `Authorization: Bearer <secret>`.
// No browser Origin check because the mobile app posts directly.
app.post('/api/hc-webhook/ingest', (req, res) => {
  if (!getHcWebhookApiKey()) {
    res.status(503).json({
      ok: false,
      error: 'HEALTH_CONNECT_WEBHOOK_KEY is not configured in Settings > Secrets.',
    });
    return;
  }

  const xApiKey =
    typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : undefined;
  const authHeader =
    typeof req.headers['authorization'] === 'string' ? req.headers['authorization'] : undefined;

  if (!verifyHcWebhookApiKey(xApiKey, authHeader)) {
    res.status(401).json({
      ok: false,
      error: 'Invalid or missing x-api-key / Authorization Bearer header.',
    });
    return;
  }

  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ ok: false, error: 'Expected a JSON object payload.' });
    return;
  }

  const { normalized, log } = ingestHcWebhookPayload(body as HcWebhookPayload, 'webhook');
  res.status(200).json({
    ok: true,
    message: 'accepted',
    receivedAt: normalized.receivedAt,
    recordCount: log.recordCount,
    deletedCount: log.deletedCount,
    counts: log.counts,
  });
});

// H3. Latest normalized Health Connect metrics + delivery logs for the UI
app.get('/api/hc-webhook/latest', (_req, res) => {
  res.json(getHcWebhookSnapshot());
});

// H4. Send a sample HC Webhook payload through the exact same normalizer (Origin-verified)
app.post('/api/hc-webhook/test', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const { normalized, log } = ingestHcWebhookPayload(buildSampleHcWebhookPayload(), 'test');
  res.json({ ok: true, latest: normalized, log });
});

// H5. Clear server-cached Health Connect Webhook data & logs (Origin-verified)
app.post('/api/hc-webhook/clear', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  clearHcWebhookData();
  res.json({ ok: true });
});

export default app;
