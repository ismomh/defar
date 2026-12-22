// Largeur d'une fiche posée à droite de sa liste : celle de l'utilisateur, sinon une part de la fenêtre, dans des bornes
// qui laissent toujours une liste lisible.
import { useState, useSyncExternalStore } from 'react';
import { affichage, LARGEUR_MINIMALE, useAffichage, type LargeurReglee } from '../theme/affichage';

/** Ce qu'il faut garder à la liste et au menu quand la fiche la rétrécit. */
const RESERVE_DE_LA_LISTE = 640;

const suivreLaFenetre = (f: () => void) => {
  window.addEventListener('resize', f);
  return () => window.removeEventListener('resize', f);
};

export interface LargeurDeFiche { largeur: number; min: number; max: number; regler(l: number): void; finir(l: number): void }

export function useLargeurDeFiche(sorte: LargeurReglee): LargeurDeFiche {
  const gardee = useAffichage()[sorte];
  const fenetre = useSyncExternalStore(suivreLaFenetre, () => window.innerWidth);
  const [enReglage, setEnReglage] = useState<number | null>(null);
  const partagee = sorte === 'largeurPartagee';
  const max = Math.max(LARGEUR_MINIMALE, Math.round(partagee ? fenetre - RESERVE_DE_LA_LISTE : fenetre * 0.7));
  const proposee = partagee ? fenetre * 0.46 : Math.min(fenetre * 0.42, 640);
  return {
    largeur: Math.round(Math.min(Math.max(enReglage ?? gardee ?? proposee, LARGEUR_MINIMALE), max)),
    min: LARGEUR_MINIMALE,
    max,
    regler: setEnReglage,
    finir: (l) => { setEnReglage(null); affichage.changerLaLargeur(sorte, l); },
  };
}
