// Blocs, dépendances et questions d'une revue (src/studio/blocs-revue.js), puis retouche d'une proposition : même numéro,
// lignes reprises reconnues, version relue obligatoire, mots de l'IA contrôlés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ouvrirSession, RETOUCHES_MAX } from '../src/assistant/outils.js';
import { composerRevue } from '../src/studio/blocs-revue.js';

const RACINE = new URL('..', import.meta.url).pathname;
const F = { module: 'reservations' };
const W = { ...F, fonctionnalite: 'reserver-salle' };
const ETAT = { op: 'ajouterEtat', ...W, code: 'EN_ATTENTE', label: 'En attente', pourquoi: 'réfléchir' };
const TRANSITION = { op: 'ajouterTransition', ...W, transition: { id: 'attendre', label: 'Mettre en attente', from: 'BROUILLON', to: 'EN_ATTENTE' }, pourquoi: 'y passer' };
const MOTIF = { op: 'ajouterAttribut', ...F, entite: 'Reservation', attribut: 'motif', definition: { type: 'text', label: 'Motif' }, pourquoi: 'dire pourquoi' };
const CHAMP = { op: 'ajouterComposant', ...W, ecran: 'reservation-detail', parent: '/content/1/tabs/content/0', composant: { field: { bind: 'motif' } }, pourquoi: 'le montrer' };
const PHOTO = { op: 'supprimerAttribut', ...F, entite: 'Salle', attribut: 'photo', pourquoi: 'elle ne sert plus' };
const base = { demande: 'Mettre en attente', perimetre: [F] };

function ouvrir(t) {
  const racine = mkdtempSync(join(tmpdir(), 'defar-blocs-'));
  t.after(() => rmSync(racine, { recursive: true, force: true }));
  cpSync(join(RACINE, 'examples/gestion-salles'), racine, { recursive: true });
  return ouvrirSession(racine, { catalogue: join(RACINE, 'examples/catalogue'), enregistrer: true });
}
const lire = (s, id) => { const p = s.proposition(id); return { p, revue: composerRevue(s.actualiser(), p) }; };

test('ce qui dépend va ensemble, ce qui supprime devient une question', async (t) => {
  const s = ouvrir(t);
  const { id } = await s.proposer({ ...base, operations: [ETAT, TRANSITION, MOTIF, CHAMP, PHOTO] });
  const { revue } = lire(s, id);
  assert.deepEqual(revue.blocs.map((b) => b.lignes), [[0, 1], [2, 3]]);
  assert.deepEqual(revue.dependances.filter((d) => [1, 3].includes(d.ligne)), [{ ligne: 1, de: 0 }, { ligne: 3, de: 2 }]);
  assert.deepEqual(Object.keys(revue.questions), ['4']);
  assert.match(revue.questions[4].question, /^Faut-il supprimer .*photo.* \?$/);
  assert.deepEqual([revue.questions[4].oui.titre, revue.questions[4].non.titre], ['Oui, supprimer', 'Non, garder']);
});

test('l\'IA nomme les blocs, sans pouvoir y cacher ce qui demande une réponse ni taire le reste', async (t) => {
  const s = ouvrir(t);
  const { id } = await s.proposer({ ...base, resume: ' Une phrase. ', operations: [ETAT, TRANSITION, MOTIF, CHAMP, PHOTO], blocs: [{ titre: 'Mettre de côté', effet: 'Un bouton.', lignes: [0, 1, 4] }] });
  const { p, revue } = lire(s, id);
  assert.equal(p.resume, 'Une phrase.');
  assert.deepEqual(revue.blocs.map((b) => [b.agent ?? false, b.lignes]), [[true, [0, 1]], [false, [2, 3]]]);
  assert.deepEqual(Object.keys(revue.questions), ['4']);
  const [abrege] = s.propositions().filter((x) => x.id === id);
  assert.equal(abrege.resume, 'Une phrase.');
  assert.equal(abrege.natures.suppression, 1);
  assert.equal(abrege.lignes, 5);
});

