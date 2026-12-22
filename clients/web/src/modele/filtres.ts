// Filtres d'une liste choisis par l'utilisateur : opérateurs par type (décision DT-11, limités à ce que le
// serveur sait traduire en requête), expression JSON Logic envoyée, écriture dans l'adresse (DT-3).
import type { Lien, Membre, MetaApplication, Reference } from '../api/types';
import { lireDate, localVersInstant } from '../formats/dates';
import { ajouterJours } from './calendrier';
import { resoudreChemin } from './modele';

export type Operateur = 'contient' | 'est' | 'nonest' | 'parmi' | 'lt' | 'lte' | 'gt' | 'gte' | 'entre' | 'periode' | 'vide' | 'nonvide';

/** Un filtre posé sur un attribut. `valeur` dépend de l'opérateur : texte, nombre, code, liens, bornes, période. */
export interface Filtre {
  chemin: string;
  operateur: Operateur;
  valeur?: unknown;
}

type Sorte = 'texte' | 'nombre' | 'date' | 'enumeration' | 'relation' | 'booleen';

const PAR_SORTE: Record<Sorte, Operateur[]> = {
  texte: ['contient', 'est', 'nonest', 'vide', 'nonvide'],
  nombre: ['est', 'nonest', 'lt', 'lte', 'gt', 'gte', 'entre', 'vide', 'nonvide'],
  date: ['periode', 'est', 'nonest', 'lt', 'lte', 'gt', 'gte', 'entre', 'vide', 'nonvide'],
  enumeration: ['est', 'nonest', 'parmi'],
  relation: ['est', 'parmi'],
  booleen: ['est'],
};

const LIBELLES: Record<Operateur, string> = {
  contient: 'contient', est: 'est', nonest: "n'est pas", parmi: 'est parmi', lt: '<', lte: '≤', gt: '>', gte: '≥', entre: 'entre', periode: 'dans', vide: 'est vide', nonvide: "n'est pas vide",
};
const LIBELLES_DE_NOMBRE: Partial<Record<Operateur, string>> = { est: '=', nonest: '≠' };
const LIBELLES_DE_DATE: Partial<Record<Operateur, string>> = { est: 'le', nonest: 'pas le', lt: 'avant le', lte: "jusqu'au", gt: 'après le', gte: 'à partir du' };

/** Périodes relatives au jour de l'application : du jour + `du` au jour + `au`, bornes comprises. */
export const PERIODES: { code: string; libelle: string; du: number; au: number }[] = [
  { code: 'aujourdhui', libelle: "aujourd'hui", du: 0, au: 0 },
  { code: 'hier', libelle: 'hier', du: -1, au: -1 },
  { code: 'passes7', libelle: 'les 7 derniers jours', du: -7, au: 0 },
  { code: 'passes30', libelle: 'les 30 derniers jours', du: -30, au: 0 },
  { code: 'venir7', libelle: 'les 7 prochains jours', du: 0, au: 7 },
  { code: 'venir30', libelle: 'les 30 prochains jours', du: 0, au: 30 },
];

/** Sorte de filtre d'un membre, ou null si l'on ne filtre pas dessus (fichier, heure, relation vers plusieurs). */
export function sorteDeFiltre(meta: MetaApplication, m: Membre | null): Sorte | null {
  if (!m) return null;
  if (m.kind === 'relation') return (m.relation === 'manyToOne' || m.relation === 'oneToOne') && m.target && meta.entities[m.target] ? 'relation' : null;
  switch (m.type) {
    case 'text': case 'email': case 'phone': case 'url': return 'texte';
    case 'integer': case 'decimal': case 'amount': return 'nombre';
    case 'date': case 'datetime': return 'date';
    case 'enum': return 'enumeration';
    case 'boolean': return 'booleen';
    default: return null;
  }
}

/** Chemins de l'attribut `filters` d'un tableau sur lesquels on peut poser un filtre. */
export const cheminsDeFiltres = (meta: MetaApplication, entite: Reference | null, chemins: string[]): string[] =>
  [...new Set(chemins)].filter((c) => sorteDeFiltre(meta, resoudreChemin(meta, entite, c).membre) !== null);

export const operateursDe = (sorte: Sorte): Operateur[] => PAR_SORTE[sorte];
export function libelleDOperateur(o: Operateur, sorte: Sorte): string {
  return (sorte === 'nombre' ? LIBELLES_DE_NOMBRE[o] : sorte === 'date' ? LIBELLES_DE_DATE[o] : undefined) ?? LIBELLES[o];
}
export const sansValeur = (o: Operateur): boolean => o === 'vide' || o === 'nonvide';

const estLien = (v: unknown): v is Lien => v !== null && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string';
const present = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

