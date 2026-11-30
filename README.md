# ReimbursePro

> Employee Expense Reimbursement Portal — built with Next.js 14 + Express + Prisma + PostgreSQL

## Project Structure

```
Reimbersment pro/
├── frontend/          ← Next.js 14 App Router + TypeScript + Tailwind + shadcn/ui
│   ├── src/
│   │   ├── app/
│   │   │   ├── (auth)/login/        ← Google OAuth login page
│   │   │   ├── (employee)/          ← Employee routes
│   │   │   │   ├── dashboard/       ← Employee dashboard + summary stats
│   │   │   │   ├── claims/new/      ← New expense claim form
│   │   │   │   └── vault/           ← Draft vault (save receipts anytime)
│   │   │   ├── (admin)/             ← Admin routes
│   │   │   │   ├── dashboard/       ← Admin claims table + bulk actions
│   │   │   │   ├── payments/        ← Payment processing panel
│   │   │   │   ├── analytics/       ← Charts & insights
│   │   │   │   ├── windows/         ← Upload window management
│   │   │   │   └── users/           ← User & role management
│   │   │   └── api/auth/            ← NextAuth.js handlers
│   │   ├── components/
│   │   │   ├── ui/                  ← shadcn/ui components
│   │   │   └── shared/              ← AppShell, Providers, etc.
│   │   └── lib/
│   │       ├── api.ts               ← Typed API client for Express backend
│   │       ├── auth.ts              ← NextAuth.js v5 config
│   │       └── utils.ts             ← formatCurrency, STATUS_CONFIG, etc.
│   └── package.json
│
└── backend/           ← Node.js + Express + Prisma + PostgreSQL
    ├── src/
    │   ├── index.ts                  ← Express app entry point
    │   ├── routes/
    │   │   ├── auth.ts              ← Google OAuth + JWT
    │   │   ├── claims.ts            ← CRUD + status updates + bulk approve
    │   │   ├── payments.ts          ← Payment processing + email notifications
    │   │   ├── notifications.ts     ← In-app notification bell
    │   │   ├── windows.ts           ← Upload window management
    │   │   ├── users.ts             ← User & role management (admin only)
    │   │   └── analytics.ts        ← Dashboard charts data
    │   ├── middleware/
    │   │   └── auth.ts              ← JWT authenticate + requireAdmin
    │   └── lib/
    │       ├── prisma.ts            ← Prisma client singleton
    │       └── notifications.ts     ← Resend email helper
    ├── prisma/
    │   └── schema.prisma            ← Full DB schema (users, claims, payments, etc.)
    └── package.json
```

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router) + TypeScript |
| Styling | Tailwind CSS + shadcn/ui |
| State | Zustand + TanStack Query (React Query) |
| Auth | NextAuth.js v5 (Google OAuth) |
| Backend | Node.js + Express (separate service) |
| Database | PostgreSQL on Neon (free tier) |
| ORM | Prisma |
| Email | Resend |
| Charts | Recharts |
| Deployment | Vercel (frontend) + Railway/Render (backend) |

## Quick Start

### 1. Backend Setup
```bash
cd backend
npm install
cp .env.example .env
# Fill in .env with your DB, Google OAuth, Resend API key
npm run db:generate
npm run db:migrate
npm run dev
# → Runs on http://localhost:3001
```

### 2. Frontend Setup
```bash
cd frontend
npm install
cp .env.example .env.local
# Fill in .env.local with Google OAuth credentials
npm run dev
# → Runs on http://localhost:3000
```

### 3. Environment Variables Needed

**Backend `.env`:**
- `DATABASE_URL` — Neon PostgreSQL connection string (optional if `DEMO_MODE=true`)
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Google Cloud Console
- `JWT_SECRET` — Any random secret string
- `RESEND_API_KEY` — From resend.com (free tier: 3,000 emails/month)
- `ANTHROPIC_API_KEY` — Anthropic API key for AI receipt extraction (optional when `DEMO_MODE=true`)
- `RECEIPT_MODEL` — Vision model name (e.g. `claude-sonnet-4-20250514`)
- `DEMO_MODE` — Set to `true` for in-memory demo store + filename-based mock receipt extraction when no API key is set

**Frontend `.env.local`:**
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Same Google app
- `NEXTAUTH_SECRET` — Any random secret string
- `NEXT_PUBLIC_API_URL` — Backend URL (default: `http://localhost:3001`)
- `NEXT_PUBLIC_DEMO_MODE` — Set to `true` to enable instant demo login buttons

### Sample Receipts for Testing
Place your sample receipt files (JPG, PNG, or PDF — e.g. `uber-trip.pdf`, `swiggy-lunch.png`, `hotel-stay.jpg`) in `frontend/public/sample-receipts/`. In `DEMO_MODE=true` without an `ANTHROPIC_API_KEY`, the extractor returns realistic mock values based on the filename (with deliberate low-confidence fields so you can demo the review highlights).

## Demo Credentials
The first user to sign in with Google is automatically made **Admin**.
All subsequent users are **Employees**. You can promote users in Admin → Users.

## Key Features
- ✅ Google OAuth login (no password needed)
- 📦 Draft Vault — save receipts anytime, auto-transfers on window open
- 📤 Upload Window — admin controls when submissions are open
- ✅/❌ Admin approve/reject + bulk approve
- 💸 Payment processing with email notifications
- 📊 Analytics dashboard with Recharts
- 🔔 In-app notification bell
- 🚩 Auto-flag over-budget claims
- 👥 User management (promote to admin, deactivate)
- 📱 Fully responsive (mobile-first)
