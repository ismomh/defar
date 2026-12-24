// Personnes écartées des approbateurs (excludeApprovers, business-lifecycle 2.6.0 ;
// docs/conception-exclusion-approbateurs.md, partie A), dans la référence : gestion-salles où une réservation se fait
// pour un tiers. Awa (A001) soumet, le demandeur (bénéficiaire) est désigné par la relation demandeur ; Fatou (A003)
// est seule à porter le rôle gestionnaire.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { ouvrirEspace } from '../src/espace.js';
import { renommerDansEspace } from '../src/references.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { sansSuivi } from './projets/sans-suivi.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const base = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
const WORKFLOW = 'modules/reservations/features/reserver-salle/workflow.json';
const RESA = '/api/data/reservations/Reservation';
const res = (p) => p.modules.get('reservations');
const workflow = (p) => res(p).features.get('reserver-salle').elements.get('workflow.json').document;
const circuit = (p) => workflow(p).approvals['circuit-validation'];
/** Une réservation se fait pour un tiers : le demandeur se choisit, et le rôle demandeur voit tout. */
const pourUnTiers = (p) => {
  res(p).domain.entities.Reservation.relations.demandeur.readOnly = false;
  res(p).roles.roles.demandeur.entities.Reservation = 'write';
};

function projet(mutation) {
  const p = structuredClone(base);
  pourUnTiers(p);
  circuit(p).excludeApprovers = ['demandeur'];
  mutation?.(p);
  return p;
}

function preparer(mutation) {
  const p = projet(mutation);
  const r = verifierProjet(p);
  assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
  const { modele, essai, ressources } = resoudreProjet(p);
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (...args) => { const x = appel(...args); assert.ok(x.status < 400, `${args.slice(0, 3).join(' ')} : ${x.status} ${JSON.stringify(x.corps)}`); return x.corps; };
  const fiche = (persona) => moteur.magasin.tous('rh-socle:Agent').find((x) => x.matricule === ok(persona, 'GET', '/api/meta/session').login).id;
  let jour = 10;
  /** Demande soumise par auteur pour beneficiaire ; rend son identifiant. */
  const demander = (beneficiaire, auteur = 'awa') => {
    jour += 1;
    const salle = ok('awa', 'GET', '/api/data/reservations/Salle').items[0].id;
    const { id } = ok(auteur, 'POST', RESA, { objet: 'Réunion fictive', salle, debut: `2027-01-${jour}T09:00`, fin: `2027-01-${jour}T10:00`, participants: 5, demandeur: beneficiaire && fiche(beneficiaire) });
    ok(auteur, 'POST', `${RESA}/${id}/transitions/soumettre`, {});
    return id;
  };
  const accord = (persona, id) => appel(persona, 'POST', `${RESA}/${id}/transitions/valider`, {});
  const lire = (id, persona = 'awa') => ok(persona, 'GET', `${RESA}/${id}`);
  const etapes = (id) => lire(id)._approval.steps.map((s) => [s.status, (s.approvers ?? []).map((a) => a.login)]);
  return { modele, moteur, appel, ok, fiche, demander, accord, lire, etapes };
}

/** Direction (Ibrahima), puis gestionnaire (Fatou, seule à porter le rôle). */
const direction = (p) => { circuit(p).steps = [{ label: 'Direction', approver: { user: 'A004' } }, { label: 'Gestion', approver: { role: 'gestionnaire' } }]; };
const uneEtape = (approver) => (p) => { circuit(p).steps = [{ label: 'Accord', approver }]; };

describe('modèle', () => {
  test('le modèle résolu porte excludeApprovers et requiert excludedApprovers/1 ; sans l\'option, ni l\'un ni l\'autre', () => {
    const { modele } = preparer();
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['changes/1', 'excludedApprovers/1']);
    assert.deepEqual(modele.workflows[0].approvals['circuit-validation'].excludeApprovers, ['demandeur']);
    const sans = resoudreProjet(sansSuivi(base)).modele;
    assert.equal(sans.format, 'defar-modele/1');
    assert.equal(Object.hasOwn(sans.workflows[0].approvals['circuit-validation'], 'excludeApprovers'), false);
  });

  test('le moteur refuse de démarrer sur un modèle qui emploie l\'option sans déclarer la capacité', () => {
    const { modele, essai, ressources } = resoudreProjet(projet());
    modele.capabilities = [];
    assert.throws(() => creerMoteur(modele, { essai, ressources }), /sans la capacité excludedApprovers\/1/);
  });

  const E = '/approvals/circuit-validation/excludeApprovers/0';
  for (const [nom, membre, code, prepare] of [
    ['membre inconnu', 'absent', 'reference-inconnue'],
    ['attribut', 'objet', 'exclusion-invalide'],
    ['relation vers autre chose qu\'une personne', 'salle', 'exclusion-invalide'],
    ['liste de personnes', 'membres', 'exclusion-invalide', (p) => { res(p).domain.entities.Reservation.relations.membres = { kind: 'manyToMany', target: 'rh-socle:Agent' }; }],
  ]) {
    test(`validateur, ${nom} : ${code}`, () => {
      const { anomalies } = verifierProjet(projet((p) => { prepare?.(p); circuit(p).excludeApprovers = [membre]; }));
      assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur').map((a) => [a.code, a.fichier, a.chemin]), [[code, WORKFLOW, E]], formaterAnomalies(anomalies));
    });
  }
});

