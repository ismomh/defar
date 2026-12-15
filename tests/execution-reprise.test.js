// Reprise de données dans le moteur de référence (docs/conception-reprise.md, étape 2 ; docs/execution.md, « Reprise de
// données ») sur l'application d'épreuve examples/epreuve-reprise (fictive) : contrôle à blanc sans écriture (compteurs
// compris), application tout ou rien du même fichier sur le même modèle, journal hors de la transaction du lot, second
// passage inchangé, mise à jour des seuls membres repris, compositions comparées dans l'ordre, enregistrement supprimé
// jamais ranimé, unicité jugée par index, marque _import, audit de l'opérateur, historique de source import, compteurs,
// boucle d'une relation vers l'entité même, hors de toute portée, fenêtre, OpenAPI et /api/meta/session, banc ; et les
// cas de la relecture de l'étape 2 : état vide, auteur absent, rôle restreint, approbation partielle (modifie-depuis),
// numéro attribué à la création, correction de l'état ou d'un numéro, autre reprise, unicité hors de l'identité.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { JugeDUnicite, fenetre, MULTIPART } from '../src/execution/reprise.js';
import { cleDeCompteur } from '../src/numerotation.js';
import { ecrireClasseur, classeurDesDemandes, demandesDeBase, lignesDeBase, lotDuBanc } from '../scripts/fichiers-d-import-d-essai.mjs';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/epreuve-reprise');
const CATALOGUE = join(racine, 'examples/catalogue');
const IMPORTS = join(PROJET, 'modules/fournitures/imports');
const DEMANDES = '/api/imports/fournitures/demandes';
const CATEGORIES = '/api/imports/fournitures/categories';

const fichier = (octets, name = 'lot.xlsx') => ({ [MULTIPART]: true, name, content: Buffer.from(octets).toString('base64') });
const essai = (nom) => fichier(readFileSync(join(IMPORTS, nom)), nom);

/** Moteur de l'épreuve, prêt ; appel(persona, méthode, chemin, corps, requête) → { status, corps }. */
async function epreuve({ modifier = null } = {}) {
  let moteur;
  if (modifier) {
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const resolu = resoudreProjet(projet);
    modifier(resolu.modele);
    const { implementations } = await chargerImplementations(projet, resolu.modele);
    moteur = creerMoteur(resolu.modele, { implementations, essai: resolu.essai, ressources: resolu.ressources });
    moteur.reinitialiser();
  } else ({ moteur } = await demarrer(PROJET, { catalogue: CATALOGUE }));
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (persona, methode, chemin, corps, requete) => {
    const r = appel(persona, methode, chemin, corps, requete);
    assert.ok(r.status < 300, `${methode} ${chemin} : ${r.status} ${JSON.stringify(r.corps)}`);
    return r.corps;
  };
  /** Contrôle puis applique un fichier ; rend le lot appliqué. */
  const reprendre = (base, f, persona = 'zoe') => {
    const lot = ok(persona, 'POST', `${base}/check`, f);
    return ok(persona, 'POST', `${base}/runs/${lot.id}/apply`, f);
  };
  const demandes = () => moteur.magasin.tous('fournitures:Demande').filter((x) => !x._deleted);
  const parNumero = (n) => demandes().find((x) => x.numeroAncien === n);
  /** Le lot rendu par un contrôle, avec son compte rendu entier (outcome=all). */
  const compteRendu = (lot, base = DEMANDES) => ok('zoe', 'GET', `${base}/runs/${lot.id}`, null, { outcome: 'all' });
  return { moteur, appel, ok, reprendre, demandes, parNumero, compteRendu };
}

/** Photographie des tables métier, de l'historique, des journaux du mode essai et des compteurs. */
function photo(moteur) {
  const tables = {};
  for (const ref of Object.keys(moteur.modele.entities)) tables[ref] = moteur.magasin.tous(ref);
  for (const t of ['_history', '_events', '_notifications', '_approvals']) tables[t] = moteur.magasin.tous(t);
  return JSON.stringify({ tables, compteurs: [...moteur.magasin.compteurs] });
}

