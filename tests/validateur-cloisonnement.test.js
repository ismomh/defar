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
import { NOTIONS_DIFFEREES, formaterReleve } from '../src/capacites.js';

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

  test('projet sans auth.user : une seule organisation-incoherente pour tout le projet (for, dataScope et scope confondus)', () => {
    const { anomalies } = verifier((p) => { delete p.app.auth.user; });
    const incoherences = anomalies.filter((a) => a.code === 'organisation-incoherente');
    assert.equal(incoherences.length, 1, formaterAnomalies(anomalies));
    assert.match(incoherences[0].message, /le projet ne relie aucune session à une personne : déclarez auth\.user/);
    // Les autres erreurs sont celles d'un projet sans utilisateurs (currentUser), pas du cloisonnement.
    const autres = anomalies.filter((a) => a.gravite === 'erreur' && a.code !== 'organisation-incoherente');
    assert.deepEqual([...new Set(autres.map((a) => a.code))], ['utilisateur-non-defini'], formaterAnomalies(anomalies));
  });

  test('portée sans effet (rôle à scope qui ne lit, n\'écrit ni n\'est désigné sur aucune entité cloisonnée) : entrée du relevé, pas une anomalie', () => {
    const intact = verifierProjet(base);
    assert.equal(intact.releve.porteesSansEffet, undefined, 'chaque portée de l\'épreuve a un effet');
    const { anomalies, releve } = verifier((p) => { roles(p).superviseur.scope = 'structure'; });
    assert.deepEqual(anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(anomalies));
    assert.deepEqual(releve.porteesSansEffet, [{ role: 'acces:superviseur', scope: 'structure', fichier: ROLES, chemin: '/roles/superviseur/scope' }]);
    assert.match(formaterReleve(releve), /INFORMATION {2}Portée sans effet : rôle acces:superviseur \(structure\)\n {2}modules\/acces\/roles\.json \/roles\/superviseur\/scope : il ne lit, n'écrit ni n'est désigné sur aucune entité cloisonnée ; sa portée demande pourtant la capacité d'exécution dataScope\/1/);
    // Projet sans aucune entité cloisonnée : toute portée est sans effet.
    const sansDonnees = verifier((p) => {
      for (const e of Object.values(acces(p).domain.entities)) delete e.behaviors?.dataScope;
    });
    assert.ok(sansDonnees.releve.porteesSansEffet?.length >= 4, JSON.stringify(sansDonnees.releve.porteesSansEffet));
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
    // Le chemin est accepté ; seul le jeu d'essai, où des demandes n'ont pas d'équipement, ne suffit plus.
    assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur' && a.code !== 'jeu-essai-insuffisant'), [], formaterAnomalies(anomalies));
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

// Jeu d'essai du cloisonnement (étape 6, section 10) : jeu-essai-insuffisant (src/validateur-essai-cloisonnement.js),
// sur le scope ou le for du rôle, quand le jeu d'essai ne permet pas à la famille « portee » de distinguer les formes.
describe('jeu d\'essai du cloisonnement : jeu-essai-insuffisant', () => {
  const agents = (p) => p.trial.document.data.filter((b) => b.entity === 'rh-socle:Agent').flatMap((b) => b.rows);
  const lignes = (p, e) => p.trial.document.data.filter((b) => b.entity === e).flatMap((b) => b.rows);

  test('un seul persona du rôle (vera retirée) : pas deux portées disjointes à comparer', () => {
    const message = attendre(verifier((p) => { delete p.trial.document.personas.vera; }),
      { code: 'jeu-essai-insuffisant', fichier: ROLES, chemin: '/roles/correspondant-materiel/scope' });
    assert.match(message, /portée structure du rôle « acces:correspondant-materiel » d'une autre : il faut deux personas de ce rôle rattachés à deux structures sœurs/);
    assert.match(message, /au moins une ligne de « acces:DemandeMateriel » \(personas du rôle : « theo à SITE-NORD »\) \(trial\.json\)$/);
  });

  test('aucune ligne dans une structure fille : descendants ne se distingue pas de structure', () => {
    const message = attendre(verifier((p) => {
      const site = { 'ANT-LOG-N': 'SITE-NORD', 'ANT-SEC-N': 'SITE-NORD', 'ANT-SEC-S': 'SITE-SUD' };
      for (const r of lignes(p, 'acces:Equipement')) r.structure = site[r.structure] ?? r.structure;
    }), { code: 'jeu-essai-insuffisant', fichier: ROLES, chemin: '/roles/responsable-materiel/scope' });
    assert.match(message, /portée descendants du rôle « acces:responsable-materiel » de la portée structure : il faut une ligne de « acces:Equipement » dans une structure fille/);
  });

  test('personas du rôle { level } rattachés au site même : aucune cousine, { level } ne se distingue pas de descendants', () => {
    const message = attendre(verifier((p) => {
      agents(p).find((a) => a.matricule === 'N101').structure = 'SITE-NORD';
      agents(p).find((a) => a.matricule === 'S201').structure = 'SITE-SUD';
    }), { code: 'jeu-essai-insuffisant', fichier: ROLES, chemin: '/roles/demandeur-materiel/scope' });
    assert.match(message, /portée \{ level: SITE \} du rôle « acces:demandeur-materiel » de la portée descendants : il faut une ligne de « acces:DemandeMateriel », « acces:Equipement » dans le même SITE/);
  });

  test('rôle réservé que personne ne tient au-dehors de sa structure : jeu-essai-insuffisant sur le for', () => {
    // sophie (SITE-SUD) tient chef-securite-nord, réservé à SITE-NORD : sans ce rôle, il vaut pour tous ses porteurs.
    const message = attendre(verifier((p) => { p.trial.document.personas.sophie.roles = []; }),
      { code: 'jeu-essai-insuffisant', fichier: ROLES, chemin: '/roles/chef-securite-nord/for' });
    assert.match(message, /« acces:chef-securite-nord », réservé à « SITE-NORD », ne vaut que là : il faut un persona qui le tient rattaché sous « SITE-NORD » et un autre rattaché au-dehors \(il vaut pour « hugo », pour personne au-dehors\)/);
  });

  test('un projet en erreur ne reçoit pas jeu-essai-insuffisant en plus (cascade)', () => {
    const { anomalies } = verifier((p) => { delete p.trial.document.personas.vera; entite(p, 'DemandeMateriel').behaviors.dataScope = 'demandeur.inconnu'; });
    assert.deepEqual(anomalies.filter((a) => a.code === 'jeu-essai-insuffisant'), []);
  });
});
