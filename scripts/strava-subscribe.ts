/**
 * One-time script to create a Strava webhook push subscription.
 *
 * Usage:
 *   STRAVA_CLIENT_ID=... STRAVA_CLIENT_SECRET=... STRAVA_WEBHOOK_VERIFY_TOKEN=... APP_URL=https://your-domain.com npx tsx scripts/strava-subscribe.ts
 */
import 'dotenv/config';

const clientId = (process.env['STRAVA_CLIENT_ID'] || '').trim();
const clientSecret = (process.env['STRAVA_CLIENT_SECRET'] || '').trim();
const verifyToken = (process.env['STRAVA_WEBHOOK_VERIFY_TOKEN'] || '').trim();
const appUrl = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');

if (!clientId || !clientSecret || !verifyToken || !appUrl || appUrl === 'MY_APP_URL') {
  console.error(
    'Missing required env vars: STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_WEBHOOK_VERIFY_TOKEN, APP_URL (public HTTPS URL).',
  );
  process.exit(1);
}

const callbackUrl = `${appUrl}/api/strava/webhook`;

async function main() {
  console.log(`Registering Strava webhook subscription for ${callbackUrl} ...`);
  const resp = await fetch('https://www.strava.com/api/v3/push_subscriptions', {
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

  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    console.error(`Failed (${resp.status}):`, JSON.stringify(body, null, 2));
    process.exit(1);
  }
  console.log('Webhook subscription created:', JSON.stringify(body, null, 2));
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
