// Validateur global. Chaque cas part de l'exemple de référence gestion-salles (avec le catalogue
// d'exemple), y introduit une seule incohérence et vérifie qu'elle produit exactement l'anomalie attendue.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet, validerProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const EXEMPLE = join(racine, 'examples/gestion-salles');
const CATALOGUE = join(racine, 'examples/catalogue');
const DOMAINE = 'modules/reservations/domain.json';
const MODULE = 'modules/reservations/module.json';
const RH = '../catalogue/rh-socle/module.json';
const ROLES = 'modules/reservations/roles.json';
const FEATURE = (nom) => `modules/reservations/features/${nom}/feature.json`;
const ECRAN = (feature, id) => `modules/reservations/features/${feature}/screens/${id}.json`;
const WORKFLOW = 'modules/reservations/features/reserver-salle/workflow.json';
const REGLES = 'modules/reservations/features/reserver-salle/rules.json';
const EVENEMENTS = 'modules/reservations/events.json';
const ABONNEMENTS = (feature) => `modules/reservations/features/${feature}/subscriptions.json`;

const reference = await chargerProjet(EXEMPLE, { catalogue: CATALOGUE });
const sansCatalogue = await chargerProjet(EXEMPLE);

// Raccourcis vers les métadonnées d'un projet chargé.
const res = (p) => p.modules.get('reservations');
const dom = (p) => res(p).domain.entities;
const mod = (p) => res(p).module;
const roles = (p) => res(p).roles.roles;
const feat = (p, nom) => res(p).features.get(nom).document;
const ecran = (p, feature, id) => res(p).features.get(feature).screens.get(id).document;
const wf = (p) => res(p).features.get('reserver-salle').elements.get('workflow.json').document;
const regles = (p) => res(p).features.get('reserver-salle').rules.document.rules;
const evenements = (p) => res(p).events.events;
const abonnements = (p, feature) => res(p).features.get(feature).subscriptions.document.subscriptions;

function verifier(base, mutation) {
  const projet = structuredClone(base);
  mutation(projet);
  return verifierProjet(projet);
}

/** Vérifie que l'unique anomalie de la gravité attendue est celle décrite. */
function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual(
    { code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin },
    { code, fichier, chemin },
    formaterAnomalies(anomalies),
  );
}

describe('exemple de référence', () => {
  test('valide sans aucune anomalie avec le catalogue', () => {
    const r = verifierProjet(reference);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    assert.equal(r.valide, true);
  });

  test('valide sans le catalogue, avec un avertissement', () => {
    const r = verifierProjet(sansCatalogue);
    assert.equal(r.valide, true);
    attendre(r, { code: 'catalogue-non-verifie', fichier: 'app.json', chemin: '/modules/catalog', gravite: 'avertissement' });
  });
});

describe('domaine', () => {
  const cas = [
    ['attribut d\'affichage inconnu', (p) => { dom(p).Salle.display = 'intitule'; },
      'reference-inconnue', '/entities/Salle/display'],
    ['énumération inconnue', (p) => { dom(p).Reservation.attributes.statut.enum = 'Statut'; },
      'reference-inconnue', '/entities/Reservation/attributes/statut/enum'],
    ['valeur par défaut hors énumération', (p) => { dom(p).Reservation.attributes.statut.default = 'ARCHIVEE'; },
      'valeur-hors-enumeration', '/entities/Reservation/attributes/statut/default'],
    ['référence vers une entité qui n\'est pas une liste de référence', (p) => { dom(p).Salle.attributes.type.reference = 'Reservation'; },
      'pas-une-liste-de-reference', '/entities/Salle/attributes/type/reference'],
    ['cible de relation inconnue', (p) => { dom(p).Reservation.relations.salle.target = 'Local'; },
      'reference-inconnue', '/entities/Reservation/relations/salle/target'],
    ['relation inverse inexistante', (p) => { dom(p).Salle.relations.reservations.inverse = 'lieu'; },
      'reference-inconnue', '/entities/Salle/relations/reservations/inverse'],
    ['relation inverse qui pointe ailleurs', (p) => {
      dom(p).TypeSalle.relations = { salles: { kind: 'oneToMany', target: 'Salle', inverse: 'reservations' } };
    }, 'inverse-incoherente', '/entities/TypeSalle/relations/salles/inverse'],
    ['inverse vers l\'entité d\'un autre module', (p) => { dom(p).Reservation.relations.demandeur.inverse = 'reservations'; },
      'inverse-inter-modules', '/entities/Reservation/relations/demandeur/inverse'],
    ['attribut et relation de même nom', (p) => { dom(p).Reservation.attributes.salle = { type: 'text' }; },
      'nom-en-double', '/entities/Reservation/relations/salle'],
    ['contrainte sur un attribut inconnu', (p) => { dom(p).Reservation.constraints[0].than = 'commencement'; },
      'reference-inconnue', '/entities/Reservation/constraints/0/than'],
    ['cloisonnement sur un membre inconnu', (p) => { dom(p).Salle.behaviors = { dataScope: 'agence' }; },
      'reference-inconnue', '/entities/Salle/behaviors/dataScope'],
    ['cloisonnement sans la capacité organization', (p) => { dom(p).Salle.behaviors = { dataScope: 'type' }; },
      'capacite-non-activee', '/entities/Salle/behaviors/dataScope'],
    ['opérateur hors bibliothèque', (p) => {
      dom(p).Reservation.attributes.duree.computed.expr = { heuresEntre: [{ var: 'debut' }, { var: 'fin' }] };
    }, 'operateur-inconnu', '/entities/Reservation/attributes/duree/computed/expr'],
    ['opérateur de la plateforme avec une mauvaise arité', (p) => {
      dom(p).Reservation.attributes.duree.computed.expr = { hoursBetween: [{ var: 'debut' }] };
    }, 'arite-operateur', '/entities/Reservation/attributes/duree/computed/expr'],
    ['variable inconnue dans un calcul', (p) => {
      dom(p).Reservation.attributes.duree.computed.expr = { hoursBetween: [{ var: 'debut' }, { var: 'arrivee' }] };
    }, 'reference-inconnue', '/entities/Reservation/attributes/duree/computed/expr/hoursBetween/1/var'],
    ['variable inconnue dans une condition requiredIf', (p) => {
      dom(p).Reservation.constraints[1].when = { '==': [{ var: 'etat' }, 'REJETEE'] };
    }, 'reference-inconnue', '/entities/Reservation/constraints/1/when/==/0/var'],
    ['valeur d\'une condition requiredIf qui n\'est pas un code de la liste (un libellé)', (p) => {
      dom(p).Reservation.constraints[1].when = { '==': [{ var: 'statut' }, 'Rejetée'] };
    }, 'valeur-de-liste-inconnue', '/entities/Reservation/constraints/1/when/==/1'],
    ['entité d\'un module sans dépendance déclarée', (p) => { dom(p).Reservation.relations.demandeur.target = 'paie:Agent'; },
      'dependance-non-declaree', '/entities/Reservation/relations/demandeur/target'],
    ['entité non exportée par le module cible', (p) => { dom(p).Reservation.relations.demandeur.target = 'rh-socle:Poste'; },
      'entite-non-exportee', '/entities/Reservation/relations/demandeur/target'],
  ];
  for (const [nom, mutation, code, chemin] of cas) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier: DOMAINE, chemin }));
  }

  test('entité exportée mais absente de uses : avertissement', () => {
    const r = verifier(reference, (p) => { dom(p).Reservation.relations.service = { kind: 'manyToOne', target: 'rh-socle:Structure' }; });
    assert.equal(r.valide, true);
    attendre(r, { code: 'absent-de-uses', fichier: DOMAINE, chemin: '/entities/Reservation/relations/service/target', gravite: 'avertissement' });
  });

  test('attribut d\'affichage relation : avertissement', () => {
    const r = verifier(reference, (p) => { dom(p).Reservation.display = 'salle'; });
    assert.equal(r.valide, true);
    attendre(r, { code: 'affichage-non-servi', fichier: DOMAINE, chemin: '/entities/Reservation/display', gravite: 'avertissement' });
  });

  test('attribut d\'affichage fichier : avertissement', () => {
    const r = verifier(reference, (p) => { dom(p).Salle.display = 'photo'; });
    assert.equal(r.valide, true);
    attendre(r, { code: 'affichage-non-servi', fichier: DOMAINE, chemin: '/entities/Salle/display', gravite: 'avertissement' });
  });

  test('attribut d\'affichage calculé : servi par les cibles, sans avertissement', () => {
    const r = verifier(reference, (p) => { dom(p).Reservation.display = 'duree'; });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('les variables des opérateurs de liste ne sont pas confondues avec les attributs', () => {
    const r = verifier(reference, (p) => {
      dom(p).Reservation.constraints.push({ rule: 'expr', expr: { all: [{ var: 'demandeur' }, { var: 'actif' }] }, message: 'test' });
    });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });
});

