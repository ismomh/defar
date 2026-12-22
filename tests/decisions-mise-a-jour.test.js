// Décisions d'une mise à jour (src/mise-a-jour/decisions.js et versions.js ; docs/conception-mise-a-jour.md, M6).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decider, plierLesDecisions } from '../src/mise-a-jour/decisions.js';
import { calculerPlan } from '../src/mise-a-jour/plan.js';
import { deciderMiseAJour, declarerEnService, planPrepare, preparerVersion, versionsArchivees } from '../src/mise-a-jour/versions.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const SALLE = 'reservations:Salle';
const maintenant = () => new Date('2026-12-22T10:00:00Z');
const refus = (code) => (e) => e.code === code;
let temporaire;
const modeles = {};
before(async () => {
  temporaire = mkdtempSync(join(tmpdir(), 'defar-test-decisions-'));
  for (const n of ['gestion-salles', 'epreuve-cloisonnement']) modeles[n] = resoudreProjet(await chargerProjet(join(racine, 'examples', n), { catalogue: CATALOGUE })).modele;
});
after(() => rmSync(temporaire, { recursive: true, force: true }));

/** Plan plié après un changement du modèle, avec sa seule question. */
function question(changer, nom = 'gestion-salles', changerAvant = () => {}) {
  const m = { avant: structuredClone(modeles[nom]), apres: structuredClone(modeles[nom]) };
  changerAvant(m.avant);
  changer(m.apres);
  const plan = plierLesDecisions(calculerPlan(m), [], m);
  const lignes = plan.lines.filter((l) => l.question);
  assert.equal(lignes.length, 1, JSON.stringify(lignes.map((l) => l.code)));
  assert.equal(plan.pending, 1);
  const repondre = (choix, plus = {}) => decider(plan, m, { question: lignes[0].question, choix, par: 'Awa Exemple', instant: 'i', ...plus });
  return { m, plan, ligne: lignes[0], repondre, choix: lignes[0].choices.map((c) => `${c.choice}${c.proposed ? '*' : ''}${c.loss ? '!' : ''}`) };
}
const membres = (f, entite = SALLE) => (m) => f(m.entities[entite].members);

describe('les choix offerts (* proposé, ! perte)', () => {
  test('champ retiré : garder est proposé, supprimer se confirme', () => {
    const q = question(membres((s) => { delete s.localisation; }));
    assert.deepEqual(q.choix, ['keep*', 'delete!']);
    assert.throws(() => q.repondre('delete'), refus('perte-a-confirmer'));
    const d = q.repondre('delete', { confirmePerte: true });
    assert.equal(d.lossConfirmed, true);
    const plie = plierLesDecisions(calculerPlan(q.m), [d], q.m);
    assert.deepEqual([plie.pending, plie.summary.loss, plie.summary.decision], [0, 1, 0]);
    assert.throws(() => q.repondre('keep', { par: ' ' }), refus('auteur-manquant'));
    assert.throws(() => q.repondre('fixed'), refus('choix-inconnu'));
    assert.throws(() => q.repondre('keep', { valeur: 1 }), refus('valeur-inattendue'));
  });
  test('champ devenu obligatoire : la valeur fixe est contrôlée comme à la saisie', () => {
    const q = question(membres((s) => { s.surface = { kind: 'attribute', type: 'integer', name: 'surface', label: 'Surface', required: true, min: 1 }; }));
    assert.deepEqual(q.choix, ['leaveEmpty*', 'fixed']);
    assert.equal(q.repondre('fixed', { valeur: 12 }).value, 12);
    for (const valeur of [0, 'douze', 1.5]) assert.throws(() => q.repondre('fixed', { valeur }), refus('valeur-refusee'), String(valeur));
    assert.throws(() => q.repondre('fixed'), refus('valeur-manquante'));
    // Une même valeur pour tous ne va ni à un champ unique, ni à une relation.
    assert.deepEqual(question(membres((s) => { s.code = { kind: 'attribute', type: 'text', name: 'code', required: true, unique: true }; })).choix, ['leaveEmpty*']);
    assert.deepEqual(question(membres((s) => { s.type2 = { ...s.type, name: 'type2' }; })).choix, ['leaveEmpty*']);
  });
  test('état retiré : aucun choix proposé, l\'état d\'arrivée existe', () => {
    const cle = modeles['gestion-salles'].entities['reservations:Reservation'].members.statut.enum;
    const q = question(() => {}, 'gestion-salles', (m) => m.enums[cle].values.push({ code: 'SUSPENDUE', label: 'Suspendue' }));
    assert.equal(q.ligne.code, 'etat-retire');
    assert.deepEqual(q.choix, ['replace']);
    assert.equal(q.repondre('replace', { valeur: 'REJETEE' }).value, 'REJETEE');
    assert.throws(() => q.repondre('replace', { valeur: 'SUSPENDUE' }), refus('valeur-refusee'));
    // L'état d'arrivée retiré à son tour : la réponse ne vaut plus, la question se repose.
    const d = q.repondre('replace', { valeur: 'REJETEE' });
    const plus = structuredClone(q.m);
    plus.apres.enums[cle].values = plus.apres.enums[cle].values.filter((v) => v.code !== 'REJETEE');
    const plie = plierLesDecisions(calculerPlan(plus), [d], plus);
    assert.equal(plie.lines.find((l) => l.question === d.question).decision, undefined);
  });
  test('type changé : conversion si elle est sûre, sinon un développeur', () => {
    assert.deepEqual(question(membres((s) => { s.capacite = { ...s.capacite, type: 'text' }; delete s.capacite.min; })).choix, ['convert', 'developer']);
    assert.deepEqual(question(membres((s) => { s.active = { ...s.active, type: 'date', default: undefined }; })).choix, ['developer']);
  });
  test('entité cloisonnée : le chemin mène à la structure', () => {
    const nom = 'epreuve-cloisonnement';
    const [cle] = Object.entries(modeles[nom].entities).find(([, e]) => e.behaviors?.dataScope?.length === 1);
    const q = question(() => {}, nom, (m) => { delete m.entities[cle].behaviors.dataScope; });
    assert.deepEqual(q.choix, ['path', 'structure', 'leaveEmpty']);
    const [relation] = modeles[nom].entities[cle].behaviors.dataScope;
    // Le parent de la structure, à défaut d'un autre chemin dans cet exemple ; la relation à remplir ne dit rien.
    assert.equal(q.repondre('path', { valeur: `${relation}.parent` }).value, `${relation}.parent`);
    assert.throws(() => q.repondre('path', { valeur: relation }), refus('valeur-refusee'));
    const [loin] = Object.entries(modeles[nom].entities).find(([, e]) => e.behaviors?.dataScope?.length === 2);
    assert.deepEqual(question(() => {}, nom, (m) => { delete m.entities[loin].behaviors.dataScope; }).choix, ['leaveEmpty']);
    assert.throws(() => q.repondre('path', { valeur: 'absente' }), refus('valeur-refusee'));
    assert.throws(() => q.repondre('path', { valeur: `${relation}.responsable` }), refus('valeur-refusee'));
  });
  test('ce que l\'outil ne sait pas faire va à un développeur', () => {
    assert.deepEqual(question(membres((s) => { s.type.target = SALLE; })).choix, ['developer']);
  });
});

