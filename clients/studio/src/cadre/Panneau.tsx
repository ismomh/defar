// Panneau de détail (docs/refonte-studio-defar.md, section 4.4) : un attribut, une transition, un rôle ou tout autre
// élément, ouvert à droite sans quitter la page. Il est le même depuis une liste, un tableau ou un schéma.
import { lazy, Suspense, useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { adresseDe } from '../../../../src/studio/adresses.js';
import { BoutonIcone, MenuActions, Silhouette, type Action } from '../atelier/base';
import { ContexteElement } from '../atelier/saisie';
import type { Element } from '../api/types';
import { EtMaintenant } from '../metier/Suites';
import { fermerPanneau, parentDe, profondeurPanneau, retourPanneau, useRoute } from './route';

/** Contenu du panneau par sorte d'élément ; chaque vue inscrit les siens. */
const CONTENUS: Record<string, ComponentType<{ element: Element }>> = {};
export function inscrirePanneau(sorte: string, contenu: ComponentType<{ element: Element }> | (() => Promise<{ default: ComponentType<{ element: Element }> }>), { paresseux = false } = {}) {
  CONTENUS[sorte] = paresseux ? lazy(contenu as () => Promise<{ default: ComponentType<{ element: Element }> }>) : (contenu as ComponentType<{ element: Element }>);
}
export const aUnPanneau = (e: Element) => Boolean(CONTENUS[e.sorte]);

/** En-tête et corps d'un panneau : la sorte, le titre, les actions, « Ouvrir la fiche ». */
export function Panneau({ sorte, titre, element, actions, fiche = true, children }: { sorte: string; titre: string; element: Element; actions?: (Action | null | false | undefined)[]; fiche?: boolean; children: ReactNode }) {
  const adresse = fiche && !parentDe(element) ? adresseDe(element) : null;
  const h = useRef<HTMLHeadingElement>(null);
  const cle = JSON.stringify(element);
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, [cle]);
  return (
    <ContexteElement.Provider value={parentDe(element) ?? element}>
      <div className="panneau-tete">
        {profondeurPanneau() > 0 && <BoutonIcone nom="Retour" icone="retour" onPress={retourPanneau} />}
        <div className="panneau-titre"><p className="aide">{sorte}</p><h2 ref={h} tabIndex={-1}>{titre}</h2></div>
        {actions && <MenuActions compact sujet={titre} actions={actions} />}
        <BoutonIcone nom="Fermer le panneau" icone="fermer" onPress={fermerPanneau} />
      </div>
      <div className="panneau-corps">{adresse && <p><a href={adresse}>Ouvrir la fiche</a></p>}<EtMaintenant element={element} />{children}</div>
    </ContexteElement.Provider>
  );
}

export function PanneauDetail() {
  const { panneau } = useRoute();
  const Contenu = panneau && CONTENUS[panneau.sorte];
  const ouvert = Boolean(panneau);
  useEffect(() => {
    if (!ouvert) return undefined;
    // Échap ferme, sauf s'il a déjà servi à un champ, un menu ou une fenêtre ouverts par-dessus.
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.voile, .surface-flottante')) { e.preventDefault(); fermerPanneau(); } };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [ouvert]);
  if (!panneau) return null;
  return (
    <aside className="panneau" aria-label="Détail" key={JSON.stringify(panneau)}>
      {Contenu ? <Suspense fallback={<Silhouette />}><Contenu element={panneau} /></Suspense>
        : <Panneau sorte="Élément" titre={panneau.nom ?? 'Élément'} element={panneau}><p>Cet élément s'ouvre sur sa page.</p></Panneau>}
    </aside>
  );
}
