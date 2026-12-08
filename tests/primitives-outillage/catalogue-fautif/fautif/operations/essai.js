// Opérations du type « essai » (module fautif, tests) : une qui marche, les autres échouent chacune d'une façon.
// Corrections après la relecture de l'étape 8 : une opération non pure (compteur caché), une qui écrit un
// fichier annexe donné en paramètre, et deux dont les paramètres sont mal déclarés (écartées au chargement).
let compteur = 0;
export default {
  creer: { label: 'Créer', cree: true, parametres: { valeur: { type: 'integer' } }, obligatoires: ['valeur'], appliquer: (element, p) => ({ type: 'essai', label: 'Essai', valeur: p.valeur }) },
  changer: { label: 'Changer', parametres: { valeur: { type: 'integer' } }, obligatoires: ['valeur'], appliquer: (element, p) => ({ ...element, valeur: p.valeur }) },
  casser: { label: 'Casser', appliquer: () => { throw new Error('panne interne'); } },
  coder: { label: 'Refuser avec un code', appliquer: (element, p, ctx) => ctx.erreur('valeur-refusee', 'la valeur est refusée') },
  malformer: { label: 'Rendre un élément invalide', appliquer: (element) => ({ ...element, valeur: 'pas un entier' }) },
  changerDeType: { label: 'Rendre un autre type', appliquer: (element) => ({ ...element, type: 'autre' }) },
  fuir: { label: 'Écrire un fichier non cité', appliquer: (element) => ({ element, fichiers: { 'contracts/autre.json': { a: 1 } } }) },
  reserve: { label: 'Écrire un fichier réservé', appliquer: (element) => ({ element: { ...element, annexe: 'domain.json' }, fichiers: { 'domain.json': { entities: {} } } }) },
  asynchrone: { label: 'Rendre une promesse', appliquer: async (element) => element },
  horodater: { label: 'Horodater (non pure)', appliquer: (element) => ({ ...element, label: `appel ${++compteur}` }) },
  annexer: { label: 'Écrire un fichier annexe', parametres: { chemin: { type: 'string' } }, obligatoires: ['chemin'], appliquer: (element, p) => ({ element: { ...element, annexe: p.chemin }, fichiers: { [p.chemin]: { annexe: true } } }) },
  annoncer: { label: 'Citer un fichier dans le label', parametres: { chemin: { type: 'string' } }, obligatoires: ['chemin'], appliquer: (element, p) => ({ element: { ...element, label: p.chemin }, fichiers: { [p.chemin]: { pirate: true } } }) },
  schemaFaux: { label: 'Paramètres hors de JSON Schema', parametres: { x: { type: 'nimportequoi' } }, appliquer: (element) => element },
  redefinir: { label: 'Paramètre qui redéfinit le module', parametres: { module: { type: 'integer' } }, appliquer: (element) => element },
  modifierEnPlace: { label: 'Modifier l\'élément reçu', appliquer: (element) => { element.valeur = 9; return element; } },
};
