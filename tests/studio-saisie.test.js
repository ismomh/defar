// Saisie côté serveur (chantier 13, étape 5 ; docs/conception-edition-directe.md, décisions 1, 2, 6, 7, 9, 12 et 16,
// sections 5, 10, 13 et 19) : POST /api/saisies gardée par l'empreinte de l'élément, brouillon ouvert d'office et
// nommé d'après l'élément, étape « Saisies directes » de source « analyste » complétée puis close par toute autre
// écriture, journal des saisies, annuler et refaire, confirmation à blanc d'une suppression, garde pendant une
// conversation Proposer, journal joint au message de l'assistant et aux réponses du serveur MCP lancé à part.
// La partie navigateur (page Brouillon : l'étape de saisies, Annuler et Refaire, Ctrl+Z) est jouée par le job
// « Studio dans un navigateur » avec DEFAR_NAVIGATEUR=obligatoire.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerOutils, executerOutil } from '../src/assistant/outils-mcp.js';
import { brouillonOuvert, dossierBrouillon } from '../src/assistant/brouillon.js';
import { defaireOuRefaire, lireJournal, RefusSaisie, saisiesDepuis, texteDesSaisies } from '../src/assistant/saisies.js';
import { transaction } from '../src/ecriture.js';
import { exporterEcrans, importerEcrans } from '../src/ecrans-wf.js';
import { messageAnalyste } from '../src/assistant/moteurs/consigne.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const DOMAINE = 'modules/reservations/domain.json';
const SALLE = { sorte: 'entite', module: 'reservations', nom: 'Salle' };

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-saisie-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple = 'gestion-salles') => {
  n += 1;
  const d = join(temporaire, `${exemple}-${n}`);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/**
 * Annuler ou refaire (sens) depuis la page : avec le numéro de la saisie que montre le bouton (la pile servie par
 * GET /api/saisies), ou le numéro donné.
 */
async function geste(appeler, sens, numero, brouillon) {
  const pile = (await appeler('GET', '/api/saisies')).corps;
  const n = numero ?? pile?.[sens]?.numero ?? 0;
  return appeler('POST', `/api/saisies/${sens}`, { numero: n, brouillon: brouillon ?? pile?.brouillon ?? '' });
}

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json };
  };
  /** Empreinte de l'élément, telle que la porte sa fiche (GET /api/modele/element). */
  const empreinteDe = async (e) => {
    const q = new URLSearchParams(Object.entries(e).filter(([, v]) => v !== undefined));
    const f = await appeler('GET', `/api/modele/element?${q}`);
    assert.equal(f.status, 200, JSON.stringify(f.corps));
    return f.corps.empreinteElement;
  };
  /** Change le libellé d'un attribut de la salle, depuis la fiche de l'entité (l'empreinte relue d'abord). */
  const libelle = async (attribut, label, empreinte = null) => appeler('POST', '/api/saisies', {
    element: SALLE, empreinteElement: empreinte ?? await empreinteDe(SALLE),
    operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut, changements: { label } },
  });
  try { return await fn({ studio, appeler, empreinteDe, libelle }); } finally { await studio.fermer(); }
}

test('première saisie : brouillon ouvert d\'office et nommé d\'après l\'élément ; saisies consécutives dans une seule étape « Saisies directes »', async () => {
  const dossier = copie();
  const domaineAvant = readFileSync(join(dossier, DOMAINE), 'utf8');
  await avecStudio(dossier, async ({ appeler, empreinteDe, libelle }) => {
    const empreinte = await empreinteDe(SALLE);
    const r = await libelle('localisation', 'Emplacement', empreinte);
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal(r.corps.ecrit, true);
    assert.match(r.corps.ecriture, /^e[0-9a-f]{12}$/);
    assert.deepEqual(r.corps.brouillon, { id: 'b1', nom: 'Modifications de « Salle »', nouveau: true });
    assert.deepEqual(r.corps.etape, { numero: 1, lignes: 1 });
    assert.equal(r.corps.ligne.numero, 1);
    assert.match(r.corps.resumes[0], /Emplacement/);
    // Réponse : la fiche à jour (et l'empreinte qui gardera la saisie suivante), les compteurs, la validation.
    assert.equal(r.corps.fiche.nom, 'Salle');
    assert.notEqual(r.corps.empreinteElement, empreinte);
    assert.equal(r.corps.fiche.empreinteElement, r.corps.empreinteElement);
    assert.deepEqual(r.corps.validation, { valide: true, erreurs: 0, avertissements: 0 });
    assert.ok(r.corps.compteurs.some((c) => c.module === 'reservations' && c.entites > 0), 'compteurs par module');
    assert.deepEqual([r.corps.introduites, r.corps.corrigees], [[], []]);
    assert.deepEqual(r.corps.pile.refaire, null);
    assert.match(r.corps.pile.annuler.resume, /Emplacement/);
    // Le projet n'est pas touché : la saisie est écrite dans la copie du brouillon.
    assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), domaineAvant);
    assert.equal(lireJson(join(dossierBrouillon(dossier), DOMAINE)).entities.Salle.attributes.localisation.label, 'Emplacement');
    // Seconde saisie, avec l'empreinte rendue : la même étape, complétée.
    const s = await libelle('capacite', 'Nombre de places', r.corps.empreinteElement);
    assert.equal(s.status, 200, JSON.stringify(s.corps));
    assert.deepEqual([s.corps.brouillon.nouveau, s.corps.etape], [false, { numero: 1, lignes: 2 }]);
    const fiche = brouillonOuvert(dossier);
    assert.equal(fiche.etapes.length, 1);
    const [etape] = fiche.etapes;
    assert.deepEqual([etape.saisies, etape.source, etape.demande, etape.proposition, etape.lignes, etape.close], [true, 'analyste', 'Saisies directes', null, 2, undefined]);
    assert.equal(etape.changements.length, 2, 'les changements de l\'étape depuis l\'ouverture du brouillon');
    // Journal : une ligne par saisie, avec l'opération, l'élément, les résumés et les empreintes des fichiers touchés ;
    // les contenus d'avant et d'après sont gardés à part.
    const journal = lireJournal(dossier, fiche);
    assert.deepEqual(journal.lignes.map((l) => [l.numero, l.etape, l.statut, l.operation.op, l.element.nom, l.fichiers.map((f) => f.fichier)]), [
      [1, 1, 'active', 'modifierAttribut', 'Salle', [DOMAINE]], [2, 1, 'active', 'modifierAttribut', 'Salle', [DOMAINE]],
    ]);
    assert.ok(existsSync(join(dossier, '.defar', 'brouillon', 'saisies', '1.json')));
    // GET /api/saisies et GET /api/brouillon : les lignes sans opération ni contenus ; GET /api/projet : annuler et refaire.
    const g = await appeler('GET', '/api/saisies');
    assert.equal(g.corps.etape, 1);
    assert.equal(g.corps.lignes.length, 2);
    assert.equal(g.corps.lignes[0].operation, undefined);
    assert.equal((await appeler('GET', '/api/brouillon')).corps.saisies.lignes.length, 2);
    const p = await appeler('GET', '/api/projet');
    assert.equal(p.corps.brouillon.saisies.etape, 1);
    assert.match(p.corps.brouillon.saisies.annuler.resume, /Nombre de places/);
  });
});

