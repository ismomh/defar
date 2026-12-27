// Reprise de données : ce que remplit chaque colonne d'un fichier de l'ancien outil, et comment elle se lit. Calcul pur.
import type { Construite } from '../api/saisies';
import type { Fiche } from '../api/types';
import type { Option } from '../atelier/champs';

const options = (l: [any, string][]): Option[] => l.map(([valeur, libelle]) => ({ valeur, libelle }));
export const ENCODAGES = options([['utf-8', 'UTF-8'], ['windows-1252', 'Windows-1252 (Excel sous Windows)']]);
export const SEPARATEURS = options([[';', 'Point-virgule'], [',', 'Virgule'], ['\t', 'Tabulation']]);
export const DECIMALES = options([['.', 'Un point (1250.50)'], [',', 'Une virgule (1250,50)']]);
export const MILLIERS = options([['', 'Rien'], [' ', 'Une espace'], ['\u00a0', 'Une espace insécable'], ['.', 'Un point'], [',', 'Une virgule']]);
export const EXISTANT = options([['reject', 'Refuser la ligne si elle diffère'], ['update', 'Le modifier, s\'il vient de cette reprise']]);
const NOMBRES = new Set(['integer', 'decimal', 'amount', 'number']);
export const estNombre = (type: string) => NOMBRES.has(type);
const de = (d: Fiche) => ({ module: d.module, reprise: d.nom });
const PLUS_LIEE = { erreur: 'cette colonne n\'est plus liée' };

/** Champs qu'une colonne peut remplir. */
export const membresRemplissables = (d: Fiche): Option[] => d.membres.filter((m: any) => !m.calcule && (m.type !== 'relation' || m.versUn)).map((m: any) => ({ valeur: m.nom, libelle: m.label, ...(m.requis ? { detail: 'Obligatoire' } : {}) }));
/** Champs qui peuvent recevoir la même valeur sur toutes les lignes. */
export const membresAFixer = (d: Fiche): any[] => d.membres.filter((m: any) => !m.rempli && m.type !== 'relation' && !m.calcule && !m.numerote);

export interface LigneColonne { entete: string; liee: any | null; lue: any | null }
/** Colonnes du fichier d'essai et colonnes liées, réunies ; celles qui ne remplissent rien en tête. */
export function lignesDeColonnes(d: Fiche, inventaire: any): LigneColonne[] {
  const lues: any[] = inventaire && !inventaire.illisible ? inventaire.colonnes : [];
  const liees: LigneColonne[] = d.colonnes.map((c: any) => ({ entete: c.entete, liee: c, lue: lues.find((x) => x.entete === c.entete) ?? null }));
  const libres = lues.filter((x) => !d.colonnes.some((c: any) => c.entete === x.entete)).map((x) => ({ entete: x.entete, liee: null, lue: x }));
  return [...libres, ...liees];
}

/** Colonne reliée à un champ, ou ignorée. */
export const changerColonne = (d: Fiche, colonne: string, membre: string | null): Construite => (membre ? { op: 'lierColonne', ...de(d), colonne, membre } : { op: 'delierColonne', ...de(d), colonne });
/** Un format d'une colonne change ; les autres restent, une valeur vide le retire. */
export function changerFormat(d: Fiche, colonne: string, cle: string, valeur: any): Construite {
  const c = d.definition?.columns?.[colonne];
  if (!c) return PLUS_LIEE;
  const { member, values: _table, ...formats } = c;
  if (valeur === null || valeur === '' || (Array.isArray(valeur) && !valeur.length)) delete formats[cle]; else formats[cle] = valeur;
  return { op: 'lierColonne', ...de(d), colonne, membre: member, formats };
}
export const textesDe = (v: unknown): string[] => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
/** Ce que donne un texte de l'ancien outil ; null retire la correspondance. */
export function changerValeur(d: Fiche, colonne: string, texte: string, code: string | null): Construite {
  const c = d.definition?.columns?.[colonne];
  if (!c) return PLUS_LIEE;
  const valeurs = { ...c.values };
  if (code) valeurs[texte] = code; else delete valeurs[texte];
  return { op: 'definirCorrespondanceDeValeurs', ...de(d), colonne, valeurs: Object.keys(valeurs).length ? valeurs : null };
}

