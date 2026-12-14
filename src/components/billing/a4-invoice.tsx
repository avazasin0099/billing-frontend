import React from 'react';
import { cn } from '@/lib/utils';
import { stateName } from '@/lib/indian-states';

export interface A4ShopInfo {
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  state?: string;
  stateCode?: string;
  settings?: any;
}

// Print palettes (inline so the invoice prints the same whatever the app theme is).
type Palette = {
  ink: string;
  title: string;
  accent: string; // accent text / lines
  deep: string; // thank-you text
  headBg: string; // tab, table header, invoice-no box, grand-total label
  headFg: string;
  headSep: string;
  lavender: string; // zebra rows
  lavenderStrong: string; // highlighted rows / pills
  border: string;
  rule: string;
  lime: string; // band, slash, grand-total amount box
  limeFg: string;
  muted: string;
};

const COLOR: Palette = {
  ink: '#1f1235',
  title: '#2e0a5e',
  accent: '#5b21b6',
  deep: '#3b0a78',
  headBg: 'linear-gradient(100deg, #7c3aed 0%, #5b21b6 55%, #3b0a78 100%)',
  headFg: '#ffffff',
  headSep: 'rgba(255,255,255,0.4)',
  lavender: '#f6f1ff',
  lavenderStrong: '#ece2ff',
  border: '#cbb8f5',
  rule: '#e1d7f6',
  lime: '#c6f432',
  limeFg: '#3b0a78',
  muted: '#4b4060',
};

// Black & white: white / light-grey fills and black text so it reads well on a mono
// laser printer without wasting toner.
const MONO: Palette = {
  ink: '#000000',
  title: '#000000',
  accent: '#000000',
  deep: '#000000',
  headBg: '#e4e4e4',
  headFg: '#000000',
  headSep: '#9a9a9a',
  lavender: '#f6f6f6',
  lavenderStrong: '#ececec',
  border: '#555555',
  rule: '#c9c9c9',
  lime: '#000000',
  limeFg: '#ffffff',
  muted: '#333333',
};

const PaletteContext = React.createContext<Palette>(COLOR);

const PAY_LABEL: Record<string, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
  CREDIT: 'Credit (udhaar)',
  OTHER: 'Other',
};

const RS = '₹';
const DASH = '–';

const money = (v: unknown) =>
  Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rupee = (v: unknown) => `${RS}${money(v)}`;
const longDate = (d: unknown) => {
  const date = d ? new Date(d as string) : new Date();
  return Number.isNaN(date.getTime())
    ? String(d)
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const pct = (n: number) => `${Number.isInteger(n) ? n : Number(n.toFixed(2))}%`;

/** Purple tab with a lime slash, used as the heading of each box. */
const SectionTab: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const C = React.useContext(PaletteContext);
  return (
  <div style={{ display: 'flex', alignItems: 'stretch', marginTop: -1, marginLeft: -1 }}>
    <div
      style={{
        background: C.headBg,
        color: C.headFg,
        fontWeight: 700,
        fontSize: 13,
        padding: '6px 32px 6px 16px',
        borderTopLeftRadius: 9,
        clipPath: 'polygon(0 0, 100% 0, calc(100% - 16px) 100%, 0 100%)',
      }}
    >
      {children}
    </div>
    <div
      style={{
        width: 24,
        marginLeft: -14,
        background: C.lime,
        clipPath: 'polygon(16px 0, 100% 0, 8px 100%, 0 100%)',
      }}
    />
  </div>
  );
};

const Box: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const C = React.useContext(PaletteContext);
  return (
  <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', background: '#fff' }}>
    <SectionTab>{title}</SectionTab>
    <div style={{ padding: '10px 16px 12px' }}>{children}</div>
  </div>
  );
};