describe('exécution', () => {
  test('sans l\'option, le bénéficiaire approuve la demande faite pour lui (le besoin)', () => {
    const s = preparer((p) => { direction(p); delete circuit(p).excludeApprovers; });
    const id = s.demander('fatou');
    assert.equal(s.accord('ibrahima', id).status, 200);
    assert.equal(s.accord('fatou', id).status, 200);
    assert.equal(s.lire(id).statut, 'VALIDEE');
  });

  for (const onNoApprover of ['skip', 'block']) {
    test(`onNoApprover ${onNoApprover} : l'étape dont le bénéficiaire est le seul approbateur attend, son accord est refusé`, () => {
      const s = preparer((p) => { direction(p); circuit(p).onNoApprover = onNoApprover; });
      const id = s.demander('fatou');
      s.accord('ibrahima', id);
      assert.deepEqual(s.etapes(id), [['approved', []], ['pending', []]]);
      assert.equal(s.lire(id).statut, 'SOUMISE');
      assert.equal(s.lire(id, 'fatou')._approval.canDecide, false);
      assert.deepEqual(s.ok('fatou', 'GET', '/api/tasks').items.filter((t) => t.record.id === id), []);
      assert.equal(s.accord('fatou', id).status, 403);
    });
  }

  test('skip garde son sens quand personne n\'était désigné, et quand seul l\'auteur l\'était', () => {
    const personne = preparer((p) => { p.trial.document.personas.fatou.roles = ['agent']; uneEtape({ role: 'gestionnaire' })(p); });
    assert.equal(personne.lire(personne.demander('mariama')).statut, 'VALIDEE');
    const auteur = preparer(uneEtape({ role: 'gestionnaire' }));
    assert.equal(auteur.lire(auteur.demander('mariama', 'fatou')).statut, 'VALIDEE');
  });

  test('auteur, bénéficiaire et seul approbateur à la fois : skip ne passe pas l\'étape, l\'option l\'emporte', () => {
    const s = preparer(uneEtape({ role: 'gestionnaire' }));
    const id = s.demander('fatou', 'fatou');
    assert.deepEqual(s.etapes(id), [['pending', []]]);
    assert.equal(s.lire(id).statut, 'SOUMISE');
  });

  test('demande faite pour quelqu\'un d\'autre : le gestionnaire approuve comme avant', () => {
    const s = preparer();
    const id = s.demander('moussa');
    s.accord('ibrahima', id);
    assert.deepEqual(s.etapes(id)[1], ['pending', ['A003']]);
    assert.equal(s.accord('fatou', id).status, 200);
    assert.equal(s.lire(id).statut, 'VALIDEE');
  });

  for (const [nom, approver] of [['personne', { user: 'A003' }], ['règle', { rule: 'leDemandeur' }], ['rôle', { role: 'gestionnaire' }]]) {
    test(`désignation par ${nom} : la personne écartée ne décide pas`, () => {
      const s = preparer((p) => {
        uneEtape(approver)(p);
        if (approver.rule) res(p).features.get('reserver-salle').rules.document.rules.leDemandeur = { label: 'Le demandeur', usage: 'approver', entity: 'Reservation', expr: { var: 'demandeur' } };
      });
      const id = s.demander('fatou');
      assert.deepEqual(s.etapes(id), [['pending', []]]);
      assert.equal(s.accord('fatou', id).status, 403);
    });
  }

  test('devenue bénéficiaire pendant l\'attente, la personne ne décide plus ; elle décide de nouveau si le champ change encore', () => {
    const s = preparer((p) => { workflow(p).editableStates.push('SOUMISE'); uneEtape({ role: 'gestionnaire' })(p); });
    const id = s.demander('mariama');
    assert.deepEqual(s.etapes(id), [['pending', ['A003']]]);
    s.ok('awa', 'PATCH', `${RESA}/${id}`, { demandeur: s.fiche('fatou') });
    assert.equal(s.lire(id, 'fatou')._approval.canDecide, false);
    assert.deepEqual(s.ok('fatou', 'GET', '/api/tasks').items.filter((t) => t.record.id === id), []);
    assert.equal(s.accord('fatou', id).status, 403);
    s.ok('awa', 'PATCH', `${RESA}/${id}`, { demandeur: s.fiche('mariama') });
    assert.equal(s.accord('fatou', id).status, 200);
  });

  test('un bénéficiaire vide n\'écarte personne', () => {
    const s = preparer((p) => {
      uneEtape({ role: 'gestionnaire' })(p);
      const { relations } = res(p).domain.entities.Reservation;
      relations.beneficiaire = { kind: 'manyToOne', target: 'rh-socle:Agent' };
      circuit(p).excludeApprovers = ['beneficiaire'];
    });
    const id = s.demander('mariama');
    assert.deepEqual(s.etapes(id), [['pending', ['A003']]]);
    assert.equal(s.accord('fatou', id).status, 200);
  });

  test('allowSelfApproval ne rétablit pas l\'auteur s\'il est aussi le bénéficiaire', () => {
    const s = preparer((p) => { circuit(p).allowSelfApproval = true; uneEtape({ role: 'gestionnaire' })(p); });
    const pourElle = s.demander('fatou', 'fatou');
    assert.equal(s.accord('fatou', pourElle).status, 403);
    const pourAutrui = s.demander('mariama', 'fatou');
    assert.equal(s.accord('fatou', pourAutrui).status, 200);
  });

  test('escalade : la personne écartée n\'est pas ajoutée ; elle l\'est pour la demande d\'un autre', () => {
    const s = preparer((p) => { circuit(p).steps = [{ label: 'Accord', approver: { user: 'A004' }, timeout: 'P2D', onTimeout: 'escalate', escalateTo: { role: 'gestionnaire' } }]; });
    const [pourFatou, pourMariama] = [s.demander('fatou'), s.demander('mariama')];
    s.ok('awa', 'POST', '/api/essai/horloge', { avancer: 'P3D' });
    assert.deepEqual(s.etapes(pourFatou), [['pending', ['A004']]]);
    assert.deepEqual(s.etapes(pourMariama), [['pending', ['A004', 'A003']]]);
  });

  test('parallèle : l\'accord du bénéficiaire ne vaut pour aucune étape ; quorum any attend l\'autre approbateur', () => {
    const s = preparer((p) => { Object.assign(circuit(p), { mode: 'parallel', quorum: 'any', steps: [{ label: 'Gestion', approver: { role: 'gestionnaire' } }, { label: 'Direction', approver: { user: 'A004' } }] }); });
    const id = s.demander('fatou');
    assert.deepEqual(s.etapes(id), [['pending', []], ['pending', ['A004']]]);
    assert.equal(s.accord('fatou', id).status, 403);
    assert.equal(s.accord('ibrahima', id).status, 200);
    assert.equal(s.lire(id).statut, 'VALIDEE');
  });
});

