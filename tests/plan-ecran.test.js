// Plan d'un écran par blocs (docs/conception-ecrans-scenarios.md, section 5) : lignes montrées, place d'un composant
// déplacé (à la souris, au clavier, par « Rangé dans »), et le pointeur qu'il a ensuite, comparé à ce qu'écrit
// l'opération deplacerComposant, sur les écrans de tous les projets d'exemple.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { composantsDeLEcran } from '../src/studio/fiches-saisie.js';
import { blocDe, deplacerDUnCran, natureDe, placer, planDeLEcran, typeDe } from '../src/studio/client/plan-ecran.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const f = (bind) => ({ field: { bind } });
const b = (content) => ({ button: { content } });
const CONTENU = [
  { heading: { title: 'Demande', slots: { actions: [b('Envoyer'), b('Annuler')] } } },
  { card: { title: 'Un', content: [{ columns: { cols: 2, content: [f('a'), f('b')] } }] } },
  { card: { title: 'Deux', content: [{ row: { content: [{ col: { content: [f('c')] } }, { col: { content: [f('d')] } }] } }, { table: { relation: 'lignes', bind: ['x'] } }], slots: { footer: [b('Valider')] } } },
  { card: { title: 'Vide', content: [] } },
];
const espaceVide = { fichiers: new Map(), dossier: null };
const lister = (content) => composantsDeLEcran(espaceVide, 'm', { content });
const nom = (c) => { const p = c.attendu[typeDe(c)]; return p.title ?? p.label ?? p.bind ?? p.content; };
const parNom = (liste, n) => liste.find((c) => String(nom(c)) === n && natureDe(c) !== 'autre') ?? liste.find((c) => String(nom(c)) === n);
const texte = (liste) => planDeLEcran(liste).map((l) => `${'  '.repeat(l.niveau)}${l.groupe ?? nom(l.c)}`).join('\n');

/** Applique une place rendue, comme deplacerComposant, et contrôle que le composant est au pointeur annoncé. */
function appliquer(content, source, p) {
  const doc = structuredClone(content);
  const lire = (x) => x.split('/').slice(2).reduce((o, k) => o[k], doc);
  const s = source.split('/'); const liste = s.length === 3 ? doc : lire(s.slice(0, -1).join('/'));
  const cible = p.parent ? (() => { const n = lire(p.parent); const corps = n[Object.keys(n)[0]]; return p.slot ? corps.slots[p.slot] : (corps.content ??= []); })() : doc;
  const [noeud] = liste.splice(Number(s.at(-1)), 1);
  cible.splice(p.position, 0, noeud);
  assert.equal(lire(p.pointeur), noeud, 'le pointeur annoncé est celui du composant déplacé');
  return doc;
}

test('plan : les blocs de l\'analyste, sans rangée ni colonne, les boutons groupés', () => {
  assert.equal(texte(lister(CONTENU)), ['Demande', '  Boutons', '    Envoyer', '    Annuler', 'Un', '  a', '  b', 'Deux', '  c', '  d', '  x', '  Boutons', '    Valider', 'Vide'].join('\n'));
});

test('placer : un champ prend la place de son voisin dans le même conteneur ; blocs, onglets et boutons à leur place', () => {
  const l = lister(CONTENU);
  const p = (n) => parNom(l, n).pointeur;
  let r = placer(l, p('a'), p('d'), 'avant');
  assert.deepEqual([r.parent, r.position], ['/content/2/card/content/0/row/content/1', 0]);
  assert.match(texte(lister(appliquer(CONTENU, p('a'), r))), /Un\n  b\nDeux\n  c\n  a\n  d/);
  // Sur l'en-tête d'une section : son premier champ ; sur une section vide : dedans.
  r = placer(l, p('d'), p('Un'), 'debut');
  assert.match(texte(lister(appliquer(CONTENU, p('d'), r))), /Un\n  d\n  a\n  b/);
  r = placer(l, p('a'), p('Vide'), 'fin');
  assert.equal(r.parent, '/content/3');
  // Une section sur un champ : à côté de la section de ce champ, jamais dedans ; le pointeur tient compte du départ.
  r = placer(l, p('Un'), p('c'), 'avant');
  assert.deepEqual([r.parent, r.position, r.pointeur], ['', 2, '/content/2']);
  assert.match(placer(l, p('a'), p('Envoyer'), 'apres').refus, /boutons/);
  assert.deepEqual(placer(l, p('Un'), p('a'), 'avant'), { surPlace: true });
  assert.deepEqual(placer(l, p('a'), p('b'), 'avant'), { surPlace: true });
  const o = lister([{ tabs: { content: [{ tab: { title: 'A', content: [f('a')] } }, { tab: { title: 'B', content: [f('b')] } }] } }, f('z')]);
  const q = (n) => parNom(o, n).pointeur;
  assert.match(placer(o, q('A'), q('z'), 'apres').refus, /parmi les onglets/);
  assert.equal(placer(o, q('A'), q('b'), 'avant').pointeur, '/content/0/tabs/content/1');
  assert.equal(blocDe(o, q('b')), q('B'));
  assert.equal(blocDe(o, q('z')), '');
});

