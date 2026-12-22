// Export d'un tableau au validateur (docs/conception-rapports.md, décision R1 ; docs/validateur.md) : bouton
// d'export et tableau qu'il désigne, étape export d'un scénario, capacité exports/1 et renommage de la règle citée.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { capacitesRequises } from '../src/primitives.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { designeUnTableauAExporter, tableauAExporter, tableauxExportables } from '../src/tableaux-exportes.js';

const chemin = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const CATALOGUE = chemin('examples/catalogue');
const conges = await chargerProjet(chemin('examples/conges'), { catalogue: CATALOGUE });
const BORD = 'modules/conges/features/tableau-de-bord';
const ECRAN = `${BORD}/screens/tableau-absences.json`;
const SCENARIOS = `${BORD}/scenarios.json`;
const bord = (p) => p.modules.get('conges').features.get('tableau-de-bord');
const bouton = (p) => bord(p).screens.get('tableau-absences').document.content[2].columns.content[0].card.slots.actions.button;
const BOUTON = '/content/2/columns/content/0/card/slots/actions/button';
const rang = bord(conges).scenarios.document.scenarios.findIndex((s) => s.id === 'export-des-absences');
const etapes = (p) => bord(p).scenarios.document.scenarios[rang].steps;

const anomalies = (mutation) => {
  const projet = structuredClone(conges);
  mutation(projet);
  return verifierProjet(projet).anomalies.map((a) => [a.gravite, a.code, a.fichier, a.chemin]);
};

describe('bouton d\'export', () => {
  test('target désigne un tableau de l\'écran', () => {
    assert.deepEqual(anomalies(() => {}), []);
    for (const target of ['inconnu', 'jours-par-service']) {
      assert.deepEqual(anomalies((p) => { bouton(p).target = target; }), [['erreur', 'export-sans-tableau', ECRAN, `${BOUTON}/target`]], target);
    }
  });

  test('un tableau à relation ne s\'exporte pas ; sans aucun tableau, le bouton est signalé', () => {
    const contenu = [{ table: { id: 'lignes', relation: 'lignes', bind: ['a'] } }, { 'wf-table': { id: 's', measure: 'count' } }, { card: { content: { table: { bind: ['a'] } } } }];
    assert.deepEqual(tableauxExportables(contenu).map((t) => t.id ?? null), ['s', null]);
    assert.equal(tableauAExporter(contenu).id, undefined, 'la première liste l\'emporte sur une synthèse');
    assert.equal(tableauAExporter(contenu, 's').measure, 'count');
    assert.equal(tableauAExporter(contenu, 'lignes'), null);
    const ecran = 'modules/conges/features/saisir-demandes/screens/demande-list.json';
    const sans = anomalies((p) => {
      const d = p.modules.get('conges').features.get('saisir-demandes').screens.get('demande-list').document;
      const cacher = (n) => { if (Array.isArray(n)) n.forEach(cacher); else if (n && typeof n === 'object') { if (n.table) { n.list = n.table; delete n.table; } Object.values(n).forEach(cacher); } };
      cacher(d.content);
    }).filter(([, code]) => code === 'export-sans-tableau');
    assert.equal(sans.length, 1);
    assert.deepEqual(sans[0].slice(0, 3), ['avertissement', 'export-sans-tableau', ecran]);
  });

  test('target requiert exports/1 ; sans target, aucun modèle ne change', () => {
    assert.ok(resoudreProjet(structuredClone(conges)).modele.capabilities.includes('exports/1'));
    const projet = structuredClone(conges);
    delete bouton(projet).target;
    assert.ok(!resoudreProjet(projet).modele.capabilities.includes('exports/1'));
    assert.deepEqual(capacitesRequises({ screens: { 'm:e': { content: [{ button: { operation: 'export' } }] } } }), []);
    assert.ok(!designeUnTableauAExporter([{ button: { opens: 'x', target: 'y' } }]), 'le target natif d\'un bouton ne compte pas');
  });
});

describe('étape export d\'un scénario', () => {
  test('écran, tableau et règle contrôlés', () => {
    const base = `/scenarios/${rang}/steps/1/export`;
    assert.deepEqual(anomalies((p) => { etapes(p)[1].export.screen = 'inconnu'; }), [['erreur', 'composant-introuvable', SCENARIOS, `${base}/screen`]]);
    assert.deepEqual(anomalies((p) => { etapes(p)[1].export.table = 'inconnu'; }), [['erreur', 'composant-introuvable', SCENARIOS, `${base}/table`]]);
    const [regle] = anomalies((p) => { etapes(p)[1].export.filter = 'inconnue'; });
    assert.deepEqual([regle[0], regle[3]], ['erreur', `${base}/filter`]);
    assert.deepEqual(anomalies((p) => { delete etapes(p)[1].as; }), [['erreur', 'persona-manquant', SCENARIOS, `/scenarios/${rang}/steps/1`]]);
  });

  test('le renommage de la règle la suit', async () => {
    const espace = await ouvrirEspace(chemin('examples/conges'), { catalogue: CATALOGUE });
    const apres = appliquerOperations(espace, [{ op: 'renommer', genre: 'regle', module: 'conges', ancien: 'enAttenteDeValidation', nouveau: 'aValider' }]);
    const doc = (apres.espace ?? apres).fichiers.get(SCENARIOS);
    const s = (doc.document ?? doc).scenarios[rang];
    assert.equal(s.steps[3].export.filter, 'aValider');
  });
});
