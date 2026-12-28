// Mettre des blocs et des champs côte à côte (src/studio/agencement-ecran.js) : les opérations rendues sont jouées par
// la vraie bibliothèque d'édition, gardes comprises, sur les écrans de tous les projets d'exemple.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { composantsDeLEcran } from '../src/studio/fiches-saisie.js';
import { planDeLEcran, recoit, typeDe } from '../src/studio/plan-ecran.js';
import { agencer, champsMelanges, elargir, LARGEURS, largeurDe, rangerLesChamps } from '../src/studio/agencement-ecran.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const f = (bind) => ({ field: { bind } });
const carte = (title, content = []) => ({ card: { title, content } });
const cols = (n, content) => ({ columns: { cols: n, content } });
const kpi = (label) => ({ kpi: { label } });
const FICHIER = 'modules/m/features/x/screens/e.json';
const espaceDe = (content) => ({ dossier: null, fichiers: new Map([['modules/m/module.json', { name: 'm' }], ['app.json', { modules: { local: ['m'] } }], [FICHIER, { id: 'e', template: 'form', content }]]) });
const ficheDe = (espace, fichier = FICHIER) => { const [, module, , , , nom] = fichier.split('/'); return { module, nom: nom.replace('.json', ''), composants: composantsDeLEcran(espace, module, espace.fichiers.get(fichier)) }; };
/** Écran après les opérations rendues ; le composant posé est bien au pointeur annoncé. */
function jouer(espace, r, fichier = FICHIER) {
  assert.ok(r.operations, r.refus ?? 'sur place');
  assert.ok(r.operations.length <= 41, 'une seule saisie');
  const apres = appliquerOperations(espace, r.operations);
  const doc = (apres.espace ?? apres).fichiers.get(fichier);
  return { doc, choisi: r.choisir.split('/').slice(2).reduce((o, k) => o[k], doc.content) };
}
const court = (n) => { const [t] = Object.keys(n); const c = n[t]; return t === 'field' ? c.bind : t === 'columns' ? [c.cols, ...c.content.map(court)] : t === 'card' ? { [c.title]: c.content.map(court) } : c.label ?? t; };
/** Joue un geste sur un contenu ; `qui` et `ou` sont des pointeurs. */
const essai = (content, geste) => { const e = espaceDe(content); return jouer(e, geste(ficheDe(e))).doc.content.map(court); };

test('un champ se pose à côté d\'un autre : la rangée se crée, se remplit ou se partage', () => {
  const S = '/content/0/card/content';
  assert.deepEqual(essai([carte('S', [f('a'), f('b'), f('c')])], (x) => agencer(x, `${S}/2`, `${S}/0`, 'droite')), [{ S: [[2, 'a', 'c'], 'b'] }]);
  assert.deepEqual(essai([carte('S', [f('a'), f('b')])], (x) => agencer(x, { noeud: f('n') }, `${S}/1`, 'gauche')), [{ S: ['a', [2, 'n', 'b']] }]);
  // Une rangée incomplète se remplit ; une seule rangée pleine s'élargit ; entre d'autres, les deux forment la leur.
  assert.deepEqual(essai([carte('S', [cols(2, [f('a')])])], (x) => agencer(x, { noeud: f('n') }, `${S}/0/columns/content/0`, 'droite')), [{ S: [[2, 'a', 'n']] }]);
  assert.deepEqual(essai([carte('S', [cols(2, [f('a'), f('b')])])], (x) => agencer(x, { noeud: f('n') }, `${S}/0/columns/content/1`, 'droite')), [{ S: [[3, 'a', 'b', 'n']] }]);
  assert.deepEqual(essai([carte('S', [cols(2, ['a', 'b', 'c', 'd', 'e'].map(f))])], (x) => agencer(x, { noeud: f('n') }, `${S}/0/columns/content/3`, 'droite')), [{ S: [[2, 'a', 'b'], [2, 'd', 'n'], [2, 'c', 'e']] }]);
});

test('un bloc prend toute la largeur au-dessus ou au-dessous, et les sections se partagent la place', () => {
  const deux = [cols(2, [carte('A'), carte('B')])];
  assert.deepEqual(essai(deux, (x) => agencer(x, { noeud: carte('N') }, '/content/0/columns/content/0', 'apres')), [[2, { A: [] }, { B: [] }], { N: [] }]);
  assert.deepEqual(essai(deux, (x) => agencer(x, '/content/0/columns/content/1', '/content/0/columns/content/0', 'avant')), [{ B: [] }, { A: [] }], 'celui qui reste seul reprend toute la largeur');
  assert.deepEqual(essai([carte('A'), carte('B')], (x) => agencer(x, '/content/1', '/content/0', 'gauche')), [[2, { B: [] }, { A: [] }]]);
  assert.deepEqual(essai([cols(4, [kpi('1'), kpi('2')])], (x) => agencer(x, { noeud: kpi('n') }, '/content/0/columns/content/0', 'apres')), [[4, '1', 'n', '2']], 'un indicateur rejoint les autres');
  assert.deepEqual(essai([carte('A', [f('a')]), carte('B')], (x) => agencer(x, '/content/0/card/content/0', '/content/1', 'dedans')), [{ A: [] }, { B: ['a'] }]);
});

