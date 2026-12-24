// Bloc organization de module.json (docs/conception-cloisonnement.md, décision 4, sections 5, 9 et 14) :
// contrôles de src/validateur-organisation.js, par mutation de gestion-salles avec le catalogue d'exemple, où
// rh-socle 1.5.0 porte le bloc ; une seule anomalie par mutation. Compatibilité : avec le catalogue de test qui
// garde rh-socle 1.4.2, les projets restent valides et leur modèle résolu ne change pas ; avec la 1.7.0, il
// ne change que par la liste fermée DIFFERENCES (organisation de la 1.5.0, données du personnel de la 1.6.0, suivi des modifications de la 1.7.0).
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { ouvrirEspace, clonerEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { catalogueSansOrganisation } from './projets/catalogue-sans-organisation.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const PROJETS = ['gestion-salles', 'suivi-achats', 'conges', 'guichet-epreuve'];
const reference = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const RH = '../catalogue/rh-socle/module.json';
const MODULE = 'modules/reservations/module.json';
const rh = (p) => p.modules.get('rh-socle');
const org = (p) => rh(p).module.organization;
const entites = (p) => rh(p).domain.entities;

function verifier(mutation) {
  const projet = structuredClone(reference);
  mutation(projet);
  return verifierProjet(projet);
}

/** L'unique anomalie de la gravité attendue est celle décrite ; rend son message. */
function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin }, { code, fichier, chemin }, formaterAnomalies(anomalies));
  return retenues[0].message;
}

