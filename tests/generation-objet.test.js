// Générer depuis un objet (src/generation-objet.js) et modèles de cycle de vie (src/modeles-cycle.js) : chaque modèle
// fourni donne un projet sans anomalie, qui vit dans le moteur de référence, et rien d'existant n'est écrasé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { departDeLaGeneration, genererDepuisObjet } from '../src/generation-objet.js';
import { defautDuModele, FICHIER_MODELES, modeleDuCycle, modelesProposes, MODELES_FOURNIS, problemesDuModele } from '../src/modeles-cycle.js';
import { jouerLesScenarios } from '../src/studio/besoin.js';
import { personnesDeLEssai } from '../src/studio/fiche-application.js';

const projet = (nom, dossier = 'examples') => ouvrirEspace(`${dossier}/${nom}`, { catalogue: 'examples/catalogue' });
const avec = (espace, ops) => ({ ...appliquerOperations(espace, ops).espace, dossier: espace.dossier });
const M = 'demandes';
const VEHICULE = {
  op: 'ajouterEntite', module: M, entite: 'DemandeVehicule', definition: {
    label: { singular: 'Demande de véhicule', plural: 'Demandes de véhicule' }, display: 'objet',
    attributes: { objet: { type: 'text', required: true }, dateDepart: { type: 'date', required: true, label: 'Date de départ' }, dateRetour: { type: 'date', label: 'Date de retour' } },
  },
};
/** Projet avec un objet de plus, sans écran ni cycle. */
const depart = () => avec(projet('demande-a-valider', 'src/studio-web/modeles'), [VEHICULE]);
const TOUS = ['form', 'list', 'masterDetail', 'dashboard', 'calendar'].map((forme) => ({ forme }));
const libres = (espace) => personnesDeLEssai(espace).filter((p) => !Object.values(espace.fichiers.get('trial.json').personas).some((x) => x.login === p.login));
const generer = (espace, plus = {}) => genererDepuisObjet(espace, { module: M, entite: 'DemandeVehicule', modele: null, ecrans: TOUS, menu: { libelle: 'Véhicules', groupe: 'Demandes', icone: 'box' }, ...plus }, { personnesLibres: libres(espace) });

/** Le cycle entier joué dans la référence : chaque bouton, par qui le tient, jusqu'à un état de fin. */
function scenario(definition, r, espace) {
  const persona = (acteur) => Object.entries(espace.fichiers.get('trial.json').personas).find(([, p]) => p.roles.some((x) => espace.fichiers.get('app.json').roles[x].includes.includes(`${M}:${r.roles[acteur]}`)))[0];
  const premier = definition.actors[0].id;
  const steps = [{ as: persona(premier), create: 'DemandeVehicule', name: 'd', with: { objet: 'Mission', dateDepart: '2027-01-14' }, expect: { values: { etat: definition.states[0].code } } }];
  let etat = definition.states[0].code;
  while (true) {
    const t = definition.transitions.find((x) => x.from.includes(etat));
    if (!t) break;
    const qui = t.approval ? definition.approvals.find((a) => a.id === t.approval).steps.map((s) => s.actor) : [t.actors[0]];
    qui.forEach((a, i) => steps.push({ as: persona(a), transition: t.id, on: 'd', expect: { values: { etat: i === qui.length - 1 ? t.to : etat } } }));
    etat = t.to;
  }
  return { op: 'ajouterScenario', module: M, fonctionnalite: r.fonctionnalite, scenario: { id: 'cycle-genere', label: 'Le cycle entier', steps } };
}

for (const [nom, definition] of Object.entries(MODELES_FOURNIS)) {
  test(`modèle fourni « ${definition.label} » : cohérent, généré sans anomalie, joué jusqu'au bout`, async () => {
    assert.equal(defautDuModele(nom, definition), null);
    const espace = depart();
    const r = generer(espace, { modele: definition, acteurs: Object.fromEntries(definition.actors.map((a) => [a.id, { nouveau: a.label }])) });
    const p = await proposer(espace, r.operations);
    assert.deepEqual(p.introduites.map((a) => a.message), []);
    assert.deepEqual(r.ecrans.map((e) => e.forme), ['form', 'list', 'masterDetail', 'dashboard', 'calendar']);
    assert.equal(r.personnes.length, definition.actors.length);
    const essai = avec(r.apres, [scenario(definition, r, r.apres)]);
    const joues = await jouerLesScenarios(essai);
    assert.deepEqual([...joues.resultats].filter(([, x]) => !x.ok).map(([id, x]) => [id, x]), []);
    assert.ok(joues.resultats.has(`${M}:cycle-genere`));
  });
}

