// Menu d'une ligne de liste : ouvrir, copier le lien, transitions permises maintenant, documents. Un seul
// menu pour toute la liste, posé sous le bouton de la ligne ou là où l'on a cliqué du bouton droit.
import { useMemo, useState } from 'react';
import { App, Dropdown, type MenuProps } from 'antd';
import { ExpandAltOutlined, FileTextOutlined, FolderOpenOutlined, LinkOutlined } from '@ant-design/icons';
import type { Enregistrement, Reference } from '../api/types';
import { useApplication } from '../contexte';
import { documentsOfferts, useDocuments } from '../ecrans/Documents';
import { useFormulaire } from '../ecrans/formulaire';
import { transitionDe } from '../modele/modele';
import { affichage, CONTENEURS, type Conteneur } from '../theme/affichage';
import { useOuverture } from './vues';
import { BoutonDeTransition } from './Bouton';
import { LIBELLES_DE_CONTENEUR } from './Conteneurs';
import { ContexteEcran, useEcran } from './contexte';

export interface Appel { ligne: Enregistrement; x: number; y: number; origine: HTMLElement | null }

/** Point où poser le menu : la souris, ou sous l'élément quand il vient du clavier. */
export function appelDepuis(ligne: Enregistrement, element: HTMLElement, souris?: { clientX: number; clientY: number }): Appel {
  const r = element.getBoundingClientRect();
  return souris && (souris.clientX || souris.clientY) ? { ligne, x: souris.clientX, y: souris.clientY, origine: element } : { ligne, x: r.left, y: r.bottom, origine: element };
}

interface ProprietesDeMenu {
  entite: Reference;
  appel: Appel | null;
  fermer(): void;
  ouvrir(id: string): void;
  /** Adresse en pleine page, ou null si la ligne ne s'ouvre pas. */
  adresse(id: string): string | null;
  /** La ligne s'ouvre à côté de la liste : la pleine page est alors un choix à part. */
  aCote: boolean;
  pleinePage(id: string): void;
}

export function MenuDeLigne({ entite, appel, fermer, ouvrir, adresse, aCote, pleinePage }: ProprietesDeMenu) {
  const { meta } = useApplication();
  const { message } = App.useApp();
  const { obtenir } = useDocuments(meta, entite);
  const { ref } = useEcran();
  const conteneur = useOuverture(ref);
  const [action, setAction] = useState<{ id: string; transition: string } | null>(null);

  const copier = async (lien: string) => {
    try {
      await navigator.clipboard.writeText(new URL(lien, window.location.origin).href);
      void message.success('Lien copié');
    } catch {
      void message.error("Le lien n'a pas pu être copié : le navigateur ne l'a pas permis");
    }
  };

  const ligne = appel?.ligne;
  const lien = ligne ? adresse(ligne.id) : null;
  const transitions = ligne?._allowed?.transitions ?? [];
  const documents = ligne ? documentsOfferts(meta, entite, ligne) : [];
  const items: NonNullable<MenuProps['items']> = [
    ...(lien ? [
      { key: 'ouvrir', label: 'Ouvrir', icon: <FolderOpenOutlined aria-hidden /> },
      ...(aCote ? CONTENEURS.filter((c) => c !== conteneur).map((c) => ({ key: `c:${c}`, label: LIBELLES_DE_CONTENEUR[c].action, icon: LIBELLES_DE_CONTENEUR[c].icone })) : []),
      ...(aCote ? [{ key: 'pleine-page', label: 'Ouvrir en pleine page', icon: <ExpandAltOutlined aria-hidden /> }] : []),
      { key: 'lien', label: 'Copier le lien', icon: <LinkOutlined aria-hidden /> },
    ] : []),
    ...(transitions.length ? [{ type: 'divider' as const, key: 's1' }, ...transitions.map((t) => ({ key: `t:${t}`, label: transitionDe(meta, entite, t)?.transition.label ?? t }))] : []),
    ...(documents.length ? [{ type: 'divider' as const, key: 's2' }, ...documents.map((d) => ({ key: `d:${d.name}`, label: d.label, icon: <FileTextOutlined aria-hidden /> }))] : []),
  ];

  return (
    <>
      {appel && ligne ? (
        <Dropdown
          key={`${ligne.id}|${appel.x}|${appel.y}`}
          open
          autoFocus
          trigger={['click']}
          placement="bottomLeft"
          onOpenChange={(o) => {
            if (o) return;
            fermer();
            // Le focus revient d'où l'on vient, sauf s'il est déjà parti ailleurs.
            if (document.activeElement === document.body || document.activeElement?.closest('.ant-dropdown')) appel.origine?.focus();
          }}
          menu={{
            'aria-label': `Actions sur ${ligne._display ?? 'la ligne'}`,
            items,
            onClick: ({ key, domEvent }) => {
              domEvent.stopPropagation();
              fermer();
              appel.origine?.focus();
              if (key === 'ouvrir') ouvrir(ligne.id);
              else if (key.startsWith('c:')) {
                affichage.changerLEcran(ref, { conteneur: key.slice(2) as Conteneur });
                ouvrir(ligne.id);
              } else if (key === 'pleine-page') pleinePage(ligne.id);
              else if (key === 'lien') void copier(lien!);
              else if (key.startsWith('t:')) setAction({ id: ligne.id, transition: key.slice(2) });
              else if (key.startsWith('d:')) void obtenir(ligne, key.slice(2));
            },
          }}
        >
          <span className="df-point-de-menu" style={{ left: appel.x, top: appel.y }} />
        </Dropdown>
      ) : null}
      {action ? <ActionDeLigne key={`${action.id}|${action.transition}`} entite={entite} id={action.id} transition={action.transition} finie={() => setAction(null)} /> : null}
    </>
  );
}

const SANS_CHAMP: ReadonlySet<string> = new Set();

/** Transition déclenchée depuis la liste : mêmes contrôles, confirmation et attributs exigés que dans la fiche. */
function ActionDeLigne({ entite, id, transition, finie }: { entite: Reference; id: string; transition: string; finie(): void }) {
  const ecran = useEcran();
  const formulaire = useFormulaire({ entite, id, creation: false, affiches: SANS_CHAMP });
  // La liste reste là : rien à quitter après l'action, et la ligne d'un maître-détail n'est pas en cause.
  const contexte = useMemo(() => ({ ...ecran, formulaire, selection: null, panneau: { quitter: () => undefined, fermer: () => undefined } }), [ecran, formulaire]);
  return (
    <ContexteEcran.Provider value={contexte}>
      <BoutonDeTransition transition={transition} apparence={{ danger: false, disabled: false, icon: undefined }} finie={finie} />
    </ContexteEcran.Provider>
  );
}
