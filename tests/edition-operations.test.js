// Opérations typées des écrans, workflows, règles, scénarios, données d'essai, personas, droits,
// notifications, menus et authentification (docs/edition.md) : chacune s'applique, refuse ce qui
// est incohérent avec un message pour l'analyste, laisse le projet valide et se résume en clair.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const base = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const M = 'reservations';
const doc = (espace, fichier) => espace.fichiers.get(fichier);
const LISTE = 'modules/reservations/features/gerer-salles/screens/salle-list.json';
const WORKFLOW = 'modules/reservations/features/reserver-salle/workflow.json';
const ROLES = 'modules/reservations/roles.json';

/** Propose les opérations : le projet reste valide, sans anomalie nouvelle ; rend les résumés. */
async function proposerValide(operations) {
  const p = await proposer(base, operations);
  assert.deepEqual(p.introduites, [], formaterAnomalies(p.introduites));
  return { ...p, resumes: p.changements.map((c) => c.resume) };
}
const refus = (operation, message) => assert.throws(() => appliquerOperations(base, [operation]), (e) => e instanceof ErreurEdition && message.test(e.message));

describe('écrans', () => {
  test('ajouterEcran crée l\'écran dans sa fonctionnalité', async () => {
    const { espace, resumes } = await proposerValide([{ op: 'ajouterEcran', module: M, fonctionnalite: 'gerer-salles', ecran: 'salle-fiche', titre: 'Fiche d\'une salle', entite: 'Salle',
      contenu: [{ heading: { title: 'Salle' } }, { field: { bind: 'nom' } }] }]);
    const e = doc(espace, 'modules/reservations/features/gerer-salles/screens/salle-fiche.json');
    assert.equal(e.id, 'salle-fiche');
    assert.equal(e.template, 'form');
    assert.equal(e.content.length, 2);
    assert.match(resumes.join('\n'), /écran « Fiche d'une salle »/);
    refus({ op: 'ajouterEcran', module: M, fonctionnalite: 'gerer-salles', ecran: 'salle-list', titre: 'X' }, /existe déjà/);
    refus({ op: 'ajouterEcran', module: M, fonctionnalite: 'inconnue', ecran: 'x', titre: 'X' }, /fonctionnalité « inconnue » n'existe pas/);
    refus({ op: 'ajouterEcran', module: M, fonctionnalite: 'gerer-salles', ecran: 'x', titre: 'X', contenu: [{ a: {}, b: {} }] }, /objet à une seule clé/);
  });

  test('ajouter, modifier, déplacer et retirer un composant au chemin donné', async () => {
    const { espace, resumes } = await proposerValide([
      { op: 'ajouterComposant', module: M, ecran: 'salle-list', parent: '/content/0', composant: { button: { content: 'Importer', operation: 'export' } } },
      { op: 'modifierComposant', module: M, ecran: 'salle-list', composant: '/content/1', changements: { paged: null, empty: 'Aucune salle' } },
      { op: 'deplacerComposant', module: M, ecran: 'salle-list', composant: '/content/0/heading/content/1', parent: '/content/0', position: 0 },
      { op: 'retirerComposant', module: M, ecran: 'salle-list', composant: '/content/0/heading/content/2' },
    ]);
    const ecran = doc(espace, LISTE);
    assert.deepEqual(ecran.content[0].heading.content.map((b) => b.button.content), ['Exporter', 'Ajouter une salle']);
    assert.equal(ecran.content[1].table.paged, undefined);
    assert.equal(ecran.content[1].table.empty, 'Aucune salle');
    assert.ok(resumes.some((r) => /Salles/.test(r)), resumes.join('\n'));
    refus({ op: 'retirerComposant', module: M, ecran: 'salle-list', composant: '/content/9' }, /aucun composant en « \/content\/9 »/);
    refus({ op: 'ajouterComposant', module: M, ecran: 'inconnu', composant: { text: {} } }, /l'écran « inconnu » n'existe pas/);
    refus({ op: 'deplacerComposant', module: M, ecran: 'salle-list', composant: '/content/0', parent: '/content/0' }, /à l'intérieur de lui-même/);
    refus({ op: 'modifierComposant', module: M, ecran: 'salle-list', composant: '/content/0', changements: { content: [] } }, /un par un/);
  });

  test('deux écrans de même titre se distinguent par leur identifiant dans les résumés', async () => {
    const { resumes } = await proposerValide([
      { op: 'ajouterEcran', module: M, fonctionnalite: 'gerer-salles', ecran: 'salle-archives', titre: 'Salles', gabarit: 'list', entite: 'Salle', contenu: [] },
    ]);
    assert.ok(resumes.some((r) => r.includes('« Salles » (salle-archives)')), resumes.join('\n'));
  });
});

describe('workflow', () => {
  test('ajouterEtat, ajouterTransition, modifierTransition, ajouterEtapeApprobation', async () => {
    const { espace, resumes } = await proposerValide([
      { op: 'ajouterEtat', module: M, fonctionnalite: 'reserver-salle', code: 'ARCHIVEE', label: 'Archivée', final: true },
      { op: 'ajouterTransition', module: M, fonctionnalite: 'reserver-salle', transition: { id: 'archiver', label: 'Archiver', from: 'VALIDEE', to: 'ARCHIVEE', roles: ['gestionnaire'] } },
      { op: 'modifierTransition', module: M, fonctionnalite: 'reserver-salle', transition: 'annuler', changements: { label: 'Annuler la réservation' } },
      { op: 'ajouterEtapeApprobation', module: M, fonctionnalite: 'reserver-salle', circuit: 'circuit-validation', etape: { label: 'Gestionnaire', approver: { role: 'gestionnaire' } } },
    ]);
    const w = doc(espace, WORKFLOW);
    assert.ok(w.final.includes('ARCHIVEE'));
    assert.equal(w.transitions.at(-1).id, 'archiver');
    assert.equal(w.transitions.find((t) => t.id === 'annuler').label, 'Annuler la réservation');
    assert.equal(w.approvals['circuit-validation'].steps.at(-1).label, 'Gestionnaire');
    assert.ok(doc(espace, 'modules/reservations/domain.json').enums.StatutReservation.values.some((v) => v.code === 'ARCHIVEE'));
    const tout = resumes.join('\n');
    assert.match(tout, /Ajout de la transition « Archiver »/);
    assert.match(tout, /s'appelle désormais « Annuler la réservation »/);
    refus({ op: 'ajouterTransition', module: M, fonctionnalite: 'reserver-salle', transition: { id: 'x', from: 'BROUILLON', to: 'PERDUE' } }, /« PERDUE » n'est pas un état/);
    refus({ op: 'ajouterTransition', module: M, fonctionnalite: 'reserver-salle', transition: { id: 'soumettre', to: 'SOUMISE' } }, /déjà une transition « soumettre »/);
    refus({ op: 'modifierTransition', module: M, fonctionnalite: 'reserver-salle', transition: 'inconnue', changements: {} }, /pas de transition « inconnue »/);
    refus({ op: 'ajouterEtat', module: M, fonctionnalite: 'gerer-salles', code: 'X' }, /n'a pas de workflow/);
    refus({ op: 'ajouterEtapeApprobation', module: M, fonctionnalite: 'reserver-salle', circuit: 'autre', etape: { approver: { role: 'gestionnaire' } } }, /n'existe pas .* nouveauCircuit/);
  });

  test('ajouterWorkflow sur une fonctionnalité sans workflow', () => {
    const { espace } = appliquerOperations(base, [
      { op: 'ajouterWorkflow', module: M, fonctionnalite: 'valider-reservation', entite: 'Reservation', attributEtat: 'statut', initial: 'BROUILLON', label: 'Second cycle', final: ['ANNULEE'] },
    ]);
    const w = doc(espace, 'modules/reservations/features/valider-reservation/workflow.json');
    assert.equal(w.type, 'workflow');
    assert.deepEqual(w.transitions, []);
    refus({ op: 'ajouterWorkflow', module: M, fonctionnalite: 'reserver-salle', entite: 'Reservation', attributEtat: 'statut', initial: 'BROUILLON' }, /a déjà un workflow/);
    refus({ op: 'ajouterWorkflow', module: M, fonctionnalite: 'gerer-salles', entite: 'Salle', attributEtat: 'nom', initial: 'X' }, /n'est pas une énumération/);
  });
});

describe('règles', () => {
  test('ajouterRegle et modifierRegle', async () => {
    const { espace, resumes } = await proposerValide([
      { op: 'ajouterRegle', module: M, fonctionnalite: 'gerer-salles', regle: 'capaciteRaisonnable', definition: { usage: 'validation', entity: 'Salle', label: 'Capacité raisonnable', expr: { '<=': [{ var: 'capacite' }, 500] }, message: 'Au plus 500 places' } },
      { op: 'modifierRegle', module: M, regle: 'capaciteMax', changements: { message: 'Trop de participants pour cette salle' } },
    ]);
    assert.ok(doc(espace, 'modules/reservations/features/gerer-salles/rules.json').rules.capaciteRaisonnable);
    assert.equal(doc(espace, 'modules/reservations/features/reserver-salle/rules.json').rules.capaciteMax.message, 'Trop de participants pour cette salle');
    assert.match(resumes.join('\n'), /Ajout de la règle « Capacité raisonnable » \(validation\)/);
    refus({ op: 'ajouterRegle', module: M, fonctionnalite: 'gerer-salles', regle: 'capaciteMax', definition: {} }, /existe déjà .* « reserver-salle »/);
    refus({ op: 'modifierRegle', module: M, regle: 'inconnue', changements: {} }, /n'existe pas/);
  });
});

describe('scénarios', () => {
  test('ajouterScenario et ajouterEtape', async () => {
    const { espace, resumes } = await proposerValide([
      { op: 'ajouterScenario', module: M, fonctionnalite: 'gerer-salles', scenario: { id: 'lecture-des-salles', label: 'Awa consulte les salles', steps: [{ as: 'awa', list: 'Salle' }] } },
      { op: 'ajouterEtape', module: M, scenario: 'lecture-des-salles', etape: { as: 'awa', create: 'Salle', with: { nom: 'Salle X' }, expect: { refused: 'forbidden' } } },
    ]);
    const s = doc(espace, 'modules/reservations/features/gerer-salles/scenarios.json').scenarios.at(-1);
    assert.equal(s.steps.length, 2);
    assert.match(resumes.join('\n'), /Ajout du scénario « Awa consulte les salles », 2 étapes/);
    refus({ op: 'ajouterScenario', module: M, fonctionnalite: 'gerer-salles', scenario: { id: 'x', label: 'x', steps: [] } }, /au moins une étape/);
    refus({ op: 'ajouterEtape', module: M, scenario: 'inconnu', etape: {} }, /le scénario « inconnu » n'existe pas/);
  });
});

describe('données d\'essai et personas', () => {
  test('ajouterEnregistrement dans un jeu existant, un nouveau jeu ou le jeu d\'essai', async () => {
    const { espace, resumes } = await proposerValide([
      { op: 'ajouterEnregistrement', module: M, jeu: 'salles', valeurs: { nom: 'Salle Baobab', type: 'REUNION', capacite: 8 } },
      { op: 'ajouterEnregistrement', entite: 'rh-socle:Agent', valeurs: { matricule: 'A010', nomComplet: 'Khady Sarr', structure: 'DG' } },
      { op: 'ajouterPersona', persona: 'khady', label: 'Khady Sarr, directrice adjointe', login: 'A010', roles: ['directeur'] },
      { op: 'modifierPersona', persona: 'awa', changements: { label: 'Awa Diop, agent des études' } },
    ]);
    assert.equal(doc(espace, 'modules/reservations/data/salles.json').rows.at(-1).nom, 'Salle Baobab');
    assert.deepEqual(doc(espace, 'trial.json').data, [{ entity: 'rh-socle:Agent', rows: [{ matricule: 'A010', nomComplet: 'Khady Sarr', structure: 'DG' }] }]);
    const tout = resumes.join('\n');
    assert.match(tout, /Ligne « Salle Baobab, REUNION » ajoutée des données d'essai « salles »/);
    assert.match(tout, /Données propres du jeu d'essai : 1 ligne ajoutée pour « Agent »/);
    assert.match(tout, /Ajout de la personne d'essai « Khady Sarr, directrice adjointe » \(connexion « A010 »\), rôles « directeur »/);
    assert.match(tout, /Modification de la personne d'essai « Awa Diop, agent des études »/);
    refus({ op: 'ajouterEnregistrement', module: M, jeu: 'nouveau', valeurs: {} }, /précisez l'entité/);
    refus({ op: 'ajouterEnregistrement', entite: 'Agent', valeurs: {} }, /qualifiée/);
    refus({ op: 'ajouterPersona', persona: 'awa', label: 'x', roles: [] }, /existe déjà/);
    refus({ op: 'ajouterPersona', persona: 'zoe', label: 'x', roles: ['stagiaire'] }, /n'est pas un rôle applicatif/);
  });

  test('un nouveau jeu de données de référence se résume comme tel', async () => {
    const { resumes } = await proposerValide([
      { op: 'ajouterEnregistrement', module: M, jeu: 'types-supplementaires', entite: 'TypeSalle', sorte: 'seed', valeurs: { code: 'AMPHI', libelle: 'Amphithéâtre' } },
    ]);
    assert.ok(resumes.includes('Ajout des données de référence « types-supplementaires » sur « Type de salle », 1 ligne.'), resumes.join('\n'));
  });
});

describe('droits d\'un rôle existant', () => {
  test('modifierDroits : accès, exceptions par attribut, filtre, retrait de la suppression', async () => {
    const { espace, resumes } = await proposerValide([
      { op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', acces: 'write', suppression: false, attributs: { capacite: 'read' } },
      { op: 'modifierDroits', module: M, role: 'demandeur', entite: 'Reservation', filtre: null },
    ]);
    const r = doc(espace, ROLES).roles;
    assert.deepEqual(r.directeur.entities.Salle, { access: 'write', attributes: { capacite: 'read' }, delete: false });
    assert.equal(r.demandeur.entities.Reservation, 'write', 'sans filtre, la forme courte suffit');
    assert.ok(resumes.includes('Droits du rôle « Directeur » sur « Salle » : lecture → lecture et écriture (création et modification, sans suppression), sauf Capacité : lecture.'), resumes.join('\n'));
    refus({ op: 'modifierDroits', module: M, role: 'inconnu', entite: 'Salle', acces: 'read' }, /le rôle « inconnu » n'existe pas/);
    refus({ op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', attributs: { surface: 'read' } }, /n'a pas d'attribut ni de relation « surface »/);
    refus({ op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', suppression: false }, /n'a de sens qu'avec l'accès write/);
  });
  test('modifierDroits : lecture du journal des modifications, valeurs tues', async () => {
    const suivre = { op: 'modifierEntite', module: M, entite: 'Salle', changements: { behaviors: { history: true } } };
    const { espace, resumes } = await proposerValide([
      suivre,
      { op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', modifications: true },
      { op: 'modifierAttribut', module: M, entite: 'Salle', attribut: 'capacite', changements: { historyValues: false } },
    ]);
    assert.equal(doc(espace, ROLES).roles.directeur.entities.Salle.history, true);
    assert.ok(resumes.some((r) => /lecture des modifications/.test(r)), resumes.join('\n'));
    assert.ok(resumes.some((r) => /au journal des modifications : avant et après → seulement qu'il a changé/.test(r)), resumes.join('\n'));
    assert.ok(resumes.some((r) => /trace des modifications/.test(r)), resumes.join('\n'));
    const retire = await proposerValide([suivre, { op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', modifications: true }, { op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', acces: 'none' }]);
    assert.equal(doc(retire.espace, ROLES).roles.directeur.entities.Salle, 'none', 'sans accès, plus de lecture du journal');
    refus({ op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', acces: 'none', modifications: true }, /n'a de sens qu'avec un accès à l'objet/);
    refus({ op: 'modifierDroits', module: M, role: 'directeur', entite: 'Salle', modifications: 'oui' }, /vaut true, false ou null/);
  });
});

describe('notifications, menus, authentification', () => {
  test('ajouterNotification, ajouterEntreeMenu, ajouterGroupeMenu, definirAuthentification', async () => {
    const { espace, resumes } = await proposerValide([
      { op: 'ajouterNotification', module: M, notification: 'reservation-annulee', definition: { label: 'Réservation annulée', entity: 'Reservation', subject: 'Réservation annulée : {{objet}}' } },
      { op: 'modifierTransition', module: M, fonctionnalite: 'reserver-salle', transition: 'annuler', changements: { onComplete: [{ notify: { to: { var: 'demandeur' }, template: 'reservation-annulee' } }] } },
      { op: 'ajouterEntreeMenu', module: M, fonctionnalite: 'gerer-salles', entree: { id: 'types-de-salle', label: 'Types de salle', screen: 'type-salle-list' } },
      { op: 'ajouterGroupeMenu', groupe: 'Référentiel', entrees: ['reservations:types-de-salle'] },
    ]);
    assert.ok(doc(espace, 'modules/reservations/notifications.json').notifications['reservation-annulee']);
    assert.equal(doc(espace, 'app.json').menu.at(-1).group, 'Référentiel');
    assert.match(resumes.join('\n'), /Ajout de l'entrée de menu « Types de salle »/);
    assert.match(resumes.join('\n'), /groupe du menu « Référentiel » ajouté \(entrées « reservations:types-de-salle »\)/);
    const { espace: auth } = appliquerOperations(base, [{ op: 'definirAuthentification', fournisseur: 'oidc', entite: 'rh-socle:Agent', login: 'matricule', email: 'email' }]);
    const resumeAuth = (await proposer(base, [{ op: 'definirAuthentification', fournisseur: 'oidc', entite: 'rh-socle:Agent', login: 'matricule' }])).changements.map((c) => c.resume).join('\n');
    assert.match(resumeAuth, /authentification : fournisseur « oidc », utilisateurs « rh-socle:Agent » \(connexion par « matricule »\)/);
    assert.deepEqual(doc(auth, 'app.json').auth, { provider: 'oidc', user: { entity: 'rh-socle:Agent', login: 'matricule', email: 'email' } });
    refus({ op: 'ajouterEntreeMenu', module: M, fonctionnalite: 'gerer-salles', entree: { id: 'x', label: 'X', screen: 'absent' } }, /l'écran « absent » n'existe pas/);
    refus({ op: 'ajouterGroupeMenu', groupe: 'Vide' }, /soit un module entier/);
    refus({ op: 'definirAuthentification', fournisseur: 'saml' }, /keycloak, oidc, ldap ou database/);
  });

  test('reglerCourriels : notice s\'écrit, full, le défaut, se retire ; la comparaison dit ce qui sort de l\'application', async () => {
    const { espace, resumes } = await proposerValide([{ op: 'reglerCourriels', contenu: 'notice' }]);
    assert.deepEqual(doc(espace, 'app.json').email, { content: 'notice' });
    assert.match(resumes.join('\n'), /les courriels ne citent plus aucune donnée de la demande/);
    const retour = await proposer(espace, [{ op: 'reglerCourriels', contenu: 'full' }]);
    assert.equal(doc(retour.espace, 'app.json').email, undefined);
    assert.match(retour.changements.map((c) => c.resume).join('\n'), /les courriels reprennent le texte des notifications/);
    refus({ op: 'reglerCourriels', contenu: 'rien' }, /full .* ou notice/);
  });
});

describe('renommage et données propres du jeu d\'essai', () => {
  test('renommer une entité locale met à jour les données propres de trial.json', () => {
    const { espace } = appliquerOperations(base, [
      { op: 'ajouterEnregistrement', entite: 'reservations:TypeSalle', valeurs: { code: 'AMPHI', libelle: 'Amphithéâtre' } },
      { op: 'renommer', genre: 'entite', module: M, ancien: 'TypeSalle', nouveau: 'CategorieSalle' },
      { op: 'renommer', genre: 'membre', module: M, entite: 'CategorieSalle', ancien: 'libelle', nouveau: 'intitule' },
    ]);
    assert.deepEqual(doc(espace, 'trial.json').data, [{ entity: 'reservations:CategorieSalle', rows: [{ code: 'AMPHI', intitule: 'Amphithéâtre' }] }]);
  });
});