describe('contrôle à blanc', () => {
  test("n'écrit rien, compteurs compris, et journalise le lot (status checked) hors de sa transaction annulée", async () => {
    const { moteur, ok } = await epreuve();
    const avant = photo(moteur);
    const lot = ok('zoe', 'POST', `${DEMANDES}/check`, essai('demandes-essai.xlsx'));
    assert.equal(lot.status, 'checked');
    assert.deepEqual(lot.counts, { created: 4, updated: 0, unchanged: 0, rejected: 0, warnings: 1 });
    assert.equal(photo(moteur), avant);
    assert.deepEqual(Object.keys(lot).sort(), ['appliedAt', 'by', 'checkedAt', 'counts', 'file', 'id', 'ignoredColumns', 'import', 'items', 'label', 'page', 'size', 'status', 'total', 'windowUntil']);
    assert.deepEqual(lot.by, { login: 'N001', label: 'Zoé Exemple' });
    assert.equal(lot.file.lines, 4);
    assert.match(lot.file.sha256, /^[0-9a-f]{64}$/);
    const journal = ok('zoe', 'GET', `${DEMANDES}/runs`);
    assert.equal(journal.total, 1);
    assert.equal(journal.items[0].id, lot.id);
    // Compte rendu entier (outcome=all) : chaque ligne, son issue et ses erreurs.
    const toutes = ok('zoe', 'GET', `${DEMANDES}/runs/${lot.id}`, null, { outcome: 'all' });
    assert.deepEqual(toutes.items.map((i) => [i.line, i.outcome]), [[2, 'created'], [3, 'created'], [4, 'created'], [5, 'created']]);
    assert.deepEqual(toutes.items[2].errors.map((x) => [x.column, x.code, x.warning]), [['Référence', 'reference-absente', true]]);
    assert.ok(toutes.items.every((i) => i.record === undefined), 'un lot contrôlé ne cite pas les identifiants de sa transaction annulée');
    assert.equal(ok('zoe', 'GET', `${DEMANDES}/runs/${lot.id}`).total, 0); // rejected par défaut
    assert.equal(ok('zoe', 'GET', `${DEMANDES}/runs/${lot.id}`, null, { outcome: 'warnings' }).total, 1);
  });

  test('ordre des contrôles : reprise inconnue, rubrique, fenêtre, fichier absent, lot illisible', async () => {
    const { moteur, appel } = await epreuve();
    assert.equal(appel('zoe', 'POST', '/api/imports/fournitures/inconnue/check', essai('categories.csv')).status, 404);
    const interdit = appel('leo', 'POST', `${CATEGORIES}/check`, essai('categories.csv'));
    assert.deepEqual([interdit.status, interdit.corps.code], [403, 'forbidden']);
    const sansFichier = appel('zoe', 'POST', `${CATEGORIES}/check`, { name: 'categories.csv' });
    assert.deepEqual([sansFichier.status, sansFichier.corps.code], [400, 'bad-request']);
    const illisible = appel('zoe', 'POST', `${DEMANDES}/check`, fichier(Buffer.from('pas un classeur'), 'demandes.xlsx'));
    assert.equal(illisible.status, 422);
    assert.equal(illisible.corps.code, 'fichier-illisible');
    const lourd = appel('zoe', 'POST', `${CATEGORIES}/check`, fichier(Buffer.alloc(10 * 1024 * 1024 + 1, 0x41), 'categories.csv'));
    assert.equal(lourd.status, 413);
    moteur.repriseFermee = true;
    const fermee = appel('leo', 'POST', `${CATEGORIES}/check`, essai('categories.csv'));
    assert.equal(fermee.status, 403, 'la rubrique se juge avant la fenêtre');
    assert.deepEqual([appel('zoe', 'POST', `${CATEGORIES}/check`, essai('categories.csv')).status, appel('zoe', 'POST', `${CATEGORIES}/check`, essai('categories.csv')).corps.code], [409, 'import-closed']);
  });

  test('membre repris en lecture seule pour le rôle de la reprise : 403 attribute-not-writable avec sa colonne', async () => {
    const { appel } = await epreuve({ modifier: (m) => { m.moduleRoles['fournitures:repreneur'].entities['fournitures:Demande'].attributes = { objet: 'read' }; } });
    const r = appel('zoe', 'POST', `${DEMANDES}/check`, essai('demandes-essai.xlsx'));
    assert.equal(r.status, 403);
    assert.equal(r.corps.code, 'attribute-not-writable');
    assert.deepEqual(r.corps.errors.map((x) => [x.column, x.path]), [['Objet', 'objet']]);
  });
});

