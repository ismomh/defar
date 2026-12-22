// Remplacement d'un approbateur absent (delegation, business-lifecycle 2.7.0 ; docs/conception-remplacements.md), dans la
// référence : gestion-salles où une réservation se fait pour un tiers. Awa (A001) soumet ; Ibrahima (A004) décide pour la
// direction, puis Fatou (A003), seule à porter le rôle gestionnaire. L'horloge du jeu d'essai est au 4 janvier 2027.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { renommerDansEspace } from '../src/references.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const catalogue = join(racine, 'examples/catalogue');
const base = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue });
const WORKFLOW = 'modules/reservations/features/reserver-salle/workflow.json';
const RESA = '/api/data/reservations/Reservation';
const res = (p) => p.modules.get('reservations');
const circuit = (p) => res(p).features.get('reserver-salle').elements.get('workflow.json').document.approvals['circuit-validation'];
const roles = (p) => res(p).roles.roles;
const etapes = (...liste) => (p) => { circuit(p).steps = liste.map(([label, approver, plus]) => ({ label, approver, ...plus })); };

/** Direction (Ibrahima, désigné par son nom), puis gestion (Fatou, par son rôle) ; tout utilisateur peut remplacer. */
const direction = etapes(['Direction', { user: 'A004' }], ['Gestion', { role: 'gestionnaire' }]);
/** Moussa gère les remplacements du module. */
const gestion = (p) => {
  roles(p)['gestion-absences'] = { label: 'Gestion des absences', replacements: 'write' };
  (res(p).module.exports.roles ??= []).push('gestion-absences');
  p.app.roles.absences = { label: 'Gestion des absences', includes: ['reservations:gestion-absences'] };
  p.trial.document.personas.moussa.roles.push('absences');
};

function projet(...mutations) {
  const p = structuredClone(base);
  // Une réservation se fait pour un tiers : le demandeur se choisit, et le rôle demandeur écrit partout.
  res(p).domain.entities.Reservation.relations.demandeur.readOnly = false;
  roles(p).demandeur.entities.Reservation = 'write';
  direction(p);
  circuit(p).delegation = true;
  for (const m of mutations) m(p);
  return p;
}
/** Le rôle demandeur ne lit que ses propres réservations, comme dans l'exemple : la lecture d'un remplaçant se voit. */
const lectureRestreinte = (p) => { roles(p).demandeur = structuredClone(roles(base).demandeur); };

const LOGIN = { awa: 'A001', moussa: 'A002', fatou: 'A003', ibrahima: 'A004', mariama: 'A005' };

function preparer(...mutations) {
  const p = projet(...mutations);
  const r = verifierProjet(p);
  assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
  const { modele, essai, ressources } = resoudreProjet(p);
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (...args) => { const x = appel(...args); assert.ok(x.status < 400, `${args.slice(0, 3).join(' ')} : ${x.status} ${JSON.stringify(x.corps)}`); return x.corps; };
  const fiche = (persona) => moteur.magasin.tous('rh-socle:Agent').find((x) => x.matricule === LOGIN[persona]).id;
  let jour = 10;
  /** Demande soumise par auteur pour beneficiaire ; rend son identifiant. */
  const demander = (beneficiaire = 'awa', auteur = 'awa') => {
    jour += 1;
    const salle = ok('awa', 'GET', '/api/data/reservations/Salle').items[0].id;
    const { id } = ok(auteur, 'POST', RESA, { objet: `Réunion fictive ${jour}`, salle, debut: `2027-01-${jour}T09:00`, fin: `2027-01-${jour}T10:00`, participants: 5, demandeur: fiche(beneficiaire) });
    ok(auteur, 'POST', `${RESA}/${id}/transitions/soumettre`, {});
    return id;
  };
  const s = {
    modele, moteur, appel, ok, demander, fiche,
    accord: (persona, id) => appel(persona, 'POST', `${RESA}/${id}/transitions/valider`, {}).status,
    refus: (persona, id) => appel(persona, 'POST', `${RESA}/${id}/transitions/rejeter`, { values: { commentaire: 'Salle en travaux' } }).status,
    lit: (persona, id) => appel(persona, 'GET', `${RESA}/${id}`).status,
    lire: (id, persona = 'awa') => ok(persona, 'GET', `${RESA}/${id}`),
    /** Tâches de la personne : [identifiant de la demande, personne remplacée ou null]. */
    taches: (persona) => ok(persona, 'GET', '/api/tasks', null, { size: '200' }).items.map((t) => [t.record.id, t.onBehalfOf?.login ?? null]),
    attendu: (persona, id) => s.taches(persona).filter(([x]) => x === id).map(([, pour]) => pour),
    declarer: (persona, corps) => appel(persona, 'POST', '/api/replacements', corps),
    /** absent nomme par, du 4 au 31 janvier sauf mention contraire ; rend la ligne. */
    remplacer: (absent, par, plus = {}) => { const x = s.declarer(absent, { replacement: LOGIN[par], from: '2027-01-04', to: '2027-01-31', ...plus }); assert.equal(x.status, 201, JSON.stringify(x.corps)); return x.corps; },
    arreter: (persona, x) => appel(persona, 'POST', `/api/replacements/${x.id}/stop`),
    avancer: (duree) => ok(undefined, 'POST', '/api/essai/horloge', { avancer: duree }),
    historique: (id) => ok('awa', 'GET', `${RESA}/${id}/_history`).items,
    /** Notifications d'une personne, de ce modèle, les plus anciennes d'abord. */
    avis: (persona, modeleDAvis) => moteur.magasin.tous('_notifications').filter((n) => n.to === LOGIN[persona] && (!modeleDAvis || n.template === modeleDAvis)),
  };
  return s;
}
/** Codes d'un refus 422 : [champ, code]. */
const erreurs = (reponse) => { assert.equal(reponse.status, 422, JSON.stringify(reponse.corps)); return reponse.corps.errors.map((e) => [e.path, e.code]); };

