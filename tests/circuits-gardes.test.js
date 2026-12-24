// Demandes en cours d'un circuit modifié (src/mise-a-jour/circuits.js ; docs/conception-mise-a-jour.md, M7).
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { avecCircuitsGardes, circuitsGardes } from '../src/mise-a-jour/circuits.js';
import { plierLesDecisions } from '../src/mise-a-jour/decisions.js';
import { calculerPlan } from '../src/mise-a-jour/plan.js';
import { deciderMiseAJour, declarerEnService, livraisonArchivee, planPrepare, preparerVersion } from '../src/mise-a-jour/versions.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const RESERVATION = 'reservations:Reservation';
const VALIDER = 'reservations:reserver-salle/workflow.valider';
let salles;
let materiel;
const modele = async (dossier) => resoudreProjet(await chargerProjet(dossier, { catalogue: CATALOGUE })).modele;
before(async () => {
  salles = await modele(join(racine, 'examples/gestion-salles'));
  materiel = await modele(join(racine, 'examples/epreuve-documents'));
});

const circuit = (m) => m.workflows[0].approvals['circuit-validation'];
const action = (m, id = 'valider') => m.workflows[0].transitions.find((t) => t.id === id);
const visa = (m, label = 'Sécurité') => { circuit(m).steps.unshift({ label, approver: { role: 'reservations:gestionnaire' } }); };
const changer = (m, f, version = '0.2.0') => { const c = structuredClone(m); f(c); c.app.version = version; return c; };
const questions = (entree) => plierLesDecisions(calculerPlan(entree), [], entree).lines.filter((l) => l.kind === 'approval' && l.question);
const finir = [{ code: 'circuit-change', element: VALIDER, choice: 'finish' }];
const recommencer = [{ ...finir[0], choice: 'restart' }];