describe('application', () => {
  test('tout ou rien : une ligne devenue fautive entre le contrôle et l\'application annule tout, le lot refusé est journalisé', async () => {
    const { moteur, appel, ok, demandes } = await epreuve();
    const f = essai('demandes-essai.xlsx');
    const lot = ok('zoe', 'POST', `${DEMANDES}/check`, f);
    // Entre-temps, Léo saisit une demande sous le numéro R-103 de l'ancien registre.
    ok('leo', 'POST', '/api/data/fournitures/Demande', { numeroAncien: 'R-103', objet: 'Saisie concurrente', dateBesoin: '2027-01-20', categorie: moteur.magasin.tous('fournitures:CategorieFourniture')[0].id });
    const avant = photo(moteur);
    const r = appel('zoe', 'POST', `${DEMANDES}/runs/${lot.id}/apply`, f);
    assert.equal(r.status, 422);
    assert.equal(r.corps.code, 'import-rejected');
    assert.equal(r.corps.run.status, 'rejected');
    assert.deepEqual(r.corps.run.items.map((i) => [i.sheet ?? null, i.line, i.errors[0].code]), [[null, 4, 'existe'], ['Lignes', 5, 'parent']]);
    assert.equal(photo(moteur), avant, 'rien n\'est écrit, compteurs compris');
    assert.equal(demandes().length, 4);
    assert.equal(ok('zoe', 'GET', `${DEMANDES}/runs/${lot.id}`).status, 'rejected');
    // Un lot refusé ne s'applique plus : son compte rendu a des refus.
    assert.equal(appel('zoe', 'POST', `${DEMANDES}/runs/${lot.id}/apply`, f).corps.code, 'import-has-rejections');
  });

  test('même fichier et même modèle : import-file-changed, import-stale, import-applied, lot inconnu', async () => {
    const { moteur, appel, ok } = await epreuve();
    const f = essai('categories.csv');
    const lot = ok('zoe', 'POST', `${CATEGORIES}/check`, f);
    assert.equal(appel('zoe', 'POST', `${CATEGORIES}/runs/inconnu/apply`, f).status, 404);
    assert.equal(appel('zoe', 'POST', `${CATEGORIES}/runs/${lot.id}/apply`, fichier(Buffer.from('Code;Libellé\r\nAUT;Autre\r\n'), 'categories.csv')).corps.code, 'import-file-changed');
    const empreinte = moteur.empreinteDuModele;
    moteur.empreinteDuModele = 'un autre modèle';
    assert.equal(appel('zoe', 'POST', `${CATEGORIES}/runs/${lot.id}/apply`, f).corps.code, 'import-stale');
    moteur.empreinteDuModele = empreinte;
    assert.equal(ok('zoe', 'POST', `${CATEGORIES}/runs/${lot.id}/apply`, f).status, 'applied');
    assert.equal(appel('zoe', 'POST', `${CATEGORIES}/runs/${lot.id}/apply`, f).corps.code, 'import-applied');
  });

  test('sans transition ni effet : état écrit, aucun événement ni notification ; audit de l\'opérateur, marque et historique', async () => {
    const { moteur, ok, reprendre, parNumero } = await epreuve();
    const evenements = moteur.magasin.tous('_events').length;
    const notifications = moteur.magasin.tous('_notifications').length;
    const lot = reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    assert.equal(lot.status, 'applied');
    assert.equal(moteur.magasin.tous('_events').length, evenements);
    assert.equal(moteur.magasin.tous('_notifications').length, notifications);
    const r101 = ok('zoe', 'GET', `/api/data/fournitures/Demande/${parNumero('R-101').id}`);
    assert.equal(r101.statut, 'VALIDEE');
    assert.equal(r101._audit.createdBy.login, 'N001');
    assert.deepEqual(r101._import, { import: 'fournitures:demandes', label: 'Demandes de l\'ancien registre', run: lot.id, outcome: 'created', at: lot.appliedAt, by: { login: 'N001', label: 'Zoé Exemple' } });
    assert.deepEqual(r101.lignes.map((l) => [l.article, l.quantite]), [['Cartouche noire', 4], ['Cartouche couleur', 2]]);
    const h = ok('zoe', 'GET', `/api/data/fournitures/Demande/${r101.id}/_history`);
    assert.deepEqual(h.items.map(({ kind, source, import: i, importLabel, run, to, toLabel }) => ({ kind, source, import: i, importLabel, run, to, toLabel })), [
      { kind: 'created', source: 'import', import: 'fournitures:demandes', importLabel: 'Demandes de l\'ancien registre', run: lot.id, to: 'VALIDEE', toLabel: 'Validée' },
    ]);
    // La liste ne porte pas la marque ; une entité non visée n'en a pas.
    assert.ok(!Object.hasOwn(ok('zoe', 'GET', '/api/data/fournitures/Demande').items[0], '_import'));
    assert.ok(!Object.hasOwn(r101.lignes[0], '_import'));
  });

  test('circuit ouvert sans bruit, son auteur écarté ; un circuit franchi dès l\'ouverture refuse la ligne', async () => {
    const { moteur, reprendre, parNumero, ok } = await epreuve();
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const r103 = parNumero('R-103');
    const obs = ok(null, 'POST', '/api/essai/observer', { entity: 'fournitures:Demande', id: r103.id, paths: [] });
    assert.deepEqual(obs.awaiting.sort(), ['N002', 'N005']);
    assert.equal(moteur.magasin.tous('_notifications').length, 0);
    const erreurs = ok('zoe', 'POST', `${DEMANDES}/check`, essai('demandes-erreurs.xlsx'));
    const r205 = erreurs.items.find((i) => i.line === 7);
    assert.equal(r205.errors[0].code, 'circuit-franchi');
  });

  test('compteurs : portés au plus grand numéro repris de l\'année ; une valeur hors format est gardée telle quelle', async () => {
    const { moteur, reprendre, ok, parNumero } = await epreuve();
    const demandes = demandesDeBase();
    demandes[0][1] = 'ANCIEN-17'; // hors format : gardé, sans effet sur le compteur
    demandes[3][1] = 'DF-2027-0012';
    reprendre(DEMANDES, fichier(classeurDesDemandes(demandes, lignesDeBase())));
    assert.equal(parNumero('R-101').reference, 'ANCIEN-17');
    const neuve = ok('leo', 'POST', '/api/data/fournitures/Demande', { objet: 'Agrafes', dateBesoin: '2027-01-20', categorie: parNumero('R-101').categorie }, { transition: 'soumettre' });
    assert.equal(ok('leo', 'GET', `/api/data/fournitures/Demande/${neuve.id}`).reference, 'DF-2027-0013');
    assert.equal(moteur.magasin.compteurs.get(cleDeCompteur('fournitures:Demande', 'reference', '2026')), 42);
  });

  test('état vide : etat-non-admis, aucun enregistrement hors de son cycle de vie', async () => {
    const { ok, appel, demandes } = await epreuve();
    const f = fichier(classeurDesDemandes([['R-401', 'DF-2026-0090', 'Objet', '12/03/2026', '30/03/2026', 'N003', 'BUR', 10, 'Non', null, null, null]], []));
    const lot = ok('zoe', 'POST', `${DEMANDES}/check`, f);
    assert.deepEqual(lot.items.map((i) => [i.line, i.errors.map((x) => [x.column, x.code])]), [[2, [['Statut', 'etat-non-admis']]]]);
    assert.match(lot.items[0].errors[0].message, /vide/);
    assert.equal(appel('zoe', 'POST', `${DEMANDES}/runs/${lot.id}/apply`, f).corps.code, 'import-has-rejections');
    assert.equal(demandes().length, 3);
  });

  test('circuit à ouvrir sans auteur : la ligne est refusée (required sur la colonne de l\'auteur)', async () => {
    const { ok, compteRendu } = await epreuve({ modifier: (m) => { m.entities['fournitures:Demande'].members.demandeur.required = false; } });
    const lot = compteRendu(ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes([
      ['R-501', null, 'En attente sans demandeur', '10/12/2026', '10/02/2027', null, 'BUR', 10, 'Non', 'En attente', null, null],
      ['R-502', 'DF-2026-0091', 'Validée sans demandeur', '10/12/2026', '10/02/2027', null, 'BUR', 10, 'Non', 'Validée', null, null],
    ], []))));
    assert.deepEqual(lot.items.map((i) => [i.line, i.outcome, i.errors.filter((x) => !x.warning).map((x) => [x.column, x.code])]), [
      [2, 'rejected', [['Demandeur (matricule)', 'required']]],
      [3, 'created', []],
    ]);
  });

  test('un rôle de reprise réservé à une structure, de portée restreinte ou filtré ne l\'applique pas : 403', async () => {
    const roles = (m) => m.moduleRoles['fournitures:repreneur'];
    for (const modifier of [
      (m) => { roles(m).for = { structure: 'SITE-NORD', includeDescendants: false }; },
      (m) => { roles(m).scope = 'structure'; },
      (m) => { roles(m).entities['fournitures:CategorieFourniture'].filter = { '==': [{ var: 'code' }, 'BUR'] }; },
    ]) {
      const { appel, ok } = await epreuve({ modifier });
      assert.ok(ok('zoe', 'GET', '/api/imports').items.some((i) => i.id === 'fournitures:categories'), 'la reprise reste citée par un rôle de la session');
      const r = appel('zoe', 'POST', `${CATEGORIES}/check`, essai('categories.csv'));
      assert.deepEqual([r.status, r.corps.code], [403, 'forbidden'], modifier.toString());
      assert.match(r.corps.detail, /sans réserve de structure, de portée all et sans filtre/);
    }
  });
});

