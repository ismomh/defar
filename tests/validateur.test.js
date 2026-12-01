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

const reference = chargerProjet(EXEMPLE, { catalogue: CATALOGUE });
const sansCatalogue = chargerProjet(EXEMPLE);

// Raccourcis vers les métadonnées d'un projet chargé.
const res = (p) => p.modules.get('reservations');
const dom = (p) => res(p).domain.entities;
const mod = (p) => res(p).module;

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
    ['valeur par défaut hors énumération', (p) => { dom(p).Reservation.attributes.statut.default = 'ANNULEE'; },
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
    ['entité d\'un module sans dépendance déclarée', (p) => { mod(p).dependsOn.shift(); },
      'dependance-non-declaree', '/entities/Reservation/relations/demandeur/target'],
    ['entité non exportée par le module cible', (p) => { dom(p).Reservation.relations.demandeur.target = 'rh-socle:Poste'; },
      'entite-non-exportee', '/entities/Reservation/relations/demandeur/target'],
  ];
  for (const [nom, mutation, code, chemin] of cas) {
    test(nom, () => attendre(verifier(reference, mutation), { code, fichier: DOMAINE, chemin }));
  }

  test('entité exportée mais absente de uses : avertissement', () => {
    const r = verifier(reference, (p) => { dom(p).Reservation.relations.demandeur.target = 'rh-socle:Structure'; });
    assert.equal(r.valide, true);
    attendre(r, { code: 'absent-de-uses', fichier: DOMAINE, chemin: '/entities/Reservation/relations/demandeur/target', gravite: 'avertissement' });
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
    ['entité exportée mais privée', (p) => { dom(p).Salle.visibility = 'private'; },
      'entite-exportee-privee', MODULE, '/exports/entities/Salle'],
    ['énumération exportée inexistante', (p) => { mod(p).exports.enums = ['Statut']; },
      'reference-inconnue', MODULE, '/exports/enums/0'],
    ['point d\'extension sur une entité inconnue', (p) => { mod(p).extensionPoints['entities.Local.attributes'] = 'add'; },
      'reference-inconnue', MODULE, '/extensionPoints/entities.Local.attributes'],
    ['élément utilisé non exporté par la dépendance', (p) => { mod(p).dependsOn[0].uses.push('rules.chefDe'); },
      'element-non-exporte', MODULE, '/dependsOn/0/uses/2'],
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
    ['version du catalogue hors contrainte', (p) => { p.app.modules.catalog[0].version = '^1.5'; },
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

describe('chargement depuis le disque', () => {
  /** Copie l'exemple et le catalogue dans un dossier temporaire, applique `preparer`, puis valide. */
  function surCopie(preparer, { avecCatalogue = true } = {}) {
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
      return validerProjet(projet, avecCatalogue ? { catalogue: join(tmp, 'catalogue') } : {});
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  test('manifeste absent', () => {
    attendre(surCopie(({ projet }) => rmSync(join(projet, 'app.json'))),
      { code: 'fichier-introuvable', fichier: 'app.json', chemin: '' });
  });

  test('JSON illisible', () => {
    attendre(surCopie(({ projet }) => writeFileSync(join(projet, DOMAINE), '{ "entities": ')),
      { code: 'json-illisible', fichier: DOMAINE, chemin: '' });
  });

  test('module local déclaré mais absent', () => {
    attendre(surCopie(({ modifierJson }) => modifierJson('app.json', (a) => a.modules.local.push('facturation'))),
      { code: 'module-introuvable', fichier: 'app.json', chemin: '/modules/local/1' });
  });

  test('dossier de module non déclaré : avertissement', () => {
    const r = surCopie(({ projet }) => mkdirSync(join(projet, 'modules/archives')));
    assert.equal(r.valide, true);
    attendre(r, { code: 'module-non-declare', fichier: 'app.json', chemin: '/modules/local', gravite: 'avertissement' });
  });

  test('nom du module différent de son dossier', () => {
    attendre(surCopie(({ modifierJson }) => modifierJson(MODULE, (m) => { m.name = 'reservation'; })),
      { code: 'nom-module-incoherent', fichier: MODULE, chemin: '/name' });
  });

  test('module du catalogue introuvable', () => {
    attendre(surCopie(({ catalogue }) => rmSync(join(catalogue, 'business-lifecycle'), { recursive: true })),
      { code: 'module-catalogue-introuvable', fichier: 'app.json', chemin: '/modules/catalog/1' });
  });

  test('un fichier invalide selon son schéma ne provoque pas d\'erreurs en cascade', () => {
    const r = surCopie(({ modifierJson }) => modifierJson(DOMAINE, (d) => { d.entities.Salle.attributes.nom.type = 'string'; }));
    assert.equal(r.valide, false);
    assert.ok(r.anomalies.length > 0);
    assert.ok(r.anomalies.every((a) => a.code === 'schema' && a.fichier === DOMAINE), formaterAnomalies(r.anomalies));
  });
});
