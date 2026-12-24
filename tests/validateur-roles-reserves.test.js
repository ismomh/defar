// Rôles réservés à une structure (for, docs/conception-cloisonnement.md, décisions 5, 8 et 11, sections 9 et 14) :
// contrôles de verifierRolesReserves (src/validateur-organisation.js) et capacité de projet organization, par
// mutation de gestion-salles avec ses paramètres (tests/projets/roles-reserves.js), une seule anomalie par
// mutation, dans l'ordre de la cascade ; résolution (organization/1, rubrique organization) et refus par le
// chargeur du moteur de référence.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet, ErreurResolution } from '../src/resolution.js';
import { sansSuivi } from './projets/sans-suivi.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { controlerModele } from '../src/execution/moteur.js';
import { capacitesRequises } from '../src/primitives.js';
import { releverCapacites, CAPACITES_DU_NOYAU } from '../src/capacites.js';
import { avecParametres } from './projets/parametres.js';
import { avecRolesReserves } from './projets/roles-reserves.js';
import { catalogueSansOrganisation } from './projets/catalogue-sans-organisation.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const ROLES = 'modules/reservations/roles.json';
const POINTEUR = '/roles/gestionnaire/for';
const temporaires = [];
after(() => { for (const d of temporaires) rmSync(d, { recursive: true, force: true }); });

const projetReserve = (options) => avecRolesReserves(avecParametres(salles), options);
const roles = (p, module = 'reservations') => p.modules.get(module).roles.roles;

function verifier(mutation = () => {}, options) {
  const p = projetReserve(options);
  mutation(p);
  return verifierProjet(p);
}

