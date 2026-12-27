// Notes posées sur un schéma de la relecture : ce qu'on peut annoter, et le numéro que porte chaque bloc ou lien annoté.
import type { LienSchema, NoeudSchema } from '../schema/types';

export interface Note { n: number; date: string; schema: string; titre: string; cible: string; sur: string; texte: string; acteur?: { nom?: string } }
export interface Cible { cle: string; label: string; sorte: string }

/** Une transition qui part de plusieurs états est un seul élément : ses traits partagent la note. */
const cleDuLien = (l: LienSchema) => l.groupe ?? l.id;
export function ciblesDuDessin(noeuds: NoeudSchema[], liens: LienSchema[]): Cible[] {
  const vus = new Set<string>();
  const traits = liens.filter((l) => { const cle = cleDuLien(l); return !vus.has(cle) && vus.add(cle); });
  return [...noeuds.map((n) => ({ cle: n.id, label: n.titre, sorte: n.sorte })), ...traits.map((l) => ({ cle: cleDuLien(l), label: l.libelle ?? l.phrase, sorte: 'Lien' }))];
}
/** Ce que montre le schéma quand on choisit un trait : l'élément qu'il porte. */
export const cibleDuTrait = (liens: LienSchema[], id: string) => { const l = liens.find((x) => x.id === id); return l ? cleDuLien(l) : id; };

export function poserLesNotes<D extends { noeuds: NoeudSchema[]; liens: LienSchema[] }>(d: D, notes: Note[]): D {
  if (!notes.length) return d;
  const numeros = (cle: string) => notes.filter((n) => n.cible === cle).map((n) => n.n).join(', ');
  const avec = <T extends object>(x: T, cle: string): T => { const repere = numeros(cle); return repere ? { ...x, repere } : x; };
  return { ...d, noeuds: d.noeuds.map((n) => avec(n, n.id)), liens: d.liens.map((l) => avec(l, cleDuLien(l))) };
}
