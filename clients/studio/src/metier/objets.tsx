// Mots du domaine : types d'un attribut, sens d'une relation, phrase d'une contrainte. L'analyste lit des phrases, jamais
// une cardinalité ni un nom technique.
import type { ReactNode } from 'react';
import type { Option } from '../atelier/champs';
import type { Fiche } from '../api/types';

export const TYPES: [string, string][] = [
  ['text', 'Texte'], ['integer', 'Nombre entier'], ['decimal', 'Nombre décimal'], ['amount', 'Montant'], ['date', 'Date'], ['datetime', 'Date et heure'],
  ['time', 'Heure'], ['boolean', 'Oui ou non'], ['email', 'Adresse électronique'], ['phone', 'Téléphone'], ['url', 'Adresse web'], ['file', 'Fichier'], ['image', 'Image'],
];
export const NOMBRES = ['integer', 'decimal', 'amount'];
/** Types offerts à un attribut : les types simples, puis les listes de valeurs du module. */
export const optionsDeType = (listes: { nom: string; label: string }[] = []): Option[] => [
  ...TYPES.map(([type, libelle]) => ({ valeur: { type }, libelle })),
  ...listes.map((l) => ({ valeur: { type: 'enum', enum: l.nom }, libelle: l.label, detail: 'Liste de valeurs' })),
];

export type Sens = 'un' | 'plusieurs' | 'contient' | 'seul' | 'multiple';
/** Sens d'une relation existante ; « multiple » : plusieurs éléments sans les contenir, que l'on lit mais ne crée pas. */
export const sensDe = (d: { kind?: string; sorte?: string; composition?: boolean }): Sens => {
  const k = d.kind ?? d.sorte;
  return k === 'manyToOne' ? 'un' : k === 'manyToMany' ? 'plusieurs' : k === 'oneToOne' ? 'seul' : d.composition ? 'contient' : 'multiple';
};
export const definitionDuSens = (s: Sens): { kind: string; composition?: boolean } => (s === 'un' ? { kind: 'manyToOne' } : s === 'plusieurs' ? { kind: 'manyToMany' } : s === 'seul' ? { kind: 'oneToOne' } : s === 'contient' ? { kind: 'oneToMany', composition: true } : { kind: 'oneToMany' });

export interface Nomme { label: string; pluriel?: string }
/** Phrase d'une relation, en deux morceaux autour du mot qui compte. */
export function phraseDuSens(s: Sens, a: Nomme, b: Nomme): { avant: string; mot: string; apres: string } {
  const [de, vers, des, versLes] = [`«\u00a0${a.label}\u00a0»`, `«\u00a0${b.label}\u00a0»`, `«\u00a0${a.pluriel ?? a.label}\u00a0»`, `«\u00a0${b.pluriel ?? b.label}\u00a0»`];
  if (s === 'un') return { avant: `${de} concerne `, mot: 'un seul', apres: ` élément de ${versLes}, qui peut servir à plusieurs ${des}` };
  if (s === 'plusieurs') return { avant: `${de} concerne `, mot: 'plusieurs', apres: ` ${versLes}, et l'inverse` };
  if (s === 'contient') return { avant: `${de} `, mot: 'contient', apres: ` des ${versLes}, créés et supprimés en même temps` };
  if (s === 'seul') return { avant: `${de} correspond à `, mot: 'un seul', apres: ` ${vers}, et l'inverse` };
  return { avant: `${de} est lié à `, mot: 'plusieurs', apres: ` ${versLes}` };
}
export const texteDuSens = (s: Sens, a: Nomme, b: Nomme) => { const p = phraseDuSens(s, a, b); return `${p.avant}${p.mot}${p.apres}`; };
export const PhraseDuSens = ({ s, a, b }: { s: Sens; a: Nomme; b: Nomme }): ReactNode => { const p = phraseDuSens(s, a, b); return <>{p.avant}<strong>{p.mot}</strong>{p.apres}</>; };

// ---- Contraintes --------------------------------------------------------------------------------------------------

export const REGLES: Option[] = [
  { valeur: 'after', libelle: 'vient après' }, { valeur: 'before', libelle: 'vient avant' }, { valeur: 'greaterThan', libelle: 'est supérieur à' }, { valeur: 'lessThan', libelle: 'est inférieur à' },
  { valeur: 'between', libelle: 'est compris entre' }, { valeur: 'requiredIf', libelle: 'est obligatoire quand' }, { valeur: 'unique', libelle: 'est unique, avec' },
];
type Listes = { nom: string; valeurs?: { code: string; label?: string }[] }[];
/** Libellé d'un attribut ou d'une relation, tel que la fiche le dit. */
export const libelleMembre = (f: Fiche, n: string): string => [...(f.attributs ?? []), ...(f.relations ?? [])].find((x: any) => x.nom === n)?.label ?? n;

