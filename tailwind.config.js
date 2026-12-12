/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'deep-teal': {
          50: '#eefafa',
          100: '#d7f2f1',
          200: '#b0e4e3',
          300: '#7bcfce',
          400: '#49b5b5',
          500: '#239999',
          600: '#147d7e',
          700: '#116466',
          800: '#105255',
          900: '#104548',
          950: '#062d31',
        },
      },
    },
  },
  plugins: [],
};
