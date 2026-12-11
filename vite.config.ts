import tailwindcss from '@tailwindcss/vite';
import babel from '@rolldown/plugin-babel';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({command}) => {
  return {
    plugins: [
      command === 'serve' &&
        babel({
          include: [/\.[jt]sx(?:$|\?)/],
          plugins: [['@locator/babel-jsx/dist', {env: 'development'}]],
        }),
      react(),
      tailwindcss(),
    ].filter(Boolean),
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/ai': {
          target: 'https://apim-kisandost-dev.azure-api.net',
          changeOrigin: true,
          ws: true,
          secure: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin');
              proxyReq.removeHeader('referer');
              proxyReq.removeHeader('if-none-match');
              proxyReq.removeHeader('if-modified-since');
            });
            proxy.on('proxyRes', (proxyRes) => {
              proxyRes.headers['cache-control'] = 'no-store';
              delete proxyRes.headers.etag;
            });
          },
        },
        '/api': {
          target: 'https://ksheerabdidairy.com',
          changeOrigin: true,
          secure: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin');
              proxyReq.removeHeader('referer');
              proxyReq.removeHeader('if-none-match');
              proxyReq.removeHeader('if-modified-since');
            });
            proxy.on('proxyRes', (proxyRes) => {
              proxyRes.headers['cache-control'] = 'no-store';
              delete proxyRes.headers.etag;
            });
          },
        },
      },
    },
    preview: {
      proxy: {
        '/ai': {
          target: 'https://apim-kisandost-dev.azure-api.net',
          changeOrigin: true,
          ws: true,
          secure: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin');
              proxyReq.removeHeader('referer');
              proxyReq.removeHeader('if-none-match');
              proxyReq.removeHeader('if-modified-since');
            });
            proxy.on('proxyRes', (proxyRes) => {
              proxyRes.headers['cache-control'] = 'no-store';
              delete proxyRes.headers.etag;
            });
          },
        },
        '/api': {
          target: 'https://ksheerabdidairy.com',
          changeOrigin: true,
          secure: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('origin');
              proxyReq.removeHeader('referer');
              proxyReq.removeHeader('if-none-match');
              proxyReq.removeHeader('if-modified-since');
            });
            proxy.on('proxyRes', (proxyRes) => {
              proxyRes.headers['cache-control'] = 'no-store';
              delete proxyRes.headers.etag;
            });
          },
        },
      },
    },
  };
});