/** L'unique erreur est celle décrite ; rend son message. */
function attendre({ anomalies }, { code, fichier, chemin }) {
  const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
  assert.equal(erreurs.length, 1, `une seule erreur attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: erreurs[0].code, fichier: erreurs[0].fichier, chemin: erreurs[0].chemin }, { code, fichier, chemin }, formaterAnomalies(anomalies));
  return erreurs[0].message;
}

describe('validation des rôles réservés', () => {
  test('le projet d\'essai est valide, sans aucune anomalie, avec includeDescendants écrit', () => {
    for (const options of [{}, { includeDescendants: true }, { includeDescendants: false }]) {
      const { anomalies } = verifier(() => {}, options);
      assert.deepEqual(anomalies, [], `${JSON.stringify(options)}\n${formaterAnomalies(anomalies)}`);
    }
  });

  test('réservé à MAG, où personne n\'est rattaché : jeu-essai-insuffisant sur le for, seul (étape 6)', () => {
    for (const options of [{ structure: 'MAG', includeDescendants: true }, { structure: 'MAG', includeDescendants: null }]) {
      const { anomalies } = verifier(() => {}, options);
      assert.deepEqual(anomalies.map((a) => [a.gravite, a.code, a.fichier, a.chemin]), [['erreur', 'jeu-essai-insuffisant', ROLES, POINTEUR]], `${JSON.stringify(options)}\n${formaterAnomalies(anomalies)}`);
      assert.match(anomalies[0].message, /réservé à « MAG », ne vaut que là : il faut un persona qui le tient rattaché (sous|à) « MAG » et un autre rattaché au-dehors \(aucun de « fatou », « lucas » n'y est rattaché\) \(trial\.json\)$/);
    }
    // Sans persona au-dehors (lucas retiré) : rien ne montre que le rôle ne vaut que pour LOG.
    const { anomalies } = verifier((p) => { delete p.trial.document.personas.lucas; });
    assert.deepEqual(anomalies.map((a) => a.code), ['jeu-essai-insuffisant'], formaterAnomalies(anomalies));
    assert.match(anomalies[0].message, /il vaut pour « fatou », pour personne au-dehors/);
  });

  test('structure qui a des filles dans le jeu d\'essai, sans includeDescendants : condition-sans-descendants, avertissement seul', () => {
    const { anomalies } = verifier(() => {}, { includeDescendants: null });
    assert.deepEqual(anomalies.map((a) => [a.gravite, a.code, a.fichier, a.chemin]), [['avertissement', 'condition-sans-descendants', ROLES, POINTEUR]], formaterAnomalies(anomalies));
    assert.match(anomalies[0].message, /réservé à la structure « LOG », qui a des structures filles dans le jeu d'essai \(« MAG »\) : sans includeDescendants, il ne vaut que pour les personnes rattachées à « LOG » même/);
  });

  test('capacité organization non activée : capacite-non-activee sur le for, seule (cascade)', () => {
    const message = attendre(verifier((p) => { delete p.app.activations.organization; }),
      { code: 'capacite-non-activee', fichier: ROLES, chemin: POINTEUR });
    assert.match(message, /la capacité « Organisation et cloisonnement » \(organization\) n'est pas activée \(elle est au besoin et activations\.organization n'est pas écrit dans app\.json\)/);
    assert.match(message, /activerCapacite, capacité « organization »/);
    // Désactivée explicitement : même code.
    attendre(verifier((p) => { p.app.activations.organization = false; }), { code: 'capacite-non-activee', fichier: ROLES, chemin: POINTEUR });
  });

  test('aucune organisation dans le projet (rh-socle 1.4.2) : cloisonnement-sans-organisation', async () => {
    const dossier = catalogueSansOrganisation();
    temporaires.push(dossier);
    const ancien = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: dossier });
    const p = avecRolesReserves(avecParametres(ancien));
    const message = attendre(verifierProjet(p), { code: 'cloisonnement-sans-organisation', fichier: ROLES, chemin: POINTEUR });
    assert.match(message, /^le rôle « gestionnaire » est réservé à la structure « LOG », mais aucun module du projet ne déclare d'organisation/);
    // Cascade : capacité non activée et organisation absente, seul le premier code sort.
    const q = avecRolesReserves(avecParametres(ancien));
    delete q.app.activations.organization;
    attendre(verifierProjet(q), { code: 'capacite-non-activee', fichier: ROLES, chemin: POINTEUR });
    // Cascade à deux rôles réservés : l'anomalie de capacité cite les deux usages, et le second rôle ne reçoit pas
    // pour autant cloisonnement-sans-organisation (une cause, un code).
    const deux = avecRolesReserves(avecParametres(ancien));
    delete deux.app.activations.organization;
    roles(deux).reservant = { label: 'Réservant', for: { structure: 'ETU' }, features: [] };
    const m2 = attendre(verifierProjet(deux), { code: 'capacite-non-activee', fichier: ROLES, chemin: POINTEUR });
    assert.match(m2, /roles\/gestionnaire\/for/);
    assert.match(m2, /roles\/reservant\/for/);
    // La résolution d'un tel projet (invalide) est refusée plutôt que d'émettre une rubrique vide.
    assert.throws(() => resoudreProjet(p), (e) => e instanceof ErreurResolution && /aucun module du catalogue ne déclare d'organisation/.test(e.message));
  });

  test('module sans dépendance vers celui de l\'organisation : dependance-non-declaree', async () => {
    // epreuve-primitives : le module fournitures ne dépend pas de rh-socle ; le projet déclare rh-socle.
    const dossier = mkdtempSync(join(tmpdir(), 'defar-roles-reserves-'));
    temporaires.push(dossier);
    cpSync(join(racine, 'examples/epreuve-primitives'), dossier, { recursive: true });
    const app = JSON.parse(readFileSync(join(dossier, 'app.json'), 'utf8'));
    app.modules.catalog.push({ name: 'rh-socle', version: '^1.5' });
    app.activations = { ...(app.activations ?? {}), organization: true };
    writeFileSync(join(dossier, 'app.json'), JSON.stringify(app));
    const p = await chargerProjet(dossier, { catalogue: CATALOGUE });
    const [nomRole] = Object.keys(roles(p, 'fournitures'));
    roles(p, 'fournitures')[nomRole].for = { structure: 'DG' };
    const message = attendre(verifierProjet(p), { code: 'dependance-non-declaree', fichier: 'modules/fournitures/roles.json', chemin: `/roles/${nomRole}/for` });
    assert.match(message, /le module « fournitures » ne déclare pas de dépendance vers « rh-socle »/);
  });

  test('projet sans auth.user : organisation-incoherente sur le for (rien ne relie une session à une personne)', () => {
    // gestion-salles se sert aussi de currentUser, que l'absence d'auth.user fait signaler à part
    // (utilisateur-non-defini) : seule l'anomalie du for compte ici.
    const { anomalies } = verifier((p) => { delete p.app.auth.user; });
    const retenues = anomalies.filter((a) => a.gravite === 'erreur' && a.code !== 'utilisateur-non-defini');
    assert.deepEqual(retenues.map((a) => [a.code, a.fichier, a.chemin]), [['organisation-incoherente', ROLES, POINTEUR]], formaterAnomalies(anomalies));
    assert.match(retenues[0].message, /déclarez auth\.user dans app\.json, avec l'entité « rh-socle:Agent »/);
  });

  test('rôle réservé qui écrit l\'organisation : organisation-ecrite-par-role-restreint (décision 5)', () => {
    const RH = '../catalogue/rh-socle/roles.json';
    let message = attendre(verifier((p) => { roles(p, 'rh-socle').administrateur.for = { structure: 'DG', includeDescendants: true }; }),
      { code: 'organisation-ecrite-par-role-restreint', fichier: RH, chemin: '/roles/administrateur/for' });
    assert.match(message, /écrit l'organisation \(« Structure »\)/);
    // Seulement le rattachement des personnes : l'attribut structure en écriture sur Agent.
    message = attendre(verifier((p) => {
      roles(p, 'rh-socle').administrateur.for = { structure: 'DG' };
      roles(p, 'rh-socle').administrateur.entities = { Agent: 'write', Structure: 'read' };
    }), { code: 'organisation-ecrite-par-role-restreint', fichier: RH, chemin: '/roles/administrateur/for' });
    assert.match(message, /« Agent »/);
    // Lecture seule, ou Agent en écriture sans le rattachement ni la suppression : accepté.
    for (const entities of [{ Agent: 'read', Structure: 'read' }, { Agent: { access: 'write', attributes: { structure: 'read' }, delete: false }, Structure: 'read' }]) {
      const { anomalies } = verifier((p) => {
        roles(p, 'rh-socle').administrateur.for = { structure: 'DG' };
        roles(p, 'rh-socle').administrateur.entities = entities;
      });
      // Le for est accepté ; seul ibrahima tient l'administrateur, rattaché à DG : le jeu d'essai ne suffit plus.
      assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur' && a.code !== 'jeu-essai-insuffisant'), [], formaterAnomalies(anomalies));
    }
  });

  test('clé absente du jeu d\'essai : structure-inconnue', () => {
    const message = attendre(verifier((p) => { roles(p).gestionnaire.for = { structure: 'SITE-NORD' }; }),
      { code: 'structure-inconnue', fichier: ROLES, chemin: '/roles/gestionnaire/for/structure' });
    assert.match(message, /« SITE-NORD », qu'aucune ligne de « rh-socle:Structure » du jeu d'essai ne porte \(clé « code »\)/);
    // Une structure des données de trial.json compte (MAG), comme une des jeux de données du module (LOG).
    // (Personne n'y est rattaché : seul jeu-essai-insuffisant sort, pas structure-inconnue.)
    assert.deepEqual(verifier((p) => { roles(p).gestionnaire.for = { structure: 'MAG' }; }).anomalies.map((a) => a.code), ['jeu-essai-insuffisant']);
  });
});

describe('capacité de projet organization', () => {
  test('du noyau, au besoin, avec organization/1 et dataScope/1 ; le for est son usage au relevé', () => {
    const c = CAPACITES_DU_NOYAU.organization;
    assert.deepEqual([c.label, c.level, c.execution, c.requires], ['Organisation et cloisonnement', 'onDemand', ['organization/1', 'dataScope/1'], []]);
    assert.equal(c.exploitation.length, 2);
    const p = projetReserve();
    const releve = releverCapacites(p);
    const organisation = releve.capacites.find((x) => x.capacite === 'organization');
    assert.deepEqual(organisation.usages, [{ fichier: ROLES, chemin: POINTEUR }]);
    assert.equal(organisation.activee, true);
    assert.equal(organisation.source, 'activations');
    // gestion-salles telle quelle : la capacité n'y figure pas (ni usage ni activation écrite).
    assert.equal(releverCapacites(salles).capacites.find((x) => x.capacite === 'organization'), undefined);
  });

  test('activée sans usage : relevée, sans anomalie', () => {
    const p = structuredClone(salles);
    p.app.activations = { organization: true };
    const { anomalies, releve } = verifierProjet(p);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
    assert.deepEqual(releve.capacites.find((x) => x.capacite === 'organization').usages, []);
  });
});

describe('résolution : organization/1', () => {
  test('/1 inchangé sans for, même si rh-socle déclare une organisation', () => {
    const { modele } = resoudreProjet(sansSuivi(salles));
    assert.equal(modele.format, 'defar-modele/1');
    assert.equal(modele.organization, undefined);
    assert.ok(Object.values(modele.moduleRoles).every((r) => r.for === undefined));
  });

  test('/2 avec organization/1 seule (hors paramètres) : rubrique organization après moduleRoles, for recopié avec son défaut', () => {
    const p = sansSuivi(salles);
    p.app.activations = { organization: true };
    roles(p).gestionnaire.for = { structure: 'LOG' };
    roles(p).directeur.for = { structure: 'DG', includeDescendants: true };
    const { modele } = resoudreProjet(p);
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['organization/1']);
    const cles = Object.keys(modele);
    assert.equal(cles[cles.indexOf('moduleRoles') + 1], 'organization');
    assert.deepEqual(modele.organization, {
      module: 'rh-socle', entity: 'rh-socle:Structure', parent: 'parent', level: 'niveau',
      members: { entity: 'rh-socle:Agent', structure: 'structure' },
    });
    assert.deepEqual(modele.moduleRoles['reservations:gestionnaire'].for, { structure: 'LOG', includeDescendants: false });
    assert.deepEqual(modele.moduleRoles['reservations:directeur'].for, { structure: 'DG', includeDescendants: true });
    assert.equal(modele.moduleRoles['reservations:demandeur'].for, undefined);
    // Les rubriques des primitives ne viennent qu'avec leurs capacités : timers et services sont là, vides, comme pour settings/1.
    assert.deepEqual([modele.timers, modele.services, modele.settings], [[], {}, undefined]);
    assert.deepEqual(capacitesRequises(modele), ['organization/1']);
    controlerModele(modele);
  });

  test('avec les paramètres : organization/1 et settings/1, triées', () => {
    const { modele } = resoudreProjet(projetReserve());
    assert.deepEqual(modele.capabilities, ['changes/1', 'organization/1', 'settings/1']);
  });

  test('le chargeur de référence refuse for et organization sans la capacité, y compris en /1', () => {
    const { modele } = resoudreProjet(sansSuivi(salles));
    const v1 = structuredClone(modele);
    v1.moduleRoles['reservations:gestionnaire'].for = { structure: 'LOG', includeDescendants: false };
    assert.throws(() => controlerModele(v1), /rôle réservé à une structure \(for\) sans la capacité organization\/1 : reservations:gestionnaire/);
    assert.throws(() => controlerModele({ ...modele, organization: {} }), /rubrique inconnue dans un modèle defar-modele\/1 : organization/);
    const { modele: v2 } = resoudreProjet(projetReserve());
    assert.throws(() => controlerModele({ ...v2, capabilities: ['changes/1', 'settings/1'] }), /sans la capacité organization\/1/);
    const { organization: _o, ...sansRubrique } = v2;
    assert.throws(() => controlerModele(sansRubrique), /ne porte pas la rubrique organization/);
    assert.throws(() => controlerModele({ ...modele, format: 'defar-modele/2', capabilities: ['settings/1'], organization: v2.organization }),
      /rubrique organization sans la capacité organization\/1/);
    assert.throws(() => controlerModele({ ...v2, capabilities: ['organization/2'] }), /ne sait pas exécuter organization\/2/);
  });
});