describe('exemptions', () => {
  test('sans ses exemptions, la reprise refuse les demandes au besoin passé et au montant au-dessus du plafond', async () => {
    const { ok } = await epreuve({ modifier: (m) => { m.imports['fournitures:demandes'].exempt = { notInPast: [], rules: [] }; } });
    const lot = ok('zoe', 'POST', `${DEMANDES}/check`, essai('demandes-essai.xlsx'));
    const r101 = lot.items.find((i) => i.line === 2 && !i.sheet);
    assert.deepEqual(r101.errors.map((x) => [x.column ?? null, x.code, x.rule ?? null]), [
      ['Date du besoin', 'notInPast', null], [null, 'rule', 'fournitures:montantPlafonne'],
    ]);
    assert.equal(lot.counts.created, 2, 'R-103 et R-104 (besoin à venir, montant sous le plafond) passent seules');
  });
});

describe('reprise répétable', () => {
  test('second passage : tout inchangé, versions et historique intacts', async () => {
    const { reprendre, demandes } = await epreuve();
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const versions = demandes().map((x) => [x.numeroAncien, x._version]);
    const second = reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    assert.deepEqual(second.counts, { created: 0, updated: 0, unchanged: 4, rejected: 0, warnings: 0 });
    assert.deepEqual(demandes().map((x) => [x.numeroAncien, x._version]), versions);
  });

  test('correction : seuls les membres repris changent ; lignes de composition comparées dans l\'ordre et remplacées en bloc', async () => {
    const { reprendre, parNumero, ok, moteur } = await epreuve();
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const avant = parNumero('R-101');
    // Mêmes lignes, ordre inversé : la composition diffère.
    const lignes = lignesDeBase();
    [lignes[0], lignes[1]] = [lignes[1], lignes[0]];
    const lot = reprendre(DEMANDES, fichier(classeurDesDemandes(demandesDeBase(), lignes)));
    assert.deepEqual(lot.counts, { created: 0, updated: 1, unchanged: 3, rejected: 0, warnings: 0 });
    const apres = ok('zoe', 'GET', `/api/data/fournitures/Demande/${avant.id}`);
    assert.deepEqual(apres.lignes.map((l) => l.article), ['Cartouche couleur', 'Cartouche noire']);
    assert.equal(apres._version, avant._version + 1);
    assert.equal(apres._import.outcome, 'updated');
    assert.equal(apres.statut, 'VALIDEE');
    // Les lignes remplacées sont supprimées (suppression logique), jamais ranimées.
    const anciennes = moteur.magasin.tous('fournitures:LigneDemande').filter((l) => l.demande === avant.id);
    assert.equal(anciennes.filter((l) => l._deleted).length, 2);
    // Une mise à jour n'inscrit rien à l'historique.
    assert.equal(ok('zoe', 'GET', `/api/data/fournitures/Demande/${avant.id}/_history`).total, 1);
  });

  test('référence séquentielle attribuée à la création, colonne vide : le second passage est inchangé, le numéro gardé', async () => {
    const { reprendre, parNumero } = await epreuve({ modifier: (m) => {
      for (const w of m.workflows) for (const t of w.transitions) t.onComplete = (t.onComplete ?? []).filter((a) => a.assign === undefined);
    } });
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const numero = parNumero('R-103').reference;
    assert.match(numero, /^DF-2027-\d{4}$/, 'attribuée à la création, sans action assign');
    const second = reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    assert.deepEqual(second.counts, { created: 0, updated: 0, unchanged: 4, rejected: 0, warnings: 0 });
    assert.equal(parNumero('R-103').reference, numero);
  });

  test('correction de l\'état d\'un enregistrement repris : etat-modifie, l\'état reste', async () => {
    const { reprendre, ok, parNumero } = await epreuve();
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const demandes = demandesDeBase();
    demandes[0][9] = 'Refusée'; // R-101, Validée
    demandes[0][10] = 'Budget épuisé';
    const lot = ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes(demandes, lignesDeBase())));
    assert.deepEqual(lot.items.filter((i) => !i.sheet).map((i) => [i.line, i.errors.map((x) => [x.column, x.code])]), [[2, [['Statut', 'etat-modifie']]]]);
    assert.equal(parNumero('R-101').statut, 'VALIDEE');
  });

  test('correction d\'une référence déjà attribuée : attribute-not-writable', async () => {
    const { reprendre, ok, parNumero } = await epreuve();
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const demandes = demandesDeBase();
    demandes[0][1] = 'DF-2026-0099';
    const lot = ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes(demandes, lignesDeBase())));
    assert.deepEqual(lot.items.filter((i) => !i.sheet).map((i) => [i.line, i.errors.map((x) => [x.column, x.code])]), [[2, [['Référence', 'attribute-not-writable']]]]);
    assert.equal(parNumero('R-101').reference, 'DF-2026-0041');
  });

  test('modifie-depuis : une étape approuvée sur deux, sans changement de version, suffit', async () => {
    const { reprendre, ok, appel, parNumero } = await epreuve({ modifier: (m) => {
      m.workflows.find((w) => w.approvals?.visa).approvals.visa.steps.push({ name: 'second-visa', label: 'Second visa', approver: { role: 'fournitures:chef' } });
    } });
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const r103 = parNumero('R-103');
    ok('ines', 'POST', `/api/data/fournitures/Demande/${r103.id}/transitions/valider`, {});
    assert.deepEqual([parNumero('R-103').statut, parNumero('R-103')._version], ['SOUMISE', r103._version], 'la première étape approuvée n\'avance ni l\'état ni la version');
    const demandes = demandesDeBase();
    demandes[2][2] = 'Classeurs corrigés';
    const lot = ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes(demandes, lignesDeBase())));
    assert.deepEqual(lot.items.filter((i) => !i.sheet).map((i) => [i.line, i.errors.map((x) => x.code)]), [[4, ['modifie-depuis']]]);
    assert.equal(appel('zoe', 'POST', `${DEMANDES}/runs/${lot.id}/apply`, fichier(classeurDesDemandes(demandes, lignesDeBase()))).corps.code, 'import-has-rejections');
  });

  test('un enregistrement écrit par une autre reprise ne se corrige pas : existe', async () => {
    const { reprendre, ok } = await epreuve({ modifier: (m) => {
      m.imports['fournitures:categories-bis'] = { ...structuredClone(m.imports['fournitures:categories']), label: 'Catégories, second fichier', onExisting: 'update' };
      m.moduleRoles['fournitures:repreneur'].imports.push('fournitures:categories-bis');
    } });
    reprendre(CATEGORIES, essai('categories.csv'));
    const corrige = fichier(Buffer.from('Code;Libellé\r\nMOB;Mobilier de bureau\r\n', 'latin1'), 'categories.csv');
    const lot = ok('zoe', 'POST', '/api/imports/fournitures/categories-bis/check', corrige);
    assert.deepEqual(lot.items.map((i) => [i.line, i.errors.map((x) => x.code)]), [[2, ['existe']]]);
  });

  test('un enregistrement supprimé n\'est jamais ranimé : la reprise en crée un autre', async () => {
    const { reprendre, ok, moteur } = await epreuve();
    reprendre(CATEGORIES, essai('categories.csv'));
    const mob = moteur.magasin.tous('fournitures:CategorieFourniture').find((x) => x.code === 'MOB');
    ok('zoe', 'DELETE', `/api/data/fournitures/CategorieFourniture/${mob.id}`);
    const lot = reprendre(CATEGORIES, essai('categories.csv'));
    assert.deepEqual([lot.counts.created, lot.counts.unchanged], [1, 2]);
    const mobs = moteur.magasin.tous('fournitures:CategorieFourniture').filter((x) => x.code === 'MOB');
    assert.equal(mobs.length, 2);
    assert.deepEqual(mobs.map((x) => x._deleted), [true, false]);
  });
});

