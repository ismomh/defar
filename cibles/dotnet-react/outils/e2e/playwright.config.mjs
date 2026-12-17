// Parcours Playwright du client web (clients/web/e2e) joués contre le socle dotnet-react au lieu du serveur de
// référence : mêmes parcours, mêmes projets, mais chaque application est servie par l'hôte d'essai .NET
// (outils/essai.sh, base PostgreSQL distincte de celle des comparaisons), qui sert aussi clients/web/dist.
//
//   cibles/dotnet-react/outils/parcours-client-web.sh [arguments de playwright test]
//
// Ce fichier n'importe rien : il est chargé par le Playwright de clients/web (une seule copie de @playwright/test).
import { fileURLToPath } from 'node:url';

const depot = fileURLToPath(new URL('../../../..', import.meta.url));
const cible = `${depot}cibles/dotnet-react`;
const interfaceWeb = process.env.DEFAR_INTERFACE || `${depot}clients/web/dist`;
const ports = {
  'gestion-salles': Number(process.env.DEFAR_E2E_PORT_SALLES || 18381),
  'suivi-achats': Number(process.env.DEFAR_E2E_PORT_ACHATS || 18383),
  conges: Number(process.env.DEFAR_E2E_PORT_CONGES || 18385),
};
const serveur = (application) => ({
  command: `${cible}/outils/essai.sh ${application} --sans-construire`,
  cwd: depot,
  url: `http://127.0.0.1:${ports[application]}/sante`,
  reuseExistingServer: false,
  timeout: 120_000,
  env: {
    DEFAR_ESSAI_PORT: String(ports[application]),
    DEFAR_PG_BASE: `defar_dotnet_e2e_${application.replaceAll('-', '_')}`,
    DEFAR_INTERFACE: interfaceWeb,
  },
});
const executable = process.env.DEFAR_CHROMIUM || undefined;

export default {
  testDir: `${depot}clients/web/e2e`,
  outputDir: process.env.DEFAR_E2E_SORTIE || `${cible}/outils/e2e/resultats`,
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${ports['gestion-salles']}`,
    locale: 'fr-FR',
    timezoneId: 'Asia/Tokyo',
    viewport: { width: 1280, height: 800 },
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    launchOptions: executable ? { executablePath: executable } : {},
  },
  projects: [
    { name: 'gestion-salles', testIgnore: /(achats|conges)\.spec\.ts$/ },
    { name: 'suivi-achats', testMatch: /achats\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${ports['suivi-achats']}` } },
    { name: 'conges', testMatch: /conges\.spec\.ts$/, use: { baseURL: `http://127.0.0.1:${ports.conges}` } },
  ],
  webServer: [serveur('gestion-salles'), serveur('suivi-achats'), serveur('conges')],
};
