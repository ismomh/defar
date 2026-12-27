#!/usr/bin/env node
// Captures du studio pour docs/studio.md : node scripts/capturer-studio.mjs [--sortie docs/captures/studio]
// Demande le client construit (`npm run build` dans clients/studio, dont Playwright vient aussi). Tout part de copies
// temporaires des exemples, avec le moteur simulé : aucun projet réel, aucun appel à un service d'IA.
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { demarrerStudio } from '../src/studio/serveur.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from '../tests/studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const { values } = parseArgs({ options: { sortie: { type: 'string', default: join(racine, 'docs/captures/studio') } } });
const sortie = resolve(values.sortie);
const { chromium } = createRequire(join(racine, 'clients/studio/package.json'))('@playwright/test');

/** Pages montrées : exemple, nom du fichier, adresse, thème. Une adresse `null` est la page de revue exportée. */
const PAGES = [
  ['guichet-epreuve', '1-vue-d-ensemble', '#/'],
  ['guichet-epreuve', '2-objets-schema', '#/modele/objets/acces?vue=schema'],
  ['guichet-epreuve', '3-objets-schema-sombre', '#/modele/objets/acces?vue=schema', 'dark'],
  ['guichet-epreuve', '4-objet', '#/modele/objets/acces/NiveauAcces'],
  ['guichet-epreuve', '5-droits', '#/modele/droits/acces'],
  ['suivi-achats', '6-cycle-de-vie', '#/modele/cycles/achats/demander-achat/workflow'],
  ['gestion-salles', '7-ecran', '#/modele/ecrans/reservations/reserver-salle/reservation-detail'],
  ['gestion-salles', '8-creer-un-ecran', '#/modele/ecrans?nouveau=reservations/reserver-salle'],
  ['gestion-salles', '9-scenarios', '#/modele/scenarios'],
  ['gestion-salles', '10-assistant', '#/assistant'],
  ['gestion-salles', '11-revue-proposition', '#/propositions/p1'],
  ['gestion-salles', '12-page-de-revue', null],
  ['epreuve-documents', '13-document', '#/modele/documents/materiel/bon-de-sortie'],
];

/** Une proposition en attente, et sa page de revue ; rend le fichier exporté. */
async function preparerProposition({ origin, searchParams }) {
  const poster = async (chemin, corps) => {
    const r = await fetch(origin + chemin, { method: 'POST', headers: { 'content-type': 'application/json', 'x-defar-jeton': searchParams.get('jeton') }, body: JSON.stringify(corps) });
    if (!r.ok) throw new Error(`${chemin} : ${await r.text()}`);
    return r.json();
  };
  const p = await poster('/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
  return (await poster(`/api/propositions/${p.id}/revue`, {})).fichier;
}

mkdirSync(sortie, { recursive: true });
const temporaire = mkdtempSync(join(tmpdir(), 'defar-captures-'));
const navigateur = await chromium.launch();
try {
  for (const exemple of new Set(PAGES.map(([e]) => e))) {
    const projet = join(temporaire, exemple);
    cpSync(join(racine, 'examples', exemple), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    const studio = await demarrerStudio(projet, { catalogue: join(racine, 'examples/catalogue'), moteur: 'simule' });
    try {
      const adresse = new URL(studio.adresse);
      const revue = exemple === 'gestion-salles' ? await preparerProposition(adresse) : null;
      for (const [, nom, ancre, theme = 'light'] of PAGES.filter(([e]) => e === exemple)) {
        const page = await navigateur.newPage({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2, colorScheme: theme });
        await page.goto(ancre === null ? pathToFileURL(join(projet, '.defar/revues', revue)).href : studio.adresse + ancre, { waitUntil: 'load' });
        await page.locator('h1').first().waitFor();
        await page.waitForTimeout(1500); // fin des calculs (jeu d'essai, scénarios) et des mouvements
        await page.screenshot({ path: join(sortie, `${nom}.png`) });
        console.log(nom);
        await page.close();
      }
    } finally { await studio.fermer(); }
  }
} finally {
  await navigateur.close();
  rmSync(temporaire, { recursive: true, force: true });
}
