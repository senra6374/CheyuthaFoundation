# Cheyutha Foundation – Membership Health Card Platform

A web-based membership management platform built for **Cheyutha Foundation for Organ Transplants, Hyderabad**.

The platform handles the complete membership process, from applicant registration and email verification to payment review, membership approval, Health Card generation, and renewal reminders.

It also provides administrators with tools to manage applications, verify payments, issue membership cards, and monitor membership records.

## Key Features

### 1. Membership Registration (`/`)

A simple three-step registration process that guides applicants through membership enrollment.

- Collects personal and contact information.
- Hospital Name and Doctor Name are optional fields.
- Requires email verification before registration.
- Supports two membership plans:
  - 1 Year – ₹250
  - 10 Years – ₹1,000
- Displays the official UPI QR code and UPI ID for payment.
- Allows applicants to upload their payment screenshot.
- Supports passport photos, optional Aadhaar photos, and payment proofs.

**Email OTP verification includes:**
- Secure six-digit OTP generation.
- HMAC-SHA256 signed verification challenges.
- Five-minute OTP validity.
- Maximum five verification attempts.
- 60-second resend cooldown.
- Maximum three OTP requests per hour.
- Single-use verification tokens.

### 2. Application Status Tracking (`/status`)

Applicants can check their membership application status without contacting the foundation.

They can search using:
- Application ID (`APP26-...`).
- Member ID (`CF26...`).
- Registered mobile number.

Depending on the application status, applicants can:
- Check their application progress.
- Download their Membership Health Card after approval.
- Upload a new payment screenshot if their previous payment was rejected.

### 3. Public Health Card Verification (`/verify`)

Hospitals, diagnostic centres, and other authorized partners can verify a membership using the QR code printed on the Health Card or the Member ID.

The verification page displays the current membership status:

- **Active** – Membership is currently valid.
- **Expired** – Membership validity has ended.
- **Revoked** – Membership has been cancelled.

Only the information needed to verify membership is displayed. Private contact details are not exposed.

### 4. Admin Dashboard (`/admin`)

A dedicated dashboard for foundation administrators to manage membership applications and records.

Features include:

- Secure admin login and session management.
- Application search and filtering.
- Filter by application status, card status, and membership dates.
- View uploaded applicant documents.
- Preview payment screenshots.
- Approve or reject payments.
- Edit applicant information.
- Preview and regenerate Membership Health Cards.
- Retry failed email deliveries.
- Manage membership records.

Admin authentication is handled through server-side Supabase authentication with HttpOnly cookies.

### 5. Membership Health Card Generation

Once an application is approved, the system generates an official two-page PDF Membership Health Card.

The card includes:
- Member information.
- Membership details.
- Validity dates.
- QR code for public verification.
- Official card design.

The generated card is stored in Supabase Storage and made available to the member through the status tracking page.

### 6. Membership Renewal & Expiry Reminders

The system automatically checks membership expiry dates and sends reminder emails.

- Daily automated expiry checks.
- Reminders for memberships expiring within 30 days.
- Notifications for already expired or inactive memberships.
- Duplicate email prevention.
- Manual reminder triggers through the Admin Dashboard.

### 7. Weekly Excel Reports

Administrators can download weekly membership reports in `.xlsx` format.

The export includes:
- Membership summaries.
- Application statistics.
- Sanitized member records.
- Multiple sheets for easier reporting.

API endpoint: `/api/v1/admin/reports/weekly`

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript |
| Backend | Next.js App Router, API Routes |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth, HttpOnly Cookies |
| Storage | Supabase Storage |
| Validation | Zod, React Hook Form |
| PDF Generation | pdf-lib, jsPDF, html2canvas |
| QR Codes | qrcode, qrcode.react |
| Excel Reports | write-excel-file |
| Email | Nodemailer, Gmail SMTP, Brevo, Resend |
| Analytics | Vercel Analytics, Speed Insights |
| Deployment | Vercel, GitHub Actions |

## Project Structure

```text
src/
├── app/
│   ├── page.tsx
│   ├── status/
│   ├── verify/
│   ├── success/
│   ├── admin/
│   └── api/
│       └── ... API routes
│
├── components/
│   ├── registration/
│   ├── card/
│   ├── status/
│   ├── verify/
│   └── admin/
│
├── lib/
│   ├── server/
│   │   ├── Supabase admin client
│   │   ├── OTP service
│   │   ├── Email service
│   │   ├── PDF generation
│   │   ├── Excel reports
│   │   └── Rate limiting
│   │
│   ├── validators/
│   └── utils/
│
└── types/

supabase/
└── migrations/
    ├── 001_3step_membership_workflow.sql
    ├── 002_performance_indexes.sql
    ├── 003_hospital_doctor_and_plans.sql
    ├── 004_membership_renewal.sql
    ├── 005_email_otp_security.sql
    └── 006_renewal_expiry_reminders.sql

tests/
├── unit.test.mjs
└── E2E test suite
```

