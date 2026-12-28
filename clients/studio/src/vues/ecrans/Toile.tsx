// L'écran sur lequel on compose : le rendu isolé, et par-dessus une surface qui suit la souris. Le rendu n'exécute rien ;
// c'est la page qui lit ses repères (`data-noeud`), dessine le choix et la place visée, et construit les saisies.
import { useCallback, useEffect, useRef, useState, type PointerEvent as Pointe } from 'react';
import type { Fiche } from '../../api/types';
import { BoutonIcone, Bulle } from '../../atelier/base';
import { Icone } from '../../atelier/Icone';
import { Button } from 'react-aria-components';
import { composantsDe, deplacerDUnCran, natureDe, places, proprietes, recoit, sujetDe, trouver, typeDe, type Composant, type Cote, type Largeur } from '../../metier/ecrans';
import { largeurDe } from '../../../../../src/studio/agencement-ecran.js';
import { noeudDuRendu, ouvrirVolet, Rendu } from '../../metier/Rendu';

export interface Boite { x: number; y: number; l: number; h: number }
/** Ce qu'on tient : un composant de l'écran, ou une pièce de la palette. */
export type Prise = { pointeur: string; nom: string } | { noeud: Record<string, unknown>; nom: string };
export interface But { cible: string; cote: Cote }

const DIT: Record<Cote, string> = { gauche: 'À gauche, côte à côte', droite: 'À droite, côte à côte', avant: 'Au-dessus', apres: 'Au-dessous', dedans: 'Dans ce bloc' };
const boiteDe = (cadre: HTMLIFrameElement, x: Element | null): Boite | null => {
  const r = x?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? { x: r.left + cadre.clientLeft, y: r.top + cadre.clientTop, l: r.width, h: r.height } : null;
};
const contient = (b: Boite, x: number, y: number) => x >= b.x && x <= b.x + b.l && y >= b.y && y <= b.y + b.h;
const ecart = (b: Boite, x: number, y: number) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.l), Math.max(b.y - y, 0, y - b.y - b.h));

/**
 * Place visée par ce qu'on tient, au point (x, y) du rendu : contre le composant le plus proche de sa sorte, ou dans le
 * bloc où l'on est. Seule une place que les opérations savent faire est rendue.
 */
export function viser(f: Fiche, prise: Prise, boites: { c: Composant; b: Boite }[], x: number, y: number): But | null {
  const source = 'pointeur' in prise ? prise.pointeur : null;
  const nature = natureDe(source ? trouver(f, source) : { attendu: (prise as { noeud: any }).noeud });
  const autres = boites.filter(({ c }) => !source || (c.pointeur !== source && !c.pointeur.startsWith(`${source}/`)));
  const dedans = autres.filter(({ c, b }) => recoit(c) && contient(b, x, y)).at(-1);
  const possibles = (l: But[]) => l.find((v) => places(f, source ?? { noeud: (prise as { noeud: any }).noeud }, v.cible, v.cote).operations) ?? null;
  const essais: But[] = [];
  const pres = (l: typeof autres) => l.map((v) => ({ ...v, d: ecart(v.b, x, y), a: v.b.l * v.b.h })).sort((p, q) => p.d - q.d || p.a - q.a)[0];
  /** Côté visé d'une boîte : ses bords la partagent, son milieu la suit ou la précède. */
  const cote = (b: Boite, bord = 0.22): Cote => { const k = (x - b.x) / b.l; return k < bord ? 'gauche' : k > 1 - bord ? 'droite' : y < b.y + b.h / 2 ? 'avant' : 'apres'; };
  if (['champ', 'bouton'].includes(nature)) {
    const memes = autres.filter(({ c }) => natureDe(c) === nature);
    const ici = dedans && nature === 'champ' ? memes.filter(({ c }) => c.pointeur.startsWith(`${dedans.c.pointeur}/`)) : memes;
    if (dedans && nature === 'champ' && !ici.length) essais.push({ cible: dedans.c.pointeur, cote: 'dedans' });
    const p = pres(ici.length ? ici : memes);
    if (p) essais.push({ cible: p.c.pointeur, cote: cote(p.b) });
  } else {
    const blocs = autres.filter(({ c }) => !['champ', 'bouton'].includes(natureDe(c)) && (nature !== 'section' || !autres.some((o) => natureDe(o.c) === 'section' && c.pointeur.startsWith(`${o.c.pointeur}/`))));
    const p = pres(blocs);
    if (p) {
      const loinDuBord = Math.min(y - p.b.y, p.b.y + p.b.h - y) > Math.min(28, p.b.h * 0.2) && cote(p.b, 0.15) !== 'gauche' && cote(p.b, 0.15) !== 'droite';
      if (recoit(p.c) && nature !== 'section' && contient(p.b, x, y) && loinDuBord) essais.push({ cible: p.c.pointeur, cote: 'dedans' });
      essais.push({ cible: p.c.pointeur, cote: typeDe(p.c) === 'heading' ? 'apres' : cote(p.b) });
    }
  }
  if (!boites.length) essais.push({ cible: '', cote: 'dedans' });
  return possibles(essais);
}

