// Validateur des paramètres applicatifs (src/validateur-parametres.js ; docs/conception-parametres.md,
// section 15) : chaque cas part de gestion-salles chargée en mémoire, à laquelle on ajoute un paramètre
// déclaré, lu, accordé et exercé sans anomalie, puis introduit une seule incohérence et vérifie qu'elle
// produit exactement l'anomalie attendue. Rien n'est écrit sur le disque.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { releverCapacites } from '../src/capacites.js';
import { resoudreProjet } from '../src/resolution.js';
import { sansSuivi } from './projets/sans-suivi.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });

const M = 'modules/reservations';
const PARAMETRES = `${M}/settings.json`;
const ROLES = `${M}/roles.json`;
const MODULE = `${M}/module.json`;
const REGLES = `${M}/features/reserver-salle/rules.json`;
const SCENARIOS = `${M}/features/reserver-salle/scenarios.json`;
const APP = 'app.json';
const mod = (p) => p.modules.get('reservations');
const rh = (p) => p.modules.get('rh-socle');
const regles = (p) => mod(p).features.get('reserver-salle').rules.document.rules;
const scenarios = (p) => mod(p).features.get('reserver-salle').scenarios.document.scenarios;

/** gestion-salles + un paramètre seuilGrandeReunion : déclaré, lu par une règle, accordé au gestionnaire, joué par un scénario. */
function avecParametre(base) {
  const p = structuredClone(base);
  const m = mod(p);
  m.settings = {
    settings: {
      seuilGrandeReunion: { label: 'Participants au-delà desquels le directeur approuve', type: 'integer', default: 50, min: 1, max: 500, unit: 'participants' },
      ouvertureSaison: { label: 'Ouverture de la saison', type: 'date', default: '2027-01-01' },
      statutParDefaut: { label: 'Statut proposé', type: 'enum', enum: 'StatutReservation', default: 'BROUILLON' },
    },
  };
  m.parametresPresents = true;
  m.fichiers.settings = PARAMETRES;
  m.roles.roles.gestionnaire.settings = { seuilGrandeReunion: 'write', ouvertureSaison: 'write', statutParDefaut: 'write' };
  regles(p).grandeReunion = {
    label: 'Pas de grande réunion en brouillon avant la saison', usage: 'validation', entity: 'Reservation', message: 'Réservation trop grande pour la saison',
    expr: { or: [{ '<=': [{ var: 'participants' }, { setting: 'seuilGrandeReunion' }] }, { '>=': [{ today: [] }, { setting: 'ouvertureSaison' }] }, { '!=': [{ var: 'statut' }, { setting: 'statutParDefaut' }] }] },
  };
  const s = scenarios(p)[0];
  s.settings = { seuilGrandeReunion: 20 };
  s.steps = [...s.steps, { as: s.steps[0].as, setting: 'seuilGrandeReunion', value: 600, expect: { refused: 'range' } }];
  return p;
}

const reference = avecParametre(salles);

function verifier(mutation) {
  const projet = structuredClone(reference);
  mutation(projet);
  return verifierProjet(projet);
}

