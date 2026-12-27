// Le composant de tous les schémas du studio, sur React Flow (docs/refonte-studio-defar.md, section 5.3) : zoom, sélection,
// clavier, légende, panneau, image. Une vue ne lui donne que ses blocs, ses liens et ses gestes. Chargé à la demande.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { BoutonIcone, Marque, MenuActions } from '../atelier/base';
import { Icone } from '../atelier/Icone';
import { statut } from '../api/saisies';
import { Fenetre } from '../atelier/saisie';
import { disposer, fondDuRetour, hautDuDetour, tailleDe, traceDuDetour, traceDuRetour, type Positions } from './disposition';
import { Bandeau, Barre, Carte, dansLeDessin, FenetreDesGestes, LigneSurPlace, MenuIci, NomSurPlace, PlusDuBloc, type MenuOuvert, type Point } from './Gestes';
import { exporterImage } from './image';
import { MOTS, type CibleGeste, type GesteSchema, type GestesSchema, type LienSchema, type NoeudSchema, type PropsSchema } from './types';
import './schema.css';

const TON = { ajoute: 'ajoute', modifie: 'modifie', retire: 'retire' } as const;
/** Ce qu'on écrit dans un bloc : son nom, ou une ligne de plus. */
type Ecrit = { id: string; quoi: 'nom' | 'ligne' } | null;
type DonneesBloc = { n: NoeudSchema; sens: 'LR' | 'TB'; ouvrirLigne?: (ligne: string) => void; reliable: boolean; gestes?: GestesSchema; ecrit?: 'nom' | 'ligne'; ecrire?: (e: Ecrit) => void };

const Bloc = memo(function Bloc({ data, selected }: NodeProps<Node<DonneesBloc>>) {
  const { n, sens, ouvrirLigne, reliable, gestes, ecrit, ecrire } = data;
  const [entree, sortie] = sens === 'LR' ? [Position.Left, Position.Right] : [Position.Top, Position.Bottom];
  return (
    <div className={['bloc', `est-${n.forme ?? 'bloc'}`, n.estompe && 'est-estompe', n.marque && `est-${n.marque}`, selected && 'est-choisi'].filter(Boolean).join(' ')}>
      <Handle type="target" position={entree} isConnectable={reliable} />
      {n.repere && <span className="repere-note">{n.repere}</span>}
      <p className="bloc-titre">{ecrit === 'nom' && gestes ? <NomSurPlace nom={n.titre} fermer={() => ecrire?.(null)} valider={(v) => void gestes.renommer(n.id, v)} /> : <span>{n.titre}</span>}{n.alerte && <span className="bloc-alerte" title={n.alerte}><Icone nom="anomalies" taille={13} /></span>}</p>
      {(n.detail || n.marque) && <p className="bloc-detail">{n.detail}{n.marque && <Marque ton={TON[n.marque]}>{MOTS[n.marque]}</Marque>}</p>}
      {n.lignes && n.lignes.length > 0 && <ul>{n.lignes.map((l) => <li key={l.id} className={l.marque && `est-${l.marque}`}>{ouvrirLigne && !n.estompe ? <button type="button" tabIndex={-1} className="nodrag" onClick={(e) => { e.stopPropagation(); ouvrirLigne(l.id); }}>{l.texte}</button> : <span title={l.texte}>{l.texte}</span>}{l.detail && <small>{l.detail}</small>}</li>)}</ul>}
      {n.saisie && gestes?.ligne && (ecrit === 'ligne' ? <LigneSurPlace ligne={gestes.ligne} ajouter={(nom, type) => gestes.ligne!.ajouter(n.id, nom, type)} fermer={() => ecrire?.(null)} />
        : <button type="button" className="plus-ligne nodrag" onClick={(e) => { e.stopPropagation(); ecrire?.({ id: n.id, quoi: 'ligne' }); }}><Icone nom="plus" taille={13} />{gestes.ligne.libelle}</button>)}
      <Handle type="source" position={sortie} isConnectable={reliable && !n.estompe} onClick={gestes && !n.estompe ? (e) => { e.stopPropagation(); gestes.suivant.faire(n.id); } : undefined}>{gestes && !n.estompe && <PlusDuBloc />}</Handle>
    </div>
  );
});

