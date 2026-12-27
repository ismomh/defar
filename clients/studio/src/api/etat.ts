// État de la page hors du modèle : Studio Web (personne, droit, main), liaison du flux, message de page. L'état du
// modèle, lui, vit dans TanStack Query (requetes.ts) et nulle part ailleurs.
import { creerMagasin, useMagasin } from '../magasin';
import { appelerStudio, PROJET_WEB } from './client';
import type { Main, Personne, ProjetWeb } from './types';

/** Contexte du Studio Web ; null dans le studio local. */
export const web = creerMagasin<ProjetWeb | null>(null);
export const useWeb = () => useMagasin(web);

/** Liaison du flux : « repli » se voit dans la barre. */
export const liaison = creerMagasin<'fermé' | 'ouvert' | 'repli' | 'périmé'>('fermé');

export interface Message { ton: 'info' | 'succes' | 'attention' | 'erreur'; titre: string; texte?: string; liens?: { libelle: string; href: string }[]; /** Repli sous le texte (fichiers écrits). */ detail?: { titre: string; texte: string } }
/** Message de page (action aboutie ou refusée), montré en tête du contenu jusqu'à la page suivante. */
export const message = creerMagasin<Message | null>(null);

/** Pourquoi le projet est en lecture, ou null : retiré, archivé, droit de lecteur, main d'une autre personne. */
export function lectureDe(w: ProjetWeb | null): 'retire' | 'archive' | 'lecteur' | 'main' | null {
  if (!w) return null;
  if (w.retire) return 'retire';
  if (w.archive) return 'archive';
  if (w.droit === 'lecteur') return 'lecteur';
  return w.main && w.main.id !== w.moi.id ? 'main' : null;
}

export const adresseProjetWeb = () => `/studio/projets/${PROJET_WEB}`;

let evenements = 0;
/** Un événement vient de donner la main : une lecture partie avant lui en porte l'état d'avant. */
export const perimerLecture = () => { evenements += 1; };

/** Relit le contexte du Studio Web (droit, version, main, demande), encore une fois s'il a changé pendant la lecture. */
export async function lireContexte(moi?: Personne): Promise<void> {
  if (!PROJET_WEB) return;
  const n = evenements;
  const p = await appelerStudio('GET', adresseProjetWeb());
  if (n !== evenements) return lireContexte(moi);
  web.poser((avant) => ({ ...(avant ?? {}), ...p, moi: moi ?? avant!.moi }));
}

/** La main sur le projet : la prendre, la rendre, la reprendre. */
export async function agirSurLaMain(action: 'prendre' | 'rendre' | 'reprendre'): Promise<void> {
  const { main } = await appelerStudio<{ main: Main | null }>('POST', `${adresseProjetWeb()}/main`, { action });
  web.poser((w) => (w ? { ...w, main } : w));
}
