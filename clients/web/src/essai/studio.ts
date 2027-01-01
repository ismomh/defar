// L'application à côté du modèle (docs/conception-aider-l-analyste.md, section 3) : affichée dans un cadre du studio, elle
// relit sa description quand il le dit, sans recharger la page, et montre où est ce qui vient de changer. Les deux pages
// n'ont pas la même origine et n'échangent que ces deux messages ; celle du studio est donnée par le serveur de l'essai.
import type { MetaPublique } from '../api/types';

/** Du studio vers l'application : la personne à jouer, et s'il faut relire (`vise` : ce que la saisie a touché). */
export interface Demande { personne?: string; relire?: boolean; vise?: { champ?: string; transition?: string } | null }
/** De l'application vers le studio : elle est prête, avec les personnes du jeu d'essai et celle qui est jouée. */
export interface Annonce { personnes: { id: string; label: string }[]; personne: string | null }

const origineDuStudio = (publique: Pick<MetaPublique, 'trial' | 'studio'>): string | null => (publique.trial ? publique.studio?.origine ?? null : null);
/** À côté du modèle : dans un cadre, et l'essai est mené par un studio. */
export const aCoteDuStudio = (publique: Pick<MetaPublique, 'trial' | 'studio'>, fenetre: Window = window): boolean => {
  if (!origineDuStudio(publique) || fenetre.parent === fenetre) return false;
  // Un cadre de même origine est la page d'essai du Studio Web, pas le studio.
  try { return !fenetre.frameElement; } catch { return true; }
};

export function annoncer(publique: MetaPublique, annonce: Annonce, fenetre: Window = window): void {
  if (aCoteDuStudio(publique, fenetre)) fenetre.parent.postMessage({ defar: 'pret', ...annonce }, origineDuStudio(publique)!);
}

/** Demande au studio, à côté ou dans son onglet, d'ouvrir une de ses pages, ou lui dit que le brouillon vient de changer. */
const fenetreDuStudio = (publique: MetaPublique, fenetre: Window): Window | null => {
  if (aCoteDuStudio(publique, fenetre)) return fenetre.parent;
  return origineDuStudio(publique) && fenetre.opener && fenetre.parent === fenetre ? fenetre.opener as Window : null;
};
/** Le studio est-il à portée : à côté, ou dans l'onglet qui a ouvert celui-ci ? Sinon, ses pages s'ouvrent par un lien. */
export const studioAPortee = (publique: MetaPublique, fenetre: Window = window): boolean => fenetreDuStudio(publique, fenetre) !== null;
/** Rend vrai si le studio a répondu ; un onglet fermé, rechargé ou parti ailleurs ne répond pas. */
export function versLeStudio(publique: MetaPublique, demande: { defar: 'ouvrir'; adresse: string } | { defar: 'change' }, fenetre: Window = window): Promise<boolean> {
  const studio = fenetreDuStudio(publique, fenetre);
  if (!studio) return Promise.resolve(false);
  return new Promise((dire) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); dire(true); };
    window.setTimeout(() => { port1.close(); dire(false); }, 1000);
    studio.postMessage(demande, origineDuStudio(publique)!, [port2]);
  });
}

/** Écoute le studio, et lui seul : même fenêtre, même origine. Rend de quoi cesser. */
export function ecouterLeStudio(publique: MetaPublique, recevoir: (d: Demande) => void, fenetre: Window = window): () => void {
  if (!aCoteDuStudio(publique, fenetre)) return () => undefined;
  const lire = (m: MessageEvent) => {
    if (m.source !== fenetre.parent || m.origin !== origineDuStudio(publique) || m.data?.defar !== 'relire') return;
    const { personne, relire, vise } = m.data as Demande;
    recevoir({ ...(typeof personne === 'string' ? { personne } : {}), relire: relire === true, vise: vise ?? null });
  };
  fenetre.addEventListener('message', lire);
  return () => fenetre.removeEventListener('message', lire);
}

/** Entoure un moment ce que la saisie vient de toucher ; rien si l'écran ouvert ne le montre pas. */
export function montrer(vise: Demande['vise']): void {
  const cible = vise?.transition ? `[data-transition="${CSS.escape(vise.transition)}"]` : vise?.champ ? `[data-champ="${CSS.escape(vise.champ)}"], [data-champ^="${CSS.escape(vise.champ)}."]` : null;
  const trouves = cible ? [...document.querySelectorAll<HTMLElement>(cible)].filter((e) => e.offsetParent !== null).slice(0, 2) : [];
  trouves[0]?.scrollIntoView({ block: 'nearest' });
  for (const e of trouves) { e.classList.add('df-vient-de-changer'); window.setTimeout(() => e.classList.remove('df-vient-de-changer'), 2600); }
}
