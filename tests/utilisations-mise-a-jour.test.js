// Index « où est utilisé » mis à jour après une écriture (décision 16 de docs/conception-edition-directe.md) : les
// utilisations d'un fichier non écrit sont reprises, à contexte inchangé ; le résultat doit être celui d'un index
// recalculé en entier, pour chaque sorte de saisie des surfaces de l'étape 6 et pour les écritures qui changent le
// contexte (structure d'un domaine, règles, écrans).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { fichiersChanges, empreintesFichiers } from '../src/empreintes.js';
import { indexDesUtilisations } from '../src/utilisations.js';

const RACINE = join(fileURLToPath(import.meta.url), '..', '..');
const CATALOGUE = join(RACINE, 'examples/catalogue');

/** Forme comparable d'un index : clé → utilisations (sans ordre imposé entre fichiers). */
const forme = (index) => [...index.utilisations].map(([k, l]) => [k, l.map((u) => JSON.stringify(u)).sort()]).sort(([a], [b]) => a.localeCompare(b));

function verifier(projet, operations, { reprend }) {
  const avant = ouvrirEspace(join(RACINE, 'examples', projet), { catalogue: CATALOGUE });
  const precedent = indexDesUtilisations(avant);
  const { espace: apres } = appliquerOperations(avant, operations);
  const changes = fichiersChanges(empreintesFichiers(avant), empreintesFichiers(apres));
  assert.ok(changes.length > 0, 'l\'opération écrit au moins un fichier');
  const misAJour = indexDesUtilisations(apres, { precedent, changes });
  assert.deepEqual(forme(misAJour), forme(indexDesUtilisations(apres)));
  if (reprend) assert.ok(misAJour.reprises > 0, 'des fichiers non écrits sont repris');
  else assert.equal(misAJour.reprises, 0, 'le contexte a changé : tout est relu');
  return misAJour;
}

test('libellé d\'un attribut et d\'une entité, attribut simple ajouté : fichiers non écrits repris, même index', () => {
  verifier('guichet-epreuve', [{ op: 'modifierAttribut', module: 'acces', entite: 'ZoneDemandee', attribut: 'justification', changements: { label: 'Motif' } }], { reprend: true });
  verifier('gestion-salles', [{ op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { label: { singular: 'Local', plural: 'Locaux' } } }], { reprend: true });
  verifier('gestion-salles', [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'etage', definition: { type: 'integer', label: 'Étage' } }], { reprend: true });
  verifier('guichet-epreuve', [{ op: 'supprimerAttribut', module: 'acces', entite: 'ZoneDemandee', attribut: 'justification' }], { reprend: true });
});

test('structure d\'un domaine changée (relation ajoutée, attribut de type reference) : tout est relu, même index', () => {
  verifier('gestion-salles', [{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation', changements: { type: 'reference', reference: 'Salle' } }], { reprend: false });
  verifier('gestion-salles', [{ op: 'ajouterRelation', module: 'reservations', entite: 'Salle', relation: 'responsableSalle', definition: { kind: 'manyToOne', target: 'Salle', label: 'Salle voisine' } }], { reprend: false });
});

test('renommage d\'un attribut simple (plusieurs fichiers écrits, repris ailleurs) : même index que recalculé en entier', () => {
  verifier('gestion-salles', [{ op: 'renommer', genre: 'membre', module: 'reservations', entite: 'Salle', ancien: 'capacite', nouveau: 'places' }], { reprend: true });
});

test('sans index d\'avant ou sans fichiers écrits : calcul entier', () => {
  const espace = ouvrirEspace(join(RACINE, 'examples/gestion-salles'), { catalogue: CATALOGUE });
  assert.equal(indexDesUtilisations(espace).reprises, 0);
  assert.equal(indexDesUtilisations(espace, { precedent: indexDesUtilisations(espace) }).reprises, 0);
});

test('« où est utilisé » : un membre cité seulement dans les values d\'un constat history d\'un scénario', () => {
  const espace = ouvrirEspace(join(RACINE, 'examples/gestion-salles'), { catalogue: CATALOGUE });
  const fichier = 'modules/reservations/features/gerer-salles/scenarios.json';
  const doc = espace.fichiers.get(fichier);
  const membre = { sorte: 'membre', module: 'reservations', entite: 'Reservation', nom: 'commentaire' };
  const cite = (index) => index.pour(membre).some((l) => l.source.sorte === 'scenario' && l.source.nom === 'historique-seul');
  doc.scenarios.push({
    id: 'historique-seul', label: 'Essai',
    steps: [
      { as: 'moussa', create: 'Reservation', name: 'r', with: { objet: 'Essai', salle: 'Flamboyant', debut: '2027-01-14T09:00', fin: '2027-01-14T10:00', participants: 5 } },
      { as: 'moussa', read: 'r', expect: { history: { last: [{ kind: 'transition', values: { commentaire: 'x' } }] } } },
    ],
  });
  assert.equal(cite(indexDesUtilisations(espace)), true);
  // Sans le constat, le scénario ne cite plus le membre.
  delete doc.scenarios.at(-1).steps[1].expect;
  assert.equal(cite(indexDesUtilisations(espace)), false);
});