/** Boîte où se pose le trait qui dit la place. */
function traitDe(b: Boite, cote: Cote, largeur: number): Boite {
  if (cote === 'dedans') return b;
  if (cote === 'gauche' || cote === 'droite') return { x: Math.min(largeur - 4, Math.max(0, cote === 'gauche' ? b.x - 8 : b.x + b.l + 4)), y: b.y, l: 4, h: b.h };
  return { x: b.x, y: Math.max(0, cote === 'avant' ? b.y - 8 : b.y + b.h + 4), l: b.l, h: 4 };
}

interface Props {
  f: Fiche; titre: string; html: string; largeur: 'ordinateur' | 'tablette' | 'telephone';
  choisi: Composant | null; choisir: (p: string | null) => void;
  lecture: boolean; occupe: boolean;
  /** Ce que la palette tient, au point de la page où est le pointeur ; `null` : rien. */
  tenue: { prise: Prise; x: number; y: number } | null;
  prendre: (p: Prise, e: Pointe<HTMLElement>) => void;
  visee: (b: But | null) => void;
  /** Vrai juste après un glissement : le clic qui le termine ne choisit rien. */
  aGlisse: { current: boolean };
  gestes: { monter: () => void; descendre: () => void; largeur: (l: Largeur) => void; dupliquer: (() => void) | null; retirer: () => void; renommer: (c: Composant, texte: string | null) => void };
}
export function Toile({ f, titre, html, largeur, choisi, choisir, lecture, occupe, tenue, prendre, visee, aGlisse, gestes }: Props) {
  const cadre = useRef<HTMLIFrameElement | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [survol, setSurvol] = useState<string | null>(null);
  const [renomme, setRenomme] = useState<string | null>(null);
  // Chaque fois que le rendu bouge, les boîtes dessinées par-dessus se recalculent.
  const [, relire] = useState(0);
  const surRendu = useCallback((x: HTMLIFrameElement) => { cadre.current = x; relire((n) => n + 1); }, []);
  const tous = composantsDe(f);
  const doc = cadre.current?.contentDocument ?? null;
  const boite = (p: string | null | undefined) => (p && doc ? boiteDe(cadre.current!, noeudDuRendu(doc, p)) : null);
  const saisissable = (c: Composant) => !['onglet', 'etape'].includes(natureDe(c)) && !['heading', 'breadcrumb'].includes(typeDe(c)!);

  /** Composant sous un point de la surface ; un onglet s'ouvre au passage. */
  const sous = (e: { clientX: number; clientY: number }, ouvrir = false): Composant | null => {
    const r = surface.current!.getBoundingClientRect();
    const cible = doc?.elementFromPoint(e.clientX - r.left - cadre.current!.clientLeft, e.clientY - r.top - cadre.current!.clientTop);
    const entete = cible?.closest('[data-onglet]');
    for (let x: Element | null = (ouvrir && entete ? ouvrirVolet(entete) : null) ?? cible ?? null; x; x = x.parentElement) {
      const c = trouver(f, x.getAttribute('data-noeud'));
      if (c && !['row', 'col', 'columns', 'stack', 'tabs', 'wizard', 'form'].includes(typeDe(c)!)) return c;
    }
    return null;
  };

  let but: But | null = null;
  let trait: Boite | null = null;
  if (tenue && surface.current && doc) {
    const r = surface.current.getBoundingClientRect();
    const [x, y] = [tenue.x - r.left, tenue.y - r.top];
    if (x > -24 && y > -24 && x < r.width + 24 && y < r.height + 24) {
      const boites = tous.filter((c) => !['row', 'col', 'columns', 'stack', 'tabs', 'wizard', 'form'].includes(typeDe(c)!)).flatMap((c) => { const b = boite(c.pointeur); return b ? [{ c, b }] : []; });
      but = viser(f, tenue.prise, boites, x, y);
      let b = but && (but.cible ? boite(but.cible) : { x: 0, y: 0, l: r.width, h: r.height });
      // Un bloc se pose sur ou sous la rangée entière de celui qu'on vise : le trait la suit.
      const grille = but && /^(.*)\/columns\/content\/\d+$/.exec(but.cible)?.[1];
      const nature = 'pointeur' in tenue.prise ? natureDe(trouver(f, tenue.prise.pointeur)) : natureDe({ attendu: tenue.prise.noeud });
      if (b && grille && ['avant', 'apres'].includes(but!.cote) && nature !== 'champ' && nature !== 'bouton') { const g = boite(grille); if (g) b = { ...b, x: g.x, l: g.l }; }
      trait = b && traitDe(b, but!.cote, r.width);
    }
  }
  const cle = but ? `${but.cible} ${but.cote}` : '';
  useEffect(() => { visee(but); }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps

  const bs = !tenue && boite(choisi?.pointeur);
  const bh = !tenue && survol && survol !== choisi?.pointeur ? boite(survol) : null;
  const l = choisi && (largeurDe(tous, choisi.pointeur) as Largeur | null);
  const nomChoisi = choisi ? sujetDe(choisi) : '';
  const aRenommer = renomme ? trouver(f, renomme) : null;
  return (
    <div className={`toile est-${largeur}${tenue ? ' est-tenue' : ''}`} data-occupe={occupe || undefined}>
      <Rendu html={html} titre={titre} choisi={choisi?.pointeur ?? null} choisissables={VIDE} choisir={RIEN} passif surRendu={surRendu} />
      <div className="toile-surface" ref={surface} data-prenable={!lecture && survol && trouver(f, survol) && saisissable(trouver(f, survol)!) ? '' : undefined}
        onPointerMove={(e) => { if (!tenue && e.pointerType === 'mouse') setSurvol(sous(e)?.pointeur ?? null); }} onPointerLeave={() => setSurvol(null)}
        onPointerDown={(e) => { const c = e.button === 0 && e.pointerType === 'mouse' && !lecture ? sous(e) : null; if (c && saisissable(c)) prendre({ pointeur: c.pointeur, nom: sujetDe(c) }, e); }}
        onClick={(e) => { if (!aGlisse.current) choisir(sous(e, true)?.pointeur ?? null); }}
        onDoubleClick={(e) => { const c = sous(e); if (c?.cleLibelle && !lecture) { choisir(c.pointeur); setRenomme(c.pointeur); } }}
        onWheel={(e) => {
          // Un tableau plus large que l'écran défile dans le rendu, que la surface recouvre.
          if (!e.deltaX) return;
          const r = surface.current!.getBoundingClientRect();
          for (let x: Element | null = doc?.elementFromPoint(e.clientX - r.left, e.clientY - r.top) ?? null; x; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 1) { x.scrollLeft += e.deltaX; relire((n) => n + 1); return; }
        }}>
        {bh && <span className="toile-survol" style={place(bh)} />}
        {trait && <span className={`toile-trait est-${but!.cote}`} style={place(trait)}><span>{DIT[but!.cote]}</span></span>}
      </div>
      {bs && !lecture && !aRenommer && saisissable(choisi!) && (
        <div className="toile-gestes" role="toolbar" aria-label={`Gestes : ${nomChoisi}`} style={{ '--x': `${bs.x + bs.l}px`, '--y': `${bs.y}px` } as object}>
          <span className="toile-poignee" title="Glisser" onPointerDown={(e) => prendre({ pointeur: choisi!.pointeur, nom: nomChoisi }, e)}><Icone nom="deplacer" taille={14} /></span>
          <BoutonIcone petit nom="Monter" icone="haut" isDisabled={occupe || !deplacerDUnCran(tous, choisi!.pointeur, 'monter')} onPress={gestes.monter} />
          <BoutonIcone petit nom="Descendre" icone="bas" isDisabled={occupe || !deplacerDUnCran(tous, choisi!.pointeur, 'descendre')} onPress={gestes.descendre} />
          {l && <><i /><Bulle texte="La moitié de la largeur"><Button className="toile-part" aria-label="La moitié de la largeur" isDisabled={occupe || l === 'moitie'} onPress={() => gestes.largeur('moitie')}>½</Button></Bulle><Bulle texte="Toute la largeur"><Button className="toile-part" aria-label="Toute la largeur" isDisabled={occupe || l === 'toute'} onPress={() => gestes.largeur('toute')}>1</Button></Bulle></>}
          <i />
          {gestes.dupliquer && <BoutonIcone petit nom="Dupliquer" icone="copier" isDisabled={occupe} onPress={gestes.dupliquer} />}
          <BoutonIcone petit nom="Retirer" icone="corbeille" isDisabled={occupe} onPress={gestes.retirer} />
        </div>
      )}
      {aRenommer && doc && <Renommer key={aRenommer.pointeur} c={aRenommer} boite={texteDans(cadre.current!, doc, aRenommer) ?? boite(aRenommer.pointeur)} fermer={() => setRenomme(null)} valider={(t) => { setRenomme(null); gestes.renommer(aRenommer, t); }} />}
    </div>
  );
}
const VIDE = new Set<string>();
const RIEN = () => {};
const place = (b: Boite) => ({ left: b.x, top: b.y, width: b.l, height: b.h });

const texteEcrit = (c: Composant): string => String(proprietes(c)[c.cleLibelle!] ?? '');
/** Où est écrit le nom d'un composant dans son rendu. */
function texteDans(cadre: HTMLIFrameElement, doc: Document, c: Composant): Boite | null {
  const n = noeudDuRendu(doc, c.pointeur);
  const cherche = texteEcrit(c) || c.libelleDomaine;
  if (!n || !cherche) return null;
  const w = doc.createTreeWalker(n, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) if (t.textContent!.trim() === cherche.trim()) return boiteDe(cadre, t.parentElement);
  return null;
}
/** Le nom se retape à l'endroit où on le lit : Entrée valide, Échap renonce. */
function Renommer({ c, boite, valider, fermer }: { c: Composant; boite: Boite | null; valider: (t: string | null) => void; fermer: () => void }) {
  const depart = texteEcrit(c) || c.libelleDomaine || '';
  const [t, setT] = useState(depart);
  const fini = useRef(false);
  const finir = (ok: boolean) => { if (fini.current) return; fini.current = true; const n = t.trim(); if (!ok || n === depart || (!n && !c.libelleDomaine)) fermer(); else valider(n || null); };
  if (!boite) return null;
  return <input className="toile-renommer champ-controle" aria-label={`Nouveau texte : ${sujetDe(c)}`} style={{ left: boite.x - 6, top: boite.y - 5, width: Math.max(180, Math.min(boite.l, 420) + 24) }} value={t} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setT(e.target.value)} onBlur={() => finir(true)} onKeyDown={(e) => { if (e.key === 'Enter') finir(true); if (e.key === 'Escape') { e.stopPropagation(); finir(false); } }} />;
}