describe('descripteur de module', () => {
  const cas = [
    ['entité exportée inexistante', (p) => { mod(p).exports.entities.Equipement = 'read'; },
      'reference-inconnue', MODULE, '/exports/entities/Equipement'],
    ['énumération exportée inexistante', (p) => { mod(p).exports.enums = ['Statut']; },
      'reference-inconnue', MODULE, '/exports/enums/0'],
    ['point d\'extension sur une entité inconnue', (p) => { mod(p).extensionPoints['entities.Local.attributes'] = 'add'; },
      'reference-inconnue', MODULE, '/extensionPoints/entities.Local.attributes'],
    ['élément utilisé non exporté par la dépendance', (p) => { mod(p).dependsOn[0].uses.push('rules.chefDe'); },
      'element-non-exporte', MODULE, '/dependsOn/0/uses/3'],
    ['type d\'élément non fourni par la dépendance', (p) => { mod(p).dependsOn[1].uses = ['elementTypes.planning']; },
      'element-non-exporte', MODULE, '/dependsOn/1/uses/0'],
    ['dépendance absente du manifeste', (p) => { mod(p).dependsOn.push({ module: 'paie' }); },
      'dependance-absente-du-manifeste', MODULE, '/dependsOn/2/module'],
    ['dépendance sur soi-même', (p) => { mod(p).dependsOn.push({ module: 'reservations' }); },
      'dependance-sur-soi', MODULE, '/dependsOn/2/module'],
    ['version de dépendance non respectée par le catalogue', (p) => { mod(p).dependsOn[0].version = '^2.0'; },
      'version-incompatible', MODULE, '/dependsOn/0/version'],
    ['module du catalogue sans version de dépendance', (p) => {
      p.modules.get('rh-socle').module.dependsOn = [{ module: 'business-lifecycle' }];
    }, 'version-dependance-obligatoire', RH, '/dependsOn/0'],
    ['cycle entre modules', (p) => {
      p.modules.get('rh-socle').module.dependsOn = [{ module: 'reservations', version: '^0.1' }];
    }, 'cycle-dependances', RH, '/dependsOn'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of cas) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier, chemin }));
  }

  test('sans catalogue, version de dépendance comparée à la contrainte du manifeste', () => {
    attendre(verifier(sansCatalogue, (p) => { mod(p).dependsOn[0].version = '^2.0'; }),
      { code: 'version-incompatible', fichier: MODULE, chemin: '/dependsOn/0/version' });
    const compatible = verifier(sansCatalogue, (p) => { mod(p).dependsOn[0].version = '~1.4'; });
    assert.equal(compatible.valide, true, formaterAnomalies(compatible.anomalies));
  });
});

describe('manifeste', () => {
  const cas = [
    ['version du catalogue hors contrainte', (p) => { p.app.modules.catalog[0].version = '^1.8'; },
      'version-incompatible', '/modules/catalog/0/version'],
    ['module local aussi déclaré au catalogue', (p) => { p.app.modules.catalog.push({ name: 'reservations', version: '^0.1' }); },
      'module-en-double', '/modules/catalog/2'],
    ['rôle non exporté par le module', (p) => { p.app.roles.agent.includes = ['reservations:visiteur']; },
      'role-non-exporte', '/roles/agent/includes/0'],
    ['rôle d\'un module inconnu', (p) => { p.app.roles.agent.includes = ['paie:lecteur']; },
      'module-inconnu', '/roles/agent/includes/0'],
    ['menu reprenant un module inconnu', (p) => { p.app.menu[0].from = 'planning'; },
      'module-inconnu', '/menu/0/from'],
    ['entrée de menu d\'un module inconnu', (p) => { p.app.menu[1].items[1] = 'paie:bulletins'; },
      'module-inconnu', '/menu/1/items/1'],
    ['entrée de menu inconnue d\'un module local', (p) => { p.app.menu[1].items[0] = 'reservations:equipements'; },
      'entree-menu-inconnue', '/menu/1/items/0'],
    ['entrée de menu inconnue d\'un module du catalogue', (p) => { p.app.menu[1].items[1] = 'rh-socle:organigramme'; },
      'entree-menu-inconnue', '/menu/1/items/1'],
    ['personnalisation hors point d\'extension', (p) => { p.app.customizations['rh-socle'].hide = ['screens.structures']; },
      'hors-point-extension', '/customizations/rh-socle/hide/0'],
    ['opération non prévue sur un point d\'extension', (p) => { p.app.customizations['rh-socle'] = { override: ['screens.agent-carriere'] }; },
      'hors-point-extension', '/customizations/rh-socle/override/0'],
    ['personnalisation d\'un module local', (p) => { p.app.customizations.reservations = { hide: ['screens.reservation-detail'] }; },
      'personnalisation-module-local', '/customizations/reservations'],
    ['personnalisation d\'un module inconnu', (p) => { p.app.customizations.paie = { hide: ['screens.bulletin'] }; },
      'module-inconnu', '/customizations/paie'],
  ];
  for (const [nom, mutation, code, chemin] of cas) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier: 'app.json', chemin }));
  }
});

