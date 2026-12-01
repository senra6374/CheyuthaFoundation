import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

/**
 * Converts the rendered health card element (.cf-card-wrapper containing 2 .cf-card elements)
 * into an A4 landscape PDF (front card on page 1, back card on page 2).
 */
export async function generateCardPDF(cardWrapper: HTMLElement): Promise<Blob> {
  const cardEls = cardWrapper.querySelectorAll<HTMLElement>('[data-card-side]');
  if (cardEls.length < 2) {
    throw new Error('Card elements not found');
  }

  const canvases = await Promise.all(
    Array.from(cardEls).map(async (cardEl) => {
      const imgs = cardEl.querySelectorAll('img');
      await Promise.all(
        Array.from(imgs).map((img) => {
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          return new Promise<void>((res) => {
            const onLoad = () => {
              img.removeEventListener('load', onLoad);
              img.removeEventListener('error', onLoad);
              res();
            };
            img.addEventListener('load', onLoad);
            img.addEventListener('error', onLoad);
          });
        })
      );

      return html2canvas(cardEl, {
        scale: 1.5,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        width: 900,
        height: 558,
        ignoreElements: (el) =>
          el.parentElement === document.body &&
          !el.contains(cardWrapper) &&
          el.tagName !== 'STYLE' &&
          el.tagName !== 'LINK',
      });
    })
  );

  // A4 Landscape: 297mm × 210mm
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 297;
  const pageH = 210;
  const margin = 15;
  const cardW = pageW - margin * 2; // 267mm
  const cardH = cardW * (558 / 900); // ~165.5mm
  const startY = (pageH - cardH) / 2;

  // Page 1: Front card
  const frontImg = canvases[0].toDataURL('image/jpeg', 0.84);
  pdf.addImage(frontImg, 'JPEG', margin, startY, cardW, cardH);

  // Page 2: Back card
  pdf.addPage();
  const backImg = canvases[1].toDataURL('image/jpeg', 0.84);
  pdf.addImage(backImg, 'JPEG', margin, startY, cardW, cardH);

  return pdf.output('blob');
}
