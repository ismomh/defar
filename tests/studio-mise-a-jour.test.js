// Studio et mise à jour d'une application en service (docs/conception-mise-a-jour.md, M12) : l'effet d'un brouillon
// sur les données, les réponses de l'analyste gardées avant toute préparation, la version préparée puis rouverte.
// Les parcours : clients/studio/e2e/.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dossierBrouillon } from '../src/assistant/brouillon.js';
import { declarerEnService, lireArchive, livraisonArchivee, planPrepare, preparerVersion, versionsArchivees } from '../src/mise-a-jour/versions.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const DOMAINE = 'modules/reservations/domain.json';
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ecrireJson = (f, v) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-maj-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));

/** Projet dont la 0.1.0 est en service, et son studio, avec un brouillon qui ajoute un champ obligatoire et en retire un autre. */
let n = 0;
async function avecStudio(fn, { plus = () => {}, options = {} } = {}) {
  n += 1;
  const dossier = join(temporaire, `salles-${n}`);
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  await preparerVersion(dossier, { catalogue: CATALOGUE });
  declarerEnService(dossier, '0.1.0');
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps && JSON.stringify(corps) });
    return { status: r.status, corps: await r.json() };
  };
  try {
    await appeler('POST', '/api/brouillon/ouvrir', { nom: 'Motif' });
    const f = join(dossierBrouillon(dossier), DOMAINE);
    const domaine = lireJson(f);
    Object.assign(domaine.entities.Salle.attributes, { etage: { type: 'integer', label: 'Étage', required: true } });
    domaine.entities.Reservation.attributes.commentaireInterne = { type: 'text', label: 'Commentaire interne' };
    ecrireJson(f, domaine);
    const salles = join(dossierBrouillon(dossier), 'modules/reservations/data/salles.json');
    ecrireJson(salles, { ...lireJson(salles), rows: lireJson(salles).rows.map((x) => ({ ...x, etage: 1 })) });
    plus(dossierBrouillon(dossier));
    await fn({ dossier, appeler, studio });
  } finally { await studio.fermer(); }
}
const question = (corps, texte) => corps.questions.find((q) => q.texte.includes(texte));

/** Compte rendu que l'exploitant rapporterait pour la 0.2.0 préparée : chaque question touche 14 enregistrements. */
function rapportDe(dossier, plus = {}) {
  const f = livraisonArchivee(dossier, lireArchive(dossier, '0.2.0').modele).feuille;
  return {
    format: 'defar-repetition/1', application: f.application, from: f.from, to: f.to, plan: f.plan, at: '2027-01-12T10:00:00Z', durations: { migration: 2000, start: 9000 },
    tables: [{ table: 'reservations_reservation', before: 214, after: 214 }], approvals: { before: 12, kept: 12, closed: 0, reopened: 0, moved: 0 },
    reading: { people: 3, unreadableTasks: 0, records: 12, unreadableRecords: 0 }, states: [], questions: f.questions.map((q) => ({ question: q.question, records: 14 })), problems: [], succeeded: true, ...plus,
  };
}

test('le brouillon dit son effet, la réponse survit à la publication, et la version se prépare', () => avecStudio(async ({ dossier, appeler }) => {
  const vu = (await appeler('GET', '/api/mise-a-jour?etat=brouillon')).corps;
  assert.deepEqual([vu.enService.version, vu.enAttente, vu.preparee, vu.brouillon], ['0.1.0', 1, null, true]);
  assert.ok(vu.automatiques.some((t) => t.includes('Commentaire interne')));
  const q = question(vu, 'Étage');
  assert.deepEqual(q.choix.map((c) => [c.choix, c.titre, c.propose, c.saisie?.champ ?? null]), [['leaveEmpty', 'Laisser vide', true, null], ['fixed', 'Donner la même valeur à tous', false, 'number']]);
  assert.equal((await appeler('GET', '/api/mise-a-jour')).corps.enAttente, 0, 'le projet publié, lui, n\'a pas changé');

  const decider = (plus) => appeler('POST', '/api/mise-a-jour/decider', { etat: 'brouillon', question: q.id, choix: 'fixed', valeur: 2, par: 'Awa Exemple', ...plus });
  assert.equal((await decider({ par: ' ' })).corps.code, 'auteur-manquant');
  assert.equal((await decider({ valeur: 'deux' })).corps.code, 'valeur-refusee');
  const apres = await decider();
  assert.equal(apres.status, 200);
  assert.deepEqual([apres.corps.enAttente, question(apres.corps, 'Étage').decision.texte], [0, 'Donner la même valeur à tous : 2']);

  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' })).corps.code, 'brouillon-ouvert');
  assert.equal((await appeler('POST', '/api/brouillon/publier', {})).status, 200);
  const publie = (await appeler('GET', '/api/mise-a-jour')).corps;
  assert.deepEqual([publie.enAttente, question(publie, 'Étage').decision.par], [0, 'Awa Exemple']);
  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.1.0' })).corps.code, 'version-non-augmentee');
  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2' })).corps.code, 'version-invalide');
  const preparee = await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' });
  assert.equal(preparee.status, 200, JSON.stringify(preparee.corps));
  assert.deepEqual([preparee.corps.preparee.version, preparee.corps.preparee.aJour], ['0.2.0', true]);
  assert.equal(lireJson(join(dossier, 'app.json')).version, '0.2.0');
  assert.equal(planPrepare(dossier).plan.pending, 0);
  assert.ok(!existsSync(join(dossier, 'releases/decisions.json')), 'les réponses sont dans la version');

  // Le compte rendu de la répétition : ses nombres, puis leur péremption.
  assert.deepEqual([preparee.corps.repetition, question(preparee.corps, 'Étage').touches], [null, null]);
  assert.equal((await appeler('POST', '/api/mise-a-jour/repetition', { rapport: { note: 'x' } })).corps.code, 'repetition-illisible');
  const depose = (await appeler('POST', '/api/mise-a-jour/repetition', { rapport: rapportDe(dossier) })).corps;
  assert.deepEqual([depose.repetition.etat, depose.repetition.lignes[0], question(depose, 'Étage').touches], ['conforme', { libelle: 'Enregistrements avant et après', valeur: '214 et 214' }, 14]);

  // Une réponse changée ensuite : la version préparée n'est plus à jour, et l'est de nouveau une fois refaite.
  const change = await appeler('POST', '/api/mise-a-jour/decider', { etat: 'projet', question: q.id, choix: 'leaveEmpty', par: 'Awa Exemple' });
  assert.deepEqual([change.corps.preparee.aJour, change.corps.repetition.etat, question(change.corps, 'Étage').touches], [false, 'perimee', 14]);
  assert.equal((await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' })).corps.preparee.aJour, true);
  assert.equal(planPrepare(dossier).decisions[0].choice, 'leaveEmpty');
  const rouverte = (await appeler('POST', '/api/mise-a-jour/rouvrir', {})).corps;
  assert.deepEqual([rouverte.preparee, rouverte.enAttente], [null, 0]);
  assert.deepEqual(versionsArchivees(dossier).map((v) => v.version), ['0.1.0']);
}));

test('une version ne se prépare pas tant qu\'une question attend, et son numéro ne change pas pour autant', () => avecStudio(async ({ dossier, appeler }) => {
  await appeler('POST', '/api/brouillon/publier', {});
  const r = await appeler('POST', '/api/mise-a-jour/preparer', { version: '0.2.0' });
  assert.deepEqual([r.status, r.corps.code], [409, 'decisions-manquantes']);
  assert.equal(lireJson(join(dossier, 'app.json')).version, '0.1.0');
}));

