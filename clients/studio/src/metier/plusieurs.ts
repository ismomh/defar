// Un même réglage pour plusieurs attributs d'un objet, ou pour plusieurs rôles d'un module : à qui il peut s'appliquer,
// et les opérations de la proposition (docs/refonte-studio-defar.md, section 6.2). Ceux qu'il ne changerait pas sont
// dits, jamais proposés : une ligne de la proposition change toujours quelque chose.
import type { Fiche, Operation } from '../api/types';

export interface Candidat { cle: string; label: string; detail?: string; /** Pourquoi le réglage ne s'y applique pas. */ empeche?: string }

// ---- Attributs et relations d'un objet ----------------------------------------------------------------------------

export type ReglageDAttribut = 'obligatoire' | 'facultatif' | 'lecture' | 'modifiable' | 'taire' | 'garder';
const REGLAGES: { valeur: ReglageDAttribut; libelle: string; demande: string; deja: string; cle: string; vers: unknown }[] = [
  { valeur: 'obligatoire', libelle: 'Les rendre obligatoires', demande: 'Rendre obligatoire', deja: 'déjà obligatoire', cle: 'required', vers: true },
  { valeur: 'facultatif', libelle: 'Les rendre facultatifs', demande: 'Rendre facultatif', deja: 'déjà facultatif', cle: 'required', vers: null },
  { valeur: 'lecture', libelle: 'Les mettre en lecture seule', demande: 'Mettre en lecture seule', deja: 'déjà en lecture seule', cle: 'readOnly', vers: true },
  { valeur: 'modifiable', libelle: 'Les rendre modifiables', demande: 'Rendre modifiable', deja: 'déjà modifiable', cle: 'readOnly', vers: null },
  { valeur: 'taire', libelle: 'Au journal, dire seulement qu\'ils ont changé', demande: 'Taire au journal les valeurs de', deja: 'valeurs déjà tues', cle: 'historyValues', vers: false },
  { valeur: 'garder', libelle: 'Au journal, garder les valeurs avant et après', demande: 'Garder au journal les valeurs de', deja: 'valeurs déjà gardées', cle: 'historyValues', vers: null },
];
/** Le journal ne se règle que sur un objet dont les modifications sont suivies. */
export const reglagesDAttributs = (f: Fiche) => REGLAGES.filter((r) => r.cle !== 'historyValues' || f.suivi?.suivie).map(({ valeur, libelle }) => ({ valeur, libelle }));

export function attributsVises(f: Fiche, choix: ReglageDAttribut): Candidat[] {
  const r = REGLAGES.find((x) => x.valeur === choix)!;
  const juger = (nom: string, label: string, d: any): Candidat => {
    // Absent vaut faux, sauf au journal, où absent vaut « gardées ».
    const fait = r.cle === 'historyValues' ? (d.historyValues === false) === (r.vers === false) : Boolean(d[r.cle]) === Boolean(r.vers);
    const empeche = d.computed ? 'calculé' : d.sequence ? 'numéroté' : r.cle === 'historyValues' && d.renderOnly ? 'jamais montré' : fait ? r.deja : undefined;
    return { cle: nom, label, ...(empeche ? { empeche } : {}) };
  };
  const def = f.definition ?? {};
  return [
    ...f.attributs.filter((a: any) => def.attributes?.[a.nom]).map((a: any) => juger(a.nom, a.label, def.attributes[a.nom])),
    // Une relation vers plusieurs objets n'a rien à saisir sur la fiche elle-même.
    ...f.relations.filter((x: any) => def.relations?.[x.nom] && def.relations[x.nom].kind !== 'oneToMany' && !def.relations[x.nom].composition).map((x: any) => juger(x.nom, x.label, def.relations[x.nom])),
  ];
}

const nommer = (labels: string[]) => labels.map((l) => `« ${l} »`).join(', ').replace(/, ([^,]*)$/, ' et $1');

