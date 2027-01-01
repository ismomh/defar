// Moteur d'exécution de référence sur la seconde application de référence (suivi-achats).
// 1. Tous les scénarios du projet passent contre le moteur.
// 2. L'exécuteur détecte les écarts : chaque mutation d'un scénario (ou le retrait d'une partie à
//    implémenter) fait échouer le scénario visé, à l'étape et pour la raison attendues.
// 3. Non-régression des corrections apportées au moteur pour ce projet.
// 4. Ce que les scénarios ne savent pas dire : API déclarées, fichiers, conditions d'écran, verrou
//    optimiste, réaction en échec, utilisateur sans enregistrement, valeurs des lignes.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import * as flux from '../src/execution/workflow.js';

const PROJET = fileURLToPath(new URL('../examples/suivi-achats', import.meta.url));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const preparer = () => demarrer(PROJET, { catalogue: CATALOGUE });

const reference = await preparer();

describe('scénarios de suivi-achats', () => {
  test('le projet a ses 46 scénarios, dont 7 tenus à l\'écart, et toutes ses parties à implémenter', () => {
    assert.equal(reference.essai.scenarios.length, 46);
    assert.equal(reference.essai.scenarios.filter((s) => s.holdout).length, 7);
    assert.deepEqual(reference.absentes, []);
  });
  test('chaque partie à implémenter a un scénario ordinaire et un scénario tenu à l\'écart', () => {
    const aImplementer = reference.modele.toImplement.map((x) => x.element).filter((x) => x.startsWith('achats:') || x.startsWith('budget:'));
    assert.deepEqual([...aImplementer].sort(), [
      'achats:api.solder-demande',
      'achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin',
      'achats:roles.responsable.DemandeAchat',
      'achats:rules.lignesSansDoublon',
      'budget:subscriptions.engager-budget',
    ]);
    for (const element of aImplementer) {
      const couvrent = reference.essai.scenarios.filter((s) => (s.covers ?? []).includes(element));
      assert.ok(couvrent.some((s) => !s.holdout), `${element} : pas de scénario ordinaire`);
      assert.ok(couvrent.some((s) => s.holdout), `${element} : pas de scénario tenu à l'écart`);
    }
  });
  for (const scenario of reference.essai.scenarios) {
    test(scenario.id, async () => {
      const { modele, essai, api } = reference;
      const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(api), scenarios: [scenario] });
      const [resultat] = bilan.resultats;
      const echec = resultat.etapes.find((e) => !e.ok);
      assert.ok(resultat.ok, resultat.erreur ?? `étape ${echec?.index} : ${echec?.erreurs.join(' | ')}`);
      assert.equal(resultat.etapes.length, scenario.steps.length);
    });
  }
});

/** Joue un scénario muté ; rend { ok, etape, erreurs } du premier échec. */
async function jouerMute(id, muter, { sansPartie } = {}) {
  const ctx = await preparer();
  if (sansPartie) assert.ok(ctx.moteur.implementations.delete(sansPartie), `partie inconnue : ${sansPartie}`);
  const scenario = structuredClone(ctx.essai.scenarios.find((s) => s.id === id));
  assert.ok(scenario, `scénario inconnu : ${id}`);
  muter?.(scenario);
  const bilan = await jouerScenarios({ modele: ctx.modele, essai: ctx.essai, transport: transportLocal(ctx.api), scenarios: [scenario] });
  const [resultat] = bilan.resultats;
  const echec = resultat.etapes.find((e) => !e.ok);
  return { ok: resultat.ok, etape: echec?.index ?? null, erreurs: (echec?.erreurs ?? []).join(' | ') };
}

