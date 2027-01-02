// Actions métier en phrases au validateur (docs/conception-actions-metier.md, étape 1 ; src/validateur-actions.js) : par
// mutation des deux exemples où une action remplace une réaction codée, une incohérence par mutation et le code attendu.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { CATALOGUE, achatsAvecAction, sallesAvecAction } from './projets/actions.js';

const copies = [achatsAvecAction(), sallesAvecAction()];
after(() => copies.forEach((c) => c.effacer()));
const [achats, salles] = await Promise.all(copies.map((c) => chargerProjet(c.dossier, { catalogue: CATALOGUE })));

const SUIVRE = 'modules/budget/features/suivre-budget';
const SALLE = 'modules/reservations/features/reserver-salle';
const v = (nom) => ({ var: nom });
const self = (nom) => ({ self: nom });
const budget = (p) => p.modules.get('budget').features.get('suivre-budget');
const reserver = (p) => p.modules.get('reservations').features.get('reserver-salle');
const engager = (p) => budget(p).actions.document.actions['engager-budget'];
const liberer = (p) => reserver(p).actions.document.actions['liberer-salles'];
const abonnement = (p) => budget(p).subscriptions.document.subscriptions[0];
const circuit = (p) => reserver(p).elements.get('workflow.json').document;

const verifier = (base, mutation) => {
  const p = structuredClone(base);
  mutation(p);
  return verifierProjet(p).anomalies;
};
const A = (mutation) => verifier(achats, mutation);
const S = (mutation) => verifier(salles, mutation);

/** L'unique anomalie de la gravité attendue est celle décrite ; rend son message. */
function attendre(anomalies, code, chemin, { fichier = `${SUIVRE}/actions.json`, gravite = 'erreur', texte } = {}) {
  const retenues = anomalies.filter((a) => a.gravite === gravite && (gravite === 'erreur' || /action/.test(a.code)));
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  const [a] = retenues;
  assert.deepEqual([a.code, a.fichier, a.chemin], [code, fichier, chemin], formaterAnomalies(anomalies));
  if (texte) assert.match(a.message, texte);
}
const ICI = '/actions/engager-budget/steps';
const LA = '/actions/liberer-salles/steps';
const DANS_SALLES = { fichier: `${SALLE}/actions.json` };

test('les deux actions de référence : aucune erreur, aucun avertissement sur une action', () => {
  for (const base of [achats, salles]) {
    const anomalies = verifier(base, () => {});
    assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur' || /action/.test(a.code)), [], formaterAnomalies(anomalies));
  }
});

