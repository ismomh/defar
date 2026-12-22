// Studio Web : la table fermée des routes (src/studio-web/droits.js) couvre toutes celles du studio d'un projet, et
// chaque route est jouée avec chaque droit à travers la passerelle (docs/conception-studio-web.md, W3 et section 6).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permet, regleDeLaRoute, ROUTES } from '../src/studio-web/droits.js';
import { ouvrirBanc } from './studio-web/banc.js';

/** Une adresse d'exemple par alternative d'un motif de route simple : « (a|b) », « (…)? », « p\d+ ». */
function exemples(motif) {
  let formes = [motif.replace(/^\^|\$$/g, '').replaceAll('\\/', '/')];
  const groupe = /\(((?:[^()]|\([^()]*\))*)\)(\??)/;
  while (formes.some((f) => groupe.test(f))) {
    formes = formes.flatMap((f) => {
      const m = groupe.exec(f);
      if (!m) return [f];
      let niveau = 0;
      const choix = [''];
      for (const c of m[1]) {
        if (c === '(') niveau += 1;
        if (c === ')') niveau -= 1;
        if (c === '|' && !niveau) choix.push(''); else choix[choix.length - 1] += c;
      }
      return [...choix, ...(m[2] ? [''] : [])].map((x) => f.slice(0, m.index) + x + f.slice(m.index + m[0].length));
    });
  }
  return formes.map((f) => f.replaceAll('p\\d+', 'p1').replaceAll('[^/]+', 'x').replaceAll('[A-Za-z][A-Za-z0-9-]*', 'h1'));
}

/** Routes que sert src/studio/serveur.js, lues dans sa source. */
function routesDuStudio() {
  const source = readFileSync(new URL('../src/studio/serveur.js', import.meta.url), 'utf8');
  const routes = [];
  for (const m of source.matchAll(/methode === '([A-Z]+)' && chemin === '(\/api\/[^']+)'/g)) routes.push([m[1], m[2]]);
  // « m = /motif/.exec(chemin); if (methode === 'X' && m) »
  for (const m of source.matchAll(/m = \/(\^\\\/api.*?\$)\/\.exec\(chemin\);\s*if \(methode === '([A-Z]+)' && m\)/g)) for (const e of exemples(m[1])) routes.push([m[2], e]);
  // Aucune route n'échappe à cette lecture : chaque motif et chaque égalité de la source est compté.
  const ecrits = source.match(/chemin === '\/api\/[^']+'|\/\^\\\/api[^\n]*?\$\/\.exec\(chemin\)/g).length;
  const lus = [...source.matchAll(/methode === '[A-Z]+' && chemin === '\/api\/[^']+'|m = \/\^\\\/api.*?\$\/\.exec\(chemin\);\s*if \(methode === '[A-Z]+' && m\)/g)].length;
  return { routes, ecrits, lus };
}

describe('Studio Web : table des routes', () => {
  test('toute route du studio d\'un projet est dans la table', () => {
    const { routes, ecrits, lus } = routesDuStudio();
    // Hors de cette lecture : /api/flux (servi avant l'API) et les gardes de l'en-tête (dépôt, ticket).
    const source = readFileSync(new URL('../src/studio/serveur.js', import.meta.url), 'utf8');
    const flux = (source.match(/\(chemin === '\/api\/flux'\)/g) ?? []).length;
    assert.equal(lus + flux, ecrits, 'une route de serveur.js est écrite sous une forme que ce test ne lit pas');
    assert.ok(routes.length > 45, `${routes.length} routes lues`);
    const absentes = routes.filter(([m, c]) => !regleDeLaRoute(m, c)).map((r) => r.join(' '));
    assert.deepEqual(absentes, [], 'routes à classer dans src/studio-web/droits.js');
  });

  test('ce qui n\'est pas dans la table n\'a pas de règle', () => {
    for (const [m, c] of [['GET', '/api/inconnue'], ['DELETE', '/api/projet'], ['POST', '/api/projet'], ['GET', '/api/brouillon/publier'], ['GET', '/api/projet/'], ['GET', '//api/projet']]) assert.equal(regleDeLaRoute(m, c), null, `${m} ${c}`);
    assert.equal(permet(null, 'lire'), false);
    assert.deepEqual([permet('lecteur', 'assistant'), permet('concepteur', 'assistant')], [false, true], 'et une autorisation à part, vérifiée ailleurs');
  });
});

describe('Studio Web : chaque route avec chaque droit', () => {
  let banc;
  const qui = {};
  before(async () => {
    banc = await ouvrirBanc();
    banc.admettre('awa', 'moussa', 'fatou', 'paul');
    await banc.installer('gestion-salles', { moussa: 'responsable', awa: 'concepteur', fatou: 'lecteur' });
    for (const n of ['awa', 'moussa', 'fatou', 'paul', 'oumar']) qui[n] = await banc.connecter(n);
  });
  after(() => banc.fermer());

  test('la table s\'applique, et un non-membre ne distingue rien', async () => {
    const attendu = { fatou: 'lecteur', awa: 'concepteur', moussa: 'responsable' };
    for (const [methode, motif, acte] of ROUTES) {
      for (const chemin of exemples(motif.source)) {
        if (chemin === '/api/flux') continue; // liaison durable, éprouvée à part
        const adresse = `/p/gestion-salles${chemin}`;
        // Le non-membre et l'administrateur (qui n'est membre de rien) : la réponse d'un projet qui n'existe pas.
        const absent = await qui.paul.appeler(methode, `/p/projet-absent${chemin}`);
        for (const n of ['paul', 'oumar']) {
          const r = await qui[n].appeler(methode, adresse);
          assert.equal(r.status, 404, `${n} ${methode} ${chemin}`);
          assert.deepEqual(r.corps, absent.corps);
        }
        assert.equal((await banc.navigateur().appeler(methode, adresse)).status, 401, `sans session ${methode} ${chemin}`);
        for (const [n, droit] of Object.entries(attendu)) {
          if (permet(droit, acte)) continue; // les actes permis sont joués dans studio-web.test.js
          const r = await qui[n].appeler(methode, adresse);
          assert.equal(r.status, 403, `${n} ${methode} ${chemin}`);
          assert.equal(r.corps.code, 'droit-insuffisant');
        }
        if (permet('lecteur', acte) && methode === 'GET') {
          const r = await qui.fatou.appeler(methode, adresse);
          assert.ok(![401, 403].includes(r.status), `${methode} ${chemin} : ${r.status}`);
        }
      }
    }
    assert.equal((await qui.moussa.appeler('GET', '/p/gestion-salles/api/brouillon')).corps.ouvert, null, 'aucun refus n\'a écrit');
  });

  test('une écriture qui ne vient pas de la page du studio est refusée', async () => {
    const chemin = '/p/gestion-salles/api/brouillon/ouvrir';
    for (const entetes of [{}, { origin: banc.config.adresse }, { 'x-defar-jeton': '' }, { origin: 'https://ailleurs.exemple', 'x-defar-jeton': '' }, { origin: banc.config.adresseEssai, 'x-defar-jeton': '' }]) {
      const r = await qui.moussa.aller(chemin, { methode: 'POST', corps: {}, entetes });
      assert.equal(r.corps.code, 'origine-refusee', JSON.stringify(entetes));
    }
  });
});