describe('rh-socle depuis 1.5.0 : bloc organization', () => {
  test('le catalogue d\'exemple porte le bloc, et gestion-salles reste valide sans aucune anomalie', () => {
    assert.equal(rh(reference).module.version, '1.7.0');
    assert.deepEqual(org(reference), { entity: 'Structure', parent: 'parent', level: 'niveau', members: { entity: 'Agent', structure: 'structure' } });
    assert.deepEqual(rh(reference).module.exports.enums, ['NiveauStructure']);
    assert.deepEqual(rh(reference).domain.enums.NiveauStructure.values.map((v) => v.code), ['DIRECTION', 'SERVICE', 'SITE', 'ANTENNE', 'UNITE']);
    assert.deepEqual(entites(reference).Structure.attributes.niveau, { type: 'enum', enum: 'NiveauStructure' });
    assert.equal(entites(reference).Structure.behaviors.audit, true);
    assert.equal(entites(reference).Agent.behaviors.audit, true);
    assert.deepEqual(verifierProjet(structuredClone(reference)).anomalies, []);
  });

  test('bloc dans un module local : organisation-incoherente sur le module', () => {
    const message = attendre(verifier((p) => {
      p.modules.get('reservations').module.organization = structuredClone(org(p));
    }), { code: 'organisation-incoherente', fichier: MODULE, chemin: '/organization' });
    assert.match(message, /^le module local « reservations » déclare une organisation : seul un module du catalogue/);
  });

  describe('références : reference-inconnue', () => {
    const cas = [
      ['entité des structures', (p) => { org(p).entity = 'Unite'; }, '/organization/entity'],
      ['relation parent', (p) => { org(p).parent = 'mere'; }, '/organization/parent'],
      ['relation parent qui est un attribut', (p) => { org(p).parent = 'libelle'; }, '/organization/parent'],
      ['niveau', (p) => { org(p).level = 'rang'; }, '/organization/level'],
      ['entité des personnes', (p) => { org(p).members.entity = 'Personne'; }, '/organization/members/entity'],
      ['rattachement des personnes', (p) => { org(p).members.structure = 'service'; }, '/organization/members/structure'],
    ];
    for (const [nom, mutation, chemin] of cas) {
      test(nom, () => attendre(verifier(mutation), { code: 'reference-inconnue', fichier: RH, chemin }));
    }
  });

  describe('exports : le bloc ne nomme que des éléments exportés', () => {
    test('entité des structures non exportée : entite-non-exportee', () => {
      const message = attendre(verifier((p) => { delete rh(p).module.exports.entities.Structure; }),
        { code: 'entite-non-exportee', fichier: RH, chemin: '/organization/entity' });
      assert.match(message, /« Structure », que le module « rh-socle » n'exporte pas/);
    });

    test('entité des personnes non exportée : entite-non-exportee', () => {
      attendre(verifier((p) => {
        entites(p).Personne = { attributes: { nom: { type: 'text' } }, relations: { unite: { kind: 'manyToOne', target: 'Structure' } } };
        org(p).members = { entity: 'Personne', structure: 'unite' };
      }), { code: 'entite-non-exportee', fichier: RH, chemin: '/organization/members/entity' });
    });

    test('énumération des niveaux non exportée : element-non-exporte', () => {
      const message = attendre(verifier((p) => { delete rh(p).module.exports.enums; }),
        { code: 'element-non-exporte', fichier: RH, chemin: '/organization/level' });
      assert.match(message, /codes de « NiveauStructure », que le module « rh-socle » n'exporte pas \(exports\.enums\)/);
    });
  });

  describe('forme d\'un arbre : organisation-incoherente', () => {
    test('entité des structures sans clé', () => {
      const message = attendre(verifier((p) => {
        entites(p).Unite = { attributes: { libelle: { type: 'text' } }, relations: { mere: { kind: 'manyToOne', target: 'Unite' } } };
        rh(p).module.exports.entities.Unite = 'read';
        entites(p).Agent.relations.unite = { kind: 'manyToOne', target: 'Unite' };
        Object.assign(org(p), { entity: 'Unite', parent: 'mere', members: { entity: 'Agent', structure: 'unite' } });
        delete org(p).level;
      }), { code: 'organisation-incoherente', fichier: RH, chemin: '/organization/entity' });
      assert.match(message, /« Unite » doit avoir une clé de texte \(key\)/);
    });

    test('parent vers une autre entité', () => {
      attendre(verifier((p) => { org(p).parent = 'responsable'; }), { code: 'organisation-incoherente', fichier: RH, chemin: '/organization/parent' });
    });

    test('parent qualifié du nom du module : accepté', () => {
      assert.deepEqual(verifier((p) => { entites(p).Structure.relations.parent.target = 'rh-socle:Structure'; }).anomalies, []);
    });

    test('parent obligatoire', () => {
      const message = attendre(verifier((p) => {
        entites(p).Structure.relations.mere = { kind: 'manyToOne', target: 'Structure', required: true };
        for (const ligne of rh(p).data.get('structures').document.rows) ligne.mere = 'DG'; // le jeu d'essai reste complet
        org(p).parent = 'mere';
      }), { code: 'organisation-incoherente', fichier: RH, chemin: '/organization/parent' });
      assert.match(message, /est obligatoire : une structure racine n'aurait pas de parent/);
    });

    test('niveau qui n\'est pas une énumération', () => {
      attendre(verifier((p) => { org(p).level = 'libelle'; }), { code: 'organisation-incoherente', fichier: RH, chemin: '/organization/level' });
    });

    test('rattachement vers une autre entité', () => {
      attendre(verifier((p) => {
        entites(p).Agent.relations.suppleant = { kind: 'manyToOne', target: 'Agent' };
        org(p).members.structure = 'suppleant';
      }), { code: 'organisation-incoherente', fichier: RH, chemin: '/organization/members/structure' });
    });

    test('sans niveau : accepté', () => {
      assert.deepEqual(verifier((p) => { delete org(p).level; }).anomalies, []);
    });
  });

  describe('projet', () => {
    test('personnes qui ne sont pas les utilisateurs du projet (auth.user) : sur app.json', () => {
      const message = attendre(verifier((p) => { org(p).members = { entity: 'Structure', structure: 'parent' }; }),
        { code: 'organisation-incoherente', fichier: 'app.json', chemin: '/auth/user/entity' });
      assert.match(message, /les utilisateurs du projet sont des « rh-socle:Agent », mais l'organisation déclarée par « rh-socle » rattache des « rh-socle:Structure »/);
    });

    test('sans auth.user : le bloc seul ne donne aucune anomalie d\'organisation', () => {
      const r = verifier((p) => { delete p.app.auth.user; });
      assert.deepEqual(r.anomalies.filter((a) => a.code === 'organisation-incoherente'), []);
    });

    test('deux organisations : sur la déclaration du second module dans app.json', () => {
      const message = attendre(verifier((p) => {
        const bis = structuredClone(rh(p));
        bis.nom = 'rh-bis';
        bis.module = { name: 'rh-bis', label: 'Socle RH bis', version: '1.0.0', exports: structuredClone(bis.module.exports), organization: structuredClone(org(p)) };
        bis.module.exports.roles = [];
        bis.module.exports.rules = [];
        bis.module.exports.events = [];
        bis.roles = null;
        bis.events = null;
        bis.features = new Map();
        bis.data = new Map();
        bis.fichiers = Object.fromEntries(Object.entries(bis.fichiers).map(([k, f]) => [k, f.replace('rh-socle', 'rh-bis')]));
        p.modules.set('rh-bis', bis);
        p.app.modules.catalog.push({ name: 'rh-bis', version: '^1.0' });
      }), { code: 'organisation-incoherente', fichier: 'app.json', chemin: '/modules/catalog/2' });
      assert.match(message, /« rh-bis » déclare une organisation, comme « rh-socle » : un projet n'en a qu'une/);
    });
  });
});

test('renommage : le bloc organization suit l\'entité et ses membres (REFERENCES_NOYAU)', () => {
  // Le bloc n'est admis que dans un module du catalogue, que l'outillage ne renomme pas ; la règle de
  // CLAUDE.md vaut pour toute référence entre fichiers : on l'essaie sur un module local.
  const espace = clonerEspace(ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE }));
  espace.fichiers.get(MODULE).organization = { entity: 'Salle', parent: 'type', level: 'nom', members: { entity: 'Reservation', structure: 'salle' } };
  const { espace: apres } = appliquerOperations(espace, [
    { op: 'renommer', genre: 'entite', module: 'reservations', ancien: 'Salle', nouveau: 'Local' },
    { op: 'renommer', genre: 'membre', module: 'reservations', entite: 'Reservation', ancien: 'salle', nouveau: 'lieu' },
    { op: 'renommer', genre: 'membre', module: 'reservations', entite: 'Local', ancien: 'nom', nouveau: 'intitule' },
  ]);
  assert.deepEqual(apres.fichiers.get(MODULE).organization, { entity: 'Local', parent: 'type', level: 'intitule', members: { entity: 'Reservation', structure: 'lieu' } });
});

/** Ce que rh-socle 1.7.0 change au modèle résolu d'un projet resté valide avec la 1.4.2, et rien d'autre. */
const DIFFERENCES = [
  ['modules', 'rh-socle', 'version'],
  // Journal des modifications (1.7.0) : changes/1 fait passer un modèle de /1 à /2.
  ...['format', 'capabilities', 'timers', 'services'].map((cle) => [cle]),
  ...['Agent', 'Structure'].flatMap((e) => [['entities', `rh-socle:${e}`, 'behaviors', 'history'], ['moduleRoles', 'rh-socle:administrateur', 'entities', `rh-socle:${e}`, 'history']]),
  ['enums', 'rh-socle:NiveauStructure'],
  ['entities', 'rh-socle:Structure', 'members', 'niveau'],
  ...['fonction', 'poste', 'dateEmbauche', 'datePriseService'].map((nom) => ['entities', 'rh-socle:Agent', 'members', nom]),
  ['entities', 'rh-socle:Agent', 'constraints'],
  ['rules', 'rh-socle:myStructure'],
  ...['dateEmbauche', 'datePriseService'].map((nom) => ['moduleRoles', 'rh-socle:lecteur', 'entities', 'rh-socle:Agent', 'attributes', nom]),
  ...['consulter-agents', 'structures', 'agent-carriere'].map((nom) => ['features', `rh-socle:${nom}`, 'screens']),
  ...['agent-list', 'structure-list', 'agent-carriere'].map((nom) => ['screens', `rh-socle:${nom}`, 'content']),
  ['screens', 'rh-socle:agent-fiche'],
  ['screens', 'rh-socle:structure-fiche'],
];

describe('compatibilité', () => {
  const dossier = catalogueSansOrganisation();
  after(() => rmSync(dossier, { recursive: true, force: true }));

  for (const nom of PROJETS) {
    test(`${nom} : valide avec rh-socle 1.4.2 ; la 1.7.0 ne change le modèle résolu que par une liste fermée d'ajouts`, async () => {
      const ancien = await chargerProjet(join(racine, 'examples', nom), { catalogue: dossier });
      assert.equal(ancien.modules.get('rh-socle').module.version, '1.4.2');
      assert.equal(ancien.modules.get('rh-socle').module.organization, undefined);
      const verdict = verifierProjet(ancien);
      assert.equal(verdict.valide, true, formaterAnomalies(verdict.anomalies));
      const avant = resoudreProjet(ancien).modele;
      const apres = resoudreProjet(await chargerProjet(join(racine, 'examples', nom), { catalogue: CATALOGUE })).modele;
      assert.equal(avant.modules['rh-socle'].version, '1.4.2');
      assert.equal(apres.modules['rh-socle'].version, '1.7.0');
      assert.equal(avant.enums['rh-socle:NiveauStructure'], undefined);
      assert.deepEqual(apres.enums['rh-socle:NiveauStructure'].values.map((v) => v.code), ['DIRECTION', 'SERVICE', 'SITE', 'ANTENNE', 'UNITE']);
      assert.deepEqual(apres.entities['rh-socle:Structure'].members.niveau, { kind: 'attribute', type: 'enum', name: 'niveau', label: 'Niveau', enum: 'rh-socle:NiveauStructure' });
      // rh-socle 1.6.0 (docs/conception-rh-socle-1-6.md) : données du personnel facultatives, règle myStructure, fiches.
      for (const nom of ['fonction', 'poste', 'dateEmbauche', 'datePriseService']) assert.equal(apres.entities['rh-socle:Agent'].members[nom].required, undefined, nom);
      // Ramener ces seules différences à leur valeur d'avant rend le modèle d'avant, octet pour octet.
      const ramene = structuredClone(apres);
      for (const chemin of DIFFERENCES) {
        const dernier = chemin.at(-1);
        const [cible, origine] = [ramene, avant].map((m) => chemin.slice(0, -1).reduce((o, cle) => o?.[cle], m));
        if (!cible) continue;
        if (origine && dernier in origine) cible[dernier] = origine[dernier];
        else delete cible[dernier];
      }
      ramene.toImplement = ramene.toImplement.filter((t) => t.element !== 'rh-socle:rules.myStructure');
      assert.equal(JSON.stringify(ramene), JSON.stringify(avant));
      assert.equal(apres.organization, undefined);
    });
  }
});
