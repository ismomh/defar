// Studio, client : passage au nouveau studio pendant la refonte (../refonte.js). Une personne le choisit pour son
// navigateur ; les pages déjà refaites s'ouvrent alors dans le nouveau client, à la même adresse, les autres ici.
import { CLE_NOUVEAU, DOSSIER_NOUVEAU, PAGES_REFAITES } from '../refonte.js';
import { route } from './etat.js';

/** Le serveur a de quoi servir le nouveau client (marque posée par page.js). */
export const nouveauServi = () => document.documentElement.hasAttribute('data-nouveau-studio');
export const nouveauChoisi = () => { try { return localStorage.getItem(CLE_NOUVEAU) === 'oui'; } catch { return false; } };

const ouvrir = (ancre) => location.replace(`${location.pathname}${DOSSIER_NOUVEAU}${location.search}${ancre}`);

/**
 * Ouvre la page de l'adresse dans le nouveau studio si la personne l'a choisi et si elle est refaite. Rend vrai s'il part.
 * `attendre` rend une promesse tenue quand les saisies déjà parties sont enregistrées : elles le sont avant de quitter la page.
 */
export function passerAuNouveau(attendre) {
  if (!nouveauServi() || !nouveauChoisi() || !PAGES_REFAITES.includes(route().vue)) return false;
  attendre().finally(() => ouvrir(location.hash));
  return true;
}

/** Prend le nouveau studio, ou le quitte. Pris depuis une page pas encore refaite, il s'ouvre sur la première qui l'est. */
export function basculerNouveau() {
  if (nouveauChoisi()) { localStorage.removeItem(CLE_NOUVEAU); return false; }
  localStorage.setItem(CLE_NOUVEAU, 'oui');
  ouvrir(PAGES_REFAITES.includes(route().vue) ? location.hash : `#/modele/${PAGES_REFAITES[0]}`);
  return true;
}
export const libelleDuPassage = () => (nouveauChoisi() ? 'Revenir à l\'ancien studio' : 'Essayer le nouveau studio');
