import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // 서울특별시사회복지사협회 브랜드 컬러 (#008e90) 기반 청록 팔레트
        primary: {
          50:  '#e6f6f6',
          100: '#cceded',
          200: '#99dcdd',
          300: '#66cacc',
          400: '#33b8ba',
          500: '#00a6a8',
          600: '#009a9c',
          700: '#008e90', // 협회 대표색
          800: '#00696b',
          900: '#004647',
        },
      },
      fontFamily: {
        sans: ['Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
