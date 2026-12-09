import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  root: 'client',
  publicDir: '../public',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'ajo-emblem-512.png',
        'ajo-apple-touch-icon.png',
        'ajo-icon-192.png',
        'ajo-icon-512.png',
        'ajo-icon-maskable-512.png',
        'icon.svg',
      ],
      manifest: {
        id: '/',
        name: 'AJO ComFi',
        short_name: 'AJO ComFi',
        description:
          'Rotating savings circles, community lending, Celo stablecoins, and autonomous Bee Agents.',
        theme_color: '#115734',
        background_color: '#070d09',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/ajo-icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/ajo-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/ajo-icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        navigateFallbackDenylist: [
          /^\/auth\//,
          /^\/wallet\//,
          /^\/communities\//,
          /^\/lending\//,
          /^\/celo\//,
          /^\/agents\//,
          /^\/kyc\//,
          /^\/notifications/,
          /^\/ajo-score\//,
          /^\/storage\//,
          /^\/\.well-known\//,
          /^\/health/,
        ],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
