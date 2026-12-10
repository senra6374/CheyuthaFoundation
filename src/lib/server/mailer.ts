import nodemailer from 'nodemailer';
import { escapeHtml } from '@/lib/utils/escapeHtml';

interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

interface MailPayload {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
  attachments?: MailAttachment[];
}

type MailProvider =
  | { kind: 'resend'; apiKey: string; from: string; replyTo?: string }
  | { kind: 'brevo'; apiKey: string; senderEmail: string; senderName: string; replyTo?: string }
  | {
      kind: 'smtp';
      host: string;
      port: number;
      secure: boolean;
      user: string;
      pass: string;
      from: string;
      replyTo?: string;
    }
  | {
      kind: 'gmail';
      user: string;
      pass: string;
      senderName: string;
      replyTo?: string;
    };

function resolveMailProvider(): MailProvider | null {
  const replyTo = (process.env.MAIL_REPLY_TO || '').trim() || undefined;
  const senderName = (
    process.env.GMAIL_SENDER_NAME ||
    process.env.MAIL_SENDER_NAME ||
    'Cheyutha Foundation'
  ).trim();

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const mailFrom = (process.env.MAIL_FROM || '').trim();
  if (resendKey && mailFrom) {
    return { kind: 'resend', apiKey: resendKey, from: mailFrom, replyTo };
  }

  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const brevoSender = (process.env.BREVO_SENDER_EMAIL || '').trim();
  if (brevoKey && brevoSender) {
    return {
      kind: 'brevo',
      apiKey: brevoKey,
      senderEmail: brevoSender,
      senderName,
      replyTo,
    };
  }

  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  if (smtpHost && smtpUser && smtpPass) {
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
    const from = mailFrom || `"${senderName.replace(/"/g, '')}" <${smtpUser}>`;
    return { kind: 'smtp', host: smtpHost, port, secure, user: smtpUser, pass: smtpPass, from, replyTo };
  }

  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  if (gmailUser && gmailAppPassword) {
    return {
      kind: 'gmail',
      user: gmailUser,
      pass: gmailAppPassword,
      senderName,
      replyTo: replyTo || gmailUser,
    };
  }

  return null;
}

export function isMailConfigured(): boolean {
  return resolveMailProvider() !== null;
}

function wrapEmailHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin: 0; padding: 16px; background-color: #f7f9fa; font-family: Arial, Helvetica, sans-serif; color: #102027; line-height: 1.6;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8ec; border-radius: 10px; padding: 24px;">
    <h2 style="color: #0b4f5c; margin: 0 0 14px 0; font-size: 20px;">Cheyutha Foundation for Organ Transplants</h2>
    ${bodyHtml}
    <hr style="border: none; border-top: 1px solid #e2e8ec; margin: 22px 0 14px 0;" />
    <p style="font-size: 12.5px; color: #56667a; margin: 0;">
      Cheyutha Foundation for Organ Transplants &bull; Hyderabad<br />
      Helpline: 8328605200 (WhatsApp Support Available) &bull; www.cfotindia.org
    </p>
  </div>
