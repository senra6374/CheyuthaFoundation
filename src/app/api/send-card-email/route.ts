import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { escapeHtml } from '@/lib/utils/escapeHtml';
import { checkRateLimit } from '@/lib/server/rate-limit';

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

function getAllowedOrigin(origin: string | null): string | null {
  if (!origin) return null;

  const custom = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (custom.length > 0) {
    return custom.includes(origin) ? origin : null;
  }

  try {
    const parsed = new URL(origin);
    const host = parsed.hostname;
    if (
      host === 'senra6374.github.io' ||
      host === 'cheyuthafoundation.vercel.app' ||
      (host.startsWith('cheyutha-foundation') && host.endsWith('.vercel.app')) ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  const allowedOrigin = getAllowedOrigin(origin);
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Vary'] = 'Origin';
  }
  return headers;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isAllowedPdfUrl(
  rawUrl: string,
  expectedPath: string | null | undefined,
  supabaseHost: string
): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== supabaseHost) return false;
    if (!parsed.pathname.includes('/storage/v1/object/')) return false;
    if (expectedPath && !parsed.pathname.includes(expectedPath)) return false;
    return true;
  } catch {
    return false;
  }
}

interface MemberLookupRow {
  member_id: string;
  email: string;
  full_name: string;
  card_pdf_path: string | null;
}

async function fetchRegisteredMember(
  memberId: string,
  supabaseUrl: string,
  supabaseKey: string
): Promise<MemberLookupRow | null> {
  const queryUrl =
    `${supabaseUrl}/rest/v1/members` +
    `?member_id=eq.${encodeURIComponent(memberId)}` +
    `&select=member_id,email,full_name,card_pdf_path&limit=1`;

  const res = await fetch(queryUrl, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
    },
  });

  if (!res.ok) {
    throw new Error(`Supabase verification failed (${res.status})`);
  }

  const rows = (await res.json()) as MemberLookupRow[];
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get('origin');
  return new NextResponse('ok', {
    status: 200,
    headers: buildCorsHeaders(origin),
  });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  const corsHeaders = buildCorsHeaders(origin);

  if (origin && !getAllowedOrigin(origin)) {
    return NextResponse.json(
      { ok: false, error: 'Origin not allowed' },
      { status: 403, headers: corsHeaders }
    );
  }

  const rateLimited = await checkRateLimit(
    request,
    { keyPrefix: 'send-card-email', limit: 5, windowMs: 10 * 60 * 1000 },
    corsHeaders
  );
  if (rateLimited) return rateLimited;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim();
    const memberId = String(body.memberId || '').trim();
    const cardDownloadUrl = String(body.cardDownloadUrl || '').trim();

    if (!fullName || !email || !memberId || !cardDownloadUrl) {
      return NextResponse.json(
        { ok: false, error: 'Missing required fields: fullName, email, memberId, cardDownloadUrl' },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid email address' },
        { status: 400, headers: corsHeaders }
      );
    }

    const gmailUser = (process.env.GMAIL_USER || '').trim();
    const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
    const senderName = (process.env.GMAIL_SENDER_NAME || 'Cheyutha Foundation').trim();

    if (!gmailUser || !gmailAppPassword) {
      return NextResponse.json(
        { ok: false, error: 'Server mail configuration missing (GMAIL_USER or GMAIL_APP_PASSWORD)' },
        { status: 500, headers: corsHeaders }
      );
    }

    const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '')
      .trim()
      .replace(/\/$/, '');
    const supabaseKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
    ).trim();

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { ok: false, error: 'Server Supabase configuration missing (SUPABASE_URL or SUPABASE_ANON_KEY)' },
        { status: 500, headers: corsHeaders }
      );
    }

    const supabaseHost = new URL(supabaseUrl).hostname;
    const member = await fetchRegisteredMember(memberId, supabaseUrl, supabaseKey);

    if (!member) {
      return NextResponse.json(
        { ok: false, error: 'Member record not found' },
        { status: 403, headers: corsHeaders }
      );
    }

    if (String(member.email || '').trim().toLowerCase() !== email.toLowerCase()) {
      return NextResponse.json(
        { ok: false, error: 'Email does not match member record' },
        { status: 403, headers: corsHeaders }
      );
    }

    if (!isAllowedPdfUrl(cardDownloadUrl, member.card_pdf_path, supabaseHost)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid cardDownloadUrl' },
        { status: 400, headers: corsHeaders }
      );
    }

    const pdfRes = await fetch(cardDownloadUrl);
    if (!pdfRes.ok) {
      return NextResponse.json(
        { ok: false, error: `Failed to fetch card PDF (${pdfRes.status})` },
        { status: 502, headers: corsHeaders }
      );
    }

    const contentType = pdfRes.headers.get('content-type') || '';
    if (contentType && !contentType.includes('pdf') && !contentType.includes('octet-stream')) {
      return NextResponse.json(
        { ok: false, error: 'Downloaded file is not a PDF' },
        { status: 400, headers: corsHeaders }
      );
    }

    const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
    if (pdfBuffer.length === 0 || pdfBuffer.length > MAX_PDF_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'Invalid PDF file size' },
        { status: 400, headers: corsHeaders }
      );
    }

    const safeFileId = memberId.replace(/[^A-Za-z0-9_-]/g, '') || 'member';
    const safeName = escapeHtml(fullName);
    const safeMemberId = escapeHtml(memberId);
    const safeUrl = escapeHtml(cardDownloadUrl);

    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: gmailUser,
        pass: gmailAppPassword,
      },
    });

    const info = await transporter.sendMail({
      from: `"${senderName.replace(/"/g, '')}" <${gmailUser}>`,
      to: email,
      replyTo: gmailUser,
      subject: `Your Cheyutha Foundation Health Card (${memberId})`,
      text: [
        'Cheyutha Foundation',
        '',
        `Dear ${fullName},`,
        '',
        `Your Membership Health Card (${memberId}) is ready and attached to this email as a PDF.`,
        `Download link: ${cardDownloadUrl}`,
        '',
        'Helpline: 8328605200 | www.cfotindia.org',
      ].join('\n'),
      html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6;">
  <div style="max-width: 600px; margin: 0 auto;">
    <h2 style="color: #1a3561; margin-bottom: 8px;">Cheyutha Foundation</h2>
    <p>Dear ${safeName},</p>
    <p>Your Membership Health Card (<strong>${safeMemberId}</strong>) is ready and attached to this email as a PDF.</p>
    <p>
      You can also download it anytime using this link:<br />
      <a href="${safeUrl}" style="color: #2563eb; font-weight: bold;">Download Your Health Card (PDF)</a>
    </p>
    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
    <p style="font-size: 13px; color: #6b7280;">
      Helpline: 8328605200 | www.cfotindia.org
    </p>
  </div>
</body>
</html>`,
      attachments: [
        {
          filename: `${safeFileId}-health-card.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return NextResponse.json(
      { ok: true, messageId: info.messageId || null },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: corsHeaders }
    );
  }
}
