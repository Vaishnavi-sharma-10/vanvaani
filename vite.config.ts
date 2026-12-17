import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const hmrDisabled = process.env.DISABLE_HMR === 'true';
  const appUrl = (process.env.APP_URL || '').trim();
  const isHttpsPreview = appUrl.startsWith('https://');
  const port = Number(process.env.PORT || 3000);

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port,
      allowedHosts: true as const,
      // Keep the HMR WebSocket channel enabled so Vite 8's /@vite/client connects cleanly;
      // disable filesystem watching when DISABLE_HMR=true to prevent flickering during edits.
      hmr: true,
      ws: isHttpsPreview
        ? {
            protocol: 'wss',
            clientPort: 443,
          }
        : {},
      watch: hmrDisabled ? null : {},
    },
  };
});
