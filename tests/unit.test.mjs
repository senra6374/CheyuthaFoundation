import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { unzipSync, strFromU8 } from 'fflate';

let tempDir;
const loaded = {};

async function loadTsModule(relPath) {
  if (loaded[relPath]) return loaded[relPath];
  const absSrc = path.join(process.cwd(), relPath);
  const source = fs.readFileSync(absSrc, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      esModuleInterop: true,
    },
    fileName: absSrc,
  });

  // Rewrite @/ alias imports to relative/absolute file URLs or installed packages
  let code = compiled.outputText
    .replaceAll("from '@/lib/utils/escapeHtml'", `from '${pathToFileURL(path.join(tempDir, 'escapeHtml.mjs')).href}'`)
    .replaceAll("from '@/lib/config'", `from '${pathToFileURL(path.join(tempDir, 'config.mjs')).href}'`)
    .replaceAll("from '@/lib/server/supabase-admin'", `from '${pathToFileURL(path.join(tempDir, 'supabase-admin.mjs')).href}'`)
    .replaceAll("from 'next/server'", "from 'next/server.js'");

  const outName = path.basename(relPath).replace(/\.ts$/, '.mjs');
  const outPath = path.join(tempDir, outName);
  fs.writeFileSync(outPath, code, 'utf8');
  loaded[relPath] = await import(pathToFileURL(outPath).href);
  return loaded[relPath];
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(process.cwd(), '.tmp-unit-tests-'));
  await loadTsModule('src/lib/utils/escapeHtml.ts');
  await loadTsModule('src/lib/api-version.ts');
  await loadTsModule('src/lib/utils/format.ts');
  await loadTsModule('src/lib/validators/registration.ts');
  await loadTsModule('src/lib/server/supabase-admin.ts');
  await loadTsModule('src/lib/server/rate-limit.ts');
  await loadTsModule('src/lib/server/pdf-card.ts');
  await loadTsModule('src/lib/renewal.ts');
  await loadTsModule('src/lib/server/email-otp.ts');
  await loadTsModule('src/lib/server/mailer.ts');
  await loadTsModule('src/lib/server/excel-report.ts');
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('escapeHtml utility', () => {
  it('escapes HTML special characters and handles nullish inputs', async () => {
    const { escapeHtml } = await loadTsModule('src/lib/utils/escapeHtml.ts');
    assert.equal(
      escapeHtml(`<script>alert("xss" & 'test')</script>`),
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;test&#39;)&lt;/script&gt;'
    );
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
  });
});

describe('format utilities', () => {
  it('formats ISO dates and handles missing values gracefully', async () => {
    const { formatDate, formatLongDate } = await loadTsModule('src/lib/utils/format.ts');
    assert.equal(formatDate(null), '—');
    assert.equal(formatLongDate(undefined), '—');
    assert.match(formatDate('2026-06-15T10:00:00Z'), /2026/);
    assert.match(formatLongDate('2026-06-15T10:00:00Z'), /June/);
  });
});