/** Le filtre dit-il quelque chose ? Un filtre dont la valeur reste à choisir n'est ni envoyé ni gardé. */
export function estComplet(f: Filtre): boolean {
  if (sansValeur(f.operateur)) return true;
  if (f.operateur === 'parmi') return Array.isArray(f.valeur) && f.valeur.length > 0;
  if (f.operateur === 'entre') return Array.isArray(f.valeur) && (present(f.valeur[0]) || present(f.valeur[1]));
  if (f.operateur === 'periode') return PERIODES.some((p) => p.code === f.valeur);
  return typeof f.valeur === 'string' ? f.valeur.trim() !== '' : present(f.valeur);
}

const et = (termes: unknown[]): unknown => (termes.length === 1 ? termes[0] : { and: termes });
const ou = (termes: unknown[]): unknown => (termes.length === 1 ? termes[0] : { or: termes });

/** Expression JSON Logic d'un filtre, dans le sous-ensemble que le serveur traduit en requête ; null s'il est incomplet. */
export function expressionDuFiltre(f: Filtre, membre: Membre | null, contexte: { fuseau: string; aujourdhui: string }): unknown {
  if (!membre || !estComplet(f)) return null;
  const v = { var: f.chemin };
  const texte = membre.kind !== 'relation' && ['text', 'email', 'phone', 'url'].includes(membre.type ?? '');
  // Un texte vidé peut être gardé comme une chaîne vide : elle compte pour vide.
  if (f.operateur === 'vide') return texte ? { or: [{ '==': [v, null] }, { '==': [v, ''] }] } : { '==': [v, null] };
  if (f.operateur === 'nonvide') return texte ? { and: [{ '!=': [v, null] }, { '!=': [v, ''] }] } : { '!=': [v, null] };

  if (membre.kind === 'relation') {
    const ids = (Array.isArray(f.valeur) ? f.valeur : [f.valeur]).filter(estLien).map((l) => l.id);
    return ids.length ? ou(ids.map((id) => ({ '==': [v, id] }))) : null;
  }

  if (membre.type === 'date' || membre.type === 'datetime') {
    const instants = membre.type === 'datetime';
    const debut = (jour: string) => (instants ? localVersInstant(`${jour}T00:00:00`, contexte.fuseau) : jour);
    // Un jour d'une date-heure va de minuit à minuit : la borne haute est le lendemain, exclu.
    const avantOuLe = (jour: string) => (instants ? { '<': [v, debut(ajouterJours(jour, 1))] } : { '<=': [v, jour] });
    const depuis = (jour: string) => ({ '>=': [v, debut(jour)] });
    const avant = (jour: string) => ({ '<': [v, debut(jour)] });
    const apres = (jour: string) => (instants ? { '>=': [v, debut(ajouterJours(jour, 1))] } : { '>': [v, jour] });
    const jour = String(f.valeur);
    switch (f.operateur) {
      case 'periode': {
        const p = PERIODES.find((x) => x.code === f.valeur)!;
        return et([depuis(ajouterJours(contexte.aujourdhui, p.du)), avantOuLe(ajouterJours(contexte.aujourdhui, p.au))]);
      }
      case 'entre': {
        const [du, au] = f.valeur as [string | null, string | null];
        return et([...(present(du) ? [depuis(du!)] : []), ...(present(au) ? [avantOuLe(au!)] : [])]);
      }
      case 'est': return instants ? et([depuis(jour), avantOuLe(jour)]) : { '==': [v, jour] };
      case 'nonest': return instants ? { or: [{ '==': [v, null] }, avant(jour), apres(jour)] } : { '!=': [v, jour] };
      case 'lt': return avant(jour);
      case 'lte': return avantOuLe(jour);
      case 'gt': return apres(jour);
      case 'gte': return depuis(jour);
      default: return null;
    }
  }

  const valeur = typeof f.valeur === 'string' ? f.valeur.trim() : f.valeur;
  switch (f.operateur) {
    case 'contient': return { in: [valeur, v] };
    case 'est': return { '==': [v, valeur] };
    case 'nonest': return { '!=': [v, valeur] };
    case 'parmi': return { in: [v, valeur] };
    case 'lt': return { '<': [v, valeur] };
    case 'lte': return { '<=': [v, valeur] };
    case 'gt': return { '>': [v, valeur] };
    case 'gte': return { '>=': [v, valeur] };
    case 'entre': {
      const [min, max] = valeur as [number | null, number | null];
      return et([...(present(min) ? [{ '>=': [v, min] }] : []), ...(present(max) ? [{ '<=': [v, max] }] : [])]);
    }
    default: return null;
  }
}

// ---------------------------------------------------------------- adresse

const PREFIXE = 'f.';
const IDENTIFIANT = /^[\w-]{1,64}$/;

/**
 * Un filtre de texte est une saisie libre, peut-être sensible : comme la recherche, il reste dans l'état de
 * l'historique du navigateur et ne va jamais dans l'adresse.
 */
