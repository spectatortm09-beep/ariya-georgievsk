/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
      },
      boxShadow: {
        sheet: '0 -10px 36px rgba(0, 0, 0, 0.16)',
        card: '0 6px 20px rgba(31, 36, 33, 0.06)',
        float: '0 10px 28px rgba(0, 0, 0, 0.22)',
      },
    },
  },
  plugins: [],
};
