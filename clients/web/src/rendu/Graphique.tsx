// Graphique (wf-chart) dessiné en SVG par React, sans bibliothèque : barres, courbe ou secteurs. Même
// géométrie que wf (graphique.ts) ; une infobulle par marque, une légende dès deux séries et pour les
// secteurs ; à petite largeur, des barres verticales dont les libellés ne tiennent pas passent à
// l'horizontale.
import { useEffect, useId, useRef, useState } from 'react';
import { Empty } from 'antd';
import { useSocle } from '../contexte';
import { formaterNombre } from '../formats/nombres';
import { dessiner, libellesTiennent, type DonneesDeGraphique, type SorteDeGraphique } from './graphique';
import { booleen, lignes, liste, nombre, texte, type Composant } from './noeuds';

export interface ProprietesDeGraphique {
  donnees: DonneesDeGraphique;
  sorte: SorteDeGraphique;
  titre?: string;
  horizontal?: boolean;
  empile?: boolean;
  valeurs?: boolean;
  hauteur?: number;
  unite?: string;
  /** Décimales des valeurs affichées (échelle de la mesure). */
  decimales?: number;
  vide?: string;
}

/** Largeur affichée d'un élément (600 tant qu'elle est inconnue, par exemple dans jsdom). */
function useLargeur(): [React.RefObject<HTMLElement | null>, number] {
  const ref = useRef<HTMLElement | null>(null);
  const [largeur, setLargeur] = useState(600);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const mesurer = () => { if (element.clientWidth > 0) setLargeur(element.clientWidth); };
    mesurer();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(element);
    return () => observateur.disconnect();
  }, []);
  return [ref, largeur];
}

const classeDeSerie = (i: number) => `df-graphique-c${Math.min(i, 5) + 1}${i >= 6 ? ' df-graphique-hachure' : ''}`;

