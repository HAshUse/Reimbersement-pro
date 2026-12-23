# ReimbursePro — Work Log & Feature Status

Summary of what has been built, fixed, audited, and deployed, plus the current status of each feature.

**Last updated:** 2026-12-23  
**Latest pushed code commit before docs:** `cc09d17`

---

## 1. Deployment Architecture

- **Frontend:** Next.js 14 (App Router, TypeScript, Tailwind CSS, TanStack Query, NextAuth v5) on **Vercel** → `https://reimbersement-pro.vercel.app`
- **Backend:** Express + Prisma + PostgreSQL on **Render** (Web Service, Node) → `https://reimbersement-pro.onrender.com`
- **Database:** **Neon Postgres 18** (`dark-wind-03007352`, branch `production`, database `neondb`, region `aws-ap-southeast-1`)
- **Object Storage:** **Neon Object Storage** private bucket `reimbursepro-receipts` (created; env vars should be copied to Render for durable receipt storage)
- **AI Receipt Extraction:** Google Gemini REST API (`gemini-3.5-flash-lite`), with `ANTHROPIC_API_KEY` fallback

---

## 2. Feature Status Matrix

### Authentication & Access Control

| Feature | Status | Verification |
|---|---|---|
| Google OAuth login (NextAuth v5 → `/api/auth/google`) | Working (Live) | `/login` `200`, `/api/auth/providers` returns only `google` on Vercel; callback URI configured |
| Internal server-to-server auth exchange (`x-internal-auth`) | Working (Live) | Unauthenticated `POST /api/auth/google` returns `401` on Render |
| Demo login disabled in production | Working (Live) | `POST /api/auth/demo` returns `403` on Render; `demo` provider unregistered on Vercel |
| Session expiry alignment (8h NextAuth `maxAge` = 8h JWT) | Implemented & pushed | `frontend/src/lib/auth.ts` (`9db793a`) |
| Deactivated user blocking (`authenticate` + `/api/auth/google`) | Implemented & tested | Covered by `test-security.ts` |
| Role-based middleware (`/admin/*` restricted to `ADMIN`) | Implemented | `frontend/src/middleware.ts` + backend `requireAdmin` |
| `manifest.json` excluded from auth redirect | Fixed & pushed | `676e5b6` (was returning `307` → `/login`) |
| First-user-Admin window on production DB | Closed | Neon `users` table already contains `1 ADMIN` and `1 EMPLOYEE` |

### Employee Features

| Feature | Status | Verification |
|---|---|---|
| Employee Dashboard (`/dashboard`) — summary cards, window banner, CSV export | Working | Live build passed; mobile card list + error state added (`9db793a`, `ae69967`) |
| Single Receipt Upload (`/claims/new`) — drag/drop, preview, auto-fill | Working | Upload lock, spinner, `aria-busy` live status, ink progress bar (`cc09d17`); Lucide icons replacing emojis (`ae69967`) |
| Google Drive Receipt Import (`/api/receipts/extract-drive`) | Working & hardened | Content-Length check + streaming 10 MB cap to prevent OOM (`28aee3c`); button spinner (`cc09d17`) |
| Batch Upload (`/claims/batch`) — up to 20 receipts, concurrency 3 | Working & hardened | Fixed multi-drop queue stall via `fileMapRef` (`9db793a`); explicit 20-file limit toast + inline alert banner (`6c58eec`); overall progress bar + thumbnail/submit loaders (`cc09d17`) |
| AI Receipt Extraction (`GEMINI_API_KEY` + `gemini-3.5-flash-lite`) | Working | Live Gemini API returned `200 OK` JSON; `test-receipts.ts` passes (`28aee3c`) |
| Duplicate Receipt Detection (SHA-256 `fileHash`) | Implemented & tested | Covered by `test-receipts.ts` |
| Draft Vault (`/vault`) — save, edit, delete, transfer to active window | Working | Error toasts added to all mutations (`9db793a`) |
| Notifications (`/notifications` + global badge in `AppShell`) | Working | Badge now fetched globally across all pages (`9db793a`); error toast on mark-all-read (`16fc88d`) |
| CSV Export (employee & admin) | Hardened | Formula injection neutralized (`= + - @ \t \r` prefixed with `'`, `9db793a`) |