describe('décider à la place d\'une personne absente', () => {
  test('sans remplacement, une autre personne ne lit ni ne décide', () => {
    const s = preparer(lectureRestreinte);
    const id = s.demander();
    assert.equal(s.lit('mariama', id), 404);
    assert.equal(s.accord('mariama', id), 404);
    assert.deepEqual(s.taches('mariama'), []);
  });

  test('un remplacement déclaré après l\'ouverture vaut pour les demandes déjà en attente ; la personne absente garde les siennes', () => {
    const s = preparer(lectureRestreinte);
    const id = s.demander();
    s.remplacer('ibrahima', 'mariama');
    assert.deepEqual(s.attendu('mariama', id), ['A004']);
    assert.deepEqual(s.attendu('ibrahima', id), [null]);
    assert.equal(s.lire(id, 'mariama')._approval.canDecide, true);
    assert.deepEqual(s.lire(id)._approval.steps[0].approvers, [{ login: 'A004', label: s.moteur.nomDe('A004'), replacedBy: [{ login: 'A005', label: s.moteur.nomDe('A005') }] }]);
    assert.equal(s.accord('mariama', id), 200);
    const etape = s.lire(id)._approval.steps[0];
    assert.deepEqual([etape.status, etape.by.login, etape.onBehalfOf.login], ['approved', 'A005', 'A004']);
    assert.deepEqual(s.historique(id).filter((e) => e.kind === 'step').map((e) => [e.by.login, e.onBehalfOf.login, e.outcome]), [['A005', 'A004', 'approved']]);
    assert.deepEqual(s.attendu('ibrahima', id), [], 'décidée : plus attendue de la personne absente');
  });

  test('la personne absente décide encore pendant la période', () => {
    const s = preparer();
    const id = s.demander();
    s.remplacer('ibrahima', 'mariama');
    assert.equal(s.accord('ibrahima', id), 200);
    assert.equal(s.lire(id)._approval.steps[0].onBehalfOf, undefined);
    assert.deepEqual(s.attendu('mariama', id), []);
  });

  test('après la fin, le remplaçant ne décide plus ; il ne lit que ce qu\'il a décidé', () => {
    const s = preparer(lectureRestreinte);
    const [a, b] = [s.demander(), s.demander()];
    s.remplacer('ibrahima', 'mariama', { to: '2027-01-05' });
    assert.deepEqual([s.lit('mariama', a), s.lit('mariama', b)], [200, 200]);
    assert.equal(s.ok('mariama', 'GET', RESA).items.filter((x) => [a, b].includes(x.id)).length, 2, 'les demandes attendues sont dans la liste');
    s.accord('mariama', a);
    s.avancer('P2D');
    assert.deepEqual([s.lit('mariama', a), s.lit('mariama', b)], [200, 404]);
    assert.equal(s.accord('mariama', b), 404);
    assert.deepEqual(s.taches('mariama'), []);
  });

  test('le dernier accord fait en remplacement signe aussi la transition', () => {
    const s = preparer(etapes(['Accord', { user: 'A004' }]));
    const id = s.demander();
    s.remplacer('ibrahima', 'mariama');
    assert.equal(s.accord('mariama', id), 200);
    assert.equal(s.lire(id).statut, 'VALIDEE');
    const fin = s.historique(id).filter((e) => e.transition === 'valider' && e.kind === 'transition');
    assert.deepEqual(fin.map((e) => [e.by.login, e.onBehalfOf.login]), [['A005', 'A004']]);
  });

  test('un refus fait en remplacement porte les deux noms, sur l\'étape et sur la transition', () => {
    const s = preparer();
    const id = s.demander();
    s.remplacer('ibrahima', 'mariama');
    assert.equal(s.refus('mariama', id), 200);
    const signes = s.historique(id).filter((e) => ['step', 'transition'].includes(e.kind) && e.transition !== 'soumettre');
    assert.deepEqual(signes.map((e) => [e.kind, e.outcome ?? e.transition, e.by.login, e.onBehalfOf.login]), [['transition', 'rejeter', 'A005', 'A004'], ['step', 'rejected', 'A005', 'A004']]);
  });

  test('le filtre des décisions attendues suit la même règle', () => {
    const s = preparer();
    const id = s.demander();
    const filtre = { filter: JSON.stringify({ rule: 'business-lifecycle:awaitingDecision' }) };
    const vues = () => { const x = s.appel('mariama', 'GET', RESA, null, filtre); return x.status < 400 ? x.corps.items.map((y) => y.id) : x.corps; };
    s.remplacer('ibrahima', 'mariama');
    assert.ok(vues().includes(id));
    assert.equal(s.accord('mariama', id), 200);
    assert.ok(!vues().includes(id));
  });
});

