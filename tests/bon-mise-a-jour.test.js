// Bon de livraison d'une mise à jour (docs/conception-mise-a-jour.md, M11) : décisions, renommages, répétition, réserves
// et lignes « Hors du champ » (src/fabrication/bon-mise-a-jour.js), puis les mêmes réserves dites par le studio.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bonEnMarkdown } from '../src/fabrication/bon.js';
import { decrireMiseAJour, miseAJourEnMarkdown, SANS_VERSION, VOLUMES } from '../src/fabrication/bon-mise-a-jour.js';
import { fabriquer } from '../src/fabrication/chaine.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { declarerEnService, deciderMiseAJour, deposerRepetition, lireArchive, livraisonArchivee, preparerVersion } from '../src/mise-a-jour/versions.js';
import { decrireReserve } from '../src/studio/reserves.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire; let dossier;
before(() => {
  temporaire = mkdtempSync(join(tmpdir(), 'defar-test-bon-maj-'));
  dossier = join(temporaire, 'salles');
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
});
after(() => rmSync(temporaire, { recursive: true, force: true }));
const modifier = (fichier, f) => {
  const doc = JSON.parse(readFileSync(join(dossier, fichier), 'utf8'));
  f(doc);
  writeFileSync(join(dossier, fichier), JSON.stringify(doc, null, 2));
};
const decrire = async () => decrireMiseAJour({ dossierProjet: dossier, modele: resoudreProjet(await chargerProjet(dossier, { catalogue: CATALOGUE })).modele });
const preparer = () => preparerVersion(dossier, { catalogue: CATALOGUE });
const titres = (reserves) => reserves.map((r) => decrireReserve(r).titre);

test('de la première version à une mise à jour répétée : le bon dit à chaque étape ce qui manque', async () => {
  assert.deepEqual(await decrire(), { section: null, reserves: [], horsChamp: [SANS_VERSION] });
  await preparer();
  declarerEnService(dossier, '0.1.0');
  assert.deepEqual(await decrire(), { section: null, reserves: [], horsChamp: [] }, 'la version en service, refabriquée, ne met rien à jour');

  modifier('app.json', (a) => { a.version = '0.2.0'; });
  modifier('modules/reservations/domain.json', (d) => { d.entities.Salle.attributes.etage = { type: 'integer', label: 'Étage', required: true }; });
  modifier('modules/reservations/data/salles.json', (d) => { for (const r of d.rows) r.etage = 1; });
  modifier('modules/reservations/features/reserver-salle/workflow.json', (w) => { Object.values(w.approvals)[0].steps.unshift({ label: 'Sécurité', approver: { role: 'gestionnaire' } }); });
  let vu = await decrire();
  assert.deepEqual(titres(vu.reserves), ['La mise à jour n\'est pas préparée', 'Des données existantes attendent votre décision', 'La mise à jour n\'a pas été essayée sur une copie des données', 'Des demandes en cours changent de chemin']);
  assert.deepEqual([vu.section.preparee, vu.section.decisions.map((d) => d.reponse), vu.horsChamp], [false, [null, null], [VOLUMES]]);

  const { plan } = await preparer();
  const question = (code) => plan.lines.find((l) => l.question && l.code === code).question;
  deciderMiseAJour(dossier, { question: question('membre-obligatoire-ajoute'), choix: 'fixed', valeur: 2, par: 'Awa Exemple' });
  deciderMiseAJour(dossier, { question: question('circuit-change'), choix: 'finish', par: 'Awa Exemple' });
  vu = await decrire();
  assert.deepEqual(titres(vu.reserves), ['La mise à jour n\'a pas été essayée sur une copie des données', 'Des demandes en cours changent de chemin']);

  const { feuille } = livraisonArchivee(dossier, lireArchive(dossier, '0.2.0').modele);
  const rapport = {
    format: 'defar-repetition/1', application: feuille.application, from: feuille.from, to: feuille.to, plan: feuille.plan, at: '2027-01-12T10:00:00Z', durations: { migration: 1000, start: 9000 },
    tables: [{ table: 'reservations_salle', before: 14, after: 14 }], approvals: { before: 3, kept: 2, closed: 0, reopened: 0, moved: 0 }, reading: { people: 1, unreadableTasks: 0, records: 3, unreadableRecords: 0 },
    states: [], questions: feuille.questions.map((q) => ({ question: q.question, records: 14 })), problems: ['approvals'], succeeded: false,
  };
  deposerRepetition(dossier, rapport);
  vu = await decrire();
  assert.equal(titres(vu.reserves)[0], 'L\'essai sur une copie des données a trouvé un écart');
  deposerRepetition(dossier, { ...rapport, approvals: { ...rapport.approvals, kept: 3 }, problems: [], succeeded: true });
  vu = await decrire();
  assert.deepEqual(titres(vu.reserves), ['Des demandes en cours changent de chemin']);
  const texte = miseAJourEnMarkdown(vu.section).join('\n');
  assert.match(texte, /\| Donner la même valeur à tous \(2\) \| Awa Exemple, \d{4}-\d\d-\d\d \|/);
  assert.match(texte, /Répétée sur une copie de la base le 2027-01-12, sans écart : .*demandes en cours retrouvées, 3 sur 3/);
  assert.match(texte, /restaurer la sauvegarde/);

  modifier('modules/reservations/domain.json', (d) => { d.entities.Salle.description = 'Autre description.'; });
  assert.deepEqual(titres((await decrire()).reserves), ['La mise à jour n\'est pas préparée', 'L\'essai sur une copie des données est à refaire', 'Des demandes en cours changent de chemin']);
});

test('la chaîne porte la section, les réserves et la limite au bon', async () => {
  const bon = await fabriquer({ dossierProjet: dossier, catalogue: CATALOGUE, jusquA: 0 });
  assert.equal(bon.miseAJour.depuis, '0.1.0');
  assert.ok(bon.reserves.some((r) => r.startsWith('Mise à jour de la version 0.1.0 : ')) && bon.horsChamp.includes(VOLUMES));
  assert.match(bonEnMarkdown(bon), /## Mise à jour\n\nPassage de la version 0\.1\.0, en service, à la version 0\.2\.0\./);
});