const copie = (nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const modifier = (dossier, fichier, f) => {
  const doc = JSON.parse(readFileSync(join(dossier, fichier), 'utf8'));
  f(doc);
  writeFileSync(join(dossier, fichier), JSON.stringify(doc, null, 2));
};
const DOMAINE = 'modules/reservations/domain.json';

test('sans réponse, pas de mise en service ; une décision survit à une nouvelle préparation tant que la question reste la même', async () => {
  const dossier = copie('suite');
  const options = { catalogue: CATALOGUE, maintenant };
  const { fiche: { version: v1 } } = await preparerVersion(dossier, options);
  declarerEnService(dossier, v1);
  const surface = (label) => modifier(dossier, DOMAINE, (d) => { d.entities.Salle.attributes.surface = { type: 'integer', label, required: true }; });
  surface('Surface');
  modifier(dossier, 'modules/reservations/data/salles.json', (d) => { for (const r of d.rows) (r.values ?? r).surface = 30; });
  modifier(dossier, 'app.json', (a) => { a.version = '9.0.0'; });
  const { plan } = await preparerVersion(dossier, options);
  assert.equal(plan.pending, 1);
  assert.throws(() => declarerEnService(dossier, '9.0.0'), refus('decisions-manquantes'));
  const { question: q } = plan.lines.find((l) => l.question);
  const { decision } = deciderMiseAJour(dossier, { question: q, choix: 'fixed', valeur: 20, par: 'Awa Exemple' }, { maintenant });
  assert.deepEqual([decision.by, decision.at], ['Awa Exemple', '2026-12-22T10:00:00.000Z']);

  // Nouvelle préparation, sous un autre numéro : la réponse reste. Une question reformulée se repose.
  modifier(dossier, 'app.json', (a) => { a.version = '9.1.0'; });
  assert.equal((await preparerVersion(dossier, options)).plan.pending, 0);
  surface('Superficie');
  assert.equal((await preparerVersion(dossier, options)).plan.pending, 1);
  assert.ok(!existsSync(join(dossier, 'releases/9.1.0/update.json')));
  surface('Surface');
  await preparerVersion(dossier, options);

  // La commande : questions numérotées, réponse, puis mise en service.
  const commande = (...args) => execFileSync('node', [join(racine, 'bin/mettre-a-jour.js'), dossier, ...args], { encoding: 'utf8' });
  assert.match(commande('--plan'), /À décider \(1 sans réponse sur 1\)\n {2}1\. Le champ obligatoire « Surface »/);
  assert.match(commande('--decider', '1=fixed=25', '--par', 'Awa Exemple'), /Décidé : Donner la même valeur à tous \(25\), par Awa Exemple/);
  assert.equal(planPrepare(dossier).decisions[0].value, 25);
  // Toutes les décisions prises, la version peut servir ; un fichier retouché à la main est refusé.
  assert.equal(planPrepare(dossier).plan.pending, 0);
  modifier(dossier, 'releases/9.1.0/update.json', (u) => { u.decisions[0].value = 1; });
  assert.throws(() => versionsArchivees(dossier), refus('archive-alteree'));
});