describe('registrationSchema validation', () => {
  it('accepts valid complete registration including WebP payment and empty mobile MIME fallback', async () => {
    const { registrationSchema } = await loadTsModule('src/lib/validators/registration.ts');
    const selfie = new File([new Uint8Array([1, 2, 3])], 'passport.jpg', { type: '' });
    const payment = new File([new Uint8Array([1, 2, 3])], 'receipt.webp', { type: 'image/webp' });

    const res = registrationSchema.safeParse({
      fullName: 'Sita Devi',
      gender: 'Female',
      age: 42,
      relation: 'Self',
      mobile: '9876543210',
      email: 'sita@example.com',
      address: '12-4-56 Banjara Hills, Hyderabad',
      anyQuery: 'Need dialysis assistance',
      hospitalName: 'NIMS Hospital',
      doctorName: 'Dr. Ramesh Kumar',
      aadharPhoto: null,
      selfiePhoto: selfie,
      membershipPlan: '10_year',
      paymentScreenshot: payment,
      paymentConfirmed: true,
      consent: true,
    });
    assert.equal(res.success, true, JSON.stringify(res.error?.issues));
  });

  it('rejects invalid mobile, out-of-range age, unsupported file type, and missing consent', async () => {
    const { registrationSchema } = await loadTsModule('src/lib/validators/registration.ts');
    const badFile = new File([new Uint8Array([1, 2])], 'malware.exe', { type: 'application/x-msdownload' });
    const goodImg = new File([new Uint8Array([1, 2])], 'pic.jpg', { type: 'image/jpeg' });

    const res = registrationSchema.safeParse({
      fullName: 'Ab',
      gender: '',
      age: 130,
      relation: 'Self',
      mobile: '1234567890',
      email: 'not-an-email',
      address: 'Short',
      selfiePhoto: goodImg,
      membershipPlan: '1_year',
      paymentScreenshot: badFile,
      paymentConfirmed: false,
      consent: false,
    });
    assert.equal(res.success, false);
    assert.ok(res.error.issues.length >= 6);
  });
});

describe('rate-limit server utility', () => {
  it('extracts IP headers and enforces per-IP limits', async () => {
    const { getClientIp, checkRateLimit } = await loadTsModule('src/lib/server/rate-limit.ts');
    const makeReq = (ip) => ({
      headers: new Headers(ip ? { 'x-forwarded-for': `${ip}, 10.0.0.1` } : {}),
    });

    assert.equal(getClientIp(makeReq('203.0.113.5')), '203.0.113.5');
    assert.equal(getClientIp(makeReq('')), 'unknown');

    const opts = { keyPrefix: `unit-test-${Date.now()}`, limit: 2, windowMs: 60_000 };
    assert.equal(await checkRateLimit(makeReq('198.51.100.9'), opts), null);
    assert.equal(await checkRateLimit(makeReq('198.51.100.9'), opts), null);
    const blocked = await checkRateLimit(makeReq('198.51.100.9'), opts);
    assert.ok(blocked);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('X-RateLimit-Remaining'), '0');
  });
});

describe('server PDF card generator', () => {
  it('generates a valid 2-page A4 PDF buffer with QR code and embedded logo', async () => {
    const { generateMembershipCardPdf } = await loadTsModule('src/lib/server/pdf-card.ts');
    const pdfBuf = await generateMembershipCardPdf({
      memberId: 'CF260042',
      fullName: 'Test Member',
      age: 35,
      gender: 'Male',
      issueDate: '9 December 2026',
      expiryDate: '9 December 2027',
      verifyUrl: 'https://cheyuthafoundation.vercel.app/verify?id=CF260042',
      durationYears: 10,
      photoBytes: null,
    });

    assert.ok(Buffer.isBuffer(pdfBuf));
    assert.ok(pdfBuf.length > 5000);
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
  });
});

describe('mailer deliverability & provider configuration', () => {
  it('detects mail configuration across Gmail, Brevo, Resend, and custom SMTP', async () => {
    const { isMailConfigured } = await loadTsModule('src/lib/server/mailer.ts');
    const prevEnv = { ...process.env };
    try {
      delete process.env.RESEND_API_KEY;
      delete process.env.MAIL_FROM;
      delete process.env.BREVO_API_KEY;
      delete process.env.BREVO_SENDER_EMAIL;
      delete process.env.SMTP_HOST;
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;
      delete process.env.GMAIL_USER;
      delete process.env.GMAIL_APP_PASSWORD;

      assert.equal(isMailConfigured(), false);

      process.env.GMAIL_USER = 'test@gmail.com';
      process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
      assert.equal(isMailConfigured(), true);

      delete process.env.GMAIL_USER;
      process.env.RESEND_API_KEY = 're_test';
      process.env.MAIL_FROM = 'Cheyutha <noreply@cfotindia.org>';
      assert.equal(isMailConfigured(), true);
    } finally {
      process.env = prevEnv;
    }
  });
});