test('un refus demande son motif, le demandeur ne voit que les siennes, et l\'autre ne crée rien', async () => {
  const definition = MODELES_FOURNIS['validation-simple'];
  const r = generer(depart(), { modele: definition, acteurs: { demandeur: { role: 'demandeur' }, valideur: { nouveau: 'Gestionnaire du parc' } } });
  const [parc] = r.personnes;
  const etapes = [
    { as: 'moussa', create: 'DemandeVehicule', name: 'd', with: { objet: 'Mission', dateDepart: '2027-01-14' } },
    { as: 'awa', read: 'd', expect: { refused: 'not-found' } },
    { as: 'moussa', transition: 'soumettre', on: 'd' },
    { as: 'moussa', transition: 'valider', on: 'd', expect: { refused: 'transition-forbidden' } },
    { as: parc.persona, transition: 'refuser', on: 'd', expect: { refused: 'required' } },
    { as: parc.persona, transition: 'refuser', on: 'd', with: { motifDuRefus: 'Aucun véhicule libre' }, expect: { values: { etat: 'REFUSEE', motifDuRefus: 'Aucun véhicule libre' } } },
    { as: parc.persona, create: 'DemandeVehicule', with: { objet: 'Mission', dateDepart: '2027-01-14' }, expect: { refused: 'forbidden' } },
  ];
  const joues = await jouerLesScenarios(avec(r.apres, [{ op: 'ajouterScenario', module: M, fonctionnalite: r.fonctionnalite, scenario: { id: 'refus', label: 'Refus', steps: etapes } }]), { scenario: 'refus' });
  assert.deepEqual([...joues.resultats.values()], [{ ok: true }], JSON.stringify([joues.erreurs, ...joues.resultats]));
  // Le rôle existant n'a reçu qu'un droit de plus ; ses droits sur l'autre objet sont ceux d'avant.
  const avant = depart().fichiers.get(`modules/${M}/roles.json`).roles.demandeur;
  assert.deepEqual(r.apres.fichiers.get(`modules/${M}/roles.json`).roles.demandeur.entities.Demande, avant.entities.Demande);
});

test('« À traiter » n\'apparaît qu\'à ceux qui décident, avec ce qui les attend', () => {
  const r = generer(depart(), { modele: MODELES_FOURNIS['validation-deux-niveaux'] });
  const traiter = r.ecrans.find((e) => e.forme === 'masterDetail');
  assert.notEqual(traiter.fonctionnalite, r.fonctionnalite);
  const { roles } = r.apres.fichiers.get(`modules/${M}/roles.json`);
  assert.deepEqual(Object.keys(roles).filter((n) => roles[n].features.includes(traiter.fonctionnalite)).sort(), ['direction', 'responsable']);
  const [regle] = Object.values(r.apres.fichiers.get(`modules/${M}/features/${traiter.fonctionnalite}/rules.json`).rules);
  // Un circuit : ce dont la décision est attendue, pas toute demande soumise ; une fois signée, elle quitte la liste.
  assert.deepEqual([regle.rule, regle.expr], ['business-lifecycle:awaitingDecision', undefined]);
  // Sans circuit : l'état où son rôle a un bouton.
  const simple = generer(depart(), { modele: MODELES_FOURNIS.traitement });
  const t = simple.ecrans.find((e) => e.forme === 'masterDetail');
  assert.deepEqual(Object.values(simple.apres.fichiers.get(`modules/${M}/features/${t.fonctionnalite}/rules.json`).rules)[0].expr, { in: [{ var: 'etat' }, ['RECUE', 'EN_COURS']] });
  assert.deepEqual(r.entrees, ['Véhicules', 'Demandes de véhicule à traiter', 'Suivi : demandes de véhicule', 'Calendrier : demandes de véhicule']);
});

test('ce qui existe est gardé : cycle, écrans, droits, champ du même nom', async () => {
  const espace = projet('demande-a-valider', 'src/studio-web/modeles');
  const d = departDeLaGeneration(espace, M, 'Demande');
  assert.equal(d.cycle.fonctionnalite, 'traiter-demandes');
  assert.throws(() => genererDepuisObjet(espace, { module: M, entite: 'Demande', modele: MODELES_FOURNIS.publication }), (e) => e.champ === 'modele' && /a déjà un cycle/.test(e.message));
  const r = genererDepuisObjet(espace, { module: M, entite: 'Demande', modele: null, ecrans: [{ forme: 'dashboard' }], acteurs: { utilisateur: { role: 'demandeur' } }, menu: { groupe: 'Demandes' } });
  assert.ok(r.remarques.some((x) => x.includes('a déjà des droits')));
  assert.deepEqual(r.operations.map((o) => o.op), ['ajouterEcran', 'ajouterEntreeMenu', 'ajouterGroupeMenu']);
  // Un motif déjà là est repris, pas doublé.
  const motif = avec(depart(), [{ op: 'ajouterAttribut', module: M, entite: 'DemandeVehicule', attribut: 'motif', definition: { type: 'text', label: 'Motif du refus' } }]);
  const g = generer(motif, { modele: MODELES_FOURNIS['validation-simple'] });
  assert.deepEqual(g.ajoutes, ['Demandeur', 'État']);
  assert.deepEqual(g.apres.fichiers.get(`modules/${M}/features/${g.fonctionnalite}/workflow.json`).transitions[2].requires, ['motif']);
});

