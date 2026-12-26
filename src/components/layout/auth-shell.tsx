import React from 'react';
import { BarChart3, Boxes, CloudOff, ReceiptIndianRupee, ShieldCheck } from 'lucide-react';

const FEATURES = [
  { icon: ReceiptIndianRupee, title: 'Fast counter billing', text: 'GST bills in seconds, printed on A4 or thermal paper.' },
  { icon: Boxes, title: 'Stock that keeps itself', text: 'Every sale and purchase updates stock, with low-stock alerts.' },
  { icon: CloudOff, title: 'Works offline', text: 'Keep billing when the internet drops. Bills sync when it is back.' },
  { icon: BarChart3, title: 'Reports and GST', text: 'Sales, dues, expenses and GSTR-ready summaries in one place.' },
];

/**
 * Split-screen layout for sign-in and sign-up, the standard SaaS auth pattern:
 * a brand panel on the left (large screens only) and the form on the right.
 */
export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex min-h-screen bg-canvas">
    <aside className="relative hidden w-[42%] max-w-xl shrink-0 overflow-hidden bg-brand-ink text-white lg:block">
      {/* Soft violet glow from the logo colour, then a faint grid: decoration only */}
      <div className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-primary/30 blur-3xl" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.08]"
        style={{
          backgroundImage:
            'linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)',
          backgroundSize: '32px 32px',
          maskImage: 'radial-gradient(ellipse at top left, black 30%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse at top left, black 30%, transparent 75%)',
        }}
        aria-hidden="true"
      />
      <div className="sticky top-0 flex h-screen flex-col justify-between p-10 xl:p-12">
        {/* Official logo, dark-background version */}
        <img src="/brand/hisabrakshak-logo-dark.svg" alt="Hisabrakshak: Billing, Inventory, GST" className="-ml-3 h-28 w-auto self-start" />

        <div>
          <h2 className="max-w-md text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Billing, stock and GST for your shop, in one place.
          </h2>
          <ul className="mt-10 space-y-6">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-white/10 ring-1 ring-inset ring-white/20">
                  <Icon className="size-5 text-brand-amber" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-white/90">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="flex items-center gap-2 text-sm text-white/90">
          <ShieldCheck className="size-4 shrink-0 text-brand-amber" aria-hidden="true" />
          Your data stays private to your shop. Staff see only what their role allows.
        </p>
      </div>
    </aside>

    <div className="flex min-w-0 flex-1 justify-center overflow-y-auto px-4 py-6 sm:px-8 sm:py-10">
      <div className="my-auto flex w-full justify-center">{children}</div>
    </div>
  </div>
);