describe('organigramme et portée', () => {
  test('relation vers l\'entité même : ordre d\'écriture du fichier, boucle refusée sur chacune de ses lignes', async () => {
    const { appel } = await epreuve();
    const structures = (rangees) => fichier(ecrireClasseur([{ nom: 'Structures', rangees: [{ cellules: ['Code', 'Libellé', 'Niveau', 'Rattachée à'] }, ...rangees.map((c) => ({ cellules: c }))] }]), 'structures.xlsx');
    const boucle = appel('zoe', 'POST', '/api/imports/fournitures/structures/check', structures([
      ['SITE-A', 'Site A', 'Site', 'SITE-B'], ['SITE-B', 'Site B', 'Site', 'SITE-A'], ['SITE-C', 'Site C', 'Site', 'DG'],
    ]));
    assert.equal(boucle.status, 201);
    assert.deepEqual(boucle.corps.counts, { created: 1, updated: 0, unchanged: 0, rejected: 2, warnings: 0 });
    assert.deepEqual(boucle.corps.items.map((i) => [i.line, i.errors[0].code, i.errors[0].column]), [[2, 'cycle', 'Rattachée à'], [3, 'cycle', 'Rattachée à']]);
  });

  test('enregistrement rattaché à aucune structure : avertissement hors-de-toute-portee, la ligne est reprise', async () => {
    const { reprendre, moteur } = await epreuve({ modifier: (m) => { m.entities['rh-socle:Agent'].members.structure.required = false; } });
    moteur.magasin.inserer('rh-socle:Agent', { id: 'agent-sans-structure', _version: 1, _deleted: false, matricule: 'X001', nomComplet: 'Xavier Exemple', email: 'x@exemple.org', structure: null });
    const demandes = demandesDeBase().slice(0, 1);
    demandes[0][5] = 'X001';
    const lot = reprendre(DEMANDES, fichier(classeurDesDemandes(demandes, [])));
    assert.equal(lot.counts.created, 1);
    assert.equal(lot.counts.warnings, 1);
  });

  test('warnings compte les lignes reprises qui portent un avertissement, pas les avertissements ni les lignes refusées', async () => {
    const { ok, moteur, compteRendu } = await epreuve({ modifier: (m) => { m.entities['rh-socle:Agent'].members.structure.required = false; } });
    moteur.magasin.inserer('rh-socle:Agent', { id: 'agent-sans-structure', _version: 1, _deleted: false, matricule: 'X001', nomComplet: 'Xavier Exemple', email: 'x@exemple.org', structure: null });
    // Ligne 2 : référence vide d'une demande validée (reference-absente) et demandeur sans structure (hors-de-toute-portee).
    // Ligne 3 : refusée (circuit franchi), avec l'avertissement reference-absente.
    const lot = compteRendu(ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes([
      ['R-301', null, 'Deux avertissements', '10/12/2026', '10/02/2027', 'X001', 'BUR', 10, 'Non', 'Validée', null, null],
      ['R-302', null, 'Demande de la cheffe en attente', '10/12/2026', '10/02/2027', 'S001', 'BUR', 10, 'Non', 'En attente', null, null],
    ], []))));
    assert.deepEqual(lot.items.map((i) => [i.line, i.outcome, i.errors.map((x) => x.code)]), [
      [2, 'created', ['reference-absente', 'hors-de-toute-portee']],
      [3, 'rejected', ['circuit-franchi', 'reference-absente']],
    ]);
    assert.equal(lot.counts.warnings, 1);
    const filtre = ok('zoe', 'GET', `${DEMANDES}/runs/${lot.id}`, null, { outcome: 'warnings' });
    assert.deepEqual([filtre.total, filtre.items.map((i) => i.line)], [1, [2]]);
  });

  test('les entités de rh-socle exportées en écriture se reprennent ; la structure de chacun est gardée', async () => {
    const { reprendre, ok, moteur } = await epreuve();
    reprendre('/api/imports/fournitures/structures', essai('structures.xlsx'));
    reprendre('/api/imports/fournitures/agents', essai('agents.xlsx'));
    const o001 = moteur.magasin.tous('rh-socle:Agent').find((x) => x.matricule === 'O001');
    const lu = ok('zoe', 'GET', `/api/data/rh-socle/Agent/${o001.id}`);
    assert.equal(lu.structure._display, 'Antenne du site Ouest');
    assert.equal(lu._import.import, 'fournitures:agents');
  });
});

