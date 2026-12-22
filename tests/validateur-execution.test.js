// Vérifications des blocs qui rendent le modèle exécutable (src/validateur-execution.js) : identité
// des utilisateurs, clés métier et valeurs par défaut du domaine, modèles de notification, jeux de
// données, jeu d'essai, scénarios et complétude. Comme tests/validateur.test.js, chaque cas part de
// l'exemple de référence gestion-salles chargé en mémoire (avec le catalogue d'exemple), y introduit
// une seule incohérence et vérifie qu'elle produit exactement l'anomalie attendue.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const EXEMPLE = join(racine, 'examples/gestion-salles');
const CATALOGUE = join(racine, 'examples/catalogue');
const APP = 'app.json';
const ESSAI = 'trial.json';
const DOMAINE = 'modules/reservations/domain.json';
const ROLES = 'modules/reservations/roles.json';
const NOTIFICATIONS = 'modules/reservations/notifications.json';
const DONNEES = (nom) => `modules/reservations/data/${nom}.json`;
const SCENARIOS = (feature) => `modules/reservations/features/${feature}/scenarios.json`;
const ABONNEMENTS = (feature) => `modules/reservations/features/${feature}/subscriptions.json`;

const reference = await chargerProjet(EXEMPLE, { catalogue: CATALOGUE });

// Raccourcis vers les métadonnées d'un projet chargé.
const res = (p) => p.modules.get('reservations');
const dom = (p) => res(p).domain.entities;
const notifs = (p) => res(p).notifications.notifications;
const lignes = (p, nom) => res(p).data.get(nom).document.rows;
const personas = (p) => p.trial.document.personas;
const scenarios = (p, feature) => res(p).features.get(feature).scenarios.document.scenarios;
const etapes = (p, feature, i) => scenarios(p, feature)[i].steps;
const abonnements = (p, feature) => res(p).features.get(feature).subscriptions.document.subscriptions;
/** Ajoute un jeu de données au module, comme s'il avait été lu dans data/<nom>.json. */
const ajouterDonnees = (p, nom, document) => res(p).data.set(nom, { document, fichier: DONNEES(nom) });

function verifier(mutation) {
  const projet = structuredClone(reference);
  mutation(projet);
  return verifierProjet(projet);
}

