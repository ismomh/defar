// Capacités activables dans la chaîne et le bon (docs/conception-capacites.md, section 10 et section 13,
// « Chaîne » ; docs/fabrication.md, « Capacités du projet ») : le relevé passe au bon, une notion sans effet
// est une réserve par lieu, une notion bloquante fait échouer le rang 0, et « Hors du champ » dit le système
// de design au-delà des couleurs, du logo et de la police, la livraison du manifeste et les routes gardées par une
// capacité désactivée (décision 9).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fabriquer, RANGS } from '../src/fabrication/chaine.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';
import { capacitesEnMarkdown, decrireCapacites, ROUTES_GARDEES } from '../src/fabrication/bon-capacites.js';
import { SANS_VERSION } from '../src/fabrication/bon-mise-a-jour.js';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { CAPACITES_DU_NOYAU, NOTIONS_DIFFEREES } from '../src/capacites.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const GESTION_SALLES = join(racine, 'examples/gestion-salles');
const CONGES = join(racine, 'examples/conges');
const HORS_CHAMP_FIXE = 5;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-fabrication-capacites-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });

/** Copie de gestion-salles dont app.json (et au besoin un autre fichier) est modifié. */
function copie(nom, modifierApp, autres = {}) {
  const projet = join(temporaire, nom);
  cpSync(GESTION_SALLES, projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  const fichier = join(projet, 'app.json');
  const app = JSON.parse(readFileSync(fichier, 'utf8'));
  modifierApp?.(app);
  writeFileSync(fichier, `${JSON.stringify(app, null, 2)}\n`);
  for (const [relatif, modifier] of Object.entries(autres)) {
    const chemin = join(projet, relatif);
    const document = JSON.parse(readFileSync(chemin, 'utf8'));
    modifier(document);
    writeFileSync(chemin, `${JSON.stringify(document, null, 2)}\n`);
  }
  return projet;
}

describe('capacités activables : chaîne et bon', () => {
  let bon;
  let releve;
  before(async () => {
    bon = await fabriquer({ dossierProjet: GESTION_SALLES, catalogue: CATALOGUE, jusquA: 1 });
    ({ releve } = verifierProjet(await chargerProjet(GESTION_SALLES, { catalogue: CATALOGUE })));
  });

  test('gestion-salles : le relevé passe au bon, enrichi des phrases d\'exploitation des capacités utilisées', () => {
    assert.equal(bon.rangs[0].statut, 'réussi');
    assert.deepEqual(bon.capacites.map(({ exploitation, ...c }) => c), releve.capacites);
    assert.deepEqual(bon.capacites.map((c) => c.capacite), ['notifications', 'files', 'externalApi', 'changes', 'business-lifecycle']);
    const parNom = Object.fromEntries(bon.capacites.map((c) => [c.capacite, c]));
    assert.deepEqual(parNom.files.exploitation, CAPACITES_DU_NOYAU.files.exploitation);
    assert.deepEqual(parNom.externalApi.exploitation, CAPACITES_DU_NOYAU.externalApi.exploitation);
    assert.deepEqual(parNom.notifications.exploitation, []);
    assert.deepEqual(parNom['business-lifecycle'].exploitation, [], 'business-lifecycle ne demande rien à l\'exploitation');
    assert.ok(bon.capacites.every((c) => c.activee && !('routesGardees' in c)));
    assert.deepEqual(bon.differees, releve.differees.map((d) => ({ ...d, consequence: NOTIONS_DIFFEREES[d.notion].consequence })));
  });

  test('gestion-salles : une réserve par notion sans effet et par lieu, à la place de l\'ancienne réserve des options d\'événement', () => {
    const reserves = bon.reserves.filter((r) => r.startsWith('Notion sans effet'));
    assert.deepEqual(reserves, [
      'Notion sans effet dans l\'application de référence : « Nouvelles tentatives d\'une réaction » (events.delivery.retries) — modules/reservations/events.json /events/ReservationValidee/delivery/retries : une réaction en échec n\'est jamais reprise : elle est consignée, sans rejeu (la reprise n\'existe que pour les appels sortants).',
      'Notion sans effet dans l\'application de référence : « File d\'erreurs d\'un événement » (events.delivery.deadLetter) — modules/reservations/events.json /events/ReservationValidee/delivery/deadLetter : une réaction en échec n\'est pas mise en file d\'erreurs : elle est consignée, sans rejeu (la file d\'erreurs n\'existe que pour les appels sortants).',
    ]);
    assert.ok(!bon.reserves.some((r) => r.startsWith('Options d\'événement sans effet')));
  });

  test('gestion-salles : « Hors du champ » dit designSystem.theme et delivery du manifeste, après les lignes fixes', () => {
    assert.equal(bon.horsChamp.length, HORS_CHAMP_FIXE + 3);
    const [design, livraison] = bon.horsChamp.slice(HORS_CHAMP_FIXE);
    assert.equal(design, 'Système de design du manifeste au-delà des couleurs, du logo et de la police (designSystem : theme « institutionnel ») : le client générique applique la couleur principale, le logo et la police ; le thème est celui de l\'installation, choisi par son nom : ses couleurs ne sont pas vérifiées ici, et sa marque, s\'il en fixe une, l\'emporte sur la couleur principale (thème et design des cibles, chantier 16).');
    assert.match(livraison, /^Livraison décrite par le manifeste \(delivery : cibles compose, helm ; observabilité opentelemetry\) : elle n'est pas recopiée dans le modèle résolu/);
  });

  test('gestion-salles : section « Capacités du projet » du Markdown, avant les réserves', () => {
    const markdown = bonEnMarkdown(bon);
    const section = markdown.indexOf('## Capacités du projet');
    assert.ok(section > markdown.indexOf('## Parties à implémenter') && section < markdown.indexOf('## Réserves'));
    for (const attendu of [
      '| Capacité | Niveau | Origine | État | Usages | Capacités d\'exécution |',
      '| **Fichiers** (`files`) | par défaut | noyau | activée par son niveau | 1 : `modules/reservations/domain.json /entities/Salle/attributes/photo` | — |',
      '| **Cycle de vie et approbations** (`business-lifecycle`) | par défaut | catalogue | activée par modules.catalog d\'app.json | 1 : `modules/reservations/features/reserver-salle/workflow.json` | `actions/1` (non requise)<br>`delegation/1` (non requise)<br>`excludedApprovers/1` (non requise)<br>`systemTransitions/1` (non requise) |',
      '… et 1 autre(s)',
      `- **Fichiers** : ${CAPACITES_DU_NOYAU.files.exploitation[0]}`,
      `- **API externes** : ${CAPACITES_DU_NOYAU.externalApi.exploitation[0]}`,
      '2 notion(s) acceptée(s) par le modèle sans effet dans l\'application de référence, chacune en réserve : « Nouvelles tentatives d\'une réaction », « File d\'erreurs d\'un événement ».',
    ]) assert.ok(markdown.includes(attendu), attendu);
  });

  test('capacité désactivée inutilisée : dite interdite dans le modèle, routes gardées, une ligne « Hors du champ » ; verdict inchangé', async () => {
    const projet = copie('aggregates-false', (app) => { app.activations = { aggregates: false }; });
    const desactive = await fabriquer({ dossierProjet: projet, catalogue: CATALOGUE, jusquA: 1 });
    assert.deepEqual(desactive.rangs.map((r) => r.statut).slice(0, 2), ['réussi', 'réussi']);
    assert.equal(desactive.verdict, bon.verdict);
    const agregats = desactive.capacites.find((c) => c.capacite === 'aggregates');
    assert.equal(agregats.activee, false);
    assert.equal(agregats.source, 'activations');
    assert.deepEqual(agregats.usages, []);
    assert.deepEqual(agregats.routesGardees, ROUTES_GARDEES.aggregates);
    assert.deepEqual(desactive.horsChamp.slice(HORS_CHAMP_FIXE + 2), [
      'Capacité désactivée « Agrégats » (aggregates) : interdite dans le modèle, elle n\'est pas retirée de l\'application fabriquée, qui garde ses routes (GET /api/data/{module}/{Entité}/aggregate), toujours servies : désactiver interdit la capacité dans le modèle sans la retirer de l\'application (décision 9).',
      SANS_VERSION,
    ]);
    const markdown = bonEnMarkdown(desactive);
    assert.ok(markdown.includes('| **Agrégats** (`aggregates`) | par défaut | noyau | **désactivée** par activations d\'app.json — interdite dans le modèle ; l\'application garde ses routes | inutilisée | `stepDurations/1` (non requise) |'));
    assert.ok(markdown.includes('Capacité « Agrégats » désactivée : routes gardées par l\'application — GET /api/data/{module}/{Entité}/aggregate.'));
    assert.equal(desactive.reserves.length, bon.reserves.length, 'désactiver une capacité inutilisée n\'ajoute aucune réserve');
  });

  test('activation écrite inutilisée : au bon, « inutilisée », sans phrase d\'exploitation ni réserve', async () => {
    const projet = copie('aggregates-true', (app) => { app.activations = { aggregates: true }; });
    const active = await fabriquer({ dossierProjet: projet, catalogue: CATALOGUE, jusquA: 0 });
    const agregats = active.capacites.find((c) => c.capacite === 'aggregates');
    assert.deepEqual({ activee: agregats.activee, source: agregats.source, usages: agregats.usages, exploitation: agregats.exploitation }, { activee: true, source: 'activations', usages: [], exploitation: [] });
    assert.ok(!('routesGardees' in agregats));
    assert.equal(active.horsChamp.length, HORS_CHAMP_FIXE + 3);
    assert.ok(bonEnMarkdown(active).includes('| **Agrégats** (`aggregates`) | par défaut | noyau | activée par activations d\'app.json | inutilisée | `stepDurations/1` (non requise) |'));
  });

  test('cloisonnement sans la capacité organization (dataScope, sorti du différé) : le rang 0 échoue sur capacite-non-activee', async () => {
    const projet = copie('data-scope', null, {
      'modules/reservations/domain.json': (d) => { d.entities.Reservation.behaviors = { ...(d.entities.Reservation.behaviors ?? {}), dataScope: 'demandeur' }; },
    });
    const refuse = await fabriquer({ dossierProjet: projet, catalogue: CATALOGUE });
    assert.deepEqual(refuse.rangs.map((r) => r.statut), ['échoué', ...RANGS.slice(1).map(() => 'non exécuté')]);
    assert.equal(refuse.verdict, 'non conforme');
    assert.ok(refuse.rangs[0].echecs.some((e) => e.includes('(capacite-non-activee)') && e.includes('/entities/Reservation/behaviors/dataScope')), refuse.rangs[0].echecs.join('\n'));
    assert.ok(!refuse.differees.some((d) => d.notion === 'behaviors.dataScope'));
    assert.ok(Array.isArray(refuse.capacites), 'le relevé passe au bon même quand le modèle est invalide');
  });

  test('conges : phrases d\'exploitation des capacités au besoin, capacités d\'exécution requises, ni différé ni manifeste au hors du champ', async () => {
    const bonConges = await fabriquer({ dossierProjet: CONGES, catalogue: CATALOGUE, jusquA: 0 });
    const parNom = Object.fromEntries(bonConges.capacites.map((c) => [c.capacite, c]));
    const descripteur = (nom) => JSON.parse(readFileSync(join(CATALOGUE, nom, 'module.json'), 'utf8')).activation;
    assert.deepEqual(parNom.planification.exploitation, descripteur('planification').exploitation);
    assert.deepEqual(parNom.integrations.exploitation, descripteur('integrations').exploitation);
    assert.deepEqual(bonConges.differees, []);
    assert.ok(!bonConges.reserves.some((r) => r.startsWith('Notion sans effet')));
    assert.ok(!bonConges.horsChamp.some((h) => /designSystem|delivery|Capacité désactivée/.test(h)));
    const markdown = bonEnMarkdown(bonConges);
    assert.ok(markdown.includes('`timers/1` (requise par le modèle)'));
    assert.ok(markdown.includes(`- **Traitements planifiés** : ${descripteur('planification').exploitation[0]}`));
    assert.ok(markdown.indexOf('## Capacités du projet') < markdown.indexOf('## Services et traitements planifiés'), 'la section des capacités précède celle des primitives, qui ne change pas');
  });

  test('Markdown : relevé vide, module non vérifié faute de catalogue', () => {
    assert.ok(capacitesEnMarkdown({ capacites: [] }).includes('Le projet n\'utilise aucune capacité activable et n\'en écrit aucune activation.'));
    const lignes = capacitesEnMarkdown({
      capacites: [{ capacite: 'rh-socle', label: null, level: null, origine: 'catalogue', activee: true, source: 'modules.catalog', verifiee: false, execution: [], usages: [], exploitation: [] }],
    });
    assert.ok(lignes.includes('| `rh-socle` | — | catalogue | déclarée, non vérifiée : sans le catalogue, on ne sait pas si c\'est une capacité | — | — |'), lignes.join('\n'));
  });

  test('decrireCapacites : manifeste sans designSystem au-delà de la couleur principale, du logo et de la police ni delivery, aucun hors du champ', () => {
    const { horsChamp, reserves } = decrireCapacites({ releve: { capacites: [], differees: [] }, projet: { app: { designSystem: { primaryColor: '#000000', logo: 'assets/logo.png', font: 'assets/polices/texte.ttf' } } } });
    assert.deepEqual(horsChamp, []);
    assert.deepEqual(reserves, []);
    // La couleur secondaire n'est appliquée nulle part encore : elle est nommée, et dite réservée aux documents.
    const autre = decrireCapacites({ releve: null, projet: { app: { designSystem: { primaryColor: '#000000', secondaryColor: '#ffffff', logo: 'assets/logo.png' } } } });
    assert.equal(autre.horsChamp[0], 'Système de design du manifeste au-delà des couleurs, du logo et de la police (designSystem : secondaryColor) : le client générique applique la couleur principale, le logo et la police ; la couleur secondaire est réservée à la mise en forme standard des documents, qui n\'existe pas encore (thème et design des cibles, chantier 16).');
  });

  test('decrireCapacites : la phrase d\'exploitation de la police des documents nomme la police déclarée, ou DejaVu Sans', () => {
    const releve = { capacites: [{ capacite: 'documents', origine: 'noyau', activee: true, usages: [{ fichier: 'modules/m/documents.json', chemin: '/documents/d' }] }], differees: [] };
    const police = (exploitation) => exploitation.find((p) => p.startsWith('La police embarquée'));
    const sans = decrireCapacites({ releve, projet: { app: {} } });
    assert.equal(police(sans.capacites[0].exploitation), 'La police embarquée est DejaVu Sans, fournie avec le socle (licence Bitstream Vera, qui en permet l\'embarquement) : le système de design n\'en déclare pas.');
    const avec = decrireCapacites({ releve, projet: { app: { designSystem: { font: 'assets/polices/texte.ttf' } }, ressources: new Map() } });
    assert.equal(police(avec.capacites[0].exploitation), 'La police embarquée est celle du projet, « assets/polices/texte.ttf » : son dépôt vaut déclaration de l\'analyste que sa licence en permet l\'embarquement.');
    assert.equal(avec.capacites[0].exploitation.length, CAPACITES_DU_NOYAU.documents.exploitation.length);
  });

  test('chaque capacité du noyau a ses routes gardées', () => {
    assert.deepEqual(Object.keys(ROUTES_GARDEES).sort(), Object.keys(CAPACITES_DU_NOYAU).sort());
  });
});
