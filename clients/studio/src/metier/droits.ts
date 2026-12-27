// Droits, côté calcul : ce que dit une case de la matrice, les choix d'un accès, d'une portée, et les opérations d'une
// liste de rôles ou de fonctionnalités qui change. Aucun droit ne se déduit ici : tout vient du modèle.
import type { Construite } from '../api/saisies';
import type { Element, Operation } from '../api/types';
import type { Option } from '../atelier/champs';

export const ACCES: Option[] = [{ valeur: 'read', libelle: 'Consulter' }, { valeur: 'write', libelle: 'Consulter et modifier' }, { valeur: 'none', libelle: 'Aucun accès' }];
export const ACCES_CHAMP: Option[] = [{ valeur: 'read', libelle: 'Consultation seule' }, { valeur: 'write', libelle: 'Modifiable' }, { valeur: 'none', libelle: 'Masqué' }];
export const AIDE_MODIFICATIONS = 'Lire les modifications, c\'est lire les anciennes valeurs, erreurs corrigées comprises. Ce droit s\'ajoute à la lecture de la fiche.';
const OPERATIONS = ['création', 'modification', 'suppression'];

export const elementRole = (module: string | undefined, nom: string | undefined): Element => ({ sorte: 'role', module, nom });
export const elementAcces = (module: string, role: string, entite: string): Element => ({ sorte: 'acces', module, role, nom: entite });

/** Droits écrits d'un rôle sur un objet, sous leur forme longue ; null sans droit déclaré. */
export const accesEcrit = (definition: any): any => (definition === undefined || definition === null ? null : typeof definition === 'string' ? { access: definition } : definition);

/** Une case « rôle, objet » de la matrice : un verbe, et ce qui le restreint. */
export function caseDAcces(apres: any): { mot: string | null; detail: string[] } {
  if (!apres || !['Lecture', 'Écriture'].includes(apres.acces)) return { mot: null, detail: [] };
  const detail: string[] = [];
  if (apres.acces === 'Écriture') {
    const permises = String(apres.operations ?? '').split(', ').filter((x) => OPERATIONS.includes(x));
    if (permises.length < OPERATIONS.length) detail.push(permises.length ? `sans ${OPERATIONS.filter((x) => !permises.includes(x)).join(' ni ')}` : 'aucune opération');
  }
  if (apres.filtre && !['Toutes', '—'].includes(apres.filtre)) detail.push('une partie des fiches');
  if (apres.masques && apres.masques !== '—') detail.push('champs masqués');
  else if (apres.exceptions && apres.exceptions !== '—') detail.push('exceptions par champ');
  return { mot: apres.acces === 'Écriture' ? 'Modifie' : 'Consulte', detail };
}

const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Portées possibles d'un rôle ; celle qui est écrite y est toujours, même si son niveau a disparu. */
export function optionsPortee(organisation: any, actuelle: any): Option[] {
  const options: Option[] = [
    { valeur: 'structure', libelle: 'Sa structure' },
    { valeur: 'descendants', libelle: 'Sa structure et en dessous' },
    ...(organisation?.niveaux ?? []).map((n: any) => ({ valeur: { level: n.code }, libelle: `Son ${n.label.toLowerCase()} et en dessous` })),
    { valeur: 'all', libelle: 'Toutes les structures' },
  ];
  if (actuelle === undefined || actuelle === null || options.some((o) => egal(o.valeur, actuelle))) return options;
  return [{ valeur: actuelle, libelle: typeof actuelle === 'object' ? `Niveau ${actuelle.level}` : String(actuelle) }, ...options];
}

/** Règles de filtre qui portent sur cet objet, et le filtre écrit autrement s'il y en a un. */
export function optionsFiltre(regles: any[] | undefined, entite: string, actuel: any): Option[] {
  const options = (regles ?? []).filter((r) => !r.entite || r.entite === entite || r.entite.endsWith(`:${entite}`)).map((r): Option => ({ valeur: { rule: r.nom }, libelle: r.label }));
  if (!actuel) return options;
  const i = options.findIndex((o) => o.valeur.rule === actuel.rule);
  // La règle choisie peut porter une description à elle : la valeur écrite est gardée telle quelle.
  if (i >= 0 && Object.keys(actuel).every((k) => ['rule', 'description'].includes(k))) { options[i] = { ...options[i]!, valeur: actuel }; return options; }
  return [{ valeur: actuel, libelle: actuel.description ?? 'Filtre écrit par l\'assistant' }, ...options];
}

/** Opérations d'une liste d'étiquettes qui change : une par ajout, une par retrait. */
export function changements(avant: string[], apres: string[], ajouter: (x: string) => Operation | Operation[], retirer: (x: string) => Operation): Construite {
  const operations = [...apres.filter((x) => !avant.includes(x)).flatMap(ajouter), ...avant.filter((x) => !apres.includes(x)).map(retirer)];
  return operations.length ? { operations } : { erreur: 'rien ne change' };
}

export interface RoleDisponible { cle: string; module: string; moduleLabel: string; nom: string; label: string; catalogue?: boolean; aExporter?: boolean }
/** Réunir un rôle de module : il doit être mis à disposition par son module, dans la même saisie. */
export const reunir = (role: string, r: Pick<RoleDisponible, 'cle' | 'module' | 'nom' | 'aExporter'>): Operation[] => [{ op: 'modifierRoleApplication', role, inclure: [r.cle] }, ...exporterAuBesoin(r)];
export const exporterAuBesoin = (r: Pick<RoleDisponible, 'module' | 'nom' | 'aExporter'>): Operation[] => (r.aExporter ? [{ op: 'exporter', module: r.module, genre: 'role', element: r.nom }] : []);

/** Un rôle qui ne vaut que pour une partie des structures ne nomme pas de remplaçant pour les autres. */
export const restreint = (def: any) => Boolean(def?.for) || (def?.scope !== undefined && def.scope !== 'all');