test('reprise de données : une ligne dont la personne écartée est la seule à pouvoir approuver est refusée, comme pour l\'auteur', async () => {
  const p = await chargerProjet(join(racine, 'examples/epreuve-reprise'), { catalogue: join(racine, 'examples/catalogue') });
  // Sans l'écart de l'auteur, la seule exclusion est celle du circuit.
  Object.assign(p.modules.get('fournitures').features.get('demander').elements.get('workflow.json').document.approvals.chef,
    { allowSelfApproval: true, excludeApprovers: ['demandeur'], onNoApprover: 'skip' });
  const { modele, essai, ressources } = resoudreProjet(p);
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser();
  const codes = (persona) => {
    const texte = `N° registre;Référence;Objet;Date de la demande;Date du besoin;Demandeur (matricule);Catégorie;Montant estimé;Urgent;Statut;Motif du refus\r\nR-010;;Bureau;03/06/2026;20/06/2026;${persona};BUREAU;;Non;En attente;\r\n`;
    const r = creerApi(moteur).traiter({ methode: 'POST', chemin: '/api/imports/fournitures/demandes/check', corps: { content: Buffer.from(texte, 'utf8').toString('base64') }, requete: {}, identifiant: 'mariama' });
    assert.equal(r.status, 201, JSON.stringify(r.corps));
    return r.corps.items.flatMap((i) => (i.errors ?? []).map((e) => e.code));
  };
  assert.deepEqual(codes('A004'), ['circuit-sans-approbateur']);
  assert.deepEqual(codes('A001'), []);
});

test('renommer la relation : excludeApprovers suit, et « où est utilisé » la cite', () => {
  const e = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
  e.fichiers.get(WORKFLOW).approvals['circuit-validation'].excludeApprovers = ['demandeur'];
  const vus = renommerDansEspace(e, { genre: 'membre', module: 'reservations', entite: 'Reservation', ancien: 'demandeur', nouveau: 'beneficiaire' });
  assert.ok(vus.some((x) => x.chemin.join('/') === 'approvals/circuit-validation/excludeApprovers/0'));
  assert.deepEqual(e.fichiers.get(WORKFLOW).approvals['circuit-validation'].excludeApprovers, ['beneficiaire']);
});
