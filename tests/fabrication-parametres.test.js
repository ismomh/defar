// Fabrication et paramètres applicatifs (docs/conception-parametres.md, section 11 et étape 2) : famille de
// contrôles dérivés « parametres-applicatifs », vérifiée par mutation du moteur qui joue l'application, et
// section « Paramètres applicatifs » du bon, réserve des validations et lignes de « Hors du champ ».
//
// Projet d'essai (tests/projets/parametres.js) : gestion-salles chargée en mémoire, à laquelle on ajoute cinq paramètres écrits par le
// gestionnaire (fatou) : un seuil lu par une condition d'affichage, un plafond lu par la garde d'une
// transition (à travers la règle capaciteMax) et par une validation, un minimum lu par le filtre d'une liste
// d'écran, un booléen et une énumération que rien ne lit. Rien n'est écrit sur le disque.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, rapportControles, FAMILLES } from '../src/fabrication/controles.js';
import { lieuxDEffet, parametresLus } from '../src/fabrication/controles/parametres.js';
import { decrireParametres, parametresEnMarkdown } from '../src/fabrication/bon-parametres.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';
import { fabriquer, RANGS } from '../src/fabrication/chaine.js';
import { avecParametres } from './projets/parametres.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const FAMILLE = 'parametres-applicatifs';

const projetAvecParametres = () => avecParametres(salles);

const projet = projetAvecParametres();
const verification = verifierProjet(projet);
const { modele, essai } = resoudreProjet(projet);
const { implementations } = await chargerImplementations(projet, modele);

/**
 * Joue la famille sur le moteur de référence altéré : `modeleDuMoteur` remplace le modèle qu'il exécute (les
 * contrôles restent ceux du vrai modèle) ; `alterer(moteur)` est appelé après chaque réinitialisation, qui
 * remplace le magasin. L'oracle, quand il est demandé, est un second moteur intact.
 */
