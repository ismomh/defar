// Notes sur les schémas d'une relecture (docs/refonte-studio-defar.md, 6.2, point 9) : gardées au registre ou dans la
// fiche du brouillon, reprises échappées dans la page du relecteur, sans effet sur le modèle ni sur la décision.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { annoter, ANNOTATIONS_MAX } from '../src/assistant/annotations.js';
import { ouvrirEspace } from '../src/espace.js';
import { empreinteEspace } from '../src/assistant/propositions.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const NOTE = { schema: 'cycle:w.json', titre: 'Cycle', cible: 'EN_ATTENTE', sur: 'En attente', texte: '<b>Combien</b> de temps ?' };
let dossier, studio;
before(async () => {
  dossier = join(mkdtempSync(join(tmpdir(), 'defar-test-notes-')), 'gestion-salles');
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, port: 0 });
});
after(async () => { await studio?.fermer(); rmSync(join(dossier, '..'), { recursive: true, force: true }); });

async function api(methode, chemin, corps) {
  const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', 'x-defar-jeton': studio.jeton }, body: corps ? JSON.stringify(corps) : undefined });
  return { status: r.status, corps: await r.json().catch(() => null) };
}

test('annoter : numéros stables, note complète exigée, nombre borné', () => {
  let l = annoter(undefined, NOTE);
  l = annoter(l, { ...NOTE, texte: 'deux' });
  assert.deepEqual(annoter(l, { retirer: 1 }).map((a) => a.n), [2]);
  assert.deepEqual(annoter(annoter(l, { retirer: 1 }), NOTE).map((a) => a.n), [2, 3]);
  assert.throws(() => annoter(l, { ...NOTE, texte: ' ' }), /la note manque/);
  assert.throws(() => annoter(l, { ...NOTE, texte: 'x'.repeat(501) }), /trop long/);
  assert.throws(() => annoter(l, { retirer: 9 }), /n'existe pas/);
  while (l.length < ANNOTATIONS_MAX) l = annoter(l, NOTE);
  assert.throws(() => annoter(l, NOTE), /déjà/);
});

test('proposition puis brouillon : notes gardées, reprises dans la page exportée, modèle inchangé', async () => {
  const p = (await api('POST', '/api/propositions', { demande: 'Libellé', perimetre: [{ module: 'reservations' }], operations: [{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'nom', changements: { label: 'Nom usuel' }, pourquoi: 'x' }] })).corps;
  const avant = empreinteEspace(ouvrirEspace(dossier, { catalogue: CATALOGUE }));
  const r = await api('POST', `/api/propositions/${p.id}/annotations`, NOTE);
  assert.equal(r.status, 200, JSON.stringify(r.corps));
  assert.equal((await api('GET', `/api/propositions/${p.id}`)).corps.annotations[0].texte, NOTE.texte);
  assert.equal((await api('POST', `/api/propositions/${p.id}/annotations`, { texte: 'seule' })).status, 400);
  assert.equal(empreinteEspace(ouvrirEspace(dossier, { catalogue: CATALOGUE })), avant);
  const revue = (await api('POST', `/api/propositions/${p.id}/revue`, {})).corps;
  const html = readFileSync(join(dossier, revue.chemin), 'utf8');
  assert.match(html, /Ce que l(&#39;|')analyste vous signale/);
  assert.match(html, /&lt;b&gt;Combien&lt;\/b&gt; de temps/);

  assert.notEqual((await api('POST', '/api/brouillon/annotations', NOTE)).status, 200, 'aucun brouillon ouvert');
  const lue = (await api('GET', `/api/propositions/${p.id}`)).corps;
  await api('POST', `/api/propositions/${p.id}/accepter`, { indices: [0], brouillon: true, version: lue.version });
  assert.notEqual((await api('POST', `/api/propositions/${p.id}/annotations`, NOTE)).status, 200, 'décidée');
  assert.equal((await api('POST', '/api/brouillon/annotations', NOTE)).status, 200);
  assert.equal((await api('GET', '/api/brouillon/relecture')).corps.brouillon.annotations.length, 1);
  const page = (await api('POST', '/api/brouillon/revue', {})).corps;
  assert.match(readFileSync(join(dossier, page.chemin), 'utf8'), /Note 1, sur « En attente »/);
});
