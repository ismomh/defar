// Studio, client : retour au nouveau studio, servi par défaut à la même adresse (../refonte.js).
import { ANCIEN } from '../refonte.js';

/** Le serveur a de quoi servir le nouveau client (marque posée par page.js). */
export const nouveauServi = () => document.documentElement.hasAttribute('data-nouveau-studio');

/** Ouvre la page de l'adresse dans le nouveau studio, une fois les saisies déjà parties enregistrées. */
export async function revenirAuNouveau() {
  // Chargé au clic : saisie.js importe contexte.js, qui importe ce module.
  const { apresLesSaisies } = await import('./saisie.js');
  await apresLesSaisies().catch(() => {});
  const parametres = new URLSearchParams(location.search);
  parametres.delete(ANCIEN);
  location.assign(`${location.pathname}${parametres.size ? `?${parametres}` : ''}${location.hash}`);
}
export const LIBELLE_DU_PASSAGE = 'Revenir au nouveau studio';
