// Gestes faits dans le dessin (docs/design/maquettes/UX-G) : la barre au-dessus du bloc choisi, le clic droit, le petit
// formulaire posé près de ce qu'il complète, le nom et la ligne écrits dans un bloc, le rappel des gestes.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Dialog, Popover } from 'react-aria-components';
import { useViewport } from '@xyflow/react';
import { statut } from '../api/saisies';
import { Bouton, BoutonIcone, LignesDActions } from '../atelier/base';
import { Icone } from '../atelier/Icone';
import { Fenetre } from '../atelier/saisie';
import type { CarteSchema, GesteSchema, GestesSchema } from './types';

export type Point = { x: number; y: number };
/** Bas du dessin, où l'état de la dernière saisie se dit : un formulaire ne passe pas dessous. */
const PIED = 68;
type Cadre = RefObject<HTMLElement | null>;

/** L'élément du dessin qui porte un bloc, ou le nom d'un lien (à défaut, son trait). */
export const dansLeDessin = (cadre: HTMLElement | null, id: string): Element | null => {
  const e = CSS.escape(id);
  return cadre?.querySelector(`.react-flow__node[data-id="${e}"]`) ?? cadre?.querySelector(`.trait-nom[data-lien="${e}"]`) ?? cadre?.querySelector(`.react-flow__edge[data-id="${e}"] path`) ?? null;
};

/**
 * Pose un élément près d'un autre, ou en un point du dessin, en pixels d'écran : il garde sa taille à tout zoom et ne
 * sort jamais du cadre. `dessus` : centré au-dessus, sinon à droite.
 */
function Flottant({ cadre, pres, point, dessus, children, ...reste }: { cadre: Cadre; pres?: string; point?: Point | null; dessus?: boolean; children: ReactNode; className: string; role?: string; 'aria-label'?: string }) {
  const boite = useRef<HTMLDivElement>(null);
  const { x: vx, y: vy, zoom } = useViewport();
  const poser = () => {
    const [b, c] = [boite.current, cadre.current?.getBoundingClientRect()];
    if (!b || !c) return;
    const a = pres ? dansLeDessin(cadre.current, pres)?.getBoundingClientRect() : null;
    b.style.visibility = pres && !a ? 'hidden' : 'visible';
    const [l, h] = [b.offsetWidth, b.offsetHeight];
    let [x, y] = a ? [a.right - c.left + 28, a.top - c.top - 8] : point ? [point.x * zoom + vx, point.y * zoom + vy] : [(c.width - l) / 2, 60];
    if (a && dessus) {
      x = a.left - c.left + a.width / 2 - l / 2;
      y = a.top - c.top - h - 10;
      if (y < 8) y = a.bottom - c.top + 10; // pas de place au-dessus : dessous, sans couvrir le bloc
    } else if (a && x + l > c.width - 8 && a.left - c.left - l - 28 > 8) x = a.left - c.left - l - 28;
    b.style.left = `${Math.max(8, Math.min(x, c.width - l - 8))}px`;
    b.style.top = `${Math.max(8, Math.min(y, c.height - h - (dessus ? 8 : PIED)))}px`;
  };
  useLayoutEffect(() => { poser(); const h = requestAnimationFrame(poser); return () => cancelAnimationFrame(h); });
  useEffect(() => {
    const o = new ResizeObserver(poser);
    for (const e of [boite.current, cadre.current]) if (e) o.observe(e);
    return () => o.disconnect();
  }); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={boite} {...reste}>{children}</div>;
}

/** Les gestes les plus courants, au-dessus de ce qui est choisi ; les autres sont au clic droit et sous « Autres gestes ». */
export function Barre({ cadre, pres, sujet, gestes, menu }: { cadre: Cadre; pres: string; sujet: string; gestes: GesteSchema[]; menu: (e: HTMLElement) => void }) {
  const montres = gestes.filter((g) => g.barre);
  const reste = gestes.length > montres.length;
  if (!montres.length) return null;
  return (
    <Flottant cadre={cadre} pres={pres} dessus className="barre-bloc" role="toolbar" aria-label={`Gestes sur « ${sujet} »`}>
      {montres.map((g) => (g.barre === 'icone' ? <BoutonIcone key={g.libelle} nom={g.empeche ? `${g.libelle} ${g.empeche}` : g.libelle} icone={g.icone!} onPress={g.empeche ? undefined : g.faire} aria-disabled={g.empeche ? true : undefined} />
        : <Bouton key={g.libelle} petit variante="nu" icone={g.icone} onPress={g.faire} empeche={g.empeche}>{g.barre}</Bouton>))}
      {reste && <BoutonIcone nom="Autres gestes" icone="actions" onPress={(e) => menu(e.target as HTMLElement)} />}
    </Flottant>
  );
}

