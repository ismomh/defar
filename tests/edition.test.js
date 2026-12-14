// Bibliothèque d'édition et de comparaison : espace de travail, opérations typées, renommage,
// propositions et résumés des changements, sur l'exemple de référence gestion-salles.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, clonerEspace, validerEspace, ecrireEspace, fichiersRetires } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { correspondances, sorteDeFichier, reecrireElement } from '../src/references.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const EXEMPLE = join(racine, 'examples/gestion-salles');
const CATALOGUE = join(racine, 'examples/catalogue');
const base = ouvrirEspace(EXEMPLE, { catalogue: CATALOGUE });

const DOMAINE = 'modules/reservations/domain.json';
const WORKFLOW = 'modules/reservations/features/reserver-salle/workflow.json';
const ROLES = 'modules/reservations/roles.json';
const doc = (espace, fichier) => espace.fichiers.get(fichier);
const M = 'reservations';

describe('espace de travail', () => {
  test('charge les fichiers du projet et les valide en mémoire', async () => {
    assert.ok(base.fichiers.has('app.json') && base.fichiers.has(DOMAINE) && base.fichiers.has(WORKFLOW));
    const r = await validerEspace(base);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('une modification en mémoire est vue par le validateur, sans toucher au disque', async () => {
    const e = clonerEspace(base);
    doc(e, DOMAINE).entities.Salle.display = 'intitule';
    const r = await validerEspace(e);
    assert.deepEqual(r.anomalies.map((a) => [a.code, a.chemin]), [['reference-inconnue', '/entities/Salle/display']]);
    assert.equal(doc(base, DOMAINE).entities.Salle.display, 'nom');
  });

  test('écrit les fichiers modifiés et ne supprime que ceux que l\'écriture nomme (conception-edition-directe.md, section 11)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'defar-espace-'));
    try {
      cpSync(EXEMPLE, join(tmp, 'projet'), { recursive: true });
      const e = ouvrirEspace(join(tmp, 'projet'), { catalogue: CATALOGUE });
      const { espace } = appliquerOperations(e, [
        { op: 'renommer', genre: 'entite', module: M, ancien: 'Salle', nouveau: 'Local' },
        { op: 'supprimer', fichier: 'modules/reservations/features/gerer-salles/scenarios.json', chemin: '' },
      ]);
      const retire = 'modules/reservations/features/gerer-salles/scenarios.json';
      assert.deepEqual(fichiersRetires(e, espace), [retire]);
      // Un fichier créé sur le disque par un autre écrivain, inconnu de l'espace : jamais supprimé.
      const autre = 'modules/reservations/features/gerer-salles/autre.json';
      writeFileSync(join(tmp, 'projet', autre), '{}\n');
      const { ecrits, supprimes } = ecrireEspace(espace, { supprimer: fichiersRetires(e, espace) });
      assert.ok(ecrits.includes(DOMAINE) && ecrits.includes(ROLES));
      assert.ok(!ecrits.includes('app.json'), 'un fichier inchangé n\'est pas réécrit');
      assert.deepEqual(supprimes, [retire]);
      assert.ok(!existsSync(join(tmp, 'projet', retire)));
      assert.ok(existsSync(join(tmp, 'projet', autre)), 'un fichier que l\'écriture ne nomme pas n\'est pas supprimé');
      // Sans liste de suppressions, rien n'est supprimé, même absent de l'espace ; aucun temporaire ni verrou ne reste.
      assert.deepEqual(ecrireEspace(espace), { ecrits: [], supprimes: [] });
      assert.ok(existsSync(join(tmp, 'projet', autre)));
      assert.deepEqual(readdirSync(join(tmp, 'projet', '.defar')), []);
      rmSync(join(tmp, 'projet', autre));
      assert.ok(JSON.parse(readFileSync(join(tmp, 'projet', DOMAINE), 'utf8')).entities.Local);
      const relu = await validerEspace(ouvrirEspace(join(tmp, 'projet'), { catalogue: CATALOGUE }));
      assert.equal(relu.valide, true, formaterAnomalies(relu.anomalies));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('motifs de références', () => {
  test('jokers *, ** et segments mémorisés', () => {
    const d = { a: { x: { b: 1 }, y: { b: 2 } }, c: [{ bind: 'n' }, { content: [{ bind: 'm' }] }] };
    assert.deepEqual(correspondances(d, '/a/{k}/b').map((r) => [r.valeur, r.captures.k]), [[1, 'x'], [2, 'y']]);
    assert.deepEqual(correspondances(d, '/c/**/bind').map((r) => r.valeur), ['n', 'm']);
  });
});

describe('renommage', () => {
  const cas = [
    { genre: 'entite', ancien: 'Salle', nouveau: 'Local' },
    { genre: 'entite', ancien: 'Reservation', nouveau: 'Demande' },
    { genre: 'membre', entite: 'Salle', ancien: 'capacite', nouveau: 'places' },
    { genre: 'membre', entite: 'Salle', ancien: 'nom', nouveau: 'intitule' },
    { genre: 'membre', entite: 'Reservation', ancien: 'demandeur', nouveau: 'auteur' },
    { genre: 'membre', entite: 'Reservation', ancien: 'salle', nouveau: 'lieu' },
    { genre: 'membre', entite: 'Reservation', ancien: 'statut', nouveau: 'etat' },
    { genre: 'membre', entite: 'Reservation', ancien: 'commentaire', nouveau: 'precisions' },
    { genre: 'role', ancien: 'gestionnaire', nouveau: 'responsable' },
    { genre: 'role', ancien: 'demandeur', nouveau: 'agent' },
    { genre: 'regle', ancien: 'capaciteMax', nouveau: 'capaciteRespectee' },
    { genre: 'regle', ancien: 'chefDuDemandeur', nouveau: 'chefDeService' },
  ];
  for (const c of cas) {
    const libelle = `${c.genre} ${c.entite ? `${c.entite}.` : ''}${c.ancien} → ${c.nouveau}`;
    test(`${libelle} : le projet reste valide, sans aucune anomalie`, async () => {
      const { espace, journal } = appliquerOperations(base, [{ op: 'renommer', module: M, ...c }]);
      assert.ok(journal[0].modifications.length > 0);
      const r = await validerEspace(espace);
      assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    });
  }

  test('suit les chemins à travers les relations (salle.nom, salle.capacite)', () => {
    const { espace } = appliquerOperations(base, [
      { op: 'renommer', genre: 'membre', module: M, entite: 'Salle', ancien: 'capacite', nouveau: 'places' },
      { op: 'renommer', genre: 'membre', module: M, entite: 'Salle', ancien: 'nom', nouveau: 'intitule' },
    ]);
    const regle = doc(espace, 'modules/reservations/features/reserver-salle/rules.json').rules.capaciteMax;
    assert.deepEqual(regle.expr, { '<=': [{ var: 'participants' }, { var: 'salle.places' }] });
    assert.equal(doc(espace, 'modules/reservations/events.json').events.ReservationValidee.payload.salle.from, 'salle.intitule');
    const colonnes = doc(espace, 'modules/reservations/features/valider-reservation/screens/reservation-validation.json').content[1].columns.content[0].table.bind;
    assert.deepEqual(colonnes, ['objet', 'salle.intitule', 'debut', 'demandeur.nomComplet']);
  });

  test('met à jour les références déclarées par un type d\'élément (workflow)', () => {
    const { espace } = appliquerOperations(base, [
      { op: 'renommer', genre: 'membre', module: M, entite: 'Reservation', ancien: 'demandeur', nouveau: 'auteur' },
      { op: 'renommer', genre: 'role', module: M, ancien: 'gestionnaire', nouveau: 'responsable' },
    ]);
    const wf = doc(espace, WORKFLOW);
    assert.deepEqual(wf.transitions[1].onComplete[0].notify.to, { var: 'auteur' });
    assert.deepEqual(wf.transitions[2].roles, ['responsable']);
    assert.deepEqual(doc(espace, 'app.json').roles['gestionnaire-salles'].includes, ['reservations:responsable', 'rh-socle:lecteur']);
  });

  test('garde la place de la clé renommée', () => {
    const { espace } = appliquerOperations(base, [{ op: 'renommer', genre: 'entite', module: M, ancien: 'Salle', nouveau: 'Local' }]);
    assert.deepEqual(Object.keys(doc(espace, DOMAINE).entities), ['TypeSalle', 'Local', 'Reservation']);
  });

  const refus = [
    [{ genre: 'entite', ancien: 'Salle', nouveau: 'Reservation' }, /existe déjà/],
    [{ genre: 'entite', ancien: 'Local', nouveau: 'Piece' }, /n'existe pas/],
    [{ genre: 'membre', entite: 'Salle', ancien: 'nom', nouveau: 'capacite' }, /a déjà un attribut/],
    [{ genre: 'role', ancien: 'gestionnaire', nouveau: 'directeur' }, /existe déjà/],
    [{ genre: 'regle', ancien: 'inconnue', nouveau: 'autre' }, /n'existe pas/],
    [{ genre: 'entite', module: 'rh-socle', ancien: 'Agent', nouveau: 'Employe' }, /n'est pas un module local/],
  ];
  for (const [cible, message] of refus) {
    test(`refuse : ${JSON.stringify(cible)}`, () => {
      assert.throws(() => appliquerOperations(base, [{ op: 'renommer', module: M, ...cible }]), (e) => e instanceof ErreurEdition && message.test(e.message));
    });
  }
});

describe('renommage : blocs de l\'exécution et références ajoutées (suivi-achats)', () => {
  const achats = ouvrirEspace(join(racine, 'examples/suivi-achats'), { catalogue: CATALOGUE });
  const A = 'modules/achats';
  const FA = (feature, fichier) => `${A}/features/${feature}/${fichier}`;

  /** Renomme, vérifie que le projet reste valide sans aucune anomalie et renvoie le nouvel espace. */
  async function renommerValide(espace, cible) {
    const { espace: nouvel, journal } = appliquerOperations(espace, [{ op: 'renommer', ...cible }]);
    assert.ok(journal[0].modifications.length > 0);
    const r = await validerEspace(nouvel);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    return nouvel;
  }

  test('le projet suivi-achats est valide avant renommage', async () => {
    const r = await validerEspace(achats);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('uses d\'un module qui dépend du module renommé (dependsOn)', async () => {
    const e = await renommerValide(achats, { genre: 'entite', module: 'achats', ancien: 'CategorieAchat', nouveau: 'Categorie' });
    assert.deepEqual(doc(e, 'modules/budget/module.json').dependsOn[0].uses, ['entities.DemandeAchat', 'entities.Categorie', 'events.DemandeApprouvee']);
  });

  test('chemins à travers un attribut de type reference (categorie.plafond)', async () => {
    const e = await renommerValide(achats, { genre: 'membre', module: 'achats', entite: 'CategorieAchat', ancien: 'plafond', nouveau: 'montantMaximal' });
    assert.match(JSON.stringify(doc(e, FA('demander-achat', 'rules.json')).rules.plafondCategorie.expr), /"categorie\.montantMaximal"/);
    assert.doesNotMatch(JSON.stringify(doc(e, FA('demander-achat', 'rules.json'))), /categorie\.plafond"/);
  });

  test('covers d\'un scénario : entities.<Entité>.attributes.<membre>', async () => {
    const e = await renommerValide(achats, { genre: 'membre', module: 'achats', entite: 'DemandeAchat', ancien: 'joursOuvresAvantBesoin', nouveau: 'delaiOuvre' });
    const covers = doc(e, FA('demander-achat', 'scenarios.json')).scenarios.flatMap((x) => x.covers ?? []);
    assert.ok(covers.includes('entities.DemandeAchat.attributes.delaiOuvre') && !covers.some((c) => c.includes('joursOuvresAvantBesoin')));
  });

  test('covers d\'un scénario : roles.<rôle>.<Entité> (filtre à implémenter)', async () => {
    const e = await renommerValide(achats, { genre: 'entite', module: 'achats', ancien: 'DemandeAchat', nouveau: 'Demande' });
    const covers = doc(e, FA('approuver-demandes', 'scenarios.json')).scenarios.flatMap((x) => x.covers ?? []);
    assert.ok(covers.includes('roles.responsable.Demande') && !covers.includes('roles.responsable.DemandeAchat'));
  });

  test('lignes d\'une composition dans un jeu de données et dans les valeurs saisies d\'un scénario', async () => {
    const e = await renommerValide(achats, { genre: 'membre', module: 'achats', entite: 'LigneDemande', ancien: 'quantite', nouveau: 'nombre' });
    const ligne = doc(e, `${A}/data/demandes.json`).rows[0].lignes[0];
    assert.ok('nombre' in ligne && !('quantite' in ligne));
    const saisies = doc(e, FA('demander-achat', 'scenarios.json')).scenarios[1].steps[0].with.lignes;
    assert.ok(saisies.every((l) => 'nombre' in l && !('quantite' in l)));
  });

  test('given d\'un scénario : lignes d\'une composition', async () => {
    const e = clonerEspace(achats);
    doc(e, FA('approuver-demandes', 'scenarios.json')).scenarios[0].given = [{
      entity: 'DemandeAchat',
      rows: [{ _ref: 'demande-test', objet: 'Test', categorie: 'INFO', dateBesoin: '2027-02-01', lignes: [{ designation: 'Câble', quantite: 2, unite: 'U', prixUnitaire: 1000 }] }],
    }];
    const { espace } = appliquerOperations(e, [{ op: 'renommer', genre: 'membre', module: 'achats', entite: 'LigneDemande', ancien: 'quantite', nouveau: 'nombre' }]);
    assert.deepEqual(Object.keys(doc(espace, FA('approuver-demandes', 'scenarios.json')).scenarios[0].given[0].rows[0].lignes[0]), ['designation', 'nombre', 'unite', 'prixUnitaire']);
  });

  test('écran : bind et sort d\'un tableau qui affiche une relation', async () => {
    const e = await renommerValide(achats, { genre: 'membre', module: 'achats', entite: 'Reception', ancien: 'dateReception', nouveau: 'recueLe' });
    const table = doc(e, FA('demander-achat', 'screens/demande-detail.json')).content[4].tabs.content[2].tab.content[1].table;
    assert.deepEqual([table.bind[1], table.sort[0]], ['recueLe', '-recueLe']);
  });

  test('écran : bind, sort, search et filters d\'un composant qui déclare son entité', async () => {
    const e = await renommerValide(achats, { genre: 'membre', module: 'budget', entite: 'LigneBudgetaire', ancien: 'code', nouveau: 'numero' });
    const table = doc(e, 'modules/budget/features/suivre-budget/screens/budget-tableau-de-bord.json').content[2].card.content[0].table;
    assert.equal(table.bind[0], 'numero');
    assert.ok(table.sort.includes('numero') && table.search.includes('numero'));
  });

  test('provenance.json des parties à implémenter (clés module:élément)', () => {
    const e = clonerEspace(base);
    const PROVENANCE = 'modules/reservations/implementations/reference/provenance.json';
    e.fichiers.set(PROVENANCE, {
      'reservations:rules.pasDeChevauchement': { auteur: 'agent de code', date: '2026-12-04' },
      'reservations:subscriptions.liberer-salles-agent-parti': { auteur: 'agent de code', date: '2026-12-04' },
    });
    const { espace, journal } = appliquerOperations(e, [{ op: 'renommer', genre: 'regle', module: M, ancien: 'pasDeChevauchement', nouveau: 'sansChevauchement' }]);
    assert.deepEqual(Object.keys(doc(espace, PROVENANCE)), ['reservations:rules.sansChevauchement', 'reservations:subscriptions.liberer-salles-agent-parti']);
    assert.ok(journal[0].modifications.some((m) => m.fichier === PROVENANCE));
  });

  test('sorte des fichiers de l\'exécution', () => {
    assert.deepEqual(
      ['trial.json', 'modules/a/data/x.json', 'modules/a/notifications.json', 'modules/a/features/f/scenarios.json', 'modules/a/implementations/reference/provenance.json', 'modules/a/implementations/reference/rules.x.js']
        .map((f) => sorteDeFichier(f).sorte),
      ['trial', 'data', 'notifications', 'scenarios', 'provenance', null],
    );
  });

  test('chaque élément renommable de suivi-achats se renomme sans laisser d\'anomalie', async () => {
    const operations = [];
    for (const [fichier, d] of achats.fichiers) {
      const m = /^modules\/([^/]+)\/(domain|roles)\.json$/.exec(fichier);
      if (m?.[2] === 'domain') {
        for (const [entite, def] of Object.entries(d.entities)) {
          operations.push({ genre: 'entite', module: m[1], ancien: entite, nouveau: `${entite}Bis` });
          for (const membre of [...Object.keys(def.attributes ?? {}), ...Object.keys(def.relations ?? {})]) {
            operations.push({ genre: 'membre', module: m[1], entite, ancien: membre, nouveau: `${membre}Bis` });
          }
        }
      } else if (m?.[2] === 'roles') {
        for (const role of Object.keys(d.roles)) operations.push({ genre: 'role', module: m[1], ancien: role, nouveau: `${role}-bis` });
      } else if (fichier.endsWith('/rules.json')) {
        for (const regle of Object.keys(d.rules)) operations.push({ genre: 'regle', module: fichier.split('/')[1], ancien: regle, nouveau: `${regle}Bis` });
      }
    }
    assert.ok(operations.length > 100);
    const echecs = [];
    for (const op of operations) {
      const { espace } = appliquerOperations(achats, [{ op: 'renommer', ...op }]);
      const r = await validerEspace(espace);
      if (r.anomalies.length) echecs.push(`${JSON.stringify(op)}\n${formaterAnomalies(r.anomalies)}`);
    }
    assert.deepEqual(echecs, []);
  });

  test('chemins d\'éléments réécrits', () => {
    const membre = { genre: 'membre', entite: 'Salle', ancien: 'nom', nouveau: 'intitule' };
    assert.equal(reecrireElement('entities.Salle.attributes.nom', membre), 'entities.Salle.attributes.intitule');
    assert.equal(reecrireElement('entities.Salle.nom', membre), 'entities.Salle.intitule');
    assert.equal(reecrireElement('entities.Salle.attributes', membre), null);
    assert.equal(reecrireElement('entities.Reservation.attributes.nom', membre), null);
    assert.equal(reecrireElement('roles.gestionnaire.Salle', { genre: 'entite', ancien: 'Salle', nouveau: 'Local' }), 'roles.gestionnaire.Local');
  });
});

describe('opérations', () => {
  test('tout ou rien : une opération impossible n\'applique rien et donne son indice', () => {
    const avant = JSON.stringify(doc(base, DOMAINE));
    assert.throws(
      () => appliquerOperations(base, [
        { op: 'ajouterAttribut', module: M, entite: 'Salle', attribut: 'etage', definition: { type: 'integer' } },
        { op: 'ajouterAttribut', module: M, entite: 'Salle', attribut: 'etage', definition: { type: 'integer' } },
      ]),
      (e) => e instanceof ErreurEdition && e.indice === 1 && /a déjà un attribut/.test(e.message),
    );
    assert.equal(JSON.stringify(doc(base, DOMAINE)), avant);
  });

  test('opération inconnue', () => {
    assert.throws(() => appliquerOperations(base, [{ op: 'repeindre' }]), /opération inconnue/);
  });

  test('opérations typées du domaine et des rôles', () => {
    const { espace } = appliquerOperations(base, [
      { op: 'ajouterAttribut', module: M, entite: 'Salle', attribut: 'etage', definition: { type: 'integer', min: 0 } },
      { op: 'modifierAttribut', module: M, entite: 'Salle', attribut: 'etage', changements: { required: true, min: null } },
      { op: 'ajouterRelation', module: M, entite: 'Salle', relation: 'responsable', definition: { kind: 'manyToOne', target: 'rh-socle:Agent' } },
      { op: 'ajouterValeurEnumeration', module: M, enumeration: 'StatutReservation', code: 'REPORTEE', label: 'Reportée' },
      { op: 'accorderFonctionnalite', module: M, role: 'demandeur', fonctionnalite: 'gerer-salles' },
      { op: 'retirerFonctionnalite', module: M, role: 'demandeur', fonctionnalite: 'reserver-salle' },
      { op: 'supprimerAttribut', module: M, entite: 'Salle', attribut: 'photo' },
    ]);
    const salle = doc(espace, DOMAINE).entities.Salle;
    assert.deepEqual(salle.attributes.etage, { type: 'integer', required: true });
    assert.equal(salle.relations.responsable.target, 'rh-socle:Agent');
    assert.ok(!salle.attributes.photo);
    assert.deepEqual(doc(espace, DOMAINE).enums.StatutReservation.values.at(-1), { code: 'REPORTEE', label: 'Reportée' });
    assert.deepEqual(doc(espace, ROLES).roles.demandeur.features, ['gerer-salles']);
  });

  test('opérations génériques par pointeur JSON', () => {
    const { espace } = appliquerOperations(base, [
      { op: 'ajouter', fichier: WORKFLOW, chemin: '/transitions/2/requires/-', valeur: 'participants' },
      { op: 'remplacer', fichier: WORKFLOW, chemin: '/label', valeur: 'Cycle de vie' },
      { op: 'supprimer', fichier: WORKFLOW, chemin: '/approvals/circuit-validation/steps/0/timeout' },
    ]);
    const wf = doc(espace, WORKFLOW);
    assert.deepEqual(wf.transitions[2].requires, ['commentaire', 'participants']);
    assert.equal(wf.label, 'Cycle de vie');
    assert.ok(!('timeout' in wf.approvals['circuit-validation'].steps[0]));
    assert.throws(() => appliquerOperations(base, [{ op: 'remplacer', fichier: WORKFLOW, chemin: '/inexistant', valeur: 1 }]), /n'existe pas/);
  });
});

describe('propositions', () => {
  test('scénario « motif de rejet » de docs/studio.md', async () => {
    const p = await proposer(base, [
      { op: 'ajouterEntite', module: M, entite: 'MotifRejet', definition: { label: { singular: 'Motif de rejet', plural: 'Motifs de rejet' }, display: 'libelle', referenceList: true, attributes: { code: { type: 'text', required: true, unique: true }, libelle: { type: 'text', required: true } } } },
      { op: 'ajouterAttribut', module: M, entite: 'Reservation', attribut: 'motifRejet', definition: { type: 'reference', reference: 'MotifRejet', label: 'motif de rejet' } },
      { op: 'ajouter', fichier: WORKFLOW, chemin: '/transitions/2/requires/-', valeur: 'motifRejet' },
      { op: 'ajouter', fichier: 'modules/reservations/features/valider-reservation/screens/reservation-validation.json', chemin: '/content/1/columns/content/1/card/content/-', valeur: { field: { bind: 'motifRejet' } } },
    ]);
    assert.equal(p.valide, true, formaterAnomalies(p.anomalies));
    assert.deepEqual(p.introduites, []);
    assert.deepEqual(p.changements.map((c) => c.resume), [
      "Ajout de l'entité « Motif de rejet », liste de référence, 2 attributs.",
      "Ajout de l'attribut « motif de rejet » à « Réservation » : liste de référence « Motif de rejet ».",
      'La transition « Rejeter » exige désormais « motif de rejet ».',
      "Champ « motif de rejet » ajouté dans la carte « Détail » de l'écran « Réservations à valider ».",
    ]);
    // Le pointeur reste disponible, comme détail technique, mais n'est jamais le résumé.
    assert.deepEqual(p.changements.slice(2).map((c) => c.technique), [['/transitions/2/requires/1 ajouté'], ['/content/1/columns/content/1/card/content/4 ajouté']]);
    assert.ok(p.changements.every((c) => !c.resume.includes('/')), 'aucun pointeur dans les résumés');
    assert.equal(doc(base, DOMAINE).entities.MotifRejet, undefined, 'l\'espace d\'origine n\'est pas modifié');
  });

  test('anomalies introduites et corrigées', async () => {
    const casse = await proposer(base, [{ op: 'supprimerAttribut', module: M, entite: 'Salle', attribut: 'capacite' }]);
    assert.equal(casse.valide, false, 'la règle capaciteMax lit salle.capacite');
    assert.ok(casse.introduites.some((a) => a.code === 'reference-inconnue' && a.fichier.endsWith('rules.json')), formaterAnomalies(casse.introduites));
    const espaceCasse = casse.espace;
    const repare = await proposer(espaceCasse, [{ op: 'ajouterAttribut', module: M, entite: 'Salle', attribut: 'capacite', definition: { type: 'integer', required: true, min: 1 } }]);
    assert.deepEqual(repare.introduites, []);
    assert.ok(repare.corrigees.length > 0);
    assert.deepEqual(repare.anomalies, []);
  });
});

describe('comparaison', () => {
  test('un renommage est un seul changement, avec le nombre de références', () => {
    const { espace, journal } = appliquerOperations(base, [{ op: 'renommer', genre: 'membre', module: M, entite: 'Reservation', ancien: 'salle', nouveau: 'lieu' }]);
    const changements = comparer(base, espace, { journal });
    assert.equal(changements.length, 1);
    assert.match(changements[0].resume, /^Renommage de la relation « salle » de « Réservation » en « lieu » \(\d+ références mises à jour\)\.$/);
    // Les références mises à jour sont dites en termes du modèle ; fichiers et pointeurs restent en détail technique.
    assert.ok(changements[0].details.includes("Écran « Réservations à valider », tableau"), changements[0].details.join('\n'));
    assert.ok(changements[0].details.every((d) => !d.includes('/')));
    assert.equal(changements[0].technique.length, Number(/\((\d+) références/.exec(changements[0].resume)[1]));
  });

  test('modifications d\'attribut, droits, accès et listes en clair', () => {
    const { espace } = appliquerOperations(base, [
      { op: 'modifierAttribut', module: M, entite: 'Reservation', attribut: 'objet', changements: { maxLength: 250, unique: true } },
      { op: 'modifierAttribut', module: M, entite: 'Reservation', attribut: 'participants', changements: { required: true } },
      { op: 'remplacer', fichier: ROLES, chemin: '/roles/directeur/entities/Salle', valeur: 'write' },
      { op: 'accorderFonctionnalite', module: M, role: 'directeur', fonctionnalite: 'reserver-salle' },
      { op: 'ajouterValeurEnumeration', module: M, enumeration: 'StatutReservation', code: 'REPORTEE', label: 'Reportée' },
    ]);
    assert.deepEqual(comparer(base, espace).map((c) => c.resume), [
      "Modification de l'attribut « objet » de « Réservation » : longueur maximale : 200 → 250 ; devient unique.",
      "Modification de l'attribut « participants » de « Réservation » : devient obligatoire.",
      'Modification de la liste « Statut d\'une réservation » : valeur « Reportée » ajoutée.',
      'Le rôle « Directeur » a désormais accès à « Réserver une salle ».',
      'Droits du rôle « Directeur » sur « Salle » : lecture → lecture et écriture (création, modification et suppression).',
    ]);
  });

  test('aucun changement entre deux espaces identiques', () => {
    assert.deepEqual(comparer(base, clonerEspace(base)), []);
  });
});

describe('création depuis rien', () => {
  const vide = () => ({ dossier: join(racine, 'inexistant'), catalogue: CATALOGUE, fichiers: new Map() });

  test('application, module, dépendance, fonctionnalité, rôles et export donnent un projet valide', async () => {
    const { espace } = appliquerOperations(vide(), [
      { op: 'creerApplication', nom: 'essai', label: 'Essai', fuseau: 'Africa/Dakar', devise: 'XOF' },
      { op: 'ajouterModule', module: 'noyau', label: 'Noyau' },
      { op: 'ajouterDependance', module: 'noyau', dependance: 'rh-socle', version: '^1.4', utilise: ['entities.Agent'] },
      { op: 'ajouterDependance', module: 'noyau', dependance: 'rh-socle', utilise: ['rules.managerOf'] },
      { op: 'ajouterFonctionnalite', module: 'noyau', fonctionnalite: 'consulter', label: 'Consulter' },
      { op: 'ajouterRole', module: 'noyau', role: 'lecteur', label: 'Lecteur', fonctionnalites: ['consulter'] },
      { op: 'exporter', module: 'noyau', genre: 'role', element: 'lecteur' },
      { op: 'ajouterRoleApplication', role: 'agent', label: 'Agent', inclut: ['noyau:lecteur'] },
    ]);
    const r = await validerEspace(espace);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    assert.deepEqual(doc(espace, 'modules/noyau/module.json').dependsOn, [{ module: 'rh-socle', version: '^1.4', uses: ['entities.Agent', 'rules.managerOf'] }]);
    assert.deepEqual(doc(espace, 'app.json').modules.catalog, [{ name: 'rh-socle', version: '^1.4' }], 'le module du catalogue est déclaré une fois dans le manifeste');
    assert.deepEqual(doc(espace, 'modules/noyau/module.json').features, ['consulter']);
  });

  test('les créations impossibles sont refusées avec un message pour l\'analyste', () => {
    const refuse = (ops, motif) => assert.throws(() => appliquerOperations(vide(), ops), (e) => e instanceof ErreurEdition && motif.test(e.message));
    const app = { op: 'creerApplication', nom: 'essai', label: 'Essai' };
    const mod = { op: 'ajouterModule', module: 'noyau', label: 'Noyau' };
    refuse([mod], /créez d'abord l'application/);
    refuse([app, app], /déjà un manifeste/);
    refuse([{ ...app, nom: 'Essai Congés' }], /minuscules, chiffres et tirets/);
    refuse([app, mod, mod], /existe déjà/);
    refuse([app, mod, { op: 'ajouterDependance', module: 'noyau', dependance: 'rh-socle' }], /version est obligatoire/);
    refuse([app, mod, { op: 'ajouterRole', module: 'noyau', role: 'r', label: 'R', fonctionnalites: ['absente'] }], /n'existe pas/);
    refuse([app, mod, { op: 'exporter', module: 'noyau', genre: 'ecran', element: 'x' }], /genre « ecran »/);
    refuse([app, { op: 'ajouterRoleApplication', role: 'agent', label: 'Agent', inclut: [] }], /au moins un rôle/);
  });

  test('la base de référence accepte les mêmes opérations sur un projet existant', () => {
    const { espace } = appliquerOperations(base, [{ op: 'ajouterFonctionnalite', module: M, fonctionnalite: 'statistiques', label: 'Statistiques' }]);
    assert.ok(doc(espace, 'modules/reservations/module.json').features.includes('statistiques'));
    assert.equal(doc(espace, 'modules/reservations/features/statistiques/feature.json').name, 'statistiques');
  });
});

describe('renommage : colonnes d\'agrégat (conges)', () => {
  const conges = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
  const TB = 'modules/conges/features/tableau-de-bord';
  const composant = (e, id) => JSON.stringify(doc(e, `${TB}/screens/tableau-absences.json`)).match(new RegExp(`\\{"id":"${id}"[^}]*\\}`))?.[0] ?? '';

  async function renommerValide(cible) {
    const { espace, journal } = appliquerOperations(conges, [{ op: 'renommer', module: 'conges', genre: 'membre', entite: 'DemandeConge', ...cible }]);
    assert.ok(journal[0].modifications.length > 0);
    const r = await validerEspace(espace);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    return espace;
  }

  test('renommer une mesure : measure des composants et rangées attendues des scénarios, préfixes conservés', async () => {
    const e = await renommerValide({ ancien: 'joursOuvres', nouveau: 'nbJours' });
    assert.match(composant(e, 'absences-par-service'), /"measure":\["count","countDistinct:agent","sum:nbJours"\]/);
    assert.match(composant(e, 'jours-par-type'), /"measure":"sum:nbJours"/);
    const scenarios = JSON.stringify(doc(e, `${TB}/scenarios.json`));
    assert.match(scenarios, /"sum:nbJours":9/);
    assert.doesNotMatch(scenarios, /sum:joursOuvres/);
  });

  test('renommer une relation : group, countDistinct et chemins des colonnes', async () => {
    const e = await renommerValide({ ancien: 'agent', nouveau: 'demandeur' });
    assert.match(composant(e, 'absences-par-service'), /"group":"demandeur\.structure","measure":\["count","countDistinct:demandeur","sum:joursOuvres"\]/);
    assert.match(JSON.stringify(doc(e, `${TB}/scenarios.json`)), /"demandeur\.structure":"ETU"/);
  });

  test('renommer une date : granularité conservée dans group et sort', async () => {
    const e = await renommerValide({ ancien: 'dateDebut', nouveau: 'debut' });
    assert.match(composant(e, 'jours-par-type'), /"group":\["year:debut","type"\],"measure":"sum:joursOuvres","sort":\["-year:debut","type"\]/);
    assert.match(JSON.stringify(doc(e, `${TB}/scenarios.json`)), /"year:debut":"2027"/);
  });

  // Calendrier des absences : début, ligne et couleur sont des chemins de l'entité du composant.
  const calendrier = (e) => doc(e, `${TB}/screens/calendrier-absences.json`).content[1].calendar;
  test('renommer la date de début, l\'agent ou le statut met à jour from, lane et color du calendrier', async () => {
    assert.equal(calendrier(await renommerValide({ ancien: 'dateDebut', nouveau: 'debut' })).from, 'debut');
    assert.equal(calendrier(await renommerValide({ ancien: 'dateFin', nouveau: 'fin' })).to, 'fin');
    const parAgent = calendrier(await renommerValide({ ancien: 'agent', nouveau: 'demandeur' }));
    assert.equal(parAgent.lane, 'demandeur');
    assert.deepEqual(parAgent.filters, ['demandeur.structure', 'type']);
    assert.equal(calendrier(await renommerValide({ ancien: 'statut', nouveau: 'etat' })).color, 'etat');
  });
});
