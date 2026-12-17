// Paramètres applicatifs vus par le client (docs/contrat-api.md, « Paramètres applicatifs ») : mise en
// forme des valeurs, des bornes et du journal. Le client n'évalue rien et ne borne pas la saisie : le
// serveur contrôle le type, les bornes et les codes, et explique un refus (422).
import type { ChangementDeParametre, Membre, MetaApplication, Parametre } from '../api/types';
import { texteDeValeur, type Regionalisation } from './valeurs';

/** Attribut équivalent au paramètre : les composants de saisie et de lecture des écrans s'en servent. */
export function membreDuParametre(p: Pick<Parametre, 'name' | 'label' | 'description' | 'type' | 'enum' | 'min' | 'max'>): Membre {
  return {
    kind: 'attribute',
    name: p.name,
    label: p.label,
    description: p.description,
    type: p.type,
    enum: p.enum,
    min: p.min,
    max: p.max,
    access: 'write',
  };
}

/** Une valeur du paramètre écrite pour l'utilisateur, suivie de son unité (« 10 jours ouvrés »). */
export function texteDuParametre(meta: MetaApplication, p: Parametre, valeur: unknown, region: Regionalisation): string {
  const texte = texteDeValeur(meta, membreDuParametre(p), valeur, region);
  if (texte === '') return '—';
  return p.unit && p.type !== 'boolean' && p.type !== 'enum' ? `${texte} ${p.unit}` : texte;
}

/** Bornes admises, écrites en clair (« De 1 à 60 jours ouvrés », « Au moins 0 »), ou null sans borne. */
export function texteDesBornes(meta: MetaApplication, p: Parametre, region: Regionalisation): string | null {
  const a = p.min !== undefined && p.min !== null;
  const b = p.max !== undefined && p.max !== null;
  if (!a && !b) return null;
  const ecrire = (v: unknown) => texteDeValeur(meta, membreDuParametre(p), v, region);
  const unite = p.unit ? ` ${p.unit}` : '';
  if (p.type === 'date') {
    if (a && b) return `Du ${ecrire(p.min)} au ${ecrire(p.max)}`;
    return a ? `À partir du ${ecrire(p.min)}` : `Jusqu'au ${ecrire(p.max)}`;
  }
  if (a && b) return `De ${ecrire(p.min)} à ${ecrire(p.max)}${unite}`;
  return a ? `Au moins ${ecrire(p.min)}${unite}` : `Au plus ${ecrire(p.max)}${unite}`;
}

/** Nature d'une entrée du journal : modification, retour au défaut, ou valeur fixée à ce qu'était le défaut. */
export type NatureDuChangement = 'modifie' | 'defaut' | 'fixe';

/**
 * Une entrée où before et after sont égaux, sans retour au défaut, dit que le paramètre a été fixé à la
 * valeur par défaut : il ne suit plus un défaut changé par une version suivante du modèle (contrat d'API).
 */
export function natureDuChangement(c: Pick<ChangementDeParametre, 'before' | 'after' | 'reset'>): NatureDuChangement {
  if (c.reset) return 'defaut';
  return memeValeur(c.before, c.after) ? 'fixe' : 'modifie';
}

/** Phrase d'une entrée du journal. */
export function texteDuChangement(meta: MetaApplication, p: Parametre, c: ChangementDeParametre, region: Regionalisation): string {
  const avant = texteDuParametre(meta, p, c.before, region);
  const apres = texteDuParametre(meta, p, c.after, region);
  switch (natureDuChangement(c)) {
    case 'defaut': return `Retour au défaut : ${avant} → ${apres}`;
    case 'fixe': return `Fixé à ${apres} : ne suit plus le défaut livré`;
    default: return `${avant} → ${apres}`;
  }
}

/** Deux valeurs de paramètre identiques (nombres, textes, booléens). */
export function memeValeur(a: unknown, b: unknown): boolean {
  return a === b || (a === undefined && b === null) || (a === null && b === undefined);
}

/** Paramètres rangés par module, dans l'ordre du modèle. */
export function parModule(parametres: Parametre[]): { module: string; parametres: Parametre[] }[] {
  const groupes: { module: string; parametres: Parametre[] }[] = [];
  for (const p of parametres) {
    const groupe = groupes.find((g) => g.module === p.module);
    if (groupe) groupe.parametres.push(p);
    else groupes.push({ module: p.module, parametres: [p] });
  }
  return groupes;
}
