// Page « Générer… » (docs/conception-generer-depuis-un-objet.md, maquette UX-GO) et modèles de l'organisation : la
// préparation, la saisie composée par le serveur, l'annulation d'un coup, le fichier de l'organisation et qui l'écrit.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { ecrireModelesDeLOrganisation, lireModelesDeLOrganisation } from '../src/modeles-organisation.js';
import { MODELES_FOURNIS } from '../src/modeles-cycle.js';
import { DemandeInvalide } from '../src/studio/creation-ecran.js';
import { preparerLaGeneration } from '../src/studio/generation.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirBanc } from './studio-web/banc.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = join(racine, 'examples', 'catalogue');
const PROJET = join(racine, 'src/studio-web/modeles/demande-a-valider');
const VEHICULE = {
  op: 'ajouterEntite', module: 'demandes', entite: 'DemandeVehicule', definition: {
    label: { singular: 'Demande de véhicule', plural: 'Demandes de véhicule' }, display: 'objet',
    attributes: { objet: { type: 'text', required: true }, dateDepart: { type: 'date', required: true, label: 'Date de départ' }, passagers: { type: 'integer' } },
  },
};
const LIEU = { module: 'demandes', entite: 'DemandeVehicule' };
const temporaires = [];
const temporaire = () => { const d = mkdtempSync(join(tmpdir(), 'defar-generation-')); temporaires.push(d); return d; };
after(() => temporaires.forEach((d) => rmSync(d, { recursive: true, force: true })));

function espaceAvecObjet() {
  const e = ouvrirEspace(PROJET, { catalogue: CATALOGUE });
  return { ...appliquerOperations(e, [VEHICULE]).espace, dossier: e.dossier };
}
const preparer = (espace, plus = {}, organisation = null) => preparerLaGeneration(espace, { ...LIEU, ...plus }, organisation, { catalogue: CATALOGUE });

test('préparer : tout est proposé, rien n\'est écrit, et chaque écran se voit avec des fiches inventées', async () => {
  const espace = espaceAvecObjet();
  const avant = JSON.stringify([...espace.fichiers]);
  const r = await preparer(espace);
  assert.equal(r.refus, null);
  assert.deepEqual(r.remarques, []);
  assert.deepEqual([r.modele, r.montre], ['validation-simple', 'cycle']);
  assert.deepEqual(r.modeles.map((m) => [m.nom, m.niveau]), Object.keys(MODELES_FOURNIS).map((n) => [n, 'organisation']));
  assert.deepEqual(r.ecrans.map((e) => [e.forme, e.coche]), [['form', true], ['list', true], ['masterDetail', true], ['dashboard', false], ['calendar', false]]);
  assert.deepEqual(r.places.map((p) => p.choix), [{ role: 'demandeur' }, { role: 'valideur' }], 'les rôles du même nom sont repris');
  assert.deepEqual(r.phrases.length, 2);
  assert.equal(JSON.stringify([...espace.fichiers]), avant);
  for (const montre of ['form', 'list', 'masterDetail', 'dashboard', 'calendar']) {
    const v = await preparer(espace, { montre, ecrans: ['form', 'list', 'masterDetail', 'dashboard', 'calendar'] });
    assert.deepEqual([v.montre, v.inventees], [montre, true]);
    assert.ok(v.apercu?.ecrans?.[0]?.rendu, `${montre} rendu avec des fiches`);
    if (montre === 'list') assert.match(v.apercu.ecrans[0].rendu, /Objet 1/);
  }
  assert.doesNotMatch(JSON.stringify([...espace.fichiers]), /Objet 1/);
});