async function controler({ alterer = () => {}, modeleDuMoteur = modele, avecOracle = false } = {}) {
  const demarrerMoteur = (m, fausser) => {
    const moteur = creerMoteur(m, { implementations, essai });
    const reinitialiser = moteur.reinitialiser;
    moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); fausser(this); return r; };
    moteur.reinitialiser();
    return transportLocal(creerApi(moteur));
  };
  return jouerControles({ modele, essai, transport: demarrerMoteur(modeleDuMoteur, alterer), oracle: avecOracle ? demarrerMoteur(modele, () => {}) : null, familles: [FAMILLE] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);

test('le projet d\'essai est valide, en defar-modele/2 avec settings/1', () => {
  assert.deepEqual(verification.anomalies, [], formaterAnomalies(verification.anomalies));
  assert.deepEqual(modele.capabilities, ['changes/1', 'settings/1']);
});

describe('famille « parametres-applicatifs »', () => {
  test('elle est inscrite au registre, avant « reference »', () => {
    const noms = Object.keys(FAMILLES);
    assert.ok(noms.includes(FAMILLE));
    assert.equal(noms.indexOf(FAMILLE), noms.indexOf('reference') - 1);
  });

  test('lieux d\'effet déduits du modèle : condition d\'affichage, garde de transition à travers une règle, filtre de liste', () => {
    assert.deepEqual(parametresLus(modele, { rule: 'reservations:capaciteMax' }), new Set(['reservations:plafondParticipants']));
    assert.deepEqual(lieuxDEffet(modele), {
      'reservations:seuilGrandeReunion': { conditions: ['reservations:reservation-detail'], transitions: [], filtres: [] },
      'reservations:plafondParticipants': { conditions: [], transitions: ['reservations:Reservation'], filtres: [] },
      'reservations:participantsMinPlanning': {
        conditions: [], transitions: [], filtres: [{ ecran: 'reservations:planning-salles', regle: 'reservations:reservationsPlanifiees', entite: 'reservations:Reservation' }],
      },
    });
  });

  test('le moteur de référence intact passe tous les contrôles, effet compris avec un oracle', async () => {
    const bilan = await controler({ avecOracle: true });
    assert.equal(bilan.ok, true, rapportControles(bilan));
    const descriptions = bilan.controles.map((c) => c.description);
    for (const attendu of [
      'sans authentification, GET /api/settings est refusé (401)',
      'fatou : /api/meta/app annonce les paramètres qu\'il peut modifier (reservations:seuilGrandeReunion, reservations:plafondParticipants, reservations:participantsMinPlanning, reservations:validationRenforcee, reservations:statutMisEnAvant)',
      'awa : /api/meta/app annonce les paramètres qu\'il peut modifier (aucun)',
      'awa ne peut ni modifier reservations:plafondParticipants ni le ramener au défaut (403)',
      'awa ne lit pas le journal de reservations:plafondParticipants (403)',
      'fatou lit le journal de reservations:plafondParticipants, vide',
      'reservations:plafondParticipants : borne − 1 (0) est refusé (422, range)',
      'reservations:plafondParticipants : borne + 1 (1001) est refusé (422, range)',
      'reservations:plafondParticipants : un mauvais type ("?") est refusé (422, format)',
      'reservations:plafondParticipants : un nombre non entier (1.5) est refusé (422, format)',
      'reservations:plafondParticipants : la borne 1000 est acceptée',
      'reservations:statutMisEnAvant : un code inconnu ("?") est refusé (422, format)',
      'reservations:validationRenforcee : fatou le passe de false à true (version 1)',
      'reservations:plafondParticipants : le journal consigne le changement (auteur fatou, avant 200, après 1)',
      'reservations:plafondParticipants : une version périmée est refusée, en modification comme en retour au défaut (409, conflict)',
      'reservations:plafondParticipants : le retour au défaut rend 200 (version 2)',
      'awa : reservations:plafondParticipants à 1 (min), la liste de reservations:Reservation et ses actions permises sont celles de l\'exécution de référence',
      'fatou : reservations:participantsMinPlanning à 100 (max), la liste de reservations:planning-salles (filtre reservations:reservationsPlanifiees) est celle de l\'exécution de référence',
      'awa : reservations:seuilGrandeReunion à 500 (max), les conditions d\'affichage de reservations:reservation-detail sont celles de l\'exécution de référence',
    ]) assert.ok(descriptions.includes(attendu), `contrôle attendu : ${attendu}\n${descriptions.filter((d) => d.includes('plafond')).slice(0, 12).join('\n')}`);
  });

  test('sans oracle, l\'effet n\'est pas joué ; sans paramètre, la famille ne joue rien', async () => {
    const bilan = await controler();
    assert.equal(bilan.ok, true, rapportControles(bilan));
    assert.ok(!bilan.controles.some((c) => /exécution de référence/.test(c.description)));
    const { modele: m, essai: e } = resoudreProjet(salles);
    const moteur = creerMoteur(m, { implementations, essai: e });
    moteur.reinitialiser();
    const vide = await jouerControles({ modele: m, essai: e, transport: transportLocal(creerApi(moteur)), familles: [FAMILLE] });
    assert.equal(vide.total, 0);
  });

  test('mutation : un droit write retiré est pris en défaut (matrice, menu, journal, refus de modifier)', async () => {
    const altere = structuredClone(modele);
    delete altere.moduleRoles['reservations:gestionnaire'].settings;
    const ko = echecs(await controler({ modeleDuMoteur: altere }));
    assert.ok(ko.includes('fatou : reservations:plafondParticipants est servi tel que le modèle le déclare, au défaut livré (200), modifiable'), ko.join('\n'));
    assert.ok(ko.some((d) => d.startsWith('fatou : /api/meta/app annonce')));
    assert.ok(ko.includes('fatou lit le journal de reservations:plafondParticipants, vide'));
    assert.ok(ko.includes('reservations:plafondParticipants : la borne 1000 est acceptée'));
  });

  test('mutation : un droit write accordé à tort est pris en défaut', async () => {
    const altere = structuredClone(modele);
    altere.moduleRoles['reservations:demandeur'].settings = { 'reservations:plafondParticipants': 'write' };
    const ko = echecs(await controler({ modeleDuMoteur: altere }));
    assert.ok(ko.includes('awa ne peut ni modifier reservations:plafondParticipants ni le ramener au défaut (403)'), ko.join('\n'));
    assert.ok(ko.includes('awa ne lit pas le journal de reservations:plafondParticipants (403)'));
    assert.ok(!ko.some((d) => d.includes('seuilGrandeReunion')), 'les autres paramètres ne sont pas touchés');
  });

  test('mutation : une borne élargie est prise en défaut', async () => {
    const altere = structuredClone(modele);
    altere.settings['reservations:plafondParticipants'].max = 2000;
    const ko = echecs(await controler({ modeleDuMoteur: altere }));
    assert.ok(ko.includes('reservations:plafondParticipants : borne + 1 (1001) est refusé (422, range)'), ko.join('\n'));
    assert.ok(!ko.includes('reservations:plafondParticipants : borne − 1 (0) est refusé (422, range)'));
  });

  test('mutation : un journal non écrit est pris en défaut', async () => {
    const sansJournal = (moteur) => {
      const inserer = moteur.magasin.inserer.bind(moteur.magasin);
      moteur.magasin.inserer = (table, ligne) => (table === '_settings_journal' ? ligne : inserer(table, ligne));
    };
    const ko = echecs(await controler({ alterer: sansJournal }));
    assert.ok(ko.includes('reservations:plafondParticipants : le journal consigne le changement (auteur fatou, avant 200, après 1)'), ko.join('\n'));
    assert.ok(ko.includes('reservations:plafondParticipants : le journal consigne le retour au défaut, le plus récent d\'abord'));
    assert.ok(!ko.some((d) => /est refusé|est servi/.test(d)), 'seul le journal est relevé');
  });

  test('mutation : une version qui n\'avance pas (conflit jamais détecté) est prise en défaut', async () => {
    const versionFigee = (moteur) => {
      for (const methode of ['inserer', 'remplacer']) {
        const ecrire = moteur.magasin[methode].bind(moteur.magasin);
        moteur.magasin[methode] = (table, ligne) => ecrire(table, table === '_settings' ? { ...ligne, version: 0 } : ligne);
      }
    };
    const ko = echecs(await controler({ alterer: versionFigee }));
    assert.ok(ko.includes('reservations:plafondParticipants : fatou le passe de 200 à 1 (version 1)'), ko.join('\n'));
  });

  test('mutation : un opérateur qui lit le défaut au lieu de la valeur est pris en défaut par l\'effet, avec un oracle', async () => {
    const litLeDefaut = (moteur) => {
      const contexte = moteur.contexte.bind(moteur);
      const defauts = Object.fromEntries(Object.entries(modele.settings).map(([id, d]) => [id, d.default]));
      moteur.contexte = (...args) => { const c = contexte(...args); if (c.parametresApplicatifs) c.parametresApplicatifs = defauts; return c; };
    };
    const sans = await controler({ alterer: litLeDefaut });
    assert.equal(sans.ok, true, 'sans oracle, rien ne le voit : l\'API des paramètres reste juste');
    const ko = echecs(await controler({ alterer: litLeDefaut, avecOracle: true }));
    assert.ok(ko.includes('awa : reservations:plafondParticipants à 1 (min), la liste de reservations:Reservation et ses actions permises sont celles de l\'exécution de référence'), ko.join('\n'));
    assert.ok(ko.includes('fatou : reservations:participantsMinPlanning à 100 (max), la liste de reservations:planning-salles (filtre reservations:reservationsPlanifiees) est celle de l\'exécution de référence'));
    assert.ok(ko.some((d) => /seuilGrandeReunion à 1 \(min\), les conditions d'affichage/.test(d)));
    assert.ok(ko.every((d) => d.includes('exécution de référence')), 'seul l\'effet est relevé');
  });

  test('mutation : des valeurs de réinitialisation ignorées sont prises en défaut', async () => {
    const api = (m) => { const moteur = creerMoteur(m, { implementations, essai }); moteur.reinitialiser(); return transportLocal(creerApi(moteur)); };
    const juste = api(modele);
    const ignore = (methode, chemin, options = {}) => juste(methode, chemin, chemin === '/api/essai/reinitialiser' ? { ...options, corps: { ...options.corps, settings: undefined } } : options);
    const bilan = await jouerControles({ modele, essai, transport: ignore, oracle: api(modele), familles: [FAMILLE] });
    assert.ok(echecs(bilan).includes('reservations:plafondParticipants à 1 (min) : la valeur posée à la réinitialisation est relue'), rapportControles(bilan));
  });
});

describe('bon : section « Paramètres applicatifs »', () => {
  const releve = verification.releve;

  test('chaque paramètre avec son type, ses bornes, son défaut livré, les rôles qui le modifient, les valeurs jouées et le relevé', () => {
    const { section, reserves, horsChamp } = decrireParametres({ modele, essai, releve });
    assert.equal(section.parametres.length, 5);
    assert.deepEqual(section.parametres[1], {
      id: 'reservations:plafondParticipants', label: 'Participants au plus par réservation', type: 'integer', min: 1, max: 1000,
      defaut: 200, modifiablePar: ['reservations:gestionnaire'], valeursJouees: [], lu: true, exerce: false,
    });
    assert.equal(section.parametres[3].lu, false);
    // Décision 6 : un seuil lu par une validation, abaissé, peut bloquer l'écriture d'enregistrements existants.
    assert.equal(reserves.length, 2);
    // Le seuil de 50 participants est recopié dans la description du rôle du directeur (roles.json:29).
    assert.match(reserves[0], /^Texte qui recopie la valeur livrée de « Participants au-delà desquels une réunion est grande » \(reservations:seuilGrandeReunion, 50 participants\) : « Approuve les réservations de plus de 50 participants\. » \(moduleRoles › reservations:directeur › description\) ; il deviendra faux sans signal/);
    assert.deepEqual(section.parametres[0].recopies, [{ lieu: 'moduleRoles › reservations:directeur › description', texte: 'Approuve les réservations de plus de 50 participants.' }]);
    reserves.shift();
    assert.match(reserves[0], /^Paramètre lu par une validation : « Participants au plus par réservation » \(reservations:plafondParticipants\), lu par reservations:plafondRespecte ; l'abaisser peut bloquer l'écriture d'enregistrements existants/);
    assert.match(reserves[0], /toute écriture de l'enregistrement si la validation appelle une règle/);
    assert.equal(horsChamp.length, 4);
    assert.match(horsChamp[0], /^Valeurs des paramètres applicatifs que ni un scénario ni un contrôle dérivé ne pose/);
    assert.match(horsChamp[1], /étape d'un circuit, une validation, un abonnement ou un minuteur/);
    assert.match(horsChamp[2], /nature différente/);
    assert.match(horsChamp[3], /recopient la valeur d.un paramètre/);
  });

  test('valeurs jouées par les scénarios (settings d\'un scénario, étapes sans refus) ; refus non comptés', () => {
    const e = structuredClone(essai);
    e.scenarios[0].settings = { 'reservations:plafondParticipants': 10 };
    e.scenarios[1].steps.push({ as: 'fatou', setting: 'reservations:plafondParticipants', value: 30 }, { as: 'awa', setting: 'reservations:plafondParticipants', value: 40, expect: { refused: 'forbidden' } });
    const { section } = decrireParametres({ modele, essai: e, releve });
    assert.deepEqual(section.parametres[1].valeursJouees, [10, 30]);
  });

  test('rien pour un modèle sans paramètre', () => {
    const { modele: m, essai: e } = resoudreProjet(salles);
    assert.deepEqual(decrireParametres({ modele: m, essai: e, releve: verifierProjet(salles).releve }), { section: null, reserves: [], horsChamp: [] });
  });

  test('en Markdown : un tableau par paramètre, lisibles par tous, relevé', () => {
    const { section } = decrireParametres({ modele, essai, releve });
    const md = parametresEnMarkdown(section).join('\n');
    assert.match(md, /^## Paramètres applicatifs$/m);
    assert.match(md, /lisibles par tout utilisateur connecté/);
    assert.match(md, /\| \*\*Participants au plus par réservation\*\* \(`reservations:plafondParticipants`\) \| entier \| de 1 à 1000 \| 200 \| `reservations:gestionnaire` \| — \| lu ; aucun scénario ne l'exerce hors de son défaut \|/);
    assert.match(md, /\| \*\*Validation renforcée\*\* \(`reservations:validationRenforcee`\) \| booléen \| — \| false \|.*jamais lu/);
    const bon = { format: 'defar-bon/1', date: 'x', fabrique: { nom: 'defar', version: '0' }, application: null, cible: { nom: 'reference' }, rangs: [], ilots: [], reserves: [], horsChamp: [], verdict: 'incomplet', parametres: section };
    assert.match(bonEnMarkdown(bon), /## Paramètres applicatifs/);
  });
});

describe('chaîne : un projet à paramètres sur la cible de référence', () => {
  let temporaire;
  before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-fabrication-parametres-')); });
  after(() => { rmSync(temporaire, { recursive: true, force: true }); });

  test('rangs réussis, famille jouée sans l\'effet (pas d\'oracle), section, réserves et « Hors du champ » au bon', async () => {
    const projet = join(temporaire, 'projet');
    cpSync(join(racine, 'examples/gestion-salles'), projet, { recursive: true, filter: (x) => !/[\\/]\.defar($|[\\/])/.test(x) });
    const module = join(projet, 'modules/reservations');
    const json = (f) => JSON.parse(readFileSync(join(module, f), 'utf8'));
    const ecrire = (f, v) => writeFileSync(join(module, f), `${JSON.stringify(v, null, 2)}\n`);
    ecrire('settings.json', { $schema: 'https://fabrique.local/schemas/settings/v1.json', settings: {
      plafondParticipants: { label: 'Participants au plus par réservation', type: 'integer', default: 200, min: 1, max: 1000, unit: 'participants' },
    } });
    const roles = json('roles.json');
    roles.roles.gestionnaire.settings = { plafondParticipants: 'write' };
    ecrire('roles.json', roles);
    const regles = json('features/reserver-salle/rules.json');
    regles.rules.plafondRespecte = {
      label: 'Plafond de participants respecté', usage: 'validation', entity: 'Reservation', message: 'Trop de participants',
      expr: { if: [{ var: 'participants' }, { '<=': [{ var: 'participants' }, { setting: 'plafondParticipants' }] }, true] },
    };
    ecrire('features/reserver-salle/rules.json', regles);
    const sortie = join(temporaire, 'sortie');
    const bon = await fabriquer({ dossierProjet: projet, catalogue: CATALOGUE, sortie });
    assert.deepEqual(bon.rangs.map((r) => r.statut), RANGS.map(() => 'réussi'), JSON.stringify(bon.rangs.filter((r) => r.echecs), null, 1));
    assert.equal(bon.verdict, 'conforme avec réserves');
    assert.deepEqual(bon.modele.capacites, ['changes/1', 'settings/1']);
    const familles = bon.rangs.find((r) => r.rang === 4).details.familles;
    assert.ok(familles[FAMILLE].total > 0 && familles[FAMILLE].reussis === familles[FAMILLE].total, JSON.stringify(familles[FAMILLE]));
    assert.deepEqual(bon.parametres.parametres.map((p) => [p.id, p.defaut, p.modifiablePar, p.lu, p.exerce]),
      [['reservations:plafondParticipants', 200, ['reservations:gestionnaire'], true, false]]);
    assert.ok(bon.reserves.some((r) => r.startsWith('Paramètre lu par une validation : « Participants au plus par réservation » (reservations:plafondParticipants), lu par reservations:plafondRespecte')));
    assert.equal(bon.horsChamp.filter((h) => /paramètre/i.test(h)).length, 4);
    const md = readFileSync(join(sortie, 'bon-de-livraison.md'), 'utf8');
    assert.match(md, /## Paramètres applicatifs/);
    assert.match(md, /- parametres-applicatifs : \d+ sur \d+/);
  });
});
