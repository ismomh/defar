// Cloisonnement par structure, étape 7 (docs/conception-cloisonnement.md, sections 9 et 14 « Chaîne et outillage ») :
// renommage d'un segment de chemin de cloisonnement et d'un rôle à portée ou réservé, clé de structure de for
// (donnée, non suivie) ; opérations typées cloisonnerEntite, decloisonnerEntite, definirPortee, conditionnerRole et
// leur refus sans la capacité organization ; phrases de la comparaison ; assistant (schémas, périmètre, résumés,
// consigne, liens d'activation) ; matrice des rôles du studio (colonne « Portée », badge « réservé à … »).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clonerEspace, ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations, ErreurEdition, NOMS_OPERATIONS, proposer } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { REFERENCES_NOYAU } from '../src/references.js';
import { cibleDe, dansPerimetre, ouvrirSession, preparerProposition, resumerCatalogue, resumerProjet, SCHEMA_OPERATION } from '../src/assistant/outils.js';
import { CONSIGNE_SYSTEME } from '../src/assistant/moteurs/consigne.js';
import { vuesDroits } from '../src/studio/vues-droits.js';
import { pageDeRevue } from '../src/studio/revue.js';
import { texteCourtCondition, texteCourtPortee, lecteurAvecCatalogue } from '../src/phrases-cloisonnement.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-cloisonnement');
const SALLES = join(racine, 'examples/gestion-salles');
const epreuve = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
const salles = ouvrirEspace(SALLES, { catalogue: CATALOGUE });

