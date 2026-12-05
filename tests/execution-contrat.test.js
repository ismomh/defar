// Compléments du contrat d'API demandés par le client web (docs/contrat-api.md) : lecture de l'horloge
// d'essai, motifs des transitions indisponibles (_allowed.unavailable), validation à blanc d'une
// transition, pagination à partir de 1, description et libellé de la session.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { transitionsPermises } from '../src/execution/workflow.js';

const PROJET = fileURLToPath(new URL('../examples/gestion-salles', import.meta.url));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const { api, moteur } = await demarrer(PROJET, { catalogue: CATALOGUE });

const appel = (methode, chemin, identifiant = null, corps = null, requete = {}) => api.traiter({ methode, chemin, identifiant, corps, requete });
const RESERVATIONS = '/api/data/reservations/Reservation';
const parObjet = (identifiant, objet) => appel('GET', RESERVATIONS, identifiant, null, { size: '200' }).corps.items.find((x) => x.objet === objet);

beforeEach(() => {
  assert.equal(appel('POST', '/api/essai/reinitialiser', null, {}).status, 200);
});

describe("horloge de l'essai", () => {
  test('GET /api/essai/horloge rend l\'instant et dit si l\'horloge est figée, sans rien changer', () => {
    assert.deepEqual(appel('GET', '/api/essai/horloge').corps, { instant: '2027-01-04T08:00:00Z', frozen: true });
    assert.deepEqual(appel('POST', '/api/essai/horloge', null, { avancer: 'P1D' }).corps, { instant: '2027-01-05T08:00:00Z', frozen: true });
    assert.deepEqual(appel('GET', '/api/essai/horloge').corps, { instant: '2027-01-05T08:00:00Z', frozen: true });
    assert.equal(appel('POST', '/api/essai/horloge', null, { instant: null }).corps.frozen, false);
    const libre = appel('GET', '/api/essai/horloge').corps;
    assert.equal(libre.frozen, false);
    assert.ok(Math.abs(Date.parse(libre.instant) - Date.now()) < 60_000);
  });
});

describe('motifs des transitions indisponibles', () => {
  test('état, approbation en cours, droit manquant : un motif court par transition non permise', () => {
    const soumise = parObjet('awa', 'Point projet SI');
    assert.deepEqual(soumise._allowed.transitions, ['annuler']);
    assert.deepEqual(soumise._allowed.unavailable, {
      soumettre: { code: 'state', message: 'Impossible dans l\'état « Soumise »' },
      valider: { code: 'approval', message: 'En attente d\'approbation : « Chef de service »' },
      rejeter: { code: 'forbidden', message: 'Vous ne pouvez pas déclencher « Rejeter »' },
    });
    // Moussa est le chef attendu : valider lui est permis.
    assert.ok(parObjet('moussa', 'Point projet SI')._allowed.transitions.includes('valider'));
  });

  test('garde fausse : le message et la règle du refus 409, pour qui a le droit de déclencher', () => {
    const cree = appel('POST', RESERVATIONS, 'awa', {
      objet: 'Séminaire', salle: appel('GET', '/api/data/reservations/Salle', 'awa').corps.items.find((s) => s.nom === 'Fromager').id,
      debut: '2027-01-12T09:00', fin: '2027-01-12T12:00', participants: 15,
    });
    assert.equal(cree.status, 201);
    const motif = cree.corps._allowed.unavailable.soumettre;
    const refus = appel('POST', `${RESERVATIONS}/${cree.corps.id}/transitions/soumettre`, 'awa', {});
    assert.equal(refus.status, 409);
    assert.deepEqual(motif, { code: 'condition', message: refus.corps.detail, rule: 'reservations:capaciteMax' });
    // Fatou n'a pas le rôle demandeur : la garde n'est pas évaluée pour elle.
    const vuParFatou = appel('GET', `${RESERVATIONS}/${cree.corps.id}`, 'fatou').corps;
    assert.equal(vuParFatou._allowed.unavailable.soumettre.code, 'forbidden');
  });

  test('attribut d\'état illisible : le motif state ne nomme pas l\'état', () => {
    const x = parObjet('awa', 'Point projet SI');
    const session = moteur.session('awa');
    const enr = moteur.magasin.lire('reservations:Reservation', x.id);
    const acces = moteur.acces(session, 'reservations:Reservation', enr);
    const sansEtat = { ...acces, niveau: (membre) => (membre === 'statut' ? 'none' : acces.niveau(membre)) };
    const { unavailable } = transitionsPermises(moteur, session, 'reservations:Reservation', enr, sansEtat);
    assert.deepEqual(unavailable.soumettre, { code: 'state', message: 'Impossible dans l\'état actuel' });
  });

  test('chaque motif annonce le refus qu\'on obtient en déclenchant la transition', () => {
    const attendu = { state: 409, approval: 403, forbidden: 403, condition: 409 };
    for (const persona of ['awa', 'moussa', 'fatou', 'ibrahima', 'mariama']) {
      for (const x of appel('GET', RESERVATIONS, persona, null, { size: '200' }).corps.items) {
        for (const [transition, motif] of Object.entries(x._allowed.unavailable)) {
          assert.ok(!x._allowed.transitions.includes(transition));
          const r = appel('POST', `${RESERVATIONS}/${x.id}/transitions/${transition}/validate`, persona, {});
          assert.equal(r.status, attendu[motif.code], `${persona}, ${x._display}, ${transition} : ${JSON.stringify(motif)} → ${r.status}`);
        }
      }
    }
  });
});

describe("validation à blanc d'une transition", () => {
  test('attributs exigés manquants : 200 { errors }, et rien ne change', () => {
    const avant = parObjet('fatou', 'Point projet SI');
    const chemin = `${RESERVATIONS}/${avant.id}/transitions/rejeter/validate`;
    const notifications = appel('GET', '/api/essai/notifications').corps.total;
    const r = appel('POST', chemin, 'fatou', {});
    assert.equal(r.status, 200);
    assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code]), [['commentaire', 'required']]);
    const complet = appel('POST', chemin, 'fatou', { values: { commentaire: 'Salle indisponible' } });
    assert.deepEqual(complet.corps, { errors: [] });
    const apres = parObjet('fatou', 'Point projet SI');
    assert.equal(apres.statut, 'SOUMISE');
    assert.equal(apres._version, avant._version);
    assert.equal(appel('GET', '/api/essai/notifications').corps.total, notifications);
    assert.equal(appel('GET', '/api/essai/evenements').corps.total, 0);
  });

  test('les autres refus restent des refus : droit, état, transition inconnue, attribut non attendu', () => {
    const x = parObjet('fatou', 'Point projet SI');
    const chemin = (t) => `${RESERVATIONS}/${x.id}/transitions/${t}/validate`;
    assert.equal(appel('POST', chemin('rejeter'), 'awa', {}).corps.code, 'transition-forbidden');
    assert.equal(appel('POST', chemin('soumettre'), 'awa', {}).corps.code, 'transition-not-available');
    assert.equal(appel('POST', chemin('inconnue'), 'fatou', {}).status, 404);
    assert.equal(appel('POST', chemin('rejeter'), 'fatou', { values: { objet: 'x' } }).status, 400);
  });

  test('accord d\'approbation à blanc : le circuit n\'avance pas', () => {
    const x = parObjet('moussa', 'Point projet SI');
    assert.deepEqual(appel('POST', `${RESERVATIONS}/${x.id}/transitions/valider/validate`, 'moussa', {}).corps, { errors: [] });
    const apres = parObjet('moussa', 'Point projet SI');
    assert.deepEqual(apres._approval, x._approval);
    assert.ok(apres._allowed.transitions.includes('valider'));
  });
});

describe('pagination et session', () => {
  test('page commence à 1 ; 0, négatif ou illisible valent 1', () => {
    const tous = appel('GET', RESERVATIONS, 'fatou', null, { size: '200' }).corps;
    const p1 = appel('GET', RESERVATIONS, 'fatou', null, { page: '1', size: '1' }).corps;
    assert.equal(p1.page, 1);
    assert.equal(p1.items[0].id, tous.items[0].id);
    for (const page of ['0', '-3', 'x']) assert.deepEqual(appel('GET', RESERVATIONS, 'fatou', null, { page, size: '1' }).corps, p1);
    assert.equal(appel('GET', RESERVATIONS, 'fatou', null, { page: '2', size: '1' }).corps.items[0].id, tous.items[1].id);
  });

  test('meta/session : label vient de la fiche, description du persona', () => {
    const s = appel('GET', '/api/meta/session', 'awa').corps;
    assert.equal(s.label, 'Awa Diop');
    assert.equal(s.description, 'Awa Diop, agent du service des études');
    assert.ok(s.record);
  });
});