/** "Label : value" row with a faint rule under the value. */
const KV: React.FC<{ label: string; value?: React.ReactNode; ruled?: boolean; labelWidth?: number }> = ({
  label,
  value,
  ruled = true,
  labelWidth = 118,
}) => {
  const C = React.useContext(PaletteContext);
  return (
  <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '4px 0' }}>
    <span style={{ width: labelWidth, flexShrink: 0, fontWeight: 600 }}>{label}</span>
    <span>:</span>
    <span
      style={{
        flex: 1,
        minWidth: 0,
        paddingBottom: 3,
        borderBottom: ruled ? `1px solid ${C.rule}` : undefined,
        wordBreak: 'break-word',
        whiteSpace: 'pre-line',
      }}
    >
      {value || DASH}
    </span>
  </div>
  );
};

/** Branded A4 tax invoice. `forPrint` fills the printed page; otherwise a fixed-size A4 preview. */
export const A4Invoice: React.FC<{
  invoice: any;
  shop: A4ShopInfo | null | undefined;
  forPrint?: boolean;
  /** Black & white print version. */
  mono?: boolean;
}> = ({ invoice, shop, forPrint = false, mono = false }) => {
  const C = mono ? MONO : COLOR;
  const inv = invoice || {};
  const lines: any[] = inv.lines || [];
  const settings: any = shop?.settings || {};
  const customer = inv.customer || {};
  const shopName = shop?.name || 'Shop';
  const shopStateCode = shop?.stateCode || '';
  const shopState = shop?.state || stateName(shopStateCode);
  const custStateCode: string = customer.stateCode || shopStateCode;
  const custState = stateName(custStateCode) || customer.state || shopState;
  const stateLabel = (name?: string, code?: string) => (name ? `${name}${code ? ` (${code})` : ''}` : '');
  const isB2B = !!customer.gstin;
  const docTitle = shop?.gstin ? 'TAX INVOICE' : 'BILL OF SUPPLY';

  const paid = Number(inv.paidAmount ?? 0);
  const due = Number(inv.balanceAmount ?? 0);

  // Cess is not shown separately: a line's rate is GST + cess (e.g. 28% + 12% cess → 40%),
  // so the % always matches the tax amount printed next to it.
  const lineRate = (l: any): number => {
    const gst = Number(l.gstRate || 0);
    const cessAmt = Number(l.cessAmount || 0);
    if (cessAmt <= 0) return gst;
    const cessRate =
      l.cessRate != null ? Number(l.cessRate) : Number(l.taxableAmount) > 0 ? (cessAmt / Number(l.taxableAmount)) * 100 : 0;
    return Math.round((gst + cessRate) * 10) / 10;
  };

  const payments: any[] = (inv.payments || []).filter((p: any) => Number(p.amount) > 0);
  const paymentText = payments.length
    ? payments.length === 1
      ? PAY_LABEL[payments[0].paymentMethod] || payments[0].paymentMethod
      : payments.map((p) => `${PAY_LABEL[p.paymentMethod] || p.paymentMethod} ${rupee(p.amount)}`).join('  ·  ')
    : due > 0
      ? 'Credit (udhaar)'
      : 'Cash';

  const terms: string[] =
    typeof settings.invoiceTerms === 'string' && settings.invoiceTerms.trim()
      ? settings.invoiceTerms
          .split('\n')
          .map((t: string) => t.trim())
          .filter(Boolean)
      : [
          'Goods once sold will not be taken back or exchanged.',
          `All disputes are subject to the jurisdiction of ${shopState || 'the local courts'}.`,
          'Interest @ 18% p.a. will be charged on overdue payments.',
          // A stamp alone is not a signature, so the note stays true with only a stamp.
          settings.invoiceSignature
            ? 'This is a computer generated invoice.'
            : 'This is a computer generated invoice and does not require a physical signature (unless stated otherwise).',
        ];

  const stamp: string = settings.invoiceStamp || '';
  const signature: string = settings.invoiceSignature || '';
  const inkFilter = mono ? 'grayscale(1)' : undefined;

  const headSep = `1px solid ${C.headSep}`;
  const vRule = `1px solid ${C.border}`;
  const th: React.CSSProperties = { padding: '9px 8px', fontWeight: 700, fontSize: 12, color: C.headFg, lineHeight: 1.15 };
  const td: React.CSSProperties = { padding: '8px', verticalAlign: 'top' };
  const num: React.CSSProperties = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };

  const contact: Array<[string, string | undefined]> = [
    ['Phone', shop?.phone],
    ['Email', shop?.email],
    ['GSTIN', shop?.gstin],
    ['State', stateLabel(shopState, shopStateCode)],
  ];

  return (
    <PaletteContext.Provider value={C}>
    <div
      className={cn('bill-a4 bg-white', !forPrint && 'mx-auto shadow-sm ring-1 ring-black/10')}
      style={{
        ...(forPrint ? { width: '100%' } : { width: '210mm', minHeight: '297mm' }),
        color: C.ink,
        fontFamily: "'Inter', 'Segoe UI', Roboto, Arial, sans-serif",
        fontSize: 12,
        lineHeight: 1.4,
      }}
    >
      {/* Top colour band */}
      <div style={{ height: 7, background: `linear-gradient(90deg, ${C.accent} 0 62%, ${C.lime} 62% 100%)` }} />

      <div style={{ padding: '7mm 10mm 8mm' }}>
        {/* Header: [shop logo |] shop | contact */}
        <div
          className="bill-row"
          style={{ display: 'flex', alignItems: 'center', gap: 18, paddingBottom: 12, borderBottom: `1.5px solid ${C.border}` }}
        >
          {settings.invoiceLogo && (
            <>
              <img
                src={settings.invoiceLogo}
                alt=""
                style={{
                  maxHeight: 72,
                  maxWidth: 150,
                  objectFit: 'contain',
                  flexShrink: 0,
                  filter: mono ? 'grayscale(1)' : undefined,
                }}
              />
              <div style={{ alignSelf: 'stretch', borderLeft: `1.5px solid ${C.border}` }} />
            </>
          )}

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 24, fontWeight: 800, color: C.title, lineHeight: 1.15 }}>{shopName}</div>
            {settings.invoiceTagline && <div style={{ marginTop: 2 }}>{settings.invoiceTagline}</div>}
            {shop?.address && <div style={{ marginTop: 2, whiteSpace: 'pre-line' }}>{shop.address}</div>}
          </div>

          <div style={{ alignSelf: 'stretch', borderLeft: `1.5px solid ${C.border}` }} />

          <table style={{ flexShrink: 0, borderCollapse: 'collapse' }}>
            <tbody>
              {contact
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <tr key={k}>
                    <td style={{ fontWeight: 700, padding: '1px 0' }}>{k}</td>
                    <td style={{ padding: '1px 10px' }}>:</td>
                    <td style={{ padding: '1px 0' }}>{v}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {/* Title row */}
        <div
          className="bill-row"
          style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 0', borderBottom: `1.5px solid ${C.border}` }}
        >
          <div style={{ fontSize: 29, fontWeight: 900, color: C.title, letterSpacing: 0.3, lineHeight: 1, whiteSpace: 'nowrap' }}>{docTitle}</div>
          <div style={{ background: C.lavenderStrong, color: C.accent, borderRadius: 6, padding: '4px 12px', fontSize: 12.5, whiteSpace: 'nowrap' }}>
            Original for Recipient
          </div>
          <div style={{ flex: 1 }} />
          <div
            style={{
              display: 'flex',
              background: C.headBg,
              color: C.headFg,
              borderRadius: '0 8px 8px 0',
              clipPath: 'polygon(22px 0, 100% 0, 100% 100%, 0 100%)',
              padding: '8px 18px 8px 40px',
              gap: 18,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <div>
              <div style={{ fontSize: 11.5, opacity: 0.9 }}>Invoice No.</div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{inv.invoiceNumber || '—'}</div>
            </div>
            <div style={{ borderLeft: `1px solid ${C.headSep}` }} />
            <div>
              <div style={{ fontSize: 11.5, opacity: 0.9 }}>Invoice Date</div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{longDate(inv.invoiceDate)}</div>
            </div>
          </div>
        </div>

        {/* Buyer + place of supply */}
        <div className="bill-row" style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 16, marginTop: 14 }}>
          <Box title="Bill To (Buyer)">
            <KV label="Customer Name" value={customer.name || 'Walk-in Customer'} />
            <KV label="Phone" value={customer.phone} />
            <KV label="Address" value={customer.billingAddress} ruled={!!customer.gstin} />
            {customer.gstin && <KV label="GSTIN / UIN" value={customer.gstin} ruled={false} />}
          </Box>
          <Box title="Place of Supply">
            <div style={{ paddingTop: 6 }}>
              <KV label="Place of Supply" value={stateLabel(custState, custStateCode)} labelWidth={108} />
              <div style={{ height: 8 }} />
              <KV label="Invoice Type" value={isB2B ? 'B2B (Business)' : 'B2C (Retail)'} labelWidth={108} ruled={false} />
            </div>
          </Box>
        </div>

        {/* Items */}
        <div style={{ marginTop: 14, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: C.headBg }}>
                <th style={{ ...th, width: 42, textAlign: 'center' }}>S.No.</th>
                <th style={{ ...th, textAlign: 'left', borderLeft: headSep }}>Description of Goods / Services</th>
                <th style={{ ...th, width: 74, textAlign: 'center', borderLeft: headSep }}>HSN/SAC</th>
                <th style={{ ...th, width: 44, textAlign: 'center', borderLeft: headSep }}>Qty</th>
                <th style={{ ...th, width: 74, textAlign: 'right', borderLeft: headSep }}>Rate ({RS})</th>
                <th style={{ ...th, width: 82, textAlign: 'right', borderLeft: headSep }}>Taxable Value ({RS})</th>
                <th style={{ ...th, width: 50, textAlign: 'center', borderLeft: headSep }}>GST %</th>
                <th style={{ ...th, width: 76, textAlign: 'right', borderLeft: headSep }}>GST Amount ({RS})</th>
                <th style={{ ...th, width: 86, textAlign: 'right', borderLeft: headSep }}>Amount ({RS})</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => {
                const lineTax =
                  Number(line.cgstAmount || 0) +
                  Number(line.sgstAmount || 0) +
                  Number(line.igstAmount || 0) +
                  Number(line.cessAmount || 0);
                const cell: React.CSSProperties = { ...td, borderLeft: vRule };
                return (
                  <tr key={idx} className="bill-row" style={{ background: idx % 2 === 1 ? C.lavender : '#fff', borderTop: `1px solid ${C.rule}` }}>
                    <td style={{ ...td, textAlign: 'center' }}>{idx + 1}</td>
                    <td style={cell}>
                      <div>{line.itemName}</div>
                      {line.description && (
                        <div style={{ whiteSpace: 'pre-line', wordBreak: 'break-word', color: C.muted, fontSize: 11 }}>
                          {line.description}
                        </div>
                      )}
                    </td>
                    <td style={{ ...cell, textAlign: 'center' }}>{line.hsnCode || DASH}</td>
                    <td style={{ ...cell, textAlign: 'center' }}>{Number(line.quantity)}</td>
                    <td style={{ ...cell, ...num }}>{money(line.unitPrice)}</td>
                    <td style={{ ...cell, ...num }}>{money(line.taxableAmount)}</td>
                    <td style={{ ...cell, textAlign: 'center' }}>{line.gstRate != null ? pct(lineRate(line)) : DASH}</td>
                    <td style={{ ...cell, ...num }}>{money(lineTax)}</td>
                    <td style={{ ...cell, ...num }}>{money(line.lineTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Payment / terms | totals / signatures */}
        <div
          className="bill-row"
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginTop: 16, alignItems: 'start' }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Box title="Payment Type">
              <div style={{ background: C.lavenderStrong, borderRadius: 6, padding: '9px 14px', fontWeight: 700, fontSize: 13.5 }}>
                Payment Type&nbsp;&nbsp;:&nbsp;&nbsp;{paymentText}
              </div>
              {due > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                  <span>Paid: {rupee(paid)}</span>
                  <span style={{ fontWeight: 700 }}>Balance due: {rupee(due)}</span>
                </div>
              )}
            </Box>
            <Box title="Terms & Conditions">
              <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, listStyle: 'decimal' }}>
                {terms.map((t, i) => (
                  <li key={i} style={{ paddingLeft: 4 }}>
                    {t}
                  </li>
                ))}
              </ol>
            </Box>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', borderRadius: 8, overflow: 'hidden', minHeight: 50 }}>
              <div
                style={{
                  flex: 1,
                  background: C.headBg,
                  color: C.headFg,
                  fontWeight: 800,
                  fontSize: 19,
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0 18px',
                  clipPath: 'polygon(0 0, 100% 0, calc(100% - 22px) 100%, 0 100%)',
                  marginRight: -22,
                }}
              >
                Grand Total
              </div>
              <div
                style={{
                  background: C.lime,
                  color: C.limeFg,
                  fontWeight: 900,
                  fontSize: 21,
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0 16px 0 34px',
                  clipPath: 'polygon(22px 0, 100% 0, 100% 100%, 0 100%)',
                  whiteSpace: 'nowrap',
                }}
              >
                {rupee(inv.totalAmount)}
              </div>
            </div>

            <div
              style={{
                border: `1px solid ${C.border}`,
                borderRadius: 8,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                padding: '10px 0',
              }}
            >
              {[
                [`For ${shopName}`, 'Authorized Signatory'],
                ['Customer Signature', '(Name & Seal, if any)'],
              ].map(([head, foot], i) => (
                <div key={head} style={{ textAlign: 'center', padding: '0 14px', borderLeft: i === 1 ? `1px solid ${C.border}` : undefined }}>
                  <div style={{ color: C.accent, fontWeight: 700 }}>{head}</div>
                  {i === 0 && (stamp || signature) ? (
                    <div
                      style={{
                        // Signature on the left, stamp on the right, both inside the box.
                        // Same 44px as the blank signature line: adding images never makes the bill longer.
                        height: 44,
                        borderBottom: `1px solid ${C.ink}`,
                        margin: '0 6px',
                        display: 'flex',
                        alignItems: 'flex-end',
                        justifyContent: stamp && signature ? 'space-between' : 'center',
                        gap: 6,
                        overflow: 'hidden',
                      }}
                    >
                      {signature && (
                        <img
                          src={signature}
                          alt=""
                          style={{
                            minWidth: 0,
                            maxWidth: stamp ? 'calc(100% - 50px)' : '90%',
                            maxHeight: 40,
                            objectFit: 'contain',
                            marginBottom: 2,
                            filter: inkFilter,
                          }}
                        />
                      )}
                      {stamp && (
                        <img
                          src={stamp}
                          alt=""
                          style={{
                            flexShrink: 0,
                            alignSelf: 'center',
                            maxWidth: 44,
                            maxHeight: 44,
                            objectFit: 'contain',
                            opacity: 0.9,
                            filter: inkFilter,
                          }}
                        />
                      )}
                    </div>
                  ) : (
                    <div style={{ height: 44, borderBottom: `1px solid ${C.ink}`, margin: '0 6px' }} />
                  )}
                  <div style={{ marginTop: 5, fontSize: 11.5 }}>{foot}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bill-row" style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 22 }}>
          <div style={{ flex: 1, borderTop: `1.5px solid ${C.accent}` }} />
          <div style={{ color: C.deep, fontWeight: 800, fontStyle: 'italic', fontSize: 16 }}>Thank you for your business!</div>
          <div style={{ flex: 1, borderTop: `1.5px solid ${C.accent}` }} />
        </div>
        <div style={{ marginTop: 10, textAlign: 'center', fontSize: 9.5, color: C.muted, letterSpacing: 0.2 }}>
          Generated with <span style={{ fontWeight: 700 }}>Bill Pro</span> · Billing, Stock &amp; GST
        </div>
      </div>
    </div>
    </PaletteContext.Provider>
  );
};
