// Fiche ouverte sans quitter sa liste (décision DT-4) : dans un panneau à droite, non modal, ou au centre. C'est la
// même fiche, au même endroit de l'arbre : passer de l'un à l'autre garde la saisie en cours.
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Tooltip } from 'antd';
import { CloseOutlined, DownOutlined, UpOutlined } from '@ant-design/icons';
import { affichage, LARGEUR_MINIMALE, useAffichage, useAffichageDEcran } from '../theme/affichage';
import { useMedia } from '../theme/apparence';
import { ChoixDuConteneur } from './Conteneurs';
import { useEcran } from './contexte';
import { Separateur } from './Separateur';

/** Place réservée par la coquille, à droite du contenu. */
export const PLACE_DU_PANNEAU = 'df-emplacement-du-panneau';
const SURGISSANTS = '.ant-modal-wrap, .ant-dropdown, .ant-popover, .ant-select-dropdown, .ant-picker-dropdown';

/** Une fenêtre, un menu ou une liste est ouvert par-dessus : Échap et les flèches lui reviennent. */
export const surgissantOuvert = (): boolean => [...document.querySelectorAll<HTMLElement>(SURGISSANTS)]
  .some((e) => !/-hidden\b/.test(e.className) && e.style.display !== 'none');

/** Ce qu'une fiche au centre met hors d'atteinte, comme toute fenêtre modale. */
const DERRIERE = '.df-contenu, .df-menu, .df-entete, .df-essai, .df-evitement';

const suivreLaFenetre = (f: () => void) => {
  window.addEventListener('resize', f);
  return () => window.removeEventListener('resize', f);
};

export interface ProprietesDePanneau {
  /** Désignation de l'enregistrement, pour nommer le panneau. */
  nom: string;
  /** Rang dans la liste, null si la ligne n'est pas sur la page affichée. */
  rang: number | null;
  total: number;
  precedent: (() => void) | null;
  suivant: (() => void) | null;
  pleinePage: string;
  etatDePleinePage: unknown;
  fermer(): void;
  children: ReactNode;
}

export function Panneau({ nom, rang, total, precedent, suivant, pleinePage, etatDePleinePage, fermer, children }: ProprietesDePanneau) {
  const { ref } = useEcran();
  const { largeurDuPanneau } = useAffichage();
  const prefere = useAffichageDEcran(ref).conteneur;
  // Écran étroit : la fiche couvre la liste, il n'y a pas de conteneur à choisir.
  const large = useMedia('(min-width: 1025px)');
  const conteneur = large ? prefere : 'cote';
  const auCentre = conteneur === 'centre';
  const fenetre = useSyncExternalStore(suivreLaFenetre, () => window.innerWidth);
  const max = Math.max(LARGEUR_MINIMALE, Math.round(fenetre * 0.7));
  const [enReglage, setEnReglage] = useState<number | null>(null);
  const largeur = Math.min(enReglage ?? largeurDuPanneau ?? Math.min(Math.max(LARGEUR_MINIMALE, fenetre * 0.42), 640), max);
  const boite = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<HTMLElement | null>(null);
  useEffect(() => setPlace(document.getElementById(PLACE_DU_PANNEAU) ?? document.body), []);
  useEffect(() => {
    const echap = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || surgissantOuvert()) return;
      e.preventDefault();
      fermer();
    };
    // À la capture : le surgissant qu'Échap va fermer est encore là quand on regarde.
    document.addEventListener('keydown', echap, true);
    return () => document.removeEventListener('keydown', echap, true);
  }, [fermer]);
  // Ce que le panneau recouvre reste atteignable : la liste défile d'autant (styles.css).
  useEffect(() => {
    if (!place || !large || auCentre) return undefined;
    const racine = document.documentElement;
    racine.style.setProperty('--df-recouvrement', `${largeur}px`);
    return () => { racine.style.removeProperty('--df-recouvrement'); };
  }, [auCentre, large, largeur, place]);
  useEffect(() => {
    if (!place || !auCentre) return undefined;
    const derriere = [...document.querySelectorAll<HTMLElement>(DERRIERE)].filter((e) => !e.inert);
    for (const e of derriere) e.inert = true;
    if (!boite.current?.contains(document.activeElement)) boite.current?.focus();
    return () => { for (const e of derriere) e.inert = false; };
  }, [auCentre, place]);
  if (!place) return null;
  return createPortal(
    <>
    {auCentre ? <div className="df-voile-de-fiche" onClick={fermer} aria-hidden="true" /> : null}
    <div
      key="fiche"
      ref={boite}
      className={`df-panneau df-panneau-${conteneur}`}
      role={auCentre ? 'dialog' : 'complementary'}
      aria-modal={auCentre || undefined}
      aria-label={nom ? `Fiche ${nom}` : 'Fiche'}
      tabIndex={-1}
      style={large && !auCentre ? { '--df-largeur-du-panneau': `${largeur}px` } as CSSProperties : undefined}
    >
      {large && !auCentre ? (
        <Separateur nom="Largeur de la fiche" largeur={largeur} min={LARGEUR_MINIMALE} max={max} regler={setEnReglage} finir={(l) => { setEnReglage(null); affichage.changerLaLargeur(l); }} />
      ) : null}
      <div className="df-panneau-barre">
        <Tooltip title="Précédent"><Button type="text" size="small" icon={<UpOutlined aria-hidden />} aria-label="Élément précédent" disabled={!precedent} onClick={precedent ?? undefined} /></Tooltip>
        <Tooltip title="Suivant"><Button type="text" size="small" icon={<DownOutlined aria-hidden />} aria-label="Élément suivant" disabled={!suivant} onClick={suivant ?? undefined} /></Tooltip>
        {rang !== null ? <span className="df-panneau-rang">{rang} sur {total}</span> : null}
        <span className="df-panneau-fin">
          <ChoixDuConteneur actuel={conteneur} choisir={large ? (c) => affichage.changerLEcran(ref, { conteneur: c }) : null} pleinePage={{ adresse: pleinePage, etat: etatDePleinePage }} />
          <Tooltip title="Fermer (Échap)"><Button type="text" size="small" icon={<CloseOutlined aria-hidden />} aria-label="Fermer la fiche" onClick={fermer} /></Tooltip>
        </span>
      </div>
      <div className="df-panneau-corps">{children}</div>
    </div>
    </>,
    place,
  );
}