describe('juge d\'unicité', () => {
  test('une ligne refusée après son écriture ne laisse rien dans l\'index : la suivante de même valeur unique est créée, dans les deux ordres', async () => {
    const { ok, compteRendu } = await epreuve();
    const ligne = (numero, objet) => [numero, 'DF-2026-0050', objet, '12/03/2026', '30/03/2026', 'N003', 'BUR', 10, 'Non', 'Validée', null, null];
    const refusee = ligne('R-201', null); // Objet vide : refusée par la validation, après l'insertion
    const valable = ligne('R-202', 'Objet valable');
    const autre = ['R-200', 'DF-2026-0051', 'Autre référence', '12/03/2026', '30/03/2026', 'N003', 'BUR', 10, 'Non', 'Validée', null, null];
    for (const demandes of [[refusee, valable], [autre, refusee, valable]]) {
      const lot = compteRendu(ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes(demandes, []))));
      assert.deepEqual(lot.items.map((i) => [i.outcome, i.errors.map((x) => x.code)]).at(-2), ['rejected', ['required']]);
      assert.deepEqual(lot.items.at(-1).outcome, 'created', JSON.stringify(lot.items));
    }
  });

  test('deux lignes de même valeur sur un attribut unique hors de l\'identité : la seconde est refusée unique', async () => {
    const { ok, compteRendu } = await epreuve();
    const demandes = demandesDeBase().slice(0, 2);
    demandes[1][1] = demandes[0][1]; // même Référence (unique), identités différentes
    const lot = compteRendu(ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes(demandes, []))));
    assert.deepEqual(lot.items.map((i) => [i.line, i.outcome, i.errors.map((x) => [x.column, x.code])]), [
      [2, 'created', []], [3, 'rejected', [['Référence', 'unique']]],
    ]);
  });

  test('contrainte unique composée : le juge rend la même réponse que Moteur.valider sans l\'option unicite', async () => {
    const { ok, moteur, demandes, compteRendu } = await epreuve({ modifier: (m) => {
      m.entities['fournitures:Demande'].constraints = [...(m.entities['fournitures:Demande'].constraints ?? []), { rule: 'unique', fields: ['objet', 'categorie'], message: 'Une demande de même objet existe déjà dans cette catégorie' }];
    } });
    const base = demandesDeBase();
    const lignes = [...base, ['R-105', null, base[0][2], '03/01/2027', '29/01/2027', 'N003', 'BUR', 12, 'Non', 'Refusée', 'Déjà en stock', null]];
    const lot = compteRendu(ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes(lignes, []))));
    assert.deepEqual(lot.items.at(-1).errors.filter((x) => !x.warning).map((x) => [x.column, x.code]), [['Objet', 'unique']], 'même objet, même catégorie que R-101');
    ok('zoe', 'POST', `${DEMANDES}/runs/${ok('zoe', 'POST', `${DEMANDES}/check`, fichier(classeurDesDemandes(base, [])) ).id}/apply`, fichier(classeurDesDemandes(base, [])));
    const juge = new JugeDUnicite(moteur);
    const uniques = (x, opts) => moteur.valider('fournitures:Demande', x, opts.apres, moteur.SYSTEME, opts.unicite ? { unicite: juge } : {}).filter((e) => e.code === 'unique').map((e) => e.path);
    let comparaisons = 0;
    for (const x of demandes()) {
      for (const y of demandes()) {
        for (const apres of [{ ...x, objet: y.objet, categorie: y.categorie }, { ...x, objet: y.objet }, { ...x, objet: 'Objet nouveau' }]) {
          assert.deepEqual(uniques(x, { apres, unicite: true }), uniques(x, { apres, unicite: false }), `${x.numeroAncien ?? x.objet} → ${apres.objet}`);
          comparaisons += 1;
        }
      }
    }
    assert.ok(comparaisons > 20);
  });

  test('rend la même réponse que le parcours des autres enregistrements', async () => {
    const { reprendre, moteur, demandes } = await epreuve();
    reprendre(DEMANDES, essai('demandes-essai.xlsx'));
    const juge = new JugeDUnicite(moteur);
    const tous = demandes();
    const parcours = (valeur, id) => tous.some((x) => x.id !== id && x.numeroAncien === valeur);
    for (const x of tous) {
      for (const valeur of ['R-101', 'R-104', 'R-999', x.numeroAncien]) {
        if (valeur === null || valeur === undefined) continue;
        assert.equal(juge.prise('fournitures:Demande', ['numeroAncien'], [valeur], x.id), parcours(valeur, x.id), `${valeur} pour ${x.id}`);
      }
    }
  });
});