### Admin Features

| Feature | Status | Verification |
|---|---|---|
| Admin Overview / All Claims (`/admin/dashboard` & `/admin/claims`) | Working | Mobile approval cards (`ae69967`), symmetric 2-column mobile filter grid + labeled date inputs (`676e5b6`), synced Select All checkbox (`9db793a`) |
| Approve / Reject with mandatory note for flagged claims | Working & tested | Covered by `test-security.ts` |
| Claim status transition guard (blocks `DRAFT` → `APPROVED`, etc.) | Working & tested | Covered by `test-security.ts` (`28aee3c`) |
| Bulk Approve (`POST /api/claims/bulk-approve`) | Working & hardened | Zod-validated `1..100` IDs; skips flagged claims; error toast added (`28aee3c`, `9db793a`) |
| Spending Limits (`/admin/limits`) | Working | Monthly + batch running-total flag checks fixed (`28aee3c`) |
| Payment Processing (`/admin/payments`) & Printable Voucher | Working & hardened | Atomic `prisma.$transaction` prevents double-payment race (`28aee3c`); error toast added (`9db793a`) |
| Payment Email Notifications (Resend) | Implemented & hardened | HTML-escaped `name`, `windowLabel`, and category names (`28aee3c`); skipped if `RESEND_API_KEY` is unset |
| Upload Windows (`/admin/windows`) | Working | Error toasts added on open/close (`16fc88d`) |
| User Management (`/admin/users`) | Working | Mobile card list (`ae69967`); prevents admin self-demotion/deactivation |
| Analytics (`/admin/analytics`) | Working | N+1 `top-spenders` fixed with single `findMany` (`28aee3c`); editorial ink/teal/amber Recharts palette (`ae69967`) |

### UI, Mobile & PWA

| Feature | Status | Verification |
|---|---|---|
| Paper-ledger theme (`IBM Plex Sans`, `#FAF9F6`, `#14213D`) | Pushed (`ae69967`) | `next build` passed for all 17 routes |
| Mobile bottom tab bar + safe-area insets (`env(safe-area-inset-bottom)`) | Pushed (`ae69967`) | Visible in user's `378×752` mobile DevTools screenshot |
| PWA manifest (`/manifest.json`) | Fixed (`676e5b6`) | Excluded from auth redirect in `middleware.ts` |
| Reduced motion support (`prefers-reduced-motion`) | Implemented | `frontend/src/app/globals.css` |
| Editorial login page (`100dvh`) | Pushed (`ae69967`) | Live `/login` returns `200` |

### Automated Checks Verified

- `backend`: `prisma generate && tsc` passed
- `backend`: `node dist/test-receipts.js` passed (magic bytes, signed URLs, demo extractor, SHA-256)
- `backend`: `node dist/test-security.js` passed (11 checks: `x-internal-auth` 401, deactivated user 403, flagged claim note 400/200, `/api/limits` RBAC 403/200, `isDemoMode()` with missing `DATABASE_URL`, `javascript:` `receiptUrl` 400, foreign `receiptKey` 403, `DRAFT` → `APPROVED` 400, invalid `bulk-approve` 400, split batch limit flag, invalid `?status=` 400, stale `receiptUrl` re-signing)
- `frontend`: `tsc --noEmit` and `next build` passed (17/17 routes)

---

## 3. Chronological Work Completed