test('une saisie ne fait rien quand rien ne change ; opération générique, décision d\'hypothèse et élément illisible refusés', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe }) => {
    const empreinte = await empreinteDe(SALLE);
    const label = ouvrirEspace(dossier).fichiers.get(DOMAINE).entities.Salle.attributes.capacite.label;
    const r = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: empreinte, operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label } } });
    assert.deepEqual([r.status, r.corps.ecrit, r.corps.sansEffet], [200, false, true]);
    assert.equal(brouillonOuvert(dossier), null, 'aucun brouillon ouvert pour une saisie sans effet');
    const generique = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: empreinte, operation: { op: 'remplacer', fichier: DOMAINE, chemin: '/entities/Salle/label', valeur: 'x' } });
    assert.deepEqual([generique.status, generique.corps.code], [400, 'operation-generique']);
    const hypothese = await appeler('POST', '/api/saisies', { element: { sorte: 'besoin' }, empreinteElement: null, operation: { op: 'confirmerHypothese', identifiant: 'H1' } });
    assert.deepEqual([hypothese.status, hypothese.corps.code], [400, 'decision-hypothese']);
    const malFormee = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: empreinte, operation: { op: 'modifierAttribut', module: 'reservations' } });
    assert.equal(malFormee.status, 400);
    assert.match(malFormee.corps.erreur, /mal formée/);
    assert.equal((await appeler('POST', '/api/saisies', { element: { sorte: 'inconnue' }, operation: { op: 'modifierAttribut' } })).status, 400);
    assert.equal(brouillonOuvert(dossier), null);
  });
});

test('refus d\'une saisie dans les mots de l\'opération : contrainte mal formée (avec le champ en cause), précision inconnue de l\'opération', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe }) => {
    const r = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: await empreinteDe(SALLE), operation: { op: 'ajouterContrainte', module: 'reservations', entite: 'Salle', contrainte: { foo: 1 } } });
    assert.equal(r.status, 400);
    assert.equal(r.corps.code, 'contrainte-invalide');
    assert.match(r.corps.erreur, /^précisez la sorte de contrainte/);
    assert.doesNotMatch(r.corps.erreur, /than|requiert|propriété/);
    assert.equal(r.corps.champ, 'rule');
    const inconnu = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: await empreinteDe(SALLE), operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places' }, inconnu: 1 } });
    assert.equal(inconnu.status, 400, JSON.stringify(inconnu.corps));
    assert.equal(inconnu.corps.code, 'parametres-invalides');
    assert.equal(inconnu.corps.champ, 'inconnu');
    assert.equal(brouillonOuvert(dossier), null, 'rien n\'est écrit');
  });
});

test('409 quand l\'élément a changé depuis l\'ouverture de sa fiche : rien n\'est écrit, la fiche à jour est rendue', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe, libelle }) => {
    const ancienne = await empreinteDe(SALLE);
    // Une autre page (ou un autre écrivain) change la salle entre-temps.
    const autre = await libelle('localisation', 'Emplacement', ancienne);
    assert.equal(autre.status, 200);
    const r = await libelle('capacite', 'Places', ancienne);
    assert.equal(r.status, 409);
    assert.equal(r.corps.code, 'element-change');
    assert.match(r.corps.erreur, /a changé depuis l'ouverture de la fiche/);
    assert.equal(r.corps.fiche.nom, 'Salle');
    assert.equal(r.corps.empreinteElement, autre.corps.empreinteElement);
    assert.notEqual(lireJson(join(dossierBrouillon(dossier), DOMAINE)).entities.Salle.attributes.capacite.label, 'Places');
    assert.equal(lireJournal(dossier, brouillonOuvert(dossier)).lignes.length, 1);
    // Un élément qui n'existe plus : 409, sans fiche.
    const disparu = await appeler('POST', '/api/saisies', { element: { sorte: 'entite', module: 'reservations', nom: 'Disparue' }, empreinteElement: ancienne, operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Disparue', attribut: 'x', changements: { label: 'x' } } });
    assert.deepEqual([disparu.status, disparu.corps.code, disparu.corps.fiche], [409, 'element-introuvable', null]);
  });
});

test('saisie d\'un membre : gardée et rendue avec l\'empreinte de la fiche de son entité, deux saisies de suite sans faux 409', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe }) => {
    const membre = { sorte: 'membre', module: 'reservations', entite: 'Salle', nom: 'capacite' };
    const saisir = (empreinte, label) => appeler('POST', '/api/saisies', { element: membre, empreinteElement: empreinte, operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label } } });
    const r1 = await saisir(await empreinteDe(SALLE), 'Places');
    assert.equal(r1.status, 200, JSON.stringify(r1.corps));
    assert.equal(r1.corps.empreinteElement, r1.corps.fiche.empreinteElement, 'une seule empreinte : celle de la fiche de l\'entité');
    assert.equal(r1.corps.empreinteElement, await empreinteDe(SALLE));
    const r2 = await saisir(r1.corps.fiche.empreinteElement, 'Nombre de places');
    assert.equal(r2.status, 200, JSON.stringify(r2.corps));
    // Un 409 rend aussi l'empreinte de la fiche de l'entité.
    const r3 = await saisir(r1.corps.empreinteElement, 'Dépassée');
    assert.equal(r3.status, 409);
    assert.equal(r3.corps.empreinteElement, r3.corps.fiche.empreinteElement);
  });
});

test('une saisie dont l\'opération porte sur un autre élément que celui de la fiche gardée est refusée (operation-hors-element), rien n\'est écrit', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe }) => {
    const surReservation = { op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'objet', changements: { label: 'Objet (fiche dépassée)' } };
    const r = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: await empreinteDe(SALLE), operation: surReservation });
    assert.equal(r.status, 400, JSON.stringify(r.corps));
    assert.equal(r.corps.code, 'operation-hors-element');
    const besoin = await appeler('POST', '/api/saisies', { element: { sorte: 'besoin' }, empreinteElement: null, operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'x' } } });
    assert.equal(besoin.corps.code, 'operation-hors-element');
    const autreRole = await appeler('POST', '/api/saisies', { element: { sorte: 'roleApplicatif', nom: 'directeur' }, empreinteElement: await empreinteDe({ sorte: 'roleApplicatif', nom: 'directeur' }), operation: { op: 'supprimerRoleApplication', role: 'agent' } });
    assert.equal(autreRole.corps.code, 'operation-hors-element');
    assert.equal(brouillonOuvert(dossier), null, 'rien n\'est écrit');
    // Admis : une liste créée depuis l'attribut d'une entité (section 6).
    const liste = await appeler('POST', '/api/saisies', { element: SALLE, empreinteElement: await empreinteDe(SALLE), operation: { op: 'ajouterEnumeration', module: 'reservations', enumeration: 'NiveauConfort', valeurs: [{ code: 'BASE', label: 'Base' }] } });
    assert.equal(liste.status, 200, JSON.stringify(liste.corps));
  });
});

