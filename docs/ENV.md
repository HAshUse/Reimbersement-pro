# Environment Variables Guide — ReimbursePro

This document lists every environment variable read by the backend and frontend, where to get it, and where to configure it (**local**, **Render**, and **Vercel**).

> **Security:** Never commit real `.env` files, passwords, API keys, or secrets to GitHub. Use placeholders here and keep real values only in local `.env` files or your host's Environment Variables dashboard.

---

## 1. Live URLs

| Service | Host | URL |
|---|---|---|
| Frontend | Vercel (`Root Directory: frontend`, `Next.js`) | `https://reimbersement-pro.vercel.app` |
| Backend | Render Web Service (`Root Directory: backend`, `Node`) | `https://reimbersement-pro.onrender.com` |
| Database | Neon Postgres (`production` / `neondb`, Postgres 18) | Region: `aws-ap-southeast-1` |
| Storage | Neon Object Storage (private bucket) | `reimbursepro-receipts` |

---

## 2. Backend (`backend/.env` and Render Environment)

### Required in Production

| Variable | Description | Where to get / exact value |
|---|---|---|
| `DATABASE_URL` | Full PostgreSQL connection string (`postgresql://user:pass@host/neondb?sslmode=require`) | Neon Console → Project → **Connect** (or `neon connection-string production`) |
| `JWT_SECRET` | Secret used to sign 8-hour access tokens | Generate with Node (command below) |
| `JWT_REFRESH_SECRET` | Secret used to sign 7-day refresh tokens | Generate a separate random value |
| `INTERNAL_AUTH_SECRET` | Shared secret for server-to-server `POST /api/auth/google` from NextAuth | Generate a random value — **must match Frontend exactly** |
| `GOOGLE_CLIENT_ID` | Google OAuth Web Client ID | Google Cloud Console → Credentials — **must match Frontend** |
| `GOOGLE_CLIENT_SECRET` | Google OAuth Web Client Secret | Google Cloud Console → Credentials — **must match Frontend** |
| `FRONTEND_URL` | Allowed CORS origin (no trailing slash) | Local: `http://localhost:3000` · Prod: `https://reimbersement-pro.vercel.app` |
| `BACKEND_PUBLIC_URL` | Public backend origin for signed receipt URLs | Local: `http://localhost:3001` · Prod: `https://reimbersement-pro.onrender.com` |
| `DEMO_MODE` | Enables in-memory demo store and `/api/auth/demo` | Local demo: `true` · **Prod: `false`** |
| `NODE_ENV` | Runtime mode | Local: `development` · Prod: `production` |
| `PORT` | HTTP listen port (Render injects this automatically) | Local: `3001` |

### AI Receipt Extraction

