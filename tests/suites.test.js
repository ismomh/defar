// « Et maintenant ? » (src/studio/suites.js) : ce qu'il reste à faire d'un objet ou d'un bouton, lu dans le modèle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { restes, suitesDe } from '../src/studio/suites.js';

const M = 'reservations';
const ouvrir = () => ouvrirEspace('examples/gestion-salles', { catalogue: 'examples/catalogue' });
const cles = (s, fait) => s.suites.filter((x) => x.fait === fait).map((x) => x.cle).join();

test('un objet nouveau attend tout ; ce qui est fait, ici ou ailleurs, compte comme fait', () => {
  let e = ouvrir();
  const faire = (op) => { e = appliquerOperations(e, [op]).espace; };
  faire({ op: 'ajouterEntite', module: M, entite: 'Materiel', definition: { label: { singular: 'Matériel', plural: 'Matériels' }, attributes: { nom: { type: 'text', label: 'Nom', required: true } } } });
  const element = { sorte: 'entite', module: M, nom: 'Materiel' };
  const s = suitesDe(e, element);
  assert.equal(s.titre, 'Matériel');
  assert.equal(cles(s, false), 'ecrans,droits,donnees,relier');
  assert.deepEqual(restes(e).map((r) => r.element.nom), ['Materiel']);
  const role = s.suites[1].roles[0];
  faire({ op: 'modifierDroits', module: M, role: role.nom, entite: 'Materiel', acces: 'write' });
  const apres = suitesDe(e, element).suites.find((x) => x.cle === 'droits');
  assert.ok(apres.fait); assert.ok(apres.accompli.includes(`« ${role.label} »`), 'le rôle se dit par son libellé');
});

test('un bouton nouveau : sans écran il ne sert à personne, et la décision d\'un circuit n\'en demande pas', () => {
  const e = ouvrir();
  const [f, w] = [...e.fichiers].find(([, d]) => d?.type === 'workflow' && d.transitions?.length);
  const m = /features\/([^/]+)\/(.+)\.json$/.exec(f);
  const sur = (nom) => suitesDe(e, { sorte: 'transition', module: M, fonctionnalite: m[1], cycle: m[2], nom });
  const decision = w.transitions.find((t) => t.approval);
  if (decision) assert.equal(sur(decision.id).suites.map((x) => x.cle).join(), 'prevenir');
  w.transitions.push({ id: 'suspendre', label: 'Suspendre', from: w.transitions[0].from, to: w.transitions[0].to });
  assert.equal(cles(sur('suspendre'), false), 'montrer,qui,prevenir');
  assert.deepEqual(restes(e).map((r) => r.element.nom), ['suspendre']);
  assert.equal(suitesDe(e, { sorte: 'transition', module: M, fonctionnalite: m[1], cycle: m[2], nom: 'inconnue' }), null);
});

test('les projets d\'exemple n\'ont rien qui traîne', () => {
  for (const p of ['gestion-salles', 'conges', 'suivi-achats', 'epreuve-documents', 'epreuve-regles']) assert.deepEqual(restes(ouvrirEspace(`examples/${p}`, { catalogue: 'examples/catalogue' })), [], p);
});