/** Textes d'une colonne à traduire : ceux du fichier d'essai qui ne disent pas déjà une valeur de la liste, puis ceux déjà traduits. */
export function textesATraduire(c: LigneColonne, membre: any): { texte: string; code: string | null }[] {
  if (!membre?.valeurs) return [];
  const faits: any[] = c.liee?.valeurs ?? [];
  const connus = new Set([...faits.map((v) => v.texte), ...membre.valeurs.map((v: any) => v.code)]);
  const lus = (c.lue?.exemples ?? []).filter((x: any) => !connus.has(x.valeur)).map((x: any) => ({ texte: x.valeur, code: null }));
  return [...lus, ...faits.map((v) => ({ texte: v.texte, code: v.code }))];
}
/** Comment se lit une colonne, en quelques mots ; null s'il n'y a rien à régler. */
export function lectureDe(d: Fiche, c: any): string | null {
  const f = c.formats;
  if (c.type === 'date') return `Dates ${(d.formatsDeDate.find((x: any) => x.code === (f.dateFormat ?? 'YYYY-MM-DD'))?.label ?? f.dateFormat)}`;
  if (estNombre(c.type)) return `Décimales après ${f.decimal === ',' ? 'une virgule' : 'un point'}${f.thousands ? `, milliers séparés par ${MILLIERS.find((x) => x.valeur === f.thousands)?.libelle.toLowerCase()}` : ''}`;
  if (c.type === 'boolean') return f.true || f.false ? `Oui : ${(f.true ?? ['oui']).join(', ')} ; non : ${(f.false ?? ['non']).join(', ')}` : 'Textes qui veulent dire oui et non';
  if (c.valeurs || d.membres.find((m: any) => m.nom === c.membre)?.valeurs) return c.valeurs?.length ? c.valeurs.map((v: any) => (v.texte === v.label ? v.texte : `${v.texte} → ${v.label}`)).join(', ') : 'Traduire les valeurs';
  return null;
}

/** Valeur fixe, lue selon le type du champ. */
export function fixerValeur(d: Fiche, membre: string | null, valeur: any): Construite {
  const m = d.membres.find((x: any) => x.nom === membre);
  if (!m) return { erreur: 'choisissez le champ' };
  return { op: 'fixerValeur', ...de(d), membre: m.nom, valeur };
}
export const modifier = (d: Fiche, changements: Record<string, unknown>): Construite => ({ op: 'modifierReprise', ...de(d), changements });
export const changerAuteur = (d: Fiche, auteur: string | null): Construite => (auteur ? { op: 'ouvrirCircuitsALaReprise', ...de(d), auteur } : { op: 'nePasOuvrirCircuitsALaReprise', ...de(d) });
export const geste = (d: Fiche, op: string, cible: Record<string, unknown>): any => ({ op, ...de(d), ...cible });

// ---- Compte rendu du contrôle à blanc ----------------------------------------------------------------------------------

export type Onglet = 'rejected' | 'warnings' | 'all';
export const ISSUES: Record<string, string> = { created: 'à créer', updated: 'à modifier', unchanged: 'inchangée', rejected: 'refusée' };
const surOnglet = (l: any, o: Onglet) => o === 'all' || (o === 'warnings' ? Boolean(l.warnings?.length) : l.outcome === 'rejected');
export const ongletDepart = (cr: any): Onglet => (cr.counts.rejected ? 'rejected' : cr.counts.warnings ? 'warnings' : 'all');
export const compter = (cr: any, o: Onglet): number => cr.lignes.filter((l: any) => surOnglet(l, o)).length;
export const filtrer = (cr: any, o: Onglet, colonne: string | null): any[] => cr.lignes.filter((l: any) => surOnglet(l, o) && (!colonne || [...(l.errors ?? []), ...(l.warnings ?? [])].some((x) => x.column === colonne)));
/** « 4 lignes : 3 à créer, 1 refusée ». */
export function bilan(cr: any): string {
  const n = cr.lignes.length;
  const c = cr.counts;
  const parts = [[c.created, 'à créer'], [c.updated, 'à modifier'], [c.unchanged, c.unchanged > 1 ? 'inchangées' : 'inchangée'], [c.rejected, c.rejected > 1 ? 'refusées' : 'refusée']].filter(([x]) => x).map(([x, t]) => `${x} ${t}`);
  return `${n} ligne${n > 1 ? 's' : ''}${parts.length ? ` : ${parts.join(', ')}` : ''}${c.warnings ? `, ${c.warnings} avertissement${c.warnings > 1 ? 's' : ''}` : ''}`;
}
