// Régler un écran jusqu'au bout (docs/studio.md) : ce que servent les routes des réglages et de la copie, le dossier
// montré dans l'aperçu, le dessin des graphiques. Les gestes : clients/studio/e2e/ecrans.spec.ts ; chaque réglage essayé
// avec chacun de ses choix : clients/studio/src/tests/reglages-ecran.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { copierEcran, reglagesDeLEcran } from '../src/studio/reglages-ecran.js';
import { apercuEcran } from '../src/studio/apercu.js';
import { placerNouveau } from '../src/studio/plan-ecran.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const catalogue = join(racine, 'examples/catalogue');
const espace = () => ouvrirEspace(join(racine, 'examples/suivi-achats'), { catalogue });
const ACHATS = { module: 'achats', fonctionnalite: 'traiter-commandes' };
const PILOTAGE = { ...ACHATS, ecran: 'pilotage-achats' };

test('réglages : les objets du module avec leurs champs, leurs filtres et leurs écrans, sans remarque sur un écran juste', () => {
  const r = reglagesDeLEcran(espace(), PILOTAGE);
  const demande = r.objets.find((o) => o.nom === 'DemandeAchat');
  assert.equal(demande.label, 'Demande d\'achat');
  assert.ok(demande.champs.some((c) => c.chemin === 'objet' && c.label === 'Objet'));
  assert.ok(demande.etat && demande.filtres.length && demande.ecrans.length);
  assert.deepEqual(r.remarques, []);
});

test('réglages : un champ obligatoire absent du formulaire de création est signalé avec son nom', () => {
  const e = espace();
  const formulaire = [...e.fichiers].find(([f, d]) => /features\/demander-achat\/screens\//.test(f) && d.template === 'wizard' || /nouvelle/.test(f))[0];
  const [, fonctionnalite, ecran] = /features\/([^/]+)\/screens\/([^/]+)\.json$/.exec(formulaire);
  const doc = e.fichiers.get(formulaire);
  const sansObjet = JSON.parse(JSON.stringify(doc), (_, v) => (Array.isArray(v) ? v.filter((x) => x?.field?.bind !== 'objet') : v));
  e.fichiers.set(formulaire, sansObjet);
  assert.ok(reglagesDeLEcran(e, { module: 'achats', fonctionnalite, ecran }).remarques.some((x) => /Objet/.test(x.message)));
});

test('réglages et copie : un écran inconnu ou un nom illisible sont refusés', () => {
  assert.throws(() => reglagesDeLEcran(espace(), { ...ACHATS, ecran: 'absent' }), (e) => e.status === 404);
  assert.throws(() => reglagesDeLEcran(espace(), { ...ACHATS, ecran: '../../app' }), /illisible/);
  assert.throws(() => copierEcran(espace(), { ...PILOTAGE, titre: ' ' }), /titre/);
  assert.throws(() => copierEcran(espace(), { ...PILOTAGE, titre: 'Copie', vers: 'absente' }), (e) => e.status === 404);
});

test('copie : même contenu, nom libre dans le module, écran d\'origine intact', async () => {
  const e = espace();
  const { ecran, fonctionnalite, operations } = copierEcran(e, { ...PILOTAGE, titre: 'Pilotage des achats' });
  assert.notEqual(ecran, 'pilotage-achats');
  const origine = structuredClone(e.fichiers.get('modules/achats/features/traiter-commandes/screens/pilotage-achats.json'));
  const { espace: apres = e } = (await appliquerOperations(e, operations)) ?? {};
  assert.deepEqual(apres.fichiers.get(`modules/achats/features/${fonctionnalite}/screens/${ecran}.json`).content, origine.content);
  assert.deepEqual(apres.fichiers.get('modules/achats/features/traiter-commandes/screens/pilotage-achats.json'), origine);
});

test('aperçu : les dossiers d\'une fiche se choisissent ; un nom de page inconnu rend celui d\'office', async () => {
  const lire = async (page) => (await apercuEcran(espace(), { ...ACHATS, ecran: 'fournisseur-detail' }, { catalogue, persona: null, page })).ecrans[0];
  const office = await lire(null);
  assert.ok(office.dossiers.length > 1);
  const autre = office.dossiers.find((d) => d.page !== office.fichier);
  const choisi = await lire(autre.page);
  assert.equal(choisi.fichier, autre.page);
  assert.notEqual(choisi.rendu, office.rendu);
  assert.equal((await lire('inconnu.html')).fichier, office.fichier);
});

test('placer : un indicateur rejoint les autres, un graphique va à la fin', () => {
  const composants = [{ pointeur: '/content/0', attendu: { heading: {} } }, { pointeur: '/content/1', attendu: { kpi: {} } }, { pointeur: '/content/2', attendu: { table: {} } }];
  assert.match(JSON.stringify(placerNouveau(composants, { kpi: {} }, null)), /2/);
  assert.match(JSON.stringify(placerNouveau(composants, { chart: {} }, null)), /3/);
});