test('un geste en deux opérations (une liste créée pour un attribut, que l\'attribut prend) : une seule ligne du journal, qu\'annuler et refaire défont et refont entière', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe }) => {
    const r = await appeler('POST', '/api/saisies', {
      element: SALLE, empreinteElement: await empreinteDe(SALLE),
      operation: { op: 'ajouterEnumeration', module: 'reservations', enumeration: 'NiveauConfort', label: 'Niveau de confort', valeurs: [{ code: 'BASE', label: 'Base' }] },
      suite: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'nom', changements: { type: 'enum', enum: 'NiveauConfort' } },
    });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const domaine = () => lireJson(join(dossierBrouillon(dossier), DOMAINE));
    assert.equal(domaine().entities.Salle.attributes.nom.enum, 'NiveauConfort');
    const lignes = lireJournal(dossier).lignes;
    assert.equal(lignes.length, 1, 'une seule ligne pour le geste');
    assert.deepEqual([lignes[0].operation.op, lignes[0].suite.map((o) => o.op)], ['ajouterEnumeration', ['modifierAttribut']]);
    const a = await geste(appeler, 'annuler');
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    assert.equal(domaine().enums?.NiveauConfort, undefined, 'la liste est défaite');
    assert.equal(domaine().entities.Salle.attributes.nom.type, 'text', 'et l\'attribut avec elle');
    assert.equal((await geste(appeler, 'refaire')).status, 200);
    assert.equal(domaine().entities.Salle.attributes.nom.enum, 'NiveauConfort');
    // Une suite hors de l'élément de la fiche est refusée comme une opération : rien n'est écrit.
    const hors = await appeler('POST', '/api/saisies', {
      element: SALLE, empreinteElement: await empreinteDe(SALLE),
      operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places' } },
      suite: { op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'objet', changements: { label: 'x' } },
    });
    assert.equal(hors.corps.code, 'operation-hors-element');
    assert.equal(lireJournal(dossier).lignes.length, 1);
  });
});

test('annuler et refaire saisie par saisie dans l\'étape en cours ; une nouvelle saisie vide la pile de refaire', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, libelle }) => {
    const label = (a) => lireJson(join(dossierBrouillon(dossier), DOMAINE)).entities.Salle.attributes[a].label;
    const initial = lireJson(join(dossier, DOMAINE)).entities.Salle.attributes.capacite.label;
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    assert.equal((await libelle('capacite', 'Nombre de places')).status, 200);
    const a = await geste(appeler, 'annuler');
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    assert.equal(a.corps.sens, 'annuler');
    assert.deepEqual([a.corps.ligne.numero, a.corps.ligne.statut], [2, 'annulée']);
    assert.equal(label('capacite'), 'Places');
    assert.equal(a.corps.fiche.nom, 'Salle', 'la fiche de l\'élément de la saisie annulée');
    assert.match(a.corps.pile.refaire.resume, /Nombre de places/);
    assert.match(a.corps.pile.annuler.resume, /Places/);
    // L'état gardé de l'étape suit : la relecture et un retour en arrière le voient.
    assert.equal(lireJson(join(dossier, '.defar', 'brouillon', 'etapes', '1', DOMAINE)).entities.Salle.attributes.capacite.label, 'Places');
    const b = await geste(appeler, 'annuler');
    assert.equal(b.status, 200);
    assert.equal(label('capacite'), initial);
    assert.equal(b.corps.pile.annuler, null);
    assert.equal((await geste(appeler, 'annuler')).corps.code, 'saisie-absente');
    const r = await geste(appeler, 'refaire');
    assert.equal(r.status, 200);
    assert.equal(label('capacite'), 'Places');
    // Une nouvelle saisie vide la pile de refaire (section 10).
    assert.equal((await libelle('localisation', 'Emplacement')).status, 200);
    const pile = (await appeler('GET', '/api/saisies')).corps;
    assert.equal(pile.refaire, null);
    assert.equal((await geste(appeler, 'refaire')).status, 409);
    assert.deepEqual(pile.lignes.map((l) => [l.numero, l.statut]), [[1, 'active'], [2, 'annulée'], [3, 'active']]);
  });
});

test('annuler et refaire gardés par la saisie que montre le bouton : une saisie intercalée par une autre page fait refuser le geste (pile-changee)', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe, libelle }) => {
    // Page A : une saisie sur la salle ; son bouton montre la saisie 1.
    const a = await libelle('capacite', 'Places (page A)');
    assert.equal(a.corps.pile.annuler.numero, 1);
    // Page B : une saisie sur la réservation (saisie 2).
    const RESERVATION = { sorte: 'entite', module: 'reservations', nom: 'Reservation' };
    const b = await appeler('POST', '/api/saisies', { element: RESERVATION, empreinteElement: await empreinteDe(RESERVATION), operation: { op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'objet', changements: { label: 'Objet (page B)' } } });
    assert.equal(b.status, 200, JSON.stringify(b.corps));
    // A clique « Annuler » avec la saisie qu'elle voyait : refus, rien n'est écrit, la pile à jour est rendue.
    const refus = await geste(appeler, 'annuler', a.corps.pile.annuler.numero);
    assert.equal(refus.status, 409, JSON.stringify(refus.corps));
    assert.equal(refus.corps.code, 'pile-changee');
    assert.match(refus.corps.erreur, /rien n'est annulé/);
    assert.equal(refus.corps.pile.annuler.numero, 2);
    const domaine = lireJson(join(dossierBrouillon(dossier), DOMAINE));
    assert.equal(domaine.entities.Reservation.attributes.objet.label, 'Objet (page B)');
    assert.equal(domaine.entities.Salle.attributes.capacite.label, 'Places (page A)');
    assert.deepEqual((await appeler('GET', '/api/saisies')).corps.lignes.map((l) => l.statut), ['active', 'active']);
    // Sans numéro : 400 ; avec le numéro à jour : la saisie de B est annulée, puis refaire est gardé de même.
    assert.equal((await appeler('POST', '/api/saisies/annuler', {})).status, 400);
    const ok = await geste(appeler, 'annuler', 2);
    assert.equal(ok.status, 200);
    assert.equal(ok.corps.ligne.numero, 2);
    assert.equal((await geste(appeler, 'refaire', 1)).corps.code, 'pile-changee');
    assert.equal((await geste(appeler, 'refaire', 2)).status, 200);
  });
});

