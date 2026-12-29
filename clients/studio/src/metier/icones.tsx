// Icônes de l'application, dans le studio (docs/icones.md) : la bibliothèque, celles du projet, leurs noms en
// français et leur dessin. La bibliothèque est un fichier à part, chargé une fois, quand une page montre une icône.
import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, type ReactNode } from 'react';
import { dessinDeBibliotheque, dessinDuProjet, svgDe } from '../../../../src/icones/dessin.js';
import { preparerRecherche } from '../../../../src/icones/recherche.js';
import { couleursDeLApercu } from '../../../../src/studio/apercu-apparence.js';
import { useFiche } from '../api/requetes';
import type { Element } from '../api/types';
import { themeApplique } from './apparence';

/** [balise, attributs, enfants?] */
export type Forme = [string, Record<string, string>, Forme[]?];
export interface Dessin { viewBox: string; attrs: Record<string, string>; shapes: Forme[]; mask?: boolean }
interface Bibliotheque { version: string; mots: [string, string[]][]; icones: Record<string, unknown[]> }

export const APPLICATION: Element = { sorte: 'application' };
export interface IconeDuProjet { nom: string; label: string; ownColors?: boolean; viewBox: string; attrs?: Record<string, string>; shapes: Forme[]; usages: { sorte: 'groupe' | 'entree' | 'ecran'; label: string; module?: string; nom?: string }[] }

const lire = async () => { const biblio = (await import('../../../../src/icones/tabler.json')).default as unknown as Bibliotheque; return { biblio, recherche: preparerRecherche(biblio) }; };
export interface Icones {
  /** Null tant que la bibliothèque n'est pas lue. */
  recherche: ReturnType<typeof preparerRecherche> | null;
  echec: boolean;
  dessin: (nom: string) => Dessin | null;
  nomDe: (nom: string) => string;
  projet: IconeDuProjet[];
  utilisees: string[];
}
export function useIcones(): Icones {
  const { data, isError } = useQuery({ queryKey: ['bibliotheque-d-icones'], queryFn: lire, staleTime: Infinity, gcTime: Infinity });
  const { data: fiche } = useFiche(APPLICATION);
  return useMemo(() => {
    const projet: IconeDuProjet[] = fiche?.icones?.projet ?? [];
    const siennes = new Map(projet.map((i) => [i.nom, i]));
    return {
      recherche: data?.recherche ?? null, echec: isError, projet, utilisees: fiche?.icones?.utilisees ?? [],
      dessin: (nom) => {
        const i = siennes.get(nom);
        // Une icône mal formée (projet reçu de l'extérieur) est une anomalie du projet, pas une page qui tombe.
        try { return (i ? dessinDuProjet(i as never) : data ? dessinDeBibliotheque(data.biblio, nom) : null) as Dessin | null; } catch { return null; }
      },
      nomDe: (nom) => siennes.get(nom)?.label ?? data?.recherche.nomDe(nom) ?? nom,
    };
  }, [data, fiche, isError]);
}

/** Un dessin, toujours décoratif. svgDe n'écrit que des formes et des attributs d'une liste fermée, valeurs échappées. */
export function Trace({ dessin, taille = 18 }: { dessin: Dessin; taille?: number }) {
  const id = useId();
  const html = useMemo(() => { try { return svgDe(dessin as never, { taille, id }); } catch { return ''; } }, [dessin, taille, id]);
  return <span className="dessin" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
export function DessinDIcone({ icones, nom, taille = 18 }: { icones: Icones; nom: string; taille?: number }) {
  const dessin = icones.dessin(nom);
  return dessin ? <Trace dessin={dessin} taille={taille} /> : <span className="dessin" style={{ width: taille, height: taille }} />;
}

/** L'icône là où elle servira, aux couleurs de l'application : deux entrées de menu, en clair et en sombre, ou deux boutons. */
export function EnPlace({ usage, sujet, dessin }: { usage: 'menu' | 'bouton'; sujet: string; dessin: (taille: number) => ReactNode }) {
  const { data: f } = useFiche(APPLICATION);
  return (['clair', 'sombre'] as const).map((mode) => {
    const c = couleursDeLApercu(mode, f?.apparence?.couleur ?? null, f?.apparence ? themeApplique(f) : null);
    const style = { background: c.panneau, color: c.texteDiscret, borderColor: c.bordure };
    return usage === 'bouton'
      ? <div key={mode} className="icone-place est-bouton" style={style} aria-hidden="true"><span style={{ background: c.accent, color: c.sur }}>{dessin(16)}{sujet}</span><span style={{ color: c.texte, borderColor: c.bordure }}>{dessin(16)}{sujet}</span></div>
      : <div key={mode} className="icone-place" style={style} aria-hidden="true"><p style={{ background: c.doux, color: c.accent, fontWeight: 600 }}>{dessin(17)}<span>{sujet}</span></p><p><i /><span>Autre entrée</span></p></div>;
  });
}
