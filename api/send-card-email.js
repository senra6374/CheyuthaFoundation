/**
 * Vercel Serverless Function: /api/send-card-email
 * Verifies the member record in Supabase, downloads the generated PDF from
 * Supabase Storage, and emails it as a PDF attachment via Gmail SMTP (Nodemailer).
 *
 * Required Vercel Environment Variables:
 *   GMAIL_USER          - Client Gmail address (e.g. cheyuthafoundation@gmail.com)
 *   GMAIL_APP_PASSWORD  - 16-character Google App Password (with 2FA enabled)
 *   SUPABASE_URL        - Supabase project URL
 *   SUPABASE_ANON_KEY   - Supabase anon/publishable key (or set SUPABASE_SERVICE_ROLE_KEY)
 * Optional Vercel Environment Variables:
 *   GMAIL_SENDER_NAME   - Display name (default: "Cheyutha Foundation")
 *   ALLOWED_ORIGINS     - Comma-separated allowed origins (e.g. https://senra6374.github.io)
 */

const nodemailer = require('nodemailer');

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAllowedOrigin(origin) {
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
      host.endsWith('.github.io') ||
      host.endsWith('.vercel.app') ||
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

function setCorsHeaders(req, res) {
  const origin = req.headers && req.headers.origin;
  const allowedOrigin = getAllowedOrigin(origin);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isAllowedPdfUrl(rawUrl, expectedPath, supabaseHost) {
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

async function fetchRegisteredMember(memberId, supabaseUrl, supabaseKey) {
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
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

module.exports = async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end('ok');
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  // Reject browser cross-origin calls from unauthorized domains
  const reqOrigin = req.headers && req.headers.origin;
  if (reqOrigin && !getAllowedOrigin(reqOrigin)) {
    return res.status(403).json({ ok: false, error: 'Origin not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim();
    const memberId = String(body.memberId || '').trim();
    const cardDownloadUrl = String(body.cardDownloadUrl || '').trim();

    if (!fullName || !email || !memberId || !cardDownloadUrl) {
      return res.status(400).json({
        ok: false,
        error: 'Missing required fields: fullName, email, memberId, cardDownloadUrl',
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Invalid email address' });
    }

    const gmailUser = (process.env.GMAIL_USER || '').trim();
    const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
    const senderName = (process.env.GMAIL_SENDER_NAME || 'Cheyutha Foundation').trim();

    if (!gmailUser || !gmailAppPassword) {
      return res.status(500).json({
        ok: false,
        error: 'Server mail configuration missing (GMAIL_USER or GMAIL_APP_PASSWORD)',
      });
    }

    // Verify member exists in Supabase and email matches stored registration
    const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
    const supabaseKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
    ).trim();

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({
        ok: false,
        error: 'Server Supabase configuration missing (SUPABASE_URL or SUPABASE_ANON_KEY)',
      });
    }

    const supabaseHost = new URL(supabaseUrl).hostname;

    const member = await fetchRegisteredMember(memberId, supabaseUrl, supabaseKey);
    if (!member) {
      return res.status(403).json({ ok: false, error: 'Member record not found' });
    }

    if (String(member.email || '').trim().toLowerCase() !== email.toLowerCase()) {
      return res.status(403).json({ ok: false, error: 'Email does not match member record' });
    }

    if (!isAllowedPdfUrl(cardDownloadUrl, member.card_pdf_path, supabaseHost)) {
      return res.status(400).json({ ok: false, error: 'Invalid cardDownloadUrl' });
    }

    // Download the generated PDF from Supabase Storage
    const pdfRes = await fetch(cardDownloadUrl);
    if (!pdfRes.ok) {
      return res.status(502).json({
        ok: false,
        error: `Failed to fetch card PDF (${pdfRes.status})`,
      });
    }

    const contentType = pdfRes.headers.get('content-type') || '';
    if (contentType && !contentType.includes('pdf') && !contentType.includes('octet-stream')) {
      return res.status(400).json({ ok: false, error: 'Downloaded file is not a PDF' });
    }

    const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
    if (pdfBuffer.length === 0 || pdfBuffer.length > MAX_PDF_BYTES) {
      return res.status(400).json({ ok: false, error: 'Invalid PDF file size' });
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
      subject: `Your Cheyutha Foundation Health Card (${memberId})`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6; max-width: 600px;">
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
      `,
      attachments: [
        {
          filename: `${safeFileId}-health-card.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return res.status(200).json({
      ok: true,
      messageId: info.messageId || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ ok: false, error: message });
  }
};