test('au clavier : un champ traverse les sections, un bloc change de rang, l\'extrémité ne fait rien', () => {
  let contenu = CONTENU;
  let l = lister(contenu);
  let ici = parNom(l, 'a').pointeur;
  const vus = [];
  for (let i = 0; i < 10; i += 1) {
    const r = deplacerDUnCran(l, ici, 'descendre');
    if (!r) break;
    contenu = appliquer(contenu, ici, r); ici = r.pointeur; l = lister(contenu);
    vus.push(texte(l).split('\n').map((x) => x.trim()).filter((x) => x.length < 5 && x !== 'x').join(' '));
  }
  assert.deepEqual(vus, ['Un b a Deux c d Vide', 'Un b Deux a c d Vide', 'Un b Deux c a d Vide', 'Un b Deux c d a Vide', 'Un b Deux c d a Vide', 'Un b Deux c d Vide a']);
  l = lister(CONTENU);
  const un = parNom(l, 'Un').pointeur;
  assert.equal(deplacerDUnCran(l, un, 'monter').pointeur, '/content/0');
  assert.equal(deplacerDUnCran(l, parNom(l, 'Vide').pointeur, 'descendre'), null);
  assert.equal(deplacerDUnCran(l, parNom(l, 'Envoyer').pointeur, 'monter'), null);
});

test('au clavier : un bloc passe par-dessus un groupe d\'onglets entier, sans y entrer', () => {
  const l = lister([{ alert: { title: 'Avis' } }, { tabs: { content: [{ tab: { label: 'A', content: [f('a')] } }, { tab: { label: 'B', content: [] } }] } }, f('z')]);
  assert.equal(deplacerDUnCran(l, '/content/0', 'descendre').pointeur, '/content/1');
  assert.equal(placer(l, '/content/0', parNom(l, 'B').pointeur, 'fin').parent, '/content/1/tabs/content/1');
});

test('écrans des projets d\'exemple : tout déplacement proposé s\'écrit, arrive où il l\'annonce et garde le reste intact', () => {
  let deplacements = 0;
  for (const projet of ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-documents', 'pilote-formulaires']) {
    const espace = ouvrirEspace(join(racine, 'examples', projet), { catalogue: CATALOGUE });
    for (const [fichier, doc] of espace.fichiers) {
      const m = /^modules\/([^/]+)\/features\/[^/]+\/screens\/([^/]+)\.json$/.exec(fichier);
      if (!m) continue;
      const l = composantsDeLEcran(espace, m[1], doc);
      const trie = (d) => composantsDeLEcran(espace, m[1], d).map((c) => JSON.stringify(c.attendu)).sort().join('\n');
      const avant = trie(doc);
      const plan = planDeLEcran(l).filter((x) => x.c);
      for (const x of plan) {
        const cibles = [deplacerDUnCran(l, x.pointeur, 'monter'), deplacerDUnCran(l, x.pointeur, 'descendre'), ...plan.slice(0, 12).flatMap((y) => ['avant', 'apres', 'debut'].map((ou) => placer(l, x.pointeur, y.pointeur, ou)))];
        for (const r of cibles) {
          if (!r || r.refus || r.surPlace) continue;
          const apres = appliquerOperations(espace, [{ op: 'deplacerComposant', module: m[1], ecran: m[2], composant: x.pointeur, attendu: x.c.attendu, ...(r.parent ? { parent: r.parent } : {}), ...(r.slot ? { slot: r.slot } : {}), position: r.position }]);
          const d = (apres?.espace ?? apres).fichiers.get(fichier);
          assert.deepEqual(composantsDeLEcran(espace, m[1], d).find((c) => c.pointeur === r.pointeur)?.attendu, x.c.attendu, `${fichier} ${x.pointeur} → ${r.pointeur}`);
          assert.equal(trie(d), avant);
          deplacements += 1;
        }
      }
    }
  }
  assert.ok(deplacements > 500, String(deplacements));
});