describe('fonctionnalités', () => {
  const cas = [
    ['entrée de menu déclarée par deux fonctionnalités', (p) => { feat(p, 'gerer-salles').menu.push({ ...feat(p, 'gerer-salles').menu[0], id: 'mes-reservations' }); },
      'entree-menu-en-double', FEATURE('gerer-salles'), '/menu/2/id'],
    ['API déclarée par deux fonctionnalités', (p) => { feat(p, 'valider-reservation').api[0].id = 'creer-reservation'; },
      'api-en-double', FEATURE('valider-reservation'), '/api/0/id'],
    ['API sur une entité inconnue', (p) => { feat(p, 'reserver-salle').api[0].entity = 'Demande'; },
      'reference-inconnue', FEATURE('reserver-salle'), '/api/0/entity'],
    ['API exposant un champ inconnu', (p) => { feat(p, 'reserver-salle').api[0].fields.push('etage'); },
      'reference-inconnue', FEATURE('reserver-salle'), '/api/0/fields/5'],
    ['API exportée déclarée par aucune fonctionnalité', (p) => { mod(p).exports.api = ['planning']; },
      'reference-inconnue', MODULE, '/exports/api/0'],
    ['point d\'extension sur une fonctionnalité inconnue', (p) => { mod(p).extensionPoints['features.archiver'] = 'hide'; },
      'reference-inconnue', MODULE, '/extensionPoints/features.archiver'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of cas) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier, chemin }));
  }
});

describe('rôles', () => {
  const cas = [
    ['fonctionnalité inconnue', (p) => { roles(p).demandeur.features.push('annuler-reservation'); },
      'reference-inconnue', ROLES, '/roles/demandeur/features/1'],
    ['entité inconnue', (p) => { roles(p).demandeur.entities.Equipement = 'read'; },
      'reference-inconnue', ROLES, '/roles/demandeur/entities/Equipement'],
    ['attribut inconnu', (p) => { roles(p).demandeur.entities.Reservation.attributes = { etat: 'read' }; },
      'reference-inconnue', ROLES, '/roles/demandeur/entities/Reservation/attributes/etat'],
    ['droit sur un attribut supérieur à celui de l\'entité', (p) => {
      roles(p).gestionnaire.entities.Salle = { access: 'read', attributes: { nom: 'write' } };
    }, 'droit-attribut-incoherent', ROLES, '/roles/gestionnaire/entities/Salle/attributes/nom'],
    ['filtre avec un opérateur hors bibliothèque', (p) => {
      roles(p).demandeur.entities.Reservation.filter = { rule: 'expr', expr: { estMoi: [{ var: 'demandeur' }] } };
    }, 'operateur-inconnu', ROLES, '/roles/demandeur/entities/Reservation/filter/expr'],
    ['rôle exporté non déclaré dans roles.json', (p) => { mod(p).exports.roles.push('observateur'); },
      'role-non-declare', MODULE, '/exports/roles/3'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of cas) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier, chemin }));
  }

  test('rôles exportés sans roles.json', () => {
    const r = verifier(reference, (p) => { res(p).roles = null; res(p).rolesPresents = false; });
    assert.deepEqual(
      r.anomalies.filter((a) => a.code === 'role-non-declare').map((a) => [a.code, a.fichier, a.chemin]),
      [['role-non-declare', MODULE, '/exports/roles/0'], ['role-non-declare', MODULE, '/exports/roles/1'], ['role-non-declare', MODULE, '/exports/roles/2']],
      formaterAnomalies(r.anomalies),
    );
  });

  test('fonctionnalité accordée à aucun rôle : avertissement', () => {
    const r = verifier(reference, (p) => { roles(p).gestionnaire.features = ['reserver-salle', 'valider-reservation']; });
    assert.equal(r.valide, true);
    attendre(r, { code: 'fonctionnalite-sans-role', fichier: MODULE, chemin: '/features/2', gravite: 'avertissement' });
  });
});