test('préparer : sans cycle, « À traiter » attend ; un choix qui ne tient pas est un refus situé', async () => {
  const espace = espaceAvecObjet();
  const sans = await preparer(espace, { modele: null });
  assert.deepEqual([sans.cycle, sans.montre], [null, 'form']);
  assert.equal(sans.ecrans.find((e) => e.forme === 'masterDetail').impossible, 'Demande un cycle de vie.');
  assert.equal((await preparer(espace, { modele: null, ecrans: [] })).refus.champ, 'ecrans');
  assert.equal((await preparer(espace, { modele: 'disparu' })).refus.champ, 'modele');
  assert.equal((await preparer(espace, { titres: { list: '' } })).refus, null, 'un titre vidé reprend le titre proposé');
  const doublon = await preparer(espace, { titres: { list: 'Pareil', form: 'Pareil' } });
  assert.equal(doublon.refus.champ, 'titre:list');
  await assert.rejects(preparer(espace, { entite: 'Absente' }), (e) => e instanceof DemandeInvalide && e.status === 404);
  await assert.rejects(preparer(espace, { ecrans: ['wizard'] }), DemandeInvalide);
});

test('préparer : un objet qui a déjà son cycle et ses écrans les garde', async () => {
  const espace = ouvrirEspace(PROJET, { catalogue: CATALOGUE });
  const entite = Object.keys(espace.fichiers.get('modules/demandes/domain.json').entities)[0];
  const r = await preparerLaGeneration(espace, { module: 'demandes', entite }, null, { catalogue: CATALOGUE });
  assert.ok(r.cycleExistant);
  assert.equal(r.modele, null);
  assert.ok(r.ecrans.some((e) => e.dejaLa && !e.coche));
});