</body>
</html>`;
}

async function dispatchMail(payload: MailPayload): Promise<string | null> {
  const provider = resolveMailProvider();
  if (!provider) {
    throw new Error(
      'Server mail configuration missing (configure RESEND_API_KEY + MAIL_FROM, BREVO_API_KEY + BREVO_SENDER_EMAIL, SMTP_*, or GMAIL_USER + GMAIL_APP_PASSWORD)'
    );
  }

  if (provider.kind === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: provider.from,
        to: [payload.to],
        reply_to: provider.replyTo,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        attachments: payload.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content.toString('base64'),
        })),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      throw new Error(data.message || `Resend API failed (${res.status})`);
    }
    return data.id || null;
  }

  if (provider.kind === 'brevo') {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': provider.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: provider.senderName, email: provider.senderEmail },
        to: [{ email: payload.to, name: payload.toName || payload.to }],
        ...(provider.replyTo ? { replyTo: { email: provider.replyTo } } : {}),
        subject: payload.subject,
        htmlContent: payload.html,
        textContent: payload.text,
        ...(payload.attachments && payload.attachments.length > 0
          ? {
              attachment: payload.attachments.map((a) => ({
                name: a.filename,
                content: a.content.toString('base64'),
              })),
            }
          : {}),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!res.ok) {
      throw new Error(data.message || `Brevo API failed (${res.status})`);
    }
    return data.messageId || null;
  }

  if (provider.kind === 'smtp') {
    const transporter = nodemailer.createTransport({
      host: provider.host,
      port: provider.port,
      secure: provider.secure,
      auth: { user: provider.user, pass: provider.pass },
    });
    const info = await transporter.sendMail({
      from: provider.from,
      to: payload.to,
      ...(provider.replyTo ? { replyTo: provider.replyTo } : {}),
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      attachments: payload.attachments,
    });
    return info.messageId || null;
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: provider.user,
      pass: provider.pass,
    },
  });

  const info = await transporter.sendMail({
    from: `"${provider.senderName.replace(/"/g, '')}" <${provider.user}>`,
    to: payload.to,
    ...(provider.replyTo ? { replyTo: provider.replyTo } : {}),
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
    attachments: payload.attachments,
  });

  return info.messageId || null;
}

export async function sendApplicationReceivedEmail(params: {
  fullName: string;
  email: string;
  applicationId: string;
  statusUrl: string;
  paymentAmount?: number;
  durationYears?: number;
}): Promise<string | null> {
  const safeName = escapeHtml(params.fullName);
  const safeAppId = escapeHtml(params.applicationId);
  const safeStatusUrl = escapeHtml(params.statusUrl);
  const amount = params.paymentAmount === 1000 ? 1000 : 250;
  const years = params.durationYears === 10 ? 10 : 1;
  const durationLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
  const formattedAmount = amount.toLocaleString('en-IN');
  const subject = `Membership Application Received (${params.applicationId}) – Payment Under Review`;

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>Your membership registration has been <strong>received successfully</strong>. Our team will verify your ₹${formattedAmount} UPI payment screenshot shortly.</p>
    <div style="background: #ebf4f5; border: 1px solid #c6dfe3; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
      <p style="margin: 4px 0;"><strong>Application Reference ID:</strong> ${safeAppId}</p>
      <p style="margin: 4px 0;"><strong>Applicant Name:</strong> ${safeName}</p>
      <p style="margin: 4px 0;"><strong>Membership Fee:</strong> ₹${formattedAmount}</p>
      <p style="margin: 4px 0;"><strong>Membership Duration:</strong> ${durationLabel}</p>
      <p style="margin: 4px 0;"><strong>Payment Status:</strong> Under Review</p>
    </div>
    <p>Once verified, your official Membership Health Card PDF will be emailed to you.</p>
    <p>
      Track your application status anytime:<br />
      <a href="${safeStatusUrl}" style="color: #0e6b7d; font-weight: bold;">${safeStatusUrl}</a>
    </p>`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${params.fullName},`,
    '',
    `Your membership registration has been received successfully. Our team will verify your Rs. ${formattedAmount} UPI payment screenshot shortly.`,
    '',
    `Application Reference ID: ${params.applicationId}`,
    `Applicant Name: ${params.fullName}`,
    `Membership Fee: Rs. ${formattedAmount}`,
    `Membership Duration: ${durationLabel}`,
    'Payment Status: Under Review',
    '',
    'Once verified, your official Membership Health Card PDF will be emailed to you.',
    `Track your application status: ${params.statusUrl}`,
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: params.fullName,
    subject,
    html,
    text,
  });
}

