# Cheyutha Foundation — Membership Health Card Platform

Web application for **Cheyutha Foundation for Organ Transplants (Hyderabad)** to manage membership applications, Email OTP verification, manual UPI payment review, official 2-page PDF Membership Health Card generation with QR verification, expiry reminder emails, and weekly Excel reporting.

---

## Key Features

- **3-Step Membership Registration (`/`)**
  - Applicant & contact details with optional **Hospital Name** and **Doctor Name** fields.
  - Mandatory **Email OTP verification** (`6-digit` CSPRNG code, `HMAC-SHA256` signed challenges, `5-minute` expiry, `5` max attempts, `60s` resend cooldown, `3` requests/hour limit, single-use token consumption).
  - Client-side compression and upload for passport photo (required), Aadhaar photo (optional), and UPI payment proof (JPG/PNG/WebP/PDF).
  - Choice of **1 Year (`₹250`)** or **10 Years (`₹1,000`)** membership plans with dynamic UPI QR / copyable UPI ID.
- **Application Status Tracking (`/status`)**
  - Track review progress by Application ID (`APP26-...`), Member ID (`CF26...`), or registered mobile number.
  - Download the issued Health Card PDF once approved, or re-upload payment proof if rejected.
- **Public Card Verification (`/verify`)**
  - Instant QR / Member ID lookup for hospitals, diagnostic labs, and partners showing **Active**, **Expired**, or **Revoked** status without exposing private contact details.
- **Admin Dashboard (`/admin`, `/admin/login`)**
  - Server-proxied Supabase authentication with `HttpOnly` cookies, status/card-state/date filtering, document previewers, payment approval/rejection, inline editing, card preview/regeneration, and email retry.
  - **Weekly Excel Export (`.xlsx`)** via [`/api/v1/admin/reports/weekly`](src/app/api/admin/reports/weekly/route.ts) with multi-sheet summaries and sanitized records.
- **Membership Expiry Reminders**
  - Automated daily cron and manual Admin triggers email members within **30 days of expiry** or **already expired/inactive**, with duplicate-send protection.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **Database, Auth & Storage:** Supabase (PostgreSQL with RPCs & RLS, Auth, Storage buckets)
- **Forms & Validation:** `react-hook-form`, `zod`
- **Cards, QR & Reports:** `pdf-lib`, `jspdf`, `html2canvas`, `qrcode`, `qrcode.react`, `write-excel-file`
- **Email Delivery:** `nodemailer` (Gmail SMTP / Custom SMTP), plus Brevo and Resend API support
- **Observability:** `@vercel/analytics`, `@vercel/speed-insights`

---

## Project Structure

```text
src/
├── app/
│   ├── page.tsx                # Public registration landing page
│   ├── status/page.tsx         # Member application status tracker
│   ├── verify/page.tsx         # Public QR & Member ID verification
│   ├── success/page.tsx        # Post-submission confirmation screen
│   ├── admin/                  # Admin login & verification dashboard
│   └── api/                    # Backend routes (served canonically at /api/v1/*)
├── components/                 # UI modules (registration, card, status, verify, admin)
├── lib/
│   ├── server/                 # Supabase admin client, OTP service, mailer, PDF, Excel, rate limiter
│   ├── validators/             # Zod registration schemas
│   └── utils/                  # Image compression, upload helpers, formatting, PDF helpers
└── types/                      # Shared TypeScript interfaces
supabase/migrations/            # Ordered PostgreSQL & Storage migrations (001–006)
tests/                          # Unit tests and full mocked end-to-end API suite
```

### API Versioning

Canonical API endpoints are mounted under **`/api/v1/*`** via `rewrites` in [next.config.ts](next.config.ts). Unversioned `/api/*` paths remain supported for backward compatibility with `Deprecation` response headers.