export function vaDansLAdresse(f: Filtre, membre: Membre | null, meta: MetaApplication): boolean {
  return sorteDeFiltre(meta, membre) !== 'texte' || sansValeur(f.operateur);
}

/** Paramètre d'adresse d'un filtre : « f.statut=parmi:SOUMISE,VISEE ». */
export function versParametre(f: Filtre): [string, string] {
  const ecrire = (x: unknown): string => (estLien(x) ? x.id : present(x) ? String(x) : '');
  const v = f.operateur === 'entre' ? (f.valeur as unknown[]).map(ecrire).join('..') : Array.isArray(f.valeur) ? f.valeur.map(ecrire).join(',') : ecrire(f.valeur);
  return [`${PREFIXE}${f.chemin}`, sansValeur(f.operateur) ? f.operateur : `${f.operateur}:${v}`];
}

/** Filtres écrits dans une adresse ; ce que le modèle n'admet pas (attribut retiré, code inconnu, valeur mal formée) est ignoré. */
export function depuisLAdresse(meta: MetaApplication, entite: Reference | null, chemins: string[], parametres: URLSearchParams): Filtre[] {
  const filtres: Filtre[] = [];
  for (const [nom, brut] of parametres) {
    if (!nom.startsWith(PREFIXE)) continue;
    const f = lireParametre(meta, entite, chemins, nom.slice(PREFIXE.length), brut);
    if (f && !filtres.some((x) => x.chemin === f.chemin)) filtres.push(f);
  }
  return filtres;
}

/** Un filtre écrit « operateur:valeur » ; null si le modèle ne l'admet pas. */
export function lireParametre(meta: MetaApplication, entite: Reference | null, chemins: string[], chemin: string, brut: string): Filtre | null {
  const membre = resoudreChemin(meta, entite, chemin).membre;
  const sorte = sorteDeFiltre(meta, membre);
  const i = brut.indexOf(':');
  const operateur = (i < 0 ? brut : brut.slice(0, i)) as Operateur;
  if (!chemins.includes(chemin) || !sorte || !PAR_SORTE[sorte].includes(operateur)) return null;
  const f: Filtre = sansValeur(operateur) ? { chemin, operateur } : { chemin, operateur, valeur: i < 0 ? undefined : lireValeur(meta, membre!, sorte, operateur, brut.slice(i + 1)) };
  return estComplet(f) ? f : null;
}

/** Un filtre gardé hors de la page dit-il encore quelque chose que le modèle admet ? Sa valeur est relue comme celle d'une adresse. */
export function filtreAdmis(meta: MetaApplication, entite: Reference | null, chemins: string[], x: unknown): x is Filtre {
  if (!x || typeof x !== 'object') return false;
  const f = x as Filtre;
  if (typeof f.chemin !== 'string' || typeof f.operateur !== 'string' || !chemins.includes(f.chemin)) return false;
  const membre = resoudreChemin(meta, entite, f.chemin).membre;
  const sorte = sorteDeFiltre(meta, membre);
  if (!sorte || !PAR_SORTE[sorte].includes(f.operateur) || !estComplet(f)) return false;
  if (sorte === 'texte') return sansValeur(f.operateur) || typeof f.valeur === 'string';
  const relu = lireParametre(meta, entite, chemins, f.chemin, versParametre(f)[1]);
  return relu !== null && versParametre(relu)[1] === versParametre(f)[1];
}

function lireValeur(meta: MetaApplication, membre: Membre, sorte: Sorte, operateur: Operateur, brut: string): unknown {
  const une = (t: string): unknown => {
    switch (sorte) {
      case 'nombre': return t.trim() !== '' && Number.isFinite(Number(t)) ? Number(t) : undefined;
      case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(t) && lireDate(t) ? t : undefined;
      case 'enumeration': return meta.enums[membre.enum ?? '']?.values.some((v) => v.code === t) ? t : undefined;
      case 'relation': return IDENTIFIANT.test(t) ? { id: t } : undefined;
      case 'booleen': return t === 'true' ? true : t === 'false' ? false : undefined;
      // Une saisie libre n'est pas lue de l'adresse non plus.
      default: return undefined;
    }
  };
  if (operateur === 'periode') return brut;
  if (operateur === 'entre') { const [a = '', b = ''] = brut.split('..'); return [une(a) ?? null, une(b) ?? null]; }
  if (operateur === 'parmi') return brut.split(',').map(une).filter((x) => x !== undefined);
  return une(brut);
}

/** Retire d'une adresse tous les filtres. */
export function sansFiltres(parametres: URLSearchParams): void {
  for (const nom of [...parametres.keys()]) if (nom.startsWith(PREFIXE)) parametres.delete(nom);
}
