// Valeurs des enregistrements : écriture pour l'utilisateur (texte), comparaison (saisie modifiée ou
// non) et forme attendue par l'API en écriture (docs/contrat-api.md, « Enregistrement »).
import type { Membre, MetaApplication, Valeurs } from '../api/types';
import { formaterDate, formaterHeure, formaterInstant } from '../formats/dates';
import { formaterMontant, formaterNombre } from '../formats/nombres';
import { libelleDEnumeration } from './modele';

export interface Regionalisation {
  langue: string;
  fuseau: string;
  devise: string | null;
}

export const REGIONALISATION_PAR_DEFAUT: Regionalisation = { langue: 'fr', fuseau: 'UTC', devise: null };

const estObjet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Valeur vide : absente, chaîne vide ou liste vide. */
export const estVide = (v: unknown): boolean => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

/** Texte d'un enregistrement lié ({ id, _display }) ou d'un fichier ({ id, name }). */
function texteDObjet(v: Record<string, unknown>): string {
  if (typeof v._display === 'string') return v._display;
  if (typeof v.name === 'string') return v.name;
  return typeof v.id === 'string' ? v.id : '';
}

/**
 * Texte d'une valeur pour l'utilisateur, d'après le type de son attribut. Sans modèle (attribut d'une
 * entité que l'utilisateur ne peut pas consulter), la forme de la valeur décide.
 */
export function texteDeValeur(meta: MetaApplication, membre: Membre | null, valeur: unknown, region: Regionalisation): string {
  if (valeur === null || valeur === undefined || valeur === '') return '';
  if (Array.isArray(valeur)) return valeur.map((v) => texteDeValeur(meta, null, v, region)).filter((t) => t !== '').join(', ');
  if (typeof valeur === 'boolean') return valeur ? 'Oui' : 'Non';
  if (estObjet(valeur)) return texteDObjet(valeur);
  if (typeof valeur === 'number') {
    if (membre?.type === 'amount') return formaterMontant(valeur, membre.currency ?? region.devise, region.langue, membre.scale);
    if (membre?.type === 'integer') return formaterNombre(valeur, region.langue, 0);
    return formaterNombre(valeur, region.langue, membre?.scale);
  }
  if (typeof valeur !== 'string') return String(valeur);
  switch (membre?.type) {
    case 'enum': return libelleDEnumeration(meta, membre.enum, valeur);
    case 'date': return formaterDate(valeur) || valeur;
    case 'datetime': return formaterInstant(valeur, region.fuseau) || valeur;
    case 'time': return formaterHeure(valeur) || valeur;
    default:
      // Sans modèle : un instant ou une date se reconnaissent à leur forme.
      if (!membre) return formaterInstant(valeur, region.fuseau) || formaterDate(valeur) || valeur;
      return valeur;
  }
}

/** Forme canonique d'une valeur pour savoir si la saisie a changé : un lien compte par son identifiant. */
function canonique(v: unknown): unknown {
  if (v === undefined || v === '') return null;
  if (Array.isArray(v)) return v.map(canonique);
  if (estObjet(v)) {
    const propres = Object.keys(v).filter((k) => !k.startsWith('_') && k !== 'id');
    // Lien ou fichier : l'identifiant suffit. Ligne de composition : toutes ses valeurs comptent.
    if (typeof v.id === 'string' && (propres.length === 0 || (typeof v.name === 'string' && 'contentType' in v))) return { id: v.id };
    const trie: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) if (!k.startsWith('_')) trie[k] = canonique(v[k]);
    return trie;
  }
  return v;
}

/** Deux valeurs de formulaire sont-elles les mêmes pour l'API ? */
export function valeursEgales(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonique(a)) === JSON.stringify(canonique(b));
}

/** Valeur d'un membre telle que l'API l'attend en écriture. */
export function versEcriture(meta: MetaApplication, membre: Membre | null | undefined, valeur: unknown): unknown {
  if (valeur === undefined || valeur === '') return null;
  if (!membre) return valeur;
  if (membre.kind === 'relation') {
    if (membre.relation === 'manyToOne' || membre.relation === 'oneToOne') {
      if (valeur === null) return null;
      return estObjet(valeur) ? { id: valeur.id } : valeur;
    }
    if (!Array.isArray(valeur)) return [];
    if (membre.composition) {
      const enfant = membre.target ? meta.entities[membre.target] : undefined;
      return valeur.filter(estObjet).map((ligne) => {
        const envoi: Valeurs = {};
        if (typeof ligne.id === 'string') envoi.id = ligne.id;
        for (const [nom, v] of Object.entries(ligne)) {
          if (nom === 'id' || nom.startsWith('_') || nom === membre.inverse) continue;
          const m = enfant?.members[nom];
          // Un attribut que l'on ne saisit pas (calculé, en lecture seule) n'est pas renvoyé.
          if (m && (m.computed || m.access !== 'write')) continue;
          envoi[nom] = versEcriture(meta, m, v);
        }
        return envoi;
      });
    }
    return valeur.map((v) => (estObjet(v) ? { id: v.id } : v));
  }
  if (typeof valeur === 'string' && (membre.type === 'text' || membre.type === 'email' || membre.type === 'phone' || membre.type === 'url')) {
    return valeur.trim() === '' ? null : valeur;
  }
  return valeur;
}

/** Valeurs de formulaire → corps d'une écriture, limité aux membres donnés. */
export function corpsDEcriture(meta: MetaApplication, membres: Record<string, Membre> | undefined, valeurs: Valeurs, noms: Iterable<string>): Valeurs {
  const corps: Valeurs = {};
  for (const nom of noms) corps[nom] = versEcriture(meta, membres?.[nom], valeurs[nom]);
  return corps;
}
