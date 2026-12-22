// Fiche ouverte à côté de sa liste (« Side Peek », décision DT-4) : non modale, la liste reste utilisable.
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { Button, Tooltip } from 'antd';
import { CloseOutlined, DownOutlined, ExpandAltOutlined, UpOutlined } from '@ant-design/icons';

/** Place réservée par la coquille, à droite du contenu. */
export const PLACE_DU_PANNEAU = 'df-emplacement-du-panneau';
const SURGISSANTS = '.ant-modal-wrap, .ant-dropdown, .ant-popover, .ant-select-dropdown, .ant-picker-dropdown';

/** Une fenêtre, un menu ou une liste est ouvert par-dessus : Échap et les flèches lui reviennent. */
export const surgissantOuvert = (): boolean => [...document.querySelectorAll<HTMLElement>(SURGISSANTS)]
  .some((e) => !/-hidden\b/.test(e.className) && e.style.display !== 'none');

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
  if (!place) return null;
  return createPortal(
    <aside className="df-panneau" aria-label={nom ? `Fiche ${nom}` : 'Fiche'} tabIndex={-1}>
      <div className="df-panneau-barre">
        <Tooltip title="Précédent"><Button type="text" size="small" icon={<UpOutlined aria-hidden />} aria-label="Élément précédent" disabled={!precedent} onClick={precedent ?? undefined} /></Tooltip>
        <Tooltip title="Suivant"><Button type="text" size="small" icon={<DownOutlined aria-hidden />} aria-label="Élément suivant" disabled={!suivant} onClick={suivant ?? undefined} /></Tooltip>
        {rang !== null ? <span className="df-panneau-rang">{rang} sur {total}</span> : null}
        <span className="df-panneau-fin">
          <Link className="df-panneau-plein" to={pleinePage} state={etatDePleinePage}><ExpandAltOutlined aria-hidden /> Ouvrir en pleine page</Link>
          <Tooltip title="Fermer (Échap)"><Button type="text" size="small" icon={<CloseOutlined aria-hidden />} aria-label="Fermer la fiche" onClick={fermer} /></Tooltip>
        </span>
      </div>
      <div className="df-panneau-corps">{children}</div>
    </aside>,
    place,
  );
}
