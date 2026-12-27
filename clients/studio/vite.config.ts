// Construction du client du studio. Les chemins sont relatifs : il est servi sous un dossier du studio local ou d'un
// projet du Studio Web (src/studio/nouveau.js), d'après dist/fichiers.json, la liste fermée que cette construction écrit.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

const listeFermee = (): Plugin => ({
  name: 'defar-liste-fermee',
  generateBundle: { order: 'post', handler(_, paquet) {
    const fichiers = Object.keys(paquet).filter((f) => f !== 'index.html').sort();
    this.emitFile({ type: 'asset', fileName: 'fichiers.json', source: `${JSON.stringify(fichiers, null, 1)}\n` });
  } },
});

export default defineConfig({
  base: './',
  plugins: [react(), listeFermee()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|@tanstack)[\\/]/ }] } } },
  },
  server: { host: '127.0.0.1', port: 18112, strictPort: true, fs: { allow: ['../..'] }, proxy: { '/api': process.env.DEFAR_STUDIO ?? 'http://127.0.0.1:4173' } },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'], setupFiles: ['src/tests/preparation.ts'], restoreMocks: true },
});