describe('séparation des tâches', () => {
  test('l\'auteur ne décide pas en remplacement', () => {
    const s = preparer();
    s.remplacer('ibrahima', 'awa');
    const id = s.demander();
    assert.equal(s.accord('awa', id), 403);
    assert.deepEqual(s.attendu('awa', id), []);
    assert.equal(s.lire(id)._approval.steps[0].approvers[0].replacedBy, undefined);
  });

  test('une personne écartée par le circuit ne décide pas en remplacement', () => {
    const s = preparer((p) => { circuit(p).excludeApprovers = ['demandeur']; });
    s.remplacer('ibrahima', 'mariama');
    assert.equal(s.accord('mariama', s.demander('mariama')), 403);
    assert.equal(s.accord('mariama', s.demander('moussa')), 200);
  });

  test('une personne absente écartée de la demande n\'y envoie personne', () => {
    const s = preparer(etapes(['Accord', { user: 'A004' }], ['Gestion', { role: 'gestionnaire' }]), (p) => { circuit(p).excludeApprovers = ['demandeur']; circuit(p).mode = 'parallel'; });
    s.remplacer('ibrahima', 'mariama');
    const id = s.demander('ibrahima');
    assert.deepEqual(s.attendu('mariama', id), []);
  });

  test('une décision en remplacement est la seule du tour ; nommer un remplaçant à cette personne en sort', () => {
    const s = preparer();
    s.remplacer('ibrahima', 'fatou');
    const id = s.demander();
    assert.equal(s.accord('fatou', id), 200);
    const refus = s.appel('fatou', 'POST', `${RESA}/${id}/transitions/valider`, {});
    assert.equal(refus.status, 403);
    const vue = s.lire(id, 'fatou');
    assert.equal(vue._approval.canDecide, false);
    assert.equal(vue._allowed.unavailable.valider.message, 'Vous avez déjà décidé une étape de cette demande en remplacement');
    assert.deepEqual(s.attendu('fatou', id), []);
    s.remplacer('fatou', 'mariama');
    assert.equal(s.accord('mariama', id), 200);
    assert.equal(s.lire(id).statut, 'VALIDEE');
  });

  test('qui a décidé en son nom ne décide plus en remplacement dans ce tour', () => {
    const s = preparer(etapes(['Gestion', { role: 'gestionnaire' }], ['Direction', { user: 'A004' }]));
    s.remplacer('ibrahima', 'fatou');
    const id = s.demander();
    assert.equal(s.accord('fatou', id), 200);
    assert.equal(s.accord('fatou', id), 403);
    assert.match(s.lire(id, 'fatou')._allowed.unavailable.valider.message, /^Vous avez déjà décidé une étape de cette demande : /);
    assert.equal(s.accord('ibrahima', id), 200);
  });

  test('en parallèle, un accord en remplacement ne vaut que pour une étape, et le nom propre l\'emporte', () => {
    const s = preparer((p) => { circuit(p).mode = 'parallel'; });
    s.remplacer('ibrahima', 'mariama');
    s.remplacer('fatou', 'mariama');
    const deux = s.demander();
    assert.equal(s.accord('mariama', deux), 200);
    assert.deepEqual(s.lire(deux)._approval.steps.map((x) => x.status), ['approved', 'pending']);
    assert.equal(s.accord('mariama', deux), 403);

    const t = preparer((p) => { circuit(p).mode = 'parallel'; });
    t.remplacer('ibrahima', 'fatou');
    const id = t.demander();
    assert.equal(t.accord('fatou', id), 200);
    assert.deepEqual(t.lire(id)._approval.steps.map((x) => [x.status, x.onBehalfOf]), [['pending', undefined], ['approved', undefined]]);
  });

  test('un nouveau tour repart de zéro', () => {
    const s = preparer((p) => { const w = res(p).features.get('reserver-salle').elements.get('workflow.json').document; w.transitions.push({ id: 'reprendre', label: 'Reprendre', from: 'REJETEE', to: 'SOUMISE', roles: ['demandeur'] }); w.final = ['ANNULEE']; });
    s.remplacer('ibrahima', 'fatou');
    const id = s.demander();
    s.accord('fatou', id);
    s.remplacer('fatou', 'mariama');
    assert.equal(s.refus('mariama', id), 200);
    s.ok('awa', 'POST', `${RESA}/${id}/transitions/reprendre`, {});
    assert.deepEqual(s.attendu('fatou', id), ['A004']);
  });
});

