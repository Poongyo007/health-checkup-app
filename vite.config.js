import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Actions 워크플로우 이름으로 웹 배포와 APK 빌드를 자동 구분
const isPagesDeploy =
  process.env.GITHUB_WORKFLOW === 'Deploy Web App to GitHub Pages';
const isApkBuild = process.env.GITHUB_WORKFLOW === 'Build Android APK';

const basePath = isPagesDeploy ? '/health-checkup-app/' : './';

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      disable: isApkBuild, // APK 내부에서는 Service Worker 캐시 충돌 방지
      registerType: 'autoUpdate', // 코드 수정 배포 시 백그라운드 자동 업데이트
      includeAssets: ['icon.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: '내 건강검진 수첩',
        short_name: '건강검진수첩',
        description: '건강검진 기록 및 체성분·인바디 추적 PWA',
        theme_color: '#2563eb',
        background_color: '#f8fafc',
        display: 'standalone', // 브라우저 주소창 제거 (네이티브 앱 화면)
        scope: basePath,
        start_url: basePath,
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // 정적 리소스 및 pdfjs-dist 워커(.mjs)까지 오프라인 사전 캐싱
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,wasm}'],
        // PDF 파싱 라이브러리 등 대용량 번들(기본 2MB 초과) 캐싱 실패 방지
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MB
      },
    }),
  ],
});