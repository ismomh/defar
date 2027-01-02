// Actions métier en phrases dans le moteur de référence (docs/conception-actions-metier.md, étape 1 ; docs/execution.md,
// « Actions ») : les réactions codées des exemples remplacées par des phrases, tout ou rien, recherche sans ambiguïté,
// structure au-dessus, valeur vide, bornes, fiche de départ changée pendant sa transition, trace.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { validerProjet } from '../src/validateur.js';
import { FICHES_MAX } from '../src/actions.js';
import { CATALOGUE, ENGAGER, achatsAvecAction, copie, sallesAvecAction } from './projets/actions.js';

const copies = [];
after(() => copies.forEach((c) => c.effacer()));
const garder = (c) => { copies.push(c); return c; };

const DEMANDE = '/api/data/achats/DemandeAchat';
const RESA = '/api/data/reservations/Reservation';
const SALLES = 'modules/reservations/features/reserver-salle';
const self = (nom) => ({ self: nom });
const v = (nom) => ({ var: nom });

async function ouvrir(p) {
  const { valide, anomalies } = await validerProjet(p.dossier, { catalogue: CATALOGUE });
  assert.ok(valide, anomalies.map((a) => `${a.code} ${a.fichier}${a.chemin} ${a.message}`).join('\n'));
  const ctx = await demarrer(p.dossier, { catalogue: CATALOGUE });
  const appel = (persona, methode, chemin, corps = null, requete = {}) => ctx.api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (...args) => {
    const r = appel(...args);
    assert.ok(r.status < 400, `${args[1]} ${args[2]} : ${r.status} ${JSON.stringify(r.corps)}`);
    return r.corps;
  };
  const tous = (ref) => ctx.moteur.magasin.tous(ref).filter((x) => !x._deleted);
  return { ...ctx, appel, ok, tous };
}

/** gestion-salles, une action lancée par la soumission d'une réservation. */
function aLaSoumission(steps, { entity = 'Reservation', avant = [] } = {}) {
  const p = garder(copie('gestion-salles'));
  p.ecrire(`${SALLES}/actions.json`, { $schema: 'https://fabrique.local/schemas/actions/v1.json', actions: { essai: { label: 'Essai fictif', entity, steps } } });
  p.changer(`${SALLES}/workflow.json`, (w) => { w.transitions[0].onComplete = [...avant, { run: 'essai' }]; });
  return p;
}

