// Aides de la page « Besoin » (src/studio/suggestions-besoin.js et lire-texte.js) : ce qu'une exigence pourrait citer, ce
// dont le besoin ne parle pas, et le texte d'un document Word lu en mémoire.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { memeMot } from '../src/studio/mots.js';
import { ecartsDuBesoin, suggestionsPour } from '../src/studio/suggestions-besoin.js';
import { lireLeDocument, texteDuWord } from '../src/studio/lire-texte.js';
import { ecrireZip } from '../src/tableur/ecrire-zip.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ouvrir = (nom) => ouvrirEspace(`${racine}examples/${nom}`, { catalogue: `${racine}examples/catalogue` });

describe('suggestions pour une exigence', () => {
  test('retrouve une bonne part des liens d\'un besoin déjà relié, cinq propositions au plus, chacune avec sa raison', async () => {
    const e = await ouvrir('conges');
    const { requirements } = e.fichiers.get('requirements.json');
    let vrais = 0;
    let trouves = 0;
    for (const r of requirements) {
      const cites = r.realizedBy;
      r.realizedBy = [];
      const s = suggestionsPour(e, r.id);
      r.realizedBy = cites;
      vrais += cites.length;
      trouves += s.elements.filter((x) => cites.includes(x.reference)).length;
      assert.ok(s.elements.length <= 5 && s.scenarios.length <= 5);
      for (const x of [...s.elements, ...s.scenarios]) assert.ok(x.raison && (x.libelle ?? x.label), JSON.stringify(x));
    }
    assert.ok(trouves / vrais >= 0.5, `${trouves} liens retrouvés sur ${vrais}`);
  });

  test('ne propose jamais ce qui est déjà relié ; un numéro inconnu ne rend rien', async () => {
    const e = await ouvrir('conges');
    for (const r of e.fichiers.get('requirements.json').requirements) {
      const s = suggestionsPour(e, r.id);
      assert.ok(s.elements.every((x) => !r.realizedBy.includes(x.reference)) && s.scenarios.every((x) => !r.verifiedBy.includes(x.id)));
    }
    assert.equal(suggestionsPour(e, 'E404'), null);
  });

  test('rapproche les mots de même famille, pas ceux qui se ressemblent peu', () => {
    assert.ok(memeMot('demande', 'demandes') && memeMot('valide', 'valider'));
    assert.ok(!memeMot('compte', 'comite') && !memeMot('salle', 'salaire'));
  });
});

describe('ce que le besoin ne dit pas', () => {
  test('un scénario ou un objet délié du besoin y paraît ; une liste de référence, jamais', async () => {
    const e = await ouvrir('conges');
    assert.deepEqual(ecartsDuBesoin(e).objets, []);
    const doc = e.fichiers.get('requirements.json');
    for (const x of [...doc.requirements, ...doc.assumptions]) x.realizedBy = (x.realizedBy ?? []).filter((r) => !r.startsWith('conges:entities.DemandeConge'));
    assert.deepEqual(ecartsDuBesoin(e).objets.map((x) => x.nom), ['DemandeConge']);
  });
  test('sans exigence, rien à comparer', async () => {
    assert.deepEqual(ecartsDuBesoin(await ouvrir('gestion-salles')), { fonctionnalites: [], objets: [], scenarios: [] });
  });
});

describe('document Word', () => {
  const word = (corps) => ecrireZip([['word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${corps}</w:body></w:document>`]]);
  const p = (t, avant = '') => `<w:p>${avant}<w:r><w:t>${t}</w:t></w:r></w:p>`;
  test('un paragraphe par ligne, une puce devant une liste, sans le texte supprimé en suivi', () => {
    const liste = '<w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr>';
    assert.equal(texteDuWord(word(`${p('Demandes &amp; congés')}${p('Un agent demande', liste)}<w:p><w:r><w:t>Le chef </w:t></w:r><w:del><w:r><w:delText>refuse</w:delText><w:t>refuse</w:t></w:r></w:del><w:r><w:t>valide</w:t></w:r></w:p><w:p/>`)), 'Demandes & congés\n- Un agent demande\nLe chef valide');
  });
  test('un autre fichier, ou un contenu illisible, est refusé en clair', () => {
    assert.throws(() => texteDuWord(Buffer.from('bonjour')), /ne se lit pas/);
    assert.throws(() => lireLeDocument({ contenu: '<script>' }), /un document est attendu/);
  });
});
