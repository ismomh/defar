// Résumés des changements (src/comparaison.js) et lieux lisibles (src/lieux.js) : ce que le studio
// montre à l'analyste doit parler du modèle (libellés), jamais de pointeurs JSON, sans tournures
// « attribut(s) » ni redites entre résumé et détail. Sur l'exemple de référence gestion-salles.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { decrireLieu, lecteurEspace, pluriel } from '../src/lieux.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const base = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
const M = 'reservations';
const WORKFLOW = 'modules/reservations/features/reserver-salle/workflow.json';
const ECRAN = 'modules/reservations/features/valider-reservation/screens/reservation-validation.json';
const REGLES = 'modules/reservations/features/reserver-salle/rules.json';
const CARTE = '/content/1/columns/content/1/card';

/** Résumés des changements produits par des opérations sur l'exemple. */
function changements(operations) {
  const { espace, journal } = appliquerOperations(base, operations);
  return comparer(base, espace, { journal });
}
const resumes = (operations) => changements(operations).map((c) => c.resume);

describe('pluriels', () => {
  test('vrais pluriels, sans « (s) »', () => {
    assert.equal(pluriel(1, 'changement'), '1 changement');
    assert.equal(pluriel(2, 'attribut'), '2 attributs');
    assert.equal(pluriel(0, 'étape'), '0 étape');
    assert.deepEqual(resumes([
      { op: 'ajouterEntite', module: M, entite: 'Motif', definition: { label: { singular: 'Motif', plural: 'Motifs' }, attributes: { code: { type: 'text' } } } },
      { op: 'ajouterEntite', module: M, entite: 'Lieu', definition: { label: { singular: 'Lieu', plural: 'Lieux' }, attributes: { code: { type: 'text' }, nom: { type: 'text' } } } },
    ]), [
      "Ajout de l'entité « Motif », 1 attribut.",
      "Ajout de l'entité « Lieu », 2 attributs.",
    ]);
  });

  test('aucun résumé ne contient « (s) »', () => {
    const tous = resumes([
      { op: 'ajouter', fichier: 'app.json', chemin: '/description', valeur: 'Réservation des salles' },
      { op: 'renommer', genre: 'membre', module: M, entite: 'Reservation', ancien: 'objet', nouveau: 'intitule' },
    ]);
    assert.ok(tous.every((r) => !r.includes('(s)')), tous.join('\n'));
    assert.match(tous[0], /^Renommage de l'attribut « objet » de « Réservation » en « intitule » \(\d+ références mises à jour\)\.$/);
    assert.ok(tous.includes('Modification du manifeste du projet : description « Réservation des salles » ajoutée.'), tous.join('\n'));
  });
});

describe('workflow', () => {
  test('transition modifiée : ce qu\'elle exige, qui peut la franchir, où elle mène', () => {
    assert.deepEqual(resumes([
      { op: 'ajouter', fichier: WORKFLOW, chemin: '/transitions/2/requires/-', valeur: 'participants' },
      { op: 'supprimer', fichier: WORKFLOW, chemin: '/transitions/2/requires/0' },
      { op: 'ajouter', fichier: WORKFLOW, chemin: '/transitions/0/roles/-', valeur: 'directeur' },
      { op: 'remplacer', fichier: WORKFLOW, chemin: '/transitions/3/to', valeur: 'REJETEE' },
      { op: 'remplacer', fichier: WORKFLOW, chemin: '/transitions/1/label', valeur: 'Approuver' },
    ]), [
      'La transition « Soumettre » est désormais permise au rôle « Directeur ».',
      'La transition « Valider » s\'appelle désormais « Approuver ».',
      'La transition « Rejeter » exige désormais « participants ».',
      'La transition « Rejeter » n\'exige plus « commentaire ».',
      'La transition « Annuler » mène désormais à « Rejetée » (au lieu de « Annulée »).',
    ]);
  });

  test('transition ajoutée, étape de circuit modifiée, propriété du cycle de vie', () => {
    const c = changements([
      { op: 'ajouter', fichier: WORKFLOW, chemin: '/transitions/-', valeur: { id: 'archiver', label: 'Archiver', from: ['VALIDEE', 'REJETEE'], to: 'ANNULEE', roles: ['gestionnaire'] } },
      { op: 'supprimer', fichier: WORKFLOW, chemin: '/approvals/circuit-validation/steps/0/timeout' },
      { op: 'ajouter', fichier: WORKFLOW, chemin: '/editableStates/-', valeur: 'SOUMISE' },
    ]);
    assert.deepEqual(c.map((x) => x.resume), [
      'Ajout de la transition « Archiver » au workflow « Cycle de vie d\'une réservation » (de « Validée » ou « Rejetée » vers « Annulée », permise au rôle « Gestionnaire des salles »).',
      'Étape « Chef de service » du circuit d\'approbation « Validation d\'une réservation » : délai retiré.',
      'Cycle de vie « Cycle de vie d\'une réservation » : états modifiables : ajout de « Soumise ».',
    ]);
    assert.deepEqual(c.map((x) => x.technique), [
      ['/transitions/4 ajouté'],
      ['/approvals/circuit-validation/steps/0/timeout retiré'],
      ['/editableStates/1 ajouté'],
    ]);
    assert.ok(c.every((x) => x.bloc === 'elements' && x.fichier === WORKFLOW && !x.details));
  });
});

describe('écrans', () => {
  test('composant ajouté : son type, son libellé ou celui de l\'attribut relié, et où', () => {
    const c = changements([
      { op: 'ajouter', fichier: ECRAN, chemin: `${CARTE}/content/-`, valeur: { field: { bind: 'debut', hint: 'Heure locale' } } },
      { op: 'ajouter', fichier: ECRAN, chemin: '/content/-', valeur: { card: { title: 'Décision', content: [] } } },
    ]);
    assert.deepEqual(c.map((x) => x.resume), [
      'Champ « Début » ajouté dans la carte « Détail » de l\'écran « Réservations à valider ».',
      'Carte « Décision » ajoutée dans l\'écran « Réservations à valider ».',
    ]);
    assert.deepEqual(c.map((x) => x.chemin), [`${CARTE}/content/4`, '/content/2']);
  });

  test('composant retiré, modifié ; propriété de l\'écran', () => {
    assert.deepEqual(resumes([
      { op: 'supprimer', fichier: ECRAN, chemin: `${CARTE}/slots/footer/0` },
      { op: 'remplacer', fichier: ECRAN, chemin: `${CARTE}/content/3/field/hint`, valeur: 'Toujours obligatoire' },
      { op: 'ajouter', fichier: ECRAN, chemin: `${CARTE}/content/0/field/roles`, valeur: ['gestionnaire'] },
      { op: 'remplacer', fichier: ECRAN, chemin: '/title', valeur: 'À valider' },
    ]), [
      'Écran « À valider » : titre : « Réservations à valider » → « À valider ».',
      'Champ « objet » modifié dans la carte « Détail » de l\'écran « À valider » (rôles autorisés « Gestionnaire des salles » ajoutés).',
      'Champ « commentaire » modifié dans la carte « Détail » de l\'écran « À valider » (indication : « Obligatoire en cas de rejet » → « Toujours obligatoire »).',
      'Bouton « Rejeter » retiré de la carte « Détail » de l\'écran « À valider ».',
    ]);
  });

  test('une insertion au milieu d\'une liste n\'est pas lue comme des modifications en cascade', () => {
    const c = changements([{ op: 'ajouter', fichier: ECRAN, chemin: `${CARTE}/content/0`, valeur: { field: { bind: 'participants' } } }]);
    assert.deepEqual(c.map((x) => x.resume), ['Champ « participants » ajouté dans la carte « Détail » de l\'écran « Réservations à valider ».']);
  });
});

describe('règles, événements, rôles, attributs', () => {
  test('ce qui change, en clair, sans pointeur ni redite', () => {
    const c = changements([
      { op: 'remplacer', fichier: REGLES, chemin: '/rules/capaciteMax/message', valeur: 'Trop de participants' },
      { op: 'remplacer', fichier: 'modules/reservations/events.json', chemin: '/events/ReservationValidee/version', valeur: 2 },
      { op: 'ajouter', fichier: 'modules/reservations/events.json', chemin: '/events/ReservationValidee/payload/duree', valeur: { type: 'decimal', from: 'duree' } },
      { op: 'remplacer', fichier: 'modules/reservations/roles.json', chemin: '/roles/gestionnaire/entities/Reservation', valeur: { access: 'write', filter: { rule: 'currentUser', field: 'demandeur' } } },
      { op: 'modifierAttribut', module: M, entite: 'Reservation', attribut: 'commentaire', changements: { help: 'Obligatoire si le motif est « autre »' } },
    ]);
    assert.deepEqual(c.map((x) => x.resume), [
      'Modification de l\'attribut « commentaire » de « Réservation » : aide « Obligatoire si le motif est « autre » » ajoutée.',
      'Modification de l\'événement « Réservation validée » : version : 1 → 2 ; champ « duree » ajouté à la charge utile.',
      'Modification de la règle « Capacité de la salle respectée » (condition) : message : « Le nombre de participants dépasse la capacité de la salle » → « Trop de participants ».',
      'Droits du rôle « Gestionnaire des salles » sur « Réservation » : filtre ajouté.',
    ]);
    assert.ok(c.every((x) => !x.details), 'le détail ne répète pas le résumé');
    assert.ok(c.every((x) => x.technique?.length));
  });

  test('résumés déterministes', () => {
    const ops = [
      { op: 'ajouter', fichier: ECRAN, chemin: `${CARTE}/content/-`, valeur: { field: { bind: 'fin' } } },
      { op: 'ajouter', fichier: WORKFLOW, chemin: '/transitions/2/requires/-', valeur: 'fin' },
    ];
    assert.deepEqual(changements(ops), changements(ops));
  });
});

describe('lieux lisibles', () => {
  const lire = lecteurEspace(base);
  test('fichier et pointeur traduits en termes du modèle', () => {
    assert.equal(decrireLieu('modules/reservations/domain.json', '/entities/Reservation/attributes/debut/type', lire), 'Entité « Réservation », attribut « Début »');
    assert.equal(decrireLieu('modules/reservations/domain.json', '/entities/Reservation/relations/salle', lire), 'Entité « Réservation », relation « salle »');
    assert.equal(decrireLieu(ECRAN, '', lire), 'Écran « Réservations à valider »');
    assert.equal(decrireLieu(ECRAN, `${CARTE}/content/1/row/content/0/field/bind`, lire), 'Écran « Réservations à valider », champ « Début »');
    assert.equal(decrireLieu(WORKFLOW, '/transitions/2/requires/0', lire), 'Cycle de vie « Cycle de vie d\'une réservation », transition « Rejeter »');
    assert.equal(decrireLieu('modules/reservations/roles.json', '/roles/directeur/entities/Salle', lire), 'Rôle « Directeur », droits sur « Salle »');
    assert.equal(decrireLieu(REGLES, '/rules/chefDuDemandeur/rule', lire), 'Règle « Chef de service du demandeur »');
    assert.equal(decrireLieu('modules/reservations/module.json', '/features/2', lire), 'Module « Réservations », fonctionnalité « Gérer les salles »');
    assert.equal(decrireLieu('app.json', '/modules/catalog', lire), 'Manifeste du projet');
  });

  test('sans document lisible, les noms techniques remplacent les libellés', () => {
    assert.equal(decrireLieu('modules/reservations/domain.json', '/entities/Reservation/attributes/motif'), 'Entité « Reservation », attribut « motif »');
    assert.equal(decrireLieu('../catalogue/rh-socle/module.json', '/name'), 'Fichier « ../catalogue/rh-socle/module.json »');
  });

  test('la console donne le lieu et le message, puis le fichier, le pointeur et le code', () => {
    const texte = formaterAnomalies([{ gravite: 'erreur', code: 'reference-inconnue', fichier: 'modules/reservations/domain.json', chemin: '/entities/Salle/display', message: 'attribut inconnu' }], { lire });
    assert.equal(texte, 'ERREUR  Entité « Salle », attribut d\'affichage\n  attribut inconnu\n  modules/reservations/domain.json /entities/Salle/display [reference-inconnue]');
  });
});

describe('cas variés : le résumé dit exactement ce qui a changé', () => {
  const ecran = base.fichiers.get(ECRAN);
  const wf = base.fichiers.get(WORKFLOW);
  const copie = (x) => structuredClone(x);
  const contenuCarte = () => copie(ecran.content[1].columns.content[1].card.content);

  test('suppression au milieu puis modification du suivant : pas d\'appariement trompeur', () => {
    assert.deepEqual(resumes([
      { op: 'supprimer', fichier: ECRAN, chemin: `${CARTE}/content/2` },
      { op: 'remplacer', fichier: ECRAN, chemin: `${CARTE}/content/2/field/hint`, valeur: 'Toujours' },
    ]), [
      'Champ « participants » retiré de la carte « Détail » de l\'écran « Réservations à valider ».',
      'Champ « commentaire » modifié dans la carte « Détail » de l\'écran « Réservations à valider » (indication : « Obligatoire en cas de rejet » → « Toujours »).',
    ]);
  });

  test('un champ remplacé par un autre est un retrait et un ajout', () => {
    assert.deepEqual(resumes([{ op: 'remplacer', fichier: ECRAN, chemin: `${CARTE}/content/0`, valeur: { field: { bind: 'fin' } } }]), [
      'Champ « objet » retiré de la carte « Détail » de l\'écran « Réservations à valider ».',
      'Champ « fin » ajouté dans la carte « Détail » de l\'écran « Réservations à valider ».',
    ]);
  });

  test('déplacements : dans la même carte, hors de la carte', () => {
    const interne = contenuCarte();
    interne.push(interne.shift());
    assert.deepEqual(resumes([{ op: 'remplacer', fichier: ECRAN, chemin: `${CARTE}/content`, valeur: interne }]),
      ['Champ « objet » déplacé au sein de la carte « Détail » de l\'écran « Réservations à valider ».']);
    const tout = copie(ecran.content);
    tout.push(tout[1].columns.content[1].card.content.shift());
    const c = changements([{ op: 'remplacer', fichier: ECRAN, chemin: '/content', valeur: tout }]);
    assert.deepEqual(c.map((x) => x.resume), ['Champ « objet » déplacé de la carte « Détail » vers le corps de l\'écran « Réservations à valider ».']);
    assert.deepEqual(c[0].technique, [`${CARTE}/content/0 retiré`, '/content/2 ajouté']);
  });

  test('composant retiré avec son contenu ; libellé modifié nommé par l\'ancien', () => {
    assert.deepEqual(resumes([
      { op: 'supprimer', fichier: ECRAN, chemin: `${CARTE}/content/1` },
      { op: 'remplacer', fichier: ECRAN, chemin: `${CARTE}/slots/footer/0/button/content`, valeur: 'Refuser' },
    ]), [
      'Ligne retirée de la carte « Détail » de l\'écran « Réservations à valider » (avec champ « Début » et champ « fin »).',
      'Bouton « Rejeter » modifié dans la carte « Détail » de l\'écran « Réservations à valider » (texte : « Rejeter » → « Refuser »).',
    ]);
  });

  test('colonnes d\'un tableau : ce qui entre et ce qui sort', () => {
    assert.deepEqual(resumes([{ op: 'ajouter', fichier: ECRAN, chemin: '/content/1/columns/content/0/table/bind/-', valeur: 'fin' }]),
      ['Tableau modifié dans l\'écran « Réservations à valider » (donnée affichée : ajout de « fin »).']);
  });

  test('libellés : pluriel d\'une entité, liste de valeurs et ses valeurs', () => {
    assert.deepEqual(resumes([
      { op: 'remplacer', fichier: 'modules/reservations/domain.json', chemin: '/entities/Salle/label/plural', valeur: 'Salles de réunion' },
      { op: 'remplacer', fichier: 'modules/reservations/domain.json', chemin: '/enums/StatutReservation/label', valeur: 'Statut' },
      { op: 'remplacer', fichier: 'modules/reservations/domain.json', chemin: '/enums/StatutReservation/values/0/label', valeur: 'En préparation' },
    ]), [
      'Modification de l\'entité « Salle » : libellé au pluriel : « Salles » → « Salles de réunion ».',
      'Modification de la liste « Statut » : libellé : « Statut d\'une réservation » → « Statut » ; valeur « Brouillon » modifiée (libellé : « Brouillon » → « En préparation »).',
    ]);
  });

  test('workflow : étape renommée, transitions réordonnées', () => {
    const transitions = copie(wf.transitions);
    transitions.push(transitions.shift());
    assert.deepEqual(resumes([
      { op: 'remplacer', fichier: WORKFLOW, chemin: '/approvals/circuit-validation/steps/0/label', valeur: 'Chef' },
      { op: 'remplacer', fichier: WORKFLOW, chemin: '/transitions', valeur: transitions },
    ]), [
      'Cycle de vie « Cycle de vie d\'une réservation » : ordre des transitions modifié (« Valider », « Rejeter », « Annuler » et « Soumettre »).',
      'L\'étape « Chef de service » du circuit d\'approbation « Validation d\'une réservation » s\'appelle désormais « Chef ».',
    ]);
  });

  test('renommage d\'un rôle : « du rôle », lieux lisibles', () => {
    const [c] = changements([{ op: 'renommer', genre: 'role', module: M, ancien: 'directeur', nouveau: 'direction' }]);
    assert.match(c.resume, /^Renommage du rôle « directeur » en « direction » \(\d+ références? mises? à jour\)\.$/);
    assert.ok(c.details.includes('Manifeste du projet, rôle de l\'application « Directeur »'), c.details.join('\n'));
  });

  test('tout changement a un détail technique', () => {
    const c = changements([
      { op: 'supprimer', fichier: 'modules/reservations/domain.json', chemin: '/entities/Reservation/attributes/commentaire' },
      { op: 'supprimer', fichier: 'modules/reservations/roles.json', chemin: '/roles/gestionnaire/features/0' },
    ]);
    assert.ok(c.length >= 2 && c.every((x) => x.technique?.length), JSON.stringify(c, null, 1));
    assert.ok(c.some((x) => x.technique.includes('/roles/gestionnaire/features/0 retiré')));
  });
});

// Capacités activables (docs/conception-capacites.md, section 9 ; chantier 15, étape 5) : tirées de la
// différence d'état du manifeste, quelle que soit l'opération.
describe('comparaison : capacités activées ou désactivées, quelle que soit l\'opération', () => {
  const salles = () => base;
  const changementsDe = (espace, operations) => {
    const { espace: apres, journal } = appliquerOperations(espace, operations);
    return comparer(espace, apres, { journal });
  };
  const manifeste = (changements) => changements.find((c) => c.fichier === 'app.json');

  test('activerCapacite : « capacité « Traitements planifiés » activée », capacités d\'exécution, exploitation et bon en détail', () => {
    const c = manifeste(changementsDe(salles(), [{ op: 'activerCapacite', capacite: 'planification', module: M, version: '^1.1' }]));
    assert.equal(c.resume, 'Modification du manifeste du projet : capacité « Traitements planifiés » activée.');
    assert.deepEqual(c.details, [
      'Capacité « Traitements planifiés » (planification), au besoin, du catalogue : Exécuter à heure fixe un traitement qui émet un événement.',
      'Capacités d\'exécution que son usage peut requérir de la cible : timers/1.',
      'Exploitation : Une seule instance exécute les échéances, ou un verrou partagé.',
      'Exploitation : L\'horloge des serveurs est à l\'heure : une échéance part à l\'heure dite, dans le fuseau de l\'application.',
      'Le bon de livraison la reprend dans « Capacités du projet » (état, usages, capacités d\'exécution, et ces phrases d\'exploitation dès qu\'elle est utilisée).',
    ]);
    assert.ok(c.technique.includes('/modules/catalog/2 ajouté'));
  });

  test('ajouterDependance vers une capacité : la même phrase', () => {
    const c = manifeste(changementsDe(salles(), [{ op: 'ajouterDependance', module: M, dependance: 'planification', version: '^1.1', utilise: ['elementTypes.job'] }]));
    assert.equal(c.resume, 'Modification du manifeste du projet : capacité « Traitements planifiés » activée.');
  });

  test('desactiverCapacite du noyau : « désactivée », routes gardées et « Hors du champ » en détail', () => {
    const c = manifeste(changementsDe(salles(), [{ op: 'desactiverCapacite', capacite: 'notifications' }]));
    assert.equal(c.resume, 'Modification du manifeste du projet : capacité « Notifications » désactivée.');
    assert.deepEqual(c.details, [
      'Capacité « Notifications » (notifications) désactivée : interdite dans le modèle ; l\'application fabriquée garde ses routes (GET /api/notifications ; GET /api/notifications/count ; POST /api/notifications/{id}/read ; la page des notifications du client).',
      'Le bon de livraison la dit désactivée dans « Capacités du projet » et l\'ajoute à « Hors du champ » : ces routes restent servies, désactiver interdit la capacité dans le modèle sans la retirer de l\'application (décision 9).',
    ]);
  });

  test('desactiverCapacite du catalogue : « désactivée » ; la dépendance retirée est dite au descripteur du module', () => {
    const tous = changementsDe(salles(), [{ op: 'desactiverCapacite', capacite: 'business-lifecycle' }]);
    assert.equal(manifeste(tous).resume, 'Modification du manifeste du projet : capacité « Cycle de vie et approbations » désactivée.');
    assert.ok(tous.some((c) => c.resume === 'Modification de la fiche du module « Réservations » : dépendances modifiées.'), JSON.stringify(tous.map((c) => c.resume)));
  });

  test('capacité activée et autre changement des modules : la version se dit à part, « modules modifiés » pour le reste ; seule la version : pas de capacité', () => {
    // Réécrit à l'étape 4 du chantier 13 : une version changée se dit par module (opération modifierVersionCatalogue).
    const c = manifeste(changementsDe(salles(), [
      { op: 'activerCapacite', capacite: 'planification', version: '^1.1' },
      { op: 'remplacer', fichier: 'app.json', chemin: '/modules/catalog/0/version', valeur: '^1.5' },
    ]));
    assert.equal(c.resume, 'Modification du manifeste du projet : capacité « Traitements planifiés » activée ; version du module du catalogue « rh-socle » : « ^1.4 » → « ^1.5 ».');
    const v = manifeste(changementsDe(salles(), [{ op: 'remplacer', fichier: 'app.json', chemin: '/modules/catalog/1/version', valeur: '^2.2' }]));
    assert.equal(v.resume, 'Modification du manifeste du projet : version du module du catalogue « business-lifecycle » : « ^2.0 » → « ^2.2 ».');
    assert.equal(v.details, undefined);
    const autre = manifeste(changementsDe(salles(), [
      { op: 'remplacer', fichier: 'app.json', chemin: '/modules/catalog/1/version', valeur: '^2.2' },
      { op: 'ajouter', fichier: 'app.json', chemin: '/modules/local/-', valeur: 'autre' },
    ]));
    assert.equal(autre.resume, 'Modification du manifeste du projet : version du module du catalogue « business-lifecycle » : « ^2.0 » → « ^2.2 » ; modules modifiés.');
  });

  test('lieu : une activation nomme sa capacité', () => {
    assert.equal(decrireLieu('app.json', '/activations/files'), 'Manifeste du projet, capacité « Fichiers »');
    assert.equal(decrireLieu('app.json', '/activations'), 'Manifeste du projet, activations des capacités');
    assert.equal(decrireLieu('app.json', '/modules/catalog/1', lecteurEspace(base)), 'Manifeste du projet, module du catalogue « business-lifecycle »');
  });

  test('activation écrite sans changer l\'état (états comparés directement) : dite telle quelle', () => {
    const e = salles();
    const apres = { ...e, fichiers: new Map(e.fichiers) };
    apres.fichiers.set('app.json', { ...e.fichiers.get('app.json'), activations: { aggregates: true } });
    const c = manifeste(comparer(e, apres));
    assert.equal(c.resume, 'Modification du manifeste du projet : activation de la capacité « Agrégats » écrite (true), sans changement : activée.');
    assert.equal(manifeste(comparer(apres, e)).resume, 'Modification du manifeste du projet : activation de la capacité « Agrégats » retirée, sans changement : activée par son niveau.');
  });

  test('une capacité activée puis désactivée dans la même proposition : aucun changement', () => {
    assert.deepEqual(changementsDe(salles(), [{ op: 'desactiverCapacite', capacite: 'aggregates' }, { op: 'activerCapacite', capacite: 'aggregates' }]), []);
  });
});

test('déplacement d\'un composant vers son voisin : le résumé nomme le composant déplacé par l\'opération, par son libellé (relecture de l\'étape 9)', () => {
  const base = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
  const P = '/content/1/columns/content/0/card/content/2';
  const ecran = { module: 'reservations', ecran: 'salle-detail' };
  const { espace } = appliquerOperations(base, [{ op: 'modifierComposant', ...ecran, composant: P, changements: { label: 'Nombre de places' } }]);
  const noeud = espace.fichiers.get('modules/reservations/features/gerer-salles/screens/salle-detail.json').content[1].columns.content[0].card.content[2];
  // Monter : le champ « Nombre de places » échange sa place avec « type » ; c'est lui qui est nommé.
  const monter = appliquerOperations(espace, [{ op: 'deplacerComposant', ...ecran, composant: P, attendu: noeud, parent: '/content/1/columns/content/0', position: 1 }]);
  assert.deepEqual(comparer(espace, monter.espace, { journal: monter.journal }).map((c) => c.resume), ['Champ « Nombre de places » déplacé au sein de la carte « Identité » de l\'écran « Salle ».']);
  // Descendre « type » : c'est « type » qui est nommé.
  const T = '/content/1/columns/content/0/card/content/1';
  const typeNoeud = espace.fichiers.get('modules/reservations/features/gerer-salles/screens/salle-detail.json').content[1].columns.content[0].card.content[1];
  const descendre = appliquerOperations(espace, [{ op: 'deplacerComposant', ...ecran, composant: T, attendu: typeNoeud, parent: '/content/1/columns/content/0', position: 2 }]);
  assert.match(comparer(espace, descendre.espace, { journal: descendre.journal })[0].resume, /^Champ « type » déplacé au sein/);
  // Descendre « Nombre de places » d'un cran (dernière place) : lui.
  const bas = appliquerOperations(espace, [{ op: 'deplacerComposant', ...ecran, composant: P, attendu: noeud, parent: '/content/1/columns/content/0', position: 3 }]);
  assert.match(comparer(espace, bas.espace, { journal: bas.journal })[0].resume, /^Champ « Nombre de places » déplacé au sein/);
});
