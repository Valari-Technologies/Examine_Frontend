import type { Config } from 'tailwindcss';

/**
 * Design tokens for Examine.
 *
 * Every value reads a CSS variable declared in src/index.css, so the palette
 * has exactly one home. Change a variable there and the whole product follows —
 * utilities (`text-muted`), component classes (`.ex-panel`) and inline tints
 * alike.
 */
const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: 'rgb(var(--ex-brand) / <alpha-value>)',
          dark: 'rgb(var(--ex-brand-dark) / <alpha-value>)',
          light: 'rgb(var(--ex-brand-light) / <alpha-value>)',
          tint: 'rgb(var(--ex-brand-tint) / <alpha-value>)',
        },
        // Coral, in two weights. `accent` is the bright one: rules, fills,
        // borders and display numerals of 24px or more. `accent.ink` is the
        // deep one, for coral text below that size — the bright coral holds
        // 3:1 on cream, which large type can use and small type cannot.
        accent: {
          DEFAULT: 'rgb(var(--ex-accent) / <alpha-value>)',
          ink: 'rgb(var(--ex-accent-ink) / <alpha-value>)',
          tint: 'rgb(var(--ex-accent-tint) / <alpha-value>)',
        },
        green: 'rgb(var(--ex-green) / <alpha-value>)',
        red: 'rgb(var(--ex-red) / <alpha-value>)',
        amber: 'rgb(var(--ex-amber) / <alpha-value>)',
        ink: 'rgb(var(--ex-ink) / <alpha-value>)',
        muted: 'rgb(var(--ex-muted) / <alpha-value>)',
        faint: 'rgb(var(--ex-faint) / <alpha-value>)',
        line: 'rgb(var(--ex-line) / <alpha-value>)',
        page: 'rgb(var(--ex-page) / <alpha-value>)',
        soft: 'rgb(var(--ex-soft) / <alpha-value>)',
      },
      borderRadius: {
        // Crisp, not pillowy. Hairlines and right angles do the work here;
        // large radii would make the whole thing read as a consumer app.
        sm: '2px',
        DEFAULT: '4px',
        md: '4px',
        lg: '6px',
        xl: '10px',
        '2xl': '14px',
      },
      boxShadow: {
        card: '0 1px 2px -1px rgb(var(--ex-ink) / 0.06)',
        lift: '0 10px 30px -18px rgb(var(--ex-ink) / 0.28)',
        pop: '0 24px 60px -32px rgb(var(--ex-ink) / 0.35)',
      },
      maxWidth: {
        content: '1080px',
        narrow: '440px',
        prose: '640px',
      },
      fontFamily: {
        // The display face is a serif, and it is the brand. No download: every
        // platform in the stack already has one of these.
        serif: [
          '"Iowan Old Style"',
          '"Palatino Linotype"',
          'Palatino',
          '"Book Antiqua"',
          'Georgia',
          'Cambria',
          '"Times New Roman"',
          'serif',
        ],
        sans: [
          '"Segoe UI Variable Text"',
          '"Segoe UI"',
          'system-ui',
          '-apple-system',
          'Inter',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'Consolas', 'Monaco', 'Menlo', 'monospace'],
      },
      keyframes: {
        'ex-rise': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'none' },
        },
        'ex-fade': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'ex-draw': {
          from: { transform: 'scaleX(0)' },
          to: { transform: 'scaleX(1)' },
        },
      },
      animation: {
        rise: 'ex-rise 0.5s cubic-bezier(0.22, 1, 0.36, 1) both',
        fade: 'ex-fade 0.3s ease-out both',
        draw: 'ex-draw 0.7s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};

export default config;