- **Public & Applications:** `/api/v1/applications/{otp/send,otp/verify,otp/resend,upload,submit,resubmit-payment}`, `/api/v1/public/{status,verify}`
- **Admin:** `/api/v1/admin/auth/{login,refresh,session,logout}`, `/api/v1/admin/applications/**`, `/api/v1/admin/files/signed-url`, `/api/v1/admin/reports/weekly`
- **Cron Jobs:** `/api/v1/cron/otp-cleanup`, `/api/v1/cron/renewal-reminders` (protected by `CRON_SECRET`)

---

## Local Development

### Prerequisites

- **Node.js** `20.x` or later
- A **Supabase** project with Auth, Storage buckets (`selfie`, `aadhar`, `payment-screenshots`, `cards`), and migrations applied

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Generate a strong server-side OTP signing secret (minimum 16 characters; 64-char hex recommended):

```bash
openssl rand -hex 32
```

Required variables in `.env.local`:

| Variable | Scope | Purpose |
|---|---|---|
| `SUPABASE_URL` | Server | Supabase project URL |
| `SUPABASE_ANON_KEY` | Server | Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | Service role key for OTP, rate limiting, and storage |
| `OTP_SECRET` | Server | Dedicated HMAC-SHA256 secret for Email OTP & verification tokens |
| `GMAIL_USER` / `GMAIL_APP_PASSWORD` | Server | Primary SMTP mail delivery (or configure `RESEND_API_KEY` / `BREVO_API_KEY` / `SMTP_*`) |
| `CRON_SECRET` | Server | Bearer secret for Vercel cron endpoints |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser | Public Supabase URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser | Public Supabase anon key |
| `NEXT_PUBLIC_UPI_ID` / `NEXT_PUBLIC_UPI_PAYEE_NAME` | Browser | Official UPI ID & payee name displayed on payment step |

Optional variables: `NEXT_PUBLIC_UPI_QR_IMAGE_URL`, `ALLOWED_ORIGINS`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

### 3. Apply Database Migrations

Run the SQL scripts in `supabase/migrations/` in order inside the **Supabase Dashboard → SQL Editor**:

1. `001_3step_membership_workflow.sql`
2. `002_performance_indexes.sql`
3. `003_hospital_doctor_and_plans.sql`
4. `004_membership_renewal.sql`
5. `005_email_otp_security.sql`
6. `006_renewal_expiry_reminders.sql`

### 4. Start Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Scripts & Testing

```bash
npm run lint        # ESLint check across src/
npm run typecheck   # TypeScript compiler check (tsc --noEmit)
npm test            # Unit test suite (tests/unit.test.mjs)
npm run build       # Next.js production build
npm start           # Start production server
npm run test:e2e    # End-to-end API & workflow tests (requires prior build)
```

*(In environments without outbound internet access for Google Fonts under Turbopack, build with `npx next build --webpack`.)*

---

## Production Deployment (Vercel & GitHub Actions)

1. **Vercel Environment Variables:** Add all server and `NEXT_PUBLIC_*` variables from `.env.example` (including `CRON_SECRET` and `OTP_SECRET`) in **Vercel → Project Settings → Environment Variables**.
2. **Vercel Analytics & Speed Insights:** Enable **Web Analytics** and **Speed Insights** tabs in Vercel Dashboard.
3. **Scheduled Vercel Crons ([vercel.json](vercel.json)):**
   - `/api/v1/cron/otp-cleanup` runs daily at `02:00 UTC`.
   - `/api/v1/cron/renewal-reminders` runs daily at `03:30 UTC` (`09:00 IST`).
4. **Supabase Keep-Alive Workflow ([supabase-keepalive.yml](.github/workflows/supabase-keepalive.yml)):**
   - Add **`SUPABASE_URL`** and **`SUPABASE_SERVICE_ROLE_KEY`** under **GitHub Repo → Settings → Secrets and variables → Actions → Repository secrets** to keep free-tier Supabase active every 8 hours (`0 3,11,19 * * *`).