test('sans cycle : une fiche se crée et se modifie, par un seul rôle ; sans droits, la page le dit', async () => {
  const espace = depart();
  const r = generer(espace, { ecrans: [{ forme: 'form' }, { forme: 'list', titre: 'Véhicules demandés' }] });
  assert.deepEqual((await proposer(espace, r.operations)).introduites, []);
  assert.deepEqual(r.ajoutes, []);
  assert.equal(r.apres.fichiers.get(`modules/${M}/roles.json`).roles.utilisateur.entities.DemandeVehicule, 'write');
  assert.throws(() => generer(espace), (e) => e.champ === 'ecrans');
  assert.throws(() => generer(espace, { ecrans: [] }), (e) => e.champ === 'ecrans');
  const sans = generer(espace, { ecrans: [{ forme: 'list' }], droits: false });
  assert.ok(!sans.operations.some((o) => /Role|Droits|Persona/.test(o.op)));
  assert.ok(sans.remarques.some((x) => x.startsWith('Aucun droit')));
});

test('un projet qui ne dit pas qui se connecte, et sans cycle de vie activé', async () => {
  const lignes = [{ op: 'creerApplication', nom: 'essai', label: 'Essai' }, { op: 'ajouterModule', module: M, label: 'Demandes' }, VEHICULE];
  const espace = { ...appliquerOperations({ fichiers: new Map(), ressources: new Map(), catalogue: 'examples/catalogue', dossier: '/tmp/essai' }, lignes).espace, dossier: '/tmp/essai' };
  const r = genererDepuisObjet(espace, { module: M, entite: 'DemandeVehicule', modele: MODELES_FOURNIS.traitement, ecrans: TOUS, menu: { groupe: 'Demandes' } });
  assert.ok(r.operations.some((o) => o.op === 'activerCapacite'));
  assert.ok(r.remarques.some((x) => x.includes('qui se connecte')));
  assert.equal(r.personnes.length, 2);
  const p = await proposer(espace, r.operations);
  assert.deepEqual(p.anomalies.filter((a) => a.gravite === 'erreur').map((a) => a.message), []);
});

test('des fiches d\'essai déjà là restent valides', async () => {
  const espace = avec(depart(), [{ op: 'ajouterEnregistrement', entite: `${M}:DemandeVehicule`, valeurs: { objet: 'Livraison', dateDepart: '2027-01-14' } }]);
  const r = generer(espace, { modele: MODELES_FOURNIS['validation-simple'] });
  assert.deepEqual((await proposer(espace, r.operations)).introduites.map((a) => a.message), []);
});

// ---- Modèles ------------------------------------------------------------------------------------------------------

test('la personne de la demande apprend ce que les autres décident, avec le motif', async () => {
  const r = generer(depart(), { modele: MODELES_FOURNIS['validation-simple'] });
  const w = r.apres.fichiers.get(`modules/${M}/features/${r.fonctionnalite}/workflow.json`);
  const messages = r.apres.fichiers.get(`modules/${M}/notifications.json`).notifications;
  const suite = (id) => w.transitions.find((t) => t.id === id).onComplete;
  assert.equal(suite('soumettre'), undefined);
  const [{ notify }] = suite('refuser');
  assert.ok(r.apres.fichiers.get(`modules/${M}/domain.json`).entities.DemandeVehicule.relations[notify.to.var]);
  assert.match(messages[notify.template].subject, / : refusée$/);
  assert.match(messages[notify.template].body, /^Motif du refus : \{\{\w+\}\}$/);
  assert.ok(messages[notify.template].screen);
  assert.deepEqual(r.messages.length, 2);
  const sans = generer(depart(), { modele: MODELES_FOURNIS['validation-simple'], prevenir: false });
  assert.ok(!sans.operations.some((o) => o.op === 'ajouterNotification'));
});

