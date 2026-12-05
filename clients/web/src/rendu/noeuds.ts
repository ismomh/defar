// Nœuds d'écran au format JSON de wf : une chaîne (HTML), ou un objet à une seule clé — le nom du
// composant — dont la valeur porte les attributs, le contenu (content) et les slots nommés (slots).
// Ce fichier ramène toutes les écritures admises à une seule forme, que le moteur de rendu parcourt.
import type { ContenuBrut } from '../api/types';

export type ValeurDAttribut = string | number | boolean | (string | number)[];

export interface Composant {
  type: 'composant';
  /** Nom du composant, sans le préfixe wf- (« heading », « field », « app-timeslots »). */
  nom: string;
  attributs: Record<string, unknown>;
  contenu: Noeud[];
  slots: Record<string, Noeud[]>;
}

export interface Texte {
  type: 'texte';
  /** HTML, à assainir avant affichage. */
  html: string;
}

/** Ligne de tableau : cellules (HTML). */
export interface Cellules {
  type: 'cellules';
  cellules: string[];
}

export type Noeud = Composant | Texte | Cellules;

const estObjet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Contenu (chaîne, nœud ou liste) → liste de nœuds normalisés. Ce qui n'est pas un nœud est ignoré. */
export function normaliserContenu(contenu: unknown): Noeud[] {
  if (contenu === undefined || contenu === null || contenu === false || contenu === true) return [];
  if (Array.isArray(contenu)) return contenu.flatMap((n) => normaliserElement(n));
  return normaliserElement(contenu);
}

function normaliserElement(element: unknown): Noeud[] {
  if (typeof element === 'string') return element === '' ? [] : [{ type: 'texte', html: element }];
  if (typeof element === 'number') return [{ type: 'texte', html: String(element) }];
  if (Array.isArray(element)) return [{ type: 'cellules', cellules: element.map((c) => (c === null || c === undefined ? '' : String(c))) }];
  if (!estObjet(element)) return [];
  const cles = Object.keys(element);
  if (cles.length !== 1) return [];
  const cle = cles[0]!;
  return [normaliserComposant(cle, element[cle])];
}

function normaliserComposant(cle: string, corps: unknown): Composant {
  const nom = cle.startsWith('wf-') ? cle.slice(3) : cle;
  const composant: Composant = { type: 'composant', nom, attributs: {}, contenu: [], slots: {} };
  if (typeof corps === 'string' || Array.isArray(corps)) {
    composant.contenu = normaliserContenu(corps);
  } else if (estObjet(corps)) {
    for (const [attribut, valeur] of Object.entries(corps)) {
      if (attribut === 'content') composant.contenu = normaliserContenu(valeur);
      else if (attribut === 'slots') {
        if (estObjet(valeur)) for (const [slot, contenu] of Object.entries(valeur)) composant.slots[slot] = normaliserContenu(contenu);
      } else composant.attributs[attribut] = valeur;
    }
  }
  return composant;
}

/** Contenu d'un écran (ContenuBrut) → nœuds normalisés. */
export const normaliserEcran = (contenu: ContenuBrut): Noeud[] => normaliserContenu(contenu);

// ---------------------------------------------------------------- lecture des attributs

/** Attribut texte (un nombre est écrit, une liste jointe par |) ; undefined s'il est absent. */
export function texte(composant: Composant, nom: string): string | undefined {
  const v = composant.attributs[nom];
  if (v === undefined || v === null || v === false || v === true) return undefined;
  if (Array.isArray(v)) return v.join('|');
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  return undefined;
}

/** Attribut booléen : présent (true, chaîne vide comprise) et non faux. */
export function booleen(composant: Composant, nom: string): boolean {
  const v = composant.attributs[nom];
  return v !== undefined && v !== null && v !== false && v !== 'false';
}

/** Attribut numérique, ou la valeur par défaut. */
export function nombre(composant: Composant, nom: string, defaut?: number): number | undefined {
  const v = composant.attributs[nom];
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : defaut;
}

/** Attribut liste : tableau JSON, ou chaîne dont les valeurs sont séparées par |. */
export function liste(composant: Composant, nom: string): string[] {
  const v = composant.attributs[nom];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter((x) => x !== '');
  if (typeof v === 'string') return v.split('|').map((x) => x.trim()).filter((x) => x !== '');
  if (typeof v === 'number') return [String(v)];
  return [];
}

export interface Entree {
  libelle: string;
  lien: string | null;
  actif: boolean;
  icone: string | null;
  danger: boolean;
  separateur: boolean;
  groupe: boolean;
}

/**
 * Entrée d'une liste wf : « *[icône]Libellé@lien ». « * » = active, « ! » = action dangereuse,
 * « - » = séparateur, « # Titre » = titre de groupe.
 */
export function entree(brut: string): Entree {
  let s = brut.trim();
  const e: Entree = { libelle: '', lien: null, actif: false, icone: null, danger: false, separateur: false, groupe: false };
  if (s === '-') return { ...e, separateur: true };
  if (s.startsWith('#')) return { ...e, groupe: true, libelle: s.replace(/^#+\s*/, '') };
  for (let encore = true; encore;) {
    encore = false;
    if (s.startsWith('*')) { e.actif = true; s = s.slice(1).trimStart(); encore = true; }
    if (s.startsWith('!')) { e.danger = true; s = s.slice(1).trimStart(); encore = true; }
  }
  const icone = /^\[([\w-]+)\]\s*/.exec(s);
  if (icone) {
    e.icone = icone[1]!;
    s = s.slice(icone[0].length);
  }
  const i = s.lastIndexOf('@');
  if (i > 0) {
    e.libelle = s.slice(0, i).trim();
    e.lien = s.slice(i + 1).trim() || null;
  } else e.libelle = s.trim();
  return e;
}

/** Découpe « a | b | <x y="1|2"> » sur les | hors balises (lignes de tableau, de liste, de chronologie). */
export function decouperCellules(ligne: string): string[] {
  const cellules: string[] = [];
  let courante = '';
  let dansBalise = false;
  let guillemet: string | null = null;
  for (const c of ligne) {
    if (dansBalise) {
      if (guillemet) { if (c === guillemet) guillemet = null; }
      else if (c === '"' || c === "'") guillemet = c;
      else if (c === '>') dansBalise = false;
    } else if (c === '<') dansBalise = true;
    else if (c === '|') { cellules.push(courante.trim()); courante = ''; continue; }
    courante += c;
  }
  cellules.push(courante.trim());
  return cellules;
}

/**
 * Lignes d'un composant dont le contenu est tabulaire (table, list, timeline, specs) : une liste de
 * cellules par ligne. Le contenu JSON donne des listes de cellules ; une chaîne en donne une par
 * ligne de texte, cellules séparées par |.
 */
export function lignes(contenu: Noeud[]): string[][] {
  const resultat: string[][] = [];
  for (const n of contenu) {
    if (n.type === 'cellules') resultat.push(n.cellules);
    else if (n.type === 'texte') {
      for (const ligne of n.html.split('\n')) if (ligne.trim() !== '') resultat.push(decouperCellules(ligne.trim()));
    }
  }
  return resultat;
}

/** Parcourt tous les composants d'un contenu, slots compris, dans l'ordre du document. */
export function parcourir(contenu: Noeud[], visiter: (composant: Composant) => void): void {
  for (const n of contenu) {
    if (n.type !== 'composant') continue;
    visiter(n);
    parcourir(n.contenu, visiter);
    for (const slot of Object.values(n.slots)) parcourir(slot, visiter);
  }
}
