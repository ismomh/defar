// Studio et documents (docs/conception-documents.md, section 11, « Studio », étape 7 de la section 12) : index,
// adresse et fiche d'un document (inventaire du gabarit, correspondance en phrases, rôles, productions, approbation
// écrite), aperçu rendu par la référence à la fin d'un scénario ordinaire pour un persona, « Approuver ce rendu »
// (signoffs.json écrit là où vit la version relue, le brouillon s'il est ouvert), saisies de la fiche par POST
// /api/saisies. Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { ficheElement } from '../src/studio/fiches.js';
import { choixDeLApercu } from '../src/studio/fiche-document.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { indexDuModele, elementsDeLIndex, chercher, elementsDuModele } from '../src/studio/index-modele.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { lecteurDElements } from '../src/assistant/elements.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-documents');
const DOC = { sorte: 'document', module: 'materiel', nom: 'bon-de-sortie' };

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-documents-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `epreuve-documents-${n}`);
  cpSync(EPREUVE, d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function avecStudio(dossier, fn) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const type = r.headers.get('content-type') ?? '';
    if (type.startsWith('application/pdf')) return { status: r.status, pdf: Buffer.from(await r.arrayBuffer()), entetes: r.headers };
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json };
  };
  try {
    return await fn(appeler, studio);
  } finally {
    await studio.fermer();
  }
}

test('index, adresse et recherche : le document a sa sorte, son adresse et son groupe de recherche', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const index = indexDuModele(espace);
  assert.deepEqual(index.modules.find((m) => m.nom === 'materiel').documents.map((d) => d.nom), ['bon-de-sortie']);
  assert.ok(elementsDeLIndex(index).some((e) => e.sorte === 'document' && e.nom === 'bon-de-sortie'));
  assert.equal(adresseDe(DOC), '#/modele/documents/materiel/bon-de-sortie');
  assert.deepEqual(elementDeLAdresse('#/modele/documents/materiel/bon-de-sortie'), DOC);
  assert.deepEqual(elementDeLAdresse('#/modele/documents/materiel'), { sorte: 'module', module: 'materiel', nom: 'materiel', vue: 'documents' });
  const r = chercher(espace, elementsDuModele(espace), 'bon de sortie', { sorte: 'document' });
  assert.ok(JSON.stringify(r).includes('bon-de-sortie'));
  // Un projet sans document n'a pas de clé « documents » dans son index (banc du studio à l'échelle inchangé).
  const salles = indexDuModele(ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE }));
  assert.ok(salles.modules.every((m) => !('documents' in m)));
});

test('fiche d\'un document : inventaire, correspondance en phrases, rôles, production, spécimens, approbation', () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const f = ficheElement(espace, DOC, { index: indexDesUtilisations(espace) });
  assert.equal(f.label, 'Bon de sortie de matériel');
  assert.equal(f.adresse, '#/modele/documents/materiel/bon-de-sortie');
  assert.deepEqual(f.entite, { module: 'materiel', nom: 'DemandeSortie', label: 'Demande de sortie' });
  assert.equal(f.gabarit.pages, 2);
  assert.equal(f.gabarit.chemin, 'modules/materiel/templates/bon-de-sortie.pdf');
  assert.equal(f.inventaire.filter((c) => !c.rangees).length, 22);
  // Lignes répétées : dix rangées de trois champs, dites une fois.
  assert.equal(f.inventaire.filter((c) => c.rangees === 'complements' && c.etat === 'lie').length, 30);
  const [r] = f.rangees;
  assert.deepEqual([f.rangees.length, r.prefixe, r.etat, r.nombre, r.relation, r.liste], [1, 'complements', 'lie', 10, 'complements', 'Équipements complémentaires']);
  assert.deepEqual(r.colonnes.map((c) => c.nom).sort(), ['equipement', 'fragile', 'quantite']);
  assert.ok(r.correspondance.every((c) => c.phrase.startsWith('valeur « ')));
  assert.ok(r.chemins.some((c) => c.chemin === 'quantite'));
  assert.deepEqual(f.choixSources.listes, [{ relation: 'complements', label: 'Équipements complémentaires', nombre: 10 }]);
  assert.equal(f.inventaire.find((c) => c.nom === 'cadre_reserve_magasin').etat, 'vide');
  assert.equal(f.inventaire.find((c) => c.nom === 'priorite').typeLabel, 'boutons radio');
  const phrase = (c) => f.correspondance.find((x) => x.champ === c).phrase;
  assert.equal(phrase('service'), 'valeur « Demandeur › Structure »');
  assert.equal(phrase('visa_chef'), 'nom de la personne qui a décidé l\'étape « Visa du chef de service » (circuit « Visas de la sortie »)');
  assert.equal(phrase('signature_demandeur'), 'signature (spécimen) de la personne qui a déclenché la transition « Soumettre »');
  assert.equal(phrase('statut_document'), 'mention « Document définitif » ou « Document non définitif »');
  assert.equal(phrase('priorite'), 'valeur « Priorité », mise en forme par sa table de valeurs');
  assert.deepEqual(f.roles.filter((r) => r.autorise).map((r) => r.nom), ['demandeur', 'chef', 'magasinier']);
  assert.deepEqual(f.productions, [{ fonctionnalite: 'demander-sortie', cycle: 'workflow', transition: 'valider', label: 'Valider', attribut: 'bonSigne' }]);
  assert.equal(f.specimens.attribut, 'image');
  assert.equal(f.approbation.scenario, 'materiel:bon-produit-a-la-validation');
  assert.equal(f.approbation.persona, 'awa');
  assert.ok(f.empreinteElement && f.empreinte);
  // Jamais d'octets dans la fiche, ni rien du jeu d'essai (personas, scénarios) : ils sont servis par l'aperçu.
  const texte = JSON.stringify(f);
  assert.ok(!/octets|base64|%PDF/.test(texte));
  assert.ok(!texte.includes('Awa Diop'));
  // « Utilisé par » : les rôles, le cycle qui le produit, l'approbation.
  assert.ok(f.utilisePar.some((u) => u.sorte === 'approbation'));
  assert.ok(f.utilisePar.some((u) => u.sorte === 'role' && u.nom === 'chef'));
});