test('la largeur : toute, la moitié, un tiers, et l\'on revient', () => {
  const S = '/content/0/card/content';
  const g = [carte('S', [cols(2, ['a', 'b', 'c'].map(f))])];
  assert.equal(largeurDe(ficheDe(espaceDe(g)).composants, `${S}/0/columns/content/1`), 'moitie');
  assert.deepEqual(essai(g, (x) => elargir(x, `${S}/0/columns/content/1`, 'toute')), [{ S: [[2, 'a'], 'b', [2, 'c']] }]);
  assert.deepEqual(essai([carte('S', [f('a'), f('b')])], (x) => elargir(x, `${S}/0`, 'moitie')), [{ S: [[2, 'a'], 'b'] }]);
  assert.deepEqual(essai([carte('S', [cols(2, [f('a')]), f('b')])], (x) => elargir(x, `${S}/1`, 'moitie')), [{ S: [[2, 'a', 'b']] }], 'deux demi-largeurs se mettent côte à côte');
  const m = [carte('S', [cols(2, [f('a')]), f('b'), cols(3, [f('c')])])];
  assert.equal(champsMelanges(ficheDe(espaceDe(m)), '/content/0'), true);
  assert.deepEqual(essai(m, (x) => rangerLesChamps(x, '/content/0', 2)), [{ S: [[2, 'a', 'b', 'c']] }]);
  assert.equal(champsMelanges(ficheDe(espaceDe([carte('S', [f('a'), { table: { bind: ['x'] } }, cols(2, [f('b')])])])), '/content/0'), false);
});

test('ce qui ne va pas là est refusé, avec sa raison', () => {
  const x = ficheDe(espaceDe([carte('A', [f('a')]), carte('B', [f('b')])]));
  assert.match(agencer(x, '/content/0/card/content/0', '/content/1', 'gauche').refus, /champ/);
  assert.match(agencer(x, '/content/0', '/content/1', 'dedans').refus, /section/);
  assert.match(agencer(x, '/content/0', '/content/0/card/content/0', 'dedans').refus, /lui-même/);
  assert.match(agencer(x, '/content/9', '/content/0', 'avant').refus, /relisez/);
  assert.deepEqual(agencer(x, '/content/0', '/content/0', 'droite'), { surPlace: true });
});

test('sur tous les écrans d\'exemple : rien ne se perd, et le voisin demandé est le voisin obtenu', () => {
  const feuilles = (l) => [l].flat().flatMap((n) => { if (typeof n !== 'object' || !n) return [String(n)]; const [t] = Object.keys(n); const c = n[t] ?? {}; return [...(['columns', 'row'].includes(t) ? [] : [t]), ...(Array.isArray(c.content) ? feuilles(c.content) : []), ...Object.values(c.slots ?? {}).flatMap(feuilles)]; }).sort();
  const vides = (l) => (JSON.stringify(l).match(/"(columns|row)":\{[^{}[\]]*"content":\[\]/g) ?? []).length;
  let joues = 0;
  for (const projet of readdirSync(join(racine, 'examples')).filter((p) => !['catalogue', 'guichet-epreuve'].includes(p))) {
    const espace = ouvrirEspace(join(racine, 'examples', projet), { catalogue: join(racine, 'examples/catalogue') });
    for (const [fichier, doc] of espace.fichiers) {
      if (!/\/screens\//.test(fichier)) continue;
      const fiche = ficheDe(espace, fichier);
      const lignes = planDeLEcran(fiche.composants).filter((l) => l.c);
      const m = fichier.split('/')[1];
      const petit = { dossier: null, fichiers: new Map([[`modules/${m}/module.json`, { name: m }], ['app.json', { modules: { local: [m] } }], [fichier, doc]]) };
      lignes.forEach((s, i) => {
        // Chaque composant contre quelques autres, pas tous : les mêmes formes se répètent.
        for (const c of lignes.filter((_, j) => j !== i && (i * 7 + j) % 5 === 0)) for (const cote of ['avant', 'apres', 'gauche', 'droite', 'dedans']) {
          if (cote === 'dedans' && !recoit(c.c)) continue;
          const r = agencer(fiche, s.pointeur, c.pointeur, cote);
          if (!r.operations) continue;
          const { doc: apres, choisi } = jouer(petit, r, fichier);
          joues += 1;
          assert.deepEqual([typeDe(s.c), feuilles(apres.content)], [Object.keys(choisi)[0], feuilles(doc.content)], `${fichier} : ${s.pointeur} ${cote} ${c.pointeur}`);
          if (s.nature !== 'bouton') assert.equal(vides(apres.content), vides(doc.content), `aucune rangée vide : ${fichier} ${s.pointeur} ${cote} ${c.pointeur}`);
        }
        for (const l of Object.keys(LARGEURS)) {
          const r = elargir(fiche, s.pointeur, l);
          if (!r.operations) continue;
          const { doc: apres } = jouer(petit, r, fichier);
          joues += 1;
          assert.deepEqual(feuilles(apres.content), feuilles(doc.content));
          assert.equal(largeurDe(ficheDe({ fichiers: new Map([[fichier, apres]]) }, fichier).composants, r.choisir), l);
        }
      });
    }
  }
  assert.ok(joues > 1000, `${joues} gestes joués`);
});