describe('ce qu\'avait la personne absente, jamais plus', () => {
  test('la personne absente a perdu son rôle : son remplaçant aussi', () => {
    const s = preparer(etapes(['Gestion', { role: 'gestionnaire' }]));
    s.remplacer('fatou', 'mariama');
    const id = s.demander();
    assert.deepEqual(s.attendu('mariama', id), ['A003']);
    const compte = s.moteur.annuaire.get('A003');
    compte.roles = compte.roles.filter((r) => !r.includes('gestionnaire'));
    assert.deepEqual(s.attendu('mariama', id), []);
    assert.equal(s.accord('mariama', id), 403);
  });

  test('pas de chaîne', () => {
    const s = preparer();
    const premier = s.remplacer('ibrahima', 'mariama');
    assert.equal(premier.replacementAbsent, false);
    s.remplacer('mariama', 'moussa');
    const id = s.demander();
    assert.equal(s.accord('moussa', id), 403);
    assert.equal(s.ok('ibrahima', 'GET', '/api/replacements').items[0].replacementAbsent, true, 'la page avertit');
    assert.equal(s.accord('mariama', id), 200, 'le remplaçant choisi décide toujours');
  });

  test('un circuit sans l\'option n\'admet personne, même si un autre l\'admet', () => {
    const sans = projet((p) => { delete circuit(p).delegation; });
    assert.equal(verifierProjet(sans).valide, true);
    const { modele } = resoudreProjet(sans);
    assert.equal(JSON.stringify(modele).includes('delegation'), false);
    assert.equal(modele.notifications['replacement-started'], undefined);
    const p = projet((x) => {
      const w = res(x).features.get('reserver-salle').elements.get('workflow.json').document;
      w.approvals.autre = structuredClone(w.approvals['circuit-validation']);
      delete w.approvals['circuit-validation'].delegation;
      w.transitions.find((t) => t.id === 'annuler').approval = 'autre';
      w.transitions.find((t) => t.id === 'annuler').from = 'VALIDEE';
      delete w.transitions.find((t) => t.id === 'annuler').roles;
      delete w.approvals.autre.onReject;
    });
    const r = verifierProjet(p);
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    const { modele: m, essai } = resoudreProjet(p);
    const moteur = creerMoteur(m, { essai }); moteur.reinitialiser();
    const api = creerApi(moteur);
    const appel = (identifiant, methode, chemin, corps) => api.traiter({ methode, chemin, corps, requete: {}, identifiant });
    assert.equal(appel('ibrahima', 'POST', '/api/replacements', { replacement: 'A005', from: '2027-01-04', to: '2027-01-05' }).status, 201);
    // Une réservation validée du jeu d'essai attend au circuit qui l'admet ; aucune demande soumise au circuit qui ne l'admet pas.
    assert.deepEqual(new Set(appel('mariama', 'GET', '/api/tasks').corps.items.map((t) => t.transition)), new Set(['annuler']));
  });

  test('un rôle exigé : seul un de ses porteurs remplace', () => {
    const parRole = (p) => { circuit(p).delegation = { role: 'gestionnaire' }; };
    const s = preparer(parRole);
    assert.deepEqual(erreurs(s.declarer('ibrahima', { replacement: 'A005', from: '2027-01-04', to: '2027-01-05' })), [['replacement', 'noEffect']]);
    s.remplacer('ibrahima', 'fatou');
    const id = s.demander();
    assert.deepEqual(s.attendu('fatou', id), ['A004']);
    const compte = s.moteur.annuaire.get('A003');
    compte.roles = compte.roles.filter((r) => !r.includes('gestionnaire'));
    assert.deepEqual(s.attendu('fatou', id), [], 'le rôle est jugé au moment de décider');
  });
});

