// Icônes (docs/icones.md) : bibliothèque et recherche en français, lecture d'un SVG venu de l'extérieur, icônes du
// projet dans le modèle, ses opérations, le modèle résolu, l'API et le rendu.
import { describe, test } from 'node:test';
import { schemaOperations } from '../src/assistant/outils.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliquerOperations, ErreurEdition, proposer } from '../src/edition.js';
import { clonerEspace, ouvrirEspace } from '../src/espace.js';
import { demarrer } from '../src/execution/demarrage.js';
import { ALIAS, dessinDuProjet, FORMES, svgDe } from '../src/icones/dessin.js';
import { bibliotheque, dessinDe, usagesDesIcones } from '../src/icones/index.js';
import { ATTRIBUTS, lireSvg } from '../src/icones/lire-svg.js';
import { CATEGORIES, COURANTES, preparerRecherche } from '../src/icones/recherche.js';
import { controlerModele } from '../src/execution/moteur.js';
import { rendreAvecIcones } from '../src/studio/wf-statique.js';
import { verifierPourAssistant } from '../src/assistant/scenarios.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const projet = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
const svg = (dedans, attrs = 'viewBox="0 0 24 24"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${dedans}</svg>`;
const CARRE = { viewBox: '0 0 24 24', shapes: [['path', { d: 'M4 4h16v16H4z' }]] };
const AJOUT = { op: 'ajouterIcone', icone: 'projet-carre', label: 'Carré', dessin: CARRE };
const refus = (espace, operation, code) => assert.throws(() => appliquerOperations(espace, [operation]), (e) => { assert.ok(e instanceof ErreurEdition, String(e)); assert.equal(e.code, code, e.message); return true; });
const avec = async (...operations) => { const p = await proposer(clonerEspace(projet), operations); assert.deepEqual(p.introduites, []); return p; };

describe('bibliothèque', () => {
  const biblio = bibliotheque();
  const r = preparerRecherche(biblio);
  test('les noms proposés, les alias et les catégories y sont', () => {
    for (const n of [...COURANTES, ...Object.values(ALIAS), ...biblio.mots.flatMap(([, l]) => l)]) assert.ok(biblio.icones[n], n);
    assert.deepEqual([...new Set(Object.values(biblio.icones).map(([c]) => c))].filter((c) => !CATEGORIES[c]), []);
    assert.ok(Object.keys(biblio.icones).every((n) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(n) && !n.startsWith('projet-') && !n.endsWith('-filled')));
  });
  test('chaque tracé n\'est fait que de caractères de tracé', () => {
    const faux = Object.entries(biblio.icones).filter(([, [, , trait, plein]]) => [...trait, ...(plein ?? [])].some((x) => !ATTRIBUTS.d.test(typeof x === 'string' ? x : x[0])));
    assert.deepEqual(faux.map(([n]) => n), []);
  });
  test('un mot français, accordé, sans accent ou approché trouve son icône ; un mot anglais aussi', () => {
    for (const [q, attendue] of [['camion', 'truck'], ['Camions', 'truck'], ['congé', 'beach'], ['conge', 'beach'], ['facture', 'invoice'], ['approuver', 'checks'], ['truck', 'truck'], ['bon de commande', 'shopping-cart']]) assert.ok(r.chercher(q).slice(0, 6).includes(attendue), `${q} : ${r.chercher(q).slice(0, 6)}`);
    assert.deepEqual(r.chercher('xyzzy'), []);
    assert.deepEqual(r.chercher('  '), []);
    assert.ok(r.chercher('Demandes à approuver', true).includes('checks'));
    assert.equal(r.nomDe('truck'), 'Camion');
    assert.equal(r.nomDe('star-filled'), 'Étoile, version pleine');
  });
});

describe('lire un SVG venu de l\'extérieur', () => {
  test('le schéma d\'icons.json et la lecture admettent les mêmes balises, attributs et valeurs', () => {
    const { $defs } = JSON.parse(readFileSync(join(racine, 'schemas/icons.schema.json'), 'utf8'));
    const texte = JSON.stringify($defs);
    const admis = new Set();
    const balises = new Set();
    JSON.parse(texte, (k, v) => { if (k === 'const') balises.add(v); return v; });
    const visiter = (n) => { if (n && typeof n === 'object') { if (Array.isArray(n.prefixItems)) Object.entries(n.prefixItems[1].properties ?? {}).forEach(([a, d]) => { admis.add(a); const motif = d.pattern ?? (d.$ref && $defs[d.$ref.split('/').at(-1)].pattern); assert.equal(motif, ATTRIBUTS[a].source, a); }); Object.values(n).forEach(visiter); } };
    visiter($defs);
    assert.deepEqual([...balises].sort(), Object.keys(FORMES).sort());
    assert.deepEqual([...admis].sort(), Object.keys(ATTRIBUTS).sort());
  });

  test('un fichier piégé n\'apporte que ses formes', () => {
    const l = lireSvg(`<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "M0 0">]>${svg('<script>vol()</script><style>.a{fill:#123456;background:url(https://exemple.test)}</style><a href="https://exemple.test"><path class="a" d="M1 1h2" onclick="vol()"/></a><use href="#x"/><rect width="4" height="4" fill="url(#d)" style="stroke:red;behavior:url(x)"/><animate onbegin="vol()"/>', 'viewBox="0 0 24 24" onload="vol()"')}`);
    assert.deepEqual(l.icone, { viewBox: '0 0 24 24', shapes: [['path', { d: 'M1 1h2', fill: '#123456' }], ['rect', { width: '4', height: '4', stroke: 'red' }]] });
    assert.ok(l.retires.code >= 3 && l.retires.liens >= 1 && l.retires.effets >= 2, JSON.stringify(l.retires));
    assert.doesNotMatch(JSON.stringify(l.icone), /script|on\w+=|href|url\(|exemple/i);
  });
  test('ce qui n\'est pas un dessin est refusé, avec quoi faire', () => {
    for (const [t, dit] of [['bonjour', /pas un dessin SVG/], ['<html></html>', /pas un dessin SVG/], [svg('<path d="M0 0"'), /pas un dessin SVG/], [svg('<image href="data:,"/>'), /photo/], [svg('<foreignObject/>'), /photo/], [svg('<text>A</text>'), /texte/], [svg(''), /aucune forme/], [svg('<g display="none"><path d="M1 1"/></g>'), /aucune forme/], [' '.repeat(70000), /64 Ko/], [svg('<g fill="red">'.repeat(12) + '<path d="M1 1"/>' + '</g>'.repeat(12)), /emboîtent/]]) assert.match(lireSvg(t).refus ?? 'accepté', dit, t.slice(0, 40));
  });
  test('une entrée faite pour durer se lit vite', () => {
    const debut = performance.now();
    for (const t of [`<svg ${'a'.repeat(65000)}`, `<svg ${'a="'.repeat(20000)}`, svg(`<style>${'.a{'.repeat(20000)}</style>`), '<'.repeat(65000), svg(`<path d="${'M'.repeat(60000)}!"/>`), svg(`<path transform="${'scale(1) '.repeat(6000)}!"/>`)]) lireSvg(t);
    assert.ok(performance.now() - debut < 2000, `${performance.now() - debut} ms`);
  });
  test('le dessin prend la couleur du texte ; son blanc devient un trou', () => {
    const { icone } = lireSvg(svg('<path d="M1 1h9v9z" fill="#14532D"/><rect x="2" y="2" width="3" height="3" fill="#fff"/>'));
    const html = svgDe(dessinDuProjet(icone), { id: 'm' });
    assert.match(html, /<mask id="m"/);
    assert.match(html, /fill="currentColor" mask="url\(#m\)"/);
    assert.doesNotMatch(html, /14532D/);
    assert.match(svgDe(dessinDuProjet({ ...icone, ownColors: true })), /14532D/);
  });
  test('svgDe n\'écrit que ce qu\'il connaît, même d\'un projet mal formé', () => {
    const html = svgDe({ viewBox: '0 0 1 1"><script>', attrs: { onload: 'vol()', fill: 'red"><x' }, shapes: [['script', { d: 'x' }], ['path', { d: '"><img src=x>', 'x onload': 'vol()', fill: 'url(https://exemple.test)', href: 'x' }]] });
    assert.doesNotMatch(html, /<script|<img|onload|href|exemple/);
  });
});

describe('icônes du projet', () => {
  test('ajoutée, choisie, renommée, puis retirée quand plus rien ne l\'emploie', async () => {
    const entree = Object.entries(projet.fichiers.get('modules/reservations/features/reserver-salle/feature.json').menu)[0][1];
    const poser = (icon) => ({ op: 'modifierEntreeMenu', module: 'reservations', fonctionnalite: 'reserver-salle', entree: entree.id, changements: { icon } });
    const { espace, changements } = await avec(AJOUT, poser('projet-carre'));
    assert.ok(changements.some((c) => /Carré/.test(c.resume)), JSON.stringify(changements.map((c) => c.resume)));
    assert.deepEqual(usagesDesIcones(espace).get('projet-carre').map((u) => [u.sorte, u.label]), [['entree', entree.label]]);
    refus(espace, { op: 'supprimerIcone', icone: 'projet-carre' }, 'icone-utilisee');
    refus(espace, AJOUT, 'icone-existante');
    const change = appliquerOperations(espace, [{ op: 'modifierIcone', icone: 'projet-carre', changements: { label: 'Bloc', couleursPropres: true } }]).espace;
    assert.deepEqual(change.fichiers.get('icons.json').icons['projet-carre'], { label: 'Bloc', ownColors: true, ...CARRE });
    const apres = appliquerOperations(change, [poser('truck-delivery'), { op: 'supprimerIcone', icone: 'projet-carre' }]).espace;
    assert.ok(!apres.fichiers.has('icons.json'));
  });
  test('le serveur rejuge le dessin : rien n\'entre hors du schéma', () => {
    for (const shapes of [[['script', {}]], [['path', { d: 'M0 0', onclick: 'vol()' }]], [['path', { d: 'M0 0', fill: 'url(https://exemple.test)' }]], []]) refus(projet, { ...AJOUT, dessin: { viewBox: '0 0 24 24', shapes } }, 'icone-invalide');
    refus(projet, { ...AJOUT, dessin: { ...CARRE, viewBox: '0 0 0 24' } }, 'icone-invalide');
    refus(projet, { ...AJOUT, dessin: { viewBox: '0 0 24 24', shapes: Array.from({ length: 4000 }, () => ['path', { d: 'M4 4h16v16H4z' }]) } }, 'icone-invalide');
    refus(projet, { ...AJOUT, dessin: { ...CARRE, svg: '<svg/>' } }, 'parametres-invalides');
    refus(projet, { ...AJOUT, icone: 'truck' }, 'parametres-invalides');
    refus(projet, { op: 'modifierIcone', icone: 'projet-absente', changements: { label: 'X' } }, 'icone-inconnue');
    refus(projet, { op: 'ajouter', fichier: 'icons.json', chemin: '/icons/projet-x', valeur: {} }, 'icones-reservees');
  });
  test('l\'assistant ne peut pas en importer', () => assert.throws(() => verifierPourAssistant({ operations: [AJOUT] }, projet), (e) => e.code === 'reserve-a-l-analyste'));
  test('une icône inconnue est une anomalie, dans le menu comme dans un écran', async () => {
    const p = await proposer(clonerEspace(projet), [{ op: 'modifierEntreeMenu', module: 'reservations', fonctionnalite: 'reserver-salle', entree: projet.fichiers.get('modules/reservations/features/reserver-salle/feature.json').menu[0].id, changements: { icon: 'projet-absente' } }]);
    assert.ok(p.introduites.some((a) => a.code === 'icone-inconnue'), JSON.stringify(p.introduites));
  });
});

test('modèle résolu et API : les dessins des seules icônes employées, les mêmes pour tous', async () => {
  const { modele, api } = await demarrer(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
  const cites = new Set(modele.menu.flatMap((g) => [g.icon, ...g.items.map((e) => e.icon)]).filter(Boolean));
  assert.ok(cites.size > 0 && [...cites].every((n) => modele.icons[n]));
  assert.ok(Object.keys(modele.icons).length < 40);
  assert.deepEqual(modele.icons[[...cites][0]], dessinDe([...cites][0]));
  const [persona] = Object.keys(api.traiter({ methode: 'GET', chemin: '/api/essai/personas' }).corps.personas);
  assert.deepEqual(api.traiter({ methode: 'GET', chemin: '/api/meta/app', identifiant: persona }).corps.icons, modele.icons);
  assert.doesNotThrow(() => controlerModele(modele));
});

test('rendu du studio : l\'icône d\'un bouton, d\'une liste et du projet se dessinent', () => {
  const html = rendreAvecIcones([{ button: { icon: 'truck', content: 'Livrer' } }, { button: { icon: 'projet-carre', content: 'Bloc' } }], { 'projet-carre': dessinDuProjet(CARRE) });
  assert.equal(html.match(/<svg/g).length, 2);
  assert.match(html, /M4 4h16v16H4z/);
});

test('l\'assistant ne reçoit pas la description des opérations qui lui sont refusées', () => {
  const noms = schemaOperations().oneOf.map((v) => v.properties.op.const);
  assert.ok(noms.includes('ajouterGroupeMenu'));
  assert.deepEqual(noms.filter((n) => /Icone$/.test(n)), []);
});