export function Carte({ cadre, carte, point }: { cadre: Cadre; carte: CarteSchema; point: Point | null }) {
  const id = useId();
  const pres = carte.pres;
  // Le mot de la saisie d'avant s'efface : il passerait sur les boutons du formulaire.
  useEffect(() => { if (statut.lire()?.etat !== 'encours') statut.poser(null); }, []);
  // Fermée sans rien créer, elle rend le clavier au bloc d'où elle venait.
  useEffect(() => { const c = cadre.current; return () => { requestAnimationFrame(() => { if (pres && (!document.activeElement || document.activeElement === document.body)) (dansLeDessin(c, pres) as HTMLElement | null)?.focus?.({ preventScroll: true }); }); }; }, [cadre, pres]);
  return (
    <Flottant cadre={cadre} pres={pres} point={point} className="carte-schema">
      <Dialog className="carte-schema-contenu" aria-labelledby={id}><h3 id={id}>{carte.titre}</h3>{carte.contenu}</Dialog>
    </Flottant>
  );
}

export interface MenuOuvert { sujet: string; gestes: GesteSchema[]; x: number; y: number }
/** Menu du clic droit, à l'endroit du clic. */
export function MenuIci({ menu, fermer }: { menu: MenuOuvert; fermer: () => void }) {
  const ici = useRef<HTMLSpanElement>(null);
  const [pret, setPret] = useState(false);
  useEffect(() => setPret(true), []);
  return (
    <>
      <span ref={ici} className="ici" style={{ left: menu.x, top: menu.y }} />
      {pret && <Popover triggerRef={ici} isOpen onOpenChange={(v) => { if (!v) fermer(); }} placement="bottom start" offset={2} className="surface-flottante"><LignesDActions sujet={menu.sujet} actions={menu.gestes} fermer={fermer} /></Popover>}
    </>
  );
}

/** Nom écrit dans le bloc : Entrée ou un clic ailleurs l'enregistre, Échap le rend. */
export function NomSurPlace({ nom, valider, fermer }: { nom: string; valider: (v: string) => void; fermer: () => void }) {
  const fini = useRef(false);
  const finir = (v: string | null) => { if (fini.current) return; fini.current = true; fermer(); if (v?.trim() && v.trim() !== nom) valider(v.trim()); };
  return <input ref={(e) => { if (e && document.activeElement !== e && !fini.current) { e.focus({ preventScroll: true }); e.select(); } }} className="sur-place nodrag nopan" aria-label={`Nouveau nom de « ${nom} »`} defaultValue={nom} autoComplete="off" onBlur={(e) => finir(e.currentTarget.value)}
    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finir(e.currentTarget.value); } if (e.key === 'Escape') { e.preventDefault(); finir(null); } }} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} />;
}

/** Ligne écrite dans le bloc : Entrée l'ajoute et attend la suivante, Échap referme. */
export function LigneSurPlace({ ligne, ajouter, fermer }: { ligne: NonNullable<GestesSchema['ligne']>; ajouter: (nom: string, type: number) => Promise<boolean>; fermer: () => void }) {
  const [nom, setNom] = useState('');
  const [type, setType] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => { champ.current?.focus({ preventScroll: true }); }, []);
  const envoyer = async () => {
    if (!nom.trim() || occupe) return;
    setOccupe(true);
    if (await ajouter(nom.trim(), type)) { setNom(''); setType(0); }
    setOccupe(false);
    champ.current?.focus({ preventScroll: true });
  };
  return (
    <form className="saisie-ligne nodrag nopan" aria-label={ligne.libelle} aria-busy={occupe} onSubmit={(e) => { e.preventDefault(); void envoyer(); }} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); fermer(); } }} onBlur={(e) => { if (!nom.trim() && !e.currentTarget.contains(e.relatedTarget)) fermer(); }}>
      <input ref={champ} aria-label="Nom" placeholder="Nom, puis Entrée" autoComplete="off" value={nom} readOnly={occupe} onChange={(e) => setNom(e.target.value)} />
      <select aria-label="Type" value={type} onChange={(e) => setType(Number(e.target.value))}>{ligne.types.map((t, i) => <option key={t} value={i}>{t}</option>)}</select>
    </form>
  );
}

const VU = 'defar-schema-rappel';
const dejaVu = () => { try { return localStorage.getItem(VU) === 'vu'; } catch { return false; } };
/** Rappel d'une ligne, jusqu'à ce qu'on le ferme ; le détail reste sous « ? ». */
export function Bandeau({ rappel, tout }: { rappel: [string, string][]; tout: () => void }) {
  const [vu, setVu] = useState(dejaVu);
  if (vu) return null;
  const fermer = () => { setVu(true); try { localStorage.setItem(VU, 'vu'); } catch { /* pour cette page seulement */ } };
  return (
    <div className="bandeau-gestes">
      {rappel.slice(0, 3).map(([geste, effet]) => <span key={geste}><b>{geste}</b> {effet}</span>)}
      <Bouton petit variante="nu" onPress={tout}>Tous les gestes</Bouton>
      <BoutonIcone petit nom="Ne plus montrer ce rappel" icone="fermer" onPress={fermer} />
    </div>
  );
}
export const FenetreDesGestes = ({ rappel, fermer }: { rappel: [string, string][]; fermer: () => void }) => (
  <Fenetre titre="Gestes du schéma" fermer={fermer}>
    <dl className="touches">{rappel.map(([geste, effet]) => <div key={geste}><dt>{geste}</dt><dd>{effet}</dd></div>)}</dl>
    <p className="aide">Tout se fait aussi depuis la vue « Liste ».</p>
  </Fenetre>
);
export const PlusDuBloc = () => <span className="poignee-plus"><Icone nom="plus" taille={13} /></span>;
