// Ce que le serveur du studio rend à la partie « Changer » du nouveau client (docs/refonte-studio-defar.md, sections 5
// et 7.3) : écrans avant et après en HTML simple, schéma d'un cycle avant et après, auteur d'une proposition poussée.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { avecActeur } from '../src/acteur.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerVeille } from '../src/studio/flux.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const catalogue = join(RACINE, 'examples/catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-changements-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));

const copie = (nom) => { const d = join(temporaire, nom); cpSync(join(RACINE, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) }); return d; };
const PROPOSITION = {
  demande: 'Mettre une réservation en attente',
  perimetre: [{ module: 'reservations' }],
  operations: [
    { op: 'ajouterEtat', module: 'reservations', fonctionnalite: 'reserver-salle', code: 'EN_ATTENTE', label: 'En attente', pourquoi: 'essai' },
    { op: 'ajouterTransition', module: 'reservations', fonctionnalite: 'reserver-salle', transition: { id: 'attendre', label: 'Mettre en attente', from: 'BROUILLON', to: 'EN_ATTENTE' }, pourquoi: 'essai' },
    { op: 'ajouterAttribut', module: 'reservations', entite: 'Reservation', attribut: 'motif', definition: { type: 'text', label: 'Motif' }, pourquoi: 'essai' },
    { op: 'ajouterComposant', module: 'reservations', fonctionnalite: 'reserver-salle', ecran: 'reservation-detail', parent: '/content/1/tabs/content/0', position: 0, composant: { field: { bind: 'motif' } }, pourquoi: 'essai' },
  ],
};

test('vues et aperçu : wf pour l\'ancien client, HTML simple pour le nouveau, jamais les deux ; le cycle avant et après', async () => {
  const studio = await demarrerStudio(copie('vues'), { catalogue, moteur: 'simule' });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps && JSON.stringify(corps) });
    const lu = await r.json();
    assert.ok(r.ok, JSON.stringify(lu));
    return lu;
  };
  try {
    const { id } = await appeler('POST', '/api/propositions', PROPOSITION);
    const wf = await appeler('GET', `/api/propositions/${id}/vues`);
    const simple = await appeler('GET', `/api/propositions/${id}/vues?rendu=statique`);
    const [a, b] = [wf, simple].map((v) => v.ecrans.find((e) => e.ecran === 'reservation-detail'));
    assert.match(a.apres, /<wf-device/);
    assert.equal(a.statique, undefined);
    assert.doesNotMatch(`${b.avant}${b.apres}`, /<wf-|<script/);
    assert.match(b.apres, /<div class="w-marque est-ajout"[^>]*><span class="w-numero" title="Ajouté : [^"]+">1<\/span>/);
    assert.doesNotMatch(b.avant, /w-numero/, 'rien n\'est marqué dans l\'écran d\'avant');

    const cycle = simple.workflows[0];
    assert.deepEqual(cycle.schema.find((e) => e.code === 'EN_ATTENTE'), { code: 'EN_ATTENTE', label: 'En attente', depart: false, final: true, marque: 'ajout' });
    assert.deepEqual(cycle.schema.filter((e) => e.marque && e.code !== 'EN_ATTENTE'), []);
    assert.equal(cycle.schema.find((e) => e.code === 'BROUILLON').depart, true);
    assert.equal(cycle.transitions.find((t) => t.id === 'attendre').marque, 'ajout');
    const salle = simple.entites[0].relations.find((r) => r.nom === 'salle');
    assert.deepEqual([salle.genre, salle.cible, salle.cibleLabel], ['manyToOne', 'reservations:Salle', 'Salle']);

    const apercu = await appeler('GET', `/api/propositions/${id}/apercu?rendu=statique`);
    assert.ok(apercu.ecrans.length && apercu.ecrans.every((e) => e.rendu && e.html === undefined));
    assert.match((await appeler('GET', `/api/propositions/${id}/apercu`)).ecrans[0].html, /<wf-/);

    // Acceptée dans un brouillon : ses vues sont figées, servies de même ; la relecture du brouillon aussi.
    const p = await appeler('GET', `/api/propositions/${id}`);
    await appeler('POST', `/api/propositions/${id}/accepter`, { indices: [0, 1, 2, 3], brouillon: true, version: p.version });
    for (const chemin of [`/api/propositions/${id}/vues`, '/api/brouillon/vues']) {
      const f = (await appeler('GET', `${chemin}?rendu=statique`)).ecrans.find((e) => e.ecran === 'reservation-detail');
      assert.match(f.apres, /class="w-marque est-ajout"/, chemin);
      assert.match((await appeler('GET', chemin)).ecrans[0].apres, /<wf-device/, chemin);
    }
    assert.ok((await appeler('GET', '/api/brouillon/apercu?rendu=statique')).ecrans[0].rendu);
  } finally { await studio.fermer(); }
});

test('un cycle dont une transition change de but garde son ancien trajet', async () => {
  const { diagrammesWorkflows } = await import('../src/studio/vues.js');
  const { ouvrirEspace } = await import('../src/espace.js');
  const avant = ouvrirEspace(join(RACINE, 'examples/gestion-salles'), { catalogue });
  const apres = { ...avant, fichiers: new Map([...avant.fichiers].map(([k, v]) => [k, structuredClone(v)])) };
  const fichier = [...apres.fichiers].find(([, d]) => d?.type === 'workflow')[0];
  const w = apres.fichiers.get(fichier);
  const [t] = w.transitions;
  const ancien = t.to;
  t.to = [...new Set(w.transitions.map((x) => x.to))].find((x) => x !== ancien);
  const retiree = w.transitions.pop();
  const [cycle] = diagrammesWorkflows(avant, apres);
  const vue = cycle.transitions.find((x) => x.id === t.id);
  assert.deepEqual([vue.marque, vue.vers, vue.ancien.vers], ['modification', t.to, ancien]);
  assert.equal(cycle.transitions.find((x) => x.id === retiree.id).marque, 'suppression');
});

test('flux : une proposition nouvelle porte le nom de son auteur, jamais son identifiant', async () => {
  const dossier = copie('flux');
  const recus = [];
  const veille = creerVeille(dossier, { catalogue, publier: (type, d) => recus.push([type, d]), delai: 1, intervalleRepli: 100_000 });
  await veille.demarrer();
  try {
    const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'agent' });
    await avecActeur({ id: 'u1', nom: 'Awa Diop (avec Mon agent)' }, () => session.proposer(PROPOSITION));
    await veille.verifier();
    const [, d] = recus.find(([type, x]) => type === 'propositions' && x.type === 'nouvelle');
    assert.deepEqual(d.acteur, { nom: 'Awa Diop (avec Mon agent)' });
  } finally { await veille.arreter(); }
});
