import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app from /stash/. Override with BASE_PATH for other hosts.
const base = process.env.BASE_PATH ?? '/stash/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Stash',
        short_name: 'Stash',
        description: 'Catalogue suas coleções · Catalog your collections',
        lang: 'pt-BR',
        theme_color: '#2F5D50',
        background_color: '#F4F3EF',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
        // The photo text reader is big, so it's downloaded on first use and then kept for offline.
        globIgnores: ['**/tesseract-core*', '**/worker.min*'],
        navigateFallback: 'index.html',
        // Covers shown straight from Google Books or Open Library stay visible offline.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(?:tesseract-core|worker\.min|eng\.traineddata)/,
            handler: 'CacheFirst',
            options: { cacheName: 'photo-reader', expiration: { maxEntries: 6 } }
          },
          {
            urlPattern: ({ url }) =>
              url.hostname === 'books.google.com' ||
              url.hostname === 'covers.openlibrary.org' ||
              url.hostname.endsWith('.archive.org') ||
              url.hostname === 'archive.org' ||
              url.hostname === 'coverartarchive.org' ||
              url.hostname.endsWith('.openproductsfacts.org'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'book-covers',
              expiration: { maxEntries: 2000, maxAgeSeconds: 365 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ],
  build: {
    rolldownOptions: {
      output: {
        // The photo text reader asks for its data file by name.
        assetFileNames: (a) =>
          a.names.includes('eng.traineddata.gz') ? 'assets/[name][extname]' : 'assets/[name]-[hash][extname]'
      }
    }
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test-setup.ts']
  }
});