1. **Diagnosed Vercel deployment issue** — Old Vercel project served raw compiled `backend/dist/index.js` due to missing serverless config and a 50-file CLI upload.
2. **Added Vercel serverless config (`3b63911`)** — Added `backend/vercel.json`, guarded `app.listen` behind `!process.env.VERCEL`, and added `postinstall: "prisma generate"`.
3. **Set up Neon CLI, skills & MCP (`antigravity`)** — Authenticated Neon CLI, installed 7 global Neon skills + MCP config, identified project `reimbersement-pro` (`dark-wind-03007352`), and baselined `20261130000000_add_ai_receipt_fields` to resolve Prisma `P3005`.
4. **Fixed local environment & ports** — Stopped stray `kolibri_demo_container` occupying `0.0.0.0:3000`, generated strong local secrets, resolved `next-auth@5.0.0-beta.32` + `next@14.1.0` `NEXTAUTH_URL` crash (`trustHost: true`), replaced endpoint-ID-only `DATABASE_URL` with the full Neon connection string, and configured SSH auth for `HAshUse`.
5. **Security hardening + Gemini extraction (`28aee3c`)** — Switched receipt extraction to Gemini (`gemini-3.5-flash-lite` after verifying `gemini-2.5-flash` returned `404`), closed passwordless demo fallback, unregistered frontend demo provider in prod, blocked `javascript:` `receiptUrl` XSS, escaped email HTML, fixed double-pay race, enforced claim status transitions, added `trust proxy`, capped Drive downloads at 10 MB, fixed batch limit splitting, enforced `receiptKey` ownership & `activeWindowId`, Zod-validated `bulk-approve`, fixed analytics N+1, and expanded `test-security.ts`.
6. **Deployed live** — Backend on Render (`https://reimbersement-pro.onrender.com`), Frontend on Vercel (`https://reimbersement-pro.vercel.app`), verified live endpoints & CORS.
7. **Second audit fixes & lockfile cleanup (`9db793a`, `16fc88d`)** — Re-signed stale `receiptUrl`s on `GET /api/claims`, Zod-validated/capped query filters (`take: 200`), supported `RECEIPT_SIGNING_SECRET`, matched 8h NextAuth `maxAge`, neutralized CSV formula injection, fixed multi-drop batch stall, revoked blob URLs, added global `AppShell` notification badge, added `onError` toasts across all mutations, synced `backend/package-lock.json` (-28 unused packages), and fixed dashboard error states.
8. **Installed global skills** — Installed both `ui-ux-pro-max-skill` (7 skills) and `ponytail` (7 skills) globally in `~/.gemini/config/skills/` (21 total including Neon).
9. **Responsive mobile & human-crafted UI (`ae69967`, `676e5b6`, `6c58eec`, `cc09d17`)** — Applied warm paper-ledger design (`IBM Plex Sans`, `#FAF9F6`, `#14213D`), PWA manifest + mobile bottom tab bar, mobile card views for tables, aligned 2-column mobile filters, fixed `manifest.json` auth redirect, added 20-file batch limit error alert, and added upload loaders/progress bars for both single and batch uploads.

---

## 4. Pending / Manual Follow-ups

- [ ] **Add Neon Object Storage env vars to Render** (`AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_NAME=reimbursepro-receipts`) so uploaded receipts persist across Render restarts/redeploys.
- [ ] **Rotate previously exposed secrets** (`GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `INTERNAL_AUTH_SECRET`) visible in earlier screenshots, and revoke the old GitHub fine-grained token if still active.
- [ ] **Recreate `backend/.env` locally** (was missing after local folder event on 2026-12-23; all committed source code was safely restored from GitHub).
- [ ] **Manual smoke tests on live site:**
  - Full Google OAuth sign-in in browser on phone & desktop
  - Upload a real receipt on `/claims/new` (verify Gemini extraction + preview after >1h)
  - Drop 21+ files on `/claims/batch` (verify limit toast + inline alert)
  - Approve a claim & test payment voucher print view on `/admin/payments`
- [ ] **Optional later:** add PNG icons to `frontend/public/` referenced by `manifest.json`, and run `npm audit` review for frontend/backend dependency warnings.