// [nom, scénario, mutation, étape en échec, extrait du message, options]
const MUTATIONS = [
  ['total décimal faux d\'un millionième', 'achats:calculs-exacts', (s) => { s.steps[0].expect.values.total = 21476.549999; }, 1, 'total : attendu 21476.549999, obtenu 21476.55'],
  ['total non recalculé après le retrait d\'une ligne', 'achats:calculs-exacts', (s) => { s.steps[1].expect.values.total = 21476.55; }, 2, 'total : attendu 21476.55, obtenu 5850.3'],
  ['jours ouvrés comptés avec le jour même', 'achats:delai-de-prevenance', (s) => { s.steps[0].expect.values.joursOuvresAvantBesoin = 5; }, 1, 'joursOuvresAvantBesoin : attendu 5, obtenu 4'],
  ['plafond de la catégorie dépassé d\'un rien', 'achats:saisie-controlee', (s) => { s.steps[9].with.lignes[0].quantite = 30.001; }, 10, 'dépasse le plafond de sa catégorie'],
  ['valeur par défaut du demandeur', 'achats:demande-nominale', (s) => { s.steps[0].expect.values.demandeur = 'A002'; }, 1, 'demandeur : attendu "A002", obtenu "A001"'],
  ['date de soumission posée par la transition', 'achats:demande-nominale', (s) => { s.steps[1].expect.values.dateSoumission = '2027-01-05'; }, 2, 'dateSoumission : attendu "2027-01-05", obtenu "2027-01-04"'],
  ['quorum « tous » : un seul visa ne suffit pas', 'achats:visa-de-tous', (s) => { s.steps[7].expect.values.statut = 'APPROUVEE'; }, 8, 'statut : attendu "APPROUVEE", obtenu "SOUMISE"'],
  ['quorum « un seul » : plus personne n\'est attendu', 'achats:decision-au-choix', (s) => { s.steps[3].expect.awaiting = ['ibrahima']; }, 4, 'décision attendue de : ibrahima ; en réalité : personne'],
  ['étape conditionnée par le montant', 'achats:etapes-selon-le-montant', (s) => { s.steps[1].expect.awaiting = ['moussa', 'mariama']; }, 2, 'décision attendue de : moussa, mariama ; en réalité : moussa'],
  ['étape sans approbateur passée', 'achats:demande-du-directeur', (s) => { s.steps[0].expect.awaiting = ['mariama', 'moussa']; }, 1, 'en réalité : mariama'],
  ['circuit bloqué faute d\'approbateur', 'achats:sans-referent', (s) => { s.steps[3].expect.values.statut = 'APPROUVEE'; }, 4, 'statut : attendu "APPROUVEE", obtenu "VISEE"'],
  ['pas d\'auto-approbation au second circuit', 'achats:pas-d-auto-approbation', (s) => { s.steps[4].expect.awaiting = ['moussa']; }, 5, 'décision attendue de : moussa ; en réalité : personne'],
  ['relance attendue trop tôt', 'achats:relance-et-escalade', (s) => { s.steps[3].expect.notified = [{ to: 'moussa', template: 'approval-reminder' }]; }, 4, 'produites : aucune'],
  ['escalade non attendue', 'achats:relance-et-escalade', (s) => { s.steps[5].expect.notified = []; }, 6, 'produites : approval-requested → ibrahima'],
  ['escalade vers le demandeur lui-même', 'achats:escalade-sans-auto-approbation', (s) => { s.steps[3].expect.notified = [{ to: 'ibrahima', template: 'approval-requested' }]; }, 4, 'produites : aucune'],
  ['refus sans motif', 'achats:refus', (s) => { s.steps[2].expect = { values: { statut: 'REFUSEE' } }; }, 3, "l'action a été refusée : validation"],
  ['garde de la transition par une règle nommée', 'achats:delai-de-prevenance', (s) => { delete s.steps[1].expect; }, 2, "l'action a été refusée : transition-not-available"],
  ['état non modifiable', 'achats:demande-refusee-corrigee', (s) => { delete s.steps[4].expect; }, 5, "l'action a été refusée : not-editable"],
  ['attribut illisible attendu visible', 'achats:champs-proteges', (s) => { s.steps[6].expect.hidden = ['raisonSociale']; }, 7, 'awa ne devrait pas voir : raisonSociale'],
  ['attribut en lecture seule pour le rôle', 'achats:fichier-des-fournisseurs', (s) => { delete s.steps[8].expect; }, 9, "l'action a été refusée : attribute-not-writable"],
  ['filtre « mes demandes » du rôle', 'achats:chacun-ses-demandes', (s) => { s.steps[2].expect.contains.push('papier'); }, 3, 'la liste devrait contenir "papier"'],
  ['filtre JSON Logic du rôle acheteur', 'achats:chacun-ses-demandes', (s) => { s.steps[6].expect.excludes = ['ordinateurs']; }, 7, 'la liste ne devrait pas contenir "ordinateurs"'],
  ['filtre des demandes à traiter', 'achats:demandes-a-approuver', (s) => { s.steps[3].expect.count = 1; }, 4, "nombre d'instances : attendu 1, obtenu 0"],
  ['recherche sans résultat', 'achats:recherche-et-filtres', (s) => { s.steps[4].search = 'zzz'; }, 5, 'attendu 1, obtenu 0'],
  ['événement de modification hors des champs suivis', 'achats:fournisseur-desactive', (s) => { s.steps[0].expect.emitted = ['FournisseurModifie']; }, 1, 'événements attendus : FournisseurModifie ; émis : aucun'],
  ['condition de la réaction', 'achats:fournisseur-desactive', (s) => { s.steps[3].expect.notified = [{ to: 'fatou', template: 'fournisseur-desactive' }]; }, 4, 'produites : aucune'],
  ['livraison partielle qui solderait', 'achats:reception-partielle', (s) => { s.steps[0].expect.values['demande.statut'] = 'RECUE'; }, 1, 'demande.statut : attendu "RECUE", obtenu "COMMANDEE"'],
  ['événement de solde non attendu', 'achats:reception-complete', (s) => { s.steps[0].expect.emitted = ['ReceptionEnregistree']; }, 1, 'émis : achats:ReceptionEnregistree, achats:DemandeSoldee'],
  ['avance de l\'horloge : retard de livraison', 'achats:pilotage-des-achats', (s) => { s.steps[6].wait = 'P5D'; }, 8, "nombre d'instances : attendu 0, obtenu 1"],
  ['persona sans le droit', 'achats:listes-de-reference', (s) => { s.steps[0].as = 'awa'; }, 1, 'forbidden'],
  ['périmètre du responsable trop large', 'achats:perimetre-du-responsable', (s) => { delete s.steps[3].expect; }, 4, "l'action a été refusée : not-found"],
  ['engagement non compté', 'budget:engagement-a-l-approbation', (s) => { s.steps[5].expect.values.engage = 2250000; }, 6, 'engage : attendu 2250000, obtenu 2850000'],
  ['engagement attendu avant l\'approbation', 'budget:engagement-a-l-approbation', (s) => { s.steps[3].expect.emitted = ['EngagementCree']; }, 4, 'événements attendus : EngagementCree ; émis : aucun'],
  ['seuil de l\'alerte', 'budget:alerte-gros-engagement', (s) => { s.steps[9].expect.count = 3; }, 10, "nombre d'instances : attendu 3, obtenu 2"],
  ['dépassement à zéro', 'budget:depassement-signale', (s) => { s.steps[8].with.disponible = -1; }, 9, 'produites : budget:budget-depasse → mariama'],
  ['unicité composée', 'budget:gestion-du-budget', (s) => { delete s.steps[1].expect; }, 2, 'Il existe déjà une ligne pour cet exercice, cette structure et cette catégorie'],
  // Retrait d'une partie à implémenter : son scénario ordinaire et son scénario tenu à l'écart échouent.
  ['sans la règle des lignes en double', 'achats:lignes-en-double', null, 1, 'devait être refusée (lignesSansDoublon)', { sansPartie: 'achats:rules.lignesSansDoublon' }],
  ['sans la règle des lignes en double (tenu à l\'écart)', 'achats:lignes-en-double-a-la-casse-pres', null, 1, 'devait être refusée (lignesSansDoublon)', { sansPartie: 'achats:rules.lignesSansDoublon' }],
  ['sans le calcul des jours ouvrés', 'achats:delai-de-prevenance', null, 1, 'joursOuvresAvantBesoin : attendu 4', { sansPartie: 'achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin' }],
  ['sans le calcul des jours ouvrés (tenu à l\'écart)', 'achats:jours-ouvres-et-week-ends', null, 1, 'joursOuvresAvantBesoin : attendu 0', { sansPartie: 'achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin' }],
  ['sans le filtre du responsable', 'achats:perimetre-du-responsable', null, 2, "nombre d'instances : attendu 3, obtenu 2", { sansPartie: 'achats:roles.responsable.DemandeAchat' }],
  ['sans le filtre du responsable (tenu à l\'écart)', 'achats:perimetre-a-tous-les-niveaux', null, 1, "nombre d'instances : attendu 4, obtenu 2", { sansPartie: 'achats:roles.responsable.DemandeAchat' }],
  ['sans l\'opération de solde', 'achats:reception-complete', null, 1, 'demande.statut : attendu "RECUE", obtenu "COMMANDEE"', { sansPartie: 'achats:api.solder-demande' }],
  ['sans l\'opération de solde (tenu à l\'écart)', 'achats:solde-sans-objet', null, 4, 'demande.statut : attendu "RECUE", obtenu "COMMANDEE"', { sansPartie: 'achats:api.solder-demande' }],
  ['sans l\'engagement du budget', 'budget:engagement-a-l-approbation', null, 5, 'événements attendus : achats:DemandeApprouvee, budget:EngagementCree ; émis : achats:DemandeApprouvee', { sansPartie: 'budget:subscriptions.engager-budget' }],
  ['sans l\'engagement du budget (tenu à l\'écart)', 'budget:engagement-sur-la-structure-parente', null, 1, 'événements attendus : achats:DemandeApprouvee, budget:EngagementCree ; émis : achats:DemandeApprouvee', { sansPartie: 'budget:subscriptions.engager-budget' }],
];

describe("l'exécuteur de scénarios détecte les écarts (suivi-achats)", () => {
  for (const [nom, id, muter, etape, extrait, options] of MUTATIONS) {
    test(nom, async () => {
      const verdict = await jouerMute(id, muter, options);
      assert.equal(verdict.ok, false, 'le scénario muté devait échouer');
      assert.equal(verdict.etape, etape, `message obtenu : ${verdict.erreurs}`);
      assert.ok(verdict.erreurs.includes(extrait), `message obtenu : ${verdict.erreurs}`);
    });
  }
});

