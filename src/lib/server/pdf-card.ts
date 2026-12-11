import fs from 'fs';
import path from 'path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';

let cachedLogoBytes: Buffer | null | undefined;

function getCachedLogoBytes(): Buffer | null {
  if (cachedLogoBytes !== undefined) return cachedLogoBytes;
  const logoPath = path.join(process.cwd(), 'public', 'img', 'cheyutha_logo.png');
  cachedLogoBytes = fs.existsSync(logoPath) ? fs.readFileSync(logoPath) : null;
  return cachedLogoBytes;
}

export interface MembershipCardPdfInput {
  memberId: string;
  fullName: string;
  age: number | string;
  gender: string;
  issueDate: string;
  expiryDate: string;
  verifyUrl: string;
  durationYears?: number;
  photoBytes?: Uint8Array | null;
}

const BENEFITS = [
  {
    badge: '1',
    title: 'Single Point of Contact',
    sub: 'for kidney patients at every stage',
  },
  {
    badge: '2',
    title: 'Doctor & Hospital Assistance',
    sub: 'across major hospitals in Hyderabad',
  },
  {
    badge: '3',
    title: 'Diagnostic & Lab Support',
    sub: '(Vijaya Diagnostics, NexusCare Lab)',
  },
  {
    badge: '4',
    title: 'Access to Affordable Medicines',
    sub: '(Graft Care Pharma)',
  },
  {
    badge: '5',
    title: 'Insurance & Financial Guidance',
    sub: '(New India, Niva Bupa, Care, HDFC Ergo)',
  },
  {
    badge: '6',
    title: 'Diet & Lifestyle Counseling',
    sub: '+ Patient Support Community',
  },
];

/**
 * Generates a print-ready 2-page A4 landscape Membership Card PDF using pdf-lib.
 * Both sides share identical 900:558 proportions (720 x 446.4 pt).
 */
