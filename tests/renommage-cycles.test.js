// Renommage d'une transition, d'un circuit ou d'une étape nommée (src/cycles.js ; docs/conception-mise-a-jour.md, M5).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { comparer } from '../src/comparaison.js';
import { appliquerOperations } from '../src/edition.js';
import { clonerEspace, ecrireEspace, ouvrirEspace, validerEspace } from '../src/espace.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { renommagesDuProjet } from '../src/fabrication/renommages.js';
import { calculerPlan } from '../src/mise-a-jour/plan.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';

const EXEMPLES = fileURLToPath(new URL('../examples', import.meta.url));
const CATALOGUE = join(EXEMPLES, 'catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-cycles-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));
const ouvrir = (nom) => ouvrirEspace(join(EXEMPLES, nom), { catalogue: CATALOGUE });
const renommer = (genre, module, entite, ancien, nouveau, plus = {}) => ({ op: 'renommer', genre, module, entite, ancien, nouveau, ...plus });
const cycles = (espace) => [...espace.fichiers].filter(([, d]) => d?.type === 'workflow').map(([f, d]) => ({ module: f.split('/')[1], d }));

/** Une opération par transition, circuit et étape nommée du projet : « x- » devant chaque nom. */
function toutRenommer(espace) {
  return cycles(espace).flatMap(({ module, d }) => [
    ...Object.entries(d.approvals ?? {}).flatMap(([c, a]) => a.steps.filter((s) => s.name).map((s) => renommer('etape', module, d.entity, s.name, `x-${s.name}`, { circuit: c }))),
    ...Object.keys(d.approvals ?? {}).map((c) => renommer('circuit', module, d.entity, c, `x-${c}`)),
    ...d.transitions.map((t) => renommer('transition', module, d.entity, t.id, `x-${t.id}`)),
  ]);
}

/** Copie du projet écrite sur disque, résolue ; ses parties à implémenter sont reprises comme le ferait un développeur. */
async function resolu(espace, suffixe = '', operations = []) {
  const dossier = join(temporaire, `${basename(espace.dossier)}${suffixe}`);
  cpSync(espace.dossier, dossier, { recursive: true });
  ecrireEspace({ ...espace, dossier });
  const nouveaux = new Map(operations.map((o) => [o.ancien, o.nouveau]));
  for (const f of readdirSync(dossier, { recursive: true }).filter((x) => /implementations[\\/]reference[\\/].+\.js$/.test(x))) {
    const texte = readFileSync(join(dossier, f), 'utf8');
    writeFileSync(join(dossier, f), texte.replace(/'([a-z][a-z0-9-]*)'/g, (tout, nom) => (nouveaux.has(nom) ? `'${nouveaux.get(nom)}'` : tout)));
  }
  const projet = await chargerProjet(dossier, { catalogue: CATALOGUE });
  return { dossier, projet, ...resoudreProjet(projet) };
}

describe('toutes les transitions, tous les circuits et toutes les étapes d\'un projet renommés ensemble', () => {
  for (const nom of readdirSync(EXEMPLES).filter((n) => existsSync(join(EXEMPLES, n, 'app.json')) && n !== 'guichet-epreuve')) {
    test(nom, async () => {
      const depart = ouvrir(nom);
      const operations = toutRenommer(depart);
      const { espace } = appliquerOperations(depart, operations);
      const codes = async (e) => (await validerEspace(e)).anomalies.map((a) => a.code);
      assert.deepEqual(await codes(espace), await codes(depart));
      const { dossier, projet, modele, essai, ressources } = await resolu(espace, '', operations);
      const { implementations } = await chargerImplementations(projet, modele);
      const moteur = creerMoteur(modele, { implementations, essai, ressources });
      moteur.reinitialiser();
      const { resultats } = await jouerScenarios({ modele, essai, ressources, transport: transportLocal(creerApi(moteur)) });
      assert.deepEqual(resultats.filter((r) => !r.ok).map((r) => `${r.id} : ${r.etapes.find((e) => !e.ok)?.erreurs.join(' ; ')}`), []);
      // Pour le plan, un renommage n'est jamais une question posée à l'analyste : rien d'autre ne change.
      const { modele: avant } = await resolu(depart, '-depart');
      const plan = calculerPlan({ avant, apres: modele, renommages: renommagesDuProjet(dossier).renommages });
      assert.equal(plan.lines.filter((l) => /-renommee?$/.test(l.code)).length, operations.length);
      assert.deepEqual(plan.lines.filter((l) => !/-renommee?$/.test(l.code) && l.effect !== 'none'), []);
    });
  }
});

test('la même transition dans deux entités : seule la bonne est réécrite', () => {
  const depart = ouvrir('pilote-formulaires');
  const [a, b] = cycles(depart).filter(({ d }) => d.transitions.some((t) => t.id === 'soumettre'));
  assert.ok(a && b, 'deux cycles qui se soumettent');
  const { espace, journal } = appliquerOperations(depart, [renommer('transition', a.module, a.d.entity, 'soumettre', 'deposer')]);
  const porte = (entite, id) => cycles(espace).find(({ d }) => d.entity === entite).d.transitions.some((t) => t.id === id);
  assert.ok(porte(a.d.entity, 'deposer') && !porte(a.d.entity, 'soumettre') && porte(b.d.entity, 'soumettre'));
  assert.deepEqual(espace.fichiers.get('renames.json').renames, [{ kind: 'transition', module: a.module, entity: a.d.entity, from: 'soumettre', to: 'deposer' }]);
  const changements = comparer(depart, espace, { journal });
  assert.equal(changements.length, 1, JSON.stringify(changements.map((c) => c.resume)));
  assert.match(changements[0].resume, /^Renommage de la transition « soumettre » \(.+\) de « .+ » en « deposer » \(\d+ références mises à jour\)\.$/);
});

test('refus : nom absent, déjà pris, réservé, mal formé, et citation dont l\'entité ne se déduit pas', () => {
  const depart = ouvrir('gestion-salles');
  const refuse = (espace, op, motif) => assert.throws(() => appliquerOperations(espace, [op]), motif);
  const t = (ancien, nouveau) => renommer('transition', 'reservations', 'Reservation', ancien, nouveau);
  refuse(depart, t('absente', 'x'), /n'a pas de transition/);
  refuse(depart, t('soumettre', 'valider'), /a déjà une transition/);
  refuse(depart, t('soumettre', 'delete'), /action ordinaire/);
  refuse(depart, t('soumettre', 'Mal Formé'), /minuscules/);
  refuse(depart, renommer('transition', 'reservations', 'Salle', 'soumettre', 'x'), /n'a pas de transition/);
  refuse(depart, renommer('etape', 'reservations', 'Reservation', 'chef', 'x', { circuit: 'circuit-validation' }), /n'a pas d'étape/);
  // Un second cycle porte la même transition, et un écran sans entité la cite hors des deux fonctionnalités.
  const espace = clonerEspace(depart);
  const [fichier, cycle] = [...espace.fichiers].find(([, d]) => d?.type === 'workflow');
  espace.fichiers.set(fichier.replace('reserver-salle', 'gerer-salles'), { ...structuredClone(cycle), entity: 'Salle' });
  const ecran = [...espace.fichiers].find(([f, d]) => f.includes('/screens/') && !f.includes('reserver-salle') && !f.includes('gerer-salles') && JSON.stringify(d).includes('"transition"'));
  assert.ok(ecran, 'un écran d\'une autre fonctionnalité');
  delete ecran[1].entity;
  const id = /"transition":"([^"]+)"/.exec(JSON.stringify(ecran[1]))[1];
  refuse(espace, t(id, 'autre-nom'), (e) => e.code === 'reference-incertaine' && e.message.includes(ecran[0]));
});
