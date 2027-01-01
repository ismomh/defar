// Règles nommées, côté calcul : la phrase guidée d'une condition, les sortes de règle qu'on peut créer sans formule, et
// leur définition (docs/conception-edition-directe.md, décision 5).
import { adresseDe } from '../../../../src/studio/adresses.js';
import { A_COMPOSER, CALCUL_A_COMPOSER } from '../../../../src/studio/composeur-regle.js';
import type { Construite } from '../api/saisies';
import type { Element, Fiche } from '../api/types';
import { expressionDeLaPhrase, ligneComplete } from '../../../../src/studio/phrase-condition.js';
import { nomDeChamp } from './noms';

/** Une ligne d'une condition (src/studio/phrase-condition.js). */
export interface Ligne { champ: string; choix: string; b?: any; min?: any; max?: any; n?: number | null }
export const phraseComplete = (lignes: Ligne[]) => lignes.length > 0 && lignes.every((l) => ligneComplete(l));

export interface Membre { nom: string; label: string; type: string; valeurs?: { code: string; label: string }[] }
export interface RegleBibliotheque { ref: string; label: string; usage: string; source: string | null; description?: string; params: { nom: string; description?: string; requis?: boolean; champ?: boolean }[] }
export type Usage = 'condition' | 'validation' | 'filter' | 'approver' | 'computation';

export const USAGES: Record<Usage, string> = { condition: 'Condition, vraie ou fausse', validation: 'Contrôle d\'une saisie, avec un message', filter: 'Restreint les données visibles', approver: 'Désigne des approbateurs', computation: 'Calcule une valeur' };
export const NIVEAUX: Record<string, string> = { prédéfinie: 'Règle toute faite de la bibliothèque', expression: 'Décrite dans le modèle', 'à implémenter': 'À développer : un développeur l\'écrit' };
/** Usages qui rendent vrai ou faux : le validateur accepte l'un pour l'autre. */
const BOOLEENS = new Set(['validation', 'condition', 'filter']);
export const compatible = (usage: string, autre: string) => usage === autre || (BOOLEENS.has(usage) && BOOLEENS.has(autre));
export const elementRegle = (x: { module?: any; fonctionnalite?: any; nom?: any; sorte?: string }): Element => ({ sorte: 'regle', module: x.module, fonctionnalite: x.fonctionnalite, nom: x.nom });
/** Champs qu'une phrase compare : les attributs (une relation se compare par une règle de la bibliothèque). */
export const comparables = (membres: Membre[] = []) => membres.filter((m) => m.type !== 'relation');

/** Une règle se compose quand elle porte sur un objet : ce sont ses champs qu'on compare. */
export const seCompose = (f: Fiche) => Boolean(f.cible) && Boolean(f.usage);
export const adresseComposer = (e: Element) => `${adresseDe(e)}?vue=composer`;

// ---- Paramètres d'une règle de la bibliothèque -----------------------------------------------------------------------

/** Un paramètre « champ » vaut le nom du champ ; le rôle, celui du rôle ; tout autre désigne un champ de la fiche ({ var }). */
const estRole = (r: RegleBibliotheque, p: { nom: string }) => r.ref === 'roleMembers' && p.nom === 'role';
const parVar = (r: RegleBibliotheque, p: RegleBibliotheque['params'][number]) => !estRole(r, p) && !p.champ;
export function parametre(r: RegleBibliotheque, p: RegleBibliotheque['params'][number], membres: Membre[], roles: { nom: string; label: string }[]) {
  const role = estRole(r, p);
  return {
    label: `${p.description ?? p.nom}${p.requis ? '' : ' (facultatif)'}`, invite: role ? 'Choisir un rôle' : 'Choisir un champ', options: (role ? roles : membres).map((x) => ({ valeur: x.nom, libelle: x.label })),
    lire: (avec: any) => { const v = avec?.[p.nom]; return (parVar(r, p) ? (typeof v?.var === 'string' ? v.var : null) : typeof v === 'string' ? v : null) as string | null; },
    ecrire: (v: string) => (parVar(r, p) ? { var: v } : v),
  };
}
export function surParametre(f: Fiche | undefined, nom: string, valeur: unknown): Construite {
  if (!f?.definition) return { erreur: 'cette règle n\'existe plus' };
  const avec = { ...(f.definition.with ?? {}) };
  if (valeur === null) delete avec[nom]; else avec[nom] = valeur;
  return { op: 'modifierRegle', module: f.module, regle: f.nom, changements: { with: Object.keys(avec).length ? avec : null } };
}

// ---- Création --------------------------------------------------------------------------------------------------------

