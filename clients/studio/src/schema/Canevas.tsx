// Le composant de tous les schémas du studio, sur React Flow (docs/refonte-studio-defar.md, section 5.3) : zoom, sélection,
// clavier, légende, panneau, image. Une vue ne lui donne que ses blocs, ses liens et ses gestes. Chargé à la demande.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { BoutonIcone, Marque, MenuActions } from '../atelier/base';
import { Icone } from '../atelier/Icone';
import { disposer, fondDuRetour, hautDuDetour, tailleDe, traceDuDetour, traceDuRetour, type Positions } from './disposition';
import { exporterImage } from './image';
import { MOTS, type LienSchema, type NoeudSchema, type PropsSchema } from './types';
import './schema.css';

const TON = { ajoute: 'ajoute', modifie: 'modifie', retire: 'retire' } as const;
type DonneesBloc = { n: NoeudSchema; sens: 'LR' | 'TB'; ouvrirLigne?: (ligne: string) => void; reliable: boolean };

const Bloc = memo(function Bloc({ data, selected }: NodeProps<Node<DonneesBloc>>) {
  const { n, sens, ouvrirLigne, reliable } = data;
  const [entree, sortie] = sens === 'LR' ? [Position.Left, Position.Right] : [Position.Top, Position.Bottom];
  return (
    <div className={['bloc', `est-${n.forme ?? 'bloc'}`, n.estompe && 'est-estompe', n.marque && `est-${n.marque}`, selected && 'est-choisi'].filter(Boolean).join(' ')}>
      <Handle type="target" position={entree} isConnectable={reliable} />
      <p className="bloc-titre"><span>{n.titre}</span>{n.alerte && <span className="bloc-alerte" title={n.alerte}><Icone nom="anomalies" taille={13} /></span>}</p>
      {(n.detail || n.marque) && <p className="bloc-detail">{n.detail}{n.marque && <Marque ton={TON[n.marque]}>{MOTS[n.marque]}</Marque>}</p>}
      {n.lignes && n.lignes.length > 0 && <ul>{n.lignes.map((l) => <li key={l.id} className={l.marque && `est-${l.marque}`}>{ouvrirLigne && !n.estompe ? <button type="button" tabIndex={-1} className="nodrag" onClick={(e) => { e.stopPropagation(); ouvrirLigne(l.id); }}>{l.texte}</button> : <span title={l.texte}>{l.texte}</span>}{l.detail && <small>{l.detail}</small>}</li>)}</ul>}
      <Handle type="source" position={sortie} isConnectable={reliable && !n.estompe} />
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
      {(nom || l.note) && <EdgeLabelRenderer><button type="button" tabIndex={-1} className={`trait-nom nodrag nopan${selected ? ' est-choisi' : ''}${l.marque ? ` est-${l.marque}` : ''}${l.alerte ? ' est-alerte' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }} onClick={ouvrir} disabled={!ouvrir}>{nom}{l.note && <small>{l.note}</small>}</button></EdgeLabelRenderer>}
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

function Toile({ nom, cle, noeuds, liens, sens = 'LR', actif, ouvrirNoeud, ouvrirLien, ouvrirLigne, relier, poser, ajouter, legende, outils, hauteur }: PropsSchema) {
  const [mises, setMises] = useState<Positions>(() => lirePositions(cle));
  const { fitView, screenToFlowPosition, getViewport, setCenter } = useReactFlow();
  const cadre = useRef<HTMLElement>(null);
  const [loin, setLoin] = useState(false); // de loin, le nom seul
  const etroit = matchMedia('(max-width: 720px), (pointer: coarse)').matches;
  const reliable = Boolean(relier) && !etroit;
  const auto = useMemo(() => disposer(noeuds, liens, { sens }), [noeuds, liens, sens]);
  const positions = useMemo(() => ({ ...auto, ...Object.fromEntries(Object.entries(mises).filter(([id]) => id in auto)) }), [auto, mises]);
  const gestes = useRef({ ouvrirLigne, ouvrirLien });
  gestes.current = { ouvrirLigne, ouvrirLien };
  const voulus = useMemo<Node<DonneesBloc>[]>(() => noeuds.map((n) => (actif === n.id && n.toutes ? { ...n, lignes: n.toutes } : n)).map((n) => ({
    id: n.id, type: 'bloc', position: positions[n.id], ...tailleDe(n), selected: actif === n.id, zIndex: actif === n.id ? 10 : 0,
    data: { n, sens, reliable, ouvrirLigne: ouvrirLigne ? (l) => gestes.current.ouvrirLigne?.(n.id, l) : undefined },
    ariaLabel: [`${n.sorte} ${n.titre}`, n.detail, n.marque && MOTS[n.marque], n.alerte, n.lignes?.length && `contient ${n.lignes.map((l) => l.texte).join(', ')}`].filter(Boolean).join('. '),
    // La mesure du navigateur n'est pas attendue : les tailles sont calculées.
    measured: tailleDe(n), initialWidth: tailleDe(n).width, initialHeight: tailleDe(n).height,
  })), [noeuds, positions, sens, reliable, actif, Boolean(ouvrirLigne)]); // eslint-disable-line react-hooks/exhaustive-deps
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
      return { id: l.id, source: l.source, target: l.cible, type: 'trait', selected: Boolean(actif) && (actif === l.id || actif === l.groupe), ariaLabel: [l.phrase, l.marque && MOTS[l.marque]].filter(Boolean).join('. '), markerEnd: l.sansFleche ? undefined : { type: MarkerType.ArrowClosed, width: 16, height: 16 }, data: { l, rang, fond: fond === null ? null : fond + 24 * retours++, haut: haut === null ? null : haut - 24 * detours++, ouvrir: ouvrirLien ? () => gestes.current.ouvrirLien?.(l.id) : undefined } };
    });
  }, [liens, noeuds, positions, sens, actif, Boolean(ouvrirLien)]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const debut = useRef<string | null>(null);
  const finDuLien = useCallback((e: MouseEvent | TouchEvent, etat: { isValid: boolean | null; toNode: unknown }) => {
    // Lâché dans le vide : créer ce qui manque, puis le relier.
    if (!etat.isValid && !etat.toNode && poser && debut.current && (e.target as HTMLElement).classList?.contains('react-flow__pane')) poser(debut.current);
    debut.current = null;
  }, [poser]);
  return (
    <section ref={cadre} className={`schema${loin ? ' est-loin' : ''}`} style={hauteur ? { height: hauteur } : undefined} aria-label={`Schéma : ${nom}`} onKeyDown={surClavier}
      onDoubleClick={poser && !etroit ? (e) => { if ((e.target as HTMLElement).classList.contains('react-flow__pane')) { screenToFlowPosition({ x: e.clientX, y: e.clientY }); poser(null); } } : undefined}>
      <div className="schema-outils">
        {outils}
        {poser && ajouter && !etroit && <BoutonIcone nom={ajouter} icone="plus" onPress={() => poser(null)} />}
        <BoutonIcone nom="Ranger" icone="ranger" onPress={ranger} isDisabled={!Object.keys(mises).length} />
        <MenuActions compact sujet={nom} actions={[{ libelle: 'Enregistrer en image (PNG)', icone: 'image', faire: () => void exporterImage('png', nom, noeuds, liens, positions) }, { libelle: 'Enregistrer en dessin (SVG)', icone: 'image', faire: () => void exporterImage('svg', nom, noeuds, liens, positions) }]} />
      </div>
      <ReactFlow nodes={vus} edges={traits} nodeTypes={TYPES_NOEUD} edgeTypes={TYPES_LIEN} onNodesChange={surNoeuds} ariaLabelConfig={FRANCAIS} onMove={(_, v) => setLoin(v.zoom < 0.5)}
        onNodeClick={(_, n) => ouvrirNoeud?.(n.id)} onEdgeClick={(_, l) => ouvrirLien?.(l.id)}
        onNodeDragStop={(_, _n, deplaces) => setMises((m) => { const s = { ...m, ...Object.fromEntries(deplaces.map((d) => [d.id, { x: Math.round(d.position.x), y: Math.round(d.position.y) }])) }; garderPositions(cle, s); return s; })}
        onConnectStart={(_, p) => { debut.current = p.handleType === 'source' ? p.nodeId : null; }} onConnectEnd={finDuLien} onConnect={(c) => { if (c.source && c.target) relier?.(c.source, c.target); }}
        nodesDraggable={!etroit} nodesConnectable={reliable} connectionRadius={36} deleteKeyCode={null} zoomOnDoubleClick={false} minZoom={0.15} maxZoom={2} preventScrolling={!etroit} panOnScroll={false} zoomOnScroll={false} zoomActivationKeyCode={['Meta', 'Control']} fitView fitViewOptions={{ padding: MARGE, maxZoom: 1 }} onlyRenderVisibleElements={noeuds.length > 60}>
        <Background gap={20} size={1} />
        <Controls showInteractive={false} position="bottom-left" />
        {noeuds.length > 16 && !etroit && <MiniMap pannable zoomable position="bottom-right" />}
      </ReactFlow>
      {legende && <div className="schema-legende">{legende}</div>}
    </section>
  );
}

export default function Canevas(p: PropsSchema) { return <ReactFlowProvider key={p.cle}><Toile {...p} /></ReactFlowProvider>; }