describe('déclarer', () => {
  const jours = (from, to, replacement = 'A005') => ({ replacement, from, to });

  test('la période : dates obligatoires et lisibles, pas de passé, fin après le début, 366 jours au plus', () => {
    const s = preparer();
    const cas = (corps) => erreurs(s.declarer('ibrahima', corps));
    assert.deepEqual(cas({ replacement: 'A005' }), [['from', 'required'], ['to', 'required']]);
    assert.deepEqual(cas(jours('04/01/2027', '2027-02-30')), [['from', 'format'], ['to', 'format']]);
    assert.deepEqual(cas(jours('2027-01-03', '2027-01-10')), [['from', 'notInPast']]);
    assert.deepEqual(cas(jours('2027-01-10', '2027-01-09')), [['to', 'after']]);
    assert.deepEqual(cas(jours('2027-01-04', '2028-01-06')), [['to', 'max']]);
    assert.equal(s.declarer('ibrahima', jours('2027-01-04', '2028-01-05')).status, 201, '366 jours après le début');
    assert.equal(s.declarer('fatou', jours('2027-01-04', '2027-01-04')).status, 201, 'un seul jour');
  });

  test('les bornes sont incluses, dans le fuseau de l\'application', () => {
    const s = preparer((p) => { p.app.locale = { ...p.app.locale, timezone: 'Pacific/Auckland' }; });
    const id = s.demander();
    assert.equal(s.moteur.aujourdhui(), '2027-01-04');
    s.remplacer('ibrahima', 'mariama', { from: '2027-01-05', to: '2027-01-05' });
    s.avancer('PT15H59M');
    assert.deepEqual([s.moteur.aujourdhui(), s.attendu('mariama', id)], ['2027-01-04', []]);
    s.avancer('PT1M');
    assert.deepEqual([s.moteur.aujourdhui(), s.attendu('mariama', id)], ['2027-01-05', ['A004']]);
    s.avancer('PT23H59M');
    assert.deepEqual(s.attendu('mariama', id), ['A004']);
    s.avancer('PT1M');
    assert.deepEqual([s.moteur.aujourdhui(), s.attendu('mariama', id)], ['2027-01-06', []]);
  });

  test('le remplaçant : connu, autre que soi, pas deux fois sur une même période', () => {
    const s = preparer();
    const cas = (corps) => erreurs(s.declarer('ibrahima', corps));
    assert.deepEqual(cas({ from: '2027-01-04', to: '2027-01-05' }), [['replacement', 'required']]);
    assert.deepEqual(cas(jours('2027-01-04', '2027-01-05', 'A999')), [['replacement', 'reference']]);
    assert.deepEqual(cas(jours('2027-01-04', '2027-01-05', 'A004')), [['replacement', 'self']]);
    assert.deepEqual(cas({ ...jours('2027-01-04', '2027-01-05'), modules: ['rh-socle'] }), [['modules', 'reference']]);
    const x = s.remplacer('ibrahima', 'mariama', { from: '2027-01-10', to: '2027-01-20' });
    assert.deepEqual(cas(jours('2027-01-20', '2027-01-22')), [['replacement', 'unique']]);
    assert.equal(s.declarer('ibrahima', jours('2027-01-21', '2027-01-22')).status, 201);
    assert.equal(s.declarer('ibrahima', jours('2027-01-12', '2027-01-13', 'A002')).status, 201, 'plusieurs remplaçants se partagent une période');
    assert.equal(s.arreter('ibrahima', x).status, 200);
    assert.equal(s.declarer('ibrahima', jours('2027-01-15', '2027-01-16')).status, 201, 'un remplacement arrêté ne bloque plus');
  });

  test('le corps de la requête est fermé', () => {
    const s = preparer();
    assert.equal(s.declarer('ibrahima', { ...jours('2027-01-04', '2027-01-05'), motif: 'congé' }).status, 400);
    assert.equal(s.declarer('ibrahima', { ...jours('2027-01-04', '2027-01-05'), modules: [] }).status, 400);
    assert.equal(s.appel(null, 'GET', '/api/replacements').status, 401);
  });

  test('chacun lit les siens, donnés et reçus ; les autres ne les voient pas', () => {
    const s = preparer(gestion);
    const x = s.remplacer('ibrahima', 'mariama');
    const vus = (persona, requete) => s.ok(persona, 'GET', '/api/replacements', null, requete).items.map((y) => y.id);
    assert.deepEqual([vus('ibrahima'), vus('mariama'), vus('fatou')], [[x.id], [x.id], []]);
    assert.deepEqual(vus('moussa', { scope: 'managed' }), [x.id]);
    assert.deepEqual(vus('moussa'), []);
    assert.equal(s.appel('fatou', 'GET', '/api/replacements', null, { scope: 'managed' }).status, 403);
    assert.equal(s.appel('fatou', 'GET', '/api/replacements', null, { scope: 'tous' }).status, 400);
    assert.deepEqual([x.status, x.canStop, x.modules, x.createdBy.login], ['active', true, null, 'A004']);
  });

  test('arrêter : les deux personnes ou le gestionnaire, une seule fois ; l\'effet est immédiat', () => {
    const s = preparer(gestion);
    const id = s.demander();
    const x = s.remplacer('ibrahima', 'mariama');
    assert.equal(s.arreter('fatou', x).status, 404);
    const arrete = s.arreter('mariama', x);
    assert.deepEqual([arrete.corps.status, arrete.corps.stoppedBy.login, arrete.corps.canStop], ['stopped', 'A005', false]);
    assert.equal(s.arreter('ibrahima', x).status, 409);
    assert.deepEqual(s.attendu('mariama', id), []);
    assert.equal(s.arreter('moussa', s.remplacer('ibrahima', 'fatou')).status, 200, 'le gestionnaire arrête celui d\'un autre');
  });

  test('un gestionnaire nomme pour une autre personne, dans ses modules, jamais lui-même', () => {
    const s = preparer(gestion);
    const corps = { absent: 'A004', replacement: 'A005', from: '2027-01-04', to: '2027-01-10' };
    assert.equal(s.declarer('fatou', corps).status, 403);
    assert.deepEqual(erreurs(s.declarer('moussa', { ...corps, replacement: 'A002' })), [['replacement', 'self']]);
    assert.deepEqual(erreurs(s.declarer('moussa', { ...corps, absent: 'A999' })), [['absent', 'reference']]);
    const x = s.declarer('moussa', corps);
    assert.equal(x.status, 201);
    assert.deepEqual([x.corps.absent.login, x.corps.modules, x.corps.createdBy.login], ['A004', ['reservations'], 'A002']);
    assert.deepEqual(s.attendu('mariama', s.demander()), ['A004']);
  });

  test('chercher une personne : deux lettres, sans accents, jamais soi-même ni qui n\'aurait aucun effet', () => {
    const s = preparer(gestion);
    const cherche = (persona, requete) => s.ok(persona, 'GET', '/api/replacements/candidates', null, requete).items.map((u) => u.login);
    assert.deepEqual(cherche('ibrahima', { q: 'm' }), []);
    assert.deepEqual(cherche('ibrahima', { q: 'MÀRIA' }), ['A005']);
    assert.deepEqual(cherche('ibrahima', { q: 'a004' }), []);
    assert.equal(s.appel('ibrahima', 'GET', '/api/replacements/candidates', null, { q: 'ma', role: 'absent' }).status, 403);
    assert.deepEqual(cherche('moussa', { q: 'a00', role: 'absent' }).sort(), Object.values(LOGIN));
    const t = preparer((p) => { circuit(p).delegation = { role: 'gestionnaire' }; });
    assert.deepEqual(t.ok('ibrahima', 'GET', '/api/replacements/candidates', null, { q: 'a00' }).items, [{ login: 'A003', label: t.moteur.nomDe('A003') }]);
  });

  test('les routes et la clé de /api/meta/app ne sont servies qu\'avec l\'option', () => {
    const s = preparer(gestion);
    assert.deepEqual(s.ok('moussa', 'GET', '/api/meta/app').replacements, { modules: [{ name: 'reservations', label: s.modele.modules.reservations.label }], managed: ['reservations'] });
    assert.deepEqual(s.ok('awa', 'GET', '/api/meta/app').replacements.managed, []);
    assert.ok(s.ok('awa', 'GET', '/api/openapi.json').paths['/api/replacements/{id}/stop']);
    const t = preparer((p) => { delete circuit(p).delegation; });
    assert.equal(t.ok('awa', 'GET', '/api/meta/app').replacements, undefined);
    assert.equal(t.appel('awa', 'GET', '/api/replacements').status, 404);
    assert.equal(JSON.stringify(t.ok('awa', 'GET', '/api/openapi.json')).includes('eplacement'), false);
  });
});

