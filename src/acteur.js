// Personne qui agit (docs/conception-studio-web.md, section 4, « Auteur des actes ») : posée par le Studio Web autour
// d'une requête, lue par ce qui écrit une trace (étape, saisie, proposition, décision). En local, personne n'est posé :
// les traces n'ont pas de champ `acteur` et ne changent pas.
import { AsyncLocalStorage } from 'node:async_hooks';

const contexte = new AsyncLocalStorage();

/** Exécute `f` au nom d'une personne : { id (stable), nom (affiché) }, ou null. */
export const avecActeur = (acteur, f) => (acteur ? contexte.run({ id: acteur.id, nom: acteur.nom }, f) : f());
export const acteurCourant = () => contexte.getStore() ?? null;
/** Champ à étaler dans une trace : { acteur } ou rien. */
export const champActeur = () => { const acteur = acteurCourant(); return acteur ? { acteur } : {}; };

/** En-tête par lequel la passerelle nomme la personne au studio d'un projet. */
export const ENTETE_ACTEUR = 'x-defar-acteur';
export const ecrireActeur = ({ id, nom }) => Buffer.from(JSON.stringify({ id, nom })).toString('base64url');
export function lireActeur(valeur) {
  if (typeof valeur !== 'string') return null;
  try {
    const { id, nom } = JSON.parse(Buffer.from(valeur, 'base64url').toString('utf8'));
    return typeof id === 'string' && typeof nom === 'string' ? { id, nom } : null;
  } catch { return null; }
}
