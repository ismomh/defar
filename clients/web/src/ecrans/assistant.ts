// Assistant (modèle d'écran wizard, docs/metamodele.md « Assistant ») : étapes, membres saisis à chaque
// étape, étapes visibles et navigation. Logique pure : rien ici ne dessine.
import type { ErreurDeChamp } from '../api/types';
import { parcourir, texte, type Composant, type Noeud } from '../rendu/noeuds';

export interface Etape {
  /** Numéro de l'étape dans le modèle, à partir de 1 : les étapes masquées comptent. */
  numero: number;
  composant: Composant;
  libelle: string;
  description: string | null;
  /** Règle de condition (when) : étape sautée si elle est fausse. */
  condition: string | null;
  /** Membres liés pour la première fois à cette étape. */
  membres: string[];
}

const estComposant = (n: Noeud, nom: string): n is Composant => n.type === 'composant' && n.nom === nom;

/** Premier composant wizard d'un contenu. */
export function assistantDe(contenu: Noeud[]): Composant | null {
  let trouve: Composant | null = null;
  parcourir(contenu, (c) => { if (!trouve && c.nom === 'wizard') trouve = c; });
  return trouve;
}

/**
 * Membres liés par un contenu (docs/contrat-api.md, « Validation d'une étape ») : premier segment de
 * chaque bind (chaîne ou liste) et relation d'un tableau (dont les bind désignent alors les membres des
 * lignes) ; un composant qui porte entity ne lie rien.
 */
export function membresDuContenu(contenu: Noeud[]): string[] {
  const membres: string[] = [];
  const ajouter = (m: string) => { if (m && !membres.includes(m)) membres.push(m); };
  const visiter = (noeuds: Noeud[]) => {
    for (const n of noeuds) {
      if (n.type !== 'composant') continue;
      if (n.attributs.entity === undefined) {
        const relation = texte(n, 'relation');
        const bind = n.attributs.bind;
        if (relation) ajouter(relation);
        else if (typeof bind === 'string') ajouter(bind.split('.')[0]!);
        else if (Array.isArray(bind)) for (const b of bind) if (typeof b === 'string') ajouter(b.split('.')[0]!);
        visiter(n.contenu);
        for (const slot of Object.values(n.slots)) visiter(slot);
      }
    }
  };
  visiter(contenu);
  return membres;
}

/** Étapes d'un assistant, avec les membres que chacune lie en premier. */
export function etapesDe(assistant: Composant | null): Etape[] {
  if (!assistant) return [];
  const vus = new Set<string>();
  return assistant.contenu.filter((n) => estComposant(n, 'step')).map((c, i) => {
    const membres = membresDuContenu(c.contenu).filter((m) => !vus.has(m));
    membres.forEach((m) => vus.add(m));
    return {
      numero: i + 1,
      composant: c as Composant,
      libelle: texte(c as Composant, 'label') ?? `Étape ${i + 1}`,
      description: texte(c as Composant, 'description') ?? null,
      condition: texte(c as Composant, 'when') ?? null,
      membres,
    };
  });
}

/** Étape où un membre est saisi (la première qui le lie), ou null. */
export function etapeDuMembre(etapes: Etape[], membre: string): number | null {
  return etapes.find((e) => e.membres.includes(membre))?.numero ?? null;
}

/**
 * Une étape est visible si sa condition est connue vraie (sans condition : toujours) et si son contenu
 * n'est pas vide. Tant que les conditions ne sont pas connues, une étape conditionnelle est masquée.
 */
export function estVisible(etape: Etape, conditions: Record<string, boolean> | null): boolean {
  if (etape.composant.contenu.length === 0) return false;
  return etape.condition === null || conditions?.[etape.condition] === true;
}

export function visibles(etapes: Etape[], conditions: Record<string, boolean> | null): number[] {
  return etapes.filter((e) => estVisible(e, conditions)).map((e) => e.numero);
}

/** Étape visible après (sens 1) ou avant (sens -1) la courante, ou null. */
export function voisine(numeros: number[], courante: number, sens: 1 | -1): number | null {
  const candidates = sens === 1 ? numeros.filter((n) => n > courante) : numeros.filter((n) => n < courante).reverse();
  return candidates[0] ?? null;
}

/** Étape affichée : celle demandée si elle est visible, sinon la visible qui la précède, sinon la première. */
export function etapeAffichee(numeros: number[], demandee: number): number {
  if (numeros.includes(demandee)) return demandee;
  return numeros.filter((n) => n < demandee).at(-1) ?? numeros[0] ?? 1;
}

/** Plus petite étape où se juge une erreur (les erreurs sans étape n'en ont pas), ou null. */
export function etapeEnErreur(erreurs: ErreurDeChamp[]): number | null {
  const etapes = erreurs.map((e) => e.step).filter((s): s is number => typeof s === 'number');
  return etapes.length ? Math.min(...etapes) : null;
}

/** Les boutons du slot actions qui écrivent (enregistrement, transition) ne s'offrent qu'à la dernière étape. */
export function ecritAlaFin(bouton: Noeud): boolean {
  if (!estComposant(bouton, 'button')) return false;
  return texte(bouton, 'transition') !== undefined || texte(bouton, 'operation') === 'save';
}
