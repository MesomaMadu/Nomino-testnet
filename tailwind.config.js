/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './preview.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        ink: '#1d2330',
        body: '#4b5563',
        mute: '#5f6672',
        canvas: '#f5f6f9',
        chip: '#eceef3',
        line: '#d5d8e0',
        hair: '#eceef3',
        brand: '#2563eb',
        brandSoft: '#eaf1ff',
        mint: '#3fd6a6',
        good: '#0f7a4d',
        goodSoft: '#e3f9ee',
        bad: '#b42318',
        badSoft: '#fdeaea',
      },
      borderRadius: { card: '18px', sheet: '24px' },
      boxShadow: {
        tile: '0 2px 10px rgba(30,50,90,.05)',
        nav: '0 8px 28px rgba(30,50,90,.12)',
        fab: '0 8px 24px rgba(59,130,246,.45)',
      },
    },
  },
  plugins: [],
}