export function reglerAttributs(f: Fiche, choix: ReglageDAttribut, noms: string[]): { demande: string; perimetre: Record<string, unknown>[]; operations: Operation[] } {
  const r = REGLAGES.find((x) => x.valeur === choix)!;
  const vises = attributsVises(f, choix).filter((c) => !c.empeche && noms.includes(c.cle));
  return {
    demande: `${r.demande} ${nommer(vises.map((c) => c.label))} de « ${f.label} »`,
    perimetre: [{ module: f.module, entite: f.nom }],
    operations: vises.map((c) => ({ ...(f.definition?.attributes?.[c.cle] ? { op: 'modifierAttribut', attribut: c.cle } : { op: 'modifierRelation', relation: c.cle }), module: f.module, entite: f.nom, changements: { [r.cle]: r.vers } })) as Operation[],
  };
}

// ---- Rôles d'un module --------------------------------------------------------------------------------------------

export type ReglageDeRole = { quoi: 'acces'; objet: string; acces: 'read' | 'write' | 'none' } | { quoi: 'fonctionnalite'; fonctionnalite: string; ouvre: boolean };
const NIVEAUX: Record<string, string> = { Lecture: 'read', Écriture: 'write', 'Aucun accès': 'none' };
const DIT: Record<string, string> = { read: 'consulte', write: 'consulte et modifie', none: 'n\'y accède pas' };

/** Rôles du module, avec ce que chacun a aujourd'hui sur l'objet ou la fonctionnalité. */
export function rolesVises(d: Fiche, r: ReglageDeRole): Candidat[] {
  const lignes: any[] = d.fonctionnalites?.lignes ?? [];
  if (r.quoi === 'fonctionnalite') {
    const rang = d.fonctionnalites.colonnes.findIndex((c: any) => c.nom === r.fonctionnalite);
    return lignes.map((l) => (Boolean(l.cases[rang]?.apres) === r.ouvre ? { cle: l.role, label: l.label, empeche: r.ouvre ? 'l\'ouvre déjà' : 'ne l\'ouvre pas' } : { cle: l.role, label: l.label }));
  }
  const objet = d.entites.find((e: any) => e.entite === r.objet);
  return lignes.map((l) => {
    const niveau = NIVEAUX[objet?.lignes.find((x: any) => x.role === l.role)?.apres?.acces] ?? null;
    const detail = niveau ? DIT[niveau] : 'aucun droit déclaré';
    return { cle: l.role, label: l.label, detail, ...(niveau === r.acces || (r.acces === 'none' && !niveau) ? { empeche: detail } : {}) };
  });
}

export function reglerRoles(d: Fiche, r: ReglageDeRole, noms: string[]): { demande: string; perimetre: Record<string, unknown>[]; operations: Operation[] } {
  const vises = rolesVises(d, r).filter((c) => !c.empeche && noms.includes(c.cle));
  const a = nommer(vises.map((c) => c.label));
  const module = d.module;
  const perimetre = vises.map((c) => ({ module, role: c.cle }));
  if (r.quoi === 'fonctionnalite') {
    const label = d.fonctionnalites.colonnes.find((c: any) => c.nom === r.fonctionnalite)?.label;
    return { demande: `${r.ouvre ? 'Ouvrir' : 'Fermer'} « ${label} » à ${a}`, perimetre, operations: vises.map((c) => ({ op: r.ouvre ? 'accorderFonctionnalite' : 'retirerFonctionnalite', module, role: c.cle, fonctionnalite: r.fonctionnalite })) as Operation[] };
  }
  const label = d.entites.find((e: any) => e.entite === r.objet)?.label;
  const demande = r.acces === 'none' ? `Retirer l'accès à « ${label} » de ${a}` : `Donner à ${a} l'accès à « ${label} » : ${r.acces === 'write' ? 'consulter et modifier' : 'consulter'}`;
  return { demande, perimetre, operations: vises.map((c) => ({ op: 'modifierDroits', module, role: c.cle, entite: r.objet, acces: r.acces })) as Operation[] };
}
