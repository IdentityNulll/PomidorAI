/** @type {import('tailwindcss').Config} */

// Warm & earthy: olive leaves, soil browns, cream paper, terracotta tomato.
// The scale NAMES (leaf, ink, night, tomato) are kept from the first design,
// so every existing component picks up the new look through its classes.
// Every text/background pairing in use clears WCAG 4.5:1 - checked by script,
// because warm browns are easy to get too faint for a phone in sunlight.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        // Olive green: the plant.
        leaf: {
          50: '#F3F5EA',
          100: '#E5EAD0',
          200: '#D4DDB2',
          300: '#B4C383',
          400: '#93A65B',
          500: '#728A3E',
          600: '#5A6E31',
          700: '#45552A',
          800: '#33401F',
          900: '#252E17',
        },
        // Terracotta: the tomato, and the one call to action.
        tomato: {
          50: '#FCEFE9',
          100: '#F8DDD1',
          200: '#EFB9A3',
          300: '#E59474',
          400: '#D9704C',
          500: '#C9552D',
          600: '#B8441F',
          700: '#923716',
          800: '#722B11',
        },
        // Warm neutrals: cream paper through to soil.
        ink: {
          50: '#F6F1E6',
          100: '#EDE5D4',
          200: '#DDD1B9',
          300: '#C6B79A',
          400: '#A89A80',
          500: '#6E624C',
          600: '#574C3B',
          700: '#42392C',
          800: '#2E2820',
          900: '#221D16',
        },
        // Dark mode: night soil.
        night: {
          600: '#4A4235',
          700: '#363026',
          800: '#26221B',
          900: '#1A1712',
        },
        paper: '#FFFCF5',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(46,40,32,0.06), 0 8px 24px -12px rgba(46,40,32,0.18)',
        lift: '0 2px 4px rgba(46,40,32,0.08), 0 16px 32px -16px rgba(46,40,32,0.30)',
      },
    },
  },
  plugins: [],
};