describe('ce que lit une action', () => {
  const cas = {
    'objet inconnu': [(p) => { engager(p).steps[0].check.exists = 'Depense'; }, 'reference-inconnue', `${ICI}/0/check/exists`],
    'champ inconnu de la fiche de départ': [(p) => { engager(p).steps[2].create.set.montant = self('totla'); }, 'reference-inconnue', `${ICI}/2/create/set/montant/self`, /« totla »/],
    'champ inconnu de la fiche cherchée': [(p) => { engager(p).steps[0].check.where['=='][0] = v('dossier'); }, 'reference-inconnue', `${ICI}/0/check/where/==/0/var`],
    'fiche trouvée inconnue': [(p) => { engager(p).steps[2].create.set.ligne = { found: 'lgne' }; }, 'reference-inconnue', `${ICI}/2/create/set/ligne/found`, /n'est le nom d'aucune fiche trouvée.*ligne/],
    'fiche trouvée lue avant d\'être cherchée': [(p) => { engager(p).steps[0].check.where['=='][1] = { found: 'ligne' }; }, 'reference-inconnue', `${ICI}/0/check/where/==/1/found`],
    'deux fiches trouvées du même nom': [(p) => { engager(p).steps.splice(2, 0, structuredClone(engager(p).steps[1])); }, 'etape-d-action-invalide', `${ICI}/2/find/as`],
    'condition qui ne lit pas la fiche cherchée': [(p) => { engager(p).steps[0].check.where = { '==': [self('objet'), 'x'] }; }, 'etape-d-action-invalide', `${ICI}/0/check/where`],
    'condition constante': [(p) => { engager(p).steps[0] = { check: { if: true, then: 'stop' } }; }, 'condition-constante', `${ICI}/0/check/if`],
    'rôle de la personne connectée': [(p) => { engager(p).steps[0] = { check: { if: { hasRole: ['gestionnaire'] }, then: 'stop' } }; }, 'personne-dans-une-action', `${ICI}/0/check/if`, /agit au nom de l'application/],
    'structure de départ qui n\'en est pas une': [(p) => { engager(p).steps[1].find.upward.from = 'demandeur'; }, 'etape-d-action-invalide', `${ICI}/1/find/upward/from`],
  };
  for (const [nom, [mutation, code, chemin, texte]] of Object.entries(cas)) test(nom, () => attendre(A(mutation), code, chemin, { texte }));
});

describe('ce qu\'une action écrit', () => {
  const enRouge = (p, set) => { engager(p).steps[2].create.set = { ...engager(p).steps[2].create.set, ...set }; };
  const cas = {
    'champ inconnu': [(p) => enRouge(p, { remarque: 'x' }), 'reference-inconnue', `${ICI}/2/create/set/remarque`],
    'champ obligatoire oublié': [(p) => { delete engager(p).steps[2].create.set.montant; }, 'ecriture-impossible', `${ICI}/2/create/set`, /obligatoire/],
    'nombre attendu, texte donné': [(p) => enRouge(p, { montant: self('objet') }), 'valeur-invalide', `${ICI}/2/create/set/montant`],
    'fiche d\'un autre objet': [(p) => enRouge(p, { ligne: self('id') }), 'valeur-invalide', `${ICI}/2/create/set/ligne`],
    'fiche attendue, texte écrit': [(p) => enRouge(p, { ligne: 'L1' }), 'valeur-invalide', `${ICI}/2/create/set/ligne`],
    'objet d\'un autre module, exporté en lecture': [(p) => { engager(p).steps.push({ update: { on: 'self', set: { objet: 'x' } } }); }, 'ecriture-impossible', `${ICI}/3/update/on`, /ne l'exporte qu'en lecture/],
    'action qui ne change rien': [(p) => { engager(p).steps.splice(1); }, 'etape-d-action-invalide', ICI],
  };
  for (const [nom, [mutation, code, chemin, texte]] of Object.entries(cas)) test(nom, () => attendre(A(mutation), code, chemin, { texte }));

  const casSalles = {
    'état écrit sans transition': [(p) => { liberer(p).steps[0] = { update: { entity: 'Reservation', where: liberer(p).steps[0].delete.where, set: { statut: 'ANNULEE' } } }; }, 'ecriture-impossible', `${LA}/0/update/set/statut`, /cycle de vie/],
    'transition inconnue': [(p) => { liberer(p).steps[1].advance.transition = 'effacer'; }, 'transition-inconnue', `${LA}/1/advance/transition`],
    'champ que la transition ne demande pas': [(p) => { liberer(p).steps[1].advance.set = { objet: 'x' }; }, 'etape-d-action-invalide', `${LA}/1/advance/set/objet`, /ne demande pas/],
    'transition soumise à accord': [(p) => { liberer(p).steps[1].advance.transition = circuit(p).transitions.find((t) => t.approval).id; }, 'etape-d-action-invalide', `${LA}/1/advance/transition`, /accord/],
  };
  for (const [nom, [mutation, code, chemin, texte]] of Object.entries(casSalles)) test(nom, () => attendre(S(mutation), code, chemin, { ...DANS_SALLES, texte }));
});

describe('ce qui lance une action', () => {
  const ABONNEMENTS = { fichier: `${SUIVRE}/subscriptions.json` };
  test('action inconnue', () => {
    const anomalies = A((p) => { abonnement(p).reaction.run = 'engager'; });
    attendre(anomalies, 'action-inconnue', '/subscriptions/0/reaction/run', { ...ABONNEMENTS, texte: /engager-budget/ });
    attendre(anomalies, 'action-jamais-lancee', '/actions/engager-budget', { gravite: 'avertissement' });
  });
  test('action qui part d\'un autre objet', () => attendre(A((p) => { engager(p).entity = 'LigneBudgetaire'; engager(p).steps = [{ delete: { on: 'self' } }]; }), 'lancement-d-action-invalide', '/subscriptions/0/reaction/run', ABONNEMENTS));
  test('refuser l\'acte d\'un module qui ne l\'admet pas', () => attendre(A((p) => { delete p.modules.get('achats').module.exports.blockingEvents; }), 'lancement-d-action-invalide', '/subscriptions/0/blocking', { ...ABONNEMENTS, texte: /n'admet pas/ }));
  test('accord donné pour un événement qui n\'est pas exporté', () => attendre(A((p) => { p.modules.get('achats').module.exports.blockingEvents.push('Autre'); }), 'reference-inconnue', '/exports/blockingEvents/1', { fichier: 'modules/achats/module.json' }));
  test('« en même temps » sans action', () => {
    const rang = budget(achats).subscriptions.document.subscriptions.findIndex((x) => x.reaction.run === undefined);
    attendre(A((p) => { budget(p).subscriptions.document.subscriptions[rang].blocking = true; }), 'lancement-d-action-invalide', `/subscriptions/${rang}/blocking`, { ...ABONNEMENTS, texte: /seule une action/ });
  });
  test('deux actions du même nom dans le module', () => attendre(S((p) => {
    const f = p.modules.get('reservations').features.get('valider-reservation');
    f.actions = { fichier: 'modules/reservations/features/valider-reservation/actions.json', document: { actions: { 'liberer-salles': structuredClone(liberer(p)) } } };
  }), 'action-en-double', '/actions/liberer-salles', { fichier: 'modules/reservations/features/valider-reservation/actions.json', texte: /reserver-salle/ }));
  test('un scénario émet l\'événement sans dire la fiche', () => attendre(S((p) => {
    for (const s of reserver(p).scenarios.document.scenarios) for (const e of s.steps) if (e.emit === 'rh-socle:AgentParti') delete e.on;
  }), 'lancement-d-action-invalide', (() => {
    const { scenarios } = reserver(salles).scenarios.document;
    const i = scenarios.findIndex((s) => s.steps.some((e) => e.emit === 'rh-socle:AgentParti'));
    return `/scenarios/${i}/steps/${scenarios[i].steps.findIndex((e) => e.emit === 'rh-socle:AgentParti')}/emit`;
  })(), { fichier: `${SALLE}/scenarios.json`, texte: /dire laquelle/ }));
  test('pendant une transition, la fiche de départ ne peut pas être supprimée', () => {
    const anomalies = S((p) => {
      reserver(p).actions.document.actions.effacer = { label: 'Effacer', entity: 'Reservation', steps: [{ delete: { on: 'self' } }] };
      (circuit(p).transitions[0].onComplete ??= []).push({ run: 'effacer' });
    });
    const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
    assert.deepEqual(erreurs.map((a) => [a.code, a.fichier]), [['lancement-d-action-invalide', `${SALLE}/workflow.json`]], formaterAnomalies(anomalies));
  });
  test('boucle : erreur si rien ne l\'arrête, avertissement si une étape le peut', () => {
    const boucle = (avant) => A((p) => {
      const b = p.modules.get('budget');
      b.events.events.EngagementAjoute = { label: 'Engagement créé', entity: 'Engagement', lifecycle: { on: 'created' }, payload: {} };
      const { ligne: _, demande: __, ...set } = engager(p).steps[2].create.set;
      budget(p).actions.document.actions.doubler = { label: 'Doubler', entity: 'Engagement', steps: [...avant, { create: { entity: 'Engagement', set: { ...Object.fromEntries(Object.keys(set).map((c) => [c, self(c)])), ligne: self('ligne'), demande: self('demande') } } }] };
      budget(p).subscriptions.document.subscriptions.push({ id: 'doubler', event: 'EngagementAjoute', reaction: { run: 'doubler' } });
    });
    attendre(boucle([]), 'boucle-d-actions', '/actions/doubler', { texte: /« Doubler » → « Doubler »/ });
    attendre(boucle([{ check: { if: { '>': [self('montant'), 100] }, then: 'stop' } }]), 'boucle-d-actions', '/actions/doubler', { gravite: 'avertissement' });
  });
});