/** Condition de la phrase guidée : { "==" | "!=": [{ var }, valeur] }, sinon null. */
function conditionSimple(w: any): { membre: string; egal: boolean; valeur: any } | null {
  if (!w || typeof w !== 'object') return null;
  const [op] = Object.keys(w);
  const args = w[op];
  return ['==', '!='].includes(op) && Array.isArray(args) && typeof args[0]?.var === 'string' ? { membre: args[0].var, egal: op === '==', valeur: args[1] } : null;
}
function texteValeur(v: any, attribut: any, listes: Listes) {
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  return (attribut?.type === 'enum' ? listes.find((l) => l.nom === attribut.enum)?.valeurs?.find((x) => x.code === v)?.label : null) ?? String(v);
}
/** Phrase d'une contrainte, dans les mots de la fiche ; null pour une condition que seul l'assistant écrit. */
export function phraseContrainte(c: any, f: Fiche): string | null {
  const m = (n: string) => `«\u00a0${libelleMembre(f, n)}\u00a0»`;
  const autre = () => (c.than !== undefined ? m(c.than) : `«\u00a0${c.value}\u00a0»`);
  switch (c.rule) {
    case 'after': return `${m(c.field)} vient après ${autre()}`;
    case 'before': return `${m(c.field)} vient avant ${autre()}`;
    case 'greaterThan': return `${m(c.field)} est supérieur à ${autre()}`;
    case 'lessThan': return `${m(c.field)} est inférieur à ${autre()}`;
    case 'between': return `${m(c.field)} est compris entre «\u00a0${c.min}\u00a0» et «\u00a0${c.max}\u00a0»`;
    case 'unique': return (c.fields ?? []).length > 1 ? `La combinaison ${c.fields.map(m).join(', ')} est unique` : `${m(c.fields?.[0] ?? '')} est unique`;
    case 'requiredIf': {
      const cond = conditionSimple(c.when);
      return cond ? `${m(c.field)} est obligatoire quand ${m(cond.membre)} ${cond.egal ? 'est' : 'n\'est pas'} «\u00a0${texteValeur(cond.valeur, f.definition?.attributes?.[cond.membre], f.listes ?? [])}\u00a0»` : `${m(c.field)} est obligatoire sous une condition écrite par l'assistant`;
    }
    default: return null;
  }
}
export interface SaisieContrainte { regle: string; champ: string | null; avec: string | null; valeur: any; min: string; max: string; condition: string | null; egal: boolean; message: string }
export const CONTRAINTE_VIDE: SaisieContrainte = { regle: 'after', champ: null, avec: null, valeur: '', min: '', max: '', condition: null, egal: true, message: '' };
const lireNombre = (x: any) => { const n = typeof x === 'string' && x.trim() ? Number(x.trim().replace(/\s/g, '').replace(',', '.')) : NaN; return Number.isFinite(n) ? n : typeof x === 'string' ? x.trim() : x; };
/** Contrainte écrite depuis la phrase guidée. */
export function contrainteDe(v: SaisieContrainte, f: Fiche): Record<string, any> {
  const c: Record<string, any> = { rule: v.regle };
  if (v.regle === 'between') Object.assign(c, { field: v.champ, min: lireNombre(v.min), max: lireNombre(v.max) });
  else if (v.regle === 'unique') c.fields = [v.champ, v.avec];
  else if (v.regle === 'requiredIf') {
    const type = f.definition?.attributes?.[v.condition ?? '']?.type;
    Object.assign(c, { field: v.champ, when: { [v.egal ? '==' : '!=']: [{ var: v.condition }, typeof v.valeur === 'boolean' ? v.valeur : NOMBRES.includes(type) ? lireNombre(v.valeur) : String(v.valeur ?? '').trim()] } });
  } else Object.assign(c, { field: v.champ }, v.avec ? { than: v.avec } : { value: lireNombre(v.valeur) });
  if (v.message.trim()) c.message = v.message.trim();
  return c;
}
export function fautesDeContrainte(v: SaisieContrainte): Record<string, string | null> {
  const requis = (x: any) => (x === null || x === undefined || String(x).trim() === '' ? 'Ce champ est obligatoire.' : null);
  const f: Record<string, string | null> = { champ: requis(v.champ) };
  if (v.regle === 'between') Object.assign(f, { min: requis(v.min), max: requis(v.max) });
  else if (v.regle === 'unique') Object.assign(f, { avec: requis(v.avec) ?? (v.avec === v.champ ? 'Choisissez un autre attribut.' : null), message: v.message.trim() ? null : 'Écrivez ce que l\'utilisateur lira en cas de doublon.' });
  else if (v.regle === 'requiredIf') Object.assign(f, { condition: requis(v.condition), valeur: requis(v.valeur) });
  else if (!v.avec) f.valeur = requis(v.valeur) && 'Choisissez un attribut, ou donnez une valeur.';
  return f;
}

/** Attributs et relations d'un objet, comme choix. */
export const optionsDeMembre = (f: Fiche, garder: (d: any, relation: boolean) => boolean = () => true): Option[] => [
  ...Object.entries(f.definition?.attributes ?? {}).filter(([, d]) => garder(d, false)), ...Object.entries(f.definition?.relations ?? {}).filter(([, d]) => garder(d, true)),
].map(([n]) => ({ valeur: n, libelle: libelleMembre(f, n) }));
