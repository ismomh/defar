// « Rechercher ou aller à… » (maquette UX-K) : bouton de l'en-tête et fenêtre ouverte par Ctrl+K ou ⌘K.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as Touche, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { SearchOutlined } from '@ant-design/icons';
import type { Reference } from '../api/types';
import { useApplication } from '../contexte';
import { destinationsDe, proposer, type Destination, type EntreeOuvrable } from '../modele/allerA';
import { dossiersRecents } from '../modele/dossiersRecents';
import { icone } from '../rendu/icones';
import { PastilleDEtat } from '../rendu/PastilleDEtat';

export interface ProprietesDAllerA {
  entrees: EntreeOuvrable[];
  taches: number;
  ici: Reference | null;
  nomDeLEcran(ref: Reference): string;
}

const surMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.userAgent);
/** Une fenêtre attend déjà une réponse : elle passe d'abord. */
const fenetreOuverte = (): boolean => [...document.querySelectorAll<HTMLElement>('.ant-modal-wrap')].some((e) => e.style.display !== 'none');

export function AllerA(proprietes: ProprietesDAllerA) {
  const [ouverte, setOuverte] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const raccourci = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      if (!e.repeat) setOuverte((avant) => !avant && !fenetreOuverte());
    };
    window.addEventListener('keydown', raccourci);
    return () => window.removeEventListener('keydown', raccourci);
  }, []);
  return (
    <>
      <button ref={bouton} type="button" className="df-aller-a-bouton" aria-haspopup="dialog" aria-expanded={ouverte} aria-keyshortcuts="Control+K Meta+K" onClick={() => setOuverte(true)}>
        <SearchOutlined aria-hidden />
        <span className="df-aller-a-libelle">Rechercher ou aller à…</span>
        <kbd aria-hidden="true">{surMac() ? '⌘' : 'Ctrl'}</kbd>
        <kbd aria-hidden="true">K</kbd>
      </button>
      {ouverte ? createPortal(<Fenetre {...proprietes} bouton={bouton} fermer={() => setOuverte(false)} />, document.body) : null}
    </>
  );
}

function Libelle({ libelle, trouve }: Pick<Destination, 'libelle' | 'trouve'>) {
  if (!trouve) return <>{libelle}</>;
  return <>{libelle.slice(0, trouve[0])}<mark>{libelle.slice(...trouve)}</mark>{libelle.slice(trouve[1])}</>;
}

function Fenetre({ entrees, taches, ici, nomDeLEcran, bouton, fermer }: ProprietesDAllerA & { bouton: RefObject<HTMLButtonElement | null>; fermer(): void }) {
  const { meta } = useApplication();
  const naviguer = useNavigate();
  const lieu = useLocation();
  const base = useId();
  const boite = useRef<HTMLDialogElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const [saisie, setSaisie] = useState('');
  const [choix, setChoix] = useState(0);
  const toutes = useMemo(() => {
    const d = destinationsDe({ meta, entrees, recents: dossiersRecents.lire(), taches, ici, nomDeLEcran });
    // Le dossier déjà sous les yeux n'est pas une destination.
    const ouvert = new URLSearchParams(lieu.search).get('ouvert');
    const actuel = ouvert === null ? lieu.pathname : `${lieu.pathname}?ouvert=${encodeURIComponent(ouvert)}`;
    return { ...d, recents: d.recents.filter((r) => r.adresse !== actuel) };
  }, [entrees, ici, lieu.pathname, lieu.search, meta, nomDeLEcran, taches]);
  const { groupes, rien } = useMemo(() => proposer(toutes, saisie), [saisie, toutes]);
  const destinations = groupes.flatMap((g) => g.destinations);
  const choisie = Math.min(choix, destinations.length - 1);

  // Fenêtre modale du navigateur : tout le reste de la page est hors d'atteinte tant qu'elle est ouverte.
  useLayoutEffect(() => {
    const fenetre = boite.current!;
    const avant = document.activeElement;
    const enTete = bouton.current;
    fenetre.showModal();
    champ.current?.focus();
    return () => {
      fenetre.close();
      // Le focus retourne d'où il vient, à défaut au bouton.
      const retour = avant instanceof HTMLElement && avant !== document.body && avant.isConnected ? avant : enTete;
      retour?.focus();
    };
  }, [bouton]);
  useEffect(() => { document.getElementById(`${base}-${choisie}`)?.scrollIntoView({ block: 'nearest' }); }, [base, choisie, saisie]);

  const ouvrir = (d: Destination | undefined) => {
    if (!d) return;
    fermer();
    void naviguer(d.adresse, { state: d.historique });
  };
  const auClavier = (e: Touche<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const pas = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (pas !== 0 && destinations.length > 0) {
      e.preventDefault();
      setChoix((choisie + pas + destinations.length) % destinations.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      ouvrir(destinations[choisie]);
    }
  };

  let rang = -1;
  return (
    <dialog
      ref={boite}
      className="df-aller-a"
      aria-label="Aller à"
      onCancel={(e) => { e.preventDefault(); fermer(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) fermer(); }}
    >
      <div className="df-aller-a-corps">
        <div className="df-aller-a-champ">
          <SearchOutlined aria-hidden />
          <input
            ref={champ}
            role="combobox"
            aria-expanded={destinations.length > 0}
            aria-controls={`${base}-liste`}
            aria-activedescendant={choisie >= 0 ? `${base}-${choisie}` : undefined}
            aria-autocomplete="list"
            aria-label="Aller à"
            autoComplete="off"
            spellCheck={false}
            placeholder="Un écran, une vue, un dossier récent…"
            value={saisie}
            onChange={(e) => { setSaisie(e.target.value); setChoix(0); }}
            onKeyDown={auClavier}
          />
          <button type="button" onClick={fermer}>Fermer</button>
        </div>
        <div className="df-aller-a-resultats">
          <div role="status">
            {rien ? (
              <div className="df-aller-a-rien">
                <b>Aucun écran ni dossier récent ne s'appelle ainsi.</b>
                {destinations.length > 0 ? <span>Cherchez ce texte dans une liste :</span> : null}
              </div>
            ) : null}
          </div>
          <div role="listbox" id={`${base}-liste`} aria-label="Destinations">
            {groupes.map((g) => (
              <div role="group" key={g.titre} aria-label={g.titre}>
                {rien ? null : <div className="df-aller-a-groupe" aria-hidden="true">{g.titre}</div>}
                {g.destinations.map((d) => {
                  rang += 1;
                  const i = rang;
                  return (
                    // Le clavier passe par le champ, qui garde le focus.
                    <div key={d.cle} role="option" id={`${base}-${i}`} aria-selected={i === choisie} className="df-aller-a-option" onMouseMove={() => { if (i !== choisie) setChoix(i); }} onMouseDown={(e) => e.preventDefault()} onClick={() => ouvrir(d)}>
                      {icone(d.icone)}
                      <span className="df-aller-a-nom"><Libelle libelle={d.libelle} trouve={d.trouve} /></span>
                      {d.detail ? <span className="df-aller-a-detail">{d.detail}</span> : null}
                      <span className="df-aller-a-fin">
                        {d.etat ? <PastilleDEtat entite={d.etat.entite} attribut={d.etat.attribut} code={d.etat.code} /> : null}
                        <kbd aria-hidden="true">Entrée</kbd>
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="df-aller-a-pied" aria-hidden="true">
          <span><kbd>↑</kbd> <kbd>↓</kbd> choisir</span>
          <span><kbd>Entrée</kbd> ouvrir</span>
          <span><kbd>Échap</kbd> fermer</span>
        </div>
      </div>
    </dialog>
  );
}