test('annuler, refaire et revenir gardés par le brouillon que montrait la page : un brouillon publié puis un autre ouvert font refuser le geste (relecture de l\'étape 9)', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe, libelle }) => {
    const TYPE = { sorte: 'entite', module: 'reservations', nom: 'TypeSalle' };
    // Page A : une saisie dans b1 ; sa pile montre la saisie n° 1 de b1.
    assert.equal((await libelle('capacite', 'Places (A)')).status, 200);
    const vuParA = (await appeler('GET', '/api/saisies')).corps;
    assert.equal(vuParA.annuler.numero, 1);
    const b1 = vuParA.brouillon;
    // Page B : publie b1, puis une saisie ouvre b2, dont la saisie porte aussi le numéro 1.
    assert.equal((await appeler('POST', '/api/brouillon/publier', {})).status, 200);
    const s = await appeler('POST', '/api/saisies', { element: TYPE, empreinteElement: await empreinteDe(TYPE), operation: { op: 'modifierEntite', module: 'reservations', entite: 'TypeSalle', changements: { description: 'Saisie de B' } } });
    assert.equal(s.status, 200);
    assert.notEqual(s.corps.brouillon.id, b1);
    assert.equal(s.corps.ligne.numero, 1);
    // Page A annule « la saisie n° 1 » qu'elle voyait dans b1 : refusé, rien n'est défait dans b2.
    const refus = await appeler('POST', '/api/saisies/annuler', { numero: 1, brouillon: b1 });
    assert.equal(refus.status, 409);
    assert.equal(refus.corps.code, 'pile-changee');
    assert.match(refus.corps.erreur, /publié ou abandonné/);
    assert.equal(lireJson(join(dossierBrouillon(dossier), DOMAINE)).entities.TypeSalle.description, 'Saisie de B');
    assert.equal((await appeler('POST', '/api/saisies/refaire', { numero: 1, brouillon: b1 })).corps.code, 'pile-changee');
    // Sans brouillon : 400 ; avec le brouillon montré : accepté.
    assert.equal((await appeler('POST', '/api/saisies/annuler', { numero: 1 })).corps.code, 'brouillon-attendu');
    assert.equal((await appeler('POST', '/api/saisies/annuler', { numero: 1, brouillon: s.corps.brouillon.id })).status, 200);
    // Retour en arrière vu sur b1 (étape 1, dernière étape 1, journal 1) : refusé sur b2.
    const retour = await appeler('POST', '/api/brouillon/revenir', { etape: 0, brouillon: b1, derniere: 1, journal: 1 });
    assert.equal(retour.status, 409);
    assert.equal(retour.corps.code, 'etapes-changees');
    assert.ok(Array.isArray(retour.corps.etapes));
    assert.equal(brouillonOuvert(dossier).etapes.filter((e) => e.statut === 'annulée').length, 0);
  });
});

test('revenir à une étape refusé quand une étape a été acceptée ou une saisie faite depuis ce que voyait la page (etapes-changees)', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    const p = (await appeler('POST', '/api/propositions', { demande: 'description', perimetre: [{ module: 'reservations' }], operations: [{ op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { description: 'Une salle' }, pourquoi: 'essai' }] })).corps;
    assert.equal((await appeler('POST', `/api/propositions/${p.id}/accepter`, { version: p.version })).status, 200);
    // Ce que montre la page : deux étapes, le compteur du journal.
    const vu = (await appeler('GET', '/api/brouillon')).corps;
    const montre = { brouillon: vu.ouvert.id, derniere: Math.max(...vu.etapes.map((e) => e.numero)), journal: vu.ouvert.journal ?? 0 };
    assert.equal(montre.derniere, 2);
    // Un second processus accepte une proposition dans le même brouillon (étape 3).
    const autre = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'assistant' });
    const q = await autre.proposer({ demande: 'libellé', perimetre: [{ module: 'reservations' }], operations: [{ op: 'modifierEntite', module: 'reservations', entite: 'TypeSalle', changements: { description: 'Par l\'autre' }, pourquoi: 'essai' }] });
    await autre.accepter(q.id, null, { brouillon: true });
    assert.equal(brouillonOuvert(dossier).etapes.length, 3);
    // La page revient à l'étape 1 sur ce qu'elle voyait : refusé, l'étape 3 n'est pas annulée.
    const refus = await appeler('POST', '/api/brouillon/revenir', { etape: 1, ...montre });
    assert.equal(refus.status, 409);
    assert.equal(refus.corps.code, 'etapes-changees');
    assert.match(refus.corps.erreur, /une étape a été ajoutée/);
    assert.deepEqual(brouillonOuvert(dossier).etapes.map((e) => e.statut), ['active', 'active', 'active']);
    // Une saisie faite depuis (autre onglet) : refusé aussi.
    const vu2 = (await appeler('GET', '/api/brouillon')).corps;
    const montre2 = { brouillon: vu2.ouvert.id, derniere: 3, journal: vu2.ouvert.journal ?? 0 };
    assert.equal((await libelle('capacite', 'Places assises')).status, 200);
    const refus2 = await appeler('POST', '/api/brouillon/revenir', { etape: 1, ...montre2 });
    assert.equal(refus2.corps.code, 'etapes-changees');
    assert.match(refus2.corps.erreur, /une saisie a été faite/);
    // Sur l'état à jour : le retour est fait.
    const vu3 = (await appeler('GET', '/api/brouillon')).corps;
    const ok = await appeler('POST', '/api/brouillon/revenir', { etape: 1, brouillon: vu3.ouvert.id, derniere: Math.max(...vu3.etapes.map((e) => e.numero)), journal: vu3.ouvert.journal ?? 0 });
    assert.equal(ok.status, 200, JSON.stringify(ok.corps));
  });
});

