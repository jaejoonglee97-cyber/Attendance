import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Vercel 배포 최적화
  poweredByHeader: false,
  // html5-qrcode 등 브라우저 전용 패키지 SSR 제외
  experimental: {
    serverComponentsExternalPackages: [],
  },
};

export default nextConfig;
