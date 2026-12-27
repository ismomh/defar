// Organigramme : les blocs et les liens tirés de l'arbre du jeu d'essai. Calcul pur.
import type { LienSchema, NoeudSchema } from '../../schema';

export interface Structure { cle: string; libelle: string; niveauLabel?: string; parent?: string | null; profondeur: number; enfants: string[]; personas: string[]; reserves: any[]; herites: any[] }
export interface Arbre { structures: Structure[]; racines: string[] }
/** Au-delà, un schéma ne se lit plus (section 5.2) : les niveaux du bas se replient. */
export const MAX_BLOCS = 40;

/** Structures d'une racine dans l'ordre de lecture : chacune suivie de ce qu'il y a dessous. */
export function enOrdre(s: Arbre, racine: string): Structure[] {
  const par = new Map(s.structures.map((x) => [x.cle, x]));
  const vues = new Set<string>();
  const visiter = (cle: string): Structure[] => { const x = par.get(cle); if (!x || vues.has(cle)) return []; vues.add(cle); return [x, ...x.enfants.flatMap(visiter)]; };
  return visiter(racine);
}

/** Les blocs montrés : tout l'arbre s'il est petit, sinon ses premiers niveaux, et le voisinage de la structure ouverte. */
export function dessinDesStructures(s: Arbre, ouverte: string | null): { noeuds: NoeudSchema[]; liens: LienSchema[]; caches: number } {
  const par = new Map(s.structures.map((x) => [x.cle, x]));
  let limite = Math.max(0, ...s.structures.map((x) => x.profondeur));
  while (limite > 0 && s.structures.filter((x) => x.profondeur <= limite).length > MAX_BLOCS) limite -= 1;
  const vues = new Set(s.structures.filter((x) => x.profondeur <= limite).map((x) => x.cle));
  for (const c of (ouverte && par.get(ouverte)?.enfants) || []) vues.add(c);
  for (let x = ouverte ? par.get(ouverte) : undefined; x && !vues.has(x.cle); x = x.parent ? par.get(x.parent) : undefined) vues.add(x.cle);
  const montrees = s.structures.filter((x) => vues.has(x.cle));
  const noeuds = montrees.map((x): NoeudSchema => {
    const dessous = x.enfants.filter((c) => !vues.has(c)).length;
    const roles = x.reserves.length;
    return { id: x.cle, titre: x.libelle, sorte: 'Structure', detail: [x.niveauLabel, x.personas.length && `${x.personas.length} pers.`, roles && `${roles} rôle${roles > 1 ? 's' : ''} réservé${roles > 1 ? 's' : ''}`, dessous && `${dessous} en dessous`].filter(Boolean).join(' · ') };
  });
  const liens = montrees.filter((x) => x.parent && vues.has(x.parent)).map((x) => ({ id: `${x.parent}>${x.cle}`, source: x.parent!, cible: x.cle, phrase: `« ${x.libelle} » est rattachée à « ${par.get(x.parent!)!.libelle} »` }));
  return { noeuds, liens, caches: s.structures.length - montrees.length };
}
