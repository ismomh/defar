// Opérations typées de la reprise de données (docs/conception-reprise.md, section 13, étape 5) : la liste fermée
// (CSV seul en V1, compositions différées), chacune avec un cas valide et son résumé, ses refus codés, la capacité
// « import » exigée (les retraits passent sans elle), l'aller et retour qui reconstruit la déclaration du projet
// d'épreuve à l'identique, le renommage d'une reprise et leur place dans l'assistant.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, clonerEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition, NOMS_OPERATIONS } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { schemaOperations } from '../src/assistant/outils.js';
import { verifierPourAssistant } from '../src/assistant/scenarios.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const epreuve = ouvrirEspace(join(racine, 'examples/epreuve-reprise'), { catalogue: CATALOGUE });
const M = 'fournitures';
const IMPORTS = `modules/${M}/imports.json`;
const ROLES = `modules/${M}/roles.json`;
const lire = (espace, fichier) => espace.fichiers.get(fichier);

export const OPERATIONS_REPRISE = [
  'ajouterReprise', 'modifierReprise', 'supprimerReprise', 'lierColonne', 'delierColonne', 'definirCorrespondanceDeValeurs',
  'fixerValeur', 'retirerValeurFixe', 'admettreEtat', 'retirerEtat', 'ouvrirCircuitsALaReprise', 'nePasOuvrirCircuitsALaReprise',
  'exempterDeControle', 'leverExemption', 'autoriserReprise', 'retirerAutorisationDeReprise', 'deposerFichierDImport',
];

async function valide(espace, operations) {
  const p = await proposer(espace, operations);
  assert.deepEqual(p.introduites, [], formaterAnomalies(p.introduites));
  return { ...p, resumes: p.changements.map((c) => c.resume) };
}

function refus(espace, operation, code, message) {
  assert.throws(() => appliquerOperations(espace, [operation]), (e) => {
    assert.ok(e instanceof ErreurEdition, String(e));
    assert.equal(e.code, code, `${operation.op} : ${e.message}`);
    if (message) assert.match(e.message, message);
    return true;
  });
}

/** Le projet d'épreuve sans la reprise « demandes » (ni son autorisation) : on la reconstruit par les opérations. */
function sansDemandes() {
  const copie = clonerEspace(epreuve);
  delete lire(copie, IMPORTS).imports.demandes;
  const r = lire(copie, ROLES).roles.repreneur;
  r.imports = r.imports.filter((x) => x !== 'demandes');
  return copie;
}

/** Les opérations qui reconstruisent la reprise « demandes » telle que la déclare le projet d'épreuve. */
const RECONSTRUCTION = [
  { op: 'ajouterReprise', module: M, reprise: 'demandes', label: 'Demandes de l\'ancien registre', entite: 'Demande', source: { encoding: 'utf-8', separator: ';' } },
  { op: 'modifierReprise', module: M, reprise: 'demandes', changements: { match: ['numeroAncien'], onExisting: 'update' } },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'N° registre', membre: 'numeroAncien' },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Référence', membre: 'numero' },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Objet', membre: 'objet' },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Date de la demande', membre: 'dateOrigine', formats: { dateFormat: 'DD/MM/YYYY' } },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Date du besoin', membre: 'dateBesoin', formats: { dateFormat: 'DD/MM/YYYY' } },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Demandeur (matricule)', membre: 'demandeur' },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Catégorie', membre: 'categorie' },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Montant estimé', membre: 'montant', formats: { decimal: ',', thousands: ' ' } },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Urgent', membre: 'urgent', formats: { true: ['Oui'], false: ['Non'] } },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Statut', membre: 'statut' },
  { op: 'definirCorrespondanceDeValeurs', module: M, reprise: 'demandes', colonne: 'Statut', valeurs: { Validée: 'VALIDEE', Refusée: 'REFUSEE', 'En attente': 'SOUMISE' } },
  { op: 'lierColonne', module: M, reprise: 'demandes', colonne: 'Motif du refus', membre: 'motifRefus' },
  { op: 'fixerValeur', module: M, reprise: 'demandes', membre: 'origine', valeur: 'ANCIEN_REGISTRE' },
  { op: 'admettreEtat', module: M, reprise: 'demandes', membre: 'statut', etat: 'VALIDEE' },
  { op: 'admettreEtat', module: M, reprise: 'demandes', membre: 'statut', etat: 'REFUSEE' },
  { op: 'admettreEtat', module: M, reprise: 'demandes', membre: 'statut', etat: 'SOUMISE' },
  { op: 'ouvrirCircuitsALaReprise', module: M, reprise: 'demandes', auteur: 'demandeur' },
  { op: 'exempterDeControle', module: M, reprise: 'demandes', membre: 'dateBesoin' },
  { op: 'autoriserReprise', module: M, role: 'repreneur', reprise: 'demandes' },
];

