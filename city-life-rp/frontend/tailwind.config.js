/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          900: '#080a0f',
          800: '#0d1017',
          700: '#12161f',
          600: '#171c27',
          500: '#1e2532',
        },
        brand: {
          400: '#5cc8ff',
          500: '#2aa8f2',
          600: '#1b82c4',
        },
        danger: '#ef4444',
        warn: '#f59e0b',
        ok: '#22c55e',
      },
      fontFamily: {
        display: ['"Rajdhani"', '"Noto Sans KR"', 'system-ui', 'sans-serif'],
        sans: ['Inter', '"Noto Sans KR"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Noto Sans KR"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        hud: '0 10px 40px -12px rgba(0,0,0,0.85)',
        glow: '0 0 32px -8px rgba(42,168,242,0.55)',
      },
      keyframes: {
        fadeIn: { '0%': { opacity: '0', transform: 'translateY(6px)' }, '100%': { opacity: '1', transform: 'none' } },
        pulseSoft: { '0%,100%': { opacity: '0.6' }, '50%': { opacity: '1' } },
      },
      animation: {
        fadeIn: 'fadeIn 180ms ease-out',
        pulseSoft: 'pulseSoft 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
