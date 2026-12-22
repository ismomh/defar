// Historique des actes du cycle de vie dans le moteur de référence (chantier 18, étape 1 ;
// docs/execution.md, « Historique » ; docs/conception-documents.md, section 4) : journal en ajout seul
// écrit dans la transaction de l'acte, ordre d'écriture, personnes et libellés figés, enregistrement
// chargé, suppression, droits de lecture (décision 2), route et OpenAPI, constat history des scénarios.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';

const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const SALLES = fileURLToPath(new URL('../examples/gestion-salles', import.meta.url));
const ACHATS = fileURLToPath(new URL('../examples/suivi-achats', import.meta.url));
const CLOISONNEMENT = fileURLToPath(new URL('../examples/epreuve-cloisonnement', import.meta.url));

const RESA = '/api/data/reservations/Reservation';

/** Moteur de gestion-salles prêt, et un appel qui rend { status, corps }. */
async function salles() {
  const ctx = await demarrer(SALLES, { catalogue: CATALOGUE });
  const appel = (persona, methode, chemin, corps = null, requete = {}) => ctx.api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (persona, methode, chemin, corps, requete) => {
    const r = appel(persona, methode, chemin, corps, requete);
    assert.ok(r.status < 400, `${methode} ${chemin} : ${r.status} ${JSON.stringify(r.corps)}`);
    return r.corps;
  };
  const salle = ok('moussa', 'GET', '/api/data/reservations/Salle').items[0].id;
  const reserver = (persona = 'moussa', participants = 5, jour = '14') => ok(persona, 'POST', RESA, { objet: 'Réunion fictive', salle, debut: `2027-01-${jour}T09:00`, fin: `2027-01-${jour}T10:00`, participants });
  const journal = (id) => ctx.moteur.magasin.tous('_history').filter((x) => x.record === id);
  return { ...ctx, appel, ok, reserver, journal };
}