function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  assert.equal(anomalies.length, 1, `une seule anomalie attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  const [a] = anomalies;
  assert.deepEqual({ code: a.code, fichier: a.fichier, chemin: a.chemin, gravite: a.gravite }, { code, fichier, chemin, gravite }, formaterAnomalies(anomalies));
  return a.message;
}

test('gestion-salles reste sans anomalie, et sans paramètre', () => {
  assert.deepEqual(verifierProjet(salles).anomalies, []);
  assert.equal(mod(salles).settings, null);
});

test('gestion-salles avec un paramètre déclaré, lu, accordé et joué : aucune anomalie', () => {
  assert.deepEqual(verifierProjet(reference).anomalies, [], formaterAnomalies(verifierProjet(reference).anomalies));
});

/** Codes des anomalies d'une mutation. */
const codes = (mutation) => verifier(mutation).anomalies.map((a) => a.code);

describe('mutations : une anomalie par cas', () => {
  const cas = [
    ['défaut hors bornes', (p) => { mod(p).settings.settings.seuilGrandeReunion.default = 600; },
      'parametre-applicatif-hors-bornes', PARAMETRES, '/settings/seuilGrandeReunion/default'],
    ['borne min au-dessus de la borne max', (p) => { Object.assign(mod(p).settings.settings.seuilGrandeReunion, { min: 100, max: 10, default: 50 }); },
      'parametre-applicatif-hors-bornes', PARAMETRES, '/settings/seuilGrandeReunion/max'],
    ['date : défaut avant la borne min', (p) => { mod(p).settings.settings.ouvertureSaison.min = '2027-06-01'; },
      'parametre-applicatif-hors-bornes', PARAMETRES, '/settings/ouvertureSaison/default'],
    ['énumération inconnue', (p) => { mod(p).settings.settings.statutParDefaut.enum = 'Absente'; },
      'reference-inconnue', PARAMETRES, '/settings/statutParDefaut/enum'],
    ['défaut hors de l\'énumération', (p) => { mod(p).settings.settings.statutParDefaut.default = 'inexistant'; },
      'valeur-hors-enumeration', PARAMETRES, '/settings/statutParDefaut/default'],
    ['setting inconnu', (p) => { regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: 'seuilAbsent' }; },
      'reference-inconnue', REGLES, '/rules/grandeReunion/expr/or/0/<=/1'],
    ['setting comparé à un littéral d\'une autre nature', (p) => { regles(p).grandeReunion.expr.or[0] = { '<=': [{ setting: 'seuilGrandeReunion' }, 'beaucoup'] }; },
      'parametre-applicatif-type-incompatible', REGLES, '/rules/grandeReunion/expr/or/0'],
    ['setting comparé à un attribut d\'une autre nature', (p) => { regles(p).grandeReunion.expr.or[1] = { '>=': [{ var: 'participants' }, { setting: 'ouvertureSaison' }] }; },
      'parametre-applicatif-type-incompatible', REGLES, '/rules/grandeReunion/expr/or/1'],
    ['setting cherché dans une liste d\'une autre nature', (p) => { regles(p).grandeReunion.expr.or[2] = { in: [{ setting: 'statutParDefaut' }, [1, 2]] }; },
      'parametre-applicatif-type-incompatible', REGLES, '/rules/grandeReunion/expr/or/2'],
    ['setting dans un filtre de rôle', (p) => {
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'expr', expr: { '>': [{ var: 'participants' }, { setting: 'seuilGrandeReunion' }] } } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['setting dans un filtre de rôle, à travers une règle appelée', (p) => {
      regles(p).grandesReunions = { label: 'Grandes réunions', usage: 'filter', entity: 'Reservation', expr: { '>': [{ var: 'participants' }, { setting: 'seuilGrandeReunion' }] } };
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'grandesReunions' } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['setting dans un filtre de rôle, à travers deux règles et le with de la seconde', (p) => {
      regles(p).auDela = { label: 'Au-delà', usage: 'filter', entity: 'Reservation', params: { seuil: {} }, expr: { '>': [{ var: 'participants' }, { var: 'seuil' }] } };
      regles(p).grandesReunions = { label: 'Grandes réunions', usage: 'filter', entity: 'Reservation', rule: 'auDela', with: { seuil: { setting: 'seuilGrandeReunion' } } };
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'grandesReunions' } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['setting dans un filtre de rôle, à travers un attribut calculé', (p) => {
      mod(p).domain.entities.Reservation.attributes.petite = { type: 'boolean', computed: { description: 'Petite réunion', expr: { '<=': [{ var: 'participants' }, { setting: 'seuilGrandeReunion' }] } } };
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'expr', expr: { '==': [{ var: 'petite' }, true] } } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['setting dans un filtre de rôle, à travers une relation vers un attribut calculé', (p) => {
      mod(p).domain.entities.Salle.attributes.grande = { type: 'boolean', computed: { description: 'Grande salle', expr: { '>': [{ var: 'capacite' }, { setting: 'seuilGrandeReunion' }] } } };
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'expr', expr: { '==': [{ var: 'salle.grande' }, true] } } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['setting dans un filtre de rôle, à travers une règle puis deux attributs calculés', (p) => {
      mod(p).domain.entities.Reservation.attributes.marge = { type: 'integer', computed: { description: 'Marge', expr: { '-': [{ setting: 'seuilGrandeReunion' }, { var: 'participants' }] } } };
      mod(p).domain.entities.Reservation.attributes.petite = { type: 'boolean', computed: { description: 'Petite réunion', expr: { '>=': [{ var: 'marge' }, 0] } } };
      regles(p).petites = { label: 'Petites réunions', usage: 'filter', entity: 'Reservation', expr: { '==': [{ var: 'petite' }, true] } };
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'petites' } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['setting inconnu dans un filtre de rôle : le seul refus des droits', (p) => {
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'expr', expr: { '>': [{ var: 'participants' }, { setting: 'inconnu' }] } } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['setting d\'une autre nature dans un filtre de rôle : le seul refus des droits', (p) => {
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'expr', expr: { '>': [{ var: 'participants' }, { setting: 'statutParDefaut' }] } } };
    }, 'parametre-applicatif-dans-les-droits', ROLES, '/roles/directeur/entities/Reservation/filter'],
    ['référence à trois segments, locale', (p) => { regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: 'reservations:seuilGrandeReunion:x' }; },
      'reference-inconnue', REGLES, '/rules/grandeReunion/expr/or/0/<=/1'],
    ['référence à trois segments, vers un paramètre exporté d\'un autre module', (p) => {
      rh(p).settings = { settings: { seuilRh: { label: 'Seuil RH', type: 'integer', default: 1, min: 0, max: 9 } } };
      rh(p).parametresPresents = true;
      rh(p).module.exports = { ...rh(p).module.exports, settings: ['seuilRh'] };
      regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: 'rh-socle:seuilRh:x' };
    }, 'reference-inconnue', REGLES, '/rules/grandeReunion/expr/or/0/<=/1'],
    ['paramètre d\'un autre module non exporté', (p) => {
      rh(p).settings = { settings: { seuilRh: { label: 'Seuil RH', type: 'integer', default: 1, min: 0, max: 9 } } };
      rh(p).parametresPresents = true;
      regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: 'rh-socle:seuilRh' };
    }, 'parametre-applicatif-non-exporte', REGLES, '/rules/grandeReunion/expr/or/0/<=/1'],
    ['paramètre d\'un module sans dépendance déclarée', (p) => { regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: 'achats:seuil' }; },
      'dependance-non-declaree', REGLES, '/rules/grandeReunion/expr/or/0/<=/1'],
    ['droit vers un paramètre absent', (p) => { mod(p).roles.roles.gestionnaire.settings.absent = 'write'; },
      'reference-inconnue', ROLES, '/roles/gestionnaire/settings/absent'],
    ['export d\'un paramètre absent', (p) => { mod(p).module.exports.settings = ['absent']; },
      'reference-inconnue', MODULE, '/exports/settings/0'],
    ['argument non littéral', (p) => { regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: { var: 'objet' } }; },
      'arite-operateur', REGLES, '/rules/grandeReunion/expr/or/0/<=/1'],
    ['activations.settings à false avec un usage', (p) => { p.app.activations = { settings: false }; },
      'capacite-non-activee', PARAMETRES, '/settings/seuilGrandeReunion'],
    ['valeur hors bornes dans les settings d\'un scénario', (p) => { scenarios(p)[0].settings.seuilGrandeReunion = 0; },
      'parametre-applicatif-hors-bornes', SCENARIOS, '/scenarios/0/settings/seuilGrandeReunion'],
    ['valeur hors bornes dans une étape sans refused', (p) => { delete scenarios(p)[0].steps.at(-1).expect; },
      'parametre-applicatif-hors-bornes', SCENARIOS, `/scenarios/0/steps/${reference.modules.get('reservations').features.get('reserver-salle').scenarios.document.scenarios[0].steps.length - 1}/value`],
    ['étape vers un paramètre inconnu, même avec refused', (p) => { scenarios(p)[0].steps.at(-1).setting = 'absent'; },
      'reference-inconnue', SCENARIOS, `/scenarios/0/steps/${reference.modules.get('reservations').features.get('reserver-salle').scenarios.document.scenarios[0].steps.length - 1}/setting`],
    ['covers vers un paramètre inconnu', (p) => { scenarios(p)[0].covers = [...(scenarios(p)[0].covers ?? []), 'settings.absent']; },
      'reference-inconnue', SCENARIOS, `/scenarios/0/covers/${(reference.modules.get('reservations').features.get('reserver-salle').scenarios.document.scenarios[0].covers ?? []).length}`],
  ];
  for (const [nom, mutation, code, fichier, chemin, gravite = 'erreur'] of cas) {
    test(nom, () => attendre(verifier(mutation), { code, fichier, chemin, gravite }));
  }

  test('paramètre d\'un autre module lu sans figurer dans uses : avertissement', () => {
    attendre(verifier((p) => {
      rh(p).settings = { settings: { seuilRh: { label: 'Seuil RH', type: 'integer', default: 1, min: 0, max: 9 } } };
      rh(p).parametresPresents = true;
      rh(p).module.exports = { ...rh(p).module.exports, settings: ['seuilRh'] };
      regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: 'rh-socle:seuilRh' };
    }), { code: 'absent-de-uses', fichier: REGLES, chemin: '/rules/grandeReunion/expr/or/0/<=/1', gravite: 'avertissement' });
  });

  test('argument mal formé : le message dit ce qui est attendu et ce qui est écrit', () => {
    for (const [arg, ecrit] of [[5, 'pas 5'], ['', 'pas ""'], [{ var: 'objet' }, 'pas {"var":"objet"}']]) {
      const message = attendre(verifier((p) => { regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: arg }; }),
        { code: 'arite-operateur', fichier: REGLES, chemin: '/rules/grandeReunion/expr/or/0/<=/1' });
      assert.match(message, /« setting » attend le nom d'un paramètre applicatif, écrit en clair/);
      assert.ok(message.endsWith(ecrit), message);
      assert.doesNotMatch(message, /argument\(s\)/);
    }
  });

  test('référence à trois segments : le message cite la forme attendue', () => {
    const message = attendre(verifier((p) => { regles(p).grandeReunion.expr.or[0]['<='][1] = { setting: 'reservations:seuilGrandeReunion:x' }; }),
      { code: 'reference-inconnue', fichier: REGLES, chemin: '/rules/grandeReunion/expr/or/0/<=/1' });
    assert.match(message, /« reservations:seuilGrandeReunion:x »/);
    assert.match(message, /nom ou module:nom/);
  });

  test('attribut calculé : le message nomme la chaîne', () => {
    const message = attendre(verifier((p) => {
      mod(p).domain.entities.Salle.attributes.grande = { type: 'boolean', computed: { description: 'Grande salle', expr: { '>': [{ var: 'capacite' }, { setting: 'seuilGrandeReunion' }] } } };
      regles(p).grandes = { label: 'Grandes salles', usage: 'filter', entity: 'Reservation', expr: { '==': [{ var: 'salle.grande' }, true] } };
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'grandes' } };
    }), { code: 'parametre-applicatif-dans-les-droits', fichier: ROLES, chemin: '/roles/directeur/entities/Reservation/filter' });
    assert.match(message, /à travers la règle « reservations:grandes », puis l'attribut calculé « Salle\.grande »/);
  });

  test('attribut calculé sans paramètre dans un filtre de rôle : pas de refus au titre des droits, seulement un filtre que la base ne sait pas exécuter', () => {
    assert.deepEqual(codes((p) => {
      mod(p).domain.entities.Reservation.attributes.longue = { type: 'boolean', computed: { description: 'Longue', expr: { '>': [{ var: 'duree' }, 4] } } };
      mod(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter: { rule: 'expr', expr: { '==': [{ var: 'longue' }, true] } } };
    }), ['filtre-non-traduisible']);
  });

  test('attribut calculé lu sur les éléments d\'une liste (some) : refusé dans les droits', () => {
    attendre(verifier((p) => {
      mod(p).domain.entities.Reservation.attributes.petite = { type: 'boolean', computed: { description: 'Petite réunion', expr: { '<=': [{ var: 'participants' }, { setting: 'seuilGrandeReunion' }] } } };
      mod(p).roles.roles.directeur.entities.Salle = { access: 'read', filter: { rule: 'expr', expr: { some: [{ var: 'reservations' }, { '==': [{ var: 'petite' }, true] }] } } };
    }), { code: 'parametre-applicatif-dans-les-droits', fichier: ROLES, chemin: '/roles/directeur/entities/Salle/filter' });
  });

  test('variable d\'un élément de liste homonyme d\'un attribut calculé de l\'entité filtrée : pas suivie à tort (le filtre reste refusé pour some)', () => {
    assert.deepEqual(codes((p) => {
      mod(p).domain.entities.Salle.attributes.participants = { type: 'boolean', computed: { description: 'Homonyme', expr: { '<=': [{ var: 'capacite' }, { setting: 'seuilGrandeReunion' }] } } };
      mod(p).roles.roles.directeur.entities.Salle = { access: 'read', filter: { rule: 'expr', expr: { some: [{ var: 'reservations' }, { '>': [{ var: 'participants' }, 10] }] } } };
    }), ['filtre-non-traduisible']);
  });

  test('étape refused: range acceptée, même hors bornes', () => {
    assert.equal(reference.modules.get('reservations').features.get('reserver-salle').scenarios.document.scenarios[0].steps.at(-1).value, 600);
    assert.deepEqual(verifierProjet(reference).anomalies, []);
  });
});

describe('relevé et résolution', () => {
  test('relevé : lu, modifiable par le gestionnaire, exercé hors défaut par un scénario', () => {
    const { releve } = verifierProjet(reference);
    const seuil = releve.parametresApplicatifs.find((x) => x.parametre === 'reservations:seuilGrandeReunion');
    assert.ok(seuil, JSON.stringify(releve.parametresApplicatifs));
    assert.equal(seuil.lu, true);
    assert.deepEqual(seuil.modifiablePar, ['reservations:gestionnaire']);
    assert.equal(seuil.exerce, true);
    assert.equal(releve.capacites.find((c) => c.capacite === 'settings').usages.length > 0, true);
    assert.equal(Object.hasOwn(verifierProjet(salles).releve, 'parametresApplicatifs'), false);
  });

  test('résolution : defar-modele/2 avec settings/1, rubrique settings qualifiée, droits dans moduleRoles, scénario qualifié', () => {
    const { modele } = resoudreProjet(reference);
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['changes/1', 'settings/1']);
    assert.deepEqual(modele.settings['reservations:seuilGrandeReunion'], {
      module: 'reservations', label: 'Participants au-delà desquels le directeur approuve', type: 'integer', default: 50, min: 1, max: 500, unit: 'participants',
    });
    assert.equal(modele.settings['reservations:statutParDefaut'].enum, 'reservations:StatutReservation');
    assert.deepEqual(modele.moduleRoles['reservations:gestionnaire'].settings, { 'reservations:seuilGrandeReunion': 'write', 'reservations:ouvertureSaison': 'write', 'reservations:statutParDefaut': 'write' });
    assert.equal(Object.hasOwn(modele.moduleRoles['reservations:directeur'], 'settings'), false);
    const regle = modele.rules['reservations:grandeReunion'];
    assert.deepEqual(regle.expr.or[0], { '<=': [{ var: 'participants' }, { setting: 'reservations:seuilGrandeReunion' }] });
    const cles = Object.keys(modele);
    // Après subscriptions et les primitives (timers et services, présents même vides en /2).
    assert.deepEqual(cles.slice(cles.indexOf('subscriptions'), cles.indexOf('subscriptions') + 4), ['subscriptions', 'timers', 'services', 'settings']);
  });

  test('résolution : sans paramètre, defar-modele/1 sans rubrique settings', () => {
    const { modele } = resoudreProjet(sansSuivi(salles));
    assert.equal(modele.format, 'defar-modele/1');
    assert.equal(Object.hasOwn(modele, 'settings'), false);
    assert.equal(Object.hasOwn(modele, 'capabilities'), false);
  });
});