test('un modèle tiré d\'un cycle généré redonne le modèle', () => {
  for (const definition of Object.values(MODELES_FOURNIS)) {
    // Un modèle garde le cycle, pas les messages : ils se redemandent à chaque objet.
    const r = generer(depart(), { modele: definition, prevenir: false });
    const m = modeleDuCycle(r.apres, { module: M, fonctionnalite: r.fonctionnalite });
    const { label: _l, description: _d, ...attendu } = definition;
    const { label: _m, ...tire } = m.definition;
    assert.deepEqual({ ...tire, actors: tire.actors.map((a) => a.label) }, { ...attendu, actors: attendu.actors.map((a) => a.label) });
    assert.deepEqual(m.laisses, []);
  }
});

for (const nom of ['conges', 'suivi-achats', 'gestion-salles', 'pilote-formulaires', 'epreuve-documents', 'epreuve-cloisonnement', 'epreuve-primitives', 'guichet-epreuve']) {
  test(`${nom} : chaque cycle donne un modèle qui tient, et qui dit ce qu'il laisse`, () => {
    const espace = projet(nom);
    let vus = 0;
    for (const [f, d] of espace.fichiers) {
      const x = /^modules\/([^/]+)\/features\/([^/]+)\//.exec(f);
      if (d?.type !== 'workflow' || !x) continue;
      const { definition, laisses } = modeleDuCycle(espace, { module: x[1], fonctionnalite: x[2] });
      assert.equal(defautDuModele('essai', definition), null, `${f} : ${JSON.stringify(definition)}`);
      assert.ok(!laisses.some((t) => /undefined|\[object/.test(t)), laisses.join());
      vus += 1;
    }
    assert.ok(vus);
  });
}

test('conges : conditions, messages et étapes désignées par une règle', () => {
  const { definition, laisses } = modeleDuCycle(projet('conges'), { module: 'conges', fonctionnalite: 'saisir-demandes' });
  assert.deepEqual(definition.actors.map((a) => a.label), ['Demandeur', 'DRH', 'Chef de service']);
  assert.ok(['les messages envoyés', 'la condition du bouton « Annuler la demande »', 'le passage automatique « Classer sans suite »'].every((x) => laisses.includes(x)), laisses.join(' ; '));
});

test('niveaux : à nom égal, le projet l\'emporte ; l\'organisation remplace ou masque un modèle fourni', () => {
  const definition = { ...MODELES_FOURNIS.publication, label: 'La nôtre' };
  const espace = avec(depart(), [{ op: 'enregistrerModeleCycle', modele: 'publication', definition }]);
  const l = modelesProposes(espace, { templates: { traitement: { ...MODELES_FOURNIS.traitement, label: 'Traitement maison' } }, hidden: ['validation-deux-niveaux'] });
  assert.deepEqual(l.map((m) => [m.nom, m.niveau, m.definition.label, Boolean(m.fourni)]), [
    ['publication', 'projet', 'La nôtre', false], ['traitement', 'organisation', 'Traitement maison', false], ['validation-simple', 'organisation', 'Validation simple', true],
  ]);
});

test('opérations du projet : garder, remplacer, supprimer, et les dire', async () => {
  const espace = depart();
  const ops = [{ op: 'enregistrerModeleCycle', modele: 'pret', definition: { ...MODELES_FOURNIS.traitement, label: 'Prêt' } }];
  const p = await proposer(espace, ops);
  assert.deepEqual(p.introduites, []);
  assert.deepEqual(comparer(espace, p.espace).map((c) => c.resume), ['Nouveau modèle de cycle de vie « Prêt » : Reçue, En cours, Traitée, Close.']);
  assert.throws(() => appliquerOperations(p.espace, [{ ...ops[0], modele: 'autre' }]), (e) => e.code === 'modele-de-cycle-existant');
  const casse = structuredClone(ops[0]);
  casse.definition.transitions[0].to = 'AILLEURS';
  assert.throws(() => appliquerOperations(espace, [casse]), (e) => e.code === 'modele-de-cycle-invalide' && /AILLEURS/.test(e.message));
  const vide = appliquerOperations(p.espace, [{ op: 'supprimerModeleCycle', modele: 'pret' }]).espace;
  assert.ok(!vide.fichiers.has(FICHIER_MODELES));
});

test('un modèle incohérent est dit par le validateur, et n\'entre pas dans le modèle résolu', async () => {
  const espace = avec(depart(), [{ op: 'enregistrerModeleCycle', modele: 'pret', definition: MODELES_FOURNIS.traitement }]);
  espace.fichiers.get(FICHIER_MODELES).templates.pret.transitions[0].actors = ['inconnu'];
  assert.equal(problemesDuModele(espace.fichiers.get(FICHIER_MODELES).templates.pret).length, 1);
  const p = await proposer(espace, []);
  assert.deepEqual(p.anomalies.map((a) => [a.code, a.chemin]), [['modele-de-cycle-invalide', '/templates/pret/transitions/0/actors/0']]);
});