describe('journal du moteur de référence', () => {
  test("ordre d'écriture d'un dernier accord : étapes, transition, clôture ; étape passée au nom du système", async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    s.ok('ibrahima', 'POST', `${RESA}/${r.id}/transitions/valider`, {});
    s.ok('fatou', 'POST', `${RESA}/${r.id}/transitions/valider`, {});
    const { items, total, page, size } = s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`);
    assert.deepEqual({ total, page, size }, { total: 7, page: 1, size: 50 });
    assert.deepEqual(items.map((e) => [e.kind, e.transition ?? e.stepLabel ?? e.circuit, e.outcome ?? null, e.by.label]), [
      ['created', undefined, null, 'Moussa Fall'],
      ['transition', 'soumettre', null, 'Moussa Fall'],
      ['step', 'Chef de service', 'approved', 'Ibrahima Sow'],
      ['step', 'Gestionnaire des salles', 'approved', 'Fatou Ndiaye'],
      ['step', 'Directeur', 'skipped', 'Système'],
      ['transition', 'valider', null, 'Fatou Ndiaye'],
      ['closed', 'circuit-validation', 'approved', 'Fatou Ndiaye'],
    ]);
    // Forme d'une entrée : sans champ interne, at, by et source en dernier ; run désigne le circuit ouvert.
    const etape = items[2];
    assert.deepEqual(Object.keys(etape), ['kind', 'circuit', 'circuitLabel', 'run', 'round', 'rank', 'stepLabel', 'openedAt', 'outcome', 'at', 'by', 'source']);
    // Rôle exercé (docs/conception-journal-probant.md, J7) : le chef de service est désigné par une règle, sans rôle.
    const demandeur = [{ name: 'reservations:demandeur', label: 'Demandeur' }];
    const gestionnaire = [{ name: 'reservations:gestionnaire', label: 'Gestionnaire des salles' }];
    assert.deepEqual(items.map((e) => e.roles ?? null), [demandeur, demandeur, null, gestionnaire, null, gestionnaire, null]);
    assert.equal(etape.run, s.moteur.magasin.tous('_approvals').find((a) => a.record === r.id).id);
    assert.deepEqual(items[4].by, { login: null, label: 'Système' });
    assert.deepEqual(Object.keys(items[6]), ['kind', 'circuit', 'circuitLabel', 'run', 'round', 'outcome', 'closedBy', 'at', 'by', 'source']);
    assert.equal(items[6].circuitLabel, etape.circuitLabel);
    assert.equal(items[6].closedBy, 'valider');
  });

  test('refus : transition avec son motif, étape rejetée, clôture rejetée ; le motif reste celui du refus', async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    s.ok('ibrahima', 'POST', `${RESA}/${r.id}/transitions/rejeter`, { values: { commentaire: 'Salle trop grande' } });
    const { items } = s.ok('ibrahima', 'GET', `${RESA}/${r.id}/_history`);
    assert.deepEqual(items.slice(2).map((e) => [e.kind, e.outcome ?? null, e.values ?? null]), [
      ['transition', null, { commentaire: 'Salle trop grande' }],
      ['step', 'rejected', null],
      ['closed', 'rejected', null],
    ]);
    assert.equal(items[4].closedBy, 'rejeter');
  });

  test('rôle exercé : seuls les rôles qui permettent l\'acte, tous s\'ils sont plusieurs, et ceux de qui supprime', async () => {
    const s = await salles();
    const { modele } = s.moteur;
    // Un second rôle d'une même personne permet aussi de créer et de soumettre : les deux sont notés, rangés par nom.
    modele.moduleRoles['reservations:assistant'] = { ...structuredClone(modele.moduleRoles['reservations:demandeur']), name: 'assistant', label: 'Assistant' };
    modele.roles[s.essai.personas.moussa.roles[0]].includes.push('reservations:assistant');
    const w = s.moteur.workflowsDe.get('reservations:Reservation')[0];
    w.transitions.find((t) => t.id === 'soumettre').roles = ['reservations:demandeur'];
    s.moteur.definirAnnuaire(s.essai.personas);
    const salle = s.ok('moussa', 'GET', '/api/data/reservations/Salle').items[0].id;
    const r = s.ok('moussa', 'POST', RESA, { objet: 'Réunion fictive', salle, debut: '2027-01-14T09:00', fin: '2027-01-14T10:00', participants: 5 });
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    const noms = () => s.journal(r.id).map((e) => [e.kind, (e.roles ?? []).map((x) => x.name)]);
    assert.deepEqual(noms(), [['created', ['reservations:assistant', 'reservations:demandeur']], ['transition', ['reservations:demandeur']]]);
    // Suppression : la clôture du circuit porte les rôles qui la permettent, seule trace de cet acte.
    w.editableStates.push('SOUMISE');
    const permis = ['reservations:assistant', 'reservations:demandeur'].filter((x) => modele.moduleRoles[x].entities['reservations:Reservation'].delete);
    assert.ok(permis.length, 'le demandeur supprime ses réservations');
    s.ok('moussa', 'DELETE', `${RESA}/${r.id}`);
    assert.deepEqual(noms().at(-1), ['closed', permis]);
  });

  test("un acte refusé n'écrit rien : le journal est annulé avec la transaction", async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    const avant = s.journal(r.id).length;
    const refus = s.appel('ibrahima', 'POST', `${RESA}/${r.id}/transitions/rejeter`, {});
    assert.equal(refus.status, 422);
    assert.equal(s.journal(r.id).length, avant);
    // Une création invalide n'écrit pas d'entrée created.
    const total = s.moteur.magasin.tous('_history').length;
    assert.equal(s.appel('moussa', 'POST', RESA, { objet: 'Sans salle' }).status, 422);
    assert.equal(s.moteur.magasin.tous('_history').length, total);
  });

  test('personnes et libellés figés au moment de l\'acte : un changement de nom ou de libellé ne réécrit rien', async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    s.ok('ibrahima', 'POST', `${RESA}/${r.id}/transitions/valider`, {});
    const avant = s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`).items;
    assert.deepEqual(avant.map((e) => e.by.label), ['Moussa Fall', 'Moussa Fall', 'Ibrahima Sow']);
    // Après les actes : la personne change de nom (enregistrement de l'entité des utilisateurs, lu par nomDe)…
    const { entity } = s.moteur.modele.app.auth.user;
    s.moteur.magasin.remplacer(entity, { ...s.moteur.enregistrementUtilisateur('A002'), nomComplet: 'Autre Nom' });
    s.moteur.magasin.remplacer(entity, { ...s.moteur.enregistrementUtilisateur('A004'), nomComplet: 'Troisième Nom' });
    // … et le modèle change ses libellés : transition, état, circuit, étape.
    const w = s.moteur.workflowsDe.get('reservations:Reservation')[0];
    w.transitions.find((t) => t.id === 'soumettre').label = 'Envoyer';
    const e = s.moteur.modele.entities['reservations:Reservation'];
    const etat = s.moteur.modele.enums[e.members[w.stateField].enum].values.find((x) => x.code === 'BROUILLON');
    etat.label = 'Ébauche';
    const circuit = w.approvals['circuit-validation'];
    circuit.label = 'Autre circuit';
    circuit.steps[0].label = 'Autre étape';
    // Le changement a pris effet là où le nom est résolu à la lecture (_audit de la fiche)…
    assert.equal(s.ok('moussa', 'GET', `${RESA}/${r.id}`)._audit.createdBy.label, 'Autre Nom');
    // … mais pas dans le journal, figé à l'acte.
    const apres = s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`).items;
    assert.deepEqual(apres, avant);
    assert.deepEqual(apres.map((x) => x.by), [{ login: 'A002', label: 'Moussa Fall' }, { login: 'A002', label: 'Moussa Fall' }, { login: 'A004', label: 'Ibrahima Sow' }]);
    assert.deepEqual([apres[1].transitionLabel, apres[1].fromLabel, apres[2].circuitLabel, apres[2].stepLabel], ['Soumettre', 'Brouillon', avant[2].circuitLabel, 'Chef de service']);
    assert.notEqual(avant[2].circuitLabel, 'Autre circuit');
    // Une clôture écrite après le changement prend les libellés du moment, la sienne compris.
    s.ok('fatou', 'POST', `${RESA}/${r.id}/transitions/valider`, {});
    const close = s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`).items.at(-1);
    assert.deepEqual([close.kind, close.circuitLabel], ['closed', 'Autre circuit']);
  });

  test("un enregistrement chargé n'a pas de journal ; seuls les actes qui suivent y entrent", async () => {
    const s = await salles();
    assert.equal(s.moteur.magasin.tous('_history').length, 0, 'le jeu d\'essai ne consigne rien');
    const charge = s.moteur.magasin.tous('_approvals').find((a) => a.status === 'open');
    assert.ok(charge, 'le jeu d\'essai ouvre un circuit');
    assert.deepEqual(s.ok('moussa', 'GET', `${RESA}/${charge.record}/_history`).items, []);
  });

  test('suivi-achats : les étapes passées à l\'ouverture d\'un circuit chargé ne sont pas consignées, au démarrage comme par un given', async () => {
    const ctx = await demarrer(ACHATS, { catalogue: CATALOGUE });
    // Le jeu d'essai charge des demandes soumises dont un circuit s'ouvre ; sous le seuil, une étape y est passée.
    assert.deepEqual(ctx.moteur.magasin.tous('_history'), []);
    const ouverts = ctx.moteur.magasin.tous('_approvals').filter((a) => a.entity === 'achats:DemandeAchat' && a.status === 'open');
    assert.ok(ouverts.length > 0, 'le jeu d\'essai ouvre des circuits');
    for (const a of ouverts) {
      const r = ctx.api.traiter({ methode: 'GET', chemin: `/api/data/achats/DemandeAchat/${a.record}/_history`, identifiant: 'ibrahima' });
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      assert.deepEqual(r.corps.items, []);
    }
    // Une demande soumise sous le seuil, chargée par un given : son visa s'ouvre, l'étape du contrôle budgétaire est
    // passée, et rien n'est consigné.
    const scenario = {
      id: 'given-sans-historique', label: 'Essai',
      given: [{ entity: 'achats:DemandeAchat', rows: [{ _ref: 'crayons', objet: 'Crayons', categorie: 'FOUR', demandeur: 'A001', dateBesoin: '2027-02-01', statut: 'SOUMISE', dateSoumission: '2027-01-02', lignes: [{ designation: 'Crayon', quantite: 10, unite: 'U', prixUnitaire: 100 }] }] }],
      steps: [{ as: 'ibrahima', read: 'crayons', expect: { values: { statut: 'SOUMISE' }, history: [] } }],
    };
    const bilan = await jouerScenarios({ modele: ctx.modele, essai: ctx.essai, transport: transportLocal(ctx.api), scenarios: [scenario] });
    assert.ok(bilan.ok, JSON.stringify(bilan.resultats[0]));
    const crayons = ctx.moteur.magasin.tous('achats:DemandeAchat').find((x) => x.objet === 'Crayons');
    const visa = ctx.moteur.magasin.tous('_approvals').find((a) => a.record === crayons.id && a.status === 'open');
    assert.deepEqual(visa.steps.map((x) => x.status), ['pending', 'skipped'], 'le contrôle budgétaire est passé à l\'ouverture');
    assert.deepEqual(ctx.moteur.magasin.tous('_history'), []);
  });

  test('suppression : clôture annulée « deleted » au nom de qui supprime, puis plus de lecture ; l\'essai observe encore', async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    // Une réservation soumise ne se supprime plus par l'API (not-editable) : le système la supprime.
    s.moteur.supprimer(s.moteur.SYSTEME, 'reservations:Reservation', r.id);
    const dernier = s.journal(r.id).at(-1);
    assert.equal(dernier.kind, 'closed');
    assert.equal(dernier.outcome, 'cancelled');
    assert.equal(dernier.closedBy, 'deleted');
    assert.deepEqual(dernier.by, { login: null, label: 'Système' });
    assert.equal(s.appel('moussa', 'GET', `${RESA}/${r.id}/_history`).status, 404);
    const observe = s.ok(null, 'POST', '/api/essai/observer', { entity: 'reservations:Reservation', id: r.id, history: true });
    assert.equal(observe.exists, false);
    assert.equal(observe.history.at(-1).closedBy, 'deleted');
  });

  test('les approbations d\'un enregistrement au circuit gardent leur forme (_approvals inchangé)', async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    s.ok('ibrahima', 'POST', `${RESA}/${r.id}/transitions/rejeter`, { values: { commentaire: 'Non' } });
    const a = s.moteur.magasin.tous('_approvals').find((x) => x.record === r.id);
    assert.equal(a.status, 'rejected');
    assert.equal(a.closedBy, 'A004');
  });
});