test('element_lire sert la même fiche à l\'assistant, par son adresse', async () => {
  const espace = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
  const lire = lecteurDElements();
  const f = await lire(espace, { adresse: '#/modele/documents/materiel/bon-de-sortie' });
  assert.equal(f.sorte, 'document');
  assert.equal(f.correspondance.length, 21);
});

test('choix de l\'aperçu : scénarios ordinaires qui créent l\'objet du document, personas, choix d\'office', () => {
  const d = copie();
  // Un scénario tenu à l'écart qui crée une demande n'est jamais proposé.
  const f = join(d, 'modules/materiel/features/demander-sortie/scenarios.json');
  const doc = lireJson(f);
  doc.scenarios.push({ ...structuredClone(doc.scenarios[0]), id: 'tenu-a-l-ecart-cree-une-demande', holdout: true });
  const espace = ouvrirEspace(d, { catalogue: CATALOGUE });
  espace.fichiers.set('modules/materiel/features/demander-sortie/scenarios.json', doc);
  const choix = choixDeLApercu(espace, 'materiel', 'bon-de-sortie');
  assert.ok(choix.scenarios.length >= 5);
  assert.ok(choix.scenarios.every((s) => !s.id.includes('tenu-a-l-ecart')));
  assert.deepEqual(choix.parDefaut, { scenario: 'materiel:bon-produit-a-la-validation', enregistrement: 'sortie', persona: 'awa' });
  assert.ok(choix.personas.some((p) => p.id === 'fatou'));
});