export function Graphique(p: ProprietesDeGraphique) {
  const { region } = useSocle();
  const [ref, largeur] = useLargeur();
  const motif = useId().replace(/:/g, '');
  const fmt = (v: number) => `${formaterNombre(v, region.langue, p.decimales ?? 2)}${p.unite ? ` ${p.unite}` : ''}`;
  const { donnees, sorte } = p;
  const resume = donnees.categories.map((c, j) => `${c} : ${donnees.valeurs[j]?.map(fmt).join(', ')}`).join(' ; ');
  const etiquette = [p.titre, resume].filter(Boolean).join(' — ');
  const vide = donnees.categories.length === 0;
  const horizontal = sorte === 'bar' && (Boolean(p.horizontal) || !libellesTiennent(donnees.categories, largeur));
  const dessin = vide ? null : dessiner(donnees, { sorte, horizontal, empile: p.empile, afficherValeurs: p.valeurs, hauteur: p.hauteur, largeur, formater: fmt });
  const legende = !vide && (donnees.series.length > 1 || sorte === 'pie')
    ? (sorte === 'pie' ? donnees.categories.map((c, i) => ({ nom: c, i, valeur: p.valeurs ? donnees.valeurs[i]?.[0] : undefined })) : donnees.series.map((s, i) => ({ nom: s, i, valeur: undefined })))
    : [];

  return (
    <figure ref={ref as React.RefObject<HTMLElement>} className={`df-graphique df-graphique-${sorte}${horizontal ? ' df-graphique-horizontal' : ''}`} role="img" aria-label={etiquette || 'Graphique'}>
      {p.titre ? <figcaption className="df-graphique-titre">{p.titre}</figcaption> : null}
      {vide || !dessin ? (
        <Empty className="df-graphique-vide" image={Empty.PRESENTED_IMAGE_SIMPLE} description={p.vide ?? 'Aucune donnée'} />
      ) : (
        <svg className="df-graphique-svg" viewBox={`0 0 ${dessin.largeur} ${dessin.hauteur}`} style={{ aspectRatio: `${dessin.largeur} / ${dessin.hauteur}` }} aria-hidden="true">
          <defs>
            <pattern id={`${motif}-h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" /></pattern>
          </defs>
          {dessin.grille.map((g, i) => <line key={`g${i}`} className={`df-graphique-grille${g.zero ? ' df-graphique-zero' : ''}`} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} />)}
          {dessin.graduations.map((t, i) => <text key={`t${i}`} className="df-graphique-graduation" x={t.x} y={t.y} textAnchor={t.ancre} dominantBaseline={t.centre ? 'central' : undefined}>{t.texte}</text>)}
          {dessin.categories.map((t, i) => (
            <text key={`c${i}`} className="df-graphique-categorie" x={t.x} y={t.y} textAnchor={t.ancre} dominantBaseline={t.centre ? 'central' : undefined}>
              {t.complet ? <title>{t.complet}</title> : null}{t.texte}
            </text>
          ))}
          {dessin.anneauVide ? <circle className="df-graphique-grille" cx={dessin.anneauVide.cx} cy={dessin.anneauVide.cy} r={dessin.anneauVide.r} fill="none" strokeWidth={dessin.anneauVide.epaisseur} /> : null}
          {dessin.courbes.map((c) => <polyline key={`l${c.serie}`} className={`df-graphique-courbe ${classeDeSerie(c.serie)}`} fill="none" points={c.points.map((pt) => pt.join(',')).join(' ')} />)}
          {dessin.marques.map((m, i) => (m.point
            ? <circle key={`m${i}`} className={`df-graphique-point ${classeDeSerie(m.serie)}`} cx={m.point.x} cy={m.point.y} r={4}><title>{m.infobulle}</title></circle>
            : (
              <g key={`m${i}`}>
                <path className={`df-graphique-marque ${classeDeSerie(m.serie)}`} d={m.d}><title>{m.infobulle}</title></path>
                {m.serie >= 6 ? <path d={m.d} fill={`url(#${motif}-h)`} className="df-graphique-motif" /> : null}
              </g>
            )))}
          {dessin.etiquettes.map((t, i) => <text key={`v${i}`} className="df-graphique-valeur" x={t.x} y={t.y} textAnchor={t.ancre} dominantBaseline={t.centre ? 'central' : undefined}>{t.texte}</text>)}
          {dessin.total ? <text className="df-graphique-total" x={dessin.total.x} y={dessin.total.y} textAnchor="middle" dominantBaseline="central">{dessin.total.texte}</text> : null}
        </svg>
      )}
      {legende.length ? (
        <div className="df-graphique-legende">
          {legende.map((l) => <span key={l.i} className="df-graphique-cle"><i className={classeDeSerie(l.i)} aria-hidden="true" />{l.nom}{l.valeur !== undefined ? <b> {fmt(l.valeur)}</b> : null}</span>)}
        </div>
      ) : null}
    </figure>
  );
}

/** Nombre écrit dans le contenu d'un wf-chart : espaces ignorés, virgule ou point décimal ; illisible → 0. */
function nombreDeCellule(cellule: string): number {
  const t = cellule.replace(/<[^>]*>/g, '').replace(/[\s  ]/g, '').replace(',', '.').replace('−', '-');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : 0;
}

/** Sorte d'un wf-chart (bar par défaut). */
export const sorteDe = (c: Composant): SorteDeGraphique => (texte(c, 'kind') === 'line' || texte(c, 'kind') === 'pie' ? (texte(c, 'kind') as SorteDeGraphique) : 'bar');

/** wf-chart écrit dans l'écran : « Libellé | valeur [| valeur…] » par ligne, séries dans series. */
export function GraphiqueStatique({ c }: { c: Composant }) {
  const rangees = lignes(c.contenu);
  const series = liste(c, 'series');
  const k = Math.max(1, series.length, ...rangees.map((r) => r.length - 1));
  const donnees: DonneesDeGraphique = {
    categories: rangees.map((r) => (r[0] ?? '').replace(/<[^>]*>/g, '')),
    series: Array.from({ length: k }, (_, i) => series[i] ?? (k > 1 ? `Série ${i + 1}` : '')),
    valeurs: rangees.map((r) => Array.from({ length: k }, (_, i) => nombreDeCellule(r[i + 1] ?? ''))),
  };
  return (
    <Graphique
      donnees={donnees}
      sorte={sorteDe(c)}
      titre={texte(c, 'label')}
      horizontal={booleen(c, 'horizontal')}
      empile={booleen(c, 'stacked')}
      valeurs={booleen(c, 'values')}
      hauteur={nombre(c, 'height')}
      unite={texte(c, 'unit')}
      vide={texte(c, 'empty')}
    />
  );
}