export async function sendPaymentApprovedCardEmail(params: {
  fullName: string;
  email: string;
  memberId: string;
  applicationId: string;
  issueDate: string;
  expiryDate: string;
  pdfBuffer: Buffer;
  statusUrl?: string;
  paymentAmount?: number;
  durationYears?: number;
}): Promise<string | null> {
  const safeName = escapeHtml(params.fullName);
  const safeMemberId = escapeHtml(params.memberId);
  const safeAppId = escapeHtml(params.applicationId);
  const safeIssue = escapeHtml(params.issueDate);
  const safeExpiry = escapeHtml(params.expiryDate);
  const safeFileId = params.memberId.replace(/[^A-Za-z0-9_-]/g, '') || 'member';
  const amount = params.paymentAmount === 1000 ? 1000 : 250;
  const years = params.durationYears === 10 ? 10 : 1;
  const durationLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
  const formattedAmount = amount.toLocaleString('en-IN');
  const subject = `Membership Approved – Cheyutha Foundation Health Card (${params.memberId})`;

  const portalBlock = params.statusUrl
    ? `<p>You can also check your membership status and download your card anytime on our portal:<br />
       <a href="${escapeHtml(params.statusUrl)}" style="color: #0e6b7d; font-weight: bold;">${escapeHtml(params.statusUrl)}</a></p>`
    : '';

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>Your ₹${formattedAmount} membership payment has been <strong>verified</strong> and your Cheyutha Foundation membership is now <strong>approved</strong>.</p>
    <div style="background: #ecfdf3; border: 1px solid #a7f3d0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
      <p style="margin: 4px 0;"><strong>Official Membership ID:</strong> ${safeMemberId}</p>
      <p style="margin: 4px 0;"><strong>Application Reference:</strong> ${safeAppId}</p>
      <p style="margin: 4px 0;"><strong>Issue Date:</strong> ${safeIssue}</p>
      <p style="margin: 4px 0;"><strong>Valid Until:</strong> ${safeExpiry} (${durationLabel})</p>
    </div>
    <p>Your official Membership Health Card is attached to this email as a PDF file (${safeFileId}-health-card.pdf).</p>
    ${portalBlock}`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${params.fullName},`,
    '',
    `Your Rs. ${formattedAmount} membership payment has been verified and your Cheyutha Foundation membership is now approved.`,
    '',
    `Official Membership ID: ${params.memberId}`,
    `Application Reference: ${params.applicationId}`,
    `Issue Date: ${params.issueDate}`,
    `Valid Until: ${params.expiryDate} (${durationLabel})`,
    '',
    `Your official Membership Health Card PDF is attached (${safeFileId}-health-card.pdf).`,
    ...(params.statusUrl ? [`Check status / download anytime: ${params.statusUrl}`] : []),
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: params.fullName,
    subject,
    html,
    text,
    attachments: [
      {
        filename: `${safeFileId}-health-card.pdf`,
        content: params.pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });
}

export async function sendPaymentRejectedEmail(params: {
  fullName: string;
  email: string;
  applicationId: string;
  rejectionReason: string;
  resubmitUrl: string;
  paymentAmount?: number;
}): Promise<string | null> {
  const safeName = escapeHtml(params.fullName);
  const safeAppId = escapeHtml(params.applicationId);
  const safeReason = escapeHtml(params.rejectionReason);
  const safeUrl = escapeHtml(params.resubmitUrl);
  const amount = params.paymentAmount === 1000 ? 1000 : 250;
  const formattedAmount = amount.toLocaleString('en-IN');
  const subject = `Payment Verification Update – Application ${params.applicationId}`;

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>We could not verify the payment screenshot submitted for your membership application (<strong>${safeAppId}</strong>).</p>
    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 14px 16px; margin: 16px 0; color: #991b1b;">
      <p style="margin: 0 0 6px 0;"><strong>Reason:</strong></p>
      <p style="margin: 0;">${safeReason}</p>
    </div>
    <p>Please upload a clear screenshot of your ₹${formattedAmount} UPI payment (showing the transaction ID/UTR and status) using your application status page:</p>
    <p>
      <a href="${safeUrl}" style="color: #0e6b7d; font-weight: bold;">${safeUrl}</a>
    </p>`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${params.fullName},`,
    '',
    `We could not verify the payment screenshot submitted for your membership application (${params.applicationId}).`,
    `Reason: ${params.rejectionReason}`,
    '',
    `Please upload a clear screenshot of your Rs. ${formattedAmount} UPI payment (showing the transaction ID/UTR and status) here:`,
    params.resubmitUrl,
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: params.fullName,
    subject,
    html,
    text,
  });
}