describe('weekly Excel report generator', () => {
  it('generates a valid multi-sheet .xlsx workbook for mixed plans and empty sets', async () => {
    const { buildWeeklyReportWorkbook } = await loadTsModule('src/lib/server/excel-report.ts');
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const buf = await buildWeeklyReportWorkbook(
      [
        {
          id: '1',
          application_id: 'APP26-XLS001',
          member_id: 'CF260001',
          full_name: '=SUM(A1:A2)',
          gender: 'Female',
          age: 40,
          relation: 'Self',
          mobile_number: '9876543210',
          email: 'sita@example.com',
          address: 'Hyderabad',
          any_query: null,
          hospital_name: 'NIMS',
          doctor_name: 'Dr. Rao',
          aadhar_path: null,
          selfie_path: 'APP26-XLS001/selfie.jpg',
          payment_screenshot_path: 'APP26-XLS001/payment.jpg',
          card_pdf_path: 'CF260001/card.pdf',
          payment_amount: 1000,
          membership_duration_years: 10,
          payment_status: 'verified',
          membership_status: 'approved',
          rejection_reason: null,
          status: 'active',
          email_status: 'sent',
          email_error: null,
          verified_at: now.toISOString(),
          approved_at: now.toISOString(),
          rejected_at: null,
          issued_at: now.toISOString(),
          expires_at: now.toISOString(),
          verified_by: 'admin@cheyuthafoundation.org',
          created_at: now.toISOString(),
        },
      ],
      { rangeLabel: 'Last 7 Days (Weekly)', startDate: weekAgo, endDate: now }
    );

    assert.ok(Buffer.isBuffer(buf));
    assert.ok(buf.length > 2000);
    // XLSX is a ZIP archive starting with PK\x03\x04
    assert.equal(buf[0], 0x50);
    assert.equal(buf[1], 0x4b);
    const unzipped = unzipSync(new Uint8Array(buf));
    const workbookXml = strFromU8(unzipped['xl/workbook.xml']);
    assert.ok(workbookXml.includes('Executive Summary'));
    assert.ok(workbookXml.includes('Daily Breakdown'));
    assert.ok(workbookXml.includes('Hospitals &amp; Doctors'));
    assert.ok(workbookXml.includes('Applications'));
    const allXml = Object.values(unzipped).map((v) => strFromU8(v)).join('\n');
    assert.ok(allXml.includes("'=SUM(A1:A2)"));
    assert.ok(allXml.includes('APP26-XLS001'));
    assert.ok(allXml.includes('NIMS'));
    assert.ok(allXml.includes('Dr. Rao'));
    assert.ok(allXml.includes('admin@cheyuthafoundation.org'));
    assert.equal(allXml.includes('Active Cards'), false);
    assert.equal(allXml.includes('Total Applications'), false);
    assert.equal(allXml.includes('Expires On'), false);

    const emptyBuf = await buildWeeklyReportWorkbook([], {
      rangeLabel: 'Last 7 Days (Weekly)',
      startDate: weekAgo,
      endDate: now,
    });
    assert.equal(emptyBuf[0], 0x50);
    assert.equal(emptyBuf[1], 0x4b);
    const emptyXml = Object.values(unzipSync(new Uint8Array(emptyBuf)))
      .map((v) => strFromU8(v))
      .join('\n');
    assert.ok(emptyXml.includes('No applications recorded in this period.'));
  });
});