## API Structure

All API endpoints are available under the versioned `/api/v1/` prefix.

### Public & Membership APIs

- `/api/v1/applications/otp/send`
- `/api/v1/applications/otp/verify`
- `/api/v1/applications/otp/resend`
- `/api/v1/applications/upload`
- `/api/v1/applications/submit`
- `/api/v1/applications/resubmit-payment`
- `/api/v1/public/status`
- `/api/v1/public/verify`

### Admin APIs

- `/api/v1/admin/auth/login`
- `/api/v1/admin/auth/refresh`
- `/api/v1/admin/auth/session`
- `/api/v1/admin/auth/logout`
- `/api/v1/admin/applications/*`
- `/api/v1/admin/files/signed-url`
- `/api/v1/admin/reports/weekly`

### Scheduled Tasks

- `/api/v1/cron/otp-cleanup`
- `/api/v1/cron/renewal-reminders`

Cron endpoints are protected using `CRON_SECRET`.

Unversioned `/api/*` routes are still supported for backward compatibility and return deprecation headers.

---

## Local Development Setup

### Prerequisites

- Node.js 20 or later.
- npm.
- A configured Supabase project.
- Supabase Auth and Storage enabled.

The following storage buckets are required:

- `selfie`
- `aadhar`
- `payment-screenshots`
- `cards`

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Create your local environment file:

```bash
cp .env.example .env.local
```

Generate a secure OTP signing secret:

```bash
openssl rand -hex 32
```

Configure the required environment variables:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Public/anon key used server-side where required |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side privileged Supabase operations |
| `OTP_SECRET` | OTP signing and verification |
| `GMAIL_USER` | Gmail SMTP account |
| `GMAIL_APP_PASSWORD` | Gmail app password |
| `CRON_SECRET` | Protects scheduled API endpoints |
| `NEXT_PUBLIC_SUPABASE_URL` | Public Supabase URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase key |
| `NEXT_PUBLIC_UPI_ID` | Official UPI ID |
| `NEXT_PUBLIC_UPI_PAYEE_NAME` | UPI payment recipient name |

Optional configuration:

- `NEXT_PUBLIC_UPI_QR_IMAGE_URL`
- `ALLOWED_ORIGINS`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `RESEND_API_KEY`
- `BREVO_API_KEY`
- `SMTP_*`

Never expose service-role keys, SMTP credentials, or OTP secrets to the browser.

### 3. Apply Database Migrations

Run the SQL migration files in the following order through Supabase Dashboard → SQL Editor:

1. `001_3step_membership_workflow.sql`
2. `002_performance_indexes.sql`
3. `003_hospital_doctor_and_plans.sql`
4. `004_membership_renewal.sql`
5. `005_email_otp_security.sql`
6. `006_renewal_expiry_reminders.sql`

### 4. Start the Development Server

```bash
npm run dev
```

Open:

`http://localhost:3000`

---

## Available Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start development server |
| `npm run lint` | Check code quality using ESLint |
| `npm run typecheck` | Run TypeScript checks |
| `npm test` | Run unit tests |
| `npm run build` | Create production build |
| `npm start` | Start production server |
| `npm run test:e2e` | Run end-to-end API and workflow tests |

For environments where Turbopack cannot access Google Fonts, the production build can be run using:

```bash
npx next build --webpack
```

---

## Production Deployment

The application is deployed through Vercel, with GitHub Actions handling scheduled maintenance tasks.

### 1. Vercel Environment Configuration

Add all required environment variables from `.env.example` under:

**Vercel → Project Settings → Environment Variables**

Make sure to configure the correct values for Production, Preview, and Development environments.

### 2. Analytics

Enable the following through the Vercel Dashboard:

- Web Analytics.
- Speed Insights.

### 3. Scheduled Cron Jobs

The scheduled tasks are configured in `vercel.json`.

| Task | Schedule (UTC) | Purpose |
|---|---|---|
| OTP Cleanup | Daily at 02:00 | Remove expired OTP records |
| Renewal Reminders | Daily at 03:30 | Send membership expiry reminders |

The renewal reminder job runs at 09:00 AM IST.

### 4. Supabase Keep-Alive

The GitHub Actions workflow at:

`.github/workflows/supabase-keepalive.yml`

runs every eight hours to maintain database activity for the configured Supabase free-tier project.

Configure these repository secrets:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Location:

**GitHub Repository → Settings → Secrets and variables → Actions → Repository secrets**

---

## Project Goal

The main goal of Cheyutha Foundation's Membership Health Card Platform is to simplify membership registration, reduce manual administrative work, and provide a reliable way for members and healthcare partners to manage and verify membership information.

The platform brings registration, payment verification, membership approval, digital Health Cards, renewal reminders, and administrative reporting together in one place.