describe('fenêtre, journal, métadonnées', () => {
  test('hors de l\'essai : fermée sans DEFAR_REPRISE_DE_DONNEES_JUSQUA, ouverte jusqu\'à l\'instant fixé', () => {
    const avant = process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA;
    try {
      const moteur = { modeEssai: false, maintenant: () => Date.parse('2027-01-04T08:00:00Z') };
      delete process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA;
      assert.deepEqual(fenetre(moteur), { open: false, until: null });
      process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA = '2027-01-31T18:00:00+01:00';
      assert.deepEqual(fenetre(moteur), { open: true, until: '2027-01-31T17:00:00Z' });
      process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA = '2027-01-01T00:00:00Z';
      assert.equal(fenetre(moteur).open, false);
      // Sans fuseau, ou une date seule : l'instant dépendrait de la machine, la fenêtre reste fermée.
      for (const valeur of ['2027-01-31T18:00', '2027-01-31T18:00:00', '2027-01-31', 'demain']) {
        process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA = valeur;
        assert.deepEqual(fenetre(moteur), { open: false, until: null }, valeur);
      }
      process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA = '2027-01-31T18:00:00.500-05:00';
      assert.deepEqual(fenetre(moteur), { open: true, until: '2027-01-31T23:00:00.500Z' });
      assert.deepEqual(fenetre({ modeEssai: true, repriseFermee: false }), { open: true, until: null });
    } finally {
      if (avant === undefined) delete process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA; else process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA = avant;
    }
  });

  test('fenêtre fermée : le journal des lots reste lisible ; la liste dit la fenêtre', async () => {
    const { moteur, ok } = await epreuve();
    const lot = ok('zoe', 'POST', `${CATEGORIES}/check`, essai('categories.csv'));
    moteur.repriseFermee = true;
    assert.deepEqual(ok('zoe', 'GET', '/api/imports').window, { open: false, until: null });
    assert.equal(ok('zoe', 'GET', `${CATEGORIES}/runs`).total, 1);
    assert.equal(ok('zoe', 'GET', `${CATEGORIES}/runs/${lot.id}`).id, lot.id);
    assert.deepEqual(ok('zoe', 'GET', '/api/imports').items.map((i) => i.id), ['fournitures:categories', 'fournitures:structures', 'fournitures:agents', 'fournitures:demandes']);
    assert.deepEqual(ok('leo', 'GET', '/api/imports').items, []);
  });

  test('réinitialisation du mode essai : importClosed ferme la fenêtre, un booléen seulement', async () => {
    const { appel, ok } = await epreuve();
    ok(null, 'POST', '/api/essai/reinitialiser', { importClosed: true });
    assert.equal(ok('zoe', 'GET', '/api/imports').window.open, false);
    assert.equal(appel(null, 'POST', '/api/essai/reinitialiser', { importClosed: 'oui' }).status, 400);
    ok(null, 'POST', '/api/essai/reinitialiser', {});
    assert.equal(ok('zoe', 'GET', '/api/imports').window.open, true);
  });

  test('/api/meta/session dit imports à qui a une reprise permise ; OpenAPI : chemins et marque', async () => {
    const { ok } = await epreuve();
    assert.equal(ok('zoe', 'GET', '/api/meta/session').imports, true);
    assert.equal(ok('leo', 'GET', '/api/meta/session').imports, undefined);
    const zoe = ok('zoe', 'GET', '/api/openapi.json');
    const leo = ok('leo', 'GET', '/api/openapi.json');
    for (const chemin of ['/api/imports', '/api/imports/{module}/{name}/check', '/api/imports/{module}/{name}/runs', '/api/imports/{module}/{name}/runs/{run}', '/api/imports/{module}/{name}/runs/{run}/apply']) {
      assert.ok(zoe.paths[chemin], chemin);
      assert.ok(!leo.paths[chemin], chemin);
    }
    assert.ok(zoe.components.schemas.LotDeReprise);
    assert.ok(!leo.components.schemas.LotDeReprise);
    const schemaLu = JSON.stringify(zoe.components.schemas);
    assert.match(schemaLu, /MarqueDeReprise/);
  });

  test('outcome inconnu : 400', async () => {
    const { appel, ok } = await epreuve();
    const lot = ok('zoe', 'POST', `${CATEGORIES}/check`, essai('categories.csv'));
    assert.equal(appel('zoe', 'GET', `${CATEGORIES}/runs/${lot.id}`, null, { outcome: 'tous' }).status, 400);
  });
});

