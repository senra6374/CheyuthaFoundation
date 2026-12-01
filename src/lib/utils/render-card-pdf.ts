'use client';

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { HealthCard, type HealthCardProps } from '@/components/card/HealthCard';
import { generateCardPDF } from './pdf-generator';

/**
 * Renders the exact Admin Panel <HealthCard side="both" /> component offscreen
 * at full 900x558 resolution, captures it with html2canvas + jsPDF, and returns
 * the PDF Blob.
 */
export async function renderHealthCardPdfBlob(
  props: Omit<HealthCardProps, 'side'>
): Promise<Blob> {
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-99999px';
  container.style.top = '0';
  container.style.width = '900px';
  container.style.pointerEvents = 'none';
  container.style.zIndex = '-1';
  document.body.appendChild(container);

  const root = createRoot(container);

  try {
    root.render(createElement(HealthCard, { ...props, side: 'both' }));

    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    // Wait until React 19 commits both card sides and the QR SVG into the DOM
    await new Promise<void>((resolve) => {
      const checkReady = (attempts = 0) => {
        const frontReady = Boolean(container.querySelector('[data-card-side="front"]'));
        const backEl = container.querySelector('[data-card-side="back"]');
        const qrPathReady = Boolean(backEl?.querySelector('svg path'));
        if ((frontReady && backEl && qrPathReady) || attempts >= 20) {
          requestAnimationFrame(() => resolve());
          return;
        }
        requestAnimationFrame(() => checkReady(attempts + 1));
      };
      requestAnimationFrame(() => checkReady(0));
    });

    return await generateCardPDF(container);
  } finally {
    root.unmount();
    container.remove();
  }
}

export async function renderHealthCardPdfBase64(
  props: Omit<HealthCardProps, 'side'>
): Promise<string> {
  const pdfBlob = await renderHealthCardPdfBlob(props);
  const arrayBuffer = await pdfBlob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
