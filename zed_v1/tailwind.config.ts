import type { Config } from 'tailwindcss'

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'zed-primary': '#64748b',
        'zed-secondary': '#475569',
        'zed-accent': '#334155',
        'zed-background': '#f8fafc',
        'zed-surface': '#f1f5f9',
        'zed-border': '#e2e8f0',
      },
      backdropBlur: {
        'xs': '2px',
      },
    },
  },
  plugins: [],
} satisfies Config