describe('écrans', () => {
  const detail = (p) => ecran(p, 'reserver-salle', 'reservation-detail');

  test('un champ peut porter une condition d\'affichage, comme tout composant', () => {
    const premier = (p) => detail(p).content[1].tabs.content[1].tab.content[0].field;
    const r = verifier(reference, (p) => { premier(p).when = 'capaciteMax'; });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    assert.deepEqual(verifier(reference, (p) => { premier(p).when = 'absente'; }).anomalies.map((x) => x.code), ['regle-inconnue']);
  });
  const validation = (p) => ecran(p, 'valider-reservation', 'reservation-validation');
  const colonnesValidation = (p) => validation(p).content[1].columns.content[0].table.bind;
  const DETAIL = ECRAN('reserver-salle', 'reservation-detail');
  const VALIDATION = ECRAN('valider-reservation', 'reservation-validation');
  const TABLE_VALIDATION = '/content/1/columns/content/0/table/bind';

  const erreurs = [
    ['écran d\'une entrée de menu introuvable', (p) => { feat(p, 'gerer-salles').menu[0].screen = 'salles-liste'; },
      'ecran-introuvable', FEATURE('gerer-salles'), '/menu/0/screen'],
    ['point d\'extension sur un écran inconnu', (p) => { mod(p).extensionPoints['screens.planning'] = 'hide'; },
      'reference-inconnue', MODULE, '/extensionPoints/screens.planning'],
    ['entité de l\'écran inconnue', (p) => { ecran(p, 'gerer-salles', 'salle-list').entity = 'Local'; },
      'reference-inconnue', ECRAN('gerer-salles', 'salle-list'), '/entity'],
    ['bind vers un attribut inconnu', (p) => { detail(p).content[1].tabs.content[0].tab.content[0].field.bind = 'intitule'; },
      'reference-inconnue', DETAIL, '/content/1/tabs/content/0/tab/content/0/field/bind'],
    ['colonne de tableau inconnue', (p) => { ecran(p, 'reserver-salle', 'reservation-list').content[1].table.bind[4] = 'etat'; },
      'reference-inconnue', ECRAN('reserver-salle', 'reservation-list'), '/content/1/table/bind/4'],
    ['chemin vers un attribut inconnu de l\'entité liée', (p) => { colonnesValidation(p)[1] = 'salle.etage'; },
      'reference-inconnue', VALIDATION, `${TABLE_VALIDATION}/1`],
    ['chemin qui traverse un attribut', (p) => { colonnesValidation(p)[0] = 'objet.longueur'; },
      'reference-inconnue', VALIDATION, `${TABLE_VALIDATION}/0`],
    ['chemin vers un attribut inconnu d\'une entité d\'un autre module', (p) => { colonnesValidation(p)[3] = 'demandeur.telephone'; },
      'reference-inconnue', VALIDATION, `${TABLE_VALIDATION}/3`],
    ['plusieurs bind sur un champ', (p) => { detail(p).content[1].tabs.content[1].tab.content[0].field.bind = ['debut', 'fin']; },
      'bind-multiple', DETAIL, '/content/1/tabs/content/1/tab/content/0/field/bind'],
    ['bind dans un écran sans entité', (p) => {
      const e = ecran(p, 'gerer-salles', 'type-salle-list');
      e.template = 'dashboard';
      delete e.entity;
    }, 'bind-sans-entite', ECRAN('gerer-salles', 'type-salle-list'), '/content/1/table/bind'],
    ['composant inconnu', (p) => { ecran(p, 'gerer-salles', 'salle-list').content.push({ grille: {} }); },
      'composant-inconnu', ECRAN('gerer-salles', 'salle-list'), '/content/2/grille'],
    ['rôle d\'un composant non déclaré', (p) => { detail(p).content[2].row.content[2].button.roles = ['auditeur']; },
      'reference-inconnue', DETAIL, '/content/2/row/content/2/button/roles/0'],
    ['écran déclaré dans deux fonctionnalités', (p) => {
      const copie = structuredClone(res(p).features.get('reserver-salle').screens.get('reservation-list'));
      copie.fichier = ECRAN('valider-reservation', 'reservation-list');
      res(p).features.get('valider-reservation').screens.set('reservation-list', copie);
    }, 'ecran-en-double', ECRAN('valider-reservation', 'reservation-list'), '/id'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of erreurs) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier, chemin }));
  }

  const avertissements = [
    ['composant de projet', (p) => { ecran(p, 'gerer-salles', 'salle-list').content.push({ 'app-planning': {} }); },
      'composant-de-projet', ECRAN('gerer-salles', 'salle-list'), '/content/2/app-planning'],
    ['attribut inconnu d\'un composant wf', (p) => { ecran(p, 'gerer-salles', 'salle-list').content[1].table.sortable = true; },
      'attribut-inconnu', ECRAN('gerer-salles', 'salle-list'), '/content/1/table/sortable'],
    ['slot inconnu d\'un composant wf', (p) => { validation(p).content[1].columns.content[1].card.slots.header = ['Titre']; },
      'attribut-inconnu', VALIDATION, '/content/1/columns/content/1/card/slots/header'],
    ['attribut non prévu pour field', (p) => { detail(p).content[1].tabs.content[1].tab.content[0].field.type = 'number'; },
      'attribut-inconnu', DETAIL, '/content/1/tabs/content/1/tab/content/0/field/type'],
    ['icône inconnue de wf sur un bouton', (p) => { detail(p).content[2].row.content[2].button.icon = 'fusee'; },
      'icone-inconnue', DETAIL, '/content/2/row/content/2/button/icon'],
    ['icône inconnue de wf dans un composant icon', (p) => { ecran(p, 'gerer-salles', 'salle-list').content.push({ icon: { name: 'fusee' } }); },
      'icone-inconnue', ECRAN('gerer-salles', 'salle-list'), '/content/2/icon/name'],
    ['icône inconnue de wf dans une entrée de menu', (p) => { feat(p, 'gerer-salles').menu[0].icon = 'fusee'; },
      'icone-inconnue', FEATURE('gerer-salles'), '/menu/0/icon'],
    ['icône inconnue de wf dans un groupe du menu de l\'application', (p) => { p.app.menu[0].icon = 'fusee'; },
      'icone-inconnue', 'app.json', '/menu/0/icon'],
    ['rôle sans accès à la fonctionnalité de l\'écran', (p) => {
      validation(p).content[1].columns.content[1].card.slots.footer[0].button.roles = ['demandeur'];
    }, 'role-sans-acces', VALIDATION, '/content/1/columns/content/1/card/slots/footer/0/button/roles/0'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of avertissements) {
    test(`${nom} : avertissement`, () => {
      const r = verifier(reference, mutation);
      assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
      attendre(r, { code, fichier, chemin, gravite: 'avertissement' });
    });
  }
});