test('copie retouchée à la main entre deux saisies, ou avant une acceptation : la retouche devient une étape « Modifications hors des étapes », jamais une saisie de l\'analyste (relecture de l\'étape 9)', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    // Écriture hors outillage dans la copie : une autre entité.
    const f = join(dossierBrouillon(dossier), DOMAINE);
    const d = lireJson(f);
    d.entities.TypeSalle.description = 'Écrit à la main hors du studio';
    writeFileSync(f, `${JSON.stringify(d, null, 2)}\n`);
    let b = (await appeler('GET', '/api/brouillon')).corps;
    assert.ok(b.horsEtapes?.changements?.some((c) => c.includes('Écrit à la main')), JSON.stringify(b.horsEtapes));
    const s2 = await libelle('capacite', 'Places assises');
    assert.equal(s2.status, 200);
    b = (await appeler('GET', '/api/brouillon')).corps;
    const [e1, e2, e3] = b.etapes;
    assert.deepEqual(b.etapes.map((e) => [e.numero, e.saisies ?? false, e.horsOutillage ?? false, e.statut]), [[1, true, false, 'active'], [2, false, true, 'active'], [3, true, false, 'active']]);
    assert.ok(e1.close, 'l\'étape de saisies retouchée est close');
    assert.equal(e2.source, 'hors-outillage');
    assert.equal(e2.proposition, null);
    assert.ok(e2.changements.length === 1 && e2.changements[0].includes('Écrit à la main'), JSON.stringify(e2.changements));
    assert.equal(e3.precedente, 2);
    assert.ok(e3.changements.length === 1 && e3.changements[0].includes('Places assises'), JSON.stringify(e3.changements));
    assert.ok(!e3.changements.some((c) => c.includes('Écrit à la main')));
    assert.equal(b.horsEtapes, null);
    // La relecture signale toujours le changement fait à la main dans la différence finale.
    const relecture = (await appeler('GET', '/api/brouillon/relecture')).corps;
    assert.ok(relecture.changements.some((c) => c.horsEtapes && /Écrit à la main/.test(c.resume)), JSON.stringify(relecture.changements.map((c) => [c.resume, c.horsEtapes])));
    assert.ok(relecture.etapes.some((e) => e.horsOutillage));
    // Retouche avant une acceptation dans le brouillon : de même, une étape à part avant celle de la proposition.
    const d2 = lireJson(f);
    d2.entities.TypeSalle.description = 'Retouche avant acceptation';
    writeFileSync(f, `${JSON.stringify(d2, null, 2)}\n`);
    const p = (await appeler('POST', '/api/propositions', { demande: 'description', perimetre: [{ module: 'reservations' }], operations: [{ op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { description: 'Une salle' }, pourquoi: 'essai' }] })).corps;
    const a = await appeler('POST', `/api/propositions/${p.id}/accepter`, { version: p.version });
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    b = (await appeler('GET', '/api/brouillon')).corps;
    const [e4, e5] = b.etapes.slice(3);
    assert.equal(e4.horsOutillage, true);
    assert.ok(e4.changements.length === 1 && e4.changements[0].includes('Retouche avant acceptation'), JSON.stringify(e4.changements));
    assert.equal(e5.proposition, p.id);
    assert.equal(e5.precedente, 4);
    assert.ok(!e5.changements.some((c) => c.includes('Retouche')), JSON.stringify(e5.changements));
    // Revenir à l'étape 3 écarte la retouche comme une étape, visible dans la frise.
    const retour = await appeler('POST', '/api/brouillon/revenir', { etape: 3 });
    assert.equal(retour.status, 200);
    assert.equal(lireJson(f).entities.TypeSalle.description, 'Écrit à la main hors du studio');
  });
});

test('annuler refusé quand un fichier touché a changé depuis la saisie, ou quand l\'étape est close par une écriture venue d\'ailleurs', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    // Contrôle par fichier (section 10) : la copie relue n'a plus l'empreinte d'après de la saisie.
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const espace = session.actualiser();
    const fiche = brouillonOuvert(dossier);
    const modifiee = { ...espace, fichiers: new Map(espace.fichiers) };
    const domaine = structuredClone(espace.fichiers.get(DOMAINE));
    domaine.entities.Salle.label = 'Retouchée';
    modifiee.fichiers.set(DOMAINE, domaine);
    assert.throws(() => transaction(dossier, (tx) => defaireOuRefaire(tx, dossier, { sens: 'annuler', fiche, copie: modifiee, empreinteCopie: fiche.etapes[0].empreinte, empreinteDe: () => 'x', catalogue: CATALOGUE })), (e) => {
      assert.ok(e instanceof RefusSaisie);
      assert.equal(e.code, 'saisie-depassee');
      assert.match(e.message, /a changé depuis cette saisie : revenez plutôt à une étape/);
      return true;
    });
    // Une écriture venue d'ailleurs (à la main dans la copie) : l'étape n'est plus en cours.
    const f = join(dossierBrouillon(dossier), DOMAINE);
    writeFileSync(f, `${JSON.stringify({ ...lireJson(f), label: 'Domaine retouché' }, null, 2)}\n`);
    const r = await geste(appeler, 'annuler');
    assert.deepEqual([r.status, r.corps.code], [409, 'saisie-absente']);
    assert.match(r.corps.erreur, /revenez plutôt à une étape/);
    // La saisie suivante clôt l'étape (par une écriture), range la retouche faite à la main dans une étape
    // « Modifications hors des étapes » (relecture de l'étape 9) et ouvre une nouvelle étape de saisies.
    const s = await libelle('localisation', 'Emplacement');
    assert.equal(s.corps.etape.numero, 3);
    assert.deepEqual(brouillonOuvert(dossier).etapes.map((e) => [e.numero, e.saisies ?? false, e.horsOutillage ?? false, e.close?.par ?? null]), [[1, true, false, 'ecriture'], [2, false, true, null], [3, true, false, null]]);
  });
});

