import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import demo from './firebase-applet-config.json';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode, command}) => {
  const live = command === 'build' && mode === 'live';
  const env = loadEnv(mode, process.cwd(), 'POMO_');
  const firebase = live ? {
    projectId: env.POMO_PROJECT_ID,
    firestoreDatabaseId: env.POMO_DATABASE_ID,
    authDomain: env.POMO_AUTH_DOMAIN,
    apiKey: env.POMO_WEB_API_KEY,
    appId: env.POMO_APP_ID,
  } : demo;
  if (live && (Object.values(firebase).some(value => !value?.trim()) ||
      firebase.projectId.startsWith('demo-') || firebase.apiKey === demo.apiKey)) {
    throw new Error('Configuración Firebase real incompleta. Revisá DEPLOY.md');
  }
  const adminEmail = (live && env.POMO_ADMIN_EMAIL?.trim()) || 'admin@example.invalid';
  const aiEmails = live && env.POMO_AI_ALLOWED_EMAILS
    ? env.POMO_AI_ALLOWED_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
    : ['admin@example.invalid', 'assistant@example.invalid'];
  return {
    define: {
      __POMO_FIREBASE__: JSON.stringify(firebase),
      __POMO_ADMIN_EMAIL__: JSON.stringify(adminEmail),
      __POMO_AI_EMAILS__: JSON.stringify(aiEmails),
    },
    plugins: [
      {
        name: 'pomotask-target',
        apply: 'build',
        generateBundle() {
          this.emitFile({type: 'asset', fileName: 'target.json',
            source: JSON.stringify({projectId: firebase.projectId, database: firebase.firestoreDatabaseId})});
        },
      },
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