describe('workflow (type d\'élément fourni par business-lifecycle)', () => {
  const circuit = (p) => wf(p).approvals['circuit-validation'];
  // Étapes nommées (business-lifecycle 2.3.0) : un second workflow de la même entité qui déclare le même circuit.
  const second = (nomme) => (p) => {
    const F = 'modules/reservations/features/valider-reservation';
    res(p).features.get('valider-reservation').elements.set('confirmation.json', {
      fichier: `${F}/confirmation.json`,
      document: {
        type: 'workflow', label: 'Confirmation', entity: 'Reservation', stateField: 'statut', initial: 'BROUILLON', final: ['REJETEE', 'ANNULEE'],
        transitions: [{ id: 'confirmer', label: 'Confirmer', from: 'SOUMISE', to: 'VALIDEE', approval: 'circuit-validation' }],
        approvals: { 'circuit-validation': { label: 'Confirmation', steps: [{ ...(nomme ? { name: 'chef' } : {}), label: 'Chef', approver: { role: 'gestionnaire' } }] } },
      },
    });
  };
  test('même circuit dans deux workflows d\'une entité, étapes nommées : etape-ambigue', () => {
    attendre(verifier(reference, second(true)), { code: 'etape-ambigue', fichier: 'modules/reservations/features/valider-reservation/confirmation.json', chemin: '/approvals/circuit-validation' });
  });
  test('même circuit dans deux workflows d\'une entité, sans nom d\'étape : pas d\'ambiguïté à signaler', () => {
    const r = verifier(reference, second(false));
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
  });
  test('des étapes nommées et distinctes dans un circuit : valide', () => {
    const r = verifier(reference, (p) => { ['chef', 'gestionnaire', 'directeur'].forEach((n, i) => { circuit(p).steps[i].name = n; }); });
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
  });
  const erreurs = [
    ['élément sans type', (p) => { delete wf(p).type; }, 'type-element-manquant', WORKFLOW, '/type'],
    ['type fourni par aucune dépendance', (p) => { wf(p).type = 'planning'; }, 'type-element-inconnu', WORKFLOW, '/type'],
    ['type fourni par deux dépendances', (p) => {
      const rh = p.modules.get('rh-socle');
      rh.module.elementTypes = { workflow: p.modules.get('business-lifecycle').module.elementTypes.workflow };
      rh.types = { workflow: p.modules.get('business-lifecycle').types.workflow };
    }, 'type-element-ambigu', WORKFLOW, '/type'],
    ['élément invalide selon le schéma du type', (p) => { wf(p).initial = 'brouillon'; }, 'schema', WORKFLOW, '/initial'],
    ['entité inconnue', (p) => { wf(p).entity = 'Demande'; }, 'reference-inconnue', WORKFLOW, '/entity'],
    ['attribut d\'état inconnu', (p) => { wf(p).stateField = 'etat'; }, 'reference-inconnue', WORKFLOW, '/stateField'],
    ['attribut d\'état qui n\'est pas une énumération', (p) => { wf(p).stateField = 'objet'; }, 'champ-etat-invalide', WORKFLOW, '/stateField'],
    ['état inconnu', (p) => { wf(p).transitions[0].to = 'ENVOYEE'; }, 'etat-inconnu', WORKFLOW, '/transitions/0/to'],
    ['transition depuis un état final', (p) => { wf(p).transitions.push({ id: 'rouvrir', from: 'REJETEE', to: 'BROUILLON' }); },
      'transition-depuis-etat-final', WORKFLOW, '/transitions/4/from'],
    ['transition déclarée deux fois', (p) => { wf(p).transitions.push({ id: 'soumettre', from: 'SOUMISE', to: 'BROUILLON' }); },
      'transition-en-double', WORKFLOW, '/transitions/4/id'],
    ['rôle de transition non déclaré', (p) => { wf(p).transitions[0].roles = ['agent']; },
      'reference-inconnue', WORKFLOW, '/transitions/0/roles/0'],
    ['condition avec un opérateur hors bibliothèque', (p) => { wf(p).transitions[0].when = { estComplet: [] }; },
      'operateur-inconnu', WORKFLOW, '/transitions/0/when'],
    ['attribut requis inconnu', (p) => { wf(p).transitions[2].requires = ['motif']; },
      'reference-inconnue', WORKFLOW, '/transitions/2/requires/0'],
    ['circuit d\'approbation non déclaré', (p) => { wf(p).transitions[1].approval = 'circuit-direction'; },
      'reference-inconnue', WORKFLOW, '/transitions/1/approval'],
    ['variable inconnue dans une étape conditionnelle', (p) => { circuit(p).steps[1].when = { '>': [{ var: 'invites' }, 50] }; },
      'reference-inconnue', WORKFLOW, '/approvals/circuit-validation/steps/1/when/>/0/var'],
    ['nom d\'étape répété dans un circuit (business-lifecycle 2.3.0)', (p) => { circuit(p).steps[0].name = 'chef'; circuit(p).steps[2].name = 'chef'; },
      'etape-en-double', WORKFLOW, '/approvals/circuit-validation/steps/2/name'],
    ['nom d\'étape qui n\'est pas un identifiant', (p) => { circuit(p).steps[0].name = 'Chef de service'; },
      'schema', WORKFLOW, '/approvals/circuit-validation/steps/0/name'],
    ['règle d\'approbateur non exportée', (p) => { circuit(p).steps[0].approver.rule = 'rh-socle:chefDe'; },
      'regle-non-exportee', WORKFLOW, '/approvals/circuit-validation/steps/0/approver/rule'],
    ['règle d\'un module dont on ne dépend pas', (p) => { circuit(p).steps[0].approver.rule = 'paie:responsable'; },
      'dependance-non-declaree', WORKFLOW, '/approvals/circuit-validation/steps/0/approver/rule'],
    ['rôle destinataire d\'une notification non déclaré', (p) => { wf(p).transitions[1].onComplete[0].notify.to = { role: 'logistique' }; },
      'reference-inconnue', WORKFLOW, '/transitions/1/onComplete/0/notify/to/role'],
    ['mise à jour d\'un attribut inconnu', (p) => { wf(p).transitions[1].onComplete.push({ set: { field: 'valideLe', value: { now: [] } } }); },
      'reference-inconnue', WORKFLOW, '/transitions/1/onComplete/2/set/field'],
    ['bouton citant une transition inconnue', (p) => {
      ecran(p, 'reserver-salle', 'reservation-detail').content[2].row.content[1].button.transition = 'envoyer';
    }, 'transition-inconnue', ECRAN('reserver-salle', 'reservation-detail'), '/content/2/row/content/1/button/transition'],
    ['bouton citant une transition d\'une autre entité', (p) => {
      ecran(p, 'gerer-salles', 'salle-list').content[0].heading.content.push({ button: { content: 'Valider', transition: 'valider' } });
    }, 'transition-inconnue', ECRAN('gerer-salles', 'salle-list'), '/content/0/heading/content/2/button/transition'],
    ['API citant une transition inconnue', (p) => { feat(p, 'reserver-salle').api[1].transition = 'envoyer'; },
      'transition-inconnue', FEATURE('reserver-salle'), '/api/1/transition'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of erreurs) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier, chemin }));
  }

  test('transitions déclarées par deux workflows', () => {
    const r = verifier(reference, (p) => {
      const copie = structuredClone(res(p).features.get('reserver-salle').elements.get('workflow.json'));
      copie.fichier = 'modules/reservations/features/valider-reservation/workflow.json';
      res(p).features.get('valider-reservation').elements.set('workflow.json', copie);
    });
    const erreursObtenues = r.anomalies.filter((a) => a.gravite === 'erreur');
    assert.deepEqual(erreursObtenues.map((a) => a.code), ['transition-en-double', 'transition-en-double', 'transition-en-double', 'transition-en-double'], formaterAnomalies(r.anomalies));
  });

  test('sans catalogue, le workflow et les transitions ne sont pas vérifiés', () => {
    const r = verifier(sansCatalogue, (p) => { wf(p).initial = 'brouillon'; feat(p, 'reserver-salle').api[1].transition = 'envoyer'; });
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
  });

  const avertissements = [
    ['état inatteignable', (p) => { res(p).domain.enums.StatutReservation.values.push({ code: 'REPORTEE', label: 'Reportée' }); },
      'etat-inatteignable', '/stateField'],
    ['état non final sans issue', (p) => { wf(p).final = ['ANNULEE']; }, 'etat-sans-issue', '/stateField'],
    ['état initial différent de la valeur par défaut', (p) => { dom(p).Reservation.attributes.statut.default = 'SOUMISE'; },
      'etat-initial-incoherent', '/initial'],
    ['circuit d\'approbation inutilisé', (p) => { wf(p).approvals.autre = { steps: [{ label: 'Directeur', approver: { role: 'directeur' } }] }; },
      'circuit-inutilise', '/approvals/autre'],
    ['type absent de uses', (p) => { mod(p).dependsOn[1].uses = mod(p).dependsOn[1].uses.filter((u) => u !== 'elementTypes.workflow'); }, 'absent-de-uses', '/type'],
  ];
  for (const [nom, mutation, code, chemin] of avertissements) {
    test(`${nom} : avertissement`, () => {
      const r = verifier(reference, mutation);
      assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
      attendre(r, { code, fichier: WORKFLOW, chemin, gravite: 'avertissement' });
    });
  }
});

