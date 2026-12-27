// Surfaces de saisie des objets (étape 6 de docs/conception-edition-directe.md, section 6) : fiche d'une liste de
// valeurs, index relu par module, réponse de la saisie dont la page se redessine (décision 16), relecture d'un
// brouillon repliée par module puis par élément. Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const SALLE = { sorte: 'entite', module: 'reservations', nom: 'Salle' };

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-surfaces-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple = 'gestion-salles') => {
  n += 1;
  const d = join(temporaire, `${exemple}-${n}`);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json, octets: Buffer.byteLength(texte) };
  };
  const fiche = async (e) => {
    const q = new URLSearchParams(Object.entries(e).filter(([, v]) => v !== undefined));
    const f = await appeler('GET', `/api/modele/element?${q}`);
    assert.equal(f.status, 200, JSON.stringify(f.corps));
    return f.corps;
  };
  try { return await fn({ studio, appeler, fiche }); } finally { await studio.fermer(); }
}

test('fiche d\'une liste de valeurs : valeurs, forme, « Utilisé par » (attributs et cycles) ; adresse et recherche', async () => {
  await avecStudio(copie(), async ({ appeler, fiche }) => {
    const f = await fiche({ sorte: 'enumeration', module: 'reservations', nom: 'StatutReservation' });
    assert.equal(f.sorte, 'enumeration');
    assert.ok(f.valeurs.length >= 2 && f.valeurs.every((v) => typeof v.code === 'string' && typeof v.label === 'string'));
    assert.ok(['longue', 'courte'].includes(f.forme));
    assert.equal(typeof f.empreinteElement, 'string');
    const causes = new Set(f.utilisePar.flatMap((l) => l.causes));
    assert.ok(causes.has('liste'), `la liste est prise par un attribut (${[...causes]})`);
    const attribut = f.utilisePar.find((l) => l.causes.includes('liste'));
    assert.deepEqual(attribut.attributs, [{ nom: 'statut', label: 'Statut' }]);
    assert.ok(causes.has('etats'), 'un cycle de vie lit ses états dans cette liste');
    // Adresse aller-retour et recherche par libellé.
    const e = { sorte: 'enumeration', module: 'reservations', nom: 'StatutReservation' };
    assert.equal(adresseDe(e), '#/modele/objets/reservations/listes/StatutReservation');
    assert.deepEqual(elementDeLAdresse(adresseDe(e)), e);
    const r = await appeler('GET', '/api/modele/recherche?q=StatutReservation');
    assert.ok(r.corps.resultats.some((x) => x.sorte === 'enumeration' && x.nom === 'StatutReservation'), JSON.stringify(r.corps).slice(0, 400));
    // Liste introuvable : 404.
    assert.equal((await appeler('GET', '/api/modele/element?sorte=enumeration&module=reservations&nom=Absente')).status, 404);
  });
});

test('fiche d\'une entité : définition, listes du module et valeurs des seules listes que prennent ses attributs ; fiche d\'un module : ses listes ; versions du catalogue dans l\'application', async () => {
  await avecStudio(copie(), async ({ fiche }) => {
    const r = await fiche({ sorte: 'entite', module: 'reservations', nom: 'Reservation' });
    assert.equal(r.definition.attributes.statut.enum, 'StatutReservation');
    const liste = r.listes.find((l) => l.nom === 'StatutReservation');
    assert.ok(liste.valeurs.length >= 2, 'valeurs de la liste prise par « statut »');
    const s = await fiche(SALLE);
    assert.equal(s.listes.find((l) => l.nom === 'StatutReservation').valeurs, undefined, 'la salle ne prend pas cette liste');
    const m = await fiche({ sorte: 'module', module: 'reservations' });
    assert.deepEqual(m.enumerations.map((x) => x.nom), ['StatutReservation']);
    // Les versions du catalogue valent pour tout le projet : elles se règlent sur la page « Application ».
    assert.equal(m.versionsCatalogue, undefined);
    const a = await fiche({ sorte: 'application' });
    assert.ok(a.catalogue.some((c) => c.declare && c.version), 'version suivie de chaque module déclaré');
  });
});

