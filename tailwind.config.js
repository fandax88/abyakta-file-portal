/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Syne"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        // Signal Volt Orange (Grafana x Neo-Industrial Gen-Z — anti AI blue/purple slop)
        lab: {
          50: '#fff7ed',
          100: '#ffedd5',
          200: '#fed7aa',
          300: '#fdba74',
          400: '#fb923c',
          500: '#ff5c1a',
          600: '#ea580c',
          700: '#c2410c',
          800: '#9a3412',
          900: '#7c2d12',
          950: '#431407',
        },
        volt: {
          400: '#bef264',
          500: '#a3e635',
          600: '#65a30d',
        },
      },
      boxShadow: {
        surface: 'var(--shadow-surface)',
        hover: 'var(--shadow-hover)',
        brutal: '2px 2px 0px var(--hard-shadow)',
        'brutal-sm': '1.5px 1.5px 0px var(--hard-shadow)',
      },
    },
  },
  plugins: [],
};