export const SIMPLE = '@simple';
/** Une règle à composer ligne par ligne : créée neutre, elle s'ouvre aussitôt dans le composeur. */
export const COMPOSEE = '@composee';
export const A_DEVELOPPER = '@developper';
export interface NouvelleRegle { label: string; nom: string; fonctionnalite: string | null; usage: Usage; entite: string | null; sorte: string | null; lignes: Ligne[] | null; avec: Record<string, string | null>; texte: string; message: string; description: string }
export const regleVide = (usage: Usage, entite: string | null): NouvelleRegle => ({ label: '', nom: '', fonctionnalite: null, usage, entite, sorte: null, lignes: null, avec: {}, texte: '', message: '', description: '' });

/** Sortes de règle offertes pour cet usage et cet objet ; la première est proposée. */
export function sortesDeRegle(choix: Fiche | undefined, usage: string, entite: string | null) {
  const e = (choix?.entitesModule ?? []).find((x: any) => x.nom === entite) ?? null;
  const membres: Membre[] = e?.membres ?? [];
  const bibliotheque: RegleBibliotheque[] = (choix?.bibliotheque ?? []).filter((r: RegleBibliotheque) => compatible(usage, r.usage) && (e || r.params.every((p) => r.ref === 'roleMembers' || !p.requis)));
  const sortes = [
    ...(BOOLEENS.has(usage) && comparables(membres).length ? [{ valeur: SIMPLE, libelle: `Une phrase, sur les champs de « ${e.label} »` }] : []),
    ...(e ? [{ valeur: COMPOSEE, libelle: ['computation', 'approver'].includes(usage) ? 'Un calcul ou un tableau de décision' : 'Plusieurs lignes, comparées comme on veut', detail: 'À composer juste après' }] : []),
    ...bibliotheque.map((r) => ({ valeur: r.ref, libelle: r.label, detail: r.source ? `Bibliothèque, ${r.source}` : 'Bibliothèque' })),
    { valeur: A_DEVELOPPER, libelle: 'Autre chose, dit avec des mots', detail: 'Un développeur l\'écrira' },
  ];
  return { sortes, membres, bibliotheque };
}

/** Ce qui manque à une règle à créer, champ par champ. */
export function manquesDeLaRegle(v: NouvelleRegle, sorte: string, bibliotheque: RegleBibliotheque[]): Record<string, string | null> {
  const requis = (x: unknown) => (x === null || x === undefined || String(x).trim() === '' ? 'Ce champ est obligatoire.' : null);
  const r = bibliotheque.find((x) => x.ref === sorte);
  return {
    label: requis(v.label), ...(sorte === A_DEVELOPPER ? { texte: requis(v.texte) } : {}), ...(sorte === SIMPLE ? { lignes: phraseComplete(v.lignes ?? []) ? null : 'Complétez la phrase.' } : {}), ...(v.usage === 'validation' ? { message: requis(v.message) } : {}),
    ...Object.fromEntries((r?.params ?? []).filter((p) => p.requis).map((p) => [`p:${p.nom}`, requis(v.avec[p.nom])])),
  };
}
/** Nom et définition d'une règle, tirés de ses champs ; jamais saisis en JSON. */
export function definirRegle(v: NouvelleRegle, sorte: string, bibliotheque: RegleBibliotheque[], pris: string[]): { nom: string; definition: Record<string, unknown> } {
  const nom = v.nom.trim() || nomDeChamp(v.label, pris);
  const def: Record<string, unknown> = { label: v.label.trim(), usage: v.usage, ...(v.entite ? { entity: v.entite } : {}) };
  if (sorte === A_DEVELOPPER) Object.assign(def, { toImplement: true, description: v.texte.trim() });
  else {
    if (v.description.trim()) def.description = v.description.trim();
    if (sorte === SIMPLE) def.expr = expressionDeLaPhrase({ lignes: v.lignes ?? [], refuse: v.usage === 'validation' });
    else if (sorte === COMPOSEE) def.expr = structuredClone(['computation', 'approver'].includes(v.usage) ? CALCUL_A_COMPOSER : A_COMPOSER);
    else {
      const r = bibliotheque.find((x) => x.ref === sorte)!;
      def.rule = sorte;
      const avec = Object.fromEntries(r.params.filter((p) => v.avec[p.nom]).map((p) => [p.nom, parametre(r, p, [], []).ecrire(v.avec[p.nom]!)]));
      if (Object.keys(avec).length) def.with = avec;
    }
  }
  if (v.usage === 'validation') def.message = v.message.trim();
  return { nom, definition: def };
}
