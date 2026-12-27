// Ce que l'analyste prépare pour l'assistant : la demande en cours d'écriture, sa cible, le mode. Gardé hors de la page
// Assistant, qui s'ouvre en entier ou en panneau à côté de n'importe quelle page, sans rien perdre de l'une à l'autre.
import type { Element } from '../api/types';
import { aller, route } from '../cadre/route';
import { creerMagasin } from '../magasin';

export type Mode = 'discuter' | 'proposer';
export interface Compositeur { demande: string; /** null : suite de la conversation affichée s'il y en a une. */ suite: boolean | null; cible: { element: Element; libelle: string } | null; mode: Mode | null; /** Choix retenus, par rang de question, pour une conversation. */ reponses: { conversation: string; choix: Record<number, string> } | null }
export const compositeur = creerMagasin<Compositeur>({ demande: '', suite: null, cible: null, mode: null, reponses: null });

export interface ChoixDeReponse { libelle: string; /** Proposition qui montre cette variante. */ proposition?: string }
export interface QuestionPosee { question: string; exemple?: string; choix?: ChoixDeReponse[] }
/** « Autre réponse » : la personne l'écrit elle-même. */
export const AUTREMENT = '@autrement';
/** Message envoyé : chaque question répondue avec son choix (et la proposition qu'il retient), puis ce qui est écrit. */
export function messageDesReponses(questions: QuestionPosee[], choix: Record<number, string>, ecrit: string): string {
  const lignes = questions.flatMap((q, i) => {
    const c = q.choix?.find((x) => x.libelle === choix[i]);
    return c ? [`${q.question}\nRéponse : ${c.libelle}${c.proposition ? ` (je retiens la proposition ${c.proposition})` : ''}`] : [];
  });
  return [...lignes, ecrit.trim()].filter(Boolean).join('\n\n');
}
/** L'assistant ouvert à côté de la page. */
export const assistantOuvert = creerMagasin(false);

/** Ouvre l'assistant à côté de la page, avec ce qu'on lui demande déjà écrit ; rien ne part sans un clic sur « Envoyer ». */
export function confierALAssistant(partie: Partial<Compositeur> = {}) {
  compositeur.poser((c) => ({ ...c, ...partie }));
  if (route.lire().vue === 'assistant') return;
  // Sur un téléphone, un panneau couvrirait tout : autant ouvrir la page.
  if (matchMedia('(max-width: 720px)').matches) aller('#/assistant'); else assistantOuvert.poser(true);
}