test('index relu par module (?modules=) ; réponse d\'une saisie : modules touchés, état réduit du projet et fiche à jour', async () => {
  await avecStudio(copie('guichet-epreuve'), async ({ appeler, fiche }) => {
    const entier = await appeler('GET', '/api/modele/index');
    const partiel = await appeler('GET', '/api/modele/index?modules=acces');
    assert.equal(partiel.corps.partiel, true);
    assert.deepEqual(partiel.corps.modules.map((m) => m.nom), ['acces']);
    assert.deepEqual(partiel.corps.ordre, entier.corps.modules.map((m) => m.nom));
    assert.equal(partiel.corps.empreinte, entier.corps.empreinte);
    assert.ok(partiel.octets < entier.octets / 2, `index d'un module (${partiel.octets}) bien plus léger que l'index entier (${entier.octets})`);
    const zone = { sorte: 'entite', module: 'acces', nom: 'ZoneDemandee' };
    const f = await fiche(zone);
    const r = await appeler('POST', '/api/saisies', { element: zone, empreinteElement: f.empreinteElement, operation: { op: 'modifierAttribut', module: 'acces', entite: 'ZoneDemandee', attribut: 'justification', changements: { label: 'Motif de la demande' } } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.deepEqual(r.corps.touches, { modules: ['acces'], global: false });
    assert.equal(r.corps.projet.empreinte, r.corps.empreinte, 'état réduit du projet après la saisie');
    assert.equal(r.corps.projet.brouillon.id, r.corps.brouillon.id);
    assert.equal(r.corps.projet.brouillon.saisies.annuler.numero, r.corps.ligne.numero);
    const projet = await appeler('GET', '/api/projet');
    assert.deepEqual(r.corps.projet, projet.corps, 'même état que GET /api/projet');
    assert.equal(r.corps.fiche.definition.attributes.justification.label, 'Motif de la demande');
    // Une seconde saisie, depuis l'empreinte rendue : pas de faux 409, l'index « où est utilisé » mis à jour par
    // fichier rend la même fiche qu'un studio relancé.
    const r2 = await appeler('POST', '/api/saisies', { element: zone, empreinteElement: r.corps.empreinteElement, operation: { op: 'modifierEntite', module: 'acces', entite: 'ZoneDemandee', changements: { description: 'Zone du bâtiment demandée.' } } });
    assert.equal(r2.status, 200, JSON.stringify(r2.corps));
    assert.deepEqual(r2.corps.fiche.utilisePar, f.utilisePar);
  });
});

test('relecture d\'un brouillon : chaque changement porte son groupe (module, élément, libellés)', async () => {
  await avecStudio(copie(), async ({ appeler, fiche }) => {
    const f = await fiche(SALLE);
    const r = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: f.empreinteElement, operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places' } } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const rel = await appeler('GET', '/api/brouillon/relecture');
    assert.equal(rel.status, 200);
    const c = rel.corps.changements.find((x) => x.groupe?.element?.nom === 'Salle');
    assert.ok(c, JSON.stringify(rel.corps.changements.map((x) => x.groupe)));
    assert.deepEqual(c.groupe, { module: 'reservations', moduleLabel: 'Réservations', element: SALLE, elementLabel: 'Salle' });
  });
});

test('fiche d\'un cycle : les règles offertes pour l\'approbateur et la condition sont celles de l\'objet du cycle, ou d\'aucun objet', async () => {
  const dossier = copie('guichet-epreuve');
  await avecStudio(dossier, async ({ fiche }) => {
    const f = await fiche({ sorte: 'cycle', module: 'acces', fonctionnalite: 'badge-visiteur', nom: 'workflow' });
    const regles = f.reglesModule;
    assert.ok(Array.isArray(regles));
    assert.equal(regles.some((r) => r.nom === 'chefNiveauAcces'), false, 'une règle de l\'objet NiveauAcces n\'est pas offerte');
    assert.deepEqual(regles.filter((r) => r.entite && r.entite !== 'BadgeVisiteur'), []);
  });
});