describe('lecture du journal (décision 2)', () => {
  test('permise exactement à qui lit l\'enregistrement, ancien approbateur compris', async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    s.ok('ibrahima', 'POST', `${RESA}/${r.id}/transitions/valider`, {});
    const personas = Object.keys(s.essai.personas);
    for (const p of personas) {
      const fiche = s.appel(p, 'GET', `${RESA}/${r.id}`).status;
      const journal = s.appel(p, 'GET', `${RESA}/${r.id}/_history`).status;
      assert.equal(journal, fiche === 200 ? 200 : fiche, `${p} : fiche ${fiche}, historique ${journal}`);
    }
  });

  test('valeurs filtrées par le niveau de lecture : membre caché, membre au niveau none pour un rôle seulement', async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    s.ok('ibrahima', 'POST', `${RESA}/${r.id}/transitions/rejeter`, { values: { commentaire: 'Non' } });
    assert.deepEqual(s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`).items[2].values, { commentaire: 'Non' });
    // Le demandeur ne lit plus le commentaire (niveau none) : il disparaît de ses valeurs, et de sa fiche ; le
    // directeur, qui lit toute la réservation, le garde.
    s.moteur.modele.moduleRoles['reservations:demandeur'].entities['reservations:Reservation'].attributes.commentaire = 'none';
    assert.equal(Object.hasOwn(s.ok('moussa', 'GET', `${RESA}/${r.id}`), 'commentaire'), false);
    assert.equal(Object.hasOwn(s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`).items[2], 'values'), false);
    assert.deepEqual(s.ok('ibrahima', 'GET', `${RESA}/${r.id}/_history`).items[2].values, { commentaire: 'Non' });
    // Un membre que personne ne lit plus disparaît des valeurs de tous, et values avec lui quand rien ne reste.
    s.moteur.modele.entities['reservations:Reservation'].members.commentaire.hidden = true;
    assert.equal(Object.hasOwn(s.ok('ibrahima', 'GET', `${RESA}/${r.id}/_history`).items[2], 'values'), false);
  });

  test('un lien vers un enregistrement est servi comme celui de la fiche, { id, _display }, même vers une cible supprimée depuis', async () => {
    const s = await salles();
    // La transition du circuit exige la salle : l'accord et la transition la consignent.
    s.moteur.workflowsDe.get('reservations:Reservation')[0].transitions.find((t) => t.id === 'valider').requires = ['salle'];
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    s.ok('ibrahima', 'POST', `${RESA}/${r.id}/transitions/valider`, {});
    s.ok('fatou', 'POST', `${RESA}/${r.id}/transitions/valider`, {});
    const salle = s.moteur.magasin.lire('reservations:Salle', r.salle.id);
    const lien = { id: salle.id, _display: s.moteur.affichage('reservations:Salle', salle) };
    const lus = () => s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`).items.filter((e) => e.values);
    assert.deepEqual(lus().map((e) => [e.kind, e.values]), [['step', { salle: lien }], ['step', { salle: lien }], ['transition', { salle: lien }]]);
    assert.deepEqual(s.ok('moussa', 'GET', `${RESA}/${r.id}`).salle, lien);
    // L'essai observe le lien avec sa clé métier (comparaison par clé), sans contrôle de droits.
    const cle = s.moteur.modele.entities['reservations:Salle'].key;
    const observe = s.ok(null, 'POST', '/api/essai/observer', { entity: 'reservations:Reservation', id: r.id, history: true });
    assert.deepEqual(observe.history.at(-2).values.salle, { id: salle.id, key: salle[cle] ?? null, _display: lien._display });
    // La salle est supprimée après coup (suppression logique) : la fiche sert toujours le lien, l'historique aussi.
    s.moteur.magasin.remplacer('reservations:Salle', { ...salle, _deleted: true });
    assert.deepEqual(s.ok('moussa', 'GET', `${RESA}/${r.id}`).salle, lien);
    assert.deepEqual(lus().at(-1).values, { salle: lien });
  });

  test('plusieurs-plusieurs : seules les cibles visibles du lecteur sont servies (décision 9d du cloisonnement)', async () => {
    const CATALOGUE_CL = join(CLOISONNEMENT, '..', 'catalogue');
    const projet = await chargerProjet(CLOISONNEMENT, { catalogue: CATALOGUE_CL });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    const w = modele.workflows.find((x) => x.entity === 'acces:DemandeMateriel');
    w.transitions.find((t) => t.id === 'soumettre').requires = ['equipementsConcernes'];
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    const api = creerApi(moteur);
    const appeler = (identifiant, methode, chemin, corps = null) => api.traiter({ methode, chemin, corps, requete: {}, identifiant });
    const trouver = (entite, cle, valeur) => moteur.magasin.tous(entite).find((x) => x[cle] === valeur && !x._deleted);
    const D = '/api/data/acces/DemandeMateriel';
    const gants = trouver('acces:DemandeMateriel', 'objet', 'Gants de manutention');
    const ids = [trouver('acces:Equipement', 'libelle', 'Perceuse').id, trouver('acces:Equipement', 'libelle', 'Escabeau').id];
    assert.equal(appeler('lea', 'PATCH', `${D}/${gants.id}`, { equipementsConcernes: ids }).status, 200);
    assert.equal(appeler('lea', 'POST', `${D}/${gants.id}/transitions/soumettre`, {}).status, 200);
    // Léa est mutée au site Sud : la gestionnaire du site Sud voit sa demande, sans les équipements du Nord.
    moteur.magasin.remplacer('rh-socle:Agent', { ...trouver('rh-socle:Agent', 'matricule', 'N101'), structure: trouver('rh-socle:Structure', 'code', 'ANT-SEC-S').id });
    const soumission = (persona) => {
      const r = appeler(persona, 'GET', `${D}/${gants.id}/_history`);
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      return r.corps.items.find((e) => e.transition === 'soumettre').values.equipementsConcernes;
    };
    assert.deepEqual(soumission('zoe'), appeler('zoe', 'GET', `${D}/${gants.id}`).corps.equipementsConcernes);
    assert.deepEqual(soumission('zoe'), []);
    assert.deepEqual(soumission('nora').map((x) => Object.keys(x)), [['id', '_display'], ['id', '_display']]);
  });

  test('pagination : page à partir de 1, 50 par défaut, 200 au plus', async () => {
    const s = await salles();
    const r = s.reserver();
    s.ok('moussa', 'POST', `${RESA}/${r.id}/transitions/soumettre`, {});
    const p2 = s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`, null, { page: '2', size: '1' });
    assert.deepEqual({ page: p2.page, size: p2.size, total: p2.total, kinds: p2.items.map((e) => e.kind) }, { page: 2, size: 1, total: 2, kinds: ['transition'] });
    assert.equal(s.ok('moussa', 'GET', `${RESA}/${r.id}/_history`, null, { size: '1000' }).size, 200);
  });

  test('une entité sans cycle de vie n\'a pas de route _history ; l\'OpenAPI ne décrit la route que pour les autres', async () => {
    const s = await salles();
    const salle = s.ok('fatou', 'GET', '/api/data/reservations/Salle').items[0].id;
    assert.equal(s.appel('fatou', 'GET', `/api/data/reservations/Salle/${salle}/_history`).status, 404);
    const doc = s.ok('fatou', 'GET', '/api/openapi.json');
    assert.ok(doc.paths['/api/data/reservations/Reservation/{id}/_history']?.get);
    assert.equal(doc.paths['/api/data/reservations/Salle/{id}/_history'], undefined);
    assert.ok(doc.components.schemas.EntreeHistorique);
  });
});