describe('banc de la reprise (docs/conception-reprise.md, section 10)', () => {
  // Un temps ne bloque qu'au-delà de trois fois sa cible (conception-edition-directe.md, décision 12). Chaque lot est
  // contrôlé puis appliqué : création, second passage du même fichier (tout inchangé), puis lot corrigé (tout mis à jour).
  test('1 000 lignes contrôlées puis appliquées en moins de 2 s ; 10 000 lignes en moins de 10 s chacun, créées, inchangées ou corrigées', async () => {
    const mesures = {};
    for (const n of [1000, 10000]) {
      const { appel } = await epreuve();
      mesures[n] = {};
      for (const [passage, f, compte] of [
        ['creation', fichier(lotDuBanc(n)), 'created'],
        ['inchange', fichier(lotDuBanc(n)), 'unchanged'],
        ['corrige', fichier(lotDuBanc(n, { corrige: true })), 'updated'],
      ]) {
        let t = performance.now();
        const lot = appel('zoe', 'POST', `${DEMANDES}/check`, f);
        const controle = performance.now() - t;
        assert.equal(lot.status, 201);
        assert.equal(lot.corps.counts[compte], n, `${passage} : ${JSON.stringify(lot.corps.counts)}`);
        t = performance.now();
        const applique = appel('zoe', 'POST', `${DEMANDES}/runs/${lot.corps.id}/apply`, f);
        const application = performance.now() - t;
        assert.equal(applique.status, 200);
        mesures[n][passage] = { controle: Math.round(controle), application: Math.round(application) };
      }
    }
    console.log(`# banc de la reprise : ${JSON.stringify(mesures)}`);
    for (const [passage, m] of Object.entries(mesures[1000])) assert.ok(m.controle + m.application <= 3 * 2000, `1 000 lignes, ${passage} : ${JSON.stringify(m)}`);
    for (const [passage, m] of Object.entries(mesures[10000])) {
      assert.ok(m.controle <= 3 * 10000, `contrôle de 10 000 lignes, ${passage} : ${m.controle} ms`);
      assert.ok(m.application <= 3 * 10000, `application de 10 000 lignes, ${passage} : ${m.application} ms`);
    }
  });
});
