// Cloisonnement des données (dataScope et scope, docs/conception-cloisonnement.md, décisions 4, 5, 6, 7 et 9,
// sections 9 et 14) : contrôles de verifierCloisonnement (src/validateur-organisation.js) par mutation du projet
// d'épreuve fictif examples/epreuve-cloisonnement, une incohérence par mutation, et le code attendu selon la
// cascade (reference-inconnue, capacite-non-activee, cloisonnement-sans-organisation, dependance-non-declaree,
// puis les autres) ; relevé de la capacité organization, sortie du différé.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { NOTIONS_DIFFEREES } from '../src/capacites.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const base = await chargerProjet(join(racine, 'examples/epreuve-cloisonnement'), { catalogue: join(racine, 'examples/catalogue') });
const DOMAINE = 'modules/acces/domain.json';
const ROLES = 'modules/acces/roles.json';
const acces = (p) => p.modules.get('acces');
const entite = (p, nom) => acces(p).domain.entities[nom];
const roles = (p) => acces(p).roles.roles;
const liste = (p) => acces(p).features.get('demander-materiel').screens.get('materiel-list').document;

function verifier(mutation) {
  const p = structuredClone(base);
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

describe('validation du cloisonnement des données', () => {
  test('le projet d\'épreuve est valide, sans avertissement ; dataScope n\'est plus une notion différée', () => {
    const { anomalies } = verifierProjet(base);
    assert.deepEqual(anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(anomalies));
    assert.equal(/dataScope/.test(JSON.stringify(NOTIONS_DIFFEREES)), false);
  });

  test('segment inconnu du chemin : reference-inconnue, seule (cascade : ni capacité ni chemin invalide)', () => {
    const message = attendre(verifier((p) => { entite(p, 'DemandeMateriel').behaviors.dataScope = 'demandeur.inconnu'; }),
      { code: 'reference-inconnue', fichier: DOMAINE, chemin: '/entities/DemandeMateriel/behaviors/dataScope' });
    assert.match(message, /« inconnu » n'est ni un attribut ni une relation de « rh-socle:Agent »/);
    attendre(verifier((p) => { entite(p, 'DemandeMateriel').behaviors.dataScope = 'beneficiaire.structure'; }),
      { code: 'reference-inconnue', fichier: DOMAINE, chemin: '/entities/DemandeMateriel/behaviors/dataScope' });
  });

  test('capacité organization désactivée : capacite-non-activee, une fois, sur le premier usage', () => {
    const message = attendre(verifier((p) => { p.app.activations.organization = false; }),
      { code: 'capacite-non-activee', fichier: DOMAINE, chemin: '/entities/Equipement/behaviors/dataScope' });
    assert.match(message, /« Organisation et cloisonnement » \(organization\) n'est pas activée/);
  });

  test('aucun module ne déclare d\'organisation : cloisonnement-sans-organisation sur chaque dataScope, scope et for', () => {
    const { anomalies } = verifier((p) => { delete p.modules.get('rh-socle').module.organization; });
    const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
    assert.deepEqual([...new Set(erreurs.map((a) => a.code))], ['cloisonnement-sans-organisation'], formaterAnomalies(anomalies));
    const lieux = erreurs.map((a) => `${a.fichier} ${a.chemin}`);
    for (const lieu of [`${DOMAINE} /entities/Equipement/behaviors/dataScope`, `${DOMAINE} /entities/DemandeMateriel/behaviors/dataScope`,
      `${ROLES} /roles/gestionnaire-materiel/scope`, `${ROLES} /roles/controleur-materiel/scope`, `${ROLES} /roles/demandeur-nord/for`]) {
      assert.ok(lieux.includes(lieu), `${lieu}\n${formaterAnomalies(anomalies)}`);
    }
    // Ni portee-non-declaree ni chemin invalide derrière : la cascade s'arrête au premier code.
    assert.equal(erreurs.length, 10);
  });

  test('dépendance vers rh-socle retirée : dependance-non-declaree sur chaque dataScope et scope, sans code du cloisonnement', () => {
    const { anomalies } = verifier((p) => { acces(p).module.dependsOn = acces(p).module.dependsOn.filter((d) => d.module !== 'rh-socle'); });
    const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
    assert.deepEqual([...new Set(erreurs.map((a) => a.code))], ['dependance-non-declaree'], formaterAnomalies(anomalies));
    const lieux = erreurs.map((a) => `${a.fichier} ${a.chemin}`);
    assert.ok(lieux.includes(`${DOMAINE} /entities/DemandeMateriel/behaviors/dataScope`));
    assert.ok(lieux.includes(`${ROLES} /roles/correspondant-materiel/scope`));
  });

  test('chemin qui n\'est pas fait de relations vers-un, ou qui n\'aboutit pas aux structures : cloisonnement-chemin-invalide', () => {
    const chemin = '/entities/DemandeMateriel/behaviors/dataScope';
    assert.match(attendre(verifier((p) => { entite(p, 'DemandeMateriel').behaviors.dataScope = 'objet'; }), { code: 'cloisonnement-chemin-invalide', fichier: DOMAINE, chemin }),
      /« objet » est un attribut de « acces:DemandeMateriel », pas une relation/);
    assert.match(attendre(verifier((p) => { entite(p, 'DemandeMateriel').behaviors.dataScope = 'equipementsConcernes.structure'; }), { code: 'cloisonnement-chemin-invalide', fichier: DOMAINE, chemin }),
      /« equipementsConcernes » est une relation manyToMany/);
    assert.match(attendre(verifier((p) => { entite(p, 'DemandeMateriel').behaviors.dataScope = 'demandeur'; }), { code: 'cloisonnement-chemin-invalide', fichier: DOMAINE, chemin }),
      /le chemin aboutit à « rh-socle:Agent », et non à l'entité des structures « rh-socle:Structure »/);
  });

  test('chemin par une entité cloisonnée elle-même : accepté (equipement.structure)', () => {
    const { anomalies } = verifier((p) => { entite(p, 'DemandeMateriel').behaviors.dataScope = 'equipement.structure'; });
    assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur'), [], formaterAnomalies(anomalies));
  });

  test('composition d\'une entité cloisonnée sans relation inverse : composant-sans-inverse', () => {
    const message = attendre(verifier((p) => { delete entite(p, 'DemandeMateriel').relations.lignes.inverse; }),
      { code: 'composant-sans-inverse', fichier: DOMAINE, chemin: '/entities/DemandeMateriel/relations/lignes' });
    assert.match(message, /cloisonnée : ses « LigneMateriel » de la composition « lignes » le sont d'office/);
  });

  test('rôle sans scope qui lit, écrit, ou est désigné sur une entité cloisonnée : portee-non-declaree', () => {
    assert.match(attendre(verifier((p) => { delete roles(p)['responsable-materiel'].scope; }), { code: 'portee-non-declaree', fichier: ROLES, chemin: '/roles/responsable-materiel' }),
      /il lit « acces:DemandeMateriel », entité cloisonnée/);
    assert.match(attendre(verifier((p) => { roles(p).superviseur.entities.Equipement = 'read'; }), { code: 'portee-non-declaree', fichier: ROLES, chemin: '/roles/superviseur' }),
      /il lit « acces:Equipement », entité cloisonnée/);
    // Approbateur sans aucun droit (décision 7) : désigné par le circuit.
    assert.match(attendre(verifier((p) => { delete roles(p)['gestionnaire-materiel'].scope; delete roles(p)['gestionnaire-materiel'].entities; }),
      { code: 'portee-non-declaree', fichier: ROLES, chemin: '/roles/gestionnaire-materiel' }), /approbateur du circuit « accord » sur « acces:DemandeMateriel »/);
    // Désigné par roleMembers dans une escalade.
    assert.match(attendre(verifier((p) => { delete roles(p)['responsable-materiel'].scope; delete roles(p)['responsable-materiel'].entities; }),
      { code: 'portee-non-declaree', fichier: ROLES, chemin: '/roles/responsable-materiel' }), /escalade du circuit « accord » sur « acces:DemandeMateriel »/);
  });

  test('{ level } hors de l\'énumération des niveaux : niveau-inconnu', () => {
    const message = attendre(verifier((p) => { roles(p)['gestionnaire-materiel'].scope = { level: 'REGION' }; }),
      { code: 'niveau-inconnu', fichier: ROLES, chemin: '/roles/gestionnaire-materiel/scope/level' });
    assert.match(message, /« REGION » n'est pas un code de « rh-socle:NiveauStructure » \(DIRECTION, SERVICE, SITE, ANTENNE, UNITE\)/);
  });

  test('rôle qui écrit l\'organisation avec une portée autre que all : organisation-ecrite-par-role-restreint', () => {
    attendre(verifier((p) => { p.modules.get('rh-socle').roles.roles.administrateur.scope = 'descendants'; }),
      { code: 'organisation-ecrite-par-role-restreint', fichier: '../catalogue/rh-socle/roles.json', chemin: '/roles/administrateur/scope' });
    const { anomalies } = verifier((p) => { p.modules.get('rh-socle').roles.roles.administrateur.scope = 'all'; });
    assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur'), [], formaterAnomalies(anomalies));
  });

  test('recherche d\'un écran qui traverse une relation vers une entité cloisonnée : chemin-traverse-cloisonnement', () => {
    const message = attendre(verifier((p) => { liste(p).content[2].table.search = ['objet', 'equipement.libelle']; }),
      { code: 'chemin-traverse-cloisonnement', fichier: 'modules/acces/features/demander-materiel/screens/materiel-list.json', chemin: '/content/2/table/search/1' });
    assert.match(message, /« equipement\.libelle » traverse une relation vers « acces:Equipement », entité cloisonnée/);
    // La relation elle-même (son libellé), ou un chemin vers une entité non cloisonnée, reste permis.
    for (const search of [['objet', 'equipement'], ['objet', 'demandeur.nomComplet']]) {
      const { anomalies } = verifier((p) => { liste(p).content[2].table.search = search; });
      assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur'), [], formaterAnomalies(anomalies));
    }
  });
});
