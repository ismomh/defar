// Dossier de l'application : la forme de la réponse, et le schéma des objets posé sur une page. Calcul pur.
import { disposer } from '../schema/disposition';
import { svgDuSchema } from '../schema/image';
import type { LienSchema, NoeudSchema } from '../schema/types';

export interface Dossier {
  etat: 'projet' | 'brouillon'; brouillon: boolean;
  application: { label: string; version: string | null; description: string | null };
  chapeau: string;
  besoin: { enonce: string | null; exigences: { id: string; texte: string; /** Rien ne la réalise, ou aucun essai ne la prouve. */ manque?: 'ouverte' | 'sans-preuve' }[] };
  modules: { module: string; label: string; objets: { id: string; label: string; liste?: boolean; champs: { label: string; type: string; obligatoire?: boolean; note?: string }[]; liens: string[] }[]; noeuds: { id: string; label: string; voisin?: string; champs: { label: string; type: string }[] }[]; liens: { id: string; source: string; cible: string; label: string }[] }[];
  cycles: { label: string; objet: string; chemin: string[]; issues: string[]; gestes: { label: string; trajet: string; qui: string; details: string[] }[]; circuits: { label: string; ordre: boolean; phrase: string; etapes: string[]; refus: string | null }[] }[];
  droits: { roles: { label: string; notes: string[] }[]; lignes: { objet: string; cases: ({ acces: { texte: string; limites: string[] }[]; gestes: string[]; decide: string[] } | null)[] }[] };
  regles: { objet: string; textes: string[] }[];
  decisions: string[];
}

/** Largeur utile d'une feuille à l'écran, et la plus petite échelle où les mots du schéma se lisent encore imprimés. */
const FEUILLE = 640;
const LISIBLE = 0.62;
const CHAMPS = 5;

const court = (t: string) => (t.length > 22 ? `${t.slice(0, 21)}…` : t);

/**
 * Le schéma des objets d'un module, en image. S'il est trop large pour la page, les objets des autres modules s'en vont
 * d'abord, puis les blocs se resserrent ; s'il l'est encore, il n'y a pas de schéma : les phrases disent les mêmes liens.
 */
export function dessinDesObjets(m: Dossier['modules'][number]): { image: string; largeur: number; hauteur: number } | null {
  for (const [voisins, serre] of [[true, false], [false, false], [false, true]]) {
    const gardes = m.noeuds.filter((n) => voisins || !n.voisin);
    const ids = new Set(gardes.map((n) => n.id));
    const liens: LienSchema[] = m.liens.filter((l) => ids.has(l.source) && ids.has(l.cible)).map((l) => ({ id: l.id, source: l.source, cible: l.cible, phrase: l.label }));
    if (!liens.length) continue;
    const noeuds: NoeudSchema[] = gardes.map((n) => {
      const reste = n.champs.length - CHAMPS;
      const lignes = n.champs.slice(0, reste === 1 ? CHAMPS + 1 : CHAMPS).map((c) => (serre ? { id: c.label, texte: court(c.label) } : { id: c.label, texte: c.label, detail: c.type }));
      return { id: n.id, titre: serre ? court(n.label) : n.label, sorte: 'Objet', ...(serre ? { largeur: 164 } : {}), ...(n.voisin ? { detail: n.voisin, estompe: true } : {}), lignes: [...lignes, ...(reste > 1 ? [{ id: '…', texte: `et ${reste} autres` }] : [])] };
    });
    const { svg, largeur, hauteur } = svgDuSchema(m.label, noeuds, liens, disposer(noeuds, liens));
    if (FEUILLE / largeur >= LISIBLE) return { image: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, largeur, hauteur };
  }
  return null;
}
