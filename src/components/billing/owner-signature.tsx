import React from 'react';
// Bundled with the app (works offline, prints and exports to PDF the same on every device).
import '@fontsource/great-vibes/latin-400.css';

export const SIGNATURE_FONT = "'Great Vibes', 'Segoe Script', 'Brush Script MT', cursive";
export const OWNER_TITLE = 'Owner & Authorized Signatory';

// Start loading the font now, so it is ready before the first bill is printed or saved as PDF.
if (typeof document !== 'undefined') {
  (document as any).fonts?.load?.(`32px ${SIGNATURE_FONT}`)?.catch?.(() => undefined);
}

/** Words that come before the name people sign with ("Muhammad Rahat Khan" signs "Rahat"). */
const PREFIXES = new Set([
  'mr', 'mrs', 'ms', 'miss', 'dr', 'er', 'adv', 'prof', 'md', 'mohd', 'muhammad', 'mohammad', 'mohammed',
  'muhammed', 'sri', 'shri', 'shree', 'smt', 'kumari', 'km',
]);

/** The name written as the signature: the first name, skipping titles such as "Md." or "Shri". */
export function signatureName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const first = words.find((w) => !PREFIXES.has(w.replace(/\./g, '').toLowerCase()));
  const name = first || words[0] || '';
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

/** Handwritten-style signature of the owner, for the signatory line of a bill. */
export const SignatureMark: React.FC<{ ownerName: string; mono?: boolean; fontSize?: number }> = ({
  ownerName,
  mono = false,
  fontSize = 34,
}) => (
  <span
    style={{
      display: 'inline-block',
      fontFamily: SIGNATURE_FONT,
      fontSize,
      lineHeight: 1,
      color: mono ? '#111111' : '#1f2a44',
      transform: 'rotate(-4deg)',
      whiteSpace: 'nowrap',
    }}
  >
    {signatureName(ownerName)}
  </span>
);

/** The owner's name in capitals and their title, printed under the signature line. */
export const OwnerNameBlock: React.FC<{ ownerName: string; accent: string; muted?: string; title?: string }> = ({
  ownerName,
  accent,
  muted,
  title = OWNER_TITLE,
}) => (
  <div style={{ lineHeight: 1.25 }}>
    {/* One line always (long names get smaller letters), so the bill's two signature lines stay level. */}
    <div
      style={{
        color: accent,
        fontWeight: 600,
        fontSize: Math.max(9, Math.min(12.5, 150 / (Math.max(1, ownerName.length) * 0.72))),
        letterSpacing: 0.4,
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {ownerName}
    </div>
    <div style={{ fontSize: 10.5, color: muted }}>{title}</div>
  </div>
);