describe('règles de gestion', () => {
  const FILTRE = '/roles/demandeur/entities/Reservation/filter';
  const filtre = (p) => roles(p).demandeur.entities.Reservation;
  const erreurs = [
    ['point d\'extension sur une règle inconnue', (p) => { mod(p).extensionPoints['rules.dureeMax'] = 'override'; },
      'reference-inconnue', MODULE, '/extensionPoints/rules.dureeMax'],
    ['règle exportée inexistante', (p) => { mod(p).exports.rules = ['dureeMax']; },
      'reference-inconnue', MODULE, '/exports/rules/0'],
    ['entité de la règle inconnue', (p) => { regles(p).capaciteMax.entity = 'Demande'; },
      'reference-inconnue', REGLES, '/rules/capaciteMax/entity'],
    ['variable inconnue dans l\'expression d\'une règle', (p) => {
      regles(p).capaciteMax.expr = { '<=': [{ var: 'invites' }, { var: 'salle.capacite' }] };
    }, 'reference-inconnue', REGLES, '/rules/capaciteMax/expr/<=/0/var'],
    ['variable qui traverse une relation vers un attribut inconnu', (p) => {
      regles(p).capaciteMax.expr = { '<=': [{ var: 'participants' }, { var: 'salle.places' }] };
    }, 'reference-inconnue', REGLES, '/rules/capaciteMax/expr/<=/1/var'],
    ['règle déclarée dans deux fonctionnalités', (p) => {
      res(p).features.get('valider-reservation').rules.document.rules.capaciteMax = { usage: 'condition', toImplement: true, description: 'Doublon' };
    }, 'regle-en-double', 'modules/reservations/features/valider-reservation/rules.json', '/rules/capaciteMax'],
    ['règles qui s\'appellent en boucle', (p) => {
      regles(p).capaciteMax.expr = { rule: 'salleAssez' };
      regles(p).salleAssez = { usage: 'condition', entity: 'Reservation', expr: { rule: 'capaciteMax' } };
    }, 'cycle-regles', REGLES, '/rules/capaciteMax'],
    ['paramètre inconnu', (p) => { regles(p).chefDuDemandeur.with.de = { var: 'demandeur' }; },
      'parametre-inconnu', REGLES, '/rules/chefDuDemandeur/with/de'],
    ['paramètre obligatoire manquant', (p) => { delete regles(p).chefDuDemandeur.with; },
      'parametre-manquant', REGLES, '/rules/chefDuDemandeur/rule'],
    ['règle non exportée par la dépendance', (p) => { regles(p).chefDuDemandeur.rule = 'rh-socle:chefDe'; },
      'regle-non-exportee', REGLES, '/rules/chefDuDemandeur/rule'],
    ['appel d\'une règle inconnue dans une condition', (p) => { wf(p).transitions[0].when = { rule: 'capaciteMaximale' }; },
      'regle-inconnue', WORKFLOW, '/transitions/0/when'],
    ['règle d\'approbateur utilisée comme condition', (p) => { wf(p).transitions[0].when = { rule: 'chefDuDemandeur' }; },
      'usage-regle-incompatible', WORKFLOW, '/transitions/0/when'],
    ['condition utilisée comme approbateur', (p) => { wf(p).approvals['circuit-validation'].steps[0].approver.rule = 'capaciteMax'; },
      'usage-regle-incompatible', WORKFLOW, '/approvals/circuit-validation/steps/0/approver/rule'],
    ['règle d\'une autre entité', (p) => {
      regles(p).salleActive = { usage: 'condition', entity: 'Salle', expr: { '==': [{ var: 'active' }, true] } };
      wf(p).transitions[0].when = { rule: 'salleActive' };
    }, 'entite-regle-incompatible', WORKFLOW, '/transitions/0/when'],
    ['approbateur désigné par une règle d\'une autre entité (relecture de l\'étape 9 du chantier 13)', (p) => {
      regles(p).gestionnaireDeLaSalle = { usage: 'approver', entity: 'Salle', expr: { var: 'nom' } };
      wf(p).approvals['circuit-validation'].steps[0].approver.rule = 'gestionnaireDeLaSalle';
    }, 'entite-regle-incompatible', WORKFLOW, '/approvals/circuit-validation/steps/0/approver/rule'],
    ['filtre appelant une règle inconnue', (p) => { filtre(p).filter.rule = 'proprietaire'; },
      'regle-inconnue', ROLES, `${FILTRE}/rule`],
    ['filtre sans son paramètre obligatoire', (p) => { delete filtre(p).filter.field; },
      'parametre-manquant', ROLES, `${FILTRE}/rule`],
    ['filtre sur un champ inconnu (paramètre field)', (p) => { filtre(p).filter.field = 'auteur'; },
      'reference-inconnue', ROLES, `${FILTRE}/field`],
    ['filtre appelant une règle d\'approbateur', (p) => { filtre(p).filter = { rule: 'roleMembers', role: 'gestionnaire' }; },
      'usage-regle-incompatible', ROLES, `${FILTRE}/rule`],
  ];
  for (const [nom, mutation, code, fichier, chemin] of erreurs) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier, chemin }));
  }

  test('règle d\'une dépendance absente de uses : avertissement', () => {
    const r = verifier(reference, (p) => { mod(p).dependsOn[0].uses = mod(p).dependsOn[0].uses.filter((u) => u !== 'rules.managerOf'); });
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    attendre(r, { code: 'absent-de-uses', fichier: REGLES, chemin: '/rules/chefDuDemandeur/rule', gravite: 'avertissement' });
  });

  const inutilisees = [
    ['condition appelée nulle part', (p) => {
      regles(p).salleActive = { usage: 'condition', entity: 'Salle', expr: { '==': [{ var: 'active' }, true] } };
    }, '/rules/salleActive'],
    ['règle de validation sans entité appelée nulle part', (p) => {
      regles(p).avantVingtHeures = { usage: 'validation', params: { heure: { required: true } }, expr: { '<': [{ var: 'heure' }, 20] }, message: 'Trop tard' };
    }, '/rules/avantVingtHeures'],
  ];
  for (const [nom, mutation, chemin] of inutilisees) {
    test(`${nom} : avertissement`, () => {
      const r = verifier(reference, mutation);
      assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
      attendre(r, { code: 'regle-jamais-appliquee', fichier: REGLES, chemin, gravite: 'avertissement' });
    });
  }

  test('règle de validation portant sur une entité : appliquée d\'office, sans avertissement', () => {
    const r = verifier(reference, (p) => {
      regles(p).dureeRaisonnable = { usage: 'validation', entity: 'Reservation', expr: { '<=': [{ hoursBetween: [{ var: 'debut' }, { var: 'fin' }] }, 24] }, message: 'Une réservation tient sur une journée' };
    });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('règle exportée : peut servir ailleurs, sans avertissement', () => {
    const r = verifier(reference, (p) => {
      regles(p).salleActive = { usage: 'condition', entity: 'Salle', expr: { '==': [{ var: 'active' }, true] } };
      mod(p).exports.rules = ['salleActive'];
    });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('filtre appelant une règle exportée par une dépendance', () => {
    const r = verifier(reference, (p) => {
      filtre(p).filter = { rule: 'rh-socle:sameStructureAs', field: 'demandeur' };
      mod(p).dependsOn[0].uses.push('rules.sameStructureAs');
    });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });
});

describe('événements et abonnements', () => {
  const validee = (p) => evenements(p).ReservationValidee;
  const preparer = (p) => abonnements(p, 'gerer-salles')[0];
  const agentParti = (p) => abonnements(p, 'reserver-salle')[0];
  const PREPARER = ABONNEMENTS('gerer-salles');
  const erreurs = [
    ['événement exporté non déclaré', (p) => { mod(p).exports.events.push('SalleFermee'); },
      'reference-inconnue', MODULE, '/exports/events/1'],
    ['entité de l\'événement inconnue', (p) => { validee(p).entity = 'Demande'; },
      'reference-inconnue', EVENEMENTS, '/events/ReservationValidee/entity'],
    ['charge utile alimentée par un attribut inconnu', (p) => { validee(p).payload.salle.from = 'salle.etage'; },
      'reference-inconnue', EVENEMENTS, '/events/ReservationValidee/payload/salle/from'],
    ['cycle de vie sur un attribut inconnu', (p) => { validee(p).lifecycle = { on: 'updated', fields: ['etat'] }; },
      'reference-inconnue', EVENEMENTS, '/events/ReservationValidee/lifecycle/fields/0'],
    ['workflow émettant un événement inconnu', (p) => { wf(p).transitions[1].onComplete[1].emit = 'ReservationAcceptee'; },
      'evenement-inconnu', WORKFLOW, '/transitions/1/onComplete/1/emit'],
    ['workflow émettant l\'événement d\'une autre entité', (p) => {
      evenements(p).SalleFermee = { version: 1, entity: 'Salle', payload: { nom: { type: 'text', from: 'nom' } }, lifecycle: { on: 'deleted' } };
      wf(p).transitions[1].onComplete[1].emit = 'SalleFermee';
    }, 'entite-evenement-incoherente', WORKFLOW, '/transitions/1/onComplete/1/emit'],
    ['abonnement à un événement inconnu', (p) => { preparer(p).event = 'ReservationAcceptee'; },
      'evenement-inconnu', PREPARER, '/subscriptions/0/event'],
    ['abonnement à un événement non exporté par la dépendance', (p) => { agentParti(p).event = 'rh-socle:AgentMute'; },
      'evenement-non-exporte', ABONNEMENTS('reserver-salle'), '/subscriptions/0/event'],
    ['abonnement à un module dont on ne dépend pas', (p) => { agentParti(p).event = 'paie:BulletinEmis'; },
      'dependance-non-declaree', ABONNEMENTS('reserver-salle'), '/subscriptions/0/event'],
    ['condition sur un champ absent de la charge utile', (p) => { preparer(p).when = { '>': [{ var: 'invites' }, 20] }; },
      'reference-inconnue', PREPARER, '/subscriptions/0/when/>/0/var'],
    ['notification d\'un rôle non déclaré', (p) => { preparer(p).reaction.notify.to.role = 'logistique'; },
      'reference-inconnue', PREPARER, '/subscriptions/0/reaction/notify/to/role'],
    ['création d\'une entité inconnue', (p) => { preparer(p).reaction = { create: { entity: 'Intervention', set: { objet: { var: 'objet' } } } }; },
      'reference-inconnue', PREPARER, '/subscriptions/0/reaction/create/entity'],
    ['création avec un attribut inconnu', (p) => { preparer(p).reaction = { create: { entity: 'Salle', set: { etage: { var: 'salle' } } } }; },
      'reference-inconnue', PREPARER, '/subscriptions/0/reaction/create/set/etage'],
    ['appel d\'une API inconnue', (p) => { preparer(p).reaction = { callApi: 'preparer-salle' }; },
      'reference-inconnue', PREPARER, '/subscriptions/0/reaction/callApi'],
    ['abonnement déclaré deux fois', (p) => { abonnements(p, 'reserver-salle').push(structuredClone(preparer(p))); },
      'abonnement-en-double', PREPARER, '/subscriptions/0/id'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of erreurs) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier, chemin }));
  }

  const avertissements = [
    ['événement jamais émis', (p) => { wf(p).transitions[1].onComplete.pop(); },
      'evenement-jamais-emis', EVENEMENTS, '/events/ReservationValidee'],
    ['type de champ différent de l\'attribut source', (p) => { validee(p).payload.participants.type = 'text'; },
      'type-incoherent', EVENEMENTS, '/events/ReservationValidee/payload/participants/from'],
    ['événement écouté absent de uses', (p) => { mod(p).dependsOn[0].uses = mod(p).dependsOn[0].uses.filter((u) => u !== 'events.AgentParti'); },
      'absent-de-uses', ABONNEMENTS('reserver-salle'), '/subscriptions/0/event'],
  ];
  for (const [nom, mutation, code, fichier, chemin] of avertissements) {
    test(`${nom} : avertissement`, () => {
      const r = verifier(reference, mutation);
      assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
      attendre(r, { code, fichier, chemin, gravite: 'avertissement' });
    });
  }
});

