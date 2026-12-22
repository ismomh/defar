// Vues d'une liste et mode d'ouverture (docs/conception-vues-et-ouverture.md) : schéma, validateur, résolution,
// renommages, scénarios et maquettes, sur des copies modifiées de suivi-achats.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { ouvrirEspace } from '../src/espace.js';
import { renommerDansEspace } from '../src/references.js';
import { creerAjv, valider } from '../src/schemas.js';
import { vueDeLEcran } from '../src/vues.js';

const chemin = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const CATALOGUE = chemin('examples/catalogue');
const ECRAN = 'modules/achats/features/traiter-commandes/screens/commande-list.json';
const SCENARIOS = 'modules/achats/features/traiter-commandes/scenarios.json';
const TABLE = '/content/1/table';
const VUES = () => [
  { name: 'toutes', label: 'Toutes' },
  { name: 'a-commander', label: 'À commander', filter: 'aCommander', sort: ['dateBesoin'] },
  { name: 'en-livraison', label: 'En livraison', filter: 'commandesEnCours', sort: ['-fournisseur.raisonSociale'] },
];
const achats = await chargerProjet(chemin('examples/suivi-achats'), { catalogue: CATALOGUE });

const documentDe = (p, id = 'commande-list') => p.modules.get('achats').features.get('traiter-commandes').screens.get(id).document;
const retirerLesVuesDesScenarios = (p) => {
  for (const s of p.modules.get('achats').features.get('traiter-commandes').scenarios.document.scenarios) s.steps = s.steps.filter((e) => e.view === undefined);
};
const avec = (corps, muter = () => {}) => {
  const projet = structuredClone(achats);
  // L'exemple a ses propres vues : on repart d'un tableau sans vues ni ouverture proposée.
  const { views, open, ...table } = documentDe(projet).content[1].table;
  documentDe(projet).content[1].table = { ...table, ...corps };
  if (corps.views === undefined) retirerLesVuesDesScenarios(projet);
  muter(projet);
  return projet;
};
const anomalies = (projet) => verifierProjet(projet).anomalies.map((a) => [a.code, a.fichier, a.chemin]);

describe('schéma', () => {
  const ajv = creerAjv();
  const erreurs = (corps) => valider(ajv, 'screen', documentDe(avec(corps))).erreurs?.length ?? 0;
  test('de deux à huit vues, nommées et libellées', () => {
    assert.equal(erreurs({ views: VUES(), open: 'split' }), 0);
    for (const views of [VUES().slice(0, 1), Array.from({ length: 9 }, (_, i) => ({ name: `v${i}`, label: 'V' })), [{ name: 'A faire', label: 'x' }, VUES()[0]], [{ name: 'a' }, VUES()[0]], [{ ...VUES()[0], bind: ['objet'] }, VUES()[1]]]) {
      assert.notEqual(erreurs({ views }), 0, JSON.stringify(views).slice(0, 60));
    }
  });
});

describe('validateur', () => {
  test('des vues justes ne sont pas signalées', () => assert.deepEqual(anomalies(avec({ views: VUES(), open: 'split' })), []));

  test('règle, tri et nom d\'une vue', () => {
    const cas = [
      [(v) => { v[1].filter = 'inconnue'; }, 'regle-inconnue', '1/filter'],
      [(v) => { v[1].sort = ['inconnu']; }, 'reference-inconnue', '1/sort/0'],
      [(v) => { v[2].name = 'toutes'; }, 'vue-en-double', '2/name'],
    ];
    for (const [muter, code, ou] of cas) {
      const views = VUES();
      muter(views);
      assert.deepEqual(anomalies(avec({ views })), [[code, ECRAN, `${TABLE}/views/${ou}`]], code);
    }
    const autre = VUES();
    autre[1].filter = 'fournisseursActifs';
    assert.deepEqual(anomalies(avec({ views: autre })).map(([, f, c]) => [f, c]), [[ECRAN, `${TABLE}/views/1/filter`]], 'règle d\'une autre entité');
  });

  test('des vues sans liste à restreindre sont refusées', () => {
    assert.deepEqual(anomalies(avec({ views: VUES(), selectable: true })), [['vues-sans-liste', ECRAN, `${TABLE}/views`]]);
    const bouton = avec({}, (p) => { documentDe(p).content.push({ button: { content: 'Ici', views: VUES() } }); });
    assert.deepEqual(anomalies(bouton), [['vues-sans-liste', ECRAN, '/content/4/button/views']]);
  });

  test('open : une des quatre places, et une fiche à ouvrir', () => {
    for (const open of ['side', 'split', 'center', 'page']) assert.deepEqual(anomalies(avec({ open })), [], open);
    assert.deepEqual(anomalies(avec({ open: 'left' })), [['ouverture-invalide', ECRAN, `${TABLE}/open`]]);
    assert.deepEqual(anomalies(avec({ open: 'side', screen: 'fournisseur-detail' })), [['ouverture-sans-fiche', ECRAN, `${TABLE}/open`]]);
    assert.deepEqual(anomalies(avec({ open: 'side', screen: undefined }, (p) => { delete documentDe(p).content[1].table.screen; })), [], 'fiche générée');
  });

  test('un scénario ne cite qu\'une vue déclarée', () => {
    const citer = (view) => avec({ views: VUES() }, (p) => {
      p.modules.get('achats').features.get('traiter-commandes').scenarios.document.scenarios[0].steps.push({ as: 'fatou', list: 'DemandeAchat', screen: 'commande-list', view, expect: { count: 1 } });
    });
    assert.deepEqual(anomalies(citer('a-commander')), []);
    const [[code, fichier, ou]] = anomalies(citer('perdue'));
    assert.deepEqual([code, fichier, ou.split('/').at(-1)], ['vue-introuvable', SCENARIOS, 'view']);
  });
});