const DOMAINE = 'modules/acces/domain.json';
const ROLES = 'modules/acces/roles.json';
const doc = (espace, fichier) => espace.fichiers.get(fichier);
const cles = (anomalies) => anomalies.map((a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}`).sort();
const refus = (code, motif) => (e) => e instanceof ErreurEdition && (!code || e.code === code) && (!motif || motif.test(e.message));
const resumes = (changements) => changements.map((c) => c.resume);

/** L'épreuve sans l'activation organization (et donc invalide) : de quoi éprouver les refus des opérations. */
function epreuveSansActivation() {
  const e = clonerEspace(epreuve);
  delete doc(e, 'app.json').activations;
  return e;
}

describe('renommage (section 9 « Renommage »)', () => {
  test('dataScope suit le genre « chemin » : un segment du milieu de chemin est renommé, mêmes anomalies qu\'avant', async () => {
    const motif = REFERENCES_NOYAU.domain.find((r) => r.motif === '/entities/{e}/behaviors/dataScope');
    assert.equal(motif.genre, 'chemin');
    const { espace, journal } = appliquerOperations(epreuve, [{ op: 'renommer', genre: 'membre', module: 'acces', entite: 'DemandeMateriel', ancien: 'demandeur', nouveau: 'beneficiaire' }]);
    const lieu = journal[0].modifications.find((m) => m.fichier === DOMAINE && m.chemin.join('/') === 'entities/DemandeMateriel/behaviors/dataScope');
    // Avec le genre « membre » d'avant cette étape, « demandeur.structure » n'était pas reconnu et restait tel quel.
    assert.deepEqual([lieu?.avant, lieu?.apres], ['demandeur.structure', 'beneficiaire.structure']);
    assert.equal(doc(espace, DOMAINE).entities.DemandeMateriel.behaviors.dataScope, 'beneficiaire.structure');
    assert.deepEqual(cles((await validerEspace(espace)).anomalies), cles((await validerEspace(epreuve)).anomalies));
  });

  test('relation directe de cloisonnement renommée : dataScope d\'un segment suit', async () => {
    const { espace } = appliquerOperations(epreuve, [{ op: 'renommer', genre: 'membre', module: 'acces', entite: 'Equipement', ancien: 'structure', nouveau: 'site' }]);
    assert.equal(doc(espace, DOMAINE).entities.Equipement.behaviors.dataScope, 'site');
    assert.deepEqual(cles((await validerEspace(espace)).anomalies), cles((await validerEspace(epreuve)).anomalies));
  });

  test('rôle réservé et à portée renommé : clé, for et scope gardés, rôles applicatifs suivis, phrase de renommage', async () => {
    const operation = { op: 'renommer', genre: 'role', module: 'acces', ancien: 'gestionnaire-materiel', nouveau: 'gestionnaire-moyens-site' };
    const { espace, journal } = appliquerOperations(epreuve, [operation]);
    const r = doc(espace, ROLES).roles['gestionnaire-moyens-site'];
    assert.deepEqual(r.scope, { level: 'SITE' });
    assert.ok(doc(espace, 'app.json').roles['gestionnaire-moyens'].includes.includes('acces:gestionnaire-moyens-site'));
    const { espace: e2 } = appliquerOperations(epreuve, [{ op: 'renommer', genre: 'role', module: 'acces', ancien: 'demandeur-nord', nouveau: 'demandeur-site-nord' }]);
    assert.deepEqual(doc(e2, ROLES).roles['demandeur-site-nord'].for, { structure: 'SITE-NORD', includeDescendants: true });
    assert.deepEqual(cles((await validerEspace(espace)).anomalies), cles((await validerEspace(epreuve)).anomalies));
    const [c] = comparer(epreuve, espace, { journal }).filter((x) => x.nature === 'renommage');
    assert.match(c.resume, /^Renommage du rôle « gestionnaire-materiel » en « gestionnaire-moyens-site »/);
  });

  test('bloc organization : ses cinq références sont au noyau (renommées par le genre de chacune)', () => {
    const motifs = REFERENCES_NOYAU.module.filter((r) => r.motif.startsWith('/organization/')).map((r) => `${r.motif} ${r.genre}`);
    assert.deepEqual(motifs, ['/organization/entity entite', '/organization/parent membre', '/organization/level membre',
      '/organization/members/entity entite', '/organization/members/structure membre']);
  });

  test('la clé de structure de for est une donnée : changer le code dans le jeu d\'essai n\'est pas suivi, structure-inconnue le dit', async () => {
    const indice = doc(epreuve, 'trial.json').data.findIndex((d) => d.entity === 'rh-socle:Structure');
    const ligne = doc(epreuve, 'trial.json').data[indice].rows.findIndex((r) => r.code === 'SITE-NORD');
    // Le code change dans le jeu d'essai (comme un renommage de la donnée) : les conditions for ne suivent pas.
    const r = await proposer(epreuve, [{ op: 'remplacer', fichier: 'trial.json', chemin: `/data/${indice}/rows/${ligne}/code`, valeur: 'SITE-N' }]);
    assert.equal(doc(r.espace, ROLES).roles['demandeur-nord'].for.structure, 'SITE-NORD', 'la condition n\'est pas récrite');
    const inconnues = r.introduites.filter((a) => a.code === 'structure-inconnue').map((a) => `${a.fichier} ${a.chemin}`).sort();
    assert.deepEqual(inconnues, [`${ROLES} /roles/chef-securite-nord/for/structure`, `${ROLES} /roles/demandeur-nord/for/structure`, `${ROLES} /roles/responsable-nord/for/structure`]);
  });
});

describe('opérations typées (section 9 « Opérations typées »)', () => {
  test('les quatre opérations existent, avec leurs schémas d\'outil et leurs paramètres obligatoires', () => {
    for (const nom of ['cloisonnerEntite', 'decloisonnerEntite', 'definirPortee', 'conditionnerRole']) {
      assert.ok(NOMS_OPERATIONS.includes(nom), nom);
      const s = SCHEMA_OPERATION.oneOf.find((x) => x.properties.op.const === nom);
      assert.ok(s, nom);
    }
    const requis = (nom) => SCHEMA_OPERATION.oneOf.find((x) => x.properties.op.const === nom).required;
    assert.deepEqual(requis('cloisonnerEntite'), ['op', 'module', 'entite', 'chemin', 'pourquoi']);
    assert.deepEqual(requis('conditionnerRole'), ['op', 'module', 'role', 'structure', 'pourquoi']);
    assert.deepEqual(requis('definirPortee'), ['op', 'module', 'role', 'portee', 'pourquoi']);
  });

  test('cloisonnerEntite et decloisonnerEntite : écrivent et retirent behaviors.dataScope', async () => {
    const { espace } = appliquerOperations(epreuve, [{ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'demandeur.structure' }]);
    assert.deepEqual(doc(espace, DOMAINE).entities.DemandeAcces.behaviors.dataScope, 'demandeur.structure');
    const r = await proposer(epreuve, [{ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'demandeur.structure' }]);
    // Décision 7 : chaque rôle qui touche l'entité doit recevoir sa portée ; l'opération ne l'invente pas.
    assert.deepEqual([...new Set(r.introduites.map((a) => a.code))], ['portee-non-declaree']);
    const { espace: e2 } = appliquerOperations(epreuve, [{ op: 'decloisonnerEntite', module: 'acces', entite: 'Equipement' }]);
    assert.deepEqual(doc(e2, DOMAINE).entities.Equipement.behaviors, { history: true }, 'le reste des comportements est gardé');
    delete doc(e2, DOMAINE).entities.Equipement.behaviors;
    const { espace: e3 } = appliquerOperations(e2, [{ op: 'cloisonnerEntite', module: 'acces', entite: 'Equipement', chemin: 'structure' }, { op: 'decloisonnerEntite', module: 'acces', entite: 'Equipement' }]);
    assert.equal(doc(e3, DOMAINE).entities.Equipement.behaviors, undefined, 'behaviors vide retiré');
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'decloisonnerEntite', module: 'acces', entite: 'DemandeAcces' }]), refus(undefined, /n'est pas cloisonnée/));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'cloisonnerEntite', module: 'acces', entite: 'Equipement', chemin: 'structure' }]), refus(undefined, /déjà cloisonnée/));
  });

  test('cloisonnerEntite refuse un chemin mal formé, une relation inconnue ou vers plusieurs', () => {
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'Demandeur..structure' }]), refus('parametres-invalides'));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'inconnue.structure' }]), refus('cloisonnement-chemin-invalide', /pas de relation « inconnue »/));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeMateriel', chemin: 'lignes' }]), refus('cloisonnement-chemin-invalide', /plusieurs enregistrements/));
  });

  test('definirPortee : chaque forme, juste après le libellé et la description ; null retire ; forme inconnue refusée', async () => {
    for (const portee of ['structure', 'descendants', 'all', { level: 'SERVICE' }]) {
      const { espace } = appliquerOperations(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee }]);
      const r = doc(espace, ROLES).roles.superviseur;
      assert.deepEqual(r.scope, portee);
      assert.deepEqual(Object.keys(r), ['label', 'description', 'scope', 'features', 'entities']);
    }
    const r = await proposer(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'controleur-materiel', portee: null }]);
    assert.equal(doc(r.espace, ROLES).roles['controleur-materiel'].scope, undefined);
    assert.deepEqual(r.introduites.map((a) => a.code), ['portee-non-declaree']);
    // Un niveau hors de l'énumération sort au validateur (niveau-inconnu), pas à l'opération.
    const n = await proposer(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: { level: 'PLANETE' } }]);
    assert.deepEqual(n.introduites.map((a) => a.code), ['niveau-inconnu']);
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'site' }]), refus('parametres-invalides'));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: { level: 'SITE', autre: 1 } }]), refus('parametres-invalides'));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'demandeur-materiel', portee: { level: 'SITE' } }]), refus(undefined, /déjà cette portée/));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: null }]), refus(undefined, /n'a pas de portée/));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'inconnu', portee: 'all' }]), refus(undefined, /n'existe pas/));
  });

  test('conditionnerRole : includeDescendants toujours écrit (false par défaut), avant scope ; null retire ; clé inconnue au validateur', async () => {
    const { espace } = appliquerOperations(epreuve, [
      { op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'all' },
      { op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: 'SITE-SUD' },
    ]);
    const r = doc(espace, ROLES).roles.superviseur;
    assert.deepEqual(r.for, { structure: 'SITE-SUD', includeDescendants: false });
    assert.deepEqual(Object.keys(r), ['label', 'description', 'for', 'scope', 'features', 'entities']);
    const { espace: e2 } = appliquerOperations(epreuve, [{ op: 'conditionnerRole', module: 'acces', role: 'responsable-nord', structure: 'SITE-NORD', includeDescendants: true }]);
    assert.deepEqual(doc(e2, ROLES).roles['responsable-nord'].for, { structure: 'SITE-NORD', includeDescendants: true });
    const { espace: e3 } = appliquerOperations(epreuve, [{ op: 'conditionnerRole', module: 'acces', role: 'responsable-nord', structure: null }]);
    assert.equal(doc(e3, ROLES).roles['responsable-nord'].for, undefined);
    const inconnue = await proposer(epreuve, [{ op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: 'SITE-OUEST', includeDescendants: true }]);
    assert.deepEqual(inconnue.introduites.map((a) => `${a.code} ${a.chemin}`), ['structure-inconnue /roles/superviseur/for/structure']);
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: '' }]), refus('parametres-invalides'));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: 'SITE-SUD', includeDescendants: 'oui' }]), refus('parametres-invalides'));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'conditionnerRole', module: 'acces', role: 'demandeur-nord', structure: 'SITE-NORD', includeDescendants: true }]), refus(undefined, /déjà réservé ainsi/));
    assert.throws(() => appliquerOperations(epreuve, [{ op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: null }]), refus(undefined, /réservé à aucune structure/));
  });

  test('sans la capacité organization : les écritures échouent en nommant activerCapacite, les retraits passent', () => {
    const sans = epreuveSansActivation();
    for (const op of [
      { op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'demandeur.structure' },
      { op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'all' },
      { op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: 'SITE-SUD' },
    ]) {
      assert.throws(() => appliquerOperations(sans, [op]),
        refus('capacite-non-activee', /demande la capacité « Organisation et cloisonnement » \(organization\), qui n'est pas activée : activez-la d'abord, dans la même proposition \(activerCapacite, capacité « organization »\)/), op.op);
    }
    // Retirer défait l'usage d'une capacité désactivée : permis.
    appliquerOperations(sans, [
      { op: 'decloisonnerEntite', module: 'acces', entite: 'Equipement' },
      { op: 'definirPortee', module: 'acces', role: 'controleur-materiel', portee: null },
      { op: 'conditionnerRole', module: 'acces', role: 'responsable-nord', structure: null },
    ]);
    // Activée dans la même proposition, avant : permis.
    const { espace } = appliquerOperations(salles, [
      { op: 'activerCapacite', capacite: 'organization' },
      { op: 'conditionnerRole', module: 'reservations', role: 'gestionnaire', structure: 'LOG' },
    ]);
    assert.deepEqual(doc(espace, 'modules/reservations/roles.json').roles.gestionnaire.for, { structure: 'LOG', includeDescendants: false });
  });
});

describe('comparaison (section 9 « Comparaison et studio »)', () => {
  const phrases = (ops, base = epreuve) => {
    const { espace, journal } = appliquerOperations(base, ops);
    return comparer(base, espace, { journal });
  };

  test('entité cloisonnée, décloisonnée, recloisonnée par un autre chemin ; libellés du chemin lus dans le catalogue', () => {
    const [ajout] = phrases([{ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'demandeur.structure' }]);
    assert.equal(ajout.nature, 'ajout');
    assert.equal(ajout.chemin, '/entities/DemandeAcces/behaviors/dataScope');
    assert.equal(ajout.resume, 'Les enregistrements de « Demande d\'accès » sont désormais cloisonnés par structure, suivant « Demandeur › structure ».');
    assert.match(ajout.details[0], /^Par un chemin, la structure suit la personne réaffectée/);
    assert.match(ajout.details[1], /doit déclarer sa portée/);
    const [retrait] = phrases([{ op: 'decloisonnerEntite', module: 'acces', entite: 'Equipement' }]);
    assert.equal(retrait.nature, 'suppression');
    assert.equal(retrait.resume, 'Les enregistrements de « Équipement » ne sont plus cloisonnés par structure : chaque rôle les voit selon ses seuls droits et filtres.');
    const [change] = phrases([{ op: 'remplacer', fichier: DOMAINE, chemin: '/entities/Equipement/behaviors/dataScope', valeur: 'structure.parent' }]);
    assert.equal(change.nature, 'modification');
    assert.match(change.resume, /^Les enregistrements de « Équipement » sont désormais cloisonnés suivant « [^»]+ › [^»]+ » \(au lieu de « [^»]+ »\)\.$/);
  });

  test('entité ajoutée déjà cloisonnée : le chemin est dans le résumé ; un autre comportement reste dit à part', () => {
    const [c] = phrases([{ op: 'ajouterEntite', module: 'acces', entite: 'Badge', definition: {
      label: { singular: 'Badge', plural: 'Badges' }, attributes: { numero: { type: 'text', label: 'Numéro' } },
      relations: { structure: { kind: 'manyToOne', target: 'rh-socle:Structure', label: 'Structure' } }, behaviors: { dataScope: 'structure' },
    } }]);
    assert.match(c.resume, /^Ajout de l'entité « Badge », 1 attribut, cloisonnée par structure suivant « Structure »\.$/);
    const r = phrases([{ op: 'remplacer', fichier: DOMAINE, chemin: '/entities/Equipement/behaviors', valeur: { dataScope: 'structure', audit: false } }]);
    assert.deepEqual(r.map((x) => x.nature), ['modification']);
    assert.doesNotMatch(r[0].resume, /cloisonn/);
  });

  test('portée : ajoutée (chaque forme), changée, retirée ; le niveau est nommé par son libellé, expliqué en détail', () => {
    const [structure] = phrases([{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'structure' }]);
    assert.equal(structure.resume, 'Le rôle « Superviseur des accès » voit désormais les enregistrements cloisonnés de sa seule structure de rattachement.');
    assert.equal(structure.chemin, '/roles/superviseur/scope');
    const [descendants] = phrases([{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'descendants' }]);
    assert.match(descendants.resume, /de sa structure de rattachement et des structures qui en dépendent\.$/);
    const [tout] = phrases([{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'all' }]);
    assert.match(tout.resume, /de toutes les structures, y compris les enregistrements sans structure\.$/);
    const [niveau] = phrases([{ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: { level: 'SITE' } }]);
    assert.equal(niveau.resume, 'Le rôle « Superviseur des accès » voit désormais les enregistrements cloisonnés de tout son niveau « Site ».');
    assert.match(niveau.details[0], /^Niveau « Site » : la structure de ce niveau/);
    const [change] = phrases([{ op: 'definirPortee', module: 'acces', role: 'gestionnaire-materiel', portee: 'descendants' }]);
    assert.equal(change.nature, 'modification');
    assert.match(change.resume, /\(au lieu de tout son niveau « Site »\)\.$/);
    const [retrait] = phrases([{ op: 'definirPortee', module: 'acces', role: 'controleur-materiel', portee: null }]);
    assert.equal(retrait.resume, 'Le rôle « Contrôleur des moyens » n\'a plus de portée : il ne voit plus aucun enregistrement cloisonné.');
  });

  test('condition de rattachement : ajoutée, élargie, retirée ; la clé est dite donnée', () => {
    const [ajout] = phrases([{ op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: 'SITE-SUD', includeDescendants: true }]);
    assert.equal(ajout.resume, 'Le rôle « Superviseur des accès » est désormais réservé aux personnes rattachées à la structure « SITE-SUD » ou à une structure qui en dépend : pour les autres, il n\'existe pas.');
    assert.match(ajout.details[0], /aucun renommage ne la suit/);
    const [elargi] = phrases([{ op: 'conditionnerRole', module: 'acces', role: 'responsable-nord', structure: 'SITE-NORD', includeDescendants: true }]);
    assert.equal(elargi.nature, 'modification');
    assert.match(elargi.resume, /\(au lieu de la structure « SITE-NORD » même \(sans les structures qui en dépendent\)\)/);
    const [retrait] = phrases([{ op: 'conditionnerRole', module: 'acces', role: 'responsable-nord', structure: null }]);
    assert.equal(retrait.resume, 'Le rôle « Responsable du site Nord » n\'est plus réservé à une structure : il vaut pour toute personne qui le porte.');
  });

  test('rôle ajouté avec condition et portée ; libellé changé seul : aucune phrase de cloisonnement', () => {
    const [c] = phrases([{ op: 'ajouter', fichier: ROLES, chemin: '/roles/veilleur', valeur: { label: 'Veilleur', for: { structure: 'SITE-EST', includeDescendants: false }, scope: 'structure', features: [] } }]);
    assert.equal(c.resume, 'Ajout du rôle « Veilleur », accès à 0 fonctionnalité, réservé aux personnes rattachées à la structure « SITE-EST » même (sans les structures qui en dépendent), voit les enregistrements cloisonnés de sa seule structure de rattachement.');
    const r = phrases([{ op: 'remplacer', fichier: ROLES, chemin: '/roles/demandeur-nord/label', valeur: 'Demandeur Nord' }]);
    assert.deepEqual(resumes(r), ['Modification du rôle « Demandeur Nord » : libellé : « Demandeur du site Nord » → « Demandeur Nord ».']);
  });

  test('activation de la capacité organization : phrase et exploitation tirées de CAPACITES_DU_NOYAU', () => {
    const [c] = phrases([{ op: 'activerCapacite', capacite: 'organization' }], salles);
    assert.match(c.resume, /capacité « Organisation et cloisonnement » activée/);
    assert.ok(c.details.some((d) => /^Exploitation : L'organigramme et le rattachement sont des données de l'application/.test(d)), c.details.join('\n'));
  });

  test('bloc organization d\'un descripteur : déclaré, retiré (comparaison générique, sans repli sur « propriété »)', () => {
    const e = clonerEspace(salles);
    const avant = clonerEspace(e);
    doc(e, 'modules/reservations/module.json').organization = { entity: 'Salle', parent: 'batiment', members: { entity: 'Salle', structure: 'batiment' } };
    const [c] = comparer(avant, e);
    assert.match(c.resume, /^Modification de la fiche du module « [^»]+ » : organisation déclarée : structures « Salle » reliées par « batiment »/);
    const [d] = comparer(e, avant);
    assert.match(d.resume, /organisation retirée : le module ne déclare plus l'arbre des structures\.$/);
  });
});

describe('assistant', () => {
  test('cible et périmètre : entité pour cloisonner, rôle pour la portée et la condition', () => {
    assert.deepEqual(cibleDe({ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'demandeur.structure' }), { module: 'acces', entite: 'DemandeAcces' });
    assert.deepEqual(cibleDe({ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'all' }), { module: 'acces', role: 'superviseur' });
    assert.deepEqual(cibleDe({ op: 'conditionnerRole', module: 'acces', role: 'superviseur', structure: 'SITE-SUD' }), { module: 'acces', role: 'superviseur' });
    assert.equal(dansPerimetre({ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'all' }, [{ module: 'acces' }]), false, 'toucher aux droits est un changement à part');
    assert.equal(dansPerimetre({ op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'all' }, [{ module: 'acces', role: 'superviseur' }]), true);
    assert.equal(dansPerimetre({ op: 'cloisonnerEntite', module: 'acces', entite: 'DemandeAcces', chemin: 'demandeur.structure' }, [{ module: 'acces', entite: 'DemandeAcces' }]), true);
  });

  test('signalements : décloisonner et retirer une portée ou une condition sont des suppressions', async () => {
    const p = await preparerProposition(epreuve, { demande: 'ouvrir', perimetre: [{ module: 'acces' }, { module: 'acces', role: 'controleur-materiel' }, { module: 'acces', role: 'responsable-nord' }, { module: 'acces', role: 'superviseur' }], operations: [
      { op: 'decloisonnerEntite', module: 'acces', entite: 'Equipement', pourquoi: 'demandé' },
      { op: 'definirPortee', module: 'acces', role: 'controleur-materiel', portee: null, pourquoi: 'demandé' },
      { op: 'conditionnerRole', module: 'acces', role: 'responsable-nord', structure: null, pourquoi: 'demandé' },
      { op: 'definirPortee', module: 'acces', role: 'superviseur', portee: 'all', pourquoi: 'demandé' },
    ] });
    assert.deepEqual(p.lignes.map((l) => l.signalements.includes('suppression')), [true, true, true, false]);
  });

  test('résumés : cloisonnement d\'une entité, portée et condition d\'un rôle ; organisation de rh-socle au catalogue', () => {
    const r = resumerProjet(epreuve).modules.acces;
    assert.equal(r.entites.DemandeMateriel.cloisonnement, 'demandeur.structure');
    assert.equal(r.entites.DemandeAcces.cloisonnement, undefined);
    assert.deepEqual(r.roles['gestionnaire-materiel'].portee, { level: 'SITE' });
    assert.deepEqual(r.roles['demandeur-nord'].reserveA, { structure: 'SITE-NORD', includeDescendants: true });
    assert.equal(r.roles.superviseur.portee, undefined);
    const rs = resumerProjet(salles).modules.reservations;
    assert.ok(Object.values(rs.roles).every((x) => !('portee' in x) && !('reserveA' in x)));
    const c = resumerCatalogue(CATALOGUE).modules['rh-socle'];
    assert.deepEqual(c.organisation, { entity: 'Structure', parent: 'parent', level: 'niveau', members: { entity: 'Agent', structure: 'structure' } });
    assert.equal(resumerCatalogue(CATALOGUE).modules.planification.organisation, undefined);
  });

  test('consigne : cloisonnerEntite, definirPortee, conditionnerRole et l\'activation d\'organization', () => {
    for (const mot of ['cloisonnerEntite', 'definirPortee', 'conditionnerRole', '« organization »', 'includeDescendants']) assert.ok(CONSIGNE_SYSTEME.includes(mot), mot);
  });

  test('liens d\'activation : la ligne qui réserve un rôle est liée à l\'activation ; l\'accepter seule est refusé en la nommant', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-cloisonnement-'));
    cpSync(SALLES, dossier, { recursive: true });
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = await session.proposer({ demande: 'réserver la gestion des salles au service logistique', perimetre: [{ application: true }, { module: 'reservations', role: 'gestionnaire' }], operations: [
      { op: 'activerCapacite', capacite: 'organization', pourquoi: 'la demande réserve un rôle à une structure' },
      { op: 'conditionnerRole', module: 'reservations', role: 'gestionnaire', structure: 'LOG', pourquoi: 'réservé au service logistique' },
    ] });
    assert.deepEqual(p.liens.map((l) => [l.activation, l.capacite, l.lignes]), [[0, 'organization', [1]]]);
    await assert.rejects(session.accepter(p.id, [1]), (e) => {
      assert.equal(e.code, 'activation-ecartee');
      assert.match(e.message, /acceptez aussi la ligne 0 .*qui active la capacité « Organisation et cloisonnement »/);
      return true;
    });
    assert.equal(session.proposition(p.id).statut, 'en attente');
  });
});

describe('studio : matrice des rôles (colonne « Portée », badge « réservé à … »)', () => {
  test('textes courts de la portée et de la condition', () => {
    const lire = lecteurAvecCatalogue(epreuve);
    assert.equal(texteCourtPortee({ level: 'SITE' }, lire), 'Tout son niveau « Site »');
    assert.equal(texteCourtPortee('structure', lire), 'Sa structure');
    assert.equal(texteCourtPortee(undefined, lire), null);
    assert.equal(texteCourtCondition({ structure: 'SITE-NORD', includeDescendants: true }), 'réservé à SITE-NORD et en dessous');
    assert.equal(texteCourtCondition({ structure: 'SITE-NORD', includeDescendants: false }), 'réservé à SITE-NORD');
  });

  test('changement de portée : la matrice change, la ligne porte sa portée avant et après et sa réserve', () => {
    const { espace } = appliquerOperations(epreuve, [{ op: 'definirPortee', module: 'acces', role: 'gestionnaire-materiel', portee: 'descendants' }]);
    const [d] = vuesDroits(epreuve, espace);
    assert.equal(d.fonctionnalites.avecPortee, true);
    const ligne = d.fonctionnalites.lignes.find((l) => l.role === 'gestionnaire-materiel');
    assert.deepEqual(ligne.portee, { avant: 'Tout son niveau « Site »', apres: 'Sa structure et en dessous', marque: 'modification' });
    const nord = d.fonctionnalites.lignes.find((l) => l.role === 'demandeur-nord');
    assert.deepEqual(nord.reserve, { avant: 'réservé à « Site Nord » et en dessous', apres: 'réservé à « Site Nord » et en dessous', marque: null, cle: 'SITE-NORD' });
    assert.deepEqual(nord.portee, { avant: null, apres: null, marque: null });
    // Page de revue exportée : la colonne et la pastille.
    const html = pageDeRevue({ app: { label: 'Épreuve' }, proposition: { id: 'p1', demande: 'portée', statut: 'en attente', lignes: [], operations: [] }, vues: { entites: [], workflows: [], ecrans: [], droits: [d] }, date: '2026-12-09T10:00:00Z' });
    assert.match(html, /<th scope="col">Portée<\/th>/);
    assert.match(html, /réservé à « Site Nord » et en dessous/);
    assert.match(html, /<strong>Sa structure et en dessous<\/strong>/);
  });

  test('projet sans portée ni condition : matrice inchangée (ni avecPortee, ni portee, ni reserve)', () => {
    const { espace } = appliquerOperations(salles, [{ op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles' }]);
    const [d] = vuesDroits(salles, espace);
    assert.equal(d.fonctionnalites.avecPortee, undefined);
    assert.ok(d.fonctionnalites.lignes.every((l) => !('portee' in l) && !('reserve' in l)));
  });
});
