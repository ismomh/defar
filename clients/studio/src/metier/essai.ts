// Jeu d'essai : les enregistrements d'un objet, tels qu'ils se désignent et se modifient. Calcul pur.
import { nomTechnique } from '../../../../src/studio/etape-scenario.js';
import type { Construite } from '../api/saisies';
import type { Fiche, Operation } from '../api/types';
import { libre } from './noms';
import type { ChampDecrit } from './Valeur';

export interface Enregistrement { origine: 'catalogue' | 'module' | 'essai'; jeu?: string; sorte?: 'sample' | 'seed'; position: number; valeurs: Record<string, any> }
export type Valeurs = Record<string, any>;
export const cleDe = (e: Enregistrement) => `${e.origine === 'essai' ? 'essai' : e.jeu}:${e.position}`;
export const nomDe = (f: Fiche, e: Enregistrement) => String(e.valeurs[f.nommant] ?? e.valeurs[f.cleMetier] ?? e.valeurs._ref ?? `n° ${e.position + 1}`);
export const ORIGINES: Record<string, string> = { catalogue: 'Catalogue', essai: 'Jeu d\'essai', sample: 'À essayer', seed: 'Donnée de référence' };
export const origineDe = (e: Enregistrement) => ORIGINES[e.origine === 'module' ? e.sorte! : e.origine] ?? '';
const designation = (f: Fiche, e: Enregistrement) => (e.origine === 'essai' ? { entite: `${f.module}:${f.nom}` } : { module: f.module, jeu: e.jeu });
const vide = (v: any) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const egal = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Une ligne d'une composition, sans ses champs laissés vides. */
export const presentes = (v: Valeurs) => Object.fromEntries(Object.entries(v).filter(([, x]) => !vide(x)));
const propre = (c: ChampDecrit, v: any) => (c.type === 'lignes' && Array.isArray(v) ? v.map(presentes).filter((l) => Object.keys(l).length) : v);

/** Enregistrement modifié : les seules valeurs changées ; un champ vidé vaut null, des lignes partent en entier. */
export function modifier(f: Fiche, e: Enregistrement, v: Valeurs): Operation | { erreur: string } {
  const changements = Object.fromEntries((f.champs as ChampDecrit[]).filter((c) => Object.hasOwn(v, c.nom)).map((c) => { const x = propre(c, v[c.nom]); return [c.nom, vide(x) ? null : x]; }).filter(([n, x]) => !egal(x, e.valeurs[n as string])));
  return Object.keys(changements).length ? { op: 'modifierEnregistrement', ...designation(f, e), position: e.position, attendu: e.valeurs, changements } : { erreur: 'Rien n\'a changé.' };
}
/** Champs qui peuvent dire de quelle fiche il s'agit : un texte court, un nombre entier, une date. */
export const reconnaissables = (f: Fiche): ChampDecrit[] => (f.champs as ChampDecrit[]).filter((c) => !c.lecture && ((c.type === 'text' && !c.long) || c.type === 'integer' || c.type === 'date'));
/** Une donnée de référence se remet à jour à chaque version : il faut pouvoir la reconnaître. Le champ se choisit une fois. */
export const cleAChoisir = (f: Fiche, sorte: unknown): boolean => sorte === 'seed' && Boolean(f.jeux) && !f.cleMetier;
export function ajouterEnReference(f: Fiche, v: Valeurs, cle: string): Construite {
  const o = ajouter({ ...f, cleMetier: cle }, v, 'seed');
  return 'erreur' in o ? o as { erreur: string } : { operations: [{ op: 'modifierEntite', module: f.module, entite: f.nom, changements: { key: cle } }, o as Operation] };
}
/** Enregistrement ajouté ; sans clé métier, un nom tiré de son libellé permet aux autres de le désigner. */
export function ajouter(f: Fiche, v: Valeurs, sorte: 'sample' | 'seed'): Operation | { erreur: string } {
  const valeurs = presentes(Object.fromEntries((f.champs as ChampDecrit[]).filter((c) => Object.hasOwn(v, c.nom)).map((c) => [c.nom, propre(c, v[c.nom])])));
  if (!Object.keys(valeurs).length) return { erreur: 'Remplissez au moins un champ.' };
  const renvoi = f.cleMetier ? {} : { _ref: libre(nomTechnique(valeurs[f.nommant] ?? f.label) ?? 'enregistrement', (f.enregistrements as Enregistrement[]).map((e) => e.valeurs._ref).filter(Boolean), '-') };
  return { op: 'ajouterEnregistrement', ...(f.jeux ? { module: f.module, jeu: f.jeux[sorte], entite: f.nom, sorte } : { entite: `${f.module}:${f.nom}` }), valeurs: { ...renvoi, ...valeurs } };
}
/** Changer à quoi sert un enregistrement : il passe d'un jeu du module à l'autre, avec son nom ; `cle` quand l'objet n'en a pas. */
export function destiner(f: Fiche, e: Enregistrement, sorte: 'sample' | 'seed', cle?: string | null): Construite {
  return { operations: [
    ...(cleAChoisir(f, sorte) && cle ? [{ op: 'modifierEntite', module: f.module, entite: f.nom, changements: { key: cle } }] : []),
    supprimer(f, e),
    { op: 'ajouterEnregistrement', module: f.module, jeu: f.jeux[sorte], entite: f.nom, sorte, valeurs: e.valeurs },
  ] as Operation[] };
}
export const supprimer = (f: Fiche, e: Enregistrement): Operation => ({ op: 'supprimerEnregistrement', ...designation(f, e), position: e.position, attendu: e.valeurs });