/** Application remise à zéro, avec de quoi appeler l'API au nom d'un persona. */
async function application() {
  const ctx = await preparer();
  const appel = (methode, chemin, persona = null, corps = null, requete = {}) => ctx.api.traiter({ methode, chemin, requete, corps, identifiant: persona });
  const refs = appel('POST', '/api/essai/reinitialiser', null, {}).corps.refs;
  const cle = (entity, key) => {
    const r = appel('POST', '/api/essai/resoudre', null, { entity, key });
    assert.equal(r.status, 200, `${entity} ${key}`);
    return r.corps.id;
  };
  const observer = (cible, paths) => appel('POST', '/api/essai/observer', null, { ...cible, paths }).corps;
  return { ...ctx, appel, refs, cle, observer };
}
const DEMANDES = '/api/data/achats/DemandeAchat';
const base64 = (texte) => Buffer.from(texte).toString('base64');

describe('non-régression des corrections du moteur', () => {
  test('composition sans relation inverse déclarée : les lignes sont rattachées à leur demande, et à elle seule', async () => {
    const { appel, cle } = await application();
    const info = cle('achats:CategorieAchat', 'INFO');
    const a = appel('POST', DEMANDES, 'awa', { objet: 'A', categorie: info, dateBesoin: '2027-02-01', lignes: [{ designation: 'Écran', quantite: 2, prixUnitaire: 180000 }, { designation: 'Clavier', quantite: 2, prixUnitaire: 15000 }] });
    const b = appel('POST', DEMANDES, 'awa', { objet: 'B', categorie: info, dateBesoin: '2027-02-01', lignes: [{ designation: 'Souris', quantite: 1, prixUnitaire: 9500 }] });
    assert.equal(a.status, 201);
    assert.deepEqual(a.corps.lignes.map((l) => l.designation), ['Écran', 'Clavier']);
    assert.equal(a.corps.total, 390000);
    const relueA = appel('GET', `${DEMANDES}/${a.corps.id}`, 'awa').corps;
    const relueB = appel('GET', `${DEMANDES}/${b.corps.id}`, 'awa').corps;
    assert.deepEqual(relueA.lignes.map((l) => l.designation), ['Écran', 'Clavier']);
    assert.deepEqual(relueB.lignes.map((l) => [l.designation, l.montant]), [['Souris', 9500]]);
    assert.equal(relueB.total, 9500);
  });

  test('composition : une ligne modifiée garde son identifiant, une ligne omise disparaît, le lien vers le parent ne se reçoit pas du client', async () => {
    const { appel, cle } = await application();
    const info = cle('achats:CategorieAchat', 'INFO');
    const a = appel('POST', DEMANDES, 'awa', { objet: 'A', categorie: info, dateBesoin: '2027-02-01', lignes: [{ designation: 'Écran', quantite: 2, prixUnitaire: 180000 }, { designation: 'Clavier', quantite: 2, prixUnitaire: 15000 }] }).corps;
    const b = appel('POST', DEMANDES, 'awa', { objet: 'B', categorie: info, dateBesoin: '2027-02-01' }).corps;
    // La ligne de A, renvoyée avec un lien technique vers B, reste à A.
    const r = appel('PATCH', `${DEMANDES}/${a.id}`, 'awa', { lignes: [{ id: a.lignes[0].id, designation: 'Écran', quantite: 3, prixUnitaire: 180000, _DemandeAchat_lignes: b.id }] });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.deepEqual(r.corps.lignes.map((l) => [l.id, l.quantite, l.montant]), [[a.lignes[0].id, 3, 540000]]);
    assert.equal(r.corps.total, 540000);
    assert.deepEqual(appel('GET', `${DEMANDES}/${b.id}`, 'awa').corps.lignes, []);
  });

  test("composition : l'erreur d'une ligne porte le chemin de la ligne, et rien n'est enregistré", async () => {
    const { appel, cle } = await application();
    const r = appel('POST', DEMANDES, 'awa', { objet: 'X', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', lignes: [{ designation: 'a', quantite: 1, prixUnitaire: 1 }, { designation: 'b', quantite: -1, prixUnitaire: 1 }] });
    assert.equal(r.status, 422);
    assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code]), [['lignes.1.quantite', 'greaterThan']]);
    assert.equal(appel('GET', DEMANDES, 'awa').corps.total, 0);
  });

  test('un contrôle qui cite un attribut calculé est réévalué quand les lignes changent', async () => {
    const { appel, cle } = await application();
    const lot = (quantite) => [{ designation: 'Lot', quantite, prixUnitaire: 100000 }];
    const a = appel('POST', DEMANDES, 'awa', { objet: 'Stock', categorie: cle('achats:CategorieAchat', 'FOUR'), dateBesoin: '2027-02-01', lignes: lot(30) });
    assert.equal(a.status, 201);
    const refus = appel('PATCH', `${DEMANDES}/${a.corps.id}`, 'awa', { lignes: lot(31) });
    assert.equal(refus.status, 422);
    assert.equal(refus.corps.errors[0].rule, 'achats:plafondCategorie');
    assert.equal(appel('GET', `${DEMANDES}/${a.corps.id}`, 'awa').corps.total, 3000000, 'la modification refusée ne laisse pas de trace');
    // Une modification qui ne touche ni aux lignes ni à la catégorie ne rejoue pas le contrôle du plafond.
    assert.equal(appel('PATCH', `${DEMANDES}/${a.corps.id}`, 'awa', { objet: 'Stock annuel' }).status, 200);
  });

  test('jeux de données : les lignes d\'une composition sont chargées, liées et leurs relations résolues', async () => {
    const { appel, refs, observer } = await application();
    const papier = appel('GET', `${DEMANDES}/${refs.papier.id}`, 'fatou').corps;
    assert.deepEqual(papier.lignes.map((l) => [l.designation, l.unite?._display, l.montant]), [['Ramette A4 80 g', 'Unité', 157500], ['Ramette A3 80 g', 'Unité', 72000]]);
    assert.equal(papier.total, 229500);
    assert.equal(observer(refs.licences, ['total']).values.total, 6000000);
    assert.equal(observer(refs.audit, ['total']).values.total, 3500000);
  });

  test("circuits enchaînés : l'auteur de la demande reste écarté du second circuit", async () => {
    const { appel, cle, observer } = await application();
    const d = appel('POST', DEMANDES, 'moussa', { objet: 'Formation', categorie: cle('achats:CategorieAchat', 'PREST'), dateBesoin: '2027-03-01', lignes: [{ designation: 'Journée', quantite: 5, prixUnitaire: 500000 }] }).corps;
    const cible = { entity: 'achats:DemandeAchat', id: d.id };
    assert.equal(appel('POST', `${DEMANDES}/${d.id}/transitions/soumettre`, 'moussa', {}).status, 200);
    assert.equal(appel('POST', `${DEMANDES}/${d.id}/transitions/viser`, 'ibrahima', {}).status, 200);
    assert.equal(appel('POST', `${DEMANDES}/${d.id}/transitions/viser`, 'mariama', {}).status, 200);
    const etat = observer(cible, ['statut']);
    assert.equal(etat.values.statut, 'VISEE');
    assert.deepEqual(etat.awaiting, [], 'le référent de la catégorie est le demandeur : il ne décide pas de sa demande');
    assert.equal(appel('POST', `${DEMANDES}/${d.id}/transitions/approuver`, 'moussa', {}).corps.code, 'transition-forbidden');
    assert.equal(appel('GET', '/api/tasks/count', 'moussa').corps.count, 0);
  });

  test("escalade : l'auteur de la demande n'est pas ajouté aux approbateurs", async () => {
    const { appel, cle, refs, observer } = await application();
    // L'audit du jeu d'essai (sans auteur connu) est visé d'abord : seule la demande créée ici a une échéance.
    assert.equal(appel('POST', `${DEMANDES}/${refs.audit.id}/transitions/viser`, 'mariama', {}).status, 200);
    const d = appel('POST', DEMANDES, 'ibrahima', { objet: 'Entretien', categorie: cle('achats:CategorieAchat', 'PREST'), dateBesoin: '2027-02-01', lignes: [{ designation: 'Révision', quantite: 1, prixUnitaire: 800000 }] }).corps;
    assert.equal(appel('POST', `${DEMANDES}/${d.id}/transitions/soumettre`, 'ibrahima', {}).status, 200);
    const avant = appel('GET', '/api/essai/notifications', null).corps.total;
    assert.equal(appel('POST', '/api/essai/horloge', null, { avancer: 'P3D' }).status, 200);
    assert.equal(appel('GET', '/api/essai/notifications', null).corps.total, avant, 'aucune sollicitation nouvelle');
    assert.deepEqual(observer({ entity: 'achats:DemandeAchat', id: d.id }, []).awaiting, ['A005']);
  });

  test('escalade : un autre que l\'auteur est bien ajouté, une seule fois', async () => {
    const { appel, cle, refs, observer } = await application();
    assert.equal(appel('POST', `${DEMANDES}/${refs.audit.id}/transitions/viser`, 'mariama', {}).status, 200);
    const d = appel('POST', DEMANDES, 'awa', { objet: 'Vidéoprojecteur', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', lignes: [{ designation: 'Vidéoprojecteur', quantite: 1, prixUnitaire: 650000 }] }).corps;
    appel('POST', `${DEMANDES}/${d.id}/transitions/soumettre`, 'awa', {});
    appel('POST', '/api/essai/horloge', null, { avancer: 'P3D' });
    appel('POST', '/api/essai/horloge', null, { avancer: 'P3D' });
    assert.deepEqual(observer({ entity: 'achats:DemandeAchat', id: d.id }, []).awaiting, ['A002', 'A004', 'A005']);
    const sollicitations = appel('GET', '/api/essai/notifications', null).corps.items.filter((n) => n.to === 'A004' && n.record === d.id);
    assert.equal(sollicitations.length, 1);
  });

  test('réaction « create » : les relations reçues par clé métier dans la charge utile sont résolues', async () => {
    const { appel, refs, cle } = await application();
    assert.equal(appel('POST', `${DEMANDES}/${refs.licences.id}/transitions/approuver`, 'fatou', {}).status, 200);
    assert.equal(appel('GET', '/api/essai/echecs', null).corps.total, 0);
    const alertes = appel('GET', '/api/data/budget/AlerteBudgetaire', 'mariama').corps.items;
    assert.equal(alertes.length, 1);
    assert.equal(alertes[0].montant, 6000000);
    assert.equal(alertes[0].structure.id, cle('rh-socle:Structure', 'LOG'));
    assert.equal(alertes[0].categorie.id, cle('achats:CategorieAchat', 'INFO'));
  });

  test("un attribut calculé renvoyé tel qu'il a été lu n'est pas une modification ; changé, il est refusé", async () => {
    const { appel, refs } = await application();
    const papier = appel('GET', `${DEMANDES}/${refs.papier.id}`, 'fatou').corps;
    const r = appel('PATCH', `${DEMANDES}/${papier.id}`, 'fatou', { objet: 'Ramettes', total: papier.total, joursOuvresAvantBesoin: papier.joursOuvresAvantBesoin, _version: papier._version });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal(r.corps.objet, 'Ramettes');
    assert.equal(r.corps.total, 229500);
    const refus = appel('PATCH', `${DEMANDES}/${papier.id}`, 'fatou', { total: 1 });
    assert.equal(refus.status, 403);
    assert.equal(refus.corps.code, 'attribute-not-writable');
  });
});

describe("ce que les scénarios ne disent pas : l'API de suivi-achats", () => {
  test('les montants des lignes sont exacts, à la création et après modification', async () => {
    const { appel, cle } = await application();
    const lignes = [
      { designation: 'Câble réseau', quantite: 3, prixUnitaire: 1250.10 },
      { designation: 'Gaine technique', quantite: 12.5, prixUnitaire: 1250.10 },
      { designation: 'Fil de cuivre', quantite: 0.375, prixUnitaire: 6400, remise: 12.5 },
      { designation: 'Vis', quantite: 3, prixUnitaire: 0.07 },
      { designation: 'Écrou', quantite: 3, prixUnitaire: 1.15 },
    ];
    const d = appel('POST', DEMANDES, 'awa', { objet: 'Câblage', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', lignes }).corps;
    assert.deepEqual(d.lignes.map((l) => l.montant), [3750.3, 15626.25, 2100, 0.21, 3.45]);
    assert.equal(d.total, 21480.21);
    assert.deepEqual(d.lignes.map((l) => l.remise), [0, 0, 12.5, 0, 0], 'valeur par défaut de la remise');
  });

  test('une valeur hors de l\'énumération est refusée', async () => {
    const { appel, cle } = await application();
    const r = appel('POST', DEMANDES, 'awa', { objet: 'X', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', urgence: 'CRITIQUE' });
    assert.equal(r.status, 422);
    assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code]), [['urgence', 'format']]);
  });

  test('verrou optimiste, traces de création et de modification, suppression logique', async () => {
    const { appel, refs, moteur } = await application();
    const lu = appel('GET', `${DEMANDES}/${refs.papier.id}`, 'fatou').corps;
    assert.equal(lu._version, 1);
    const ok = appel('PATCH', `${DEMANDES}/${lu.id}`, 'fatou', { objet: 'Ramettes', _version: 1 });
    assert.equal(ok.status, 200);
    assert.equal(ok.corps._version, 2);
    assert.equal(ok.corps._audit.createdBy.login, null, 'créée par le chargement du jeu d\'essai');
    assert.equal(ok.corps._audit.updatedBy.login, 'A003');
    const conflit = appel('PATCH', `${DEMANDES}/${lu.id}`, 'fatou', { objet: 'Papier', _version: 1 });
    assert.equal(conflit.status, 409);
    assert.equal(conflit.corps.code, 'conflict');
    // Suppression logique : invisible par l'API, conservée dans le magasin.
    assert.equal(appel('DELETE', `${DEMANDES}/${lu.id}`, 'fatou').status, 204);
    assert.equal(appel('GET', `${DEMANDES}/${lu.id}`, 'ibrahima').status, 404);
    assert.equal(moteur.magasin.lire('achats:DemandeAchat', lu.id)._deleted, true);
    // Sans softDelete (fournisseur), la suppression est réelle.
    const atlas = appel('POST', '/api/data/achats/Fournisseur', 'ibrahima', { code: 'F009', raisonSociale: 'Atlas' }).corps;
    assert.equal(appel('DELETE', `/api/data/achats/Fournisseur/${atlas.id}`, 'ibrahima').status, 204);
    assert.equal(moteur.magasin.lire('achats:Fournisseur', atlas.id) ?? null, null);
    // Sans verrou optimiste (réception), pas de _version.
    const bon = appel('GET', '/api/data/achats/Reception', 'mariama').corps.items[0];
    assert.equal(Object.hasOwn(bon, '_version'), false);
  });

  test('devis : type et taille contrôlés au dépôt, condition d\'écran « devis à joindre », téléchargement selon les droits', async () => {
    const { appel, cle } = await application();
    const depot = (name, contentType, content) => appel('POST', '/api/files', 'awa', { name, contentType, content, entity: 'achats:DemandeAchat', attribute: 'devis' });
    const texte = depot('devis.txt', 'text/plain', base64('devis'));
    assert.equal(texte.status, 422);
    assert.deepEqual(texte.corps.errors.map((e) => [e.path, e.code]), [['devis', 'format']]);
    const gros = depot('gros.pdf', 'application/pdf', Buffer.alloc(200 * 1024 + 1).toString('base64'));
    assert.equal(gros.status, 422);
    assert.deepEqual(gros.corps.errors.map((e) => [e.path, e.code]), [['devis', 'max']]);
    assert.equal(depot('limite.pdf', 'application/pdf', Buffer.alloc(200 * 1024).toString('base64')).status, 201, '200 Ko exactement sont admis');
    const pdf = depot('devis.pdf', 'application/pdf', base64('%PDF-1.4 devis'));
    assert.equal(pdf.status, 201);
    assert.deepEqual([pdf.corps.name, pdf.corps.size, pdf.corps.contentType], ['devis.pdf', 14, 'application/pdf']);

    const conditions = (corps) => appel('POST', '/api/screens/achats/demande-detail/conditions', 'awa', corps).corps.conditions['achats:devisManquant'];
    const serveur = appel('POST', DEMANDES, 'awa', { objet: 'Serveur', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', lignes: [{ designation: 'Serveur', quantite: 1, prixUnitaire: 1000000 }] }).corps;
    assert.equal(conditions({ id: serveur.id }), true, '1 000 000 F CFA sans devis');
    assert.equal(conditions({ id: serveur.id, devis: pdf.corps }), false, 'devis en cours de saisie');
    const inconnu = appel('PATCH', `${DEMANDES}/${serveur.id}`, 'awa', { devis: { id: 'inconnu', name: 'x.pdf', size: 1, contentType: 'application/pdf' } });
    assert.equal(inconnu.status, 422);
    assert.equal(appel('PATCH', `${DEMANDES}/${serveur.id}`, 'awa', { devis: pdf.corps }).status, 200);
    assert.equal(conditions({ id: serveur.id }), false);
    const petite = appel('POST', DEMANDES, 'awa', { objet: 'Souris', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', lignes: [{ designation: 'Souris', quantite: 1, prixUnitaire: 999999 }] }).corps;
    assert.equal(conditions({ id: petite.id }), false, 'sous 1 000 000 F CFA, pas de devis exigé');

    const telecharge = appel('GET', `/api/files/${pdf.corps.id}`, 'awa');
    assert.equal(telecharge.status, 200);
    assert.equal(telecharge.type, 'application/pdf');
    assert.equal(appel('GET', `/api/files/${pdf.corps.id}`, 'moussa').status, 200, 'le chef de service lit la demande, donc son devis');
    assert.equal(appel('GET', `/api/files/${pdf.corps.id}`, 'fatou').status, 404, 'la demande ne lui est pas visible');
  });

  test('API déclarées internes : déposer, consulter et soumettre une demande', async () => {
    const { appel, cle } = await application();
    const four = cle('achats:CategorieAchat', 'FOUR');
    const cree = appel('POST', '/api/services/achats/creer-demande', 'awa', { objet: 'Par API', categorie: four, dateBesoin: '2027-02-01', lignes: [{ designation: 'Stylo', quantite: 10, prixUnitaire: 150 }] });
    assert.equal(cree.status, 201);
    assert.equal(Object.hasOwn(cree.corps, 'total'), false, 'réponse restreinte aux champs déclarés');
    assert.equal(cree.corps.lignes[0].montant, 1500);
    const horsListe = appel('POST', '/api/services/achats/creer-demande', 'awa', { objet: 'Par API', categorie: four, dateBesoin: '2027-02-01', justification: 'x', fournisseur: cle('achats:Fournisseur', 'F002') });
    assert.equal(horsListe.status, 400);
    assert.equal(appel('POST', '/api/services/achats/creer-demande', 'awa', { categorie: four, dateBesoin: '2027-02-01' }).status, 422, 'mêmes contrôles que par l\'écran');
    const lue = appel('GET', `/api/services/achats/consulter-demande/${cree.corps.id}`, 'awa');
    assert.equal(lue.status, 200);
    assert.deepEqual([lue.corps.objet, lue.corps.statut, lue.corps.total, lue.corps.demandeur._display], ['Par API', 'BROUILLON', 1500, 'Awa Diop']);
    assert.equal(Object.hasOwn(lue.corps, 'lignes'), false);
    assert.equal(appel('GET', `/api/services/achats/consulter-demande/${cree.corps.id}`, 'fatou').status, 404, 'mêmes filtres que par l\'écran');
    assert.equal(appel('GET', `/api/services/achats/consulter-demande/${cree.corps.id}`, 'moussa').status, 200);
    assert.equal(appel('POST', `/api/services/achats/soumettre-demande/${cree.corps.id}`, 'moussa', {}).corps.code, 'transition-forbidden');
    const soumise = appel('POST', `/api/services/achats/soumettre-demande/${cree.corps.id}`, 'awa', {});
    assert.equal(soumise.status, 200);
    assert.equal(appel('GET', `/api/services/achats/consulter-demande/${cree.corps.id}`, 'awa').corps.statut, 'SOUMISE');
    assert.equal(appel('GET', `/api/services/achats/consulter-demande/${cree.corps.id}`, null).status, 401);
  });

  test('API déclarées externes : commandes en cours (v1), réception (v2), disponible par ligne', async () => {
    const { appel, refs } = await application();
    const commandes = appel('GET', '/api/external/v1/achats/commandes-en-cours', 'fatou');
    assert.equal(commandes.status, 200);
    assert.deepEqual(commandes.corps.items.map((i) => [i.objet, i.referenceCommande, i.fournisseur._display, i.livraisonPrevue, i.total]), [['Fauteuils de bureau ergonomiques', 'BC-2026-118', 'Bureau Plus', '2027-01-08', 340000]]);
    assert.equal(Object.hasOwn(commandes.corps.items[0], 'statut'), false);
    assert.equal(appel('GET', '/api/external/v2/achats/commandes-en-cours', 'fatou').status, 404, 'la version fait partie du chemin');
    assert.equal(appel('GET', '/api/services/achats/commandes-en-cours', 'fatou').status, 404, 'une API externe n\'est pas servie comme interne');
    assert.equal(appel('GET', '/api/external/v1/achats/commandes-en-cours', 'awa').status, 403, 'il faut avoir accès à la fonctionnalité');
    assert.equal(appel('GET', '/api/external/v1/achats/commandes-en-cours', null).status, 401);

    const lignes = appel('GET', '/api/services/budget/disponible-par-ligne', 'ibrahima', null, { size: 50 });
    assert.equal(lignes.status, 200);
    assert.deepEqual(lignes.corps.items.map((i) => i.code), ['2027-DG-FOUR', '2027-DG-INFO', '2027-DG-MOB', '2027-DG-PREST', '2027-ETU-FOUR', '2027-ETU-INFO', '2027-LOG-MOB'], 'exercices ouverts, triés par code');
    assert.deepEqual(lignes.corps.items.filter((i) => i.engage > 0).map((i) => [i.code, i.engage, i.disponible]), [['2027-ETU-INFO', 2250000, 17750000], ['2027-LOG-MOB', 340000, 1660000]]);
    assert.equal(appel('GET', '/api/services/budget/disponible-par-ligne', 'awa').status, 403);

    const refusee = appel('POST', '/api/external/v2/achats/enregistrer-reception', 'mariama', { numeroBon: 'BL-0500', demande: refs.ordinateurs.id });
    assert.equal(refusee.status, 422, 'mêmes contraintes que par l\'écran : la demande n\'est pas commandée');
    const bon = appel('POST', '/api/external/v2/achats/enregistrer-reception', 'mariama', { numeroBon: 'BL-0500', demande: refs.fauteuils.id, complete: true });
    assert.equal(bon.status, 201);
    assert.equal(bon.corps.dateReception, '2027-01-04');
    assert.equal(appel('GET', `${DEMANDES}/${refs.fauteuils.id}`, 'fatou').corps.statut, 'RECUE', 'la réaction a soldé la demande');
    assert.equal(appel('GET', `${DEMANDES}/${refs.fauteuils.id}/receptions`, 'mariama').corps.total, 2, 'relation oneToMany lue par son chemin');
    assert.equal(appel('POST', '/api/external/v2/achats/enregistrer-reception', 'fatou', { numeroBon: 'BL-0501', demande: refs.fauteuils.id }).status, 403, 'l\'acheteuse n\'enregistre pas de réception');
  });

  test('API déclarée « custom » : solder une demande, dans chaque situation de sa description', async () => {
    const { appel, refs } = await application();
    const solder = (persona, corps) => appel('POST', '/api/services/achats/solder-demande', persona, corps);
    assert.deepEqual(solder('fatou', { demande: refs.ordinateurs.id }).corps, { demande: refs.ordinateurs.id, statut: 'APPROUVEE', soldee: false });
    assert.deepEqual(solder('fatou', { demande: 'inconnue' }).corps, { demande: 'inconnue', statut: null, soldee: false });
    assert.equal(solder('awa', { demande: refs.fauteuils.id }).status, 403);
    const soldee = solder('fatou', { demande: refs.fauteuils.id });
    assert.equal(soldee.status, 200);
    assert.deepEqual(soldee.corps, { demande: refs.fauteuils.id, statut: 'RECUE', soldee: true });
    assert.deepEqual(solder('fatou', { demande: refs.fauteuils.id }).corps, { demande: refs.fauteuils.id, statut: 'RECUE', soldee: false }, 'une seconde fois, rien ne change');
    const emis = appel('GET', '/api/essai/evenements', null).corps.items.filter((e) => e.event === 'achats:DemandeSoldee');
    assert.equal(emis.length, 1);
    assert.deepEqual(emis[0].payload, { objet: 'Fauteuils de bureau ergonomiques', commande: 'BC-2026-118', fournisseur: 'F002', montant: 340000 });
  });

  test("une réaction qui échoue est consignée, sans défaire l'approbation ni les autres réactions", async () => {
    const { appel, refs, cle } = await application();
    assert.equal(appel('PATCH', `/api/data/budget/Exercice/${cle('budget:Exercice', 2027)}`, 'mariama', { ouvert: false }).status, 200);
    const r = appel('POST', `${DEMANDES}/${refs.licences.id}/transitions/approuver`, 'fatou', {});
    assert.equal(r.status, 200);
    assert.equal(r.corps.statut, 'APPROUVEE');
    const echecs = appel('GET', '/api/essai/echecs', null).corps.items;
    assert.deepEqual(echecs.map((e) => [e.subscription, e.event]), [['budget:engager-budget', 'achats:DemandeApprouvee']]);
    assert.match(echecs[0].message, /aucun exercice ouvert au 2027-01-04/);
    assert.equal(appel('GET', '/api/data/budget/Engagement', 'mariama').corps.total, 2, 'aucun engagement créé');
    assert.equal(appel('GET', '/api/data/budget/AlerteBudgetaire', 'mariama').corps.total, 1, 'l\'alerte, autre réaction au même événement, est créée');
    const notifiees = appel('GET', '/api/essai/notifications', null).corps.items.map((n) => `${n.template} → ${n.to}`);
    assert.deepEqual(notifiees.sort(), ['achats:demande-a-commander → A003', 'achats:demande-approuvee → A005']);
    // Sans ligne budgétaire pour la catégorie, à aucun niveau : même sort.
    assert.equal(appel('PATCH', `/api/data/budget/Exercice/${cle('budget:Exercice', 2027)}`, 'mariama', { ouvert: true }).status, 200);
    assert.equal(appel('POST', '/api/essai/evenement', null, { event: 'achats:DemandeApprouvee', payload: { objet: 'Conseil', demandeur: 'A003', structure: 'LOG', categorie: 'PREST', montant: 100 } }).status, 202);
    assert.equal(appel('GET', '/api/essai/echecs', null).corps.total, 1, 'LOG n\'a pas de ligne PREST, mais DG en a une');
    assert.equal(appel('POST', '/api/essai/evenement', null, { event: 'achats:DemandeApprouvee', payload: { objet: 'Conseil', demandeur: 'A003', structure: 'INCONNUE', categorie: 'PREST', montant: 100 } }).status, 202);
    const dernier = appel('GET', '/api/essai/echecs', null).corps.items.at(-1);
    assert.match(dernier.message, /aucune ligne budgétaire 2027 pour la catégorie PREST et la structure INCONNUE/);
  });

  test('dépassement d\'une ligne : la gestionnaire est prévenue par le circuit complet', async () => {
    const { appel, cle } = await application();
    const d = appel('POST', DEMANDES, 'awa', { objet: 'Consommables', categorie: cle('achats:CategorieAchat', 'FOUR'), dateBesoin: '2027-02-01', lignes: [{ designation: 'Toner', quantite: 8, prixUnitaire: 75000 }] }).corps;
    appel('POST', `${DEMANDES}/${d.id}/transitions/soumettre`, 'awa', {});
    appel('POST', `${DEMANDES}/${d.id}/transitions/viser`, 'moussa', {});
    const avant = appel('GET', '/api/essai/notifications', null).corps.total;
    assert.equal(appel('POST', `${DEMANDES}/${d.id}/transitions/viser`, 'mariama', {}).corps.statut, 'APPROUVEE');
    const produites = appel('GET', '/api/essai/notifications', null, null, { depuis: avant }).corps.items.map((n) => `${n.template} → ${n.to}`);
    assert.deepEqual(produites.sort(), ['achats:demande-a-commander → A003', 'achats:demande-approuvee → A001', 'budget:budget-depasse → A005']);
    const depassement = appel('GET', '/api/notifications', 'mariama').corps.items.find((n) => n.template === 'budget:budget-depasse');
    assert.equal(depassement.subject, 'Dépassement de la ligne 2027-ETU-FOUR');
    const engagement = appel('GET', '/api/data/budget/Engagement', 'mariama', null, { size: 50 }).corps.items.find((e) => e.demande?.id === d.id);
    assert.deepEqual([engagement.objet, engagement.montant, engagement.dateEngagement, engagement.statut, engagement.ligne._display], ['Consommables', 600000, '2027-01-04', 'ENGAGE', '2027-ETU-FOUR']);
  });

  test("un utilisateur sans enregistrement d'agent : session sans fiche, aucune demande visible, dépôt impossible", async () => {
    const ctx = await application();
    // Le validateur refuse un persona sans ligne dans l'entité des utilisateurs : il est ajouté à l'annuaire du moteur.
    ctx.moteur.annuaire.set('invite', { id: 'invite', login: 'X999', label: 'Invité sans fiche', appRoles: ['agent'], roles: ['achats:demandeur'] });
    const session = ctx.appel('GET', '/api/meta/session', 'invite');
    assert.equal(session.status, 200);
    assert.equal(session.corps.record, null);
    assert.deepEqual(session.corps.moduleRoles, ['achats:demandeur']);
    assert.equal(ctx.appel('GET', DEMANDES, 'invite').corps.total, 0);
    assert.equal(ctx.appel('GET', DEMANDES, 'invite', null, { filter: JSON.stringify({ rule: 'achats:demandesDeMonService' }) }).corps.total, 0);
    assert.equal(ctx.appel('GET', '/api/data/achats/CategorieAchat', 'invite').corps.total, 4);
    const depot = ctx.appel('POST', DEMANDES, 'invite', { objet: 'Stylos', categorie: ctx.cle('achats:CategorieAchat', 'FOUR'), dateBesoin: '2027-02-01' });
    assert.equal(depot.status, 422);
    assert.deepEqual(depot.corps.errors.map((e) => [e.path, e.code]), [['demandeur', 'required']]);
  });

  test('rôles applicatifs composés : le menu et les écrans suivent les rôles des modules', async () => {
    const { appel } = await application();
    const menu = (persona) => appel('GET', '/api/meta/app', persona).corps.menu.flatMap((g) => g.items.map((i) => i.id));
    assert.deepEqual(menu('awa'), ['achats:mes-demandes']);
    assert.deepEqual(menu('mariama'), ['achats:mes-demandes', 'achats:demandes-a-approuver', 'achats:receptions', 'budget:tableau-de-bord-budget', 'budget:lignes-budgetaires']);
    const ibrahima = appel('GET', '/api/meta/app', 'ibrahima').corps;
    assert.ok(Object.keys(ibrahima.screens).includes('rh-socle:agent-list'));
    assert.equal(Object.keys(ibrahima.screens).includes('rh-socle:agent-carriere'), false, 'écran du catalogue masqué par la personnalisation');
    assert.deepEqual(appel('GET', '/api/meta/session', 'fatou').corps.moduleRoles.sort(), ['achats:acheteur', 'achats:demandeur', 'achats:responsable', 'rh-socle:lecteur']);
  });

  test('tâches et notifications de l\'utilisateur', async () => {
    const { appel, refs } = await application();
    const taches = appel('GET', '/api/tasks', 'mariama').corps;
    assert.deepEqual(taches.items.map((t) => [t.record._display, t.transition, t.reject, t.step]), [["Audit de sécurité du système d'information", 'viser', 'refuser', 'Contrôle budgétaire']]);
    assert.equal(appel('GET', '/api/tasks/count', 'fatou').corps.count, 1);
    assert.equal(appel('GET', '/api/tasks/count', 'awa').corps.count, 0);
    appel('POST', `${DEMANDES}/${refs.licences.id}/transitions/approuver`, 'ibrahima', {});
    assert.equal(appel('GET', '/api/tasks/count', 'fatou').corps.count, 0, 'la décision d\'un seul clôt l\'étape des autres');
    const recues = appel('GET', '/api/notifications', 'mariama').corps.items;
    assert.equal(recues[0].template, 'achats:demande-approuvee');
    assert.equal(recues[0].subject, 'Votre demande « Licences du progiciel de gestion » est approuvée');
    assert.equal(recues[0].screen, 'achats:demande-detail');
  });
});

// Décision 15 du second pilote (docs/analyse-pilote-formulaires.md, constat 10 ter) : qui lit une fiche
// télécharge le fichier que porte un de ses attributs file, approbateur sans rôle sur l'entité compris,
// et rien de plus. Modèle retouché : le chef de service (moussa) et l'acheteuse (fatou) n'ont plus aucun
// rôle sur DemandeAchat ; moussa reste approbateur des demandes d'awa (rh-socle:managerOf).
describe('décision 15 : un approbateur sans rôle sur l\'entité lit la demande et télécharge son devis', () => {
  async function sansRole() {
    const ctx = await application();
    const m = ctx.moteur.modele;
    m.roles['chef-service'] = { ...m.roles['chef-service'], includes: ['achats:responsable'] };
    delete m.moduleRoles['achats:responsable'].entities['achats:DemandeAchat'];
    delete m.moduleRoles['achats:acheteur'].entities['achats:DemandeAchat'];
    ctx.moteur.definirAnnuaire(ctx.essai.personas);
    const depot = (name) => ctx.appel('POST', '/api/files', 'awa', { name, contentType: 'application/pdf', content: base64(`%PDF ${name}`), entity: 'achats:DemandeAchat', attribute: 'devis' }).corps;
    const demande = (objet, devis) => ctx.appel('POST', DEMANDES, 'awa', { objet, categorie: ctx.cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01', devis, lignes: [{ designation: objet, quantite: 1, prixUnitaire: 1000 }] }).corps;
    return { ...ctx, depot, demande };
  }

  test('approbateur en attente : lecture et téléchargement ; non-approbateur sans rôle : 403 et 404', async () => {
    const { appel, observer, depot, demande } = await sansRole();
    assert.deepEqual(appel('GET', '/api/meta/session', 'moussa').corps.moduleRoles, ['achats:responsable']);
    const f1 = depot('devis-1.pdf');
    const d1 = demande('Écran', f1);
    assert.equal(appel('POST', `${DEMANDES}/${d1.id}/transitions/soumettre`, 'awa', {}).status, 200);
    assert.deepEqual(observer({ entity: 'achats:DemandeAchat', id: d1.id }, []).awaiting, ['A002']);

    const lue = appel('GET', `${DEMANDES}/${d1.id}`, 'moussa');
    assert.equal(lue.status, 200, 'l\'approbateur lit la demande sans rôle sur l\'entité');
    assert.equal(lue.corps.devis.id, f1.id);
    const telecharge = appel('GET', `/api/files/${f1.id}`, 'moussa');
    assert.equal(telecharge.status, 200, 'et télécharge son devis');
    assert.equal(telecharge.type, 'application/pdf');
    assert.equal(appel('GET', DEMANDES, 'moussa').status, 403, 'mais ne liste pas les demandes');
    const annulee = appel('POST', `${DEMANDES}/${d1.id}/transitions/annuler`, 'moussa', {});
    assert.equal(annulee.status, 403, 'ni ne déclenche une transition que son rôle ne permet pas');
    assert.equal(annulee.corps.code, 'transition-forbidden');
    assert.equal(appel('PATCH', `${DEMANDES}/${d1.id}`, 'moussa', { objet: 'Autre' }).status, 403, 'ni ne modifie la demande');
    assert.deepEqual(appel('POST', '/api/screens/achats/demande-detail/conditions', 'moussa', { id: d1.id }).corps,
      { conditions: { 'achats:devisManquant': false }, computed: { total: 1000, joursOuvresAvantBesoin: 20 } }, 'ses conditions d\'affichage s\'évaluent sur la demande');

    // fatou n'a aucun rôle sur l'entité et n'est approbateur d'aucun circuit de la demande.
    assert.equal(appel('GET', `${DEMANDES}/${d1.id}`, 'fatou').status, 403);
    const refuse = appel('GET', `/api/files/${f1.id}`, 'fatou');
    const absent = appel('GET', '/api/files/inconnu', 'fatou');
    assert.equal(refuse.status, 404);
    assert.deepEqual(refuse.corps, absent.corps, 'un fichier inaccessible répond comme un fichier absent');
    assert.equal(refuse.corps.detail, 'fichier inconnu');
    // Conditions d'affichage avec un id : refus comme visible, 403 sans rôle, que la demande existe ou non.
    for (const id of [d1.id, 'inconnu']) {
      assert.equal(appel('POST', '/api/screens/achats/demande-detail/conditions', 'fatou', { id }).status, 403, id);
    }
  });

  test('approbateur d\'un autre enregistrement, fichier orphelin : 404', async () => {
    const { appel, depot, demande } = await sansRole();
    const d1 = demande('Écran', depot('devis-1.pdf'));
    appel('POST', `${DEMANDES}/${d1.id}/transitions/soumettre`, 'awa', {});
    const f2 = depot('devis-2.pdf');
    const d2 = demande('Clavier', f2); // brouillon : aucun circuit ouvert
    const orphelin = depot('orphelin.pdf');
    const absent = appel('GET', '/api/files/inconnu', 'moussa').corps;
    for (const [fichier, raison] of [[f2, 'devis d\'une demande dont il n\'est pas approbateur'], [orphelin, 'fichier rattaché à aucune demande']]) {
      const reponse = appel('GET', `/api/files/${fichier.id}`, 'moussa');
      assert.equal(reponse.status, 404, raison);
      assert.deepEqual(reponse.corps, absent, raison);
    }
    assert.equal(appel('GET', `${DEMANDES}/${d2.id}`, 'moussa').status, 403);
    assert.equal(appel('GET', `/api/files/${f2.id}`, 'awa').status, 200, 'la déposante garde son fichier');
  });

  test('fichier remplacé puis demande supprimée : l\'approbateur perd l\'ancien devis, puis le nouveau', async () => {
    const { appel, depot, demande } = await sansRole();
    const f1 = depot('devis-1.pdf');
    const d1 = demande('Écran', f1);
    appel('POST', `${DEMANDES}/${d1.id}/transitions/soumettre`, 'awa', {});
    assert.equal(appel('POST', `${DEMANDES}/${d1.id}/transitions/refuser`, 'moussa', { values: { motifRefus: 'Devis illisible' } }).status, 200, 'il refuse son étape');
    const f3 = depot('devis-3.pdf');
    const version = appel('GET', `${DEMANDES}/${d1.id}`, 'awa').corps._version;
    assert.equal(appel('PATCH', `${DEMANDES}/${d1.id}`, 'awa', { devis: f3, _version: version }).status, 200, 'la déposante remplace le devis');
    const absent = appel('GET', '/api/files/inconnu', 'moussa').corps;
    const ancien = appel('GET', `/api/files/${f1.id}`, 'moussa');
    assert.equal(ancien.status, 404, 'l\'ancien devis n\'est plus porté par la demande');
    assert.deepEqual(ancien.corps, absent);
    assert.equal(appel('GET', `/api/files/${f3.id}`, 'moussa').status, 200, 'le nouveau se télécharge tant que la demande vit');

    assert.equal(appel('DELETE', `${DEMANDES}/${d1.id}`, 'awa').status, 204);
    assert.equal(appel('GET', `${DEMANDES}/${d1.id}`, 'moussa').status, 403);
    const supprime = appel('GET', `/api/files/${f3.id}`, 'moussa');
    assert.equal(supprime.status, 404, 'le devis d\'une demande supprimée ne se télécharge plus');
    assert.deepEqual(supprime.corps, absent);
    assert.equal(appel('GET', `/api/files/${f3.id}`, 'awa').status, 200, 'sauf par sa déposante');
  });

  test('le circuit doit porter sur l\'entité : un même identifiant dans une autre entité ne rend pas approbateur', async () => {
    const { appel, moteur, depot, demande } = await sansRole();
    const d1 = demande('Écran', depot('devis-1.pdf'));
    appel('POST', `${DEMANDES}/${d1.id}/transitions/soumettre`, 'awa', {});
    const session = moteur.session('moussa');
    assert.equal(flux.estApprobateur(moteur, session, 'achats:DemandeAchat', d1.id), true);
    assert.equal(flux.estApprobateur(moteur, session, 'achats:LigneDemande', d1.id), false);
  });

  test('ancien approbateur : après sa décision, il lit toujours la demande et son devis', async () => {
    const { appel, observer, depot, demande } = await sansRole();
    const f1 = depot('devis-1.pdf');
    const d1 = demande('Écran', f1);
    appel('POST', `${DEMANDES}/${d1.id}/transitions/soumettre`, 'awa', {});
    assert.equal(appel('POST', `${DEMANDES}/${d1.id}/transitions/viser`, 'moussa', {}).status, 200, 'il décide sans rôle sur l\'entité');
    assert.deepEqual(observer({ entity: 'achats:DemandeAchat', id: d1.id }, []).awaiting, [], 'son circuit est clos');
    assert.equal(appel('GET', `${DEMANDES}/${d1.id}`, 'moussa').status, 200);
    assert.equal(appel('GET', `/api/files/${f1.id}`, 'moussa').status, 200);
  });
});