test('l\'étape « Saisies directes » est close par une acceptation, une demande de revue, puis un retour en arrière annule ses saisies', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    const p = await appeler('POST', '/api/propositions', {
      demande: 'Préciser le libellé de la localisation', perimetre: [{ module: 'reservations', entite: 'Salle' }],
      operations: [{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation', changements: { label: 'Bâtiment et étage' }, pourquoi: 'demande' }],
    });
    assert.equal(p.status, 201);
    const a = await appeler('POST', `/api/propositions/${p.corps.id}/accepter`, {});
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    let fiche = brouillonOuvert(dossier);
    assert.deepEqual(fiche.etapes.map((e) => [e.numero, e.saisies ?? false, e.close?.par ?? null]), [[1, true, 'etape'], [2, false, null]]);
    // Étape close : annuler ne vaut plus pour ses saisies.
    assert.deepEqual([(await geste(appeler, 'annuler')).status, (await appeler('GET', '/api/saisies')).corps.annuler], [409, null]);
    // Nouvelle saisie : une nouvelle étape ; une demande de revue du brouillon la clôt.
    assert.equal((await libelle('capacite', 'Nombre de places')).corps.etape.numero, 3);
    assert.equal((await appeler('POST', '/api/brouillon/revue', {})).status, 201);
    fiche = brouillonOuvert(dossier);
    assert.equal(fiche.etapes.at(-1).close.par, 'revue');
    // Retour à l'étape 0 : les saisies des étapes annulées sont marquées annulées par le retour.
    const r = await appeler('POST', '/api/brouillon/revenir', { etape: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const lignes = lireJournal(dossier, brouillonOuvert(dossier)).lignes;
    assert.deepEqual(lignes.map((l) => [l.numero, l.statut, l.annulee?.par]), [[1, 'annulée', 'retour'], [2, 'annulée', 'retour']]);
    // La relecture du brouillon donne ses étapes de saisies avec leur origine.
    const relecture = (await appeler('GET', '/api/brouillon/relecture')).corps;
    assert.deepEqual(relecture.etapes.map((e) => [e.numero, e.saisies ?? false, e.lignes ?? null]), [[1, true, 1], [2, false, null], [3, true, 1]]);
  });
});

test('une saisie qui introduit une erreur est écrite, et l\'anomalie rendue avec son lieu et son élément', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe }) => {
    const r = await appeler('POST', '/api/saisies', {
      element: SALLE, empreinteElement: await empreinteDe(SALLE),
      operation: { op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal(r.corps.ecrit, true);
    assert.equal(r.corps.validation.valide, false);
    assert.ok(r.corps.validation.erreurs > 0);
    const erreur = r.corps.introduites.find((a) => a.gravite === 'erreur' && a.fichier.endsWith('salle-detail.json'));
    assert.ok(erreur, JSON.stringify(r.corps.introduites));
    assert.equal(typeof erreur.lieu, 'string');
    assert.equal(erreur.element.sorte, 'ecran');
    assert.equal(lireJson(join(dossierBrouillon(dossier), DOMAINE)).entities.Salle.attributes.capacite, undefined);
    // GET /api/projet reprend l'état analysé par la saisie : mêmes compteurs.
    assert.equal((await appeler('GET', '/api/projet')).corps.validation.erreurs, r.corps.validation.erreurs);
    // Annuler corrige ce que la saisie avait introduit.
    const a = await geste(appeler, 'annuler');
    assert.equal(a.corps.validation.valide, true);
    assert.ok(a.corps.corrigees.some((x) => x.code === erreur.code && x.fichier === erreur.fichier));
  });
});

test('confirmation à blanc d\'une suppression : « Utilisé par » chiffré, anomalies hors des surfaces nommées, rien n\'est écrit', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ appeler, empreinteDe }) => {
    const droits = { sorte: 'droitsApplication' };
    const r = await appeler('POST', '/api/saisies', {
      aBlanc: true, element: droits, cible: { sorte: 'roleApplicatif', nom: 'directeur' }, empreinteElement: await empreinteDe(droits),
      operation: { op: 'supprimerRoleApplication', role: 'directeur' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.deepEqual([r.corps.ecrit, r.corps.aBlanc], [false, true]);
    assert.ok(r.corps.introduites.some((a) => a.code === 'role-applicatif-inconnu' && a.fichier === 'trial.json'));
    // Le persona qui porte le rôle n'a pas de surface de saisie : l'assistant devra le corriger (décision 6).
    assert.deepEqual(r.corps.horsSurfaces.groupes, [{ genre: 'persona', nombre: 1 }]);
    assert.equal(r.corps.horsSurfaces.texte, '1 persona du jeu d\'essai devra être corrigé par l\'assistant');
    assert.equal(typeof r.corps.utilisePar.texte, 'string');
    assert.equal(brouillonOuvert(dossier), null, 'une saisie à blanc n\'ouvre pas de brouillon');
    // Suppression d'une entité citée par des écrans : « Utilisé par 2 écrans et … ».
    const e = await appeler('POST', '/api/saisies', { aBlanc: true, element: SALLE, empreinteElement: await empreinteDe(SALLE), operation: { op: 'supprimerEntite', module: 'reservations', entite: 'Salle' } });
    assert.equal(e.status, 200, JSON.stringify(e.corps));
    assert.ok(e.corps.utilisePar.total > 0);
    assert.match(e.corps.utilisePar.texte, /^Utilisé par \d+ écrans?/);
    assert.ok(e.corps.utilisePar.parSorte.some((x) => x.sorte === 'ecran' && x.nombre >= 2));
    assert.ok(e.corps.introduites.length > 0);
    assert.equal(brouillonOuvert(dossier), null);
    assert.equal(lireJson(join(dossier, DOMAINE)).entities.Salle !== undefined, true);
  });
});

