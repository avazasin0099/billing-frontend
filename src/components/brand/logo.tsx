import React, { useId } from 'react';
import { cn } from '@/lib/utils';

/*
 * Hisabrakshak brand mark: the tilted receipt with the ₹ sign and the amber check.
 * Drawn from the official logo files (public/brand/hisabrakshak-logo-*.svg). Its colours are
 * fixed brand colours, not theme tokens, so the mark looks the same in light and dark mode.
 */
export const LogoMark: React.FC<{ className?: string; title?: string }> = ({ className, title }) => {
  const maskId = `hr-cut-${useId().replace(/:/g, '')}`; // unique per instance (several marks per page)
  return (
    <svg
      viewBox="4 2 66 70"
      className={cn('shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="-10" y="-10" width="100" height="100">
          <rect x="-10" y="-10" width="100" height="100" fill="#fff" />
          <circle cx="54" cy="55" r="14.5" fill="#000" />
        </mask>
      </defs>
      <g transform="rotate(-6 36 36)">
        <g mask={`url(#${maskId})`}>
          <path d="M16 8H56V62L48 67 40 62 32 67 24 62 16 67Z" fill="#7E38ED" stroke="#7E38ED" strokeWidth="4" strokeLinejoin="round" />
          <path
            d="M25 17H47M25 24H47M28 17H34C45 17 45 31 34 31H28L40 46"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M23 54H35" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" opacity="0.6" />
        </g>
        <circle cx="54" cy="55" r="11" fill="#FBBF24" />
        <path d="M49 55 53 59 60 51" fill="none" stroke="#1A1033" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
};

/** "Hisabrakshak" set like the logo: "Hisab" in ink, "rakshak" in brand violet (lavender in dark mode). */
export const Wordmark: React.FC<{ className?: string }> = ({ className }) => (
  <span className={cn('font-extrabold tracking-tight', className)}>
    <span className="text-fg">Hisab</span>
    <span className="text-brand-word">rakshak</span>
  </span>
);

export const BRAND_NAME = 'Hisabrakshak';
export const BRAND_TAGLINE = 'Billing · Inventory · GST';