export async function sendRenewalReceivedEmail(params: {
  fullName: string;
  email: string;
  memberId: string;
  statusUrl: string;
  paymentAmount?: number;
  durationYears?: number;
}): Promise<string | null> {
  const safeName = escapeHtml(params.fullName);
  const safeMemberId = escapeHtml(params.memberId);
  const safeStatusUrl = escapeHtml(params.statusUrl);
  const amount = params.paymentAmount === 1000 ? 1000 : 250;
  const years = params.durationYears === 10 ? 10 : 1;
  const durationLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
  const formattedAmount = amount.toLocaleString('en-IN');
  const subject = `Membership Renewal Request Received (${params.memberId}) – Payment Under Review`;

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>We have received your <strong>membership renewal request</strong> and ₹${formattedAmount} UPI payment screenshot for Membership ID <strong>${safeMemberId}</strong>.</p>
    <div style="background: #ebf4f5; border: 1px solid #c6dfe3; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
      <p style="margin: 4px 0;"><strong>Membership ID:</strong> ${safeMemberId}</p>
      <p style="margin: 4px 0;"><strong>Renewal Plan:</strong> ${durationLabel} (₹${formattedAmount})</p>
      <p style="margin: 4px 0;"><strong>Renewal Payment Status:</strong> Under Review</p>
    </div>
    <p>Once verified by our team, your renewed Health Card PDF with updated validity will be emailed to you.</p>
    <p>
      Track your renewal status anytime:<br />
      <a href="${safeStatusUrl}" style="color: #0e6b7d; font-weight: bold;">${safeStatusUrl}</a>
    </p>`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${params.fullName},`,
    '',
    `We have received your membership renewal request and Rs. ${formattedAmount} UPI payment screenshot for Membership ID ${params.memberId}.`,
    `Renewal Plan: ${durationLabel} (Rs. ${formattedAmount})`,
    'Renewal Payment Status: Under Review',
    '',
    'Once verified, your renewed Health Card PDF with updated validity will be emailed to you.',
    `Track your renewal status: ${params.statusUrl}`,
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: params.fullName,
    subject,
    html,
    text,
  });
}

export async function sendMembershipRenewedCardEmail(params: {
  fullName: string;
  email: string;
  memberId: string;
  applicationId: string;
  issueDate: string;
  expiryDate: string;
  pdfBuffer: Buffer;
  statusUrl?: string;
  paymentAmount?: number;
  durationYears?: number;
}): Promise<string | null> {
  const safeName = escapeHtml(params.fullName);
  const safeMemberId = escapeHtml(params.memberId);
  const safeIssue = escapeHtml(params.issueDate);
  const safeExpiry = escapeHtml(params.expiryDate);
  const safeFileId = params.memberId.replace(/[^A-Za-z0-9_-]/g, '') || 'member';
  const amount = params.paymentAmount === 1000 ? 1000 : 250;
  const years = params.durationYears === 10 ? 10 : 1;
  const durationLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
  const formattedAmount = amount.toLocaleString('en-IN');
  const subject = `Membership Renewed – Cheyutha Foundation Health Card (${params.memberId})`;

  const portalBlock = params.statusUrl
    ? `<p>You can view your active membership status and download your updated card anytime:<br />
       <a href="${escapeHtml(params.statusUrl)}" style="color: #0e6b7d; font-weight: bold;">${escapeHtml(params.statusUrl)}</a></p>`
    : '';

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>Your Cheyutha Foundation membership (<strong>${safeMemberId}</strong>) has been <strong>renewed and activated</strong> (${durationLabel}, ₹${formattedAmount}).</p>
    <div style="background: #ecfdf3; border: 1px solid #a7f3d0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
      <p style="margin: 4px 0;"><strong>Official Membership ID:</strong> ${safeMemberId}</p>
      <p style="margin: 4px 0;"><strong>Membership Status:</strong> Active</p>
      <p style="margin: 4px 0;"><strong>Renewed Issue Date:</strong> ${safeIssue}</p>
      <p style="margin: 4px 0;"><strong>New Valid Until:</strong> ${safeExpiry} (${durationLabel})</p>
    </div>
    <p>Your updated Membership Health Card PDF is attached (${safeFileId}-health-card.pdf).</p>
    ${portalBlock}`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${params.fullName},`,
    '',
    `Your Cheyutha Foundation membership (${params.memberId}) has been renewed and activated (${durationLabel}, Rs. ${formattedAmount}).`,
    `Official Membership ID: ${params.memberId}`,
    'Membership Status: Active',
    `Renewed Issue Date: ${params.issueDate}`,
    `New Valid Until: ${params.expiryDate} (${durationLabel})`,
    '',
    `Your updated Membership Health Card PDF is attached (${safeFileId}-health-card.pdf).`,
    ...(params.statusUrl ? [`Check status / download anytime: ${params.statusUrl}`] : []),
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: params.fullName,
    subject,
    html,
    text,
    attachments: [
      {
        filename: `${safeFileId}-health-card.pdf`,
        content: params.pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });
}

