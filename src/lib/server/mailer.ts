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
