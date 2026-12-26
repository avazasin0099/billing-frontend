/** @type {import('tailwindcss').Config} */
const withAlpha = (variable) => `rgb(var(${variable}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Semantic tokens only — they resolve per theme via CSS variables in src/index.css.
      // Components must use these, never raw palette classes (emerald-600, #hex, …).
      colors: {
        canvas: withAlpha('--canvas'),
        surface: {
          DEFAULT: withAlpha('--surface'),
          2: withAlpha('--surface-2'),
        },
        border: {
          DEFAULT: withAlpha('--border'),
          strong: withAlpha('--border-strong'),
        },
        fg: {
          DEFAULT: withAlpha('--fg'),
          muted: withAlpha('--fg-muted'),
          subtle: withAlpha('--fg-subtle'),
        },
        primary: {
          DEFAULT: withAlpha('--primary'),
          hover: withAlpha('--primary-hover'),
          fg: withAlpha('--primary-fg'),
          soft: withAlpha('--primary-soft'),
        },
        accent: withAlpha('--accent'),
        // Lime highlight — fills only, always with `text-highlight-fg` (black).
        highlight: { DEFAULT: withAlpha('--highlight'), fg: withAlpha('--highlight-fg') },
        ring: withAlpha('--ring'),
        // Hisabrakshak logo colours: wordmark violet/lavender, logo navy, logo amber.
        brand: { word: withAlpha('--brand-word'), ink: withAlpha('--brand-ink'), amber: withAlpha('--brand-amber') },
        success: { DEFAULT: withAlpha('--success'), soft: withAlpha('--success-soft') },
        warning: { DEFAULT: withAlpha('--warning'), soft: withAlpha('--warning-soft') },
        danger: {
          DEFAULT: withAlpha('--danger'),
          hover: withAlpha('--danger-hover'),
          soft: withAlpha('--danger-soft'),
        },
        info: { DEFAULT: withAlpha('--info'), soft: withAlpha('--info-soft') },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: {
        // Standard SaaS radii: controls 8px, cards/modals 12px.
        control: '8px',
        card: '12px',
      },
      boxShadow: {
        // Soft, layered elevation (slate-tinted) instead of Tailwind's grey defaults.
        xs: '0 1px 2px 0 rgb(15 23 42 / 0.04)',
        sm: '0 1px 2px 0 rgb(15 23 42 / 0.04), 0 1px 3px 0 rgb(15 23 42 / 0.06)',
        md: '0 4px 8px -2px rgb(15 23 42 / 0.08), 0 2px 4px -2px rgb(15 23 42 / 0.04)',
        lg: '0 12px 24px -6px rgb(15 23 42 / 0.12), 0 4px 8px -4px rgb(15 23 42 / 0.06)',
        xl: '0 24px 48px -12px rgb(15 23 42 / 0.22)',
      },
    },
  },
  plugins: [
    // `touch:` = a finger is the main pointer (phones, tablets). Controls grow to the 44px
    // minimum touch target there, while mouse-driven desktops keep the compact sizes.
    ({ addVariant }) => addVariant('touch', '@media (pointer: coarse)'),
  ],
};