test('générer : une seule saisie, qu\'« Annuler » défait d\'un coup ; un modèle de l\'organisation vaut aussitôt', async () => {
  const dossier = temporaire();
  cpSync(PROJET, dossier, { recursive: true });
  const fichier = join(temporaire(), 'modeles.json');
  process.env.DEFAR_MODELES_DE_CYCLE = fichier;
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`http://127.0.0.1:${studio.port}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
    return { status: r.status, corps: await r.json() };
  };
  try {
    const fiche = (sorte, nom) => appeler('GET', `/api/modele/element?sorte=${sorte}&module=demandes${nom ? `&nom=${nom}` : ''}`);
    const m = (await fiche('module')).corps;
    const cree = await appeler('POST', '/api/saisies', { element: { sorte: 'module', module: 'demandes' }, empreinteElement: m.empreinteElement, operation: VEHICULE });
    assert.equal(cree.status, 200, cree.corps.erreur);

    const modeles = (await appeler('GET', '/api/modeles-de-cycle')).corps;
    assert.deepEqual([modeles.gere, modeles.masques], [true, []]);
    const garde = await appeler('POST', '/api/modeles-de-cycle/organisation', { action: 'garder', definition: { ...MODELES_FOURNIS['validation-simple'], label: 'Prêt de matériel' } });
    assert.equal(garde.status, 200, garde.corps.erreur);
    assert.ok(garde.corps.modeles.some((x) => x.nom === 'pret-de-materiel' && !x.fourni));

    const demande = { ...LIEU, modele: 'pret-de-materiel', acteurs: { valideur: { nouveau: 'Gestionnaire du parc' } } };
    const p = (await appeler('POST', '/api/objets/generer/preparer', demande)).corps;
    assert.equal(p.refus, null);
    assert.equal((await appeler('POST', '/api/objets/generer', { demande, empreinteElement: 'perimee' })).status, 409);
    const avant = JSON.stringify([...ouvrirEspace(join(dossier, '.defar/brouillon/projet'), { catalogue: CATALOGUE }).fichiers]);
    const r = await appeler('POST', '/api/objets/generer', { demande, empreinteElement: p.empreinteElement });
    assert.equal(r.status, 200, r.corps.erreur);
    assert.deepEqual(r.corps.introduites, []);
    assert.deepEqual(r.corps.genere.ecrans.map((e) => e.forme), ['form', 'list', 'masterDetail']);
    assert.deepEqual(r.corps.genere.roles, ['Gestionnaire du parc']);
    const cycle = await appeler('GET', `/api/modeles-de-cycle/extrait?module=demandes&fonctionnalite=${r.corps.genere.cycle.fonctionnalite}`);
    assert.deepEqual(cycle.corps.definition.states, MODELES_FOURNIS['validation-simple'].states);

    const pile = (await appeler('GET', '/api/saisies')).corps;
    const defait = await appeler('POST', '/api/saisies/annuler', { numero: pile.annuler.numero, brouillon: pile.brouillon });
    assert.equal(defait.status, 200, defait.corps.erreur);
    assert.equal(JSON.stringify([...ouvrirEspace(join(dossier, '.defar/brouillon/projet'), { catalogue: CATALOGUE }).fichiers]), avant);
    // Une page ne peut pas se faire passer pour le serveur et lever la garde des opérations.
    assert.equal((await appeler('POST', '/api/saisies', { element: { sorte: 'entite', module: 'demandes', nom: 'DemandeVehicule' }, empreinteElement: p.empreinteElement, composer: true, operation: { op: 'ajouterRole', module: 'demandes', role: 'x', label: 'X', fonctionnalites: [] } })).status, 400);
  } finally { await studio.fermer(); delete process.env.DEFAR_MODELES_DE_CYCLE; }
});

test('fichier de l\'organisation : garder, masquer, rétablir, supprimer ; illisible, il n\'arrête rien', () => {
  const fichier = join(temporaire(), 'studio', 'modeles.json');
  assert.equal(lireModelesDeLOrganisation(fichier), null);
  const definition = MODELES_FOURNIS.publication;
  assert.throws(() => ecrireModelesDeLOrganisation(fichier, { action: 'garder', definition }), /déjà un modèle/);
  assert.equal(ecrireModelesDeLOrganisation(fichier, { action: 'garder', definition: { ...definition, label: 'Note de service' } }).modele, 'note-de-service');
  assert.throws(() => ecrireModelesDeLOrganisation(fichier, { action: 'garder', definition: { ...definition, label: 'Faux', states: [] } }), /refusé/);
  assert.throws(() => ecrireModelesDeLOrganisation(fichier, { action: 'supprimer', modele: 'publication' }), /masquez-le/);
  ecrireModelesDeLOrganisation(fichier, { action: 'masquer', modele: 'publication' });
  assert.deepEqual(lireModelesDeLOrganisation(fichier).hidden, ['publication']);
  ecrireModelesDeLOrganisation(fichier, { action: 'retablir', modele: 'publication' });
  ecrireModelesDeLOrganisation(fichier, { action: 'supprimer', modele: 'note-de-service' });
  assert.deepEqual(lireModelesDeLOrganisation(fichier).templates, {});
  const erreur = console.error;
  console.error = () => {};
  try { writeFileSync(fichier, '{'); assert.equal(lireModelesDeLOrganisation(fichier), null); } finally { console.error = erreur; }
});

test('Studio Web : les modèles de l\'organisation valent dans tous les projets, un administrateur seul les change', async () => {
  const banc = await ouvrirBanc();
  try {
    banc.admettre('awa');
    await banc.installer('gestion-salles', { awa: 'responsable', oumar: 'lecteur' });
    await banc.installer('conges', { awa: 'responsable' });
    const [awa, oumar] = [await banc.connecter('awa'), await banc.connecter('oumar')];
    const api = '/p/gestion-salles/api/modeles-de-cycle';
    const geste = { action: 'garder', definition: { ...MODELES_FOURNIS.traitement, label: 'Prêt' } };
    assert.equal((await awa.appeler('GET', api)).corps.gere, false);
    assert.equal((await awa.appeler('POST', `${api}/organisation`, geste)).status, 403);
    const r = await oumar.appeler('POST', `${api}/organisation`, geste);
    assert.equal(r.status, 200, r.texte);
    assert.equal(r.corps.gere, true);
    assert.ok(existsSync(join(banc.config.donnees, 'studio', 'modeles-de-cycle.json')));
    assert.ok((await awa.appeler('GET', '/p/conges/api/modeles-de-cycle')).corps.modeles.some((m) => m.nom === 'pret'));
    const doublon = await oumar.appeler('POST', `${api}/organisation`, geste);
    assert.deepEqual([doublon.status, doublon.corps.code], [400, 'modele-de-cycle-existant']);
    assert.match(readFileSync(join(banc.config.donnees, 'studio', 'journal.ndjson'), 'utf8'), /"acte":"modele-de-cycle"/);
  } finally { await banc.fermer(); }
});
