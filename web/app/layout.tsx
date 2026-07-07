import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '서울시사회복지사협회 출석라벨 시스템',
  description: '서울특별시사회복지사협회 자동화 출석 체크 및 명찰(라벨) 출력 시스템',
  robots: 'noindex, nofollow', // 비공개 운영
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#008e90',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {/* Pretendard 웹폰트 */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css"
        />
      </head>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
