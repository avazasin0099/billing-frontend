import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { BillDocument, type BillFormat } from '@/components/billing/bill-document';

/**
 * Builds a PDF of a bill entirely in the browser, so it works on phones and installed (PWA)
 * apps where window.print() does nothing. The bill is rendered off-screen, captured as an
 * image (html-to-image keeps gradients / clip-path shapes) and placed into a jsPDF document.
 */

const A4_WIDTH_PX = 794; // 210mm at 96dpi
const PAGE_MM: Record<BillFormat, number> = { a4: 210, '3inch': 80, '2inch': 58 };

export function billFileName(invoice: any): string {
  const num = String(invoice?.invoiceNumber || 'bill').replace(/[\\/:*?"<>|\s]+/g, '-');
  return `${num}.pdf`;
}

export async function createBillPdf(opts: {
  invoice: any;
  shop: any;
  format: BillFormat;
  mono?: boolean;
}): Promise<Blob> {
  const { invoice, shop, format, mono = false } = opts;
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: format === 'a4' ? `${A4_WIDTH_PX}px` : 'auto',
    background: '#ffffff',
    pointerEvents: 'none',
  });
  document.body.appendChild(host);
  const root = createRoot(host);

  try {
    flushSync(() => {
      root.render(<BillDocument invoice={invoice} shop={shop} format={format} mono={mono} forPrint />);
    });
    // Wait for the shop logo and fonts so they are in the capture.
    await Promise.all(
      Array.from(host.querySelectorAll('img')).map((img) =>
        img.complete ? Promise.resolve() : img.decode().catch(() => undefined)
      )
    );
    await (document as any).fonts?.ready;

    const node = host.firstElementChild as HTMLElement;
    const canvas = await toCanvas(node, { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true });

    const pageWidthMm = PAGE_MM[format];
    const imgHeightMm = (canvas.height / canvas.width) * pageWidthMm;
    const image = canvas.toDataURL('image/jpeg', 0.92);

    if (format === 'a4') {
      const pageHeightMm = 297;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      // Long bills: place the same tall image on each page, shifted up by one page height.
      let offset = 0;
      let first = true;
      while (offset < imgHeightMm - 0.5) {
        if (!first) pdf.addPage();
        pdf.addImage(image, 'JPEG', 0, -offset, pageWidthMm, imgHeightMm);
        offset += pageHeightMm;
        first = false;
      }
      return pdf.output('blob');
    }

    // Thermal receipt: one long page exactly as wide as the paper roll.
    const pdf = new jsPDF({ unit: 'mm', format: [pageWidthMm, Math.max(imgHeightMm, 40)], orientation: 'portrait', compress: true });
    pdf.addImage(image, 'JPEG', 0, 0, pageWidthMm, imgHeightMm);
    return pdf.output('blob');
  } finally {
    root.unmount();
    host.remove();
  }
}

/** Saves a file through the browser's normal download. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give mobile browsers time to start the download before the URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** True when this device can share a PDF to other apps (WhatsApp, Drive, email…). */
export function canSharePdf(): boolean {
  try {
    const probe = new File([new Blob(['x'], { type: 'application/pdf' })], 'bill.pdf', { type: 'application/pdf' });
    return typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/** Opens the phone's share sheet with the PDF. Resolves false if the user cancelled. */
export async function sharePdf(blob: Blob, fileName: string, title: string): Promise<boolean> {
  const file = new File([blob], fileName, { type: 'application/pdf' });
  try {
    await navigator.share({ files: [file], title });
    return true;
  } catch (err: any) {
    if (err?.name === 'AbortError') return false;
    throw err;
  }
}