/** Vérifie que la mutation produit une seule anomalie, celle décrite (gravité comprise). */
function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  assert.equal(anomalies.length, 1, `une seule anomalie attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  const [a] = anomalies;
  assert.deepEqual(
    { code: a.code, fichier: a.fichier, chemin: a.chemin, gravite: a.gravite },
    { code, fichier, chemin, gravite },
    formaterAnomalies(anomalies),
  );
}

/** Déroule une table de cas [libellé, mutation, code, fichier, chemin, gravité?]. */
function deroulerCas(cas) {
  for (const [nom, mutation, code, fichier, chemin, gravite = 'erreur'] of cas) {
    test(gravite === 'erreur' ? nom : `${nom} : ${gravite}`, () => attendre(verifier(mutation), { code, fichier, chemin, gravite }));
  }
}

test('exemple de référence : aucune anomalie', () => {
  const r = verifierProjet(reference);
  assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
});

describe('identité des utilisateurs (auth.user)', () => {
  deroulerCas([
    ['entité des utilisateurs inconnue', (p) => { p.app.auth.user.entity = 'rh-socle:Employe'; },
      'reference-inconnue', APP, '/auth/user/entity'],
    ['attribut de courriel inconnu', (p) => { p.app.auth.user.email = 'courriel'; },
      'reference-inconnue', APP, '/auth/user/email'],
    ['login inconnu de l\'entité des utilisateurs', (p) => { p.app.auth.user.login = 'badge'; },
      'reference-inconnue', APP, '/auth/user/login'],
    ['currentUser sans entité des utilisateurs déclarée', (p) => { delete p.app.auth.user; },
      'utilisateur-non-defini', DOMAINE, '/entities/Reservation/relations/demandeur/default/expr'],
    ['hasRole sur un rôle inconnu du module', (p) => {
      dom(p).Reservation.constraints.push({ rule: 'expr', expr: { or: [{ hasRole: 'stagiaire' }, true] }, message: 'test' });
    }, 'reference-inconnue', DOMAINE, '/entities/Reservation/constraints/2/expr/or/0'],
  ]);

  test('identifiant de connexion non unique (et clé métier de l\'entité des utilisateurs invalide, même cause)', () => {
    const r = verifier((p) => { p.modules.get('rh-socle').domain.entities.Agent.attributes.matricule.unique = false; });
    assert.deepEqual(r.anomalies.map((a) => [a.code, a.fichier, a.chemin]), [
      ['identifiant-non-unique', APP, '/auth/user/login'],
      ['cle-invalide', '../catalogue/rh-socle/domain.json', '/entities/Agent/key'],
    ], formaterAnomalies(r.anomalies));
  });
});

describe('domaine : exécution', () => {
  deroulerCas([
    ['clé métier inexistante', (p) => { dom(p).Reservation.key = 'numero'; },
      'reference-inconnue', DOMAINE, '/entities/Reservation/key'],
    ['clé métier non unique', (p) => { dom(p).TypeSalle.attributes.code.unique = false; },
      'cle-invalide', DOMAINE, '/entities/TypeSalle/key'],
    ['clé métier d\'un type qui ne convient pas', (p) => { dom(p).Reservation.key = 'debut'; dom(p).Reservation.attributes.debut.unique = true; },
      'cle-invalide', DOMAINE, '/entities/Reservation/key'],
    ['attribut nommé id', (p) => { dom(p).Salle.attributes.id = { type: 'text' }; },
      'nom-reserve', DOMAINE, '/entities/Salle/attributes/id'],
    ['attribut calculé obligatoire', (p) => { dom(p).Reservation.attributes.duree.required = true; },
      'calcule-incoherent', DOMAINE, '/entities/Reservation/attributes/duree'],
    ['valeur par défaut sur une relation vers plusieurs éléments', (p) => {
      dom(p).Salle.relations.reservations.default = { expr: { currentUser: [] } };
    }, 'defaut-invalide', DOMAINE, '/entities/Salle/relations/reservations/default'],
    ['unicité composée sur un membre inconnu', (p) => { dom(p).Salle.constraints = [{ rule: 'unique', fields: ['nom', 'etage'], message: 'test' }]; },
      'reference-inconnue', DOMAINE, '/entities/Salle/constraints/0/fields/1'],
    ['unicité composée sur une relation vers plusieurs éléments', (p) => {
      dom(p).Salle.constraints = [{ rule: 'unique', fields: ['nom', 'reservations'], message: 'test' }];
    }, 'unicite-invalide', DOMAINE, '/entities/Salle/constraints/0/fields/1'],
    ['attribut obligatoire en lecture seule sans valeur par défaut', (p) => {
      Object.assign(dom(p).Salle.attributes.localisation, { required: true, readOnly: true });
    }, 'obligatoire-non-renseignable', DOMAINE, '/entities/Salle/attributes/localisation', 'avertissement'],
    ['relation obligatoire en lecture seule sans valeur par défaut', (p) => { dom(p).Reservation.relations.salle.readOnly = true; },
      'obligatoire-non-renseignable', DOMAINE, '/entities/Reservation/relations/salle', 'avertissement'],
  ]);

  test('l\'attribut d\'état d\'un workflow peut être obligatoire et en lecture seule sans valeur par défaut', () => {
    const r = verifier((p) => { Object.assign(dom(p).Reservation.attributes.statut, { required: true }); delete dom(p).Reservation.attributes.statut.default; });
    assert.ok(!r.anomalies.some((a) => a.code === 'obligatoire-non-renseignable'), formaterAnomalies(r.anomalies));
  });
});

describe('modèles de notification', () => {
  // Second abonnement, copie du premier avec un autre modèle : le premier garde preparer-salle cité.
  const abonnementBis = (p, template) => {
    const copie = structuredClone(abonnements(p, 'gerer-salles')[0]);
    copie.id = 'preparer-salle-bis';
    copie.reaction.notify.template = template;
    abonnements(p, 'gerer-salles').push(copie);
  };
  deroulerCas([
    ['entité inconnue (sans erreur en cascade chez les appelants du modèle)', (p) => { notifs(p)['reservation-validee'].entity = 'Demande'; },
      'reference-inconnue', NOTIFICATIONS, '/notifications/reservation-validee/entity'],
    ['chemin inconnu dans le corps', (p) => { notifs(p)['reservation-validee'].body = 'Au {{salle.etage}}e étage'; },
      'reference-inconnue', NOTIFICATIONS, '/notifications/reservation-validee/body'],
    ['champ hors de la charge utile de l\'événement', (p) => { notifs(p)['preparer-salle'].subject = 'Salle {{lieu}}'; },
      'reference-inconnue', NOTIFICATIONS, '/notifications/preparer-salle/subject'],
    ['écran introuvable', (p) => { notifs(p)['reservation-validee'].screen = 'reservation-fiche'; },
      'ecran-introuvable', NOTIFICATIONS, '/notifications/reservation-validee/screen'],
    ['modèle cité par un abonnement mais non déclaré', (p) => { abonnementBis(p, 'salle-a-preparer'); },
      'notification-inconnue', ABONNEMENTS('gerer-salles'), '/subscriptions/1/reaction/notify/template'],
    ['modèle d\'entité cité pour un événement', (p) => { abonnementBis(p, 'reservation-validee'); },
      'notification-incompatible', ABONNEMENTS('gerer-salles'), '/subscriptions/1/reaction/notify/template'],
    ['modèle cité par personne', (p) => { notifs(p).rappel = { entity: 'Reservation', subject: 'Rappel : {{objet}}' }; },
      'notification-inutilisee', NOTIFICATIONS, '/notifications/rappel', 'avertissement'],
  ]);
});

describe('jeux de données', () => {
  deroulerCas([
    ['entité inconnue', (p) => { ajouterDonnees(p, 'equipements', { entity: 'Equipement', kind: 'sample', rows: [{ nom: 'Projecteur' }] }); },
      'reference-inconnue', DONNEES('equipements'), '/entity'],
    ['données de référence d\'une entité sans clé métier', (p) => {
      dom(p).Equipement = { label: { singular: 'Équipement', plural: 'Équipements' }, attributes: { nom: { type: 'text' } } };
      ajouterDonnees(p, 'equipements', { entity: 'Equipement', kind: 'seed', rows: [{ nom: 'Projecteur' }] });
    }, 'cle-absente', DONNEES('equipements'), '/entity'],
    ['deux lignes avec la même clé métier', (p) => { lignes(p, 'types-salle').push({ code: 'REUNION', libelle: 'Doublon' }); },
      'cle-en-double', DONNEES('types-salle'), '/rows/3'],
    ['deux lignes avec le même nom', (p) => { lignes(p, 'salles').push({ _ref: 'comite-direction', nom: 'Kapokier', type: 'REUNION', capacite: 4 }); },
      'nom-en-double', DONNEES('salles'), '/rows/4/_ref'],
    ['membre inconnu', (p) => { lignes(p, 'salles')[0].etage = 2; },
      'reference-inconnue', DONNEES('salles'), '/rows/0/etage'],
    ['chemin à travers une relation', (p) => { lignes(p, 'salles')[0]['type.libelle'] = 'Salle de réunion'; },
      'reference-inconnue', DONNEES('salles'), '/rows/0/type.libelle'],
    ['valeur hors énumération', (p) => { lignes(p, 'reservations')[0].statut = 'ARCHIVEE'; },
      'valeur-invalide', DONNEES('reservations'), '/rows/0/statut'],
    ['texte au lieu d\'un nombre', (p) => { lignes(p, 'salles')[0].capacite = 'douze'; },
      'valeur-invalide', DONNEES('salles'), '/rows/0/capacite'],
    ['nombre décimal pour un entier', (p) => { lignes(p, 'salles')[0].capacite = 12.5; },
      'valeur-invalide', DONNEES('salles'), '/rows/0/capacite'],
    ['texte au lieu d\'un booléen', (p) => { lignes(p, 'salles')[0].active = 'oui'; },
      'valeur-invalide', DONNEES('salles'), '/rows/0/active'],
    ['nombre au lieu d\'un texte', (p) => { lignes(p, 'salles')[0].localisation = 2; },
      'valeur-invalide', DONNEES('salles'), '/rows/0/localisation'],
    ['date et heure mal formée', (p) => { lignes(p, 'reservations')[0].debut = '06/01/2027 09:00'; },
      'valeur-invalide', DONNEES('reservations'), '/rows/0/debut'],
    ['valeur unique pour une relation vers plusieurs éléments', (p) => { lignes(p, 'salles')[0].reservations = 'comite-direction'; },
      'valeur-invalide', DONNEES('salles'), '/rows/0/reservations'],
    ['instance désignée par un objet qui n\'est pas { ref }', (p) => { lignes(p, 'reservations')[0].salle = { nom: 'Teranga' }; },
      'valeur-invalide', DONNEES('reservations'), '/rows/0/salle'],
    ['instance nommée d\'une autre entité', (p) => { lignes(p, 'reservations')[0].salle = { ref: 'point-projet' }; },
      'valeur-invalide', DONNEES('reservations'), '/rows/0/salle'],
    ['clé métier inconnue', (p) => { lignes(p, 'reservations')[0].salle = 'Kapokier'; },
      'instance-inconnue', DONNEES('reservations'), '/rows/0/salle'],
    ['nom d\'instance inconnu', (p) => { lignes(p, 'reservations')[0].salle = { ref: 'kapokier' }; },
      'instance-inconnue', DONNEES('reservations'), '/rows/0/salle'],
    ['instance d\'une entité sans clé métier désignée par une clé', (p) => { lignes(p, 'salles')[0].reservations = ['Comité de direction']; },
      'cle-absente', DONNEES('salles'), '/rows/0/reservations/0'],
    ['attribut obligatoire manquant', (p) => { delete lignes(p, 'salles')[0].capacite; },
      'valeur-manquante', DONNEES('salles'), '/rows/0'],
    ['relation obligatoire manquante', (p) => { delete lignes(p, 'reservations')[0].salle; },
      'valeur-manquante', DONNEES('reservations'), '/rows/0'],
    ['donnée de référence qui cite une ligne du jeu d\'essai', (p) => {
      dom(p).TypeSalle.relations = { salleParDefaut: { kind: 'manyToOne', target: 'Salle' } };
      lignes(p, 'types-salle')[0].salleParDefaut = 'Baobab';
    }, 'donnee-de-reference-incoherente', DONNEES('types-salle'), '/rows/0/salleParDefaut'],
  ]);

  test('valeur null acceptée pour un membre facultatif', () => {
    const r = verifier((p) => { lignes(p, 'salles')[0].localisation = null; });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });
});

describe('jeu d\'essai (trial.json)', () => {
  deroulerCas([
    ['rôle applicatif inconnu', (p) => { personas(p).awa.roles.push('stagiaire'); },
      'role-applicatif-inconnu', ESSAI, '/personas/awa/roles/1'],
    ['persona sans login', (p) => { delete personas(p).mariama.login; },
      'persona-sans-utilisateur', ESSAI, '/personas/mariama'],
    ['login absent des jeux de données', (p) => { personas(p).mariama.login = 'A999'; },
      'persona-sans-utilisateur', ESSAI, '/personas/mariama/login'],
    ['deux personas avec le même login', (p) => { personas(p).mariama.login = 'A001'; },
      'login-en-double', ESSAI, '/personas/mariama/login'],
    ['rôle applicatif qu\'aucun persona n\'a', (p) => { personas(p).ibrahima.roles = ['agent']; },
      'role-sans-persona', ESSAI, '/personas', 'avertissement'],
    ['données propres : module inconnu', (p) => { p.trial.document.data = [{ entity: 'paie:Agent', rows: [{ matricule: 'A010' }] }]; },
      'reference-inconnue', ESSAI, '/data/0/entity'],
    ['données propres : entité inconnue', (p) => { p.trial.document.data = [{ entity: 'rh-socle:Poste', rows: [{ code: 'P1' }] }]; },
      'reference-inconnue', ESSAI, '/data/0/entity'],
    ['données propres : membre obligatoire manquant', (p) => { p.trial.document.data = [{ entity: 'rh-socle:Agent', rows: [{ matricule: 'A010', structure: 'ETU' }] }]; },
      'valeur-manquante', ESSAI, '/data/0/rows/0'],
    ['données propres : clé déjà prise par le catalogue', (p) => { p.trial.document.data = [{ entity: 'rh-socle:Agent', rows: [{ matricule: 'A001', nomComplet: 'Awa bis', structure: 'ETU' }] }]; },
      'cle-en-double', ESSAI, '/data/0/rows/0'],
    ['données propres : structure inconnue', (p) => { p.trial.document.data = [{ entity: 'rh-socle:Agent', rows: [{ matricule: 'A010', nomComplet: 'Khady Sarr', structure: 'RH' }] }]; },
      'instance-inconnue', ESSAI, '/data/0/rows/0/structure'],
  ]);

  test('une persona propre au projet s\'appuie sur un agent et une structure du jeu d\'essai', () => {
    const r = verifier((p) => {
      p.trial.document.data = [
        { entity: 'rh-socle:Structure', rows: [{ code: 'RH', libelle: 'Service des ressources humaines', parent: 'DG', responsable: 'A010' }] },
        { entity: 'rh-socle:Agent', rows: [{ matricule: 'A010', nomComplet: 'Khady Sarr', structure: 'RH' }] },
      ];
      personas(p).khady = { label: 'Khady Sarr, DRH', login: 'A010', roles: ['agent'] };
    });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('sans entité des utilisateurs, le login n\'est pas exigé', () => {
    const r = verifier((p) => {
      delete p.app.auth.user;
      delete dom(p).Reservation.relations.demandeur.default; // seul usage de currentUser
      dom(p).Reservation.relations.demandeur.readOnly = false;
      delete personas(p).mariama.login;
    });
    assert.ok(!r.anomalies.some((a) => a.code === 'persona-sans-utilisateur'), formaterAnomalies(r.anomalies));
  });
});

describe('scénarios', () => {
  const G = SCENARIOS('gerer-salles');
  const nouvelleEtape = (p, etape) => etapes(p, 'gerer-salles', 0).push(etape);
  test('scénarios sans jeu d\'essai : une erreur par fichier de scénarios', () => {
    const r = verifier((p) => { p.trial = null; });
    assert.deepEqual(r.anomalies.map((a) => [a.code, a.fichier, a.chemin]).sort(), [
      ['jeu-d-essai-absent', G, '/scenarios'],
      ['jeu-d-essai-absent', SCENARIOS('reserver-salle'), '/scenarios'],
      ['jeu-d-essai-absent', SCENARIOS('valider-reservation'), '/scenarios'],
    ], formaterAnomalies(r.anomalies));
  });
  deroulerCas([
    ['deux scénarios de même identifiant', (p) => { scenarios(p, 'gerer-salles')[1].id = 'administration-des-salles'; },
      'scenario-en-double', G, '/scenarios/1/id'],
    ['scénario de même identifiant dans une autre fonctionnalité', (p) => { scenarios(p, 'reserver-salle')[0].id = 'administration-des-salles'; },
      'scenario-en-double', G, '/scenarios/0/id'],
    ['covers : règle inconnue', (p) => { scenarios(p, 'gerer-salles')[0].covers.push('rules.inconnue'); },
      'reference-inconnue', G, '/scenarios/0/covers/1'],
    ['covers : attribut inconnu', (p) => { scenarios(p, 'gerer-salles')[0].covers.push('entities.Salle.attributes.etage'); },
      'reference-inconnue', G, '/scenarios/0/covers/1'],
    ['covers : abonnement inconnu', (p) => { scenarios(p, 'gerer-salles')[0].covers.push('subscriptions.prevenir'); },
      'reference-inconnue', G, '/scenarios/0/covers/1'],
    ['nom d\'instance déjà pris', (p) => { nouvelleEtape(p, { as: 'fatou', create: 'Salle', name: 'comite-direction', with: { nom: 'Kapokier' } }); },
      'nom-en-double', G, '/scenarios/0/steps/10/name'],
    ['given : nom d\'instance déjà pris', (p) => {
      scenarios(p, 'gerer-salles')[1].given = [{ entity: 'Salle', rows: [{ _ref: 'point-projet', nom: 'Kapokier', type: 'REUNION', capacite: 4 }] }];
    }, 'nom-en-double', G, '/scenarios/1/given/0/rows/0/_ref'],
    ['given : membre inconnu', (p) => {
      scenarios(p, 'gerer-salles')[1].given = [{ entity: 'Salle', rows: [{ nom: 'Kapokier', type: 'REUNION', capacite: 4, etage: 1 }] }];
    }, 'reference-inconnue', G, '/scenarios/1/given/0/rows/0/etage'],
    ['persona inconnu', (p) => { etapes(p, 'gerer-salles', 0)[0].as = 'aminata'; },
      'persona-inconnu', G, '/scenarios/0/steps/0/as'],
    ['étape sans persona', (p) => { delete etapes(p, 'gerer-salles', 0)[0].as; },
      'persona-manquant', G, '/scenarios/0/steps/0'],
    ['transition sans instance', (p) => { delete etapes(p, 'gerer-salles', 2)[1].on; },
      'cible-manquante', G, '/scenarios/2/steps/1'],
    ['instance nommée inconnue', (p) => { etapes(p, 'gerer-salles', 0)[5].update = 'bambou'; },
      'instance-inconnue', G, '/scenarios/0/steps/5/update'],
    ['clé métier inconnue', (p) => { etapes(p, 'gerer-salles', 0)[2].update.key = 'Kapokier'; },
      'instance-inconnue', G, '/scenarios/0/steps/2/update'],
    ['instance désignée par clé d\'une entité sans clé métier', (p) => { nouvelleEtape(p, { as: 'fatou', read: { entity: 'Reservation', key: 'Comité' } }); },
      'cle-absente', G, '/scenarios/0/steps/10/read'],
    ['valeur saisie sur un membre inconnu', (p) => { etapes(p, 'gerer-salles', 0)[0].with.etage = 2; },
      'reference-inconnue', G, '/scenarios/0/steps/0/with/etage'],
    ['valeur attendue sur un chemin inconnu', (p) => { etapes(p, 'gerer-salles', 0)[0].expect.values['type.couleur'] = 'bleu'; },
      'reference-inconnue', G, '/scenarios/0/steps/0/expect/values/type.couleur'],
    ['valeur saisie hors énumération', (p) => { nouvelleEtape(p, { as: 'fatou', update: 'point-projet', with: { statut: 'ARCHIVEE' } }); },
      'valeur-invalide', G, '/scenarios/0/steps/10/with/statut'],
    ['écran introuvable', (p) => { etapes(p, 'gerer-salles', 1)[0].screen = 'salles'; },
      'ecran-introuvable', G, '/scenarios/1/steps/0/screen'],
    ['attribut masqué inconnu', (p) => { nouvelleEtape(p, { as: 'awa', read: { entity: 'Salle', key: 'Baobab' }, expect: { hidden: ['etage'] } }); },
      'reference-inconnue', G, '/scenarios/0/steps/10/expect/hidden/0'],
    ['approbateur attendu inconnu', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.awaiting = ['aminata']; },
      'persona-inconnu', G, '/scenarios/2/steps/1/expect/awaiting/0'],
    ['destinataire de notification inconnu', (p) => { etapes(p, 'gerer-salles', 2)[3].expect.notified[1].to = 'aminata'; },
      'persona-inconnu', G, '/scenarios/2/steps/3/expect/notified/1/to'],
    ['historique : persona inconnu', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.history = [{ kind: 'created', by: { persona: 'aminata' } }]; },
      'persona-inconnu', G, '/scenarios/2/steps/1/expect/history/0/by/persona'],
    ['historique : rôle inconnu du module', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.history = [{ kind: 'created', roles: ['reservations:inconnu'] }]; },
      'reference-inconnue', G, '/scenarios/2/steps/1/expect/history/0/roles/0'],
    ['historique : transition inconnue de l\'entité observée', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.history = { last: [{ kind: 'transition', transition: 'envoyer' }] }; },
      'transition-inconnue', G, '/scenarios/2/steps/1/expect/history/last/0/transition'],
    ['historique : valeur sur un membre inconnu', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.history = [{ kind: 'transition', values: { motif: 'x' } }]; },
      'reference-inconnue', G, '/scenarios/2/steps/1/expect/history/0/values/motif'],
    ['historique : circuit inconnu des workflows de l\'entité observée', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.history = [{ kind: 'step', circuit: 'circuit-validaton' }]; },
      'reference-inconnue', G, '/scenarios/2/steps/1/expect/history/0/circuit'],
    ['historique : étape qu\'aucun nom du circuit ne désigne', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.history = { last: [{ kind: 'step', circuit: 'circuit-validation', step: 'chef' }] }; },
      'reference-inconnue', G, '/scenarios/2/steps/1/expect/history/last/0/step'],
    ['historique : état qui n\'est pas un code de l\'attribut d\'état', (p) => { etapes(p, 'gerer-salles', 2)[1].expect.history = [{ kind: 'transition', from: 'BROUILLON', to: 'ARCHIVEE' }]; },
      'reference-inconnue', G, '/scenarios/2/steps/1/expect/history/0/to'],
    ['historique : une étape nommée se cite par son nom ; seul l\'état inconnu est relevé', (p) => {
      res(p).features.get('reserver-salle').elements.get('workflow.json').document.approvals['circuit-validation'].steps[0].name = 'chef';
      etapes(p, 'gerer-salles', 2)[1].expect.history = [{ kind: 'step', circuit: 'circuit-validation', step: 'chef' }, { kind: 'transition', from: 'ARCHIVEE' }];
    }, 'reference-inconnue', G, '/scenarios/2/steps/1/expect/history/1/from'],
    ['historique : constat sur une entité sans cycle de vie', (p) => { etapes(p, 'gerer-salles', 0)[0].expect.history = []; },
      'historique-sans-cycle-de-vie', G, '/scenarios/0/steps/0/expect/history'],
    ['journal : constat sur une entité que rien ne suit', (p) => { etapes(p, 'gerer-salles', 0)[0].expect.changes = []; },
      'journal-non-suivi', G, '/scenarios/0/steps/0/expect/changes'],
    ['journal : valeur sur un membre inconnu de l\'entité suivie', (p) => {
      res(p).domain.entities.Reservation.behaviors.history = true;
      etapes(p, 'gerer-salles', 2)[1].expect.changes = { last: [{ kind: 'updated', values: { motif: { after: 'x' } } }] };
    }, 'reference-inconnue', G, '/scenarios/2/steps/1/expect/changes/last/0/values/motif'],
    ['modèle de notification attendu inconnu', (p) => { etapes(p, 'gerer-salles', 2)[3].expect.notified[1].template = 'salle-prete'; },
      'notification-inconnue', G, '/scenarios/2/steps/3/expect/notified/1/template'],
    ['instance attendue dans une liste, inconnue', (p) => { etapes(p, 'gerer-salles', 0)[3].expect.contains.push('bambou'); },
      'instance-inconnue', G, '/scenarios/0/steps/3/expect/contains/2'],
    ['événement simulé avec un champ hors charge utile', (p) => { nouvelleEtape(p, { emit: 'ReservationValidee', with: { lieu: 'Baobab' } }); },
      'reference-inconnue', G, '/scenarios/0/steps/10/with/lieu'],
  ]);
});

describe('complétude', () => {
  deroulerCas([
    ['partie à implémenter qu\'aucun scénario ne vérifie', (p) => { scenarios(p, 'reserver-salle')[9].covers = undefined; },
      'a-implementer-sans-scenario', ABONNEMENTS('reserver-salle'), '/subscriptions/0/reaction', 'avertissement'],
    ['droit de lire le journal d\'une entité que rien ne suit', (p) => { res(p).roles.roles.gestionnaire.entities.Salle = { access: 'write', history: true }; },
      'journal-sans-effet', ROLES, '/roles/gestionnaire/entities/Salle/history', 'avertissement'],
    ['rôle du module inclus dans aucun rôle applicatif', (p) => { p.app.roles.directeur.includes = ['reservations:demandeur']; },
      'role-inatteignable', ROLES, '/roles/directeur', 'avertissement'],
  ]);
});
