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

const app = express();
// CRITICAL: Nginx (AI Studio) and Vercel both terminate TLS and forward X-Forwarded-Proto: https.
app.set('trust proxy', 1);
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

export default app;