describe('prévenir', () => {
  test('le remplaçant reçoit la même demande que l\'approbateur, avec le nom remplacé', () => {
    const s = preparer();
    s.remplacer('ibrahima', 'mariama');
    s.demander();
    assert.equal(s.avis('ibrahima', 'approval-requested').length, 1);
    const [n] = s.avis('mariama', 'approval-requested');
    assert.match(n.body, new RegExp(`En remplacement de ${s.moteur.nomDe('A004')}\\.$`));
    assert.doesNotMatch(s.avis('ibrahima', 'approval-requested')[0].body, /remplacement/);
  });

  test('une personne qui remplace deux approbateurs de l\'étape n\'est prévenue qu\'une fois ; la relance la vise aussi', () => {
    const s = preparer(etapes(['Accord', { role: 'gestionnaire' }, { timeout: 'P2D', onTimeout: 'remind' }]));
    s.remplacer('fatou', 'mariama');
    const id = s.demander();
    const recus = (modele) => s.avis('mariama', modele).filter((n) => n.record === id).length;
    assert.equal(recus('approval-requested'), 1);
    s.avancer('P3D');
    assert.equal(recus('approval-reminder'), 1);
  });

  test('le début s\'annonce une fois, à la création ou au premier passage du jour, avec le nombre de demandes en attente', () => {
    const s = preparer();
    s.demander(); s.demander();
    const enAttente = s.taches('ibrahima').length;
    s.remplacer('ibrahima', 'mariama');
    assert.match(s.avis('mariama', 'replacement-started')[0].body, new RegExp(`${enAttente}\\.$`));
    s.remplacer('ibrahima', 'moussa', { from: '2027-01-06' });
    assert.equal(s.avis('moussa', 'replacement-started').length, 0);
    s.avancer('P1D');
    assert.equal(s.avis('moussa', 'replacement-started').length, 0);
    s.avancer('P1D'); s.avancer('P1D');
    assert.equal(s.avis('moussa', 'replacement-started').length, 1);
    assert.equal(s.avis('mariama', 'replacement-started').length, 1);
  });

  test('un geste fait par un autre prévient les deux personnes, jamais son auteur', () => {
    const s = preparer(gestion);
    const x = s.declarer('moussa', { absent: 'A004', replacement: 'A005', from: '2027-01-05', to: '2027-01-10' }).corps;
    assert.deepEqual(['ibrahima', 'mariama', 'moussa'].map((p) => s.avis(p, 'replacement-changed').length), [1, 1, 0]);
    s.arreter('mariama', x);
    assert.deepEqual(['ibrahima', 'mariama', 'moussa'].map((p) => s.avis(p, 'replacement-changed').length), [2, 1, 0]);
    assert.match(s.avis('ibrahima', 'replacement-changed')[1].body, /^Arrêté par /);
    assert.equal(s.remplacer('ibrahima', 'fatou') && s.avis('fatou', 'replacement-changed').length, 0, 'déclaré par soi-même : le début suffit');
  });
});

