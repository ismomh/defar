// Groupe « Modèle » du studio : vues de l'état seul (objets gérés, cycles de vie, écrans, droits) calculées par les
// mêmes fonctions que les vues d'une proposition ; élément visé par « Proposer un changement » (retrouvé dans le
// modèle, joint à la demande transmise au moteur) ; API du studio (index et fiches, GET /api/modele/apercu, POST
// /api/conversation avec un élément). Les parcours : clients/studio/e2e/.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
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
    assert.ok(v.ecrans.every((e) => e.nature === null && e.avant === undefined && e.composants.length === 0 && e.apres.includes('class="w-')));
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
    assert.ok(!/href=/.test(a.ecrans[0].rendu));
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