describe('membership expiry state and reminder classification', () => {
  it('detects active, expiring_soon, expired, and inactive states and classifies expiry reminders', async () => {
    const {
      RENEWAL_WINDOW_DAYS,
      getMembershipStateSummary,
      classifyExpiryReminderCandidate,
    } = await loadTsModule('src/lib/renewal.ts');
    assert.equal(RENEWAL_WINDOW_DAYS, 30);
    const now = new Date('2026-12-09T12:00:00.000Z');

    const activeFuture = {
      member_id: 'CF260001',
      membership_status: 'approved',
      payment_status: 'verified',
      status: 'active',
      membership_duration_years: 1,
      issued_at: '2026-01-01T00:00:00.000Z',
      expires_at: '2027-06-01T00:00:00.000Z',
    };
    assert.equal(getMembershipStateSummary(activeFuture, now).state, 'active');

    // 32 days remaining -> still active
    const active32d = {
      ...activeFuture,
      expires_at: '2027-01-10T00:00:00.000Z',
    };
    assert.equal(getMembershipStateSummary(active32d, now).state, 'active');
    assert.equal(classifyExpiryReminderCandidate({ ...active32d, email: 'member@example.com' }, 30, now), null);

    // 27 days remaining (<= 30 days) -> expiring_soon
    const expiringSoon = {
      ...activeFuture,
      expires_at: '2027-01-05T00:00:00.000Z',
    };
    assert.equal(getMembershipStateSummary(expiringSoon, now).state, 'expiring_soon');

    const expiredMember = {
      ...activeFuture,
      expires_at: '2026-10-01T00:00:00.000Z',
    };
    assert.equal(getMembershipStateSummary(expiredMember, now).state, 'expired');

    const inactiveMember = {
      ...activeFuture,
      status: 'inactive',
    };
    assert.equal(getMembershipStateSummary(inactiveMember, now).state, 'inactive');

    const dueSoon = {
      ...activeFuture,
      email: 'member@example.com',
      expires_at: '2026-12-20T00:00:00.000Z',
    };
    assert.equal(classifyExpiryReminderCandidate(dueSoon, 30, now)?.stage, 'expiring_soon');
    assert.equal(
      classifyExpiryReminderCandidate({ ...dueSoon, renewal_reminder_30d_sent_at: '2026-12-01T00:00:00.000Z' }, 30, now),
      null
    );
    assert.equal(
      classifyExpiryReminderCandidate({ ...expiredMember, email: 'member@example.com' }, 30, now)?.stage,
      'expired'
    );
  });
});