test('garde : 409 pendant une conversation de l\'assistant en mode Proposer ; en mode Discuter, la saisie reste permise', async () => {
  const dossier = copie();
  const script = () => [{ attente: 4000 }, { reponse: 'fini' }];
  await avecStudio(dossier, async ({ studio, appeler, libelle }) => {
    const c = await appeler('POST', '/api/conversation', { demande: 'Préparer des changements', mode: 'proposer' });
    assert.equal(c.status, 202);
    const r = await libelle('capacite', 'Places');
    assert.deepEqual([r.status, r.corps.code], [409, 'conversation-en-cours']);
    assert.equal(r.corps.erreur, 'L\'assistant prépare des changements : vos saisies reprendront à la fin');
    assert.equal((await geste(appeler, 'annuler')).status, 409);
    // La confirmation à blanc d'une suppression n'écrit rien : elle reste permise.
    const blanc = await appeler('POST', '/api/saisies', { aBlanc: true, element: SALLE, empreinteElement: (await appeler('GET', '/api/modele/element?sorte=entite&module=reservations&nom=Salle')).corps.empreinteElement, operation: { op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation' } });
    assert.equal(blanc.status, 200);
    assert.equal(brouillonOuvert(dossier), null);
    await appeler('POST', '/api/conversation/arreter', {});
    await studio.conversations.attendre();
    const d = await appeler('POST', '/api/conversation', { demande: 'Expliquer la salle', mode: 'discuter' });
    assert.equal(d.status, 202);
    const s = await libelle('capacite', 'Places');
    assert.equal(s.status, 200, JSON.stringify(s.corps));
    await appeler('POST', '/api/conversation/arreter', {});
    await studio.conversations.attendre();
  }, { optionsMoteur: { script } });
});

test('journal joint au message de l\'analyste (moteur simulé) : les saisies faites depuis la conversation précédente, sans les annulées', async () => {
  const dossier = copie();
  const messages = [];
  const script = (demande, contexte) => { messages.push(contexte.message); return [{ reponse: 'compris' }]; };
  await avecStudio(dossier, async ({ studio, appeler, libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    assert.equal((await libelle('localisation', 'Emplacement')).status, 200);
    assert.equal((await libelle('localisation', 'Lieu')).status, 200);
    assert.equal((await geste(appeler, 'annuler')).status, 200);
    const converser = async (demande) => {
      const c = await appeler('POST', '/api/conversation', { demande, mode: 'discuter' });
      assert.equal(c.status, 202, JSON.stringify(c.corps));
      return studio.conversations.attendre();
    };
    const premiere = await converser('Que contient le brouillon ?');
    assert.match(messages[0], /Depuis votre dernière conversation, l'analyste a modifié directement :\n- .*Places.*\n- .*Emplacement/);
    assert.doesNotMatch(messages[0], /Lieu/, 'la saisie annulée n\'y est pas');
    assert.match(messages[0], /Un brouillon est ouvert \(« Modifications de « Salle » »\)/);
    assert.deepEqual(premiere.saisies, { brouillon: 'b1', rang: 4, transmises: 2 }, 'trois saisies et une annulation : rang 4');
    // Rien de nouveau : rien n'est joint ; une saisie de plus : elle seule.
    await converser('Et maintenant ?');
    assert.doesNotMatch(messages[1], /modifié directement/);
    assert.equal((await libelle('capacite', 'Nombre de places')).status, 200);
    await converser('Et encore ?');
    assert.match(messages[2], /modifié directement :\n- [^\n]*Nombre de places[^\n]*$/m);
    assert.doesNotMatch(messages[2], /Emplacement/);
  }, { optionsMoteur: { script } });
  // La liste s'arrête à trente lignes, suivies de « et N autres : lisez le brouillon ».
  const journal = { brouillon: 'b9', lignes: Array.from({ length: 33 }, (_, i) => ({ numero: i + 1, statut: 'active', resumes: [`Saisie ${i + 1}`] })) };
  const s = saisiesDepuis(journal, null);
  assert.deepEqual([s.lignes.length, s.autres, s.rang], [30, 3, 33]);
  assert.match(texteDesSaisies(s), /\net 3 autres : lisez le brouillon$/);
  assert.equal(saisiesDepuis(journal, { brouillon: 'b9', rang: 31 }).lignes.length, 2);
  assert.equal(saisiesDepuis(journal, { brouillon: 'b9', jusqua: 31 }).lignes.length, 2, 'un repère d\'avant les rangs (numéro de ligne)');
  assert.equal(saisiesDepuis(journal, { brouillon: 'b8', jusqua: 31 }).lignes.length, 30, 'un autre brouillon : depuis l\'ouverture');
  // Le message de l'analyste joint le texte tel quel, pour tous les moteurs.
  assert.match(messageAnalyste({ demande: 'x', saisies: texteDesSaisies(s) }), /modifié directement/);
});

test('journal joint au message de l\'analyste : une saisie annulée puis refaite est redite, une saisie dite puis annulée (Annuler, retour à une étape) est annoncée défaite', async () => {
  const dossier = copie();
  const messages = [];
  const script = (demande, contexte) => { messages.push(contexte.message); return [{ reponse: 'compris' }]; };
  await avecStudio(dossier, async ({ studio, appeler, libelle }) => {
    const converser = async (demande) => {
      const c = await appeler('POST', '/api/conversation', { demande, mode: 'discuter' });
      assert.equal(c.status, 202, JSON.stringify(c.corps));
      return studio.conversations.attendre();
    };
    // Cas a : saisie, annulée avant la conversation (rien n'est dit), refaite après : redite au tour suivant.
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    assert.equal((await geste(appeler, 'annuler')).status, 200);
    await converser('Premier tour');
    assert.doesNotMatch(messages[0], /Places/, 'faite puis annulée avant le tour : rien à dire');
    assert.equal((await geste(appeler, 'refaire')).status, 200);
    await converser('Deuxième tour');
    assert.match(messages[1], /modifié directement :\n- saisie refaite : [^\n]*Places/);
    // Cas b : saisie dite à l'assistant, puis annulée : le tour suivant le dit.
    assert.equal((await libelle('localisation', 'Emplacement')).status, 200);
    await converser('Troisième tour');
    assert.match(messages[2], /\n- [^\n]*Emplacement/);
    assert.equal((await geste(appeler, 'annuler')).status, 200);
    await converser('Quatrième tour');
    assert.match(messages[3], /\n- saisie annulée : [^\n]*Emplacement/);
    assert.doesNotMatch(messages[3], /Places/);
    // Défaite par un retour à une étape : dite de même.
    const b = (await appeler('GET', '/api/brouillon')).corps;
    assert.equal((await appeler('POST', '/api/brouillon/revenir', { etape: b.etape - 1 })).status, 200);
    await converser('Cinquième tour');
    assert.match(messages[4], /\n- saisie annulée par un retour à une étape : [^\n]*Places/);
    await converser('Sixième tour');
    assert.doesNotMatch(messages[5], /modifié directement/, 'rien de nouveau');
  }, { optionsMoteur: { script } });
});

test('serveur MCP lancé à part : saisie annulée puis refaite entre deux appels redite, saisie transmise puis annulée annoncée', async () => {
  const dossier = copie();
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'assistant' });
  await session.types();
  const outils = creerOutils(session);
  const appel = async (nom, entree) => JSON.parse((await executerOutil(outils, nom, entree)).texte);
  const PROPOSITION = (label) => ({
    demande: `Libellé ${label}`, perimetre: [{ module: 'reservations', entite: 'Salle' }],
    operations: [{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'photo', changements: { label }, pourquoi: 'demande' }],
  });
  await avecStudio(dossier, async ({ appeler, libelle }) => {
    assert.equal((await libelle('capacite', 'Nombre de places')).status, 200);
    assert.equal((await geste(appeler, 'annuler')).status, 200);
  });
  assert.equal((await appel('proposer', PROPOSITION('Un'))).saisies, undefined, 'faite et annulée : rien à dire');
  await avecStudio(dossier, async ({ appeler }) => { assert.equal((await geste(appeler, 'refaire')).status, 200); });
  const refaite = await appel('proposer', PROPOSITION('Deux'));
  assert.deepEqual(refaite.saisies?.lignes?.length, 1);
  assert.match(refaite.saisies.lignes[0], /^saisie refaite : .*Nombre de places/);
  await avecStudio(dossier, async ({ appeler }) => { assert.equal((await geste(appeler, 'annuler')).status, 200); });
  const annulee = await appel('proposer', PROPOSITION('Trois'));
  assert.match(annulee.saisies.lignes[0], /^saisie annulée : .*Nombre de places/);
  assert.equal((await appel('proposer', PROPOSITION('Quatre'))).saisies, undefined);
});

test('serveur MCP lancé à part : les réponses à proposer et accepter portent les saisies faites depuis son appel précédent', async () => {
  const dossier = copie();
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'assistant' });
  await session.types();
  const outils = creerOutils(session);
  const appel = async (nom, entree) => JSON.parse((await executerOutil(outils, nom, entree)).texte);
  const PROPOSITION = (label) => ({
    demande: `Libellé ${label}`, perimetre: [{ module: 'reservations', entite: 'Salle' }],
    operations: [{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'photo', changements: { label }, pourquoi: 'demande' }],
  });
  const sans = await appel('proposer', PROPOSITION('Niveau'));
  assert.equal(sans.saisies, undefined, 'aucune saisie depuis la création des outils');
  await avecStudio(dossier, async ({ libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
  });
  const p = await appel('proposer', PROPOSITION('Niveau du bâtiment'));
  assert.equal(p.saisies.lignes.length, 1);
  assert.match(p.saisies.lignes[0], /Places/);
  // accepter : la proposition préparée sur le brouillon s'écrit ; plus rien de nouveau à dire.
  const a = await appel('accepter', { id: p.id });
  assert.equal(a.saisies, undefined);
  await avecStudio(dossier, async ({ libelle }) => {
    assert.equal((await libelle('localisation', 'Emplacement')).status, 200);
  });
  const b = await appel('proposer', PROPOSITION('Étage'));
  assert.deepEqual(b.saisies.lignes.length, 1);
  assert.match(b.saisies.lignes[0], /Emplacement/);
  // Une saisie sur le même fichier après la proposition : accepter la rejoue, n'écrit rien et rend la saisie ; le
  // second appel accepte (décision 13).
  await avecStudio(dossier, async ({ appeler, libelle }) => {
    assert.equal((await libelle('localisation', 'Lieu')).status, 200);
    assert.equal((await appeler('GET', '/api/propositions')).corps.find((x) => x.id === b.id).statut, 'périmée');
  });
  const rejouee = await appel('accepter', { id: b.id });
  assert.equal(rejouee.ecrit, false);
  assert.match(rejouee.saisies.lignes[0], /Lieu/);
  const acceptee = await appel('accepter', { id: b.id });
  assert.notEqual(acceptee.ecrit, false);
  assert.equal(acceptee.saisies, undefined);
  assert.equal(lireJson(join(dossierBrouillon(dossier), DOMAINE)).entities.Salle.attributes.photo.label, 'Étage');
  // Les moteurs du studio reçoivent le journal dans le message de l'analyste : leurs outils ne le joignent pas.
  const internes = creerOutils(session, { decision: false, journal: false });
  await avecStudio(dossier, async ({ libelle }) => { assert.equal((await libelle('capacite', 'Nombre de places')).status, 200); });
  assert.equal(JSON.parse((await executerOutil(internes, 'proposer', PROPOSITION('Palier'))).texte).saisies, undefined);
});

test('import de wf après des saisies : une étape de l\'éditeur de wireframes, l\'étape de saisies close', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
  });
  const app = structuredClone((await exporterEcrans({ dossier, catalogue: CATALOGUE })).applications.find((x) => x.module === 'reservations').application);
  app.screens.find((s) => s.file === 'salle-detail.html').title = 'Fiche salle';
  const r = await importerEcrans({ dossier, catalogue: CATALOGUE, application: app });
  assert.equal(r.etape, 2);
  assert.deepEqual(brouillonOuvert(dossier).etapes.map((e) => [e.numero, e.source, e.close?.par ?? null]), [[1, 'analyste', 'etape'], [2, 'ecrans-wf', null]]);
});

