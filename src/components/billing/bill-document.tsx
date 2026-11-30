import React from 'react';
import { createPortal } from 'react-dom';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import { A4Invoice } from './a4-invoice';

export type BillFormat = '3inch' | '2inch' | 'a4';

interface ShopInfo {
  name?: string;
  address?: string;
  phone?: string;
  gstin?: string;
  state?: string;
  stateCode?: string;
  email?: string;
}

const PAPER_WIDTH: Record<Exclude<BillFormat, 'a4'>, string> = { '3inch': '80mm', '2inch': '58mm' };

/**
 * The printable bill (thermal receipt or A4 tax invoice).
 * `forPrint` renders the paper-exact version used inside <PrintPortal>; otherwise a screen preview.
 */
export const BillDocument: React.FC<{
  invoice: any;
  shop: ShopInfo | null | undefined;
  format: BillFormat;
  forPrint?: boolean;
  /** A4 only: black & white version for mono printers. */
  mono?: boolean;
}> = ({ invoice, shop, format, forPrint = false, mono = false }) => {
  const inv = invoice || {};
  const lines: any[] = inv.lines || [];
  const shopName = shop?.name || 'Shop';
  const taxable = inv.taxableAmount ?? null;
  const tax =
    inv.cgstAmount != null
      ? Number(inv.cgstAmount || 0) + Number(inv.sgstAmount || 0) + Number(inv.igstAmount || 0) + Number(inv.cessAmount || 0)
      : null;
  const paid = Number(inv.paidAmount ?? 0);
  const due = Number(inv.balanceAmount ?? 0);
  const dateText = inv.invoiceDate ? formatDate(inv.invoiceDate) : formatDate(new Date());
  const docTitle = shop?.gstin ? 'Tax Invoice' : 'Bill of Supply';

  if (format !== 'a4') {
    return (
      <div
        className={cn('bill-thermal bg-white font-mono text-xs leading-tight text-black', !forPrint && 'mx-auto shadow-sm ring-1 ring-black/10')}
        style={{ width: PAPER_WIDTH[format], padding: forPrint ? '3mm' : '4mm' }}
      >
        <div className="border-b border-dashed border-black pb-2 text-center">
          <p className="text-sm font-bold uppercase">{shopName}</p>
          {shop?.address && <p>{shop.address}</p>}
          {shop?.phone && <p>Ph: {shop.phone}</p>}
          {shop?.gstin && <p>GSTIN: {shop.gstin}</p>}
          <p className="mt-1 font-bold uppercase">{docTitle}</p>
        </div>
        <div className="border-b border-dashed border-black py-2">
          <div className="flex justify-between gap-2">
            <span>No: {inv.invoiceNumber}</span>
            <span>{dateText}</span>
          </div>
          <div>Customer: {inv.customer?.name || 'Walk-in'}</div>
          {inv.customer?.gstin && <div>Cust. GSTIN: {inv.customer.gstin}</div>}
        </div>
        <div className="space-y-1 border-b border-dashed border-black py-2">
          {lines.map((line, idx) => (
            <div key={idx} className="bill-row">
              <div className="break-words">{line.itemName}</div>
              {line.description && <div className="whitespace-pre-line break-words pl-2">{line.description}</div>}
              <div className="flex justify-between gap-2">
                <span>
                  {Number(line.quantity)} × {formatCurrency(line.unitPrice)}
                </span>
                <span className="font-bold">{formatCurrency(line.lineTotal)}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-0.5 border-b border-dashed border-black py-2">
          {taxable != null && (
            <div className="flex justify-between">
              <span>Taxable</span>
              <span>{formatCurrency(taxable)}</span>
            </div>
          )}
          {tax != null && (
            <div className="flex justify-between">
              <span>GST</span>
              <span>{formatCurrency(tax)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm font-bold">
            <span>TOTAL</span>
            <span>{formatCurrency(inv.totalAmount)}</span>
          </div>
          <div className="flex justify-between">
            <span>Paid</span>
            <span>{formatCurrency(paid)}</span>
          </div>
          {due > 0 && (
            <div className="flex justify-between font-bold">
              <span>Balance due</span>
              <span>{formatCurrency(due)}</span>
            </div>
          )}
        </div>
        <p className="pt-2 text-center">Thank you, visit again</p>
      </div>
    );
  }

  return <A4Invoice invoice={inv} shop={shop} forPrint={forPrint} mono={mono} />;
};

export type PrintColor = 'color' | 'mono';
const PRINT_COLOR_KEY = 'billpro_print_color';

/** Colour vs black & white choice for A4 bills, remembered on this device. */
export function usePrintColor(): [PrintColor, (c: PrintColor) => void] {
  const [value, setValue] = React.useState<PrintColor>(() => {
    try {
      return localStorage.getItem(PRINT_COLOR_KEY) === 'mono' ? 'mono' : 'color';
    } catch {
      return 'color';
    }
  });
  const update = React.useCallback((c: PrintColor) => {
    setValue(c);
    try {
      localStorage.setItem(PRINT_COLOR_KEY, c);
    } catch {
      /* storage blocked — the choice still applies for this session */
    }
  }, []);
  return [value, update];
}

/**
 * Renders the print copy of the bill directly under <body>, OUTSIDE any modal or scroll
 * container. Print CSS hides everything else, so the whole bill prints (and long A4 bills
 * flow onto further pages) instead of being clipped to the on-screen dialog.
 */
export const PrintPortal: React.FC<{ format: BillFormat; children: React.ReactNode }> = ({ format, children }) =>
  createPortal(
    <div id="print-root" aria-hidden="true">
      <style>{format === 'a4' ? '@page { size: A4 portrait; margin: 0; }' : '@page { margin: 0; }'}</style>
      {children}
    </div>,
    document.body
  );
