// Studio et reprises de données (docs/conception-reprise.md, section 13, étape 5 ; maquette UX-R2) : index, adresse et
// fiche d'une reprise (correspondance en phrases, membres non couverts, états, exemptions, rôles), fichiers d'essai
// (un fichier cité par les seuls scénarios tenus à l'écart est marqué, et absent de la fiche du module que lit
// l'assistant), inventaire et compte rendu du contrôle à blanc par la référence, recalculé après une saisie ; mesure
// des saisies (cible de 300 ms, docs/conception-edition-directe.md, section 4). Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { ficheElement } from '../src/studio/fiches.js';
import { essaiDeLaReprise } from '../src/studio/fiche-reprise.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { indexDuModele, elementsDeLIndex, chercher, elementsDuModele } from '../src/studio/index-modele.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { operationDansElement } from '../src/assistant/outils.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-reprise');
const REP = { sorte: 'reprise', module: 'fournitures', nom: 'demandes' };

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-reprises-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `epreuve-reprise-${n}`);
  cpSync(EPREUVE, d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  try { return await fn(appeler, studio); } finally { await studio.fermer(); }
}

test('index, adresse et recherche : la reprise a sa sorte, son adresse et son groupe de recherche', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const index = indexDuModele(espace);
  assert.deepEqual(index.modules.find((m) => m.nom === 'fournitures').reprises.map((d) => d.nom), ['structures', 'agents', 'categories', 'demandes']);
  assert.ok(elementsDeLIndex(index).some((e) => e.sorte === 'reprise' && e.nom === 'demandes'));
  assert.equal(adresseDe(REP), '#/modele/reprises/fournitures/demandes');
  assert.deepEqual(elementDeLAdresse('#/modele/reprises/fournitures/demandes'), REP);
  assert.deepEqual(elementDeLAdresse('#/modele/reprises/fournitures'), { sorte: 'module', module: 'fournitures', nom: 'fournitures', vue: 'reprises' });
  assert.ok(JSON.stringify(chercher(espace, elementsDuModele(espace), 'ancien registre', { sorte: 'reprise' })).includes('demandes'));
  const salles = indexDuModele(ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE }));
  assert.ok(salles.modules.every((m) => !('reprises' in m)));
});

test('fiche d\'une reprise : phrases, ordre conseillé, états, exemptions, rôles ; le module ne cite pas le fichier tenu à l\'écart', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const index = indexDesUtilisations(espace);
  const f = ficheElement(espace, REP, { index });
  assert.equal(f.label, 'Demandes de l\'ancien registre');
  assert.equal(f.source.phrase, 'fichier CSV séparé par des points-virgules, UTF-8');
  assert.deepEqual(f.apres.map((x) => x.nom), ['agents', 'categories']);
  assert.equal(f.colonnes.length, 11);
  assert.match(f.colonnes.find((c) => c.entete === 'Date du besoin').phrase, /jour\/mois\/année/);
  assert.deepEqual(f.nonCouverts, []);
  assert.deepEqual(f.etats[0].codes.map((c) => c.code), ['VALIDEE', 'REFUSEE', 'SOUMISE']);
  assert.match(f.circuits.phrase, /auteur d'origine déclaré par « Demandeur »/);
  assert.deepEqual(f.exemptions.notInPast.map((x) => x.membre), ['dateBesoin']);
  assert.ok(f.roles.find((r) => r.nom === 'repreneur').autorise);
  assert.ok(f.membres.find((m) => m.nom === 'statut').etat);
  assert.ok(f.utilisePar.some((u) => u.sorte === 'role' && u.nom === 'repreneur'));
  // La fiche ne lit aucun fichier d'essai : ni noms, ni valeurs.
  assert.ok(!JSON.stringify(f).includes('demandes-essai'));
  const m = ficheElement(espace, { sorte: 'module', module: 'fournitures', nom: 'fournitures' }, { index });
  assert.deepEqual(m.fichiersDImport.map((x) => x.nom), ['agents-essai-dates.csv', 'agents-essai.csv', 'categories-essai.csv', 'demandes-essai-corrige.csv', 'demandes-essai.csv', 'structures-essai-responsables.csv', 'structures-essai.csv']);
  // Matrice des droits du module : la colonne « Reprises » dit ce que chaque rôle peut lancer.
  const droits = ficheElement(espace, { sorte: 'droits', module: 'fournitures' }, { index });
  const matrice = JSON.stringify(droits);
  assert.ok(matrice.includes('"avecReprises":true'), 'colonne Reprises');
  assert.ok(matrice.includes('Catégories de l\'ancien registre, Demandes de l\'ancien registre'));
  // Opérations admises par la garde de la fiche.
  assert.ok(operationDansElement({ op: 'lierColonne', module: 'fournitures', reprise: 'demandes', colonne: 'X', membre: 'objet' }, REP, espace));
  assert.ok(!operationDansElement({ op: 'lierColonne', module: 'fournitures', reprise: 'categories', colonne: 'X', membre: 'code' }, REP, espace));
});