async function soumettre(p, changements = {}, avant = () => {}) {
  const s = await ouvrir(p);
  avant(s);
  const salle = s.tous('reservations:Salle')[0].id;
  const r = s.ok('moussa', 'POST', RESA, { objet: 'Réunion fictive', salle, debut: '2027-01-14T09:00', fin: '2027-01-14T10:00', participants: 5, ...changements });
  const reponse = s.appel('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
  return { ...s, r, reponse, apres: s.moteur.magasin.lire('reservations:Reservation', r.id) };
}

describe('les réactions codées des exemples, en phrases', () => {
  for (const [nom, creer, total] of [
    ['suivi-achats, budget engagé avec l\'approbation', () => achatsAvecAction(), 46],
    ['suivi-achats, budget engagé après coup', () => achatsAvecAction({ bloquant: false }), 46],
    ['gestion-salles, salles libérées', () => sallesAvecAction(), 23],
  ]) {
    test(`${nom} : tous les scénarios passent`, async () => {
      const p = garder(creer());
      const ctx = await demarrer(p.dossier, { catalogue: CATALOGUE });
      const resultats = await jouerScenarios({ modele: ctx.modele, essai: ctx.essai, transport: transportLocal(ctx.api) });
      assert.equal(resultats.total, total);
      assert.deepEqual(resultats.resultats.filter((x) => !x.ok).map((x) => [x.id, x.erreur]), []);
    });
  }
});

describe('tout ou rien', () => {
  const approuver = async (p) => {
    const s = await ouvrir(p);
    // Exercice clos : plus aucune ligne ouverte.
    for (const x of s.tous('budget:Exercice')) s.moteur.magasin.remplacer('budget:Exercice', { ...x, ouvert: false });
    const licences = s.tous('achats:DemandeAchat').find((x) => x.objet.startsWith('Licences'));
    const avant = { engagements: s.tous('budget:Engagement').length };
    return { ...s, avant, licences, reponse: s.appel('fatou', 'POST', `${DEMANDE}/${licences.id}/transitions/approuver`, {}), lire: () => s.moteur.magasin.lire('achats:DemandeAchat', licences.id) };
  };

  test('en tout ou rien, un refus annule l\'approbation et la personne lit le message de l\'analyste', async () => {
    const s = await approuver(garder(achatsAvecAction()));
    assert.equal(s.reponse.status, 409);
    assert.equal(s.reponse.corps.code, 'action-refused');
    assert.match(s.reponse.corps.detail ?? s.reponse.corps.message, /Aucune ligne budgétaire ouverte pour cette catégorie/);
    assert.deepEqual(s.lire(), s.licences);
    assert.equal(s.tous('budget:Engagement').length, s.avant.engagements);
  });

  test('après coup, l\'approbation est gardée et l\'échec consigné', async () => {
    const s = await approuver(garder(achatsAvecAction({ bloquant: false })));
    assert.equal(s.reponse.status, 200);
    assert.equal(s.lire().statut, 'APPROUVEE');
    const echecs = s.ok(null, 'GET', '/api/essai/echecs').items;
    assert.ok(echecs.some((e) => /Aucune ligne budgétaire ouverte/.test(JSON.stringify(e))), JSON.stringify(echecs));
  });

  test('ce qui a été écrit avant le refus est défait', async () => {
    const s = await soumettre(aLaSoumission([
      { create: { entity: 'TypeSalle', set: { code: 'FICTIF', libelle: self('objet') } } },
      { update: { on: 'self', set: { commentaire: 'écrit puis défait' } } },
      { check: { if: { '>': [self('participants'), 1] }, then: { refuse: 'Trop de monde' } } },
    ]));
    assert.equal(s.reponse.status, 409);
    assert.match(JSON.stringify(s.reponse.corps), /Trop de monde/);
    assert.equal(s.apres.statut, 'BROUILLON');
    assert.equal(s.apres.commentaire ?? null, null);
    assert.ok(!s.tous('reservations:TypeSalle').some((x) => x.code === 'FICTIF'));
  });

  test('un contrôle de l\'objet créé refuse tout, et le message ne cite aucune valeur de fiche', async () => {
    const s = await soumettre(aLaSoumission([{ create: { entity: 'Salle', set: { nom: self('salle.nom'), type: self('salle.type'), capacite: 3 } } }]));
    assert.equal(s.reponse.status, 409);
    const dit = JSON.stringify(s.reponse.corps);
    assert.match(dit, /« Essai fictif » n'a pas pu se faire/);
    assert.ok(!dit.includes(s.tous('reservations:Salle')[0].nom), dit);
    assert.equal(s.apres.statut, 'BROUILLON');
  });
});

describe('étapes', () => {
  test('stop arrête l\'action et garde ce qui précède', async () => {
    const s = await soumettre(aLaSoumission([
      { update: { on: 'self', set: { commentaire: 'gardé' } } },
      { check: { if: { '==': [self('participants'), 5] }, then: 'stop' } },
      { update: { on: 'self', set: { commentaire: 'jamais' } } },
    ]));
    assert.equal(s.reponse.status, 200, JSON.stringify(s.reponse.corps));
    assert.equal(s.apres.commentaire, 'gardé');
    assert.equal(s.apres.statut, 'SOUMISE');
  });

  test('la fiche de départ changée pendant sa transition l\'est en une seule transition, lue par les étapes qui suivent', async () => {
    const s = await soumettre(aLaSoumission([
      { update: { on: 'self', set: { participants: { '+': [v('participants'), 1] } } } },
      { update: { on: 'self', set: { commentaire: { cat: ['participants : ', self('participants')] } } } },
    ]));
    assert.equal(s.apres.participants, 6);
    assert.equal(s.apres.commentaire, 'participants : 6');
    assert.deepEqual(s.ok('moussa', 'GET', `${RESA}/${s.r.id}/_history`).items.filter((e) => e.kind === 'transition').map((e) => e.transition), ['soumettre']);
  });

  test('modifier plusieurs fiches : var lit chacune d\'elles', async () => {
    const s = await soumettre(aLaSoumission([
      { update: { entity: 'Salle', where: { '==': [v('id'), self('salle')] }, set: { capacite: { '+': [v('capacite'), self('participants')] } } } },
    ]), {}, (x) => { x.avantCapacite = x.tous('reservations:Salle').map((y) => y.capacite); });
    assert.equal(s.reponse.status, 200, JSON.stringify(s.reponse.corps));
    const [premiere, ...autres] = s.tous('reservations:Salle').map((x) => x.capacite);
    assert.deepEqual([premiere, ...autres], [s.avantCapacite[0] + 5, ...s.avantCapacite.slice(1)]);
  });

  test('plusieurs fiches pour « trouver » : refus, jamais la première', async () => {
    const s = await soumettre(aLaSoumission([
      { find: { entity: 'Salle', as: 'salle', where: { '>=': [v('capacite'), 1] }, orElse: 'stop' } },
      { update: { on: 'salle', set: { localisation: 'jamais' } } },
    ]));
    assert.equal(s.reponse.status, 409);
    assert.match(JSON.stringify(s.reponse.corps), /cherche salle et en trouve \d+ : impossible de choisir/);
  });

  test('aucune fiche trouvée et « stop » : rien ne se passe, la transition se fait', async () => {
    const s = await soumettre(aLaSoumission([
      { find: { entity: 'Salle', as: 'salle', where: { '==': [v('nom'), self('objet')] }, orElse: 'stop' } },
      { update: { on: 'salle', set: { localisation: 'jamais' } } },
    ]));
    assert.equal(s.reponse.status, 200);
    assert.ok(!s.tous('reservations:Salle').some((x) => x.localisation === 'jamais'));
  });

  test('une valeur vide ne correspond à rien, même sous une négation (A13)', async () => {
    for (const where of [
      { '==': [v('localisation'), self('commentaire')] },
      { '!': [{ '==': [v('localisation'), self('commentaire')] }] },
      { '!=': [v('localisation'), self('commentaire')] },
    ]) {
      const s = await soumettre(aLaSoumission([{ update: { entity: 'Salle', where, set: { localisation: 'jamais' } } }]));
      assert.equal(s.reponse.status, 200, JSON.stringify(s.reponse.corps));
      assert.ok(!s.tous('reservations:Salle').some((x) => x.localisation === 'jamais'), JSON.stringify(where));
    }
  });

  test(`plus de ${FICHES_MAX} fiches touchées : rien n'est enregistré`, async () => {
    const s = await soumettre(aLaSoumission([{ update: { entity: 'Salle', where: { '>=': [v('capacite'), 1] }, set: { localisation: 'jamais' } } }]), {}, (x) => {
      const type = x.tous('reservations:TypeSalle')[0].id;
      for (let i = 0; i <= FICHES_MAX; i += 1) x.moteur.creer(x.moteur.SYSTEME, 'reservations:Salle', { nom: `Salle fictive ${i}`, type, capacite: 1, active: true }, { interne: true, sansControle: true });
    });
    assert.equal(s.reponse.status, 409);
    assert.match(JSON.stringify(s.reponse.corps), /plus de 1000 fiches/);
    assert.ok(!s.tous('reservations:Salle').some((x) => x.localisation === 'jamais'));
  });
});

describe('« sinon dans la structure au-dessus »', () => {
  const avecDemande = async (categorie) => {
    const s = await ouvrir(garder(achatsAvecAction()));
    const etudes = s.tous('rh-socle:Structure').find((x) => x.code === 'ETU');
    const cellule = s.moteur.creer(s.moteur.SYSTEME, 'rh-socle:Structure', { code: 'CEL', libelle: 'Cellule statistique', parent: etudes.id }, { interne: true });
    const mariama = s.tous('rh-socle:Agent').find((x) => x.matricule === 'A005');
    s.moteur.magasin.remplacer('rh-socle:Agent', { ...mariama, structure: cellule.id });
    const licences = s.tous('achats:DemandeAchat').find((x) => x.objet.startsWith('Licences'));
    s.moteur.magasin.remplacer('achats:DemandeAchat', { ...licences, categorie: s.tous('achats:CategorieAchat').find((x) => x.code === categorie).id });
    s.ok('fatou', 'POST', `${DEMANDE}/${licences.id}/transitions/approuver`, {});
    const engagement = s.tous('budget:Engagement').find((x) => x.demande === licences.id);
    return s.moteur.magasin.lire('budget:LigneBudgetaire', engagement.ligne).code;
  };
  test('la structure parente la plus proche qui a une ligne, pas la racine', async () => {
    assert.equal(await avecDemande('INFO'), '2027-ETU-INFO');
  });
  test('deux niveaux au-dessus s\'il le faut', async () => {
    assert.equal(await avecDemande('MOB'), '2027-DG-MOB');
  });
});

describe('trace', () => {
  test('la fiche créée garde la personne et le nom de l\'action', async () => {
    const s = await soumettre(aLaSoumission([
      { create: { entity: 'Reservation', set: { objet: 'Suite fictive', salle: self('salle'), debut: '2027-01-21T09:00', fin: '2027-01-21T10:00', demandeur: self('demandeur') } } },
    ]));
    assert.equal(s.reponse.status, 200, JSON.stringify(s.reponse.corps));
    const suite = s.tous('reservations:Reservation').find((x) => x.objet === 'Suite fictive');
    const [creee] = s.ok('moussa', 'GET', `${RESA}/${suite.id}/_history`).items;
    assert.deepEqual([creee.kind, creee.by.label, creee.action, creee.actionLabel], ['created', 'Moussa Fall', 'reservations:essai', 'Essai fictif']);
  });
});

test('une action qui écoute sa propre écriture : arrêtée au bout de vingt, et tout est refusé', async () => {
  const p = garder(copie('gestion-salles'));
  const copier = { label: 'Copier la salle', entity: 'Salle', steps: [
    { check: { if: { '==': [self('capacite'), 0] }, then: 'stop' } },
    { create: { entity: 'Salle', set: { nom: { cat: [self('nom'), '+'] }, type: self('type'), capacite: 3 } } },
  ] };
  p.ecrire(`${SALLES}/actions.json`, { $schema: 'https://fabrique.local/schemas/actions/v1.json', actions: { copier } });
  p.changer('modules/reservations/events.json', (d) => { d.events.SalleCreee = { label: 'Salle créée', version: 1, entity: 'Salle', payload: { nom: { type: 'text', from: 'nom' } }, lifecycle: { on: 'created' } }; });
  p.changer(`${SALLES}/subscriptions.json`, (d) => { d.subscriptions.push({ id: 'en-boucle', label: 'En boucle', event: 'SalleCreee', blocking: true, reaction: { run: 'copier' } }); });
  const { anomalies } = await validerProjet(p.dossier, { catalogue: CATALOGUE });
  assert.deepEqual(anomalies.filter((a) => a.code === 'boucle-d-actions').map((a) => a.gravite), ['avertissement']);
  const s = await ouvrir(p);
  const avant = s.tous('reservations:Salle').length;
  const r = s.appel('fatou', 'POST', '/api/data/reservations/Salle', { nom: 'Fictive', type: s.tous('reservations:TypeSalle')[0].id, capacite: 4 });
  assert.equal(r.status, 409, JSON.stringify(r.corps));
  assert.match(JSON.stringify(r.corps), /trop d'actions s'enchaînent/);
  assert.equal(s.tous('reservations:Salle').length, avant);
});

test('ENGAGER reste celle de la conception : recherche, arrêt et création', () => {
  assert.deepEqual(ENGAGER.steps.map((e) => Object.keys(e)[0]), ['check', 'find', 'create']);
});
