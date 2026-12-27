// Document d'un enregistrement : ce que montre chaque champ de son gabarit, et ce qu'il donne à l'aperçu. Calcul pur.
import type { Construite } from '../api/saisies';
import type { Fiche } from '../api/types';
import type { Option } from '../atelier/champs';
import { avecActuel } from './cycles';

export const VIDE = { mode: 'vide' };
export const LIBRE = { mode: 'libre' };
const DECISION: [string, (e: string) => string][] = [['by', (e) => `Qui a décidé ${e}`], ['onBehalfOf', (e) => `À la place de qui, ${e}`], ['at', (e) => `Date de ${e}`], ['outcome', (e) => `Issue de ${e}`], ['signature', (e) => `Signature pour ${e}`]];
const GESTE: [string, (t: string) => string][] = [['by', (t) => `Qui a fait ${t}`], ['onBehalfOf', (t) => `À la place de qui, ${t}`], ['at', (t) => `Date de ${t}`], ['signature', (t) => `Signature de qui a fait ${t}`]];

/** Tout ce qu'un champ du gabarit peut montrer. */
export function optionsDeSource(d: Fiche, champ: { nom: string; etat: string }): Option[] {
  const c = d.choixSources ?? {};
  const actuel = d.correspondance.find((x: any) => x.champ === champ.nom);
  const sources: Option[] = [
    ...(c.chemins ?? []).map((x: any) => ({ valeur: { value: x.chemin }, libelle: x.label })),
    ...(c.etapes ?? []).flatMap((e: any) => DECISION.map(([show, dire]) => ({ valeur: { step: e.ref, show }, libelle: dire(`« ${e.label} »`) }))),
    ...(c.transitions ?? []).flatMap((t: any) => GESTE.map(([show, dire]) => ({ valeur: { transition: t.id, show }, libelle: dire(`« ${t.label} »`) }))),
    { valeur: { status: true }, libelle: 'Mention « Document définitif » ou « non définitif »' },
    { valeur: { verification: true }, libelle: 'Code de vérification du document' },
  ];
  // Un champ laissé vide se lie directement : « À lier » ne lui est pas proposé.
  return [...(champ.etat === 'vide' ? [] : [{ valeur: LIBRE, libelle: 'À lier' }]), { valeur: VIDE, libelle: 'Laissé vide' }, ...avecActuel(sources, actuel?.source, capitale(actuel?.phrase ?? ''))];
}
/** Phrase d'une source écrite : « valeur « A › B » » se dit A › B, comme dans la liste. */
const capitale = (t: string) => { const v = t.replace(/^valeur « (.+?) »/, '$1'); return v.charAt(0).toUpperCase() + v.slice(1); };
export const sourceDe = (d: Fiche, champ: { nom: string; etat: string }) => (champ.etat === 'vide' ? VIDE : champ.etat === 'libre' ? LIBRE : d.correspondance.find((x: any) => x.champ === champ.nom)?.source);

export function changerSource(d: Fiche, champ: string, v: any): Construite {
  const cible = { module: d.module, document: d.nom, champ };
  if (v?.mode === 'vide') return { op: 'laisserChampVide', ...cible };
  if (v?.mode === 'libre') return { op: 'delierChampDeDocument', ...cible };
  return { op: 'lierChampDeDocument', ...cible, source: v };
}

/** Listes que des rangées du gabarit peuvent montrer : celles dont le nombre de lignes est borné, et qui y tiennent. */
export function optionsDeListe(d: Fiche, r: any): Option[] {
  const l = (d.choixSources?.listes ?? []).filter((x: any) => x.nombre <= r.nombre || x.relation === r.relation).map((x: any) => ({ valeur: x.relation, libelle: `${x.label} (${x.nombre} ligne${x.nombre > 1 ? 's' : ''} au plus)` }));
  return avecActuel(l, r.etat === 'lie' ? r.relation : null, r.liste ?? r.relation);
}
export const changerListe = (d: Fiche, r: any, relation: string | null): Construite => (relation
  ? { op: 'repeterLignes', module: d.module, document: d.nom, prefixe: r.prefixe, relation, rangees: r.nombre }
  : { op: 'retirerLignesRepetees', module: d.module, document: d.nom, prefixe: r.prefixe });
export function optionsDeColonne(r: any, colonne: string): Option[] {
  const actuel = r.correspondance.find((x: any) => x.colonne === colonne);
  return avecActuel(r.chemins.map((x: any) => ({ valeur: { value: x.chemin }, libelle: x.label })), actuel?.source, capitale(actuel?.phrase ?? ''));
}
export const changerColonne = (d: Fiche, r: any, colonne: string, source: any): Construite => ({ op: 'lierColonneDeLignes', module: d.module, document: d.nom, prefixe: r.prefixe, colonne, source: source ?? null });

/** Champs du gabarit hors des rangées, ceux qui restent à lier en tête. */
export const champsSimples = (d: Fiche): any[] => {
  const l = d.inventaire.filter((c: any) => !c.rangees);
  return [...l.filter((c: any) => c.etat === 'libre'), ...l.filter((c: any) => c.etat !== 'libre')];
};
/** Ce qui manque au document pour être rempli : noms des champs, et des colonnes de rangées. */
export const oublis = (d: Fiche): string[] => [
  ...d.inventaire.filter((c: any) => c.etat === 'libre' && !c.rangees).map((c: any) => c.nom),
  ...(d.rangees ?? []).flatMap((r: any) => (r.etat === 'lie' ? r.colonnes.filter((c: any) => !r.correspondance.some((x: any) => x.colonne === c.nom)).map((c: any) => `${r.prefixe}, ${c.nom}`) : [`lignes « ${r.prefixe} »`])),
];

export function texteValeur(v: any): string {
  if (v === null || v === undefined || v === '') return 'vide';
  if (v === true) return 'coché';
  if (v === false) return 'non coché';
  if (typeof v === 'object') return 'image' in v ? (v.image ? 'signature' : 'pas de spécimen de signature') : JSON.stringify(v);
  return String(v);
}
/** Rangées que l'aperçu remplit : une liste de valeurs par rangée, sans celles que rien ne remplit à la fin. */
export function rangeesRemplies(r: any, valeurs: Record<string, any>): string[][] {
  const lignes = Array.from({ length: r.nombre }, (_, i) => r.colonnes.map((c: any) => valeurs[`${r.prefixe}.${i + 1}.${c.nom}`] ?? null));
  let n = lignes.length;
  while (n && lignes[n - 1]!.every((v: any) => v === null)) n -= 1;
  return lignes.slice(0, n).map((l) => l.map(texteValeur));
}