test('fichiers d\'essai : tenu à l\'écart marqué, inventaire par colonne, compte rendu de la référence', async () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const e = await essaiDeLaReprise(espace, CATALOGUE, { module: 'fournitures', nom: 'demandes', fichier: 'demandes-essai.csv' });
  assert.ok(e.fichiers.find((x) => x.nom === 'demandes-motif-corrige.csv').tenu);
  assert.ok(!e.fichiers.find((x) => x.nom === 'demandes-essai.csv').tenu);
  assert.equal(e.inventaire.lignes, 4);
  const categorie = e.inventaire.colonnes.find((c) => c.entete === 'Catégorie');
  assert.equal(categorie.membre, 'categorie');
  assert.equal(e.compteRendu.personne.id, 'mariama');
  assert.deepEqual(e.compteRendu.counts, { created: 3, updated: 0, unchanged: 0, rejected: 1, warnings: 0 });
  assert.deepEqual(e.compteRendu.colonnes, { Catégorie: { errors: 1, warnings: 0 } });
  assert.equal(e.compteRendu.lignes.find((l) => l.outcome === 'rejected').line, 5);
  // Mauvais encodage déclaré : le fichier se lit autrement, jamais d'exception.
  const autre = await essaiDeLaReprise(espace, CATALOGUE, { module: 'fournitures', nom: 'categories' });
  assert.ok(autre.inventaire.lignes > 0);
});

test('saisies par POST /api/saisies : délier puis relier une colonne recalcule le compte rendu ; mesure des saisies', async () => {
  const d = copie();
  await avecStudio(d, async (appeler) => {
    assert.equal((await appeler('GET', '/api/projet')).corps.vues.reprises, true);
    const fiche = async () => (await appeler('GET', '/api/modele/element?sorte=reprise&module=fournitures&nom=demandes')).corps;
    const durees = [];
    const saisir = async (operation) => {
      const f = await fiche();
      const t = performance.now();
      const r = await appeler('POST', '/api/saisies', { element: REP, empreinteElement: f.empreinteElement, operation });
      durees.push(performance.now() - t);
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      return r;
    };
    const essai = async () => (await appeler('GET', '/api/reprises/essai?module=fournitures&nom=demandes&fichier=demandes-essai.csv')).corps;
    assert.equal((await essai()).compteRendu.counts.rejected, 1);
    // La colonne « Catégorie » déliée : elle est ignorée, et la catégorie (obligatoire) n'est plus couverte.
    await saisir({ op: 'delierColonne', module: 'fournitures', reprise: 'demandes', colonne: 'Catégorie' });
    const f = await fiche();
    assert.ok(f.nonCouverts.some((m) => m.nom === 'categorie'));
    const e = await essai();
    assert.ok(e.inventaire.colonnes.find((c) => c.entete === 'Catégorie').ignoree);
    await saisir({ op: 'lierColonne', module: 'fournitures', reprise: 'demandes', colonne: 'Catégorie', membre: 'categorie' });
    assert.equal((await essai()).compteRendu.counts.rejected, 1);
    for (let i = 0; i < 4; i += 1) await saisir({ op: 'modifierReprise', module: 'fournitures', reprise: 'demandes', changements: { description: `Essai ${i}` } });
    await saisir({ op: 'admettreEtat', module: 'fournitures', reprise: 'demandes', membre: 'statut', etat: 'BROUILLON' });
    await saisir({ op: 'retirerEtat', module: 'fournitures', reprise: 'demandes', membre: 'statut', etat: 'BROUILLON' });
    const triees = [...durees].sort((a, b) => a - b);
    const mediane = triees[Math.floor(triees.length / 2)];
    console.log(`saisies d'une reprise : médiane ${Math.round(mediane)} ms, plus lente ${Math.round(triees.at(-1))} ms (${durees.length})`);
    if (process.env.DEFAR_MESURES) assert.ok(mediane < 300, `médiane ${mediane} ms`);
    assert.equal(lireJson(join(dossierBrouillon(d), 'modules/fournitures/imports.json')).imports.demandes.description, 'Essai 3');
    assert.equal((await appeler('GET', '/api/reprises/essai?module=fournitures&nom=inconnue')).status, 404);
  });
});