describe('finir comme prévu', () => {
  test('proposé quand un visa s\'ajoute ; le modèle livré garde le circuit d\'avant, l\'action et son refus', () => {
    const apres = changer(salles, visa);
    const [q] = questions({ avant: salles, apres });
    assert.deepEqual(q.choices.map((c) => [c.choice, Boolean(c.proposed)]), [['finish', true], ['restart', false]]);
    const gardes = circuitsGardes({ avant: salles, apres, renommages: [], gardes: [], decisions: finir });
    assert.deepEqual(gardes, [{ version: salles.app.version, workflow: 'reservations:reserver-salle/workflow', transition: action(salles), reject: action(salles, 'rejeter'), approval: circuit(salles) }]);
    const livre = avecCircuitsGardes(apres, gardes);
    assert.deepEqual([livre.format, livre.capabilities, livre.formerCircuits], ['defar-modele/2', ['changes/1', 'formerCircuits/1'], gardes]);
    assert.equal(avecCircuitsGardes(apres, []), apres);
    assert.deepEqual(circuitsGardes({ avant: salles, apres, renommages: [], gardes: [], decisions: recommencer }), []);
  });
  test('un circuit gardé qui admet un remplaçant ou écarte une personne requiert les mêmes capacités qu\'avant', () => {
    const avant = changer(salles, (m) => { circuit(m).delegation = { role: 'reservations:directeur' }; circuit(m).excludeApprovers = ['demandeur']; }, '0.1.0');
    const apres = changer(salles, visa);
    const livre = avecCircuitsGardes(apres, circuitsGardes({ avant, apres, renommages: [], gardes: [], decisions: finir }));
    assert.deepEqual(livre.capabilities, ['changes/1', 'delegation/1', 'excludedApprovers/1', 'formerCircuits/1']);
    assert.deepEqual(livre.formerCircuits[0].approval.delegation, { role: 'reservations:directeur' });
    assert.equal(livre.notifications['replacement-started'].builtin, true);
    assert.ok(livre.notifications['replacement-changed'].subject);
    assert.ok(!('replacement-started' in apres.notifications), 'le modèle résolu n\'est pas modifié');
  });
  test('impossible quand le circuit cite ce qui n\'existe plus : le plan dit pourquoi, seul recommencer est offert', () => {
    const CAS = [
      [(m) => { delete m.moduleRoles['reservations:directeur']; circuit(m).steps.pop(); }, /le rôle « .* » n'existe plus/],
      [(m) => { delete m.entities[RESERVATION].members.participants; circuit(m).steps.pop(); }, /le champ « participants » n'existe plus/],
      [(m) => { delete m.rules['reservations:chefDuDemandeur']; circuit(m).steps.shift(); }, /la règle « .* » n'existe plus/],
      [(m) => { delete m.notifications['reservations:reservation-validee']; action(m).onComplete.shift(); visa(m); }, /le modèle de notification/],
      [(m) => { delete m.events['reservations:ReservationValidee']; action(m).onComplete.pop(); visa(m); }, /l'événement/],
      [(m) => { m.workflows[0].transitions = m.workflows[0].transitions.filter((t) => t.id !== 'rejeter'); circuit(m).onReject = 'annuler'; }, /l'action « Rejeter » n'existe plus/],
    ];
    for (const [f, texte] of CAS) {
      const [q] = questions({ avant: salles, apres: changer(salles, f) }).filter((l) => l.code === 'circuit-change');
      assert.match(q.text, texte);
      assert.deepEqual(q.choices.map((c) => c.choice), ['restart']);
    }
  });
  test('l\'action retirée ne laisse que l\'arrêt du circuit', () => {
    const [q] = questions({ avant: salles, apres: changer(salles, (m) => { m.workflows[0].transitions = m.workflows[0].transitions.filter((t) => t.id !== 'valider'); }) });
    assert.deepEqual(q.choices.map((c) => c.label), ['Arrêter le circuit : la demande garde son état, les visas déjà donnés ne comptent plus']);
  });
  test('la définition gardée porte les noms d\'aujourd\'hui, et les champs exigés d\'aujourd\'hui', () => {
    const apres = changer(salles, (m) => {
      const { members } = m.entities[RESERVATION];
      members.personnes = { ...members.participants, name: 'personnes' };
      delete members.participants;
      circuit(m).steps[2].when['>'][0].var = 'personnes';
      const etats = m.enums[members.statut.enum].values;
      etats.find((v) => v.code === 'SOUMISE').code = 'DEPOSEE';
      for (const t of m.workflows[0].transitions) { t.from = t.from.map((e) => (e === 'SOUMISE' ? 'DEPOSEE' : e)); if (t.to === 'SOUMISE') t.to = 'DEPOSEE'; }
    });
    const r = (genre, plus) => ({ genre, module: 'reservations', ...plus });
    const renommages = [r('membre', { entite: 'Reservation', ancien: 'participants', nouveau: 'personnes' }),
      r('code', { enumeration: salles.entities[RESERVATION].members.statut.enum.split(':')[1], ancien: 'SOUMISE', nouveau: 'DEPOSEE' })];
    assert.deepEqual(questions({ avant: salles, apres, renommages }), [], 'renommer n\'est pas changer un circuit');
    visa(apres);
    action(apres).requires = ['commentaire'];
    const [g] = circuitsGardes({ avant: salles, apres, renommages, gardes: [], decisions: finir });
    assert.deepEqual([g.approval.steps.length, g.approval.steps[2].when, g.transition.from, g.reject.from, g.transition.requires], [3, { '>': [{ var: 'personnes' }, 50] }, ['DEPOSEE'], ['DEPOSEE'], ['commentaire']]);
  });
  test('un document figé et un numéro à la clôture suivent leurs renommages', () => {
    const w = materiel.workflows.find((x) => x.transitions.some((t) => t.onComplete.some((a) => a.produce)));
    const t = w.transitions.find((x) => x.onComplete.some((a) => a.produce));
    const apres = changer(materiel, (m) => { m.workflows.find((x) => x.id === w.id).approvals[t.approval].steps.pop(); });
    const doc = t.onComplete.find((a) => a.produce).produce.document;
    apres.documents = Object.fromEntries(Object.entries(apres.documents).map(([k, v]) => [k === doc ? 'materiel:bon' : k, v]));
    const [g] = circuitsGardes({ avant: materiel, apres, gardes: [], renommages: [{ genre: 'document', module: 'materiel', ancien: doc.split(':')[1], nouveau: 'bon' }],
      decisions: [{ code: 'circuit-change', element: `${w.id}.${t.id}`, choice: 'finish' }] });
    assert.equal(g.transition.onComplete.find((a) => a.produce).produce.document, 'materiel:bon');
  });
});

test('une règle citée change sans que le circuit change : le plan le dit, sans question', () => {
  const apres = changer(salles, (m) => { m.rules['reservations:chefDuDemandeur'].description = 'Autre texte'; });
  const lignes = calculerPlan({ avant: salles, apres }).lines;
  assert.deepEqual(lignes.filter((l) => l.kind === 'approval').map((l) => [l.code, l.effect]), [['regle-de-circuit-changee', 'none']]);
});

describe('de version en version', () => {
  const v2 = () => changer(salles, visa);
  const gardesV2 = () => circuitsGardes({ avant: salles, apres: v2(), renommages: [], gardes: [], decisions: finir });
  test('un circuit gardé le reste, à côté de celui de la version suivante', () => {
    const v3 = changer(v2(), (m) => visa(m, 'Accueil'), '0.3.0');
    const gardes = circuitsGardes({ avant: v2(), apres: v3, renommages: [], gardes: gardesV2(), decisions: finir });
    assert.deepEqual(gardes.map((g) => [g.version, g.approval.steps.length]), [[salles.app.version, 3], ['0.2.0', 4]]);
    assert.deepEqual(circuitsGardes({ avant: v2(), apres: v3, renommages: [], gardes: gardesV2(), decisions: recommencer }), [], 'recommencer vaut pour toutes les demandes en cours');
  });
  test('il suit les renommages, et une question se pose si ce qu\'il cite disparaît', () => {
    const renomme = changer(v2(), (m) => { action(m).id = 'accorder'; }, '0.3.0');
    const [g] = circuitsGardes({ avant: v2(), apres: renomme, gardes: gardesV2(), decisions: [], renommages: [{ genre: 'transition', module: 'reservations', entite: 'Reservation', ancien: 'valider', nouveau: 'accorder' }] });
    assert.equal(g.transition.id, 'accorder');
    const sansDirecteur = changer(v2(), (m) => { circuit(m).steps.pop(); }, '0.2.0');
    const v3 = changer(sansDirecteur, (m) => { delete m.moduleRoles['reservations:directeur']; }, '0.3.0');
    const [q] = questions({ avant: sansDirecteur, apres: v3, gardes: gardesV2() });
    assert.deepEqual([q.code, q.element, q.choices.map((c) => c.choice)], ['circuit-garde-bloque', `${VALIDER}@${salles.app.version}`, ['restart']]);
    assert.deepEqual(circuitsGardes({ avant: sansDirecteur, apres: v3, renommages: [], gardes: gardesV2(), decisions: [] }), []);
  });
});

test('depuis les archives : la livraison porte le circuit gardé, ou la question encore sans réponse', async () => {
  const temporaire = mkdtempSync(join(tmpdir(), 'defar-test-circuits-'));
  try {
    const dossier = join(temporaire, 'projet');
    cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    const ecrire = (f, changement) => { const c = join(dossier, f); const v = JSON.parse(readFileSync(c, 'utf8')); changement(v); writeFileSync(c, `${JSON.stringify(v, null, 2)}\n`); };
    const flux = 'modules/reservations/features/reserver-salle/workflow.json';
    const passer = async (version, sinon = () => {}) => {
      ecrire('app.json', (a) => { a.version = version; });
      ecrire(flux, sinon);
      await preparerVersion(dossier, { catalogue: CATALOGUE });
    };
    const ajouter = (label) => (w) => { Object.values(w.approvals)[0].steps.unshift({ label, approver: { role: 'gestionnaire' } }); };
    await passer('1.0.0');
    declarerEnService(dossier, '1.0.0');
    await passer('1.1.0', ajouter('Sécurité'));
    const livraison = async () => livraisonArchivee(dossier, await modele(dossier));
    let l = await livraison();
    assert.deepEqual(l.enAttente.map((q) => [q.code, q.choice]), [['circuit-change', 'pending']]);
    assert.equal(l.modele.formerCircuits, undefined);
    const repondre = () => deciderMiseAJour(dossier, { question: planPrepare(dossier).plan.lines.find((x) => x.code === 'circuit-change').question, choix: 'finish', par: 'Awa Exemple' });
    repondre();
    l = await livraison();
    assert.deepEqual([l.enAttente, l.modele.formerCircuits.map((g) => g.version)], [[], ['1.0.0']]);
    declarerEnService(dossier, '1.1.0', { sansRepetition: 'base d\'essai vide' });
    await passer('1.2.0', ajouter('Accueil'));
    repondre();
    assert.deepEqual((await livraison()).modele.formerCircuits.map((g) => [g.version, g.approval.steps.length]), [['1.0.0', 3], ['1.1.0', 4]]);
  } finally {
    rmSync(temporaire, { recursive: true, force: true });
  }
});