export async function generateMembershipCardPdf(
  input: MembershipCardPdfInput
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Palette matching the reference designs
  const tealDark = rgb(7 / 255, 69 / 255, 79 / 255); // #07454F
  const tealMid = rgb(11 / 255, 92 / 255, 104 / 255); // #0B5C68
  const aquaSoft = rgb(223 / 255, 240 / 255, 243 / 255); // #DFF0F3
  const aquaLight = rgb(242 / 255, 249 / 255, 250 / 255); // #F2F9FA
  const aquaBorder = rgb(203 / 255, 224 / 255, 228 / 255); // #CBE0E4
  const aquaWave = rgb(122 / 255, 196 / 255, 206 / 255); // #7AC4CE
  const ink = rgb(8 / 255, 61 / 255, 70 / 255); // #083D46
  const muted = rgb(90 / 255, 114 / 255, 120 / 255);
  const white = rgb(1, 1, 1);
  const lightText = rgb(212 / 255, 236 / 255, 240 / 255);

  // A4 Landscape: 841.89 x 595.28 pt; Card: 720 x 446.4 pt (900:558 ratio)
  const pageW = 841.89;
  const pageH = 595.28;
  const cardW = 720;
  const cardH = 446.4;
  const cardX = (pageW - cardW) / 2;
  const cardY = (pageH - cardH) / 2;

  // Load organization logo (cached across warm invocations)
  let logoImg = null;
  const logoBytes = getCachedLogoBytes();
  if (logoBytes) {
    logoImg = await pdfDoc.embedPng(logoBytes);
  }

  // Embed member photo if provided
  let memberPhoto = null;
  if (input.photoBytes && input.photoBytes.length > 0) {
    try {
      const isPng =
        input.photoBytes[0] === 0x89 &&
        input.photoBytes[1] === 0x50 &&
        input.photoBytes[2] === 0x4e &&
        input.photoBytes[3] === 0x47;
      memberPhoto = isPng
        ? await pdfDoc.embedPng(input.photoBytes)
        : await pdfDoc.embedJpg(input.photoBytes);
    } catch {
      memberPhoto = null;
    }
  }

  // Generate high-contrast scannable QR code PNG
  const qrDataUrl = await QRCode.toDataURL(input.verifyUrl, {
    width: 320,
    margin: 2,
    color: { dark: '#07454F', light: '#FFFFFF' },
  });
  const qrBase64 = qrDataUrl.split(',')[1];
  const qrImg = await pdfDoc.embedPng(Buffer.from(qrBase64, 'base64'));

  // =========================================================================
  // PAGE 1: FRONT SIDE
  // =========================================================================
  const frontPage = pdfDoc.addPage([pageW, pageH]);

  // Card background & border
  frontPage.drawRectangle({
    x: cardX,
    y: cardY,
    width: cardW,
    height: cardH,
    color: white,
    borderColor: aquaBorder,
    borderWidth: 1.5,
  });

  // Subtle decorative aqua accent strip at bottom-left and top-right body
  frontPage.drawRectangle({
    x: cardX,
    y: cardY + 68,
    width: cardW,
    height: cardH - 158,
    color: rgb(250 / 255, 253 / 255, 254 / 255),
  });

  // Header band
  const headerH = 90;
  frontPage.drawRectangle({
    x: cardX,
    y: cardY + cardH - headerH,
    width: cardW,
    height: headerH,
    color: tealDark,
  });

  // Subtle aqua accent line under header
  frontPage.drawRectangle({
    x: cardX,
    y: cardY + cardH - headerH - 5,
    width: cardW,
    height: 5,
    color: aquaWave,
    opacity: 0.45,
  });

  // Circular white logo badge
  if (logoImg) {
    const circleR = 31;
    const cx = cardX + 58;
    const cy = cardY + cardH - headerH / 2;
    frontPage.drawCircle({
      x: cx,
      y: cy,
      size: circleR,
      color: white,
    });
    frontPage.drawImage(logoImg, {
      x: cx - 25,
      y: cy - 25,
      width: 50,
      height: 50,
    });
  }

  // Vertical header divider
  frontPage.drawLine({
    start: { x: cardX + 104, y: cardY + cardH - 22 },
    end: { x: cardX + 104, y: cardY + cardH - 68 },
    thickness: 1.2,
    color: rgb(1, 1, 1),
    opacity: 0.35,
  });

  const durationYears = input.durationYears === 10 ? 10 : 1;
  const validityWordUpper = durationYears === 1 ? 'YEAR' : 'YEARS';
  const validityWordTitle = durationYears === 1 ? 'Year' : 'Years';

  frontPage.drawText('CHEYUTHA FOUNDATION FOR ORGAN TRANSPLANTS', {
    x: cardX + 120,
    y: cardY + cardH - 40,
    size: 16.5,
    font: fontBold,
    color: white,
  });
  frontPage.drawText(`OFFICIAL MEMBERSHIP HEALTH CARD  •  ${durationYears} ${validityWordUpper} VALIDITY`, {
    x: cardX + 120,
    y: cardY + cardH - 60,
    size: 10,
    font: fontBold,
    color: lightText,
  });

  // Photo frame (left side)
  const photoX = cardX + 34;
  const photoY = cardY + 120;
  const photoW = 140;
  const photoH = 172;
  frontPage.drawRectangle({
    x: photoX,
    y: photoY,
    width: photoW,
    height: photoH,
    color: aquaSoft,
    borderColor: tealMid,
    borderWidth: 2,
  });

  if (memberPhoto) {
    // Preserve aspect ratio inside photo frame (cover-style fit within box)
    const imgRatio = memberPhoto.width / memberPhoto.height;
    const boxRatio = photoW / photoH;
    let drawW = photoW - 4;
    let drawH = photoH - 4;
    let drawX = photoX + 2;
    let drawY = photoY + 2;

    if (imgRatio > boxRatio) {
      drawH = drawW / imgRatio;
      drawY = photoY + (photoH - drawH) / 2;
    } else {
      drawW = drawH * imgRatio;
      drawX = photoX + (photoW - drawW) / 2;
    }

    frontPage.drawImage(memberPhoto, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    });
  } else {
    frontPage.drawText('PHOTO', {
      x: photoX + 49,
      y: photoY + 82,
      size: 11,
      font: fontBold,
      color: muted,
    });
  }

  // Right side: Member details
  const infoX = cardX + 202;
  frontPage.drawText('MEMBER NAME', {
    x: infoX,
    y: cardY + 286,
    size: 9.5,
    font: fontBold,
    color: muted,
  });
  frontPage.drawText(String(input.fullName || 'MEMBER NAME').toUpperCase(), {
    x: infoX,
    y: cardY + 261,
    size: 21,
    font: fontBold,
    color: ink,
    maxWidth: 486,
  });

  frontPage.drawText('MEMBERSHIP ID', {
    x: infoX,
    y: cardY + 230,
    size: 9.5,
    font: fontBold,
    color: muted,
  });

  // Membership ID pill badge
  frontPage.drawRectangle({
    x: infoX,
    y: cardY + 194,
    width: 148,
    height: 28,
    color: aquaSoft,
    borderColor: aquaBorder,
    borderWidth: 1,
  });
  frontPage.drawText(input.memberId, {
    x: infoX + 14,
    y: cardY + 202,
    size: 16.5,
    font: fontBold,
    color: tealDark,
  });

  // 3 Info Blocks: AGE / GENDER | ISSUE DATE | EXPIRY DATE (1 YEAR)
  const metaYLabel = cardY + 158;
  const metaYVal = cardY + 140;

  frontPage.drawText('AGE / GENDER', {
    x: infoX,
    y: metaYLabel,
    size: 8.5,
    font: fontBold,
    color: muted,
  });
  frontPage.drawText(`${input.age} Years / ${input.gender}`, {
    x: infoX,
    y: metaYVal,
    size: 11,
    font: fontBold,
    color: ink,
  });

  frontPage.drawLine({
    start: { x: infoX + 140, y: metaYVal - 4 },
    end: { x: infoX + 140, y: metaYLabel + 8 },
    thickness: 1,
    color: aquaBorder,
  });

  frontPage.drawText('ISSUE DATE', {
    x: infoX + 156,
    y: metaYLabel,
    size: 8.5,
    font: fontBold,
    color: muted,
  });
  frontPage.drawText(input.issueDate, {
    x: infoX + 156,
    y: metaYVal,
    size: 11,
    font: fontBold,
    color: ink,
  });

  frontPage.drawLine({
    start: { x: infoX + 298, y: metaYVal - 4 },
    end: { x: infoX + 298, y: metaYLabel + 8 },
    thickness: 1,
    color: aquaBorder,
  });

  // Highlighted Expiry pill
  frontPage.drawRectangle({
    x: infoX + 310,
    y: metaYVal - 8,
    width: 170,
    height: 36,
    color: aquaSoft,
    borderColor: aquaBorder,
    borderWidth: 0.8,
  });
  frontPage.drawText(`EXPIRY DATE (${durationYears} ${validityWordUpper})`, {
    x: infoX + 318,
    y: metaYLabel,
    size: 8.5,
    font: fontBold,
    color: muted,
  });
  frontPage.drawText(input.expiryDate, {
    x: infoX + 318,
    y: metaYVal,
    size: 11,
    font: fontBold,
    color: tealDark,
  });

  // Front Footer band
  const footerH = 68;
  frontPage.drawRectangle({
    x: cardX,
    y: cardY,
    width: cardW,
    height: footerH,
    color: tealDark,
  });

  frontPage.drawText('Complete Care from Diagnosis to Lifelong Transplant Support', {
    x: cardX + 34,
    y: cardY + 39,
    size: 12,
    font: fontBold,
    color: white,
  });
  frontPage.drawText(
    'Helpline: 8328605200   |   www.cfotindia.org   |   WhatsApp Support Available   |   Hyderabad',
    {
      x: cardX + 34,
      y: cardY + 18,
      size: 10,
      font: fontRegular,
      color: lightText,
    }
  );

  // =========================================================================
  // PAGE 2: BACK SIDE (Benefits + QR Verification)
  // =========================================================================
  const backPage = pdfDoc.addPage([pageW, pageH]);

  backPage.drawRectangle({
    x: cardX,
    y: cardY,
    width: cardW,
    height: cardH,
    color: white,
    borderColor: aquaBorder,
    borderWidth: 1.5,
  });

  // Back Header band (matching front teal/green header)
  const backHeaderH = 68;
  backPage.drawRectangle({
    x: cardX,
    y: cardY + cardH - backHeaderH,
    width: cardW,
    height: backHeaderH,
    color: tealDark,
  });
  backPage.drawRectangle({
    x: cardX,
    y: cardY + cardH - backHeaderH - 4,
    width: cardW,
    height: 4,
    color: aquaSoft,
  });

  // Back Header badge + text
  backPage.drawCircle({
    x: cardX + 48,
    y: cardY + cardH - backHeaderH / 2,
    size: 19,
    color: tealMid,
    borderColor: lightText,
    borderWidth: 1,
  });
  backPage.drawText('CF', {
    x: cardX + 39.5,
    y: cardY + cardH - backHeaderH / 2 - 4,
    size: 12,
    font: fontBold,
    color: white,
  });

  backPage.drawLine({
    start: { x: cardX + 82, y: cardY + cardH - 16 },
    end: { x: cardX + 82, y: cardY + cardH - backHeaderH + 16 },
    thickness: 1.2,
    color: aquaWave,
  });

  backPage.drawText('Membership Benefits & Verification', {
    x: cardX + 96,
    y: cardY + cardH - 30,
    size: 17.5,
    font: fontBold,
    color: white,
  });
  backPage.drawText('Be a part of our growing community and enjoy exclusive benefits', {
    x: cardX + 96,
    y: cardY + cardH - 48,
    size: 10.2,
    font: fontRegular,
    color: lightText,
  });

  // Left: 6 Benefit Pill Cards
  const pillX = cardX + 32;
  const pillW = 408;
  const pillH = 38;
  const startPillY = cardY + cardH - 126;

  BENEFITS.forEach((b, idx) => {
    const py = startPillY - idx * 45;
    backPage.drawRectangle({
      x: pillX,
      y: py,
      width: pillW,
      height: pillH,
      color: aquaLight,
      borderColor: aquaBorder,
      borderWidth: 0.8,
    });

    // Circular badge
    backPage.drawCircle({
      x: pillX + 22,
      y: py + pillH / 2,
      size: 13,
      color: aquaSoft,
    });
    backPage.drawText(b.badge, {
      x: pillX + 19,
      y: py + pillH / 2 - 4,
      size: 10,
      font: fontBold,
      color: tealDark,
    });

    backPage.drawLine({
      start: { x: pillX + 44, y: py + 8 },
      end: { x: pillX + 44, y: py + pillH - 8 },
      thickness: 1,
      color: aquaBorder,
    });

    backPage.drawText(b.title, {
      x: pillX + 54,
      y: py + 22,
      size: 10.5,
      font: fontBold,
      color: ink,
    });
    backPage.drawText(b.sub, {
      x: pillX + 54,
      y: py + 9,
      size: 9.2,
      font: fontRegular,
      color: muted,
    });
  });

  // Right: QR Verification Card (aligned top & bottom with the 6 benefit pills)
  const qrCardX = cardX + 468;
  const qrCardY = cardY + 95.4;
  const qrCardW = 218;
  const qrCardH = 263;

  backPage.drawRectangle({
    x: qrCardX,
    y: qrCardY,
    width: qrCardW,
    height: qrCardH,
    color: white,
    borderColor: aquaBorder,
    borderWidth: 1.5,
  });

  // QR Card Header
  backPage.drawRectangle({
    x: qrCardX,
    y: qrCardY + qrCardH - 38,
    width: qrCardW,
    height: 38,
    color: tealDark,
  });
  backPage.drawText('Verify Your Membership', {
    x: qrCardX + 34,
    y: qrCardY + qrCardH - 24,
    size: 12,
    font: fontBold,
    color: white,
  });

  // QR Image
  const qrSize = 154;
  backPage.drawImage(qrImg, {
    x: qrCardX + (qrCardW - qrSize) / 2,
    y: qrCardY + 48,
    width: qrSize,
    height: qrSize,
  });

  // Scan footer line
  backPage.drawLine({
    start: { x: qrCardX + 16, y: qrCardY + 36 },
    end: { x: qrCardX + qrCardW - 16, y: qrCardY + 36 },
    thickness: 1,
    color: aquaBorder,
  });
  backPage.drawText('Scan to Verify Card', {
    x: qrCardX + 55,
    y: qrCardY + 15,
    size: 10.5,
    font: fontBold,
    color: tealMid,
  });

  // Back Footer band
  backPage.drawRectangle({
    x: cardX,
    y: cardY,
    width: cardW,
    height: footerH,
    color: tealDark,
  });

  backPage.drawText(
    `Membership ID: ${input.memberId}   |   Valid ${durationYears} ${validityWordTitle} (${input.issueDate} to ${input.expiryDate})`,
    {
      x: cardX + 34,
      y: cardY + 39,
      size: 11,
      font: fontBold,
      color: white,
    }
  );
  backPage.drawText(
    'Helpline: 8328605200   |   www.cfotindia.org   |   Hyderabad, India',
    {
      x: cardX + 34,
      y: cardY + 18,
      size: 10,
      font: fontRegular,
      color: lightText,
    }
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