describe('modèle, validateur et outillage', () => {
  const codes = (...mutations) => verifierProjet(projet(...mutations)).anomalies.map((a) => a.code);

  test('delegation/1 est requise, et un moteur refuse un modèle qui l\'a perdue', () => {
    const { modele, essai } = resoudreProjet(projet(gestion));
    assert.ok(modele.capabilities.includes('delegation/1'));
    assert.deepEqual(modele.workflows.find((w) => w.approvals['circuit-validation']).approvals['circuit-validation'].delegation, {});
    const sans = { ...modele, capabilities: modele.capabilities.filter((c) => c !== 'delegation/1') };
    assert.throws(() => creerMoteur(sans, { essai }), /sans la capacité delegation\/1/);
  });

  test('le rôle exigé existe ; un rôle qui gère les remplacements est sans structure, et utile', () => {
    assert.deepEqual(codes((p) => { circuit(p).delegation = { role: 'inconnu' }; }), ['reference-inconnue', ...codes()]);
    assert.deepEqual(codes(gestion), codes());
    assert.deepEqual(codes(gestion, (p) => { delete circuit(p).delegation; }), ['remplacement-sans-effet', ...codes()]);
    assert.ok(codes(gestion, (p) => { p.app.activations = { organization: true }; roles(p)['gestion-absences'].for = { structure: 'SE' }; }).includes('remplacement-role-restreint'));
    assert.ok(codes(gestion, (p) => { p.app.activations = { organization: true }; roles(p)['gestion-absences'].scope = 'structure'; }).includes('remplacement-role-restreint'));
  });

  test('renommer le rôle exigé suit la référence ; la comparaison le dit en clair', async () => {
    const avant = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue });
    const poser = (delegation) => ({ op: 'modifierCircuit', module: 'reservations', fonctionnalite: 'reserver-salle', circuit: 'circuit-validation', changements: { delegation } });
    const { espace } = await proposer(avant, [poser({ role: 'gestionnaire' })]);
    const dits = comparer(avant, espace).map((c) => c.resume).join('\n');
    assert.match(dits, /remplacement d'un approbateur absent.*Gestionnaire des salles/);
    renommerDansEspace(espace, { genre: 'role', module: 'reservations', ancien: 'gestionnaire', nouveau: 'gestionnaire-salle' });
    assert.equal(espace.fichiers.get(WORKFLOW).approvals['circuit-validation'].delegation.role, 'gestionnaire-salle');
  });

  test('scénarios : étape replace, constat onBehalfOf, arrêt', async () => {
    const resa = { entity: 'Reservation', name: 'demande' };
    const steps = [
      { as: 'awa', create: resa.entity, name: resa.name, with: { objet: 'Atelier fictif', salle: 'BAOBAB', debut: '2027-01-20T09:00', fin: '2027-01-20T10:00', participants: 5, demandeur: 'A001' } },
      { as: 'awa', transition: 'soumettre', on: 'demande' },
      { as: 'moussa', replace: { by: 'mariama', for: 'ibrahima', from: '2027-01-04', to: '2027-01-08' }, expect: { notified: [{ to: 'ibrahima', template: 'replacement-changed' }, { to: 'mariama', template: 'replacement-started' }] } },
      { as: 'ibrahima', replace: { by: 'ibrahima', from: '2027-01-04', to: '2027-01-08' }, expect: { refused: 'self' } },
      { as: 'mariama', transition: 'valider', on: 'demande', expect: { history: { last: [{ kind: 'step', by: { persona: 'mariama' }, onBehalfOf: { persona: 'ibrahima' } }] } } },
      { as: 'moussa', replace: { by: 'mariama', for: 'ibrahima', stop: true } },
      { as: 'fatou', transition: 'valider', on: 'demande', expect: { history: { last: [{ kind: 'step', by: { persona: 'fatou' }, onBehalfOf: null }, { kind: 'transition' }, { kind: 'closed' }] } } },
    ];
    const p = projet(gestion);
    const salle = Object.keys(resoudreProjet(p).essai).length && resoudreProjet(p).essai.data.find((d) => d.entity === 'reservations:Salle').rows[0];
    steps[0].with.salle = salle[resoudreProjet(p).modele.entities['reservations:Salle'].key];
    res(p).features.get('reserver-salle').scenarios.document.scenarios = [{ id: 'remplacement', label: 'Remplacement', steps }];
    const r = verifierProjet(p);
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    const { modele, essai, ressources } = resoudreProjet(p);
    const moteur = creerMoteur(modele, { essai, ressources });
    const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)), scenarios: essai.scenarios.filter((x) => x.id === 'remplacement') });
    assert.equal(bilan.ok, true, JSON.stringify(bilan.resultats, null, 1));
    steps[2].replace.by = 'personne';
    assert.ok(verifierProjet(p).anomalies.some((a) => a.code === 'persona-inconnu' && a.chemin.endsWith('/steps/2/replace/by')));
  });
});

