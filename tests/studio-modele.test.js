// Groupe « Modèle » du studio : vues de l'état seul (objets gérés, cycles de vie, écrans, droits) calculées
// par les mêmes fonctions que les vues d'une proposition ; élément visé par « Proposer un changement »
// (retrouvé dans le modèle, joint à la demande transmise au moteur) ; API du studio (index et fiches,
// GET /api/modele/apercu, POST /api/conversation avec un élément) ; parcours dans Chromium (menu, quatre vues,
// aperçu d'un écran par persona, proposer un changement jusqu'à la conversation, brouillon, téléphone).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { vuesEtat, vuesMetier } from '../src/studio/vues.js';
import { decrireElement, ElementInconnu } from '../src/studio/modele.js';
import { apercuEcran, refDeLEcran } from '../src/studio/apercu.js';
import { messageAnalyste } from '../src/assistant/moteurs/consigne.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { elementsDeLIndex } from '../src/studio/index-modele.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-modele-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const salles = () => ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });

async function ouvrir(nom, options = {}) {
  const dossier = copie('gestion-salles', nom);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps, jeton = studio.jeton) => {
    const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  return { dossier, studio, appeler };
}

describe('vues de l\'état seul (vuesEtat)', () => {
  const v = vuesEtat(salles());

  test('objets gérés : toutes les entités, sans marque, avec type lisible, obligatoire, liste et ce qui les valide', () => {
    assert.deepEqual(v.entites.map((e) => e.entite), ['TypeSalle', 'Salle', 'Reservation']);
    assert.ok(v.entites.every((e) => e.nature === null && [...e.attributs, ...e.relations].every((a) => a.marque === null)), 'rien n\'est marqué');
    const salle = v.entites.find((e) => e.entite === 'Salle');
    assert.equal(salle.referenceList, false);
    assert.equal(v.entites.find((e) => e.entite === 'TypeSalle').referenceList, true);
    const type = salle.attributs.find((a) => a.nom === 'type');
    assert.deepEqual([type.type, type.obligatoire, type.liste], ['liste de référence « Type de salle »', true, { sorte: 'reference', libelle: 'Type de salle' }]);
    const reservation = v.entites.find((e) => e.entite === 'Reservation');
    assert.deepEqual(reservation.attributs.find((a) => a.nom === 'statut').liste, { sorte: 'valeurs', libelle: 'Statut d\'une réservation', valeurs: ['Brouillon', 'Soumise', 'Validée', 'Rejetée', 'Annulée'] });
    assert.equal(reservation.attributs.find((a) => a.nom === 'participants').liste, null);
    assert.deepEqual(reservation.relations.map((r) => [r.nom, r.type, r.obligatoire]), [['salle', 'plusieurs vers une → Salle', true], ['demandeur', 'plusieurs vers une → Agent', true]], 'une entité du catalogue par son libellé');
    assert.deepEqual(reservation.regles, [
      { sorte: 'contrainte', regle: 'after', texte: 'La fin doit être après le début' },
      { sorte: 'contrainte', regle: 'requiredIf', texte: 'Un commentaire est obligatoire en cas de rejet' },
      { sorte: 'regle', nom: 'pasDeChevauchement', fonctionnalite: 'reserver-salle', texte: 'Pas de double réservation', message: 'La salle est déjà réservée sur ce créneau', niveau: 'à implémenter' },
    ]);
    assert.deepEqual(salle.regles, [], 'une règle d\'un autre usage (condition, filtre) ne valide pas');
  });

  test('cycles de vie : états, diagramme de l\'état seul, et pour chaque transition qui, garde, exigences, approbation', () => {
    assert.equal(v.workflows.length, 1);
    const w = v.workflows[0];
    assert.equal(w.avant, undefined, 'pas de diagramme « avant »');
    assert.ok(!/[+*]|~>|=>/.test(w.apres.split('\n').map((l) => l.replace(/^!/, '')).join('\n')), 'aucune marque de changement');
    assert.deepEqual(w.etats.map((e) => [e.label, e.initial]), [['Brouillon', true], ['Soumise', false], ['Validée', false], ['Rejetée', false], ['Annulée', false]]);
    assert.equal(w.entite, 'Reservation');
    const t = Object.fromEntries(w.transitions.map((x) => [x.id, x]));
    assert.deepEqual([t.soumettre.qui, t.soumettre.garde, t.soumettre.marque], [['Demandeur'], 'règle « Capacité de la salle respectée »', null]);
    assert.deepEqual([t.rejeter.qui, t.rejeter.exigences], [['Gestionnaire des salles'], ['Commentaire']]);
    assert.deepEqual(t.annuler.deLibelles, ['Soumise', 'Validée']);
    assert.deepEqual(t.valider.qui, []);
    assert.deepEqual(t.valider.approbation, {
      label: 'Validation d\'une réservation', mode: 'l\'une après l\'autre',
      etapes: [
        { label: 'Chef de service', approbateur: 'règle « Chef de service du demandeur »', condition: null },
        { label: 'Gestionnaire des salles', approbateur: 'rôle « Gestionnaire des salles »', condition: null },
        // Sans modèle résolu, l'expression n'est pas dite en JSON : phrase de repli (avec le modèle, voir plus bas).
        { label: 'Directeur', approbateur: 'rôle « Directeur »', condition: 'une condition que le studio ne sait pas encore dire' },
      ],
    });
  });

  test('écrans : tous, par fonctionnalité, rendus sans marque, avec entité et modèle d\'écran', () => {
    assert.equal(v.ecrans.length, 7);
    assert.ok(v.ecrans.every((e) => e.nature === null && e.avant === undefined && e.composants.length === 0 && e.apres.includes('wf-device')));
    const validation = v.ecrans.find((e) => e.ecran === 'reservation-validation');
    assert.deepEqual([validation.fonctionnalite, validation.fonctionnaliteLabel, validation.entite, validation.modele, validation.titre], ['valider-reservation', 'Valider une réservation', 'Reservation', 'masterDetail', 'Réservations à valider']);
    assert.ok(!/href=|javascript:/i.test(v.ecrans.map((e) => e.apres).join('')), 'aucun lien');
  });

  test('droits : matrice entière rôles × fonctionnalités, et accès de chaque rôle à chaque entité du domaine', () => {
    assert.equal(v.droits.length, 1);
    const d = v.droits[0];
    assert.deepEqual(d.fonctionnalites.colonnes.map((c) => [c.nom, c.marque]), [['reserver-salle', null], ['valider-reservation', null], ['gerer-salles', null]]);
    assert.deepEqual(d.fonctionnalites.lignes.map((l) => [l.role, l.cases.map((c) => c.apres)]), [
      ['demandeur', [true, false, false]], ['gestionnaire', [true, true, true]], ['directeur', [false, true, false]],
    ]);
    assert.deepEqual(d.entites.map((e) => e.entite), ['TypeSalle', 'Salle', 'Reservation']);
    const res = d.entites.find((e) => e.entite === 'Reservation');
    assert.deepEqual(res.lignes.map((l) => [l.role, l.apres.acces, l.marque, l.changees.length]), [['demandeur', 'Écriture', null, 0], ['gestionnaire', 'Écriture', null, 0], ['directeur', 'Lecture', null, 0]]);
  });

  test('les vues d\'un changement sont inchangées : un espace comparé à lui-même ne montre rien', () => {
    const e = salles();
    assert.deepEqual(vuesMetier(e, e), { entites: [], workflows: [], ecrans: [], droits: [] });
  });
});