describe('opérations de la reprise : la liste', () => {
  test('les dix-sept opérations sont des opérations du noyau, avec un schéma pour l\'assistant', () => {
    const schemas = JSON.stringify(schemaOperations());
    for (const op of OPERATIONS_REPRISE) {
      assert.ok(NOMS_OPERATIONS.includes(op), op);
      assert.ok(schemas.includes(`"${op}"`), `schéma de ${op}`);
    }
    assert.match(schemas, /"reprise"/);
  });
});

describe('opérations de la reprise : aller et retour', () => {
  test('les opérations reconstruisent la reprise « demandes » du projet d\'épreuve à l\'identique, sans anomalie', async () => {
    const { espace, resumes } = await valide(sansDemandes(), RECONSTRUCTION);
    assert.deepEqual(lire(espace, IMPORTS).imports.demandes, lire(epreuve, IMPORTS).imports.demandes);
    assert.deepEqual(lire(espace, ROLES).roles.repreneur.imports.sort(), lire(epreuve, ROLES).roles.repreneur.imports.sort());
    const texte = resumes.join('\n');
    assert.match(texte, /Ajout de la reprise « Demandes de l'ancien registre », qui remplit « Demande de fournitures »/);
    assert.match(texte, /peut désormais lancer la reprise « Demandes de l'ancien registre »/);
  });

  test('chaque changement d\'une reprise existante a sa phrase', async () => {
    const R = { module: M, reprise: 'demandes' };
    const cas = [
      [{ op: 'lierColonne', ...R, colonne: 'Date de la demande', membre: 'dateOrigine', formats: { dateFormat: 'YYYY-MM-DD' } }, /La colonne « Date de la demande » remplit .* année-mois-jour/],
      [{ op: 'delierColonne', ...R, colonne: 'Motif du refus' }, /« Motif du refus » n'est plus liée/],
      [{ op: 'definirCorrespondanceDeValeurs', ...R, colonne: 'Statut', valeurs: { Validée: 'VALIDEE', Refusée: 'REFUSEE', 'En attente': 'SOUMISE', Soumise: 'SOUMISE' } }, /Soumise → Soumise/],
      [{ op: 'retirerValeurFixe', ...R, membre: 'origine' }, /plus de valeur fixe pour « Origine »/],
      [{ op: 'retirerEtat', ...R, membre: 'statut', etat: 'SOUMISE' }, /« Statut » : états admis Validée, Refusée/],
      [{ op: 'nePasOuvrirCircuitsALaReprise', ...R }, /ne s'ouvrent plus à la reprise/],
      [{ op: 'leverExemption', ...R, membre: 'dateBesoin' }, /exemption levée/],
      [{ op: 'modifierReprise', ...R, changements: { label: 'Demandes de l\'ancien outil' } }, /s'appelle désormais « Demandes de l'ancien outil »/],
      [{ op: 'modifierReprise', ...R, changements: { source: { encoding: 'windows-1252' } } }, /UTF-8 → fichier CSV séparé par des points-virgules, Windows-1252/],
      [{ op: 'retirerAutorisationDeReprise', module: M, role: 'repreneur', reprise: 'demandes' }, /ne peut plus lancer la reprise/],
    ];
    for (const [operation, motif] of cas) {
      const { changements } = await proposer(epreuve, [operation]);
      assert.ok(changements.some((c) => motif.test(c.resume)), `${operation.op} : ${changements.map((c) => c.resume).join(' | ')}`);
    }
  });

  test('supprimer une reprise retire ses autorisations ; ses scénarios sortent en anomalies', async () => {
    const p = await proposer(epreuve, [{ op: 'supprimerReprise', module: M, reprise: 'categories' }]);
    assert.equal(lire(p.espace, IMPORTS).imports.categories, undefined);
    assert.ok(!lire(p.espace, ROLES).roles.repreneur.imports.includes('categories'));
    assert.deepEqual(p.journal[0].autorisationsRetirees, ['repreneur']);
    assert.ok(p.introduites.length > 0, 'le scénario qui cite la reprise devient une anomalie');
    assert.ok(p.changements.some((c) => /Suppression de la reprise « Catégories de l'ancien registre »/.test(c.resume)));
  });

  test('renommer une reprise met à jour ses autorisations et les étapes import de ses scénarios', async () => {
    const { espace } = await valide(epreuve, [{ op: 'renommer', genre: 'reprise', module: M, ancien: 'demandes', nouveau: 'demandes-anciennes' }]);
    // La trace part à la base : les lots déjà appliqués suivent (Correspondance.reprises de spring-react).
    assert.deepEqual(espace.fichiers.get('renames.json').renames, [{ kind: 'import', module: M, from: 'demandes', to: 'demandes-anciennes' }]);
    assert.ok(lire(espace, IMPORTS).imports['demandes-anciennes']);
    assert.ok(lire(espace, ROLES).roles.repreneur.imports.includes('demandes-anciennes'));
    const etapes = [...espace.fichiers].filter(([f]) => f.endsWith('/scenarios.json')).flatMap(([, d]) => d.scenarios.flatMap((s) => s.steps ?? [])).filter((e) => e.import);
    assert.ok(etapes.every((e) => !/(^|:)demandes$/.test(e.import)));
  });
});

describe('opérations de la reprise : refus', () => {
  const R = { module: M, reprise: 'demandes' };
  test('refus codés', () => {
    refus(epreuve, { op: 'ajouterReprise', module: M, reprise: 'demandes', label: 'x', entite: 'Demande' }, 'reprise-existante');
    refus(epreuve, { op: 'ajouterReprise', module: M, reprise: 'autre', label: 'x', entite: 'Demande', source: { format: 'xlsx' } }, 'format-non-pris-en-charge');
    refus(epreuve, { op: 'lierColonne', module: M, reprise: 'inconnue', colonne: 'A', membre: 'objet' }, 'reprise-inconnue');
    refus(epreuve, { op: 'lierColonne', ...R, colonne: 'A', membre: 'inconnu' }, 'membre-inconnu');
    refus(epreuve, { op: 'lierColonne', ...R, colonne: ' A', membre: 'objet' }, 'parametres-invalides');
    refus(epreuve, { op: 'lierColonne', ...R, colonne: 'A', membre: 'objet', formats: { values: {} } }, 'parametres-invalides', /definirCorrespondanceDeValeurs/);
    refus(epreuve, { op: 'delierColonne', ...R, colonne: 'Absente' }, 'colonne-non-liee');
    refus(epreuve, { op: 'definirCorrespondanceDeValeurs', ...R, colonne: 'Absente', valeurs: { a: 'B' } }, 'colonne-non-liee');
    refus(epreuve, { op: 'fixerValeur', ...R, membre: 'objet', valeur: 'x' }, 'membre-deja-rempli');
    refus(epreuve, { op: 'retirerValeurFixe', ...R, membre: 'objet' }, 'valeur-fixe-inconnue');
    refus(epreuve, { op: 'admettreEtat', ...R, membre: 'statut', etat: 'VALIDEE' }, 'etat-deja-admis');
    refus(epreuve, { op: 'retirerEtat', ...R, membre: 'statut', etat: 'BROUILLON' }, 'etat-non-admis');
    refus(epreuve, { op: 'exempterDeControle', ...R, membre: 'dateBesoin' }, 'deja-exempte');
    refus(epreuve, { op: 'exempterDeControle', ...R, membre: 'dateBesoin', regle: 'x' }, 'parametres-invalides');
    refus(epreuve, { op: 'leverExemption', ...R, membre: 'objet' }, 'exemption-inconnue');
    refus(epreuve, { op: 'autoriserReprise', module: M, role: 'repreneur', reprise: 'demandes' }, 'deja-autorise');
    refus(epreuve, { op: 'autoriserReprise', module: M, role: 'inconnu', reprise: 'demandes' }, 'role-inconnu');
    refus(epreuve, { op: 'modifierReprise', ...R, changements: { entity: 'CategorieFourniture' } }, 'propriete-reservee');
    refus(epreuve, { op: 'modifierReprise', ...R, changements: { correctClosed: { reason: ' ' } } }, 'parametres-invalides');
  });

  test('sans la capacité « import », les ajouts sont refusés ; les retraits passent', () => {
    const sans = clonerEspace(epreuve);
    const app = lire(sans, 'app.json');
    app.activations = Object.fromEntries(Object.entries(app.activations ?? {}).filter(([k]) => k !== 'import'));
    if (Array.isArray(app.capabilities)) app.capabilities = app.capabilities.filter((c) => c !== 'import');
    refus(sans, { op: 'lierColonne', ...R, colonne: 'Nouvelle', membre: 'objet' }, 'capacite-non-activee');
    refus(sans, { op: 'ajouterReprise', module: M, reprise: 'autre', label: 'x', entite: 'Demande' }, 'capacite-non-activee');
    assert.doesNotThrow(() => appliquerOperations(sans, [{ op: 'delierColonne', ...R, colonne: 'Objet' }]));
  });

  test('le dépôt d\'un fichier d\'import d\'essai est réservé à l\'analyste', () => {
    assert.throws(() => verifierPourAssistant({ operations: [{ op: 'deposerFichierDImport', module: M, depot: '0'.repeat(64), nom: 'x.csv', pourquoi: 'test' }] }, epreuve), (e) => e.code === 'reserve-a-l-analyste');
  });
});