describe('gestion des remplacements confiée à un rôle (opérations typées)', () => {
  const fichier = 'modules/reservations/roles.json';
  const op = (nom, role) => [{ op: nom, module: 'reservations', role }];
  const refus = (espace, nom, role, code) => assert.throws(() => appliquerOperations(espace, op(nom, role)), (e) => e.code === code, code);

  test('confier, retirer, et leurs refus', () => {
    const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue });
    refus(espace, 'confierRemplacements', 'inconnu', 'role-inconnu');
    refus(espace, 'retirerRemplacements', 'directeur', 'autorisation-inconnue');
    const { espace: avec } = appliquerOperations(espace, op('confierRemplacements', 'directeur'));
    assert.equal(avec.fichiers.get(fichier).roles.directeur.replacements, 'write');
    assert.match(comparer(espace, avec)[0].resume, /peut désormais nommer un remplaçant/);
    refus(avec, 'confierRemplacements', 'directeur', 'deja-autorise');
    const { espace: sans } = appliquerOperations(avec, op('retirerRemplacements', 'directeur'));
    assert.deepEqual(sans.fichiers.get(fichier), espace.fichiers.get(fichier));
  });

  test('un rôle réservé à une structure, ou de portée restreinte, est refusé', () => {
    for (const plus of [{ for: { structure: 'DG' } }, { scope: 'structure' }]) {
      const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue });
      Object.assign(espace.fichiers.get(fichier).roles.directeur, plus);
      refus(espace, 'confierRemplacements', 'directeur', 'role-restreint');
    }
  });
});
