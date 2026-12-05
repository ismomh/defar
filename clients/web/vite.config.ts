// Construction et serveur de développement du client web.
// Le client construit (dist/) est servi tel quel par n'importe quelle cible : les chemins sont
// relatifs à la racine du site et l'API est attendue sur la même origine, sous /api.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const SERVEUR_DE_REFERENCE = 'http://127.0.0.1:18101';

export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
  },
  server: {
    host: '127.0.0.1',
    port: 18102,
    strictPort: true,
    proxy: { '/api': SERVEUR_DE_REFERENCE },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/tests/preparation.ts'],
    restoreMocks: true,
  },
});