export async function sendRenewalRejectedEmail(params: {
  fullName: string;
  email: string;
  memberId: string;
  rejectionReason: string;
  resubmitUrl: string;
  paymentAmount?: number;
}): Promise<string | null> {
  const safeName = escapeHtml(params.fullName);
  const safeMemberId = escapeHtml(params.memberId);
  const safeReason = escapeHtml(params.rejectionReason);
  const safeUrl = escapeHtml(params.resubmitUrl);
  const amount = params.paymentAmount === 1000 ? 1000 : 250;
  const formattedAmount = amount.toLocaleString('en-IN');
  const subject = `Renewal Payment Update – Member ${params.memberId}`;

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>We could not verify the UPI payment screenshot submitted for renewing Membership ID <strong>${safeMemberId}</strong>.</p>
    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 14px 16px; margin: 16px 0; color: #991b1b;">
      <p style="margin: 0 0 6px 0;"><strong>Reason:</strong></p>
      <p style="margin: 0;">${safeReason}</p>
    </div>
    <p>Please upload a clear screenshot of your ₹${formattedAmount} UPI renewal payment using your membership status page:</p>
    <p>
      <a href="${safeUrl}" style="color: #0e6b7d; font-weight: bold;">${safeUrl}</a>
    </p>`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${params.fullName},`,
    '',
    `We could not verify the UPI payment screenshot submitted for renewing Membership ID ${params.memberId}.`,
    `Reason: ${params.rejectionReason}`,
    '',
    `Please upload a clear screenshot of your Rs. ${formattedAmount} UPI renewal payment here:`,
    params.resubmitUrl,
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: params.fullName,
    subject,
    html,
    text,
  });
}

export async function sendEmailOtpCodeEmail(params: {
  email: string;
  fullName?: string;
  otp: string;
  expiresMinutes?: number;
}): Promise<string | null> {
  const name = (params.fullName || '').trim() || 'Applicant';
  const safeName = escapeHtml(name);
  const safeOtp = escapeHtml(params.otp);
  const mins = params.expiresMinutes ?? 5;
  const subject = 'Verify Your Email - Cheyutha Foundation';

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>This one-time verification code was requested for your <strong>Cheyutha Foundation</strong> membership registration.</p>
    <div style="background: #ebf4f5; border: 1px solid #c6dfe3; border-radius: 10px; padding: 20px 16px; margin: 18px 0; text-align: center;">
      <div style="font-size: 11.5px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.1em; color: #3e505b; margin-bottom: 8px;">
        Your 6-Digit Verification Code
      </div>
      <div style="font-family: 'Courier New', Courier, monospace; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #0b4f5c; line-height: 1.2;">
        ${safeOtp}
      </div>
      <div style="font-size: 12.5px; color: #0e6b7d; font-weight: bold; margin-top: 10px;">
        Expires in ${mins} minutes
      </div>
    </div>
    <p style="font-size: 13.5px; color: #3e505b; margin: 12px 0;">
      <strong>Security notice:</strong> Never share this verification code with anyone. Cheyutha Foundation staff will never ask you for your OTP by phone or message.
    </p>
    <p style="font-size: 12.5px; color: #56667a; margin: 0;">
      If you did not request this registration code, you can safely ignore this email.
    </p>`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${name},`,
    '',
    'This verification code was requested for your Cheyutha Foundation membership registration.',
    '',
    `Your 6-digit verification code: ${params.otp}`,
    `Validity: ${mins} minutes`,
    '',
    'Security notice: Do not share this OTP with anyone. Cheyutha Foundation staff will never ask you for this code.',
    'If you did not request this code, you can safely ignore this email.',
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: name,
    subject,
    html,
    text,
  });
}