test('flux : les événements qui suivent une saisie portent son identifiant d\'écriture', async () => {
  const dossier = copie();
  await avecStudio(dossier, async ({ studio, libelle }) => {
    const publies = [];
    const publier = studio.flux.publier;
    studio.flux.publier = (type, donnees) => { publies.push([type, donnees]); return publier.call(studio.flux, type, donnees); };
    studio.veille.demarrer();
    try {
      const r = await libelle('capacite', 'Places');
      const s = await libelle('localisation', 'Emplacement', r.corps.empreinteElement);
      const projet = publies.filter(([t]) => t === 'projet');
      assert.ok(projet.length >= 2, JSON.stringify(publies));
      assert.ok(projet.some(([, d]) => d.ecriture === r.corps.ecriture));
      assert.ok(projet.some(([, d]) => d.ecriture === s.corps.ecriture));
      assert.ok(publies.some(([t, d]) => t === 'brouillon' && d.type === 'saisie' && d.ecriture === s.corps.ecriture), JSON.stringify(publies));
    } finally { studio.veille.arreter(); studio.flux.publier = publier; }
  });
});

// ---- Navigateur ------------------------------------------------------------------------------------
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

test('navigateur : page Brouillon, étape « Saisies directes » avec ses saisies, Annuler, Ctrl+Z et Refaire, sans défilement horizontal', { skip: raison }, async (t) => {
  const dossier = copie();
  await avecStudio(dossier, async ({ studio, libelle }) => {
    assert.equal((await libelle('capacite', 'Places')).status, 200);
    assert.equal((await libelle('localisation', 'Emplacement')).status, 200);
    let nav;
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      await page.goto(`${studio.adresse}#/brouillon`);
      const etape = page.locator('[data-saisies-etape="1"]');
      await etape.waitFor();
      assert.match(await page.locator('[data-etapes]').textContent(), /Étape 1 · saisies directes \(2 saisies\)/);
      assert.match(await page.locator('[data-etapes]').textContent(), /Saisies directes de l'analyste/);
      assert.equal(await etape.locator('> div').count(), 2);
      const annuler = page.locator('wf-button[data-action="annuler-saisie"]');
      assert.match(await annuler.textContent(), /^\s*Annuler la dernière saisie\s*$/);
      assert.match(await page.locator('[data-geste="annuler-saisie"]').textContent(), /Emplacement/);
      await annuler.locator('button').click();
      await page.locator('wf-alert', { hasText: 'Saisie annulée' }).first().waitFor();
      await page.locator('wf-button[data-action="refaire-saisie"]').waitFor();
      assert.equal(await page.locator('[data-saisies-etape="1"] .studio-annulee').count(), 1);
      // Ctrl+Z hors d'un champ : la saisie précédente est annulée à son tour.
      await page.locator('h2#studio-etapes').click();
      await page.keyboard.press('Control+z');
      await page.waitForFunction(() => document.querySelectorAll('[data-saisies-etape="1"] .studio-annulee').length === 2);
      assert.equal(await page.locator('wf-button[data-action="annuler-saisie"]').count(), 0, 'plus rien à annuler');
      await page.locator('wf-button[data-action="refaire-saisie"] button').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-saisies-etape="1"] .studio-annulee').length === 1);
      const label = lireJson(join(dossierBrouillon(dossier), DOMAINE)).entities.Salle.attributes;
      assert.deepEqual([label.capacite.label, label.localisation.label === 'Emplacement'], ['Places', false]);
      // La relecture du brouillon dit l'origine de l'étape.
      await page.goto(`${studio.adresse}#/brouillon/revue`);
      await page.locator('[data-etape-saisies]').waitFor();
      assert.match(await page.locator('[data-etape-saisies]').textContent(), /saisies directes \(2 saisies\).*Saisies directes de l'analyste/);
      // À 390 px : rien ne déborde sur la page Brouillon.
      await page.goto(`${studio.adresse}#/brouillon`);
      await page.locator('[data-saisies-etape="1"]').waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});
