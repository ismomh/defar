// Ce que l'analyste prépare pour l'assistant : la demande en cours d'écriture, sa cible, le mode. Gardé hors de la page
// Assistant, qui s'ouvre en entier ou en panneau à côté de n'importe quelle page, sans rien perdre de l'une à l'autre.
import type { Element } from '../api/types';
import { aller, route } from '../cadre/route';
import { creerMagasin } from '../magasin';

export type Mode = 'discuter' | 'proposer';
export interface Compositeur { demande: string; /** null : suite de la conversation affichée s'il y en a une. */ suite: boolean | null; cible: { element: Element; libelle: string } | null; mode: Mode | null }
export const compositeur = creerMagasin<Compositeur>({ demande: '', suite: null, cible: null, mode: null });
/** L'assistant ouvert à côté de la page. */
export const assistantOuvert = creerMagasin(false);

/** Ouvre l'assistant à côté de la page, avec ce qu'on lui demande déjà écrit ; rien ne part sans un clic sur « Envoyer ». */
export function confierALAssistant(partie: Partial<Compositeur> = {}) {
  compositeur.poser((c) => ({ ...c, ...partie }));
  if (route.lire().vue === 'assistant') return;
  // Sur un téléphone, un panneau couvrirait tout : autant ouvrir la page.
  if (matchMedia('(max-width: 720px)').matches) aller('#/assistant'); else assistantOuvert.poser(true);
}