export async function sendRenewalReminderEmail(params: {
  fullName: string;
  email: string;
  memberId: string;
  expiryDate: string;
  renewUrl: string;
  stage: 'expiring_soon' | 'expired';
  daysRemaining?: number | null;
}): Promise<string | null> {
  const safeName = escapeHtml(params.fullName);
  const safeMemberId = escapeHtml(params.memberId);
  const safeExpiry = escapeHtml(params.expiryDate);
  const safeRenewUrl = escapeHtml(params.renewUrl);
  const isExpired = params.stage === 'expired';
  const daysLeft = Math.max(0, Number(params.daysRemaining ?? 0));

  const subject = isExpired
    ? `Membership Expired – Renew Your Health Card (${params.memberId})`
    : `Membership Renewal Reminder – Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (${params.memberId})`;

  const bannerColors = isExpired
    ? 'background: #fef2f2; border: 1px solid #fecaca; color: #991b1b;'
    : 'background: #fffbeb; border: 1px solid #fde68a; color: #92400e;';

  const headlineMsg = isExpired
    ? `Your Cheyutha Foundation membership card (<strong>${safeMemberId}</strong>) expired on <strong>${safeExpiry}</strong>.`
    : `Your Cheyutha Foundation membership card (<strong>${safeMemberId}</strong>) is scheduled to expire in <strong>${daysLeft} day${daysLeft === 1 ? '' : 's'}</strong> on <strong>${safeExpiry}</strong>.`;

  const html = wrapEmailHtml(
    subject,
    `
    <p>Dear ${safeName},</p>
    <p>${headlineMsg}</p>
    <div style="${bannerColors} border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
      <p style="margin: 4px 0;"><strong>Membership ID:</strong> ${safeMemberId}</p>
      <p style="margin: 4px 0;"><strong>Expiry Date:</strong> ${safeExpiry}</p>
      <p style="margin: 4px 0;"><strong>Renewal Options:</strong> 1 Year (₹250) or 10 Years (₹1,000)</p>
    </div>
    <p>Renewing before or shortly after expiry ensures uninterrupted access to foundation health card support services. Renewing early automatically extends your new validity from your current expiry date so no days are lost.</p>
    <p style="margin: 20px 0;">
      <a href="${safeRenewUrl}" style="display: inline-block; background-color: #0b4f5c; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 22px; border-radius: 6px;">
        Renew Membership Now
      </a>
    </p>
    <p style="font-size: 13px; color: #56667a;">
      Direct renewal link: <a href="${safeRenewUrl}" style="color: #0e6b7d;">${safeRenewUrl}</a>
    </p>`
  );

  const text = [
    'Cheyutha Foundation for Organ Transplants',
    '',
    `Dear ${params.fullName},`,
    '',
    isExpired
      ? `Your Cheyutha Foundation membership card (${params.memberId}) expired on ${params.expiryDate}.`
      : `Your Cheyutha Foundation membership card (${params.memberId}) expires in ${daysLeft} day(s) on ${params.expiryDate}.`,
    '',
    `Membership ID: ${params.memberId}`,
    `Expiry Date: ${params.expiryDate}`,
    'Renewal Plans: 1 Year (Rs. 250) or 10 Years (Rs. 1,000)',
    '',
    'Renew now to keep your membership benefits active:',
    params.renewUrl,
    '',
    'Helpline: 8328605200 | www.cfotindia.org',
  ].join('\n');

  return dispatchMail({
    to: params.email,
    toName: params.fullName,
    subject,
    html,
    text,
  });
}
