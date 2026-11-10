/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'gis-bg': '#0f1117',
        'gis-panel': '#1a1f2e',
        'gis-panel-alt': '#141824',
        'gis-border': '#2a3045',
        'gis-accent': '#3b82f6',
        'gis-green': '#22c55e',
        'gis-orange': '#f97316',
        'gis-red': '#ef4444',
        'gis-gray': '#6b7280',
        'gis-text': '#e2e8f0',
        'gis-muted': '#94a3b8',
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      }
    },
  },
  plugins: [],
}

