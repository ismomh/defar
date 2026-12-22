// Renommage d'un code d'énumération ou d'un état (src/codes.js ; docs/conception-mise-a-jour.md, M5).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliquerOperations } from '../src/edition.js';
import { clonerEspace, ecrireEspace, ouvrirEspace, validerEspace } from '../src/espace.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { comparer } from '../src/comparaison.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';

const EXEMPLES = fileURLToPath(new URL('../examples', import.meta.url));
const CATALOGUE = join(EXEMPLES, 'catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-codes-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));
const ouvrir = (nom) => ouvrirEspace(join(EXEMPLES, nom), { catalogue: CATALOGUE });
const renommer = (module, enumeration, ancien, nouveau) => ({ op: 'renommer', genre: 'code', module, enumeration, ancien, nouveau });
const listes = (espace) => [...espace.fichiers].filter(([f]) => f.endsWith('/domain.json'))
  .flatMap(([f, d]) => Object.entries(d.enums ?? {}).map(([nom, e]) => ({ module: f.split('/')[1], nom, codes: (Array.isArray(e) ? e : e.values).map((v) => v.code ?? v) })));

/** Échecs des scénarios du projet, joués sur la référence ; ses parties à implémenter sont reprises comme le ferait un développeur. */
async function echecs(espace, codes) {
  const dossier = join(temporaire, basename(espace.dossier));
  cpSync(espace.dossier, dossier, { recursive: true });
  ecrireEspace({ ...espace, dossier });
  for (const f of readdirSync(dossier, { recursive: true }).filter((x) => /implementations[\\/]reference[\\/].+\.js$/.test(x))) {
    const texte = readFileSync(join(dossier, f), 'utf8');
    writeFileSync(join(dossier, f), texte.replace(/'([A-Z][A-Z0-9_]*)'/g, (tout, code) => (codes.has(code) ? `'X_${code}'` : tout)));
  }
  const projet = await chargerProjet(dossier, { catalogue: CATALOGUE });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai, ressources });
  moteur.reinitialiser();
  const { resultats } = await jouerScenarios({ modele, essai, ressources, transport: transportLocal(creerApi(moteur)) });
  return resultats.filter((r) => !r.ok).map((r) => `${r.id} : ${r.etapes.find((e) => !e.ok)?.erreurs.join(' ; ')}`);
}

describe('tous les codes d\'un projet renommés, un par un puis tous ensemble', () => {
  for (const nom of readdirSync(EXEMPLES).filter((n) => existsSync(join(EXEMPLES, n, 'app.json')) && n !== 'guichet-epreuve')) {
    test(nom, async () => {
      const depart = ouvrir(nom);
      const attendues = (await validerEspace(depart)).anomalies;
      let tout = clonerEspace(depart);
      const renommes = new Set();
      for (const { module, nom: liste, codes } of listes(depart)) {
        // Le service « sirh » de conges fixe lui-même les natures qu'il admet : voir le test suivant.
        if (nom === 'conges' && liste === 'TypeConge') continue;
        for (const code of codes) {
          const op = renommer(module, liste, code, `X_${code}`);
          const { espace } = appliquerOperations(depart, [op]);
          assert.deepEqual((await validerEspace(espace)).anomalies.map((a) => a.code), attendues.map((a) => a.code), `${liste}.${code}`);
          renommes.add(code);
          tout = appliquerOperations(tout, [op]).espace;
        }
      }
      // Un code oublié ferait échouer un scénario : une valeur attendue, une condition ou un départ de transition.
      assert.deepEqual(await echecs(tout, renommes), []);
    });
  }
});

test('un code envoyé à un service : le contrat du service ne se renomme pas, le validateur le dit', async () => {
  const { espace } = appliquerOperations(ouvrir('conges'), [renommer('conges', 'TypeConge', 'ANNUEL', 'CONGE_ANNUEL')]);
  assert.deepEqual((await validerEspace(espace)).anomalies.filter((a) => a.gravite === 'erreur').map((a) => a.code), ['parametre-incompatible']);
});

test('deux listes qui portent le même code : seule la bonne est réécrite', () => {
  const depart = ouvrir('pilote-formulaires');
  const [a, b] = listes(depart).flatMap((l) => l.codes.map((code) => ({ ...l, code }))).reduce((paires, x, _, tous) => {
    const autre = tous.find((y) => y.code === x.code && y.nom !== x.nom);
    return paires.length || !autre ? paires : [x, autre];
  }, []);
  const { espace } = appliquerOperations(depart, [renommer(a.module, a.nom, a.code, 'NOUVEAU')]);
  const codes = (l) => listes(espace).find((x) => x.module === l.module && x.nom === l.nom).codes;
  assert.ok(codes(a).includes('NOUVEAU') && !codes(a).includes(a.code));
  assert.ok(codes(b).includes(b.code) && !codes(b).includes('NOUVEAU'));
});

test('la trace et le résumé, qui nomme les parties à implémenter à reprendre', () => {
  const depart = ouvrir('gestion-salles');
  const { module, nom } = listes(depart).find((l) => l.codes.includes('SOUMISE'));
  const { espace, journal } = appliquerOperations(depart, [renommer(module, nom, 'SOUMISE', 'DEPOSEE')]);
  assert.deepEqual(espace.fichiers.get('renames.json').renames, [{ kind: 'code', module, enum: nom, from: 'SOUMISE', to: 'DEPOSEE' }]);
  const changements = comparer(depart, espace, { journal });
  assert.equal(changements.length, 1);
  assert.match(changements[0].resume, /^Renommage du code « SOUMISE » \(.+\) de la liste « .+ » en « DEPOSEE » \(\d+ références mises à jour\)\.$/);
  // Le code écrit dans une partie à implémenter ne se réécrit pas : son fichier est nommé.
  assert.ok(changements[0].details.some((d) => /^À reprendre à la main : .+implementations\/reference\/.+\.js$/.test(d)), JSON.stringify(changements[0].details));
});

test('refus : code absent, déjà pris, mal formé, et code dont la liste ne se déduit pas', () => {
  const depart = ouvrir('gestion-salles');
  const { module, nom } = listes(depart).find((l) => l.codes.includes('SOUMISE'));
  const refuse = (espace, op, motif) => assert.throws(() => appliquerOperations(espace, [op]), motif);
  refuse(depart, renommer(module, nom, 'ABSENT', 'X'), /n'a pas la valeur/);
  refuse(depart, renommer(module, nom, 'SOUMISE', 'VALIDEE'), /a déjà la valeur/);
  refuse(depart, renommer(module, nom, 'SOUMISE', 'mal formé'), /code/);
  refuse(depart, renommer(module, 'Absente', 'SOUMISE', 'X'), /n'existe pas/);
  const espace = clonerEspace(depart);
  const [fichier, regles] = [...espace.fichiers].find(([f]) => f.endsWith('/rules.json'));
  regles.rules.obscure = { usage: 'condition', entity: 'Reservation', rule: 'expr', expr: { '==': [{ cat: ['SOU', 'MISE'] }, 'SOUMISE'] } };
  refuse(espace, renommer(module, nom, 'SOUMISE', 'DEPOSEE'), (e) => e.code === 'code-incertain' && e.message.includes(fichier));
});
