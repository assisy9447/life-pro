# Strava Integration Setup Guide

This app connects to Strava using **server-side OAuth 2.0**, incremental activity syncing with rate-limit guards, on-demand single-activity GPS/HR streams, and optional webhooks for real-time updates and deauthorization.

## 1. Create a Strava API App

1. Sign in to Strava and open **https://www.strava.com/settings/api**.
2. Create an application:
   - **Application Name**: e.g., `Life Pro` (or `Dayline`)
   - **Category**: `Performance Analysis` or `Training`
   - **Website**: your public app URL (e.g., `https://ais-dev-jhgfzr5a4jl5hmxghzfzag-452418729358.asia-east1.run.app` or your Vercel domain)
   - **Authorization Callback Domain**: **domain only** (no `https://`, no path, no trailing slash)
     - For AI Studio dev: `ais-dev-jhgfzr5a4jl5hmxghzfzag-452418729358.asia-east1.run.app`
     - For AI Studio shared preview: `ais-pre-jhgfzr5a4jl5hmxghzfzag-452418729358.asia-east1.run.app`
     - For Vercel production: `your-project.vercel.app`
3. Copy your **Client ID** and **Client Secret**.

> **Important:** Strava allows only **one** Authorization Callback Domain per API app. When switching from preview to production, update this field to match your production domain (or create a separate Strava app for production).

## 2. Configure Environment Variables

Never put `STRAVA_CLIENT_SECRET` in frontend code or commit it to Git. Set these server-side variables in **AI Studio → Settings > Secrets** (or **Vercel → Project Settings → Environment Variables**):

| Variable | Description |
| --- | --- |
| `STRAVA_CLIENT_ID` | Numeric Client ID from Strava API settings |
| `STRAVA_CLIENT_SECRET` | Client Secret from Strava API settings (server-only) |
| `STRAVA_WEBHOOK_VERIFY_TOKEN` | Any random secret string (e.g., `openssl rand -hex 24`) used to verify Strava webhook handshakes |
| `APP_URL` | Public HTTPS base URL of this app (automatically set by AI Studio / Vercel) |

## 3. Connect & Sync

1. Open **Settings → Strava integration** (or **Activities** in the navigation).
2. Click **Connect with Strava** and authorize `read` and `activity:read_all`.
3. Your callback runs at `/api/strava/callback`, exchanges the authorization code server-side, stores tokens in an encrypted `HttpOnly; Secure; SameSite=None` cookie + server memory, and refreshes access tokens automatically when within 5 minutes of expiring.
4. Click **Sync now** to run incremental syncing (`per_page=50`, uses `after` timestamp and checks `X-RateLimit-Limit` / `X-RateLimit-Usage`).
5. Click any activity and press **Load streams** to fetch GPS route and heart rate data on demand for that single activity.

## 4. Enable Webhooks (Optional, Public HTTPS Required)

Webhooks require a publicly reachable **HTTPS** URL (such as a deployed Vercel app or Cloud Run service):

- Validation endpoint (`GET`): `https://<your-domain>/api/strava/webhook`
- Event endpoint (`POST`): `https://<your-domain>/api/strava/webhook`

Once deployed with `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, and `STRAVA_WEBHOOK_VERIFY_TOKEN` configured, register the subscription **once** using either:

- **UI button**: Open **Settings → Strava integration → expand details → Subscribe webhook**.
- **CLI script**:
  ```bash
  STRAVA_CLIENT_ID=your_id \
  STRAVA_CLIENT_SECRET=your_secret \
  STRAVA_WEBHOOK_VERIFY_TOKEN=your_verify_token \
  APP_URL=https://your-domain.vercel.app \
  npx tsx scripts/strava-subscribe.ts
  ```

Strava immediately verifies your endpoint via `GET /api/strava/webhook?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...`. Afterwards:
- Activity `create`, `update`, and `delete` events are acknowledged with `200 OK` immediately and processed asynchronously.
- Athlete deauthorization (`object_type: "athlete"`, `updates.authorized: false`) deletes that athlete's tokens and cached server data.

## Security Notes

- Access tokens and refresh tokens are never sent to the browser or stored in `localStorage` or Firestore.
- Synced activity summaries saved in Dayline's Firestore store contain workout metrics only.
- State-changing endpoints (`POST /api/strava/sync`, `/api/strava/disconnect`, `/api/strava/webhook/subscribe`) verify the request `Origin` header.
- OAuth uses a per-browser CSRF `state` bound to an `HttpOnly` cookie and constant-time comparison.
