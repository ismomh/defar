// Tests de bout en bout : le client construit (dist/) est servi par le serveur de référence, qui
// exécute l'application d'exemple en mode essai. Lancer : DEFAR_CHROMIUM=… npm run e2e
import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('../..', import.meta.url));
// Trois applications d'exemple et les projets d'épreuve des documents, de la reprise et du cloisonnement, un serveur chacun : le même client construit les sert tous.
const PORT = 18101;
const PORT_ACHATS = 18103;
const PORT_CONGES = 18105;
const PORT_DOCUMENTS = 18107;
const PORT_REPRISE = 18109;
// Galerie des composants : page de développement, servie par Vite, absente du client construit.
const PORT_GALERIE = 18111;
const PORT_CLOISONNEMENT = 18113;
const serveur = (application: string, port: number) => ({
  command: `node bin/essayer.js examples/${application} -c examples/catalogue --port ${port} --interface clients/web/dist`,
  cwd: racine,
  url: `http://127.0.0.1:${port}/sante`,
  reuseExistingServer: false,
  timeout: 30_000,
});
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
  projects: [
    { name: 'gestion-salles', testIgnore: /(achats|conges|documents|reprise|cloisonnement|galerie)\.spec\.ts$/ },
    { name: 'suivi-achats', testMatch: /achats\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${PORT_ACHATS}` } },
    { name: 'conges', testMatch: /conges\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${PORT_CONGES}` } },
    { name: 'epreuve-documents', testMatch: /documents\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${PORT_DOCUMENTS}` } },
    { name: 'epreuve-reprise', testMatch: /reprise\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${PORT_REPRISE}` } },
    { name: 'epreuve-cloisonnement', testMatch: /cloisonnement\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${PORT_CLOISONNEMENT}` } },
    { name: 'galerie', testMatch: /galerie\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${PORT_GALERIE}` } },
  ],
  webServer: [serveur('gestion-salles', PORT), serveur('suivi-achats', PORT_ACHATS), serveur('conges', PORT_CONGES), serveur('epreuve-documents', PORT_DOCUMENTS), serveur('epreuve-reprise', PORT_REPRISE), serveur('epreuve-cloisonnement', PORT_CLOISONNEMENT), {
    command: `npx vite --port ${PORT_GALERIE} --strictPort`,
    url: `http://127.0.0.1:${PORT_GALERIE}/galerie.html`,
    reuseExistingServer: false,
    timeout: 30_000,
  }],
});
