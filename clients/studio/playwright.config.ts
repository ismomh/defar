// Parcours du nouveau studio : la galerie du système « Atelier », servie par Vite, et le client construit (dist/), servi par
// le vrai studio local sur la copie d'un projet d'exemple (e2e/outils.ts). Lancer : npm run build && npm run e2e
import { defineConfig } from '@playwright/test';

const PORT_GALERIE = 18112;
export default defineConfig({
  testDir: 'e2e',
  outputDir: process.env.DEFAR_E2E_SORTIE || 'test-results',
  fullyParallel: true,
  workers: 4,
  forbidOnly: true,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { locale: 'fr-FR', actionTimeout: 10_000, viewport: { width: 1360, height: 860 }, trace: 'off', video: 'off', screenshot: 'off', launchOptions: process.env.DEFAR_CHROMIUM ? { executablePath: process.env.DEFAR_CHROMIUM } : {} },
  webServer: { command: `npx vite --port ${PORT_GALERIE} --strictPort`, url: `http://127.0.0.1:${PORT_GALERIE}/galerie.html`, reuseExistingServer: false, timeout: 30_000 },
});
