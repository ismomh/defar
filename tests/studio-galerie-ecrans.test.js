// Galerie des écrans du studio : qui voit chaque écran, la personne montrée, l'image de chacun, et ce qui est à corriger.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { galerieDesEcrans, vignetteDEcran } from '../src/studio/apercu.js';
import { ecransACorriger } from '../src/studio/reglages-ecran.js';

const OPTIONS = { catalogue: 'examples/catalogue' };
const ouvrir = (nom) => ouvrirEspace(`examples/${nom}`, OPTIONS);
const DETAIL = { module: 'achats', fonctionnalite: 'demander-achat', ecran: 'demande-detail' };

test('chaque écran du projet a une personne qui le voit et son image', async () => {
  const espace = ouvrir('suivi-achats');
  const g = await galerieDesEcrans(espace, OPTIONS);
  assert.equal(g.ecrans.length, [...espace.fichiers.keys()].filter((f) => /\/screens\//.test(f)).length);
  for (const e of g.ecrans) {
    assert.ok(e.voient.includes(e.persona), `${e.ecran} : montré par quelqu'un qui le voit`);
    const { rendu } = await vignetteDEcran(espace, e, OPTIONS);
    assert.match(rendu, /data-noeud=/, `${e.ecran} : une image`);
    assert.doesNotMatch(rendu, /<script/i);
  }
  assert.equal(g.ecrans.find((e) => e.ecran === DETAIL.ecran).modele, 'form');
});

test('peu de personnes suffisent, même sur un grand projet', async () => {
  const g = await galerieDesEcrans(ouvrir('guichet-epreuve'), OPTIONS);
  assert.equal(g.ecrans.length, 69);
  assert.ok(new Set(g.ecrans.map((e) => e.persona)).size <= 6);
});

test('un jeu d\'essai qui ne se charge pas : les écrans se montrent sans données', async () => {
  const espace = ouvrir('suivi-achats');
  const casse = appliquerOperations(espace, [{ op: 'ajouterAttribut', module: 'achats', entite: 'DemandeAchat', nom: 'motifEssai', definition: { type: 'text', label: 'Motif', required: true } }], OPTIONS).espace;
  const g = await galerieDesEcrans(casse, OPTIONS);
  assert.equal(g.ecrans.length, 15);
  assert.match((await vignetteDEcran(casse, DETAIL, OPTIONS)).rendu, /data-noeud=/);
});

test('un écran à corriger est compté', () => {
  const espace = ouvrir('suivi-achats');
  assert.deepEqual(ecransACorriger(espace), {});
  const doc = espace.fichiers.get('modules/achats/features/demander-achat/screens/demande-detail.json');
  const sans = (l) => l.flatMap((n) => { const [t, c] = Object.entries(n)[0]; if (t === 'field' && c.bind === 'objet') return []; return [{ [t]: { ...c, ...(Array.isArray(c.content) ? { content: sans(c.content) } : {}) } }]; });
  espace.fichiers.set('modules/achats/features/demander-achat/screens/demande-detail.json', { ...doc, content: sans(doc.content) });
  assert.equal(ecransACorriger(espace)['achats/demander-achat/demande-detail'] >= 1, true);
});
