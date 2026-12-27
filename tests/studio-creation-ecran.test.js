// Page « Créer un écran » (docs/conception-ecrans-scenarios.md, étape 3) : la préparation par le serveur (POST
// /api/ecrans/preparer), la saisie qui crée tout en un geste. Les parcours : clients/studio/e2e/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { DemandeInvalide, preparerEcran } from '../src/studio/creation-ecran.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = join(racine, 'examples', 'catalogue');
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const espaceDe = (projet) => ouvrirEspace(join(racine, 'examples', projet), { catalogue: CATALOGUE });
const LIEU = { module: 'reservations', fonctionnalite: 'reserver-salle' };
const preparer = (espace, plus = {}) => preparerEcran(espace, { ...LIEU, ...plus }, { catalogue: CATALOGUE });

function copie(projet = 'gestion-salles') {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-creation-'));
  cpSync(join(racine, 'examples', projet), dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  return dossier;
}

test('préparer : des choix complets dès la première demande, l\'écran rendu pour une personne, rien d\'écrit', async () => {
  const espace = espaceDe('gestion-salles');
  const avant = JSON.stringify([...espace.fichiers]);
  const r = await preparer(espace);
  assert.equal(r.entite, 'Reservation', 'l\'objet du cycle de vie de la fonctionnalité');
  assert.equal(r.forme, 'list');
  assert.equal(r.titre, 'Réservations');
  assert.equal(r.refus, null);
  assert.deepEqual(r.menu, { groupe: 'Réservations' });
  assert.deepEqual(r.operations.map((o) => o.op), ['ajouterEcran', 'ajouterEntreeMenu', 'ajouterGroupeMenu']);
  assert.equal(r.apercu.persona, 'awa');
  assert.match(r.apercu.ecrans[0].rendu, /Atelier budget/);
  assert.equal(r.statique, null);
  assert.equal(JSON.stringify([...espace.fichiers]), avant);
});

test('préparer : la fiche créée avec la liste se rend aussi, et l\'entrée qui sert au rendu ne part pas avec les opérations', async () => {
  const r = await preparer(espaceDe('gestion-salles'), { entite: 'Reservation', forme: 'list', menu: null, montre: 'compagnon', choix: { colonnes: ['objet'], ouvre: { nouveau: true, titre: 'Demande de salle' } } });
  assert.deepEqual(r.ecrans.map((e) => [e.titre, e.forme]), [['Réservations', 'list'], ['Demande de salle', 'form']]);
  assert.equal(r.montre, 'demande-de-salle');
  assert.match(r.apercu.ecrans[0].rendu, /Enregistrer/);
  assert.doesNotMatch(JSON.stringify(r.operations), /apercu-de-creation|ajouterEntreeMenu/);
  assert.ok(r.remarques.some((x) => x.code === 'sans-chemin'), 'sans menu, personne n\'ouvre la liste');
});

test('préparer : un choix qui ne tient pas est un refus situé, les autres choix restent', async () => {
  const espace = espaceDe('gestion-salles');
  const sansColonne = await preparer(espace, { entite: 'Reservation', forme: 'list', choix: { colonnes: [] } });
  assert.deepEqual([sansColonne.refus.champ, sansColonne.operations], ['colonnes', null]);
  assert.ok(sansColonne.objet.champs.length);
  const pris = await preparer(espace, { entite: 'Reservation', forme: 'form', titre: 'Réservation' });
  assert.equal(pris.refus.champ, 'titre');
  // Une forme impossible pour cet objet : la liste, qui l'est toujours.
  const salle = await preparer(espace, { entite: 'Salle', forme: 'calendar' });
  assert.equal(salle.forme, 'list');
  assert.match(salle.objet.formes.find((f) => f.id === 'calendar').impossible, /pas de date/);
});

test('préparer : module sans objet, fonctionnalité inconnue, demande illisible', async () => {
  const espace = espaceDe('gestion-salles');
  const vide = { ...espace, fichiers: new Map([...espace.fichiers].filter(([f]) => f !== 'modules/reservations/domain.json')) };
  const r = await preparer(vide);
  assert.deepEqual([r.objets, r.objet], [[], null]);
  await assert.rejects(preparer(espace, { fonctionnalite: 'inconnue' }), (e) => e instanceof DemandeInvalide && e.status === 404);
  for (const mauvais of [{ module: '../x' }, { choix: 'x' }, { choix: { colonnes: 'x' } }, { choix: { sections: ['x'] } }, { roles: 'x' }, { titre: 3 }]) {
    await assert.rejects(preparer(espace, mauvais), (e) => e instanceof DemandeInvalide && e.status === 400, JSON.stringify(mauvais));
  }
});

test('préparer : personne n\'ouvre la fonctionnalité, l\'écran se rend sans données avec la raison, et le rôle s\'accorde', async () => {
  const espace = espaceDe('gestion-salles');
  const roles = structuredClone(espace.fichiers.get('modules/reservations/roles.json'));
  for (const r of Object.values(roles.roles)) r.features = r.features.filter((f) => f !== LIEU.fonctionnalite);
  const sans = { ...espace, fichiers: new Map([...espace.fichiers, ['modules/reservations/roles.json', roles]]) };
  const r = await preparer(sans);
  assert.match(r.statique.raison, /aucune personne du jeu d'essai n'ouvre encore/);
  assert.match(r.statique.rendu, /class="w-/);
  assert.ok(r.remarques.some((x) => x.code === 'sans-acces'));
  const role = r.roles[0].nom;
  const avec = await preparer(sans, { roles: [role] });
  assert.ok(avec.operations.some((o) => o.op === 'accorderFonctionnalite' && o.role === role));
  assert.ok(!avec.remarques.some((x) => x.code === 'sans-acces'));
});

test('serveur : la création part en une saisie ; une annulation retire la liste, sa fiche et le menu ; une fonctionnalité changée est refusée', async () => {
  const dossier = copie();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
  const poster = async (chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-defar-jeton': studio.jeton }, body: JSON.stringify(corps) });
    return { status: r.status, corps: await r.json() };
  };
  const brouillon = join(dossier, '.defar', 'brouillon', 'projet');
  const ecrans = () => readdirSync(join(brouillon, 'modules/reservations/features/reserver-salle/screens')).sort();
  try {
    assert.equal((await poster('/api/ecrans/preparer', { module: 'reservations', fonctionnalite: 'inconnue' })).status, 404);
    const p = (await poster('/api/ecrans/preparer', { ...LIEU, entite: 'Reservation', forme: 'list', choix: { colonnes: ['objet'], ouvre: { nouveau: true, titre: 'Demande de salle' } } })).corps;
    const [operation, ...suite] = p.operations;
    const element = { sorte: 'fonctionnalite', module: LIEU.module, nom: LIEU.fonctionnalite };
    const hors = await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite: [...suite, { op: 'modifierModule', module: 'reservations', changements: { label: 'X' } }] });
    assert.notEqual(hors.status, 200, 'une opération hors de la fonctionnalité fait refuser tout le geste');
    assert.ok(!existsSync(brouillon));
    const trop = await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite: Array(41).fill(suite[0]) });
    assert.notEqual(trop.status, 200);
    const r = await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.deepEqual(r.corps.introduites, []);
    assert.ok(ecrans().includes('reservations.json') && ecrans().includes('demande-de-salle.json'));
    assert.match(readFileSync(join(brouillon, 'app.json'), 'utf8'), /reservations:reservations"/);
    // La même préparation, renvoyée : la fonctionnalité a changé.
    assert.equal((await poster('/api/saisies', { element, empreinteElement: p.empreinteElement, operation, suite })).corps.code, 'element-change');
    const annulee = await poster('/api/saisies/annuler', { numero: r.corps.ligne.numero, brouillon: r.corps.brouillon.id });
    assert.equal(annulee.status, 200, JSON.stringify(annulee.corps));
    assert.ok(!ecrans().includes('reservations.json') && !ecrans().includes('demande-de-salle.json'));
    assert.deepEqual(lireJson(join(brouillon, 'app.json')), lireJson(join(dossier, 'app.json')));
  } finally { await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});