describe('constat history des scénarios', () => {
  const scenario = (expect) => ({
    id: 'essai-historique', label: 'Essai', steps: [
      { as: 'awa', create: 'achats:DemandeAchat', name: 'd', with: { objet: 'Stylos', categorie: 'FOUR', dateBesoin: '2027-02-01', lignes: [{ designation: 'Stylo', quantite: 10, unite: 'U', prixUnitaire: 500 }] } },
      { as: 'awa', transition: 'soumettre', on: 'd', expect },
    ],
  });
  const jouer = async (expect, options = {}) => {
    const ctx = await demarrer(ACHATS, { catalogue: CATALOGUE });
    const bilan = await jouerScenarios({ modele: ctx.modele, essai: ctx.essai, transport: transportLocal(ctx.api), scenarios: [scenario(expect)], ...options });
    return { bilan, erreurs: bilan.resultats[0].etapes.flatMap((e) => e.erreurs) };
  };

  test('liste en même nombre, et suffixe last ; chaque entrée ne compare que ce qu\'elle cite', async () => {
    // Sous 500 000 F CFA, l'étape du contrôle budgétaire est passée dès l'ouverture du visa.
    const { bilan } = await jouer({ history: [{ kind: 'created', by: { persona: 'awa' } }, { kind: 'transition', transition: 'soumettre', toLabel: 'Soumise' }, { kind: 'step', stepLabel: 'Contrôle budgétaire', outcome: 'skipped', by: { system: true } }] });
    assert.ok(bilan.ok, JSON.stringify(bilan.resultats[0]));
    const suffixe = await jouer({ history: { last: [{ kind: 'transition', from: 'BROUILLON' }, { kind: 'step' }] } });
    assert.ok(suffixe.bilan.ok);
  });

  test('un écart est dit : nombre, champ, personne', async () => {
    assert.match((await jouer({ history: [{ kind: 'created' }] })).erreurs[0], /^history : 1 entrée\(s\) attendue\(s\), 3 observée\(s\) : created, transition soumettre, step Contrôle budgétaire skipped$/);
    assert.match((await jouer({ history: { last: [{ kind: 'transition', by: { persona: 'moussa' } }, { kind: 'step' }] } })).erreurs[0], /^history, entrée 2 \(transition soumettre\) : by attendu \{"persona":"moussa"\}, obtenu \{"persona":"awa"\}$/);
    assert.match((await jouer({ history: { last: [{ kind: 'step', by: { persona: 'awa' } }] } })).erreurs[0], /by attendu \{"persona":"awa"\}, obtenu \{"system":true\}/);
    assert.match((await jouer({ history: { last: [{ kind: 'transition', to: 'VISEE' }, { kind: 'step' }] } })).erreurs[0], /to attendu "VISEE", obtenu "SOUMISE"/);
  });

  test('une cible qui ne sert pas l\'historique : constat non rejoué, et compté', async () => {
    const { bilan } = await jouer({ history: [{ kind: 'created', by: { persona: 'moussa' } }] }, { historique: false });
    assert.ok(bilan.ok);
    assert.equal(bilan.historiqueNonRejoue, 1);
  });
});
