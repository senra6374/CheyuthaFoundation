import nodemailer from 'nodemailer';
import { escapeHtml } from '@/lib/utils/escapeHtml';

function getMailConfig() {
  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const senderName = (process.env.GMAIL_SENDER_NAME || 'Cheyutha Foundation').trim();

  if (!gmailUser || !gmailAppPassword) {
    throw new Error('Server mail configuration missing (GMAIL_USER or GMAIL_APP_PASSWORD)');
  }

  return { gmailUser, gmailAppPassword, senderName };
}

function createTransporter() {
  const { gmailUser, gmailAppPassword } = getMailConfig();
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: gmailUser,
      pass: gmailAppPassword,
    },
  });
}

export async function sendApplicationReceivedEmail(params: {
  fullName: string;
  email: string;
  applicationId: string;
  statusUrl: string;
}): Promise<string | null> {
  const { gmailUser, senderName } = getMailConfig();
  const transporter = createTransporter();

  const safeName = escapeHtml(params.fullName);
  const safeAppId = escapeHtml(params.applicationId);
  const safeStatusUrl = escapeHtml(params.statusUrl);

  const info = await transporter.sendMail({
    from: `"${senderName.replace(/"/g, '')}" <${gmailUser}>`,
    to: params.email,
    subject: `Membership Application Received (${params.applicationId}) – Payment Under Review`,
    html: `
      <div style="font-family: Arial, sans-serif; color: #102027; line-height: 1.6; max-width: 600px;">
        <h2 style="color: #0b4f5c; margin-bottom: 8px;">Cheyutha Foundation for Organ Transplants</h2>
        <p>Dear ${safeName},</p>
        <p>Your membership registration has been <strong>received successfully</strong>. Our admin team will verify your UPI payment screenshot shortly.</p>
        <div style="background: #ebf4f5; border: 1px solid #c6dfe3; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Application Reference ID:</strong> ${safeAppId}</p>
          <p style="margin: 4px 0;"><strong>Applicant Name:</strong> ${safeName}</p>
          <p style="margin: 4px 0;"><strong>Membership Fee:</strong> ₹250</p>
          <p style="margin: 4px 0;"><strong>Membership Duration:</strong> 1 Year</p>
          <p style="margin: 4px 0;"><strong>Payment Status:</strong> Under Review</p>
        </div>
        <p>Once our team verifies your payment, your official Membership Health Card PDF will be generated and emailed to you.</p>
        <p>
          You can track your application status anytime here:<br />
          <a href="${safeStatusUrl}" style="color: #0e6b7d; font-weight: bold;">Track Application Status</a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8ec; margin: 20px 0;" />
        <p style="font-size: 13px; color: #64748b;">
          Helpline: 8328605200 | WhatsApp Support Available | www.cfotindia.org
        </p>
      </div>
    `,
  });

  return info.messageId || null;
}

export async function sendPaymentApprovedCardEmail(params: {
  fullName: string;
  email: string;
  memberId: string;
  applicationId: string;
  issueDate: string;
  expiryDate: string;
  pdfBuffer: Buffer;
  cardDownloadUrl?: string;
}): Promise<string | null> {
  const { gmailUser, senderName } = getMailConfig();
  const transporter = createTransporter();

  const safeName = escapeHtml(params.fullName);
  const safeMemberId = escapeHtml(params.memberId);
  const safeAppId = escapeHtml(params.applicationId);
  const safeIssue = escapeHtml(params.issueDate);
  const safeExpiry = escapeHtml(params.expiryDate);
  const safeFileId = params.memberId.replace(/[^A-Za-z0-9_-]/g, '') || 'member';

  const downloadBlock = params.cardDownloadUrl
    ? `<p>You can also download your card anytime using this link:<br />
       <a href="${escapeHtml(params.cardDownloadUrl)}" style="color: #0e6b7d; font-weight: bold;">Download Membership Card (PDF)</a></p>`
    : '';

  const info = await transporter.sendMail({
    from: `"${senderName.replace(/"/g, '')}" <${gmailUser}>`,
    to: params.email,
    subject: `Membership Approved – Your Cheyutha Foundation Health Card (${params.memberId})`,
    html: `
      <div style="font-family: Arial, sans-serif; color: #102027; line-height: 1.6; max-width: 600px;">
        <h2 style="color: #0b4f5c; margin-bottom: 8px;">Cheyutha Foundation for Organ Transplants</h2>
        <p>Dear ${safeName},</p>
        <p>Great news! Your ₹250 membership payment has been <strong>verified</strong> and your membership is now <strong>approved</strong>.</p>
        <div style="background: #ecfdf3; border: 1px solid #a7f3d0; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Official Membership ID:</strong> ${safeMemberId}</p>
          <p style="margin: 4px 0;"><strong>Application Reference:</strong> ${safeAppId}</p>
          <p style="margin: 4px 0;"><strong>Issue Date:</strong> ${safeIssue}</p>
          <p style="margin: 4px 0;"><strong>Valid Until:</strong> ${safeExpiry} (1 Year)</p>
        </div>
        <p>Your official Membership Health Card is attached to this email as a PDF.</p>
        ${downloadBlock}
        <hr style="border: none; border-top: 1px solid #e2e8ec; margin: 20px 0;" />
        <p style="font-size: 13px; color: #64748b;">
          Helpline: 8328605200 | WhatsApp Support Available | www.cfotindia.org
        </p>
      </div>
    `,
    attachments: [
      {
        filename: `${safeFileId}-health-card.pdf`,
        content: params.pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });

  return info.messageId || null;
}

export async function sendPaymentRejectedEmail(params: {
  fullName: string;
  email: string;
  applicationId: string;
  rejectionReason: string;
  resubmitUrl: string;
}): Promise<string | null> {
  const { gmailUser, senderName } = getMailConfig();
  const transporter = createTransporter();

  const safeName = escapeHtml(params.fullName);
  const safeAppId = escapeHtml(params.applicationId);
  const safeReason = escapeHtml(params.rejectionReason);
  const safeUrl = escapeHtml(params.resubmitUrl);

  const info = await transporter.sendMail({
    from: `"${senderName.replace(/"/g, '')}" <${gmailUser}>`,
    to: params.email,
    subject: `Action Required: Payment Verification Update (${params.applicationId})`,
    html: `
      <div style="font-family: Arial, sans-serif; color: #102027; line-height: 1.6; max-width: 600px;">
        <h2 style="color: #0b4f5c; margin-bottom: 8px;">Cheyutha Foundation for Organ Transplants</h2>
        <p>Dear ${safeName},</p>
        <p>We could not verify the payment screenshot submitted for your membership application (<strong>${safeAppId}</strong>).</p>
        <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin: 16px 0; color: #991b1b;">
          <p style="margin: 0 0 6px 0;"><strong>Reason for Rejection:</strong></p>
          <p style="margin: 0;">${safeReason}</p>
        </div>
        <p><strong>How to resolve:</strong> Please upload a clear screenshot of your ₹250 UPI payment (showing the transaction ID/UTR and status) using the link below:</p>
        <p>
          <a href="${safeUrl}" style="display: inline-block; background: #0b4f5c; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: bold;">Resubmit Payment Screenshot</a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8ec; margin: 20px 0;" />
        <p style="font-size: 13px; color: #64748b;">
          Need help? Call Helpline: 8328605200 | WhatsApp Support Available | www.cfotindia.org
        </p>
      </div>
    `,
  });

  return info.messageId || null;
}