test('mots de l\'IA contrôlés : rangs, doublons, longueurs', async (t) => {
  const s = ouvrir(t);
  const refus = (plus, motif) => assert.rejects(async () => s.proposer({ ...base, operations: [MOTIF, CHAMP], ...plus }), motif);
  await refus({ blocs: [{ titre: 'A', lignes: [2] }] }, /rangs d'opérations, de 0 à 1/);
  await refus({ blocs: [{ titre: 'A', lignes: [0] }, { titre: 'B', lignes: [0] }] }, /déjà dans un bloc/);
  await refus({ blocs: [{ titre: '', lignes: [0] }] }, /un texte est attendu/);
  await refus({ blocs: 'A' }, /une liste/);
  await refus({ resume: 'x'.repeat(401) }, /400 caractères/);
  assert.equal(s.propositions().length, 0);
});

test('retouche : même numéro, lignes reprises reconnues, demandes closes, version d\'avant refusée', async (t) => {
  const s = ouvrir(t);
  const { id } = await s.proposer({ ...base, resume: 'Avant.', operations: [MOTIF, CHAMP, PHOTO], blocs: [{ titre: 'Dire', lignes: [0, 1] }] });
  const avant = s.proposition(id);
  await s.demanderRetouche(id, { texte: 'Obligatoire', bloc: 'Dire', lignes: [0] });
  assert.deepEqual(s.propositions()[0].retouches, [{ texte: 'Obligatoire', bloc: 'Dire' }]);
  const requis = { ...MOTIF, definition: { ...MOTIF.definition, maxLength: 80 } };
  const r = await s.proposer({ ...base, demande: 'Autre titre', operations: [PHOTO, requis, CHAMP], remplace: id });
  assert.equal(r.id, id);
  assert.equal(r.revision, 2);
  const apres = s.proposition(id);
  assert.equal(s.propositions().length, 1);
  assert.equal(apres.demande, 'Mettre en attente', 'la demande de la personne reste');
  assert.equal(apres.resume, undefined, 'le résumé de la version d\'avant ne vaut plus');
  assert.equal(apres.blocs, undefined);
  assert.equal(apres.lignes[0].avant, 2);
  assert.equal(apres.lignes[1].avant, null, 'une ligne changée se relit');
  assert.equal(apres.revisions[0].retirees.length, apres.lignes.filter((l) => l.avant === null).length);
  assert.equal(apres.retouches[0].faite, apres.revisions[0].date);
  assert.equal(s.propositions()[0].retouches, undefined);
  assert.notEqual(apres.version, avant.version);
  await assert.rejects(() => s.accepter(id, [1, 2], { brouillon: true, version: avant.version }), { code: 'proposition-retouchee' });
  assert.equal(s.proposition(id).statut, 'en attente');
  // Une version retouchée attend toujours sa relecture, même quand l'application d'office est permise.
  const office = await s.appliquer(id);
  assert.equal(office.appliquee, false);
  assert.match(office.raisons.join(), /retouche que vous avez demandée/);
  await s.accepter(id, [1, 2], { brouillon: true, version: s.proposition(id).version });
  await assert.rejects(async () => s.proposer({ ...base, operations: [MOTIF], remplace: id }), /déjà acceptée/);
  await assert.rejects(async () => s.demanderRetouche(id, { texte: 'Trop tard' }), /déjà acceptée/);
});

test('retouches : texte requis, lignes connues, nombre borné', async (t) => {
  const s = ouvrir(t);
  const { id } = await s.proposer({ ...base, operations: [MOTIF] });
  await assert.rejects(async () => s.demanderRetouche(id, { texte: ' ' }), /dites ce qu'il faut changer/);
  await assert.rejects(async () => s.demanderRetouche(id, { texte: 'a', lignes: [3] }), /numéros de ligne/);
  await assert.rejects(async () => s.proposer({ ...base, operations: [MOTIF], remplace: 'p9' }), /inconnue/);
  for (let i = 0; i < RETOUCHES_MAX; i += 1) await s.demanderRetouche(id, { texte: `n° ${i}` });
  await assert.rejects(async () => s.demanderRetouche(id, { texte: 'une de trop' }), /attend déjà/);
});
