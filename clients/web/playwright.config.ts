// Tests de bout en bout : le client construit (dist/) est servi par le serveur de référence, qui
// exécute l'application d'exemple en mode essai. Lancer : DEFAR_CHROMIUM=… npm run e2e
import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('../..', import.meta.url));
const PORT = 18101;
const executable = process.env.DEFAR_CHROMIUM || undefined;

export default defineConfig({
  testDir: 'e2e',
  outputDir: process.env.DEFAR_E2E_SORTIE || 'test-results',
  // Les parcours partagent les données du serveur : ils se jouent un par un, chacun après une réinitialisation.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'fr-FR',
    // Le fuseau du navigateur diffère exprès de celui de l'application : les dates-heures doivent
    // s'afficher et se saisir dans le fuseau de l'application.
    timezoneId: 'Asia/Tokyo',
    viewport: { width: 1280, height: 800 },
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    launchOptions: executable ? { executablePath: executable } : {},
  },
  webServer: {
    command: `node bin/essayer.js examples/gestion-salles -c examples/catalogue --port ${PORT} --interface clients/web/dist`,
    cwd: racine,
    url: `http://127.0.0.1:${PORT}/sante`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
