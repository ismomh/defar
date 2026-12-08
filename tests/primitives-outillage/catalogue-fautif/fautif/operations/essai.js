// Opérations du type « essai » (module fautif, tests) : une qui marche, les autres échouent chacune d'une façon.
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
  modifierEnPlace: { label: 'Modifier l\'élément reçu', appliquer: (element) => { element.valeur = 9; return element; } },
};