test('aperçu servi par le studio : valeurs canoniques et PDF du même rendu ; scénario non proposé refusé', async () => {
  await avecStudio(copie(), async (appeler) => {
    const r = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie');
    assert.equal(r.status, 200);
    assert.equal(r.corps.rendu.ok, true);
    assert.equal(r.corps.choisi.scenario, 'materiel:bon-produit-a-la-validation');
    // À la demande, même après la validation, le document rendu est « non définitif » (seul le produit est figé).
    assert.equal(r.corps.rendu.valeurs.visa_magasin, 'Fatou Ndiaye');
    assert.equal(r.corps.rendu.valeurs.statut_document, 'Document non définitif');
    assert.ok(!('pdf' in r.corps.rendu));
    const autre = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=awa');
    assert.equal(autre.corps.rendu.valeurs.visa_magasin, null);
    const pdf = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=awa&format=pdf');
    assert.equal(pdf.status, 200, JSON.stringify(pdf.corps));
    assert.equal(pdf.pdf.subarray(0, 5).toString(), '%PDF-');
    assert.match(pdf.entetes.get('content-disposition'), /^attachment;/);
    const inconnu = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:inexistant');
    assert.equal(inconnu.status, 422);
    assert.equal(inconnu.corps.code, 'scenario-non-propose');
    const absent = await appeler('GET', '/api/documents/apercu?module=materiel&nom=absent');
    assert.equal(absent.status, 404);
    // Persona qui n'obtient pas le document à la demande : le rendu le dit, sans rien inventer.
    const ctrl = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=ibrahima');
    assert.equal(ctrl.corps.rendu.ok, false);
    assert.match(ctrl.corps.rendu.raison, /n'est pas rendu pour « ibrahima »/);
  });
});

test('« Approuver ce rendu » : écrit signoffs.json dans le brouillon ouvert, sur le rendu vu, par l\'analyste', async () => {
  const d = copie();
  rmSync(join(d, 'signoffs.json'));
  await avecStudio(d, async (appeler) => {
    const vu = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:apercu-du-brouillon&persona=awa');
    const demande = { module: 'materiel', nom: 'bon-de-sortie', scenario: 'materiel:apercu-du-brouillon', enregistrement: 'sortie', persona: 'awa', par: 'Analyste fictif', valeurs: vu.corps.rendu.valeurs };
    // Sans nom, refusé.
    assert.equal((await appeler('POST', '/api/documents/approuver', { ...demande, par: ' ' })).status, 400);
    // Un rendu qui n'est plus celui qu'on a vu est refusé, avec le nouveau rendu.
    const change = await appeler('POST', '/api/documents/approuver', { ...demande, valeurs: { ...demande.valeurs, motif: 'autre chose' } });
    assert.equal(change.status, 409);
    assert.equal(change.corps.code, 'rendu-change');
    assert.equal(change.corps.apercu.rendu.valeurs.motif, vu.corps.rendu.valeurs.motif);
    assert.ok(!existsSync(join(d, 'signoffs.json')));
    // Sans brouillon : l'approbation est écrite dans le projet, rien sous .defar/brouillon/.
    const vuValidation = await appeler('GET', '/api/documents/apercu?module=materiel&nom=bon-de-sortie&scenario=materiel:bon-produit-a-la-validation&persona=awa');
    const direct = await appeler('POST', '/api/documents/approuver', { ...demande, scenario: 'materiel:bon-produit-a-la-validation', valeurs: vuValidation.corps.rendu.valeurs });
    assert.equal(direct.status, 200, JSON.stringify(direct.corps));
    const dansLeProjet = lireJson(join(d, 'signoffs.json')).documents['materiel:bon-de-sortie'];
    assert.equal(dansLeProjet.scenario, 'materiel:bon-produit-a-la-validation');
    assert.equal(dansLeProjet.by, 'Analyste fictif');
    assert.deepEqual(dansLeProjet.values, vuValidation.corps.rendu.valeurs);
    assert.ok(!existsSync(join(dossierBrouillon(d), 'signoffs.json')), 'rien sous .defar/brouillon/');
    // Brouillon ouvert : l'approbation y est écrite, pas dans le projet.
    await appeler('POST', '/api/brouillon/ouvrir', { nom: 'approbation' });
    const ok = await appeler('POST', '/api/documents/approuver', demande);
    assert.equal(ok.status, 200, JSON.stringify(ok.corps));
    assert.equal(lireJson(join(d, 'signoffs.json')).documents['materiel:bon-de-sortie'].scenario, 'materiel:bon-produit-a-la-validation', 'le projet garde son approbation');
    const ecrit = lireJson(join(dossierBrouillon(d), 'signoffs.json')).documents['materiel:bon-de-sortie'];
    assert.equal(ecrit.scenario, 'materiel:apercu-du-brouillon');
    assert.equal(ecrit.by, 'Analyste fictif');
    assert.deepEqual(ecrit.values, vu.corps.rendu.valeurs);
    assert.match(ecrit.template, /^[0-9a-f]{64}$/);
    // La proposition est de source « analyste », acceptée.
    const p = (await appeler('GET', `/api/propositions/${ok.corps.proposition}`)).corps;
    assert.equal(p.proposition?.source ?? p.source, 'analyste');
    // La fiche lue ensuite montre l'approbation.
    const fiche = (await appeler('GET', '/api/modele/element?sorte=document&module=materiel&nom=bon-de-sortie')).corps;
    assert.equal(fiche.approbation.scenario, 'materiel:apercu-du-brouillon');
  });
});

test('saisies de la fiche : libellé, champ laissé vide puis lié, autorisation d\'un rôle, par POST /api/saisies', async () => {
  const d = copie();
  await avecStudio(d, async (appeler) => {
    const fiche = async () => (await appeler('GET', '/api/modele/element?sorte=document&module=materiel&nom=bon-de-sortie')).corps;
    const saisir = async (operation) => {
      const f = await fiche();
      return appeler('POST', '/api/saisies', { element: DOC, empreinteElement: f.empreinteElement, operation });
    };
    // L'approbation d'epreuve-documents vaut sur la version courante ; la fiche le dit sans rien rejouer.
    assert.equal((await fiche()).approbation.etat, 'approuve');
    let r = await saisir({ op: 'modifierDocument', module: 'materiel', document: 'bon-de-sortie', changements: { label: 'Bon de sortie (fictif)' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal((await fiche()).label, 'Bon de sortie (fictif)');
    // Le libellé a changé : la fiche dit « non approuvé sur sa version courante », avec la raison (décision 9).
    const apres = (await fiche()).approbation;
    assert.equal(apres.etat, 'version-changee');
    assert.match(apres.raison, /la définition du document .* a changé depuis l'approbation/);
    r = await saisir({ op: 'delierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'motif' });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal((await fiche()).inventaire.find((c) => c.nom === 'motif').etat, 'libre');
    r = await saisir({ op: 'lierChampDeDocument', module: 'materiel', document: 'bon-de-sortie', champ: 'motif', source: { value: 'motif' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    r = await saisir({ op: 'autoriserDocument', module: 'materiel', role: 'controleur', document: 'bon-de-sortie' });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.ok((await fiche()).roles.find((x) => x.nom === 'controleur').autorise);
    // L'approbation n'est pas une saisie : refusée par la route des saisies.
    r = await saisir({ op: 'approuverDocument', document: 'materiel:bon-de-sortie', scenario: 'materiel:apercu-du-brouillon', enregistrement: 'sortie', persona: 'awa', valeurs: {}, empreintes: {}, par: 'x', instant: '2026-12-15T10:00:00Z' });
    assert.notEqual(r.status, 200);
    assert.equal(r.corps.code, 'approbation-reservee');
  });
});

test('dépôt d\'un gabarit par une saisie : la ressource entre dans la copie de travail, annuler et refaire la retirent et la remettent', async () => {
  const d = copie();
  await avecStudio(d, async (appeler, studio) => {
    const fd = new FormData();
    fd.append('fichier', new Blob([readFileSync(join(d, 'modules/materiel/templates/bon-de-sortie.pdf'))]), 'bon-copie.pdf');
    fd.append('sorte', 'gabarit');
    fd.append('module', 'materiel');
    const depot = await (await fetch(`${studio.base}/api/ressources`, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton }, body: fd })).json();
    assert.equal(depot.chemin, 'modules/materiel/templates/bon-copie.pdf');
    const ficheModule = async () => (await appeler('GET', '/api/modele/element?sorte=module&module=materiel')).corps;
    const element = { sorte: 'module', module: 'materiel' };
    const r = await appeler('POST', '/api/saisies', { element, empreinteElement: (await ficheModule()).empreinteElement, operation: { op: 'deposerGabarit', module: 'materiel', depot: depot.depot, nom: 'bon-copie.pdf' } });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const dansLaCopie = join(dossierBrouillon(d), 'modules/materiel/templates/bon-copie.pdf');
    assert.ok(existsSync(dansLaCopie), 'le gabarit est écrit dans la copie de travail');
    assert.deepEqual(readFileSync(dansLaCopie), readFileSync(join(d, 'modules/materiel/templates/bon-de-sortie.pdf')));
    assert.ok(!existsSync(join(d, 'modules/materiel/templates/bon-copie.pdf')), 'le projet n\'est pas touché');
    assert.deepEqual((await ficheModule()).gabarits.map((g) => g.nom), ['templates/bon-copie.pdf', 'templates/bon-de-sortie.pdf']);
    const garde = { numero: r.corps.ligne.numero, brouillon: r.corps.brouillon.id };
    let a = await appeler('POST', '/api/saisies/annuler', garde);
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    assert.ok(!existsSync(dansLaCopie), 'annuler retire le gabarit déposé');
    assert.deepEqual((await ficheModule()).gabarits.map((g) => g.nom), ['templates/bon-de-sortie.pdf']);
    a = await appeler('POST', '/api/saisies/refaire', garde);
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    assert.ok(existsSync(dansLaCopie), 'refaire remet le gabarit');
    assert.deepEqual((await ficheModule()).gabarits.map((g) => g.nom), ['templates/bon-copie.pdf', 'templates/bon-de-sortie.pdf']);
  });
});

