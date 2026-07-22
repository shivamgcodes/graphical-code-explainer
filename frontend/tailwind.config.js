/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0d0d0d',
        surface: {
          DEFAULT: '#1a1a2e', // node card body (rest)
          hi: '#1e1e34', // hovered/selected card lift
          raised: '#20203a',
          panel: '#111118', // right side panel
          pill: '#14141f', // edge midpoint label pill
          tooltip: '#16161f', // hover tooltip
        },
        hairline: {
          DEFAULT: '#2a2a3e',
          soft: '#232333',
        },
        edge: {
          DEFAULT: '#3a3a5c',
          active: '#7a7afc',
        },
        ink: {
          DEFAULT: '#f4f4f8', // node names — near-white
          muted: '#d6d6e0', // descriptions — high contrast, the text that matters most
          faint: '#aeaec0', // signatures, meta — still clearly readable
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        'card-sm': '10px', // function
        'card-md': '12px', // module / class
        'card-lg': '14px', // package
        card: '12px',
      },
      boxShadow: {
        // Depth from light (bevel), not invisible black drop on #0d0d0d.
        card:
          'inset 0 1px 0 rgba(255,255,255,0.06), inset 0 -1px 0 rgba(0,0,0,0.35), 0 8px 24px -8px rgba(0,0,0,0.50)',
        panel: '-12px 0 40px rgba(0,0,0,0.50)',
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.22, 1, 0.36, 1)', // camera settle
        ui: 'cubic-bezier(0.4, 0, 0.2, 1)', // hover / state
      },
      transitionDuration: {
        hover: '140ms',
        state: '90ms',
        camera: '300ms',
      },
    },
  },
  plugins: [],
}