| Variable | Description | Value |
|---|---|---|
| `GEMINI_API_KEY` | Primary vision extraction key (used first if set) | [Google AI Studio](https://aistudio.google.com/apikey) |
| `ANTHROPIC_API_KEY` | Fallback vision extraction key (used if `GEMINI_API_KEY` is unset) | [Anthropic Console](https://console.anthropic.com/settings/keys) |
| `RECEIPT_MODEL` | Model name override | Recommended: `gemini-3.5-flash-lite` *(note: `gemini-2.5-flash` returns `404` for new accounts)* |

### Persistent Receipt Storage (Strongly Recommended on Render)

Render's free tier uses an ephemeral disk — without cloud storage env vars, uploaded files in `./uploads` are lost on restart or redeploy.

**Option A — Neon Object Storage (already created: `reimbursepro-receipts`):**

| Variable | Description |
|---|---|
| `AWS_ENDPOINT_URL_S3` | Neon Object Storage S3 endpoint URL |
| `AWS_REGION` | Storage region (defaults to `us-east-1`) |
| `AWS_ACCESS_KEY_ID` | From Neon Console → Object Storage credentials |
| `AWS_SECRET_ACCESS_KEY` | From Neon Console → Object Storage credentials |
| `S3_BUCKET_NAME` | `reimbursepro-receipts` |

*(Pull locally into `.env.local` with `neon env pull` — do not commit `.env.local`.)*

**Option B — Cloudflare R2 fallback:**

| Variable | Description |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret key |
| `R2_BUCKET_NAME` | Bucket name |

### Optional

| Variable | Description |
|---|---|
| `RECEIPT_SIGNING_SECRET` | Dedicated HMAC secret for `/api/receipts/file/:key` signed links (falls back to `JWT_SECRET` if unset) |
| `RESEND_API_KEY` | [Resend](https://resend.com/api-keys) API key for payout emails (emails are skipped if unset) |
| `RESEND_FROM_EMAIL` | Sender address for Resend emails (e.g. `noreply@reimbursepro.com`) |
| `JWT_EXPIRES_IN` | Listed in `.env.example` (`8h`); backend currently signs access tokens with `8h` |

---

## 3. Frontend (`frontend/.env.local` and Vercel Environment)

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | **Yes** | Express backend URL (**no trailing slash**). Local: `http://localhost:3001` · Prod: `https://reimbersement-pro.onrender.com` |
| `NEXTAUTH_SECRET` | **Yes** | Random secret for NextAuth session encryption |
| `INTERNAL_AUTH_SECRET` | **Yes** | **Must match backend `INTERNAL_AUTH_SECRET` exactly** |
| `GOOGLE_CLIENT_ID` | **Yes** | **Must match backend `GOOGLE_CLIENT_ID`** |
| `GOOGLE_CLIENT_SECRET` | **Yes** | **Must match backend `GOOGLE_CLIENT_SECRET`** |
| `NEXT_PUBLIC_DEMO_MODE` | **Yes** | `true` for local demo login buttons · **`false` in prod** (also hides and unregisters the NextAuth `demo` provider) |
| `NEXT_PUBLIC_APP_NAME` | No | `ReimbursePro` |
| `NEXT_PUBLIC_APP_URL` | No | Local: `http://localhost:3000` · Prod: `https://reimbersement-pro.vercel.app` |
| `NEXTAUTH_URL` | **Leave unset** | **Do not set `NEXTAUTH_URL`.** `auth.ts` uses `trustHost: true`. Setting `NEXTAUTH_URL` triggers `TypeError: NextRequest is not a constructor` in `next-auth@5.0.0-beta.32` + `next@14.1.0`. |

---

## 4. Google Cloud Console (OAuth 2.0 Web Client)

Configure only the **frontend** origins/callbacks (not the Render backend URL):

- **Authorized JavaScript origins:**
  - `https://reimbersement-pro.vercel.app`
  - `http://localhost:3000` *(local dev)*
- **Authorized redirect URIs:**
  - `https://reimbersement-pro.vercel.app/api/auth/callback/google`
  - `http://localhost:3000/api/auth/callback/google` *(local dev)*

---

## 5. Render Build & Start Commands (Backend)

- **Root Directory:** `backend`
- **Build Command:** `npm install --include=dev && npm run build`
- **Start Command:** `npx prisma migrate deploy && npm start`

---

## 6. Generating Random Secrets

Run once per secret (`JWT_SECRET`, `JWT_REFRESH_SECRET`, `INTERNAL_AUTH_SECRET`, `NEXTAUTH_SECRET`):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 7. Quick Verification Checklist

- [ ] `INTERNAL_AUTH_SECRET` matches identically on **Render** and **Vercel**.
- [ ] `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` match on **Render** and **Vercel**.
- [ ] `DEMO_MODE=false` on Render and `NEXT_PUBLIC_DEMO_MODE=false` on Vercel.
- [ ] `NEXTAUTH_URL` is **unset** on Vercel and in `frontend/.env.local`.
- [ ] `FRONTEND_URL` on Render has **no trailing slash**.
- [ ] `NEXT_PUBLIC_API_URL` on Vercel has **no trailing slash**.
- [ ] `DATABASE_URL` is a full `postgresql://...` URI (not just the Neon endpoint ID).
- [ ] Neon Object Storage (`AWS_*` + `S3_BUCKET_NAME=reimbursepro-receipts`) is added to Render for durable receipt files.
- [ ] Rotate any secrets that were previously shown in screenshots or pasted into chat.