test('résolution : la règle d\'une vue porte son module', () => {
  const { modele } = resoudreProjet(avec({ views: VUES(), open: 'split' }));
  const { table } = modele.screens['achats:commande-list'].content[1];
  assert.equal(table.open, 'split');
  assert.deepEqual(table.views.map((v) => v.filter), [undefined, 'achats:aCommander', 'achats:commandesEnCours']);
  assert.equal(vueDeLEcran(modele.screens['achats:commande-list'].content, 'en-livraison').label, 'En livraison');
});

test('renommages : la règle et le tri d\'une vue suivent, à travers l\'entité propre du composant', () => {
  const ouvrir = (corps) => {
    const e = ouvrirEspace(chemin('examples/suivi-achats'), { catalogue: CATALOGUE });
    const doc = structuredClone(e.fichiers.get(ECRAN));
    Object.assign(doc.content[1].table, corps);
    e.fichiers.set(ECRAN, doc);
    return e;
  };
  const vues = (e) => e.fichiers.get(ECRAN).content[1].table.views;
  const regle = ouvrir({ views: VUES() });
  renommerDansEspace(regle, { genre: 'regle', module: 'achats', ancien: 'aCommander', nouveau: 'resteACommander' });
  assert.equal(vues(regle)[1].filter, 'resteACommander');
  const membre = ouvrir({ views: VUES() });
  renommerDansEspace(membre, { genre: 'membre', module: 'achats', entite: 'DemandeAchat', ancien: 'dateBesoin', nouveau: 'besoinLe' });
  assert.deepEqual(vues(membre)[1].sort, ['besoinLe']);
  const autre = ouvrir({ entity: 'Fournisseur', views: [{ name: 'a', label: 'A', sort: ['raisonSociale'] }, { name: 'b', label: 'B', sort: ['-raisonSociale'] }] });
  renommerDansEspace(autre, { genre: 'membre', module: 'achats', entite: 'Fournisseur', ancien: 'raisonSociale', nouveau: 'raison' });
  assert.deepEqual(vues(autre).map((v) => v.sort[0]), ['raison', '-raison']);
});

test('scénario : la liste d\'une vue, son filtre ajouté à celui du tableau et à celui de l\'étape', async () => {
  const liste = (plus, expect) => ({ as: 'fatou', list: 'DemandeAchat', screen: 'commande-list', ...plus, expect });
  const { modele, essai } = resoudreProjet(avec({ views: VUES() }, (p) => {
    p.modules.get('achats').features.get('traiter-commandes').scenarios.document.scenarios = [{
      id: 'vues', label: 'Vues des commandes', steps: [
        liste({ view: 'toutes' }, { count: 2 }),
        liste({ view: 'a-commander' }, { count: 1, contains: ['ordinateurs'] }),
        liste({ view: 'en-livraison' }, { count: 1, contains: ['fauteuils'] }),
        liste({ view: 'en-livraison', filter: 'aCommander' }, { count: 0 }),
      ],
    }];
  }));
  const moteur = creerMoteur(modele, { essai });
  moteur.reinitialiser();
  const { resultats } = await jouerScenarios({ transport: transportLocal(creerApi(moteur)), modele, essai, scenario: 'vues' });
  assert.deepEqual(resultats.filter((r) => r.id.endsWith('vues')).flatMap((r) => r.etapes.filter((e) => !e.ok)), []);
  assert.ok(resultats.some((r) => r.id.endsWith('vues') && r.ok));
});