describe('élément visé (decrireElement)', () => {
  const e = salles();
  test('chaque sorte est retrouvée dans le modèle, avec le libellé de la puce et le texte joint à la demande', () => {
    assert.deepEqual(decrireElement(e, { sorte: 'entite', module: 'reservations', nom: 'Reservation' }), {
      sorte: 'entite', module: 'reservations', nom: 'Reservation', libelle: 'Réservation',
      texte: 'l\'entité « Réservation » (module « Réservations », nom technique reservations:Reservation)',
    });
    assert.equal(decrireElement(e, { sorte: 'cycle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'workflow' }).libelle, 'Cycle de vie d\'une réservation');
    const t = decrireElement(e, { sorte: 'transition', module: 'reservations', fonctionnalite: 'reserver-salle', cycle: 'workflow', nom: 'rejeter' });
    assert.deepEqual([t.libelle, t.cycle], ['Rejeter (Cycle de vie d\'une réservation)', 'workflow']);
    assert.equal(decrireElement(e, { sorte: 'ecran', module: 'reservations', fonctionnalite: 'valider-reservation', nom: 'reservation-validation' }).libelle, 'Écran Réservations à valider');
    assert.equal(decrireElement(e, { sorte: 'role', module: 'reservations', nom: 'directeur' }).libelle, 'Rôle Directeur');
    assert.equal(decrireElement(e, { sorte: 'droits', module: 'reservations', nom: 'Salle' }).libelle, 'Droits sur Salle');
  });
  test('« Proposer un changement » étendu (chantier 13, section 14) : fonctionnalité, règle, module, paramètre, rôle applicatif, éléments du catalogue', () => {
    assert.deepEqual(decrireElement(e, { sorte: 'fonctionnalite', module: 'reservations', nom: 'reserver-salle' }).libelle, 'Fonctionnalité Réserver une salle');
    const r = decrireElement(e, { sorte: 'regle', module: 'reservations', nom: 'capaciteMax' });
    assert.deepEqual([r.libelle, r.fonctionnalite], ['Règle Capacité de la salle respectée', 'reserver-salle'], 'la fonctionnalité d\'une règle est retrouvée');
    assert.match(r.texte, /rules\.json, règle capaciteMax\)$/);
    assert.equal(decrireElement(e, { sorte: 'module', module: 'reservations' }).libelle, 'Module Réservations');
    const c = ouvrirEspace(join(racine, 'examples/epreuve-cloisonnement'), { catalogue: CATALOGUE });
    assert.match(decrireElement(c, { sorte: 'parametre', module: 'acces', nom: 'delaiPrevenance' }).texte, /^le paramètre applicatif « .+ » \(settings\.json du module « .+ », paramètre acces:delaiPrevenance\)$/);
    assert.equal(decrireElement(c, { sorte: 'roleApplicatif', nom: 'agent' }).libelle, 'Rôle applicatif Agent');
    // Une entité du catalogue ne se modifie pas, et aucun point d'extension ne s'y applique ; une fonctionnalité ou un
    // écran du catalogue se masquent (hide).
    const agent = decrireElement(e, { sorte: 'entite', module: 'rh-socle', nom: 'Agent' });
    assert.match(agent.texte, /élément du module du catalogue « rh-socle » \(version \^1\.4\) : il ne se modifie pas, et aucun point d'extension ne s'applique à une entité ; seuls des éléments locaux qui la citent \(relation, entité associée\) sont possibles$/);
    assert.match(decrireElement(e, { sorte: 'fonctionnalite', module: 'rh-socle', nom: 'consulter-agents' }).texte, /le seul point d'extension qui s'y applique est hide/);
    assert.match(decrireElement(e, { sorte: 'ecran', module: 'rh-socle', fonctionnalite: 'consulter-agents', nom: 'agent-list' }).texte, /le seul point d'extension qui s'y applique est hide/);
    for (const x of [{ sorte: 'entite', module: 'rh-socle', nom: 'Inconnue' }, { sorte: 'regle', module: 'reservations', nom: 'inconnue' }, { sorte: 'parametre', module: 'reservations', nom: 'x' }, { sorte: 'roleApplicatif', nom: 'inconnu' }]) {
      assert.throws(() => decrireElement(e, x), ElementInconnu, JSON.stringify(x));
    }
  });
  test('un élément introuvable ou illisible est refusé, sans rien inventer', () => {
    for (const x of [
      null, [], { sorte: 'fichier', module: 'reservations', nom: 'x' }, { sorte: 'entite', module: 'reservations', nom: 'Inconnue' },
      { sorte: 'entite', module: 'inconnu', nom: 'Reservation' }, { sorte: 'entite', module: 'reservations', nom: '../domain' },
      { sorte: 'transition', module: 'reservations', fonctionnalite: 'reserver-salle', cycle: 'workflow', nom: 'teleporter' },
      { sorte: 'cycle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'feature' },
      { sorte: 'ecran', module: 'reservations', nom: 'salle-list' },
    ]) assert.throws(() => decrireElement(e, x), ElementInconnu, JSON.stringify(x));
  });
  test('le message transmis au moteur porte l\'élément visé après la demande', () => {
    const m = messageAnalyste({ demande: 'Ajouter un motif', element: { texte: 'l\'entité « Réservation »' } });
    assert.match(m, /Demande de l'analyste : Ajouter un motif\nÉlément visé par l'analyste : l'entité « Réservation »\. La demande porte d'abord sur lui\.$/);
    assert.ok(!messageAnalyste({ demande: 'x' }).includes('Élément visé'));
  });
});

describe('aperçu d\'un écran du modèle (apercuEcran)', () => {
  test('rendu avec le jeu d\'essai pour un persona, liens retirés ; persona qui ne le voit pas ; écran inconnu', async () => {
    const e = salles();
    const ecran = { module: 'reservations', fonctionnalite: 'gerer-salles', ecran: 'salle-list' };
    const a = await apercuEcran(e, ecran, { catalogue: CATALOGUE });
    const fatou = a.personas.find((p) => p.id === 'fatou');
    assert.equal(fatou.visibles, 1);
    assert.equal(a.persona, 'fatou', 'd\'office : le premier persona qui voit l\'écran');
    assert.equal(a.ecrans.length, 1);
    assert.equal(a.ecrans[0].ref, 'reservations:salle-list');
    assert.ok(!/href=/.test(a.ecrans[0].html));
    const awa = await apercuEcran(e, ecran, { catalogue: CATALOGUE, persona: 'awa' });
    assert.deepEqual([awa.persona, awa.ecrans.length, awa.caches], ['awa', 0, ['Salles']]);
    assert.match((await apercuEcran(e, { ...ecran, fonctionnalite: 'reserver-salle' }, { catalogue: CATALOGUE })).indisponible, /n'existe pas/);
  });
});

describe('API du studio : groupe « Modèle »', () => {
  test('GET /api/modele retiré ; index et fiches du projet, puis du brouillon ouvert, suivant ses changements ; compteurs du menu égaux', async () => {
    const { studio, appeler } = await ouvrir('api-modele');
    try {
      // Étape 4 du chantier 14 (section 15) : la page lit l'index et la fiche d'un élément ; la route qui rendait
      // tout le modèle n'existe plus.
      assert.equal((await appeler('GET', '/api/modele')).status, 404);
      const index = (await appeler('GET', '/api/modele/index')).corps;
      assert.deepEqual([index.cible, index.brouillon], ['projet', null]);
      const projet = (await appeler('GET', '/api/projet')).corps;
      const somme = (f) => projet.compteurs.reduce((n, x) => n + f(x), 0);
      const elements = elementsDeLIndex(index);
      assert.equal(elements.find((e) => e.sorte === 'cycle').nom, 'workflow');
      // Les compteurs de GET /api/projet sont ceux de l'index.
      for (const [sorte, cle] of [['entite', 'entites'], ['cycle', 'cycles'], ['ecran', 'ecrans'], ['role', 'roles']]) assert.equal(elements.filter((e) => e.sorte === sorte).length, somme((x) => x[cle]), sorte);
      assert.equal((await appeler('GET', '/api/modele/index', undefined, 'faux')).status, 401);
      assert.equal((await appeler('GET', '/api/modele/element?sorte=entite&module=reservations&nom=Salle', undefined, 'faux')).status, 401);
      const salle = (await appeler('GET', '/api/modele/element?sorte=entite&module=reservations&nom=Salle')).corps;
      assert.equal(salle.adresse, '#/modele/objets/reservations/Salle');
      assert.ok(!salle.attributs.some((a) => a.nom === 'observations'));

      // Brouillon ouvert : l'index et les fiches portent sur lui, et suivent une proposition acceptée dedans.
      assert.equal((await appeler('POST', '/api/brouillon/ouvrir', { nom: 'Essai' })).status, 200);
      const cree = await appeler('POST', '/api/propositions', {
        demande: 'Noter des observations', perimetre: [{ module: 'reservations', entite: 'Salle' }],
        operations: [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'observations', definition: { type: 'text', label: 'Observations', required: true }, pourquoi: 'noter' }],
      });
      assert.equal((await appeler('POST', `/api/propositions/${cree.corps.id}/accepter`, {})).status, 200);
      const b = (await appeler('GET', '/api/modele/index')).corps;
      assert.deepEqual([b.cible, b.brouillon.id], ['brouillon', 'b1']);
      assert.notEqual(b.empreinte, index.empreinte);
      const fiche = (await appeler('GET', '/api/modele/element?sorte=entite&module=reservations&nom=Salle')).corps;
      const obs = fiche.attributs.find((a) => a.nom === 'observations');
      assert.deepEqual([obs.label, obs.type, obs.obligatoire], ['Observations', 'texte', true]);
      assert.notEqual(fiche.empreinte, salle.empreinte);
    } finally { await studio.fermer(); }
  });

  test('GET /api/modele/apercu : écran pour un persona, paramètres contrôlés, modèle invalide', async () => {
    const { studio, appeler, dossier } = await ouvrir('api-apercu');
    try {
      const a = await appeler('GET', '/api/modele/apercu?module=reservations&fonctionnalite=valider-reservation&ecran=reservation-validation&persona=fatou');
      assert.equal(a.status, 200);
      assert.equal(a.corps.persona, 'fatou');
      assert.equal(a.corps.ecrans[0].ref, 'reservations:reservation-validation');
      assert.ok(a.corps.horloge);
      assert.equal((await appeler('GET', '/api/modele/apercu?module=reservations&ecran=salle-list')).status, 400);
      assert.equal((await appeler('GET', '/api/modele/apercu?module=reservations&fonctionnalite=..&ecran=salle-list')).status, 400);
      assert.match((await appeler('GET', '/api/modele/apercu?module=reservations&fonctionnalite=gerer-salles&ecran=inconnu')).corps.indisponible, /n'existe pas/);
      // Un modèle invalide ne s'exécute pas : l'aperçu le dit (la page montre alors le rendu sans données).
      const { writeFileSync, readFileSync } = await import('node:fs');
      const f = join(dossier, 'modules/reservations/domain.json');
      const d = JSON.parse(readFileSync(f, 'utf8'));
      d.entities.Salle.attributes.type.reference = 'Absente';
      writeFileSync(f, JSON.stringify(d));
      assert.match((await appeler('GET', '/api/modele/apercu?module=reservations&fonctionnalite=gerer-salles&ecran=salle-list')).corps.indisponible, /^le modèle a \d+ erreurs? : il ne peut pas être exécuté$/);
    } finally { await studio.fermer(); }
  });

  test('POST /api/conversation avec un élément : retrouvé dans le modèle, gardé dans la fiche, joint au message du moteur', async () => {
    const vus = [];
    const script = (demande, contexte) => { vus.push(contexte); return [{ reponse: 'vu' }]; };
    const { studio, appeler } = await ouvrir('api-cible', { optionsMoteur: { script } });
    try {
      const refus = await appeler('POST', '/api/conversation', { demande: 'Changer', element: { sorte: 'entite', module: 'reservations', nom: 'Inventee' } });
      assert.equal(refus.status, 400);
      assert.match(refus.corps.erreur, /n'existe pas/);
      assert.equal((await appeler('GET', '/api/conversations')).corps.length, 0, 'aucune conversation lancée');
      const r = await appeler('POST', '/api/conversation', { demande: 'On doit pouvoir rejeter avec un motif', element: { sorte: 'transition', module: 'reservations', fonctionnalite: 'reserver-salle', cycle: 'workflow', nom: 'rejeter', libelle: 'ignoré' } });
      assert.equal(r.status, 202);
      assert.equal(r.corps.conversation.element.libelle, 'Rejeter (Cycle de vie d\'une réservation)', 'le libellé vient du modèle, pas de la page');
      await studio.conversations.attendre();
      const fiche = (await appeler('GET', '/api/conversation')).corps.conversation;
      assert.equal(fiche.demande, 'On doit pouvoir rejeter avec un motif', 'la demande reste celle de l\'analyste');
      assert.equal(fiche.element.sorte, 'transition');
      assert.equal(vus[0].element.nom, 'rejeter');
      assert.match(vus[0].message, /Élément visé par l'analyste : la transition « Rejeter » du cycle de vie « Cycle de vie d'une réservation »/);
    } finally { await studio.fermer(); }
  });
});

test('refDeLEcran : repli quand la clé « module:écran » ne correspond pas (fonctionnalité qualifiée par le module)', () => {
  const modele = { screens: {
    'reservations:cle-autre': { module: 'reservations', feature: 'reservations:reserver-salle', id: 'reservation-list', title: 'Mes réservations' },
    'reservations:reservation-detail': { module: 'reservations', feature: 'reservations:reserver-salle', id: 'reservation-detail', entity: 'reservations:Reservation' },
  } };
  assert.equal(refDeLEcran(modele, { module: 'reservations', fonctionnalite: 'reserver-salle', ecran: 'reservation-list' }), 'reservations:cle-autre');
  assert.equal(refDeLEcran(modele, { module: 'reservations', fonctionnalite: 'reserver-salle', ecran: 'reservation-detail' }), 'reservations:reservation-detail');
  // Une autre fonctionnalité ne correspond pas.
  assert.equal(refDeLEcran(modele, { module: 'reservations', fonctionnalite: 'gerer-salles', ecran: 'reservation-list' }), null);
});

async function navigateur(t) {
  if (obligatoire && !avecNavigateur) throw new Error(`Playwright ou wf (${WF}) absent alors que DEFAR_NAVIGATEUR=obligatoire`);
  try { return await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return null; }
}

test('navigateur : menu « Modèle », vues en liste et fiche, aperçu par persona, proposer un changement, brouillon, téléphone', { skip: raison }, async (t) => {
  const vus = [];
  const script = (demande, contexte) => { vus.push(contexte); return [{ reponse: 'Proposition à venir.' }]; };
  const { studio, appeler } = await ouvrir('navigateur', { wf: WF, optionsMoteur: { script } });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = [];
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    page.on('pageerror', (e) => problemes.push(e.message));
    // Objets gérés (étape 4 du chantier 14) : la colonne d'objet groupée par module, le résumé du module dans le détail.
    await page.goto(`${studio.adresse}#/modele/objets`);
    const menu = page.locator('wf-sidebar');
    await page.locator('[data-resume-module="reservations"]').waitFor();
    assert.deepEqual(await menu.locator('.wf-sidebar-group').allTextContents(), ['Projet', 'Modèle', 'Vérification', 'Changements', 'Livraison']);
    const compte = async (texte) => (await menu.locator('.wf-sidebar-link', { hasText: texte }).locator('.wf-sidebar-badge').textContent()).trim();
    assert.deepEqual([await compte('Objets gérés'), await compte('Cycles de vie'), await compte('Écrans'), await compte('Droits')], ['3', '1', '7', '3']);
    assert.equal(await menu.locator('.wf-sidebar-link.is-active').textContent().then((x) => x.includes('Objets gérés')), true);
    assert.equal(await page.locator('[data-colonne="objets"] wf-accordion[data-groupe="reservations"] a[data-ligne-objet]').count(), 3);
    assert.equal(await page.locator('[data-colonne="objets"] wf-accordion[data-groupe="reservations"] details[open]').count(), 1, 'le groupe du module est ouvert');
    // L'entité du catalogue que vise une relation (rh-socle:Agent) a son groupe, replié, en lecture.
    const catalogue = page.locator('[data-colonne="objets"] wf-accordion[data-groupe="rh-socle"]');
    assert.equal(await catalogue.getAttribute('title'), 'rh-socle (catalogue)');
    assert.equal(await catalogue.locator('details[open]').count(), 0);
    assert.equal(await catalogue.locator('a[data-ligne-objet]').getAttribute('href'), '#/modele/objets/rh-socle/Agent');
    assert.match(await page.locator('.studio-colonne-objets .studio-revue-entete p.studio-petit').textContent(), /^3 objets gérés · 1 du catalogue en lecture$/);
    assert.equal(await page.locator('[data-objets-module] button.studio-proposer').count(), 0, '« Proposer un changement » est sur la fiche, pas sur chaque ligne');
    // Une ligne ouvre la fiche de l'entité dans le détail, le focus sur son titre ; l'adresse est faite de son nom.
    await page.locator('[data-colonne="objets"] a[data-ligne-objet]', { hasText: 'Réservation' }).click();
    await page.waitForFunction(() => location.hash === '#/modele/objets/reservations/Reservation');
    await page.locator('[data-modele-entite="reservations:Reservation"]').waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-titre-fiche'));
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Réservation');
    assert.equal(await page.locator('[data-colonne="objets"] a.est-actif').getAttribute('aria-current'), 'page');
    // Depuis l'étape 6 du chantier 13, les contraintes du domaine se lisent et se modifient dans leur surface ; la liste ne garde que les règles.
    assert.equal(await page.locator('[data-modele-entite="reservations:Reservation"] [data-contraintes] li').count() + await page.locator('[data-modele-entite="reservations:Reservation"] [data-regles] li').count(), 3);
    assert.match(await page.locator('wf-breadcrumb').getAttribute('items'), /Objets gérés@#\/modele\/objets\|Réservation$/);
    // Hiérarchie des titres : h1 de la vue (colonne), h2 de la fiche, h3 pour ses sous-parties, sans saut de niveau.
    const niveaux = async () => page.evaluate(() => [...document.querySelectorAll('main :is(h1, h2, h3, h4, h5, h6)')].filter((h) => h.offsetParent && !h.closest('[inert]')).map((h) => [Number(h.tagName[1]), h.textContent.trim()]));
    const sansSaut = (liste) => liste.every(([n], i) => i === 0 ? n === 1 : n <= liste[i - 1][0] + 1);
    let titres = await niveaux();
    assert.ok(sansSaut(titres), JSON.stringify(titres));
    assert.deepEqual(titres.filter(([n]) => n === 2).map(([, x]) => x), ['Réservation']);
    assert.ok(titres.some(([n, x]) => n === 3 && x === 'Relations'));
    assert.ok(titres.some(([n, x]) => n === 3 && /^Utilisé par \(\d+\)$/.test(x)), '« Utilisé par » de la fiche');
    // Contraste du texte de la ligne active (titre et sous-titre), dans les deux thèmes : 4,5:1 au moins.
    const contrastes = async (selecteur) => page.evaluate((sel) => {
      const rgb = (c) => c.match(/[\d.]+/g).map(Number);
      const lum = ([r, g, b]) => [r, g, b].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
      const fond = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (rgb(c)[3] !== 0 && c !== 'transparent') return rgb(c); } return [255, 255, 255]; };
      return [...document.querySelector(sel).querySelectorAll('strong, .studio-petit')].map((e) => { const x = lum(rgb(getComputedStyle(e).color)); const y = lum(fond(e)); return [e.textContent, (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)]; });
    }, selecteur);
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      const rapports = await contrastes('.studio-ligne-objet.est-actif');
      assert.equal(rapports.length, 2);
      for (const [texte, r] of rapports) assert.ok(r >= 4.5, `${theme} : « ${texte} » à ${r.toFixed(2)}:1`);
    }
    await page.emulateMedia({ colorScheme: 'light' });
    // Liens entre fiches : la relation mène à l'entité visée, l'adresse d'un membre le met en évidence.
    // Le nom de la relation ouvre sa surface (étape 6 du chantier 13) ; la colonne « Vers » mène à l'entité visée.
    await page.locator('[data-relations] a[href="#/modele/objets/reservations/Salle"]').first().click();
    await page.waitForFunction(() => location.hash === '#/modele/objets/reservations/Salle');
    await page.locator('[data-modele-entite="reservations:Salle"]').waitFor();
    await page.goto(`${studio.adresse}#/modele/objets/reservations/Reservation?membre=debut`);
    await page.locator('[data-attributs] tr.is-selected').waitFor();
    assert.match(await page.locator('[data-attributs] tr.is-selected').textContent(), /Début/);
    // Filtre de la colonne : sur place, sans redessiner ; un compte annoncé.
    await page.locator('wf-input[data-filtre-colonne="objets"] input').fill('type');
    assert.equal(await page.locator('[data-colonne="objets"] a[data-ligne-objet]:visible').count(), 1);
    assert.equal(await page.locator('[data-filtre-annonce]').textContent(), '1 élément correspond');
    await page.locator('wf-input[data-filtre-colonne="objets"] input').fill('');
    assert.equal(await page.locator('[data-colonne="objets"] a[data-ligne-objet]:visible').count(), 3);

    // Cycles de vie : la fiche du cycle ; l'adresse d'une transition la met en évidence.
    await page.goto(`${studio.adresse}#/modele/cycles/reservations/reserver-salle/workflow`);
    await page.locator('[data-modele-cycle]').waitFor();
    assert.equal(await page.locator('[data-transitions] tbody tr').count(), 4);
    assert.ok((await page.locator('[data-transitions]').textContent()).includes('Validation d\'une réservation'));
    // Légende : ce que montre le rendu (double contour des états finaux), pas la syntaxe de wf-flow.
    assert.match(await page.locator('[data-legende-diagrammes]').textContent(), /^Légende des diagrammes : double contour = état final\./);
    assert.doesNotMatch(await page.locator('[data-legende-diagrammes]').textContent(), /!/);
    const finaux = await page.locator('.wf-flow-node.is-final').allTextContents();
    assert.ok(finaux.length >= 1 && finaux.every((x) => !x.includes('!')), `états finaux dessinés sans « ! » : ${finaux}`);
    assert.ok(await page.locator('.wf-flow-node.is-final').first().evaluate((n) => (getComputedStyle(n).boxShadow.match(/rgba?\(/g) ?? []).length >= 2), 'double contour');
    await page.goto(`${studio.adresse}#/modele/cycles/reservations/reserver-salle/workflow/rejeter`);
    await page.locator('[data-transitions] tr.is-selected').waitFor();
    assert.match(await page.locator('[data-transitions] tr.is-selected').textContent(), /Rejeter/);

    // Droits (étape 5, forme 8a) : sans élément choisi, la matrice des rôles applicatifs, un module déplié ; le lien
    // du module ouvre sa matrice (rôles de module, sans « Portée » ni « Paramètres » ici) ; un rôle applicatif
    // s'ouvre à son adresse @application.
    await page.goto(`${studio.adresse}#/modele/droits`);
    await page.locator('[data-matrice-application] [data-matrice-application-table]').waitFor();
    assert.equal(await page.locator('[data-modele-droits-entite]').count(), 0, 'plus les matrices de tous les modules');
    assert.deepEqual(await page.locator('[data-matrice-module][data-deplie]').evaluateAll((x) => x.map((e) => e.dataset.matriceModule)), ['reservations']);
    assert.equal(await page.locator('button[data-action="deplier-matrice"][data-module="reservations"]').getAttribute('aria-expanded'), 'true');
    assert.deepEqual(await page.locator('[data-matrice-application-table] thead th').allTextContents(), ['Fonctionnalité', 'Agent', 'Gestionnaire des salles', 'Directeur']);
    titres = await niveaux();
    assert.ok(sansSaut(titres), JSON.stringify(titres));
    assert.deepEqual(titres.slice(0, 2), [[1, 'Droits'], [2, 'Qui fait quoi']]);
    await page.locator('[data-matrice-application] a', { hasText: 'Matrice du module Réservations' }).click();
    await page.waitForFunction(() => location.hash === '#/modele/droits/reservations');
    await page.locator('[data-matrice-modele]').waitFor();
    assert.equal(await page.locator('[data-modele-droits-entite]').count(), 3);
    const enTetes = await page.locator('[data-matrice-modele] thead th').allTextContents();
    assert.ok(!enTetes.includes('Portée') && !enTetes.includes('Paramètres'), JSON.stringify(enTetes));
    titres = await niveaux();
    assert.ok(sansSaut(titres), JSON.stringify(titres));
    assert.deepEqual(titres.slice(0, 3), [[1, 'Droits'], [2, 'Droits : Réservations'], [3, 'Rôles et fonctionnalités']]);
    await page.goBack();
    await page.locator('[data-matrice-application]').waitFor();
    await page.locator('[data-colonne="droits"] a[data-ligne-objet]', { hasText: 'Gestionnaire des salles' }).first().click();
    await page.waitForFunction(() => location.hash === '#/modele/droits/@application/gestionnaire-salles');
    await page.locator('[data-modele-role-applicatif="gestionnaire-salles"] [data-roles-inclus]').waitFor();
    await page.locator('[data-roles-inclus] a', { hasText: 'Gestionnaire des salles' }).click();
    await page.waitForFunction(() => location.hash === '#/modele/droits/reservations/gestionnaire');
    await page.locator('[data-modele-role="reservations:gestionnaire"] [data-acces-role]').waitFor();

    // Écrans : le résumé du module, puis un écran choisi ; persona changé ; aucun lien dans le rendu.
    await page.goto(`${studio.adresse}#/modele/ecrans`);
    await page.locator('[data-resume-module="reservations"] [data-ecrans-module]').waitFor();
    await page.locator('[data-modele-ecran="reservations:reservation-validation"]').click();
    await page.waitForFunction(() => location.hash === '#/modele/ecrans/reservations/valider-reservation/reservation-validation');
    await page.locator('[data-apercu-ecran="reservations:reservation-validation"]').waitFor({ timeout: 15000 });
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Écran « Réservations à valider »', 'focus sur le titre de l\'écran choisi');
    // Aperçu inerte : aucun contrôle atteignable au clavier ni annoncé comme utilisable ; une phrase le dit.
    const atteignables = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} :is(input, select, textarea, button, a[href], [tabindex])`)]
      .filter((e) => !e.closest('[inert]') && !e.hasAttribute('data-defilable')).map((e) => e.outerHTML.slice(0, 80)), '[data-modele-apercu] [data-apercu-ecran]');
    assert.deepEqual(atteignables, [], 'contrôles de l\'aperçu hors d\'une zone inerte');
    assert.ok(await page.locator('[data-modele-apercu] [data-apercu-ecran] .studio-fenetre > [inert]').count() >= 1);
    assert.match(await page.locator('[data-modele-apercu] [data-apercu-ecran] .wf-sr').first().textContent(), /^Aperçu figé de l'écran « .+ » : ses champs et ses boutons ne sont pas utilisables ici\.$/);
    const instantane = await page.locator('[data-modele-apercu] [data-apercu-ecran]').first().ariaSnapshot();
    assert.doesNotMatch(instantane, /spinbutton|textbox|combobox|checkbox|button "Supprimer"|button "Enregistrer"/, instantane);
    // Au clavier (Entrée sur un lien de la liste) : de même.
    await page.locator('[data-modele-ecran="reservations:reservation-list"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-titre-ecran') && document.activeElement.textContent === 'Écran « Mes réservations »');
    await page.locator('[data-modele-ecran="reservations:reservation-validation"]').click();
    await page.locator('[data-apercu-ecran="reservations:reservation-validation"]').waitFor({ timeout: 15000 });
    assert.equal(await page.locator('[data-modele-ecran="reservations:reservation-validation"]').getAttribute('aria-current'), 'page');
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      for (const [texte, r] of await contrastes('.studio-ligne-objet.est-actif')) assert.ok(r >= 4.5, `${theme} : « ${texte} » à ${r.toFixed(2)}:1`);
    }
    await page.emulateMedia({ colorScheme: 'light' });
    assert.match(await page.locator('wf-breadcrumb').getAttribute('items'), /Écrans@#\/modele\/ecrans\|Réservations à valider$/);
    const select = page.locator('wf-select[data-persona-modele] select');
    const options = await select.locator('option').allTextContents();
    const indexAwa = options.findIndex((o) => o.startsWith('Awa'));
    await select.selectOption({ index: indexAwa });
    await page.locator('wf-empty[icon="shield"]').waitFor({ timeout: 15000 });
    assert.equal(await page.locator('[data-modele-apercu] [href]').count(), 0);

    // Proposer un changement depuis l'écran : l'assistant s'ouvre, la cible est posée, le focus est dans la demande.
    await page.locator('[data-modele-detail] [data-action="proposer"]').first().click();
    await page.locator('[data-cible]').waitFor();
    assert.equal(await page.locator('[data-cible]').textContent(), 'Ciblé sur Écran Réservations à valider');
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'TEXTAREA');
    await page.locator('[data-cible] button[aria-label="Retirer la cible"]').click();
    assert.equal(await page.locator('[data-cible]').count(), 0);

    // Depuis une entité (sa fiche), jusqu'à la conversation : l'élément part avec la demande.
    await page.goto(`${studio.adresse}#/modele/objets/reservations/Reservation`);
    await page.locator('button[aria-label="Proposer un changement : Réservation"]').click();
    await page.locator('[data-cible]').waitFor();
    await page.locator('wf-input[data-conv="demande"] textarea').fill('Ajouter un motif de rejet');
    await page.locator('wf-button[data-action="conv-envoyer"]').click();
    await page.locator('[data-cible-envoyee]').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('[data-cible-envoyee]').textContent(), 'Ciblé sur Réservation');
    assert.equal(await page.locator('[data-cible]').count(), 0, 'la cible ne reste pas pour la demande suivante');
    await studio.conversations.attendre();
    assert.equal(vus.at(-1).element.texte, 'l\'entité « Réservation » (module « Réservations », nom technique reservations:Reservation)');

    // Brouillon ouvert : les vues et la barre du haut le disent.
    await appeler('POST', '/api/brouillon/ouvrir', { nom: 'Essai' });
    await page.goto(`${studio.adresse}#/modele/cycles`);
    await page.locator('[data-resume-module]').waitFor();
    await page.getByText(/ · brouillon « Essai »$/).waitFor();
    assert.match(await page.locator('.studio-barre .studio-etat').last().textContent(), /Brouillon b1/);

    // Téléphone : aucune vue du groupe ne fait défiler la page en largeur ; colonne d'objet puis fiche, l'une sous l'autre.
    await page.setViewportSize({ width: 390, height: 844 });
    const ADRESSES = { objets: '#/modele/objets/reservations/Reservation', cycles: '#/modele/cycles/reservations/reserver-salle/workflow', ecrans: '#/modele/ecrans', droits: '#/modele/droits', 'droits du module': '#/modele/droits/reservations' };
    // Repère propre à chaque vue : la précédente reste affichée jusqu'à la réponse du serveur.
    const REPERES = { objets: '[data-vue-modele="objets"] [data-titre-fiche]', cycles: '[data-transitions]', ecrans: '[data-vue-modele="ecrans"] :is([data-titre-fiche], [data-resume-module])', droits: '[data-matrice-application]', 'droits du module': '[data-matrice-modele]' };
    for (const [v, adresse] of Object.entries(ADRESSES)) {
      await page.goto(`${studio.adresse}${adresse}`);
      await page.locator('h1').first().waitFor();
      await page.locator(REPERES[v]).first().waitFor();
      await page.waitForTimeout(150);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `défilement horizontal sur ${v}`);
      // « Proposer un changement » d'un en-tête de carte : tout entier dans sa carte (hors tableaux qui défilent).
      const coupes = await page.evaluate(() => [...document.querySelectorAll('.wf-card-head button.studio-proposer')]
        .filter((b) => b.getBoundingClientRect().right > b.closest('.wf-card').getBoundingClientRect().right + 0.5).map((b) => b.getAttribute('aria-label')));
      assert.deepEqual(coupes, [], `bouton coupé sur ${v}`);
      // Zones qui défilent en largeur : atteignables au clavier et nommées.
      const defilantes = await page.evaluate(() => [...document.querySelectorAll('.wf-table-scroll, .wf-flow')].filter((z) => z.scrollWidth > z.clientWidth + 1 && !z.closest('[inert]'))
        .map((z) => ({ tab: z.tabIndex, role: z.getAttribute('role'), nom: z.getAttribute('aria-label') })));
      for (const z of defilantes) {
        assert.equal(z.tab, 0, `zone qui défile non focalisable sur ${v}`);
        assert.equal(z.role, 'region');
        assert.match(z.nom ?? '', /^(Tableau|Diagramme)( : .+)? \(défile en largeur\)$/);
      }
      if (v === 'ecrans') {
        // Écran choisi sur téléphone : le titre reçoit le focus et l'aperçu vient dans la vue.
        await page.locator('[data-modele-ecran="reservations:reservation-validation"]').click();
        await page.waitForFunction(() => document.activeElement?.hasAttribute('data-titre-ecran'));
        await page.waitForFunction(() => document.querySelector('[data-modele-apercu]') && !document.querySelector('[data-apercu-chargement]'), null, { timeout: 15000 });
        await page.waitForTimeout(100);
        // Dans la moitié haute de la fenêtre.
        const haut = await page.evaluate(() => document.querySelector('[data-titre-ecran]').getBoundingClientRect().top);
        assert.ok(haut > -2 && haut < 422, `titre de l'écran choisi à ${haut} px du haut de la fenêtre`);
      }
      if (v === 'cycles') {
        assert.ok(defilantes.some((z) => /^Tableau : (Cycle de vie d'une réservation, )?Transitions/.test(z.nom)), `tableau des transitions atteignable : ${JSON.stringify(defilantes)}`);
        const zone = page.locator('[data-transitions] .wf-table-scroll');
        await zone.focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(() => document.querySelector('[data-transitions] .wf-table-scroll').scrollLeft > 0);
      }
    }
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('navigateur : recherche dans la barre du haut, anomalies filtrées et liées, vue d\'ensemble bornée', { skip: raison }, async (t) => {
  const { studio, dossier } = await ouvrir('navigateur-recherche', { wf: WF });
  const nav = await navigateur(t);
  if (!nav) { await studio.fermer(); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = [];
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    page.on('pageerror', (e) => problemes.push(e.message));
    await page.goto(studio.adresse);
    await page.locator('[data-tuile="objets"]').waitFor();
    // Vue d'ensemble bornée : trois noms par tuile au plus, en liens vers leur fiche.
    assert.deepEqual(await page.locator('[data-tuile="objets"] .studio-petit a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), ['#/modele/objets/reservations/TypeSalle', '#/modele/objets/reservations/Salle', '#/modele/objets/reservations/Reservation']);
    // « / » mène au champ de recherche ; les résultats, groupés par sorte, se parcourent aux flèches.
    await page.keyboard.press('/');
    assert.equal(await page.evaluate(() => document.activeElement?.closest('wf-input')?.hasAttribute('data-recherche')), true);
    assert.equal(await page.locator('wf-input[data-recherche] input').getAttribute('aria-keyshortcuts'), '/');
    await page.keyboard.type('salle');
    await page.locator('[data-recherche-statut]').waitFor();
    assert.match(await page.locator('[data-recherche-statut]').textContent(), /^\d+ résultats pour « salle »( : \d+ montrés)?$/);
    const groupes = await page.locator('[data-recherche-groupe]').evaluateAll((g) => g.map((x) => x.dataset.rechercheGroupe));
    assert.equal(groupes[0], 'entite');
    assert.ok(groupes.includes('ecran'));
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-resultat')), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-recherche-resultats]').isHidden(), true);
    assert.equal(await page.evaluate(() => document.activeElement?.closest('wf-input')?.hasAttribute('data-recherche')), true, 'Échap rend le focus au champ');
    // Entrée ouvre le résultat dont le libellé est le texte cherché ; le champ se vide, le focus va à la fiche.
    await page.locator('wf-input[data-recherche] input').fill('Planning des salles');
    await page.locator('[data-recherche-statut]').waitFor();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.hash === '#/modele/ecrans/reservations/valider-reservation/planning-salles');
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-titre-fiche'));
    assert.equal(await page.inputValue('wf-input[data-recherche] input'), '');
    assert.equal(await page.locator('[data-recherche-resultats]').isHidden(), true);
    // Une adresse qui ne désigne rien (élément renommé) le dit et renvoie à la recherche.
    await page.goto(`${studio.adresse}#/modele/objets/reservations/Inventee`);
    await page.locator('[data-introuvable]').waitFor();
    assert.match(await page.locator('[data-introuvable]').textContent(), /cherchez-le dans la barre du haut/);
    // La fiche demandée répond 404, que Chromium consigne : c'est la réponse attendue, pas une erreur de la page.
    const i404 = problemes.findIndex((m) => /status of 404/.test(m));
    if (i404 >= 0) problemes.splice(i404, 1);

    // Anomalies filtrées et liées : un projet rendu invalide.
    const { readFileSync, writeFileSync } = await import('node:fs');
    const f = join(dossier, 'modules/reservations/domain.json');
    const d = JSON.parse(readFileSync(f, 'utf8'));
    d.entities.Reservation.relations.salle.target = 'SalleInexistante';
    writeFileSync(f, JSON.stringify(d));
    await page.goto(`${studio.adresse}#/anomalies`);
    await page.locator('[data-anomalies] tbody tr').first().waitFor();
    const lien = page.locator('[data-anomalies] tbody a').first();
    const href = await lien.getAttribute('href');
    assert.match(href, /^#\/modele\//, 'l\'élément concerné mène à sa fiche');
    await page.locator('wf-select[data-filtre-anomalies="gravite"] select').selectOption({ label: 'Points d\'attention' });
    await page.waitForFunction(() => location.hash === '#/anomalies?gravite=avertissement');
    await page.locator('wf-select[data-filtre-anomalies="module"] select').selectOption({ label: 'Réservations' });
    await page.waitForFunction(() => location.hash === '#/anomalies?gravite=avertissement&module=reservations');
    await page.locator('wf-select[data-filtre-anomalies="fonctionnalite"]').waitFor();
    assert.match(await page.locator('[data-anomalies-compte]').textContent(), /retenues? par les filtres$/);
    await page.locator('a[href="#/anomalies"]', { hasText: 'Retirer les filtres' }).click();
    await page.waitForFunction(() => location.hash === '#/anomalies');
    await page.locator('[data-anomalies] tbody a').first().click();
    await page.waitForFunction((h) => location.hash === h, href);
    await page.locator('[data-modele-detail] [data-titre-fiche]').waitFor();
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
