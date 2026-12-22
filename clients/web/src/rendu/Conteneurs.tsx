// Une seule fiche, plusieurs conteneurs : le même choix partout, le conteneur courant marqué (maquette UX-RT, étape 2).
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Tooltip } from 'antd';
import { BorderOuterOutlined, ColumnWidthOutlined, ExpandOutlined, LayoutOutlined } from '@ant-design/icons';
import { CONTENEURS, type Conteneur } from '../theme/affichage';

export const LIBELLES_DE_CONTENEUR: Record<Conteneur, { libelle: string; action: string; icone: ReactNode }> = {
  cote: { libelle: 'À côté de la liste', action: 'Ouvrir à côté de la liste', icone: <LayoutOutlined aria-hidden /> },
  partage: { libelle: 'Vue partagée', action: 'Ouvrir en vue partagée', icone: <ColumnWidthOutlined aria-hidden /> },
  centre: { libelle: 'Au centre', action: 'Ouvrir au centre', icone: <BorderOuterOutlined aria-hidden /> },
};

interface Proprietes {
  /** Conteneur courant ; null en pleine page. */
  actuel: Conteneur | null;
  /** Null sur un écran étroit : seule la pleine page se propose. */
  choisir: ((conteneur: Conteneur) => void) | null;
  /** Lien vers la pleine page ; absent quand on y est. */
  pleinePage?: { adresse: string; etat: unknown };
}

export function ChoixDuConteneur({ actuel, choisir, pleinePage }: Proprietes) {
  return (
    <span className="df-choix-du-conteneur" role="group" aria-label="Où montrer la fiche">
      {(choisir ? CONTENEURS : []).map((c) => {
        const { libelle, action, icone } = LIBELLES_DE_CONTENEUR[c];
        return (
          <Tooltip key={c} title={c === actuel ? `${libelle} (actuel)` : action}>
            <Button type="text" size="small" icon={icone} aria-label={libelle} aria-pressed={c === actuel} onClick={() => { if (c !== actuel) choisir?.(c); }} />
          </Tooltip>
        );
      })}
      {pleinePage ? (
        <Tooltip title="Ouvrir en pleine page">
          <Link className="df-choix-pleine-page" to={pleinePage.adresse} state={pleinePage.etat} aria-label="Ouvrir en pleine page"><ExpandOutlined aria-hidden /></Link>
        </Tooltip>
      ) : (
        <Tooltip title="Pleine page (actuel)"><Button type="text" size="small" icon={<ExpandOutlined aria-hidden />} aria-label="Pleine page" aria-pressed /></Tooltip>
      )}
    </span>
  );
}