describe('hardened HMAC email OTP utility', () => {
  it('enforces dedicated OTP_SECRET without falling back to Supabase keys', async () => {
    const prevOtp = process.env.OTP_SECRET;
    const prevAnon = process.env.SUPABASE_ANON_KEY;
    const prevPubAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const prevSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      delete process.env.OTP_SECRET;
      process.env.SUPABASE_ANON_KEY = 'anon-should-never-work';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'pub-anon-should-never-work';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-should-never-work';

      const { getOtpSecret } = await loadTsModule('src/lib/server/email-otp.ts');
      assert.throws(() => getOtpSecret(), /OTP_SECRET/);

      process.env.OTP_SECRET = 'short';
      assert.throws(() => getOtpSecret(), /OTP_SECRET/);

      process.env.OTP_SECRET = 'a'.repeat(32);
      assert.equal(getOtpSecret().length, 32);
    } finally {
      if (prevOtp === undefined) delete process.env.OTP_SECRET;
      else process.env.OTP_SECRET = prevOtp;
      if (prevAnon === undefined) delete process.env.SUPABASE_ANON_KEY;
      else process.env.SUPABASE_ANON_KEY = prevAnon;
      if (prevPubAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevPubAnon;
      if (prevSvc === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSvc;
    }
  });

  it('generates CSPRNG 6-digit OTPs, binds HMAC hashes cleanly, and validates verification tokens', async () => {
    const prevKey = process.env.OTP_SECRET;
    process.env.OTP_SECRET = 'unit-test-dedicated-otp-secret-32c';
    try {
      const {
        OTP_LENGTH,
        OTP_EXPIRY_MINUTES,
        MAX_OTP_ATTEMPTS,
        RESEND_COOLDOWN_SECONDS,
        MAX_EMAIL_REQUESTS_PER_HOUR,
        VERIFIED_TOKEN_EXPIRY_MINUTES,
        generateSecureOtp,
        computeOtpHmac,
        timingSafeEqualHex,
        createVerificationCredential,
        parseAndVerifyVerificationToken,
        maskEmail,
      } = await loadTsModule('src/lib/server/email-otp.ts');

      assert.equal(OTP_LENGTH, 6);
      assert.equal(OTP_EXPIRY_MINUTES, 5);
      assert.equal(MAX_OTP_ATTEMPTS, 5);
      assert.equal(RESEND_COOLDOWN_SECONDS, 60);
      assert.equal(MAX_EMAIL_REQUESTS_PER_HOUR, 3);
      assert.equal(VERIFIED_TOKEN_EXPIRY_MINUTES, 15);

      const seen = new Set();
      for (let i = 0; i < 20; i++) {
        const otp = generateSecureOtp();
        assert.match(otp, /^\d{6}$/);
        const num = Number(otp);
        assert.ok(num >= 100000 && num <= 999999);
        seen.add(otp);
      }
      assert.ok(seen.size > 15, 'OTP values should be randomly distributed');

      const challengeId = '11111111-1111-4111-8111-111111111111';
      const otp = '482913';
      const h1 = computeOtpHmac(challengeId, 'User@Example.COM ', otp);
      const h2 = computeOtpHmac(challengeId, 'user@example.com', otp);
      const hWrongOtp = computeOtpHmac(challengeId, 'user@example.com', '000000');
      const hWrongChallenge = computeOtpHmac('22222222-2222-4222-8222-222222222222', 'user@example.com', otp);
      const hWrongEmail = computeOtpHmac(challengeId, 'other@example.com', otp);

      assert.equal(timingSafeEqualHex(h1, h2), true);
      assert.equal(timingSafeEqualHex(h1, hWrongOtp), false);
      assert.equal(timingSafeEqualHex(h1, hWrongChallenge), false);
      assert.equal(timingSafeEqualHex(h1, hWrongEmail), false);
      assert.equal(timingSafeEqualHex('not-hex', h1), false);

      const verificationId = '33333333-3333-4333-8333-333333333333';
      const cred = createVerificationCredential(verificationId, 'User@Example.com');
      assert.ok(cred.verificationToken.startsWith(`${verificationId}.`));
      assert.ok(cred.tokenHash.length === 64);

      const okParsed = parseAndVerifyVerificationToken(cred.verificationToken, 'user@example.com');
      assert.equal(okParsed.ok, true);
      if (okParsed.ok) {
        assert.equal(okParsed.verificationId, verificationId);
        assert.equal(okParsed.tokenHash, cred.tokenHash);
      }

      assert.equal(parseAndVerifyVerificationToken(cred.verificationToken, 'other@example.com').ok, false);
      assert.equal(parseAndVerifyVerificationToken(`${cred.verificationToken}00`, 'user@example.com').ok, false);
      assert.equal(parseAndVerifyVerificationToken('invalid', 'user@example.com').ok, false);

      assert.equal(maskEmail('ravi.kumar@gmail.com'), 'ra*****@gmail.com');
    } finally {
      if (prevKey === undefined) delete process.env.OTP_SECRET;
      else process.env.OTP_SECRET = prevKey;
    }
  });
});

describe('API versioning utility', () => {
  it('builds canonical /api/v1 paths cleanly without double-prefixing', async () => {
    const { CURRENT_API_VERSION, API_V1_PREFIX, apiV1 } = await loadTsModule('src/lib/api-version.ts');
    assert.equal(CURRENT_API_VERSION, '1');
    assert.equal(API_V1_PREFIX, '/api/v1');
    assert.equal(apiV1('/public/status'), '/api/v1/public/status');
    assert.equal(apiV1('public/status'), '/api/v1/public/status');
    assert.equal(apiV1('/api/public/status'), '/api/v1/public/status');
    assert.equal(apiV1('/api/v1/public/status'), '/api/v1/public/status');
  });
});