type DonneesLien = { l: LienSchema; rang: number; fond: number | null; haut: number | null; ouvrir?: () => void };
/** Lien : une courbe, son nom posé dessus. Plusieurs liens entre les mêmes blocs s'écartent les uns des autres. */
const Trait = memo(function Trait({ id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected, markerEnd }: EdgeProps<Edge<DonneesLien>>) {
  const { l, rang, fond, haut, ouvrir } = data!;
  const ecart = rang * 26;
  let chemin: string;
  let lx: number;
  let ly: number;
  if (source === target) {
    const h = 34 + rang * 16;
    chemin = `M${sourceX} ${sourceY}C${sourceX + 60} ${sourceY - h * 2} ${targetX - 60} ${targetY - h * 2} ${targetX} ${targetY}`;
    lx = (sourceX + targetX) / 2;
    ly = sourceY - h * 1.5;
  } else if (fond !== null && targetX < sourceX && sourcePosition === Position.Right) {
    const bas = Math.max(fond, sourceY + 28, targetY + 28);
    chemin = traceDuRetour(sourceX, sourceY, targetX, targetY, bas);
    lx = (sourceX + targetX) / 2;
    ly = bas;
  } else if (haut !== null && targetX > sourceX) {
    chemin = traceDuDetour(sourceX, sourceY, targetX, targetY, haut);
    lx = (sourceX + targetX) / 2;
    ly = haut;
  } else {
    [chemin, lx, ly] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
    ly += ecart;
  }
  const nom = [l.libelle, l.marque && MOTS[l.marque]].filter(Boolean).join(' · ');
  return (
    <>
      <BaseEdge id={id} path={chemin} markerEnd={markerEnd} interactionWidth={18} className={['trait', l.pointille && 'est-pointille', l.marque && `est-${l.marque}`, l.alerte && 'est-alerte', (l.accent || selected) && 'est-accent'].filter(Boolean).join(' ')} />
      {(nom || l.note || l.repere) && <EdgeLabelRenderer><button type="button" tabIndex={-1} data-lien={id} className={`trait-nom nodrag nopan${selected ? ' est-choisi' : ''}${l.marque ? ` est-${l.marque}` : ''}${l.alerte ? ' est-alerte' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }} onClick={ouvrir} disabled={!ouvrir}>{l.repere && <span className="repere-note">{l.repere}</span>}{nom}{l.note && <small>{l.note}</small>}</button></EdgeLabelRenderer>}
    </>
  );
});

/** Marge du dessin entier : les outils en haut, le zoom et la légende en bas. */
const MARGE = { x: '32px', top: '52px', bottom: '44px' } as const;
const TYPES_NOEUD = { bloc: Bloc };
const TYPES_LIEN = { trait: Trait };
const FRANCAIS = {
  'node.a11yDescription.default': 'Entrée ou Espace pour choisir ce bloc, Échap pour le quitter.',
  'node.a11yDescription.keyboardDisabled': 'Entrée ou Espace pour choisir ce bloc, puis les flèches pour le déplacer. Échap pour le quitter.',
  'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }: { direction: string; x: number; y: number }) => `Bloc déplacé vers ${({ up: 'le haut', down: 'le bas', left: 'la gauche', right: 'la droite' } as Record<string, string>)[direction] ?? direction}. Position : ${x}, ${y}.`,
  'edge.a11yDescription.default': 'Entrée ou Espace pour choisir ce lien, Échap pour le quitter.',
  'controls.ariaLabel': 'Zoom du schéma', 'controls.zoomIn.ariaLabel': 'Agrandir', 'controls.zoomOut.ariaLabel': 'Réduire', 'controls.fitView.ariaLabel': 'Tout voir', 'controls.interactive.ariaLabel': 'Verrouiller',
  'minimap.ariaLabel': 'Vue réduite du schéma', 'handle.ariaLabel': 'Point d\'attache',
};

const lirePositions = (cle: string): Positions => { try { return JSON.parse(localStorage.getItem(`defar-schema:${cle}`) ?? '{}'); } catch { return {}; } };
const garderPositions = (cle: string, p: Positions) => { try { if (Object.keys(p).length) localStorage.setItem(`defar-schema:${cle}`, JSON.stringify(p)); else localStorage.removeItem(`defar-schema:${cle}`); } catch { /* le dessin reste celui de la page */ } };

function Toile({ nom, cle, noeuds, liens, sens = 'LR', actif, ouvrirNoeud, ouvrirLien, ouvrirLigne, relier, poser, gestes: offerts, carte, ajouter, legende, outils, hauteur }: PropsSchema) {
  const [mises, setMises] = useState<Positions>(() => lirePositions(cle));
  const { fitView, screenToFlowPosition, getViewport, setCenter } = useReactFlow();
  const cadre = useRef<HTMLElement>(null);
  const [loin, setLoin] = useState(false); // de loin, le nom seul
  const etroit = matchMedia('(max-width: 720px), (pointer: coarse)').matches;
  const reliable = Boolean(relier) && !etroit;
  // Au doigt et sur un petit écran, on choisit et on lit : les gestes sont dans le panneau.
  const actions = etroit ? undefined : offerts;
  const [ecrit, setEcrit] = useState<Ecrit>(null);
  const [menu, setMenu] = useState<MenuOuvert | null>(null);
  const [rappel, setRappel] = useState(false);
  const [bouge, setBouge] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  /** Le prochain bloc créé reste là où l'on a cliqué : sa place est gardée dans le navigateur, jamais dans le modèle. */
  const aPlacer = useRef<{ point: Point; connus: Set<string> } | null>(null);
  const clic = useRef(0);
  const auto = useMemo(() => disposer(noeuds, liens, { sens }), [noeuds, liens, sens]);
  const positions = useMemo(() => ({ ...auto, ...Object.fromEntries(Object.entries(mises).filter(([id]) => id in auto)) }), [auto, mises]);
  const gestes = useRef({ ouvrirLigne, ouvrirLien, actions });
  gestes.current = { ouvrirLigne, ouvrirLien, actions };
  const voulus = useMemo<Node<DonneesBloc>[]>(() => noeuds.map((n) => (actif === n.id && n.toutes ? { ...n, lignes: n.toutes } : n)).map((n) => (actif === n.id && actions?.ligne && !n.estompe ? { ...n, saisie: true } : n)).map((n) => ({
    id: n.id, type: 'bloc', position: positions[n.id], ...tailleDe(n), selected: actif === n.id, zIndex: actif === n.id ? 10 : 0,
    data: { n, sens, reliable, ...(actions ? { gestes: actions, ecrire: setEcrit, ...(ecrit?.id === n.id ? { ecrit: ecrit.quoi } : {}) } : {}), ouvrirLigne: ouvrirLigne ? (l) => gestes.current.ouvrirLigne?.(n.id, l) : undefined },
    ariaLabel: [`${n.sorte} ${n.titre}`, n.detail, n.marque && MOTS[n.marque], n.alerte, n.repere && `note ${n.repere}`, n.lignes?.length && `contient ${n.lignes.map((l) => l.texte).join(', ')}`].filter(Boolean).join('. '),
    // La mesure du navigateur n'est pas attendue : les tailles sont calculées.
    measured: tailleDe(n), initialWidth: tailleDe(n).width, initialHeight: tailleDe(n).height,
  })), [noeuds, positions, sens, reliable, actif, ecrit, actions, Boolean(ouvrirLigne)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [vus, setVus, surNoeuds] = useNodesState(voulus);
  useEffect(() => setVus(voulus), [voulus, setVus]);
  const traits = useMemo<Edge<DonneesLien>[]>(() => {
    const vusEntre = new Map<string, number>();
    let retours = 0;
    let detours = 0;
    return liens.map((l) => {
      const fond = sens === 'LR' ? fondDuRetour(l, noeuds, positions) : null;
      const haut = sens === 'LR' && fond === null ? hautDuDetour(l, noeuds, positions) : null;
      const paire = [l.source, l.cible].sort().join('\n');
      const rang = vusEntre.get(paire) ?? 0;
      if ((fond === null && haut === null) || l.source === l.cible) vusEntre.set(paire, rang + 1); // un retour passe par le bas, un détour par le haut
      const choisi = Boolean(actif) && (actif === l.id || actif === l.groupe);
      return { id: l.id, source: l.source, target: l.cible, type: 'trait', selected: choisi, ...(choisi && actions ? { zIndex: 20, reconnectable: actions.rebrancher.bouts === 'deux' ? true : 'target' as const } : { reconnectable: false }), ariaLabel: [l.phrase, l.marque && MOTS[l.marque], l.repere && `note ${l.repere}`].filter(Boolean).join('. '), markerEnd: l.sansFleche ? undefined : { type: MarkerType.ArrowClosed, width: 16, height: 16 }, data: { l, rang, fond: fond === null ? null : fond + 24 * retours++, haut: haut === null ? null : haut - 24 * detours++, ouvrir: ouvrirLien ? () => gestes.current.ouvrirLien?.(l.id) : undefined } };
    });
  }, [liens, noeuds, positions, sens, actif, actions, Boolean(ouvrirLien)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Le dessin entier se montre à l'ouverture, et quand des blocs arrivent ou partent.
  const signature = noeuds.map((n) => n.id).join('\n');
  useEffect(() => { requestAnimationFrame(() => void fitView({ padding: MARGE, maxZoom: 1 })); }, [signature, fitView]);
  // Ce qui vient d'être choisi reste sous les yeux, même quand le panneau prend de la place.
  useEffect(() => {
    if (!actif) return undefined;
    const h = window.setTimeout(() => {
      const l = liens.find((x) => x.id === actif || x.groupe === actif);
      const trouve = noeuds.find((x) => x.id === (l ? l.source : actif));
      const n = trouve?.toutes && !l ? { ...trouve, lignes: trouve.toutes } : trouve;
      const boite = cadre.current?.getBoundingClientRect();
      if (!n || !boite) return;
      const { x, y, zoom } = getViewport();
      const p = positions[n.id];
      const t = tailleDe(n);
      const [gauche, haut] = [p.x * zoom + x, p.y * zoom + y];
      const horsDeVue = gauche < 0 || haut < 0 || gauche + t.width * zoom > boite.width || haut + t.height * zoom > boite.height;
      // Trop petit pour être lu : on s'approche. « Tout voir » rend le dessin entier.
      const illisible = zoom < 0.4;
      if (horsDeVue || illisible) void setCenter(p.x + t.width / 2, p.y + t.height / 2, { zoom: illisible ? 0.7 : zoom, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200 });
    }, 60);
    return () => window.clearTimeout(h);
  }, [actif]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranger = () => { setMises({}); garderPositions(cle, {}); requestAnimationFrame(() => void fitView({ padding: MARGE, maxZoom: 1, duration: 200 })); };
  const surClavier = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    const cible = (e.target as HTMLElement).closest<HTMLElement>('.react-flow__node, .react-flow__edge');
    const id = cible?.dataset.id;
    if (!id || cible !== e.target) return;
    if (cible.classList.contains('react-flow__node')) ouvrirNoeud?.(id); else ouvrirLien?.(id);
  };
  // ---- Gestes ----
  useEffect(() => {
    const p = aPlacer.current;
    if (!p) return;
    const neuf = noeuds.find((n) => !p.connus.has(n.id));
    if (!neuf) return;
    aPlacer.current = null;
    setMises((m) => { const s = { ...m, [neuf.id]: p.point }; garderPositions(cle, s); return s; });
  }, [noeuds, cle]);
  // Une carte refermée sans rien créer ne laisse pas sa place au bloc d'après.
  useEffect(() => { if (carte) return undefined; const h = window.setTimeout(() => { aPlacer.current = null; }, 4000); return () => window.clearTimeout(h); }, [carte, menu]);
  useEffect(() => () => window.clearTimeout(clic.current), []);
  const poserIci = (source: string | null, ecran: { x: number; y: number }) => {
    const p = screenToFlowPosition(ecran);
    setPoint(p);
    aPlacer.current = actions ? { point: { x: Math.round(p.x), y: Math.round(p.y - 19) }, connus: new Set(noeuds.map((n) => n.id)) } : null;
    poser?.(source);
  };
  /** Le bloc ou le lien d'un identifiant ; un groupe de liens compte pour son premier. */
  const cibleDe = (id: string | null | undefined): CibleGeste => {
    if (!id) return null;
    if (noeuds.some((n) => n.id === id)) return { sorte: 'bloc', id };
    const l = liens.find((x) => x.id === id || x.groupe === id);
    return l ? { sorte: 'lien', id: l.id } : null;
  };
  const sujetDe = (c: CibleGeste) => (!c ? nom : c.sorte === 'bloc' ? noeuds.find((n) => n.id === c.id)!.titre : liens.find((l) => l.id === c.id)!.libelle ?? '');
  const gestesDe = (c: CibleGeste): GesteSchema[] => ((actions?.de(c) ?? []).filter(Boolean) as GesteSchema[]).map((g) => (!g.surPlace || c?.sorte !== 'bloc' ? g : {
    ...g, faire: () => { if (g.surPlace === 'ligne') ouvrirNoeud?.(c.id); requestAnimationFrame(() => setEcrit({ id: c.id, quoi: g.surPlace! })); },
  }));
  const ouvrirMenu = (c: CibleGeste, x: number, y: number) => {
    const liste = gestesDe(c);
    setMenu(liste.length ? { sujet: sujetDe(c), gestes: liste, x, y } : null);
  };
  const auClicDroit = (e: React.MouseEvent | MouseEvent, c: CibleGeste) => {
    if (!actions) return;
    e.preventDefault();
    if (!c) { const p = screenToFlowPosition({ x: e.clientX, y: e.clientY }); setPoint(p); aPlacer.current = { point: { x: Math.round(p.x), y: Math.round(p.y - 19) }, connus: new Set(noeuds.map((n) => n.id)) }; }
    ouvrirMenu(c, e.clientX, e.clientY);
  };
  // Les touches valent pour ce qui a le clavier dans le dessin, sinon pour ce qui est choisi (le panneau l'a pris).
  const auClavier = useRef<(e: KeyboardEvent) => void>(() => {});
  auClavier.current = (e) => {
    if (!actions || e.defaultPrevented || carte || menu || ecrit || document.querySelector('.voile, .surface-flottante')) return;
    const t = e.target as HTMLElement;
    const surElement = cadre.current?.contains(t) ? t.closest<HTMLElement>('.react-flow__node, .react-flow__edge') : null;
    if (!surElement && t.closest('input, textarea, select, button, a, summary, [contenteditable], [role="option"], [role="row"]')) return;
    const c = cibleDe(surElement?.dataset.id ?? actif);
    if (!c) return;
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      const b = dansLeDessin(cadre.current, c.id)?.getBoundingClientRect();
      if (b) { e.preventDefault(); ouvrirMenu(c, b.left + 12, b.bottom + 4); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const touche = e.key === 'Delete' ? 'Suppr' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    const g = gestesDe(c).find((x) => x.touche === touche);
    if (!g) return;
    e.preventDefault();
    if (g.empeche) statut.poser({ etat: 'info', texte: g.empeche }); else g.faire?.();
  };
  useEffect(() => { const f = (e: KeyboardEvent) => auClavier.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  // Un clic ouvre le panneau, un double-clic renomme : le panneau attend, car il décalerait le bloc sous le second clic.
  const auClic = (e: React.MouseEvent, id: string) => {
    if (!actions) { ouvrirNoeud?.(id); return; }
    if (e.detail > 1) return;
    window.clearTimeout(clic.current);
    clic.current = window.setTimeout(() => ouvrirNoeud?.(id), 260);
  };
  const auDoubleClic = (e: React.MouseEvent, id: string) => {
    if (!actions || noeuds.find((n) => n.id === id)?.estompe || (e.target as HTMLElement).closest('ul, .react-flow__handle')) return;
    window.clearTimeout(clic.current);
    setEcrit({ id, quoi: 'nom' });
  };
  const choisie = cibleDe(actif);
  /** Un trait lâché n'importe où sur un bloc y arrive, sans viser son petit rond. */
  const pointDe = (e: MouseEvent | TouchEvent) => { const p = 'changedTouches' in e ? e.changedTouches[0]! : e; return { x: p.clientX, y: p.clientY }; };
  const blocSous = ({ x, y }: Point) => document.elementsFromPoint(x, y).map((n) => n.closest<HTMLElement>('.react-flow__node')).find((n) => n && cadre.current?.contains(n))?.dataset.id ?? null;
  const rebrancher = (id: string, bout: 'depart' | 'arrivee', vers: string) => {
    const l = liens.find((x) => x.id === id);
    if (l && vers !== (bout === 'depart' ? l.source : l.cible)) actions?.rebrancher.faire(id, bout, vers);
  };
  const debut = useRef<string | null>(null);
  const finDuLien = useCallback((e: MouseEvent | TouchEvent, etat: { isValid: boolean | null; toNode: unknown }) => {
    // Lâché dans le vide : créer ce qui manque, puis le relier.
    const p = pointDe(e);
    const depart = debut.current;
    const vise = etat.isValid ? null : blocSous(p);
    if (!etat.isValid && depart) {
      if (vise) { if (vise !== depart && !noeuds.find((n) => n.id === depart)?.estompe) relier?.(depart, vise); } else if (poser && (e.target as HTMLElement).classList?.contains('react-flow__pane')) poserIci(depart, p);
    }
    setBouge(false);
    debut.current = null;
  }, [poser, relier, noeuds, actions]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section ref={cadre} className={`schema${loin ? ' est-loin' : ''}${actions ? ' a-gestes' : ''}`} style={hauteur ? { height: hauteur } : undefined} aria-label={`Schéma : ${nom}`} onKeyDown={surClavier}
      onDoubleClick={poser && !etroit ? (e) => { if ((e.target as HTMLElement).classList.contains('react-flow__pane')) poserIci(null, { x: e.clientX, y: e.clientY }); } : undefined}>
      <div className="schema-outils">
        {outils}
        {actions && <BoutonIcone nom="Gestes du schéma" icone="info" onPress={() => setRappel(true)} />}
        {poser && ajouter && !etroit && <BoutonIcone nom={ajouter} icone="plus" onPress={() => poser(null)} />}
        <BoutonIcone nom="Ranger" icone="ranger" onPress={ranger} isDisabled={!Object.keys(mises).length} />
        <MenuActions compact sujet={nom} actions={[{ libelle: 'Enregistrer en image (PNG)', icone: 'image', faire: () => void exporterImage('png', nom, noeuds, liens, positions) }, { libelle: 'Enregistrer en dessin (SVG)', icone: 'image', faire: () => void exporterImage('svg', nom, noeuds, liens, positions) }]} />
      </div>
      <ReactFlow nodes={vus} edges={traits} nodeTypes={TYPES_NOEUD} edgeTypes={TYPES_LIEN} onNodesChange={surNoeuds} ariaLabelConfig={FRANCAIS} onMove={(_, v) => setLoin(v.zoom < 0.5)}
        onNodeClick={(e, n) => auClic(e, n.id)} onNodeDoubleClick={(e, n) => auDoubleClic(e, n.id)}
        onNodeContextMenu={(e, n) => auClicDroit(e, { sorte: 'bloc', id: n.id })} onEdgeContextMenu={(e, l) => auClicDroit(e, { sorte: 'lien', id: l.id })} onPaneContextMenu={(e) => auClicDroit(e, null)}
        onReconnect={actions && ((l, c) => { if (c.source !== l.source) rebrancher(l.id, 'depart', c.source); else rebrancher(l.id, 'arrivee', c.target); })} onReconnectStart={() => setBouge(true)}
        onReconnectEnd={(e, l, _bout, etat) => { setBouge(false); const vise = etat.isValid ? null : blocSous(pointDe(e)); if (vise) rebrancher(l.id, etat.fromHandle?.type === 'target' ? 'depart' : 'arrivee', vise); }} reconnectRadius={9} connectOnClick={false}
        onNodeDragStart={() => setBouge(true)} onEdgeClick={(_, l) => ouvrirLien?.(l.id)}
        onNodeDragStop={(_, _n, deplaces) => { setBouge(false); if (deplaces.every((d) => positions[d.id]?.x === Math.round(d.position.x) && positions[d.id]?.y === Math.round(d.position.y))) return; setMises((m) => { const s = { ...m, ...Object.fromEntries(deplaces.map((d) => [d.id, { x: Math.round(d.position.x), y: Math.round(d.position.y) }])) }; garderPositions(cle, s); return s; }); }}
        onConnectStart={(_, p) => { setBouge(true); debut.current = p.handleType === 'source' ? p.nodeId : null; }} onConnectEnd={finDuLien} onConnect={(c) => { if (c.source && c.target) relier?.(c.source, c.target); }}
        nodesDraggable={!etroit} nodesConnectable={reliable} connectionRadius={36} deleteKeyCode={null} zoomOnDoubleClick={false} minZoom={0.15} maxZoom={2} preventScrolling={!etroit} panOnScroll={false} zoomOnScroll={false} zoomActivationKeyCode={['Meta', 'Control']} fitView fitViewOptions={{ padding: MARGE, maxZoom: 1 }} onlyRenderVisibleElements={noeuds.length > 60}>
        <Background gap={20} size={1} />
        <Controls showInteractive={false} position="bottom-left" />
        {noeuds.length > 16 && !etroit && <MiniMap pannable zoomable position="bottom-right" />}
      </ReactFlow>
      {legende && <div className="schema-legende">{legende}</div>}
      {actions && choisie && !carte && !ecrit && !menu && !bouge && <Barre cadre={cadre} pres={choisie.id} sujet={sujetDe(choisie)} gestes={gestesDe(choisie)} menu={(b) => { const r = b.getBoundingClientRect(); ouvrirMenu(choisie, r.left, r.bottom + 4); }} />}
      {actions && carte && <Carte key={`${carte.titre}:${carte.pres ?? ''}`} cadre={cadre} carte={carte} point={point} />}
      {!actions && carte && <Fenetre titre={carte.titre} fermer={carte.fermer}>{carte.contenu}</Fenetre>}
      {menu && <MenuIci menu={menu} fermer={() => setMenu(null)} />}
      {actions && !choisie && !carte && <Bandeau rappel={actions.rappel} tout={() => setRappel(true)} />}
      {actions && rappel && <FenetreDesGestes rappel={actions.rappel} fermer={() => setRappel(false)} />}
    </section>
  );
}

export default function Canevas(p: PropsSchema) { return <ReactFlowProvider key={p.cle}><Toile {...p} /></ReactFlowProvider>; }