describe('chargement depuis le disque', () => {
  /** Copie l'exemple et le catalogue dans un dossier temporaire, applique `preparer`, puis valide. */
  async function surCopie(preparer, { avecCatalogue = true } = {}) {
    const tmp = mkdtempSync(join(tmpdir(), 'defar-'));
    try {
      cpSync(EXEMPLE, join(tmp, 'gestion-salles'), { recursive: true });
      cpSync(CATALOGUE, join(tmp, 'catalogue'), { recursive: true });
      const projet = join(tmp, 'gestion-salles');
      const modifierJson = (fichier, f) => {
        const chemin = join(projet, fichier);
        const doc = JSON.parse(readFileSync(chemin, 'utf8'));
        f(doc);
        writeFileSync(chemin, JSON.stringify(doc));
      };
      preparer({ projet, catalogue: join(tmp, 'catalogue'), modifierJson });
      return await validerProjet(projet, avecCatalogue ? { catalogue: join(tmp, 'catalogue') } : {});
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  test('manifeste absent', async () => {
    attendre(await surCopie(({ projet }) => rmSync(join(projet, 'app.json'))),
      { code: 'fichier-introuvable', fichier: 'app.json', chemin: '' });
  });

  test('JSON illisible', async () => {
    attendre(await surCopie(({ projet }) => writeFileSync(join(projet, DOMAINE), '{ "entities": ')),
      { code: 'json-illisible', fichier: DOMAINE, chemin: '' });
  });

  test('module local déclaré mais absent', async () => {
    attendre(await surCopie(({ modifierJson }) => modifierJson('app.json', (a) => a.modules.local.push('facturation'))),
      { code: 'module-introuvable', fichier: 'app.json', chemin: '/modules/local/1' });
  });

  test('dossier de module non déclaré : avertissement', async () => {
    const r = await surCopie(({ projet }) => mkdirSync(join(projet, 'modules/archives')));
    assert.equal(r.valide, true);
    attendre(r, { code: 'module-non-declare', fichier: 'app.json', chemin: '/modules/local', gravite: 'avertissement' });
  });

  test('nom du module différent de son dossier', async () => {
    attendre(await surCopie(({ modifierJson }) => modifierJson(MODULE, (m) => { m.name = 'reservation'; })),
      { code: 'nom-module-incoherent', fichier: MODULE, chemin: '/name' });
  });

  test('module du catalogue introuvable', async () => {
    attendre(await surCopie(({ catalogue }) => rmSync(join(catalogue, 'business-lifecycle'), { recursive: true })),
      { code: 'module-catalogue-introuvable', fichier: 'app.json', chemin: '/modules/catalog/1' });
  });

  test('fonctionnalité déclarée mais absente', async () => {
    attendre(await surCopie(({ projet }) => rmSync(join(projet, 'modules/reservations/features/gerer-salles'), { recursive: true })),
      { code: 'fonctionnalite-introuvable', fichier: MODULE, chemin: '/features/2' });
  });

  test('nom de fonctionnalité différent de son dossier', async () => {
    attendre(await surCopie(({ modifierJson }) => modifierJson(FEATURE('gerer-salles'), (f) => { f.name = 'gestion-salles'; })),
      { code: 'nom-fonctionnalite-incoherent', fichier: FEATURE('gerer-salles'), chemin: '/name' });
  });

  test('dossier de fonctionnalité non déclaré : avertissement', async () => {
    const r = await surCopie(({ projet }) => mkdirSync(join(projet, 'modules/reservations/features/archiver')));
    assert.equal(r.valide, true);
    attendre(r, { code: 'fonctionnalite-non-declaree', fichier: MODULE, chemin: '/features', gravite: 'avertissement' });
  });

  const BL = '../catalogue/business-lifecycle/module.json';
  test('schéma d\'un type d\'élément introuvable', async () => {
    attendre(await surCopie(({ catalogue }) => rmSync(join(catalogue, 'business-lifecycle/schemas/workflow.schema.json'))),
      { code: 'type-element-invalide', fichier: BL, chemin: '/elementTypes/workflow/schema' });
  });

  test('validateur d\'un type d\'élément introuvable', async () => {
    attendre(await surCopie(({ catalogue }) => rmSync(join(catalogue, 'business-lifecycle/validators/workflow.js'))),
      { code: 'type-element-invalide', fichier: BL, chemin: '/elementTypes/workflow/validator' });
  });

  test('validateur d\'un type d\'élément qui échoue', async () => {
    attendre(await surCopie(({ catalogue }) => writeFileSync(join(catalogue, 'business-lifecycle/validators/workflow.js'),
      "export default () => { throw new Error('boum'); };\n")),
    { code: 'validateur-en-echec', fichier: WORKFLOW, chemin: '' });
  });

  test('id d\'écran différent du nom de son fichier', async () => {
    attendre(await surCopie(({ modifierJson }) => modifierJson(ECRAN('gerer-salles', 'salle-list'), (e) => { e.id = 'salles'; })),
      { code: 'nom-ecran-incoherent', fichier: ECRAN('gerer-salles', 'salle-list'), chemin: '/id' });
  });

  for (const [fichier, alterer] of [
    [ROLES, (d) => { d.roles.demandeur.entities.Salle = 'admin'; }],
    [ECRAN('reserver-salle', 'reservation-detail'), (d) => { d.template = 'kanban'; }],
    [FEATURE('reserver-salle'), (d) => { d.menu[0].screen = undefined; }],
  ]) {
    test(`${fichier} invalide : seules les erreurs de schéma sont signalées`, async () => {
      const r = await surCopie(({ modifierJson }) => modifierJson(fichier, alterer));
      assert.equal(r.valide, false);
      assert.ok(r.anomalies.length > 0 && r.anomalies.every((a) => a.code === 'schema' && a.fichier === fichier), formaterAnomalies(r.anomalies));
    });
  }

  test('un fichier invalide selon son schéma ne provoque pas d\'erreurs en cascade', async () => {
    const r = await surCopie(({ modifierJson }) => modifierJson(DOMAINE, (d) => { d.entities.Salle.attributes.nom.type = 'string'; }));
    assert.equal(r.valide, false);
    assert.ok(r.anomalies.length > 0);
    assert.ok(r.anomalies.every((a) => a.code === 'schema' && a.fichier === DOMAINE), formaterAnomalies(r.anomalies));
  });
});
