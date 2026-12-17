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
    // Découpage (docs/client-web.md, « Découpage du paquet ») : les pages et les composants lourds sont
    // chargés à la demande (import() dans App.tsx et rendu/index.ts) ; React, le routeur et TanStack
    // Query, chargés par toutes les pages et rarement mis à jour, forment un morceau à part que le
    // navigateur garde en cache d'une version du client à l'autre. Ant Design n'est pas regroupé : un
    // groupe le chargerait en entier dès la page de connexion, tableaux et calendriers compris.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router|@tanstack)[\\/]/ }],
        },
      },
    },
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
