// Cycles de vie et circuits d'approbation, dits dans les mots de l'analyste, et leurs dessins. Calcul pur : la fiche du
// cycle (src/studio/fiches.js) porte déjà ses états, ses transitions et ses circuits.
import type { Option } from '../atelier/champs';
import type { Element, Fiche, Operation } from '../api/types';
import type { SaisieMessage } from './Message';
import { citablesDeLaFiche, destinataireLu, enMots, versDeLaFiche } from './messages';
import { nomDeChamp, nomEnTirets } from './noms';
import { tailleDe } from '../schema/taille';
import type { LienSchema, NoeudSchema } from '../schema/types';

export const elementCycle = (f: Fiche): Element => ({ sorte: 'cycle', module: f.module, fonctionnalite: f.fonctionnalite, nom: f.nom });
/** Objet du cycle quand il est du module : une condition écrite ici porte sur lui. */
export const objetLocal = (f: Fiche): string | null => { const [a, b] = String(f.entite ?? '').split(':'); return b ? (a === f.module ? b : null) : a || null; };
/** Élément d'un cycle : sa transition, son état, son circuit ou l'étape d'un circuit. */
export const elementDuCycle = (f: Fiche, sorte: 'transition' | 'etat' | 'circuit' | 'etape', nom: string | number, circuit?: string): Element => ({ sorte, module: f.module, fonctionnalite: f.fonctionnalite, cycle: f.nom, ...(circuit ? { circuit } : {}), nom: String(nom) });
export const liste = (x: unknown): any[] => (x === undefined || x === null ? [] : ([] as any[]).concat(x));

export const transitionsDe = (f?: Fiche): any[] => f?.definition?.transitions ?? [];
export const circuitsDe = (f?: Fiche): [string, any][] => Object.entries(f?.definition?.approvals ?? {});
/** États où la fiche se modifie encore ; sans rien de dit, l'état de départ (src/resolution.js). */
export const modifiablesDe = (f?: Fiche): string[] => (f?.definition?.editableStates ?? [f?.definition?.initial].filter(Boolean)) as string[];
export const libelleEtat = (f: Fiche, code: string): string => (f.etats ?? []).find((e: any) => e.code === code)?.label ?? code;
export const optionsEtats = (f: Fiche): Option[] => (f.etats ?? []).map((e: any) => ({ valeur: e.code, libelle: e.label }));
export const optionsRoles = (f: Fiche): Option[] => (f.rolesModule ?? []).map((r: any) => ({ valeur: r.nom, libelle: r.label }));
export const optionsMembres = (f: Fiche): Option[] => (f.membres ?? []).map((m: any) => ({ valeur: m.nom, libelle: m.label }));
const regles = (f: Fiche, usage: string): Option[] => (f.reglesModule ?? []).filter((r: any) => r.usage === usage).map((r: any) => ({ valeur: { rule: r.nom }, libelle: r.label ?? r.nom }));
export const optionsConditions = (f: Fiche) => regles(f, 'condition');
export const optionsApprobateurs = (f: Fiche): Option[] => [...(f.rolesModule ?? []).map((r: any) => ({ valeur: { role: r.nom }, libelle: r.label, detail: 'Rôle' })), ...regles(f, 'approver').map((o) => ({ ...o, detail: 'Règle' }))];

/** « Le responsable de la personne qui demande », quand le catalogue sait le trouver : la règle se crée avec le choix. */
interface Responsable { label: string; rule: string; with: Record<string, unknown>; existante?: string }
const aCreer = (f: Fiche) => ((f.responsables ?? []) as Responsable[]).filter((r) => !r.existante).map((r) => ({ valeur: { aCreer: r.label }, libelle: r.label, detail: 'Trouvé pour chaque demande' }));
export const optionsApprobateursPlus = (f: Fiche): Option[] => [...aCreer(f), ...optionsApprobateurs(f)];
/** Approbateur tel qu'il s'écrit, et l'opération qui crée sa règle s'il en faut une. */
export function approbateurChoisi(f: Fiche, valeur: any): { approver: any; avant: Operation[] } {
  const r = valeur?.aCreer && ((f.responsables ?? []) as Responsable[]).find((x) => x.label === valeur.aCreer);
  if (!r) return { approver: valeur, avant: [] };
  if (r.existante) return { approver: { rule: r.existante }, avant: [] };
  const regle = nomDeChamp(r.label.replace(':', ' '), (f.reglesModule ?? []).map((x: any) => x.nom));
  return { approver: { rule: regle }, avant: [{ op: 'ajouterRegle', module: f.module, fonctionnalite: f.fonctionnalite, regle, definition: { label: r.label, usage: 'approver', entity: objetLocal(f), rule: r.rule, with: r.with } }] };
}

// ---- Boutons d'une transition sur les écrans ------------------------------------------------------------------------

interface EcranDuCycle { nom: string; titre: string; fonctionnalite: string; transitions: string[]; place: Record<string, unknown> }
export const ecransDuCycle = (f: Fiche): EcranDuCycle[] => f.ecrans ?? [];
/** Écrans où poser le bouton d'une transition : ceux qui montrent déjà le cycle, sinon tous ceux de saisie. */
export function ecransPourUnBouton(f: Fiche, transition?: string): EcranDuCycle[] {
  const tous = ecransDuCycle(f).filter((e) => !transition || !e.transitions.includes(transition));
  const avec = tous.filter((e) => e.transitions.length);
  return avec.length ? avec : tous;
}
export const poserLeBouton = (f: Fiche, ecrans: EcranDuCycle[], t: { id: string; label: string }): Operation[] =>
  ecrans.map((e) => ({ op: 'ajouterComposant', module: f.module, ecran: e.nom, composant: { button: { content: t.label, transition: t.id } }, ...e.place }));
export const titresDEcrans = (l: EcranDuCycle[]) => l.map((e) => `«\u00a0${e.titre}\u00a0»`).join(' et ');

const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Un choix que l'assistant a écrit autrement reste montré, en tête, tant qu'on n'en prend pas un autre. */
export function avecActuel(options: Option[], actuel: unknown, libelle: string): Option[] {
  return actuel === undefined || actuel === null || options.some((o) => egal(o.valeur, actuel)) ? options : [{ valeur: actuel, libelle }, ...options];
}
export const texteApprobateur = (f: Fiche, a: any): string => optionsApprobateurs(f).find((o) => egal(o.valeur, a))?.libelle
  ?? (a?.user ? `Personne : ${a.user}` : a?.rule ? `Règle « ${(f.reglesModule ?? []).find((r: any) => r.nom === liste(a.rule)[0])?.label ?? liste(a.rule)[0]} »` : 'Écrit par l\'assistant');

/** Ce que la fiche dit d'une transition, en phrases (garde, rôles, approbation). */
export const transitionLue = (f: Fiche, id: string): any => (f.transitions ?? []).find((t: any) => t.id === id);
/** Condition d'une étape : en phrase si une transition demande son circuit, sinon par le nom de sa règle. */
export function conditionEtape(f: Fiche, circuit: string, position: number): string | null {
  const e = f.definition?.approvals?.[circuit]?.steps?.[position];
  if (!e?.when) return null;
  const t = transitionsDe(f).find((x) => x.approval === circuit);
  return (t && transitionLue(f, t.id)?.approbation?.etapes?.[position]?.condition) ?? optionsConditions(f).find((o) => egal(o.valeur, e.when))?.libelle ?? 'Condition écrite par l\'assistant';
}
/** Condition d'une étape dans une phrase : « si le montant dépasse… », « si la règle « … » ». */
export const siCondition = (c: string) => `si ${c.startsWith('Règle ') ? 'la ' : ''}${c.charAt(0).toLowerCase()}${c.slice(1)}`;
export function quiDe(f: Fiche, t: any): string {
  if (t.system) return 'Le système, sans personne';
  if (t.approval) return `Les approbateurs de « ${f.definition?.approvals?.[t.approval]?.label ?? t.approval} »`;
  const roles = liste(t.roles).map((r) => (f.rolesModule ?? []).find((x: any) => x.nom === r)?.label ?? r);
  return roles.length ? roles.join(', ') : 'Toute personne qui peut modifier la fiche';
}
export const trajetDe = (f: Fiche, t: any): string => `${liste(t.from).map((e) => libelleEtat(f, e)).join(', ')} → ${libelleEtat(f, t.to)}`;

// ---- Délais -------------------------------------------------------------------------------------------------------

/** « P3D » → 3 ; un délai d'une autre forme ne se modifie pas en jours. */
export const joursDe = (d?: string): number | null => { const m = /^P(\d+)D$/.exec(d ?? ''); return m ? Number(m[1]) : null; };
export function texteDelai(e: any): string | null {
  if (!e.timeout) return null;
  const j = joursDe(e.timeout);
  return `${j === null ? e.timeout : `${j} ${j > 1 ? 'jours' : 'jour'}`}${e.onTimeout === 'remind' ? ', puis relance' : e.onTimeout === 'escalate' ? ', puis escalade' : ''}`;
}

// ---- Opérations ---------------------------------------------------------------------------------------------------

export const base = (f: Fiche) => ({ module: f.module, fonctionnalite: f.fonctionnalite });
export const changerTransition = (f: Fiche, transition: string, changements: Record<string, unknown>): Operation => ({ op: 'modifierTransition', ...base(f), transition, changements });
export const changerCircuit = (f: Fiche, circuit: string, changements: Record<string, unknown>): Operation => ({ op: 'modifierCircuit', ...base(f), circuit, changements });
/** Une étape est désignée par sa place et son libellé, tels que la fiche les tient quand la saisie part. */
export const surEtape = (circuit: string, position: number, faire: (e: any) => Record<string, unknown>) => (f: Fiche | undefined): Operation | { erreur: string } => {
  const e = f?.definition?.approvals?.[circuit]?.steps?.[position];
  if (!f || !e) return { erreur: 'Cette étape n\'existe plus.' };
  return { ...base(f), circuit, position, libelle: e.label, ...faire(e) } as unknown as Operation;
};
/** Départs d'une transition : un seul s'écrit tel quel, aucun n'est refusé. */
export const departs = (codes: string[]) => (codes.length === 1 ? codes[0] : codes);

// ---- Dessins ------------------------------------------------------------------------------------------------------

/** États et transitions d'un cycle. Une transition qui part de plusieurs états a un trait par départ. */
export function dessinDuCycle(f: Fiche): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const def = f.definition ?? {};
  const ts = transitionsDe(f);
  const connus = new Set((f.etats ?? []).map((e: any) => e.code));
  const noeuds = (f.etats ?? []).map((e: any): NoeudSchema => {
    const [depart, fin] = [e.code === def.initial, liste(def.final).includes(e.code)];
    const atteint = depart || ts.some((t) => t.to === e.code);
    const quitte = fin || ts.some((t) => liste(t.from).includes(e.code));
    const alerte = !ts.length ? undefined : !atteint ? 'Aucune transition n\'y mène' : !quitte ? 'On n\'en sort plus, sans que ce soit un état final' : undefined;
    const detail = depart ? 'Départ' : fin ? 'Fin' : modifiablesDe(f).includes(e.code) ? 'Modifiable' : undefined;
    return { id: e.code, titre: e.label, sorte: 'État', forme: depart ? 'depart' : fin ? 'fin' : 'etat', ...(detail ? { detail } : {}), ...(alerte ? { alerte } : {}) };
  });
  const liens = ts.flatMap((t) => liste(t.from).filter((de) => connus.has(de) && connus.has(t.to)).map((de): LienSchema => ({
    id: `${t.id}|${de}`, groupe: `transition:${t.id}`, source: de, cible: t.to, libelle: `${t.label ?? t.id}${t.approval ? ' · approbation' : ''}`,
    phrase: `${t.label ?? t.id} : de ${libelleEtat(f, de)} à ${libelleEtat(f, t.to)}. ${quiDe(f, t)}`, ...(t.system ? { pointille: true } : {}),
  })));
  return { noeuds, liens };
}

export const DEMANDE = '@demande';
export const ACCORD = '@accord';
export const REFUS = '@refus';
/** Étapes d'un circuit, de la demande à l'accord ; un refus à n'importe quelle étape mène au même endroit. */
export function dessinDuCircuit(f: Fiche, circuit: string): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const c = f.definition?.approvals?.[circuit] ?? {};
  const etapes: any[] = c.steps ?? [];
  const demandeurs = transitionsDe(f).filter((t) => t.approval === circuit);
  const refus = c.onReject ? transitionsDe(f).find((t) => t.id === c.onReject) : null;
  const nom = (i: number) => String(i);
  const noeuds: NoeudSchema[] = [
    { id: DEMANDE, titre: demandeurs.length ? demandeurs.map((t) => t.label ?? t.id).join(', ') : 'Pas encore demandé', sorte: 'Demande', forme: 'depart', detail: 'Demande' },
    ...etapes.map((e, i): NoeudSchema => {
      const cond = conditionEtape(f, circuit, i);
      const delai = texteDelai(e);
      return { id: nom(i), titre: `${c.mode === 'parallel' ? '' : `${i + 1}. `}${e.label}`, sorte: 'Étape', largeur: 280, lignes: [{ id: 'qui', texte: texteApprobateur(f, e.approver) }, ...(cond ? [{ id: 'si', texte: siCondition(cond).replace('s', 'S') }] : []), ...(delai ? [{ id: 'delai', texte: delai }] : [])] };
    }),
    { id: ACCORD, titre: demandeurs.length ? [...new Set(demandeurs.map((t) => libelleEtat(f, t.to)))].join(', ') : 'Accordé', sorte: 'Accord', forme: 'fin', detail: 'Accord' },
    ...(refus ? [{ id: REFUS, titre: refus.label ?? refus.id, sorte: 'Refus', forme: 'fin' as const, detail: 'En cas de refus' }] : []),
  ];
  const lien = (source: string, cible: string, phrase: string, plus: Partial<LienSchema> = {}): LienSchema => ({ id: `${source}>${cible}`, source, cible, phrase, ...plus });
  const suite = c.mode === 'parallel' || etapes.length < 2
    ? etapes.flatMap((e, i) => [lien(DEMANDE, nom(i), `Puis ${e.label}`), lien(nom(i), ACCORD, `${e.label} accorde`)])
    : [lien(DEMANDE, nom(0), `Puis ${etapes[0].label}`), ...etapes.map((e, i) => (i < etapes.length - 1 ? lien(nom(i), nom(i + 1), `Puis ${etapes[i + 1].label}`) : lien(nom(i), ACCORD, `${e.label} accorde`)))];
  return { noeuds: placerCircuit(noeuds, c.mode === 'parallel'), liens: [...suite, ...(refus ? etapes.map((e, i) => lien(nom(i), REFUS, `${e.label} refuse`, { pointille: true })) : [])] };
}

/** Places d'un circuit, dans l'ordre du modèle : en ligne, ou les étapes l'une sous l'autre quand elles sont ensemble. */
function placerCircuit(noeuds: NoeudSchema[], ensemble: boolean): NoeudSchema[] {
  const [ecartX, ecartY] = [72, 28];
  const fins = noeuds.filter((n) => n.id === ACCORD || n.id === REFUS);
  const etapes = noeuds.filter((n) => n.id !== DEMANDE && !fins.includes(n));
  const colonnes = [noeuds.filter((n) => n.id === DEMANDE), ...(ensemble ? [etapes] : etapes.map((e) => [e])), fins].filter((c) => c.length);
  const hauteur = (c: NoeudSchema[]) => c.reduce((h, n) => h + tailleDe(n).height, (c.length - 1) * ecartY);
  const milieu = Math.max(...colonnes.map(hauteur)) / 2 + 16;
  const places = new Map<string, { x: number; y: number }>();
  let x = 16;
  for (const c of colonnes) {
    let y = Math.round(milieu - hauteur(c) / 2);
    for (const n of c) { places.set(n.id, { x, y }); y += tailleDe(n).height + ecartY; }
    x += Math.round(Math.max(...c.map((n) => tailleDe(n).width))) + ecartX;
  }
  return noeuds.map((n) => ({ ...n, place: places.get(n.id)! }));
}

/** Qui fait quoi : chaque rôle avec les boutons qu'il a, puis les approbateurs des circuits. */
export function quiFaitQuoi(f: Fiche): { cle: string; label: string; role?: string; gestes: { id: string; label: string }[] }[] {
  const parRole = new Map<string, { id: string; label: string }[]>();
  for (const t of transitionsDe(f)) if (!t.approval && !t.system) for (const r of liste(t.roles).length ? liste(t.roles) : ['']) parRole.set(r, [...(parRole.get(r) ?? []), { id: t.id, label: t.label ?? t.id }]);
  return [...parRole].map(([r, gestes]) => ({ cle: r || '@tous', label: r ? (f.rolesModule ?? []).find((x: any) => x.nom === r)?.label ?? r : 'Toute personne qui peut modifier la fiche', ...(r ? { role: r } : {}), gestes }));
}

// ---- Messages envoyés par une transition -----------------------------------------------------------------------------

/** Messages qu'une transition envoie : [{ place (dans « onComplete »), to, modele, message, qui }]. */
export function suitesDeLaTransition(f: Fiche, transition: string) {
  const t = transitionsDe(f).find((x) => x.id === transition);
  return liste(t?.onComplete).flatMap((a: any, place: number) => {
    if (!a?.notify) return [];
    const d = destinataireLu(a.notify.to);
    const qui = d ? ('role' in d ? (f.rolesModule ?? []).find((r: any) => r.nom === d.role) : (f.personnes ?? []).find((p: any) => p.nom === d.personne))?.label : null;
    return [{ place, to: a.notify.to, modele: a.notify.template as string, message: f.messages?.[a.notify.template] ?? null, qui: qui ?? null }];
  });
}
const avecSuites = (f: Fiche, transition: string, changer: (actions: any[]) => any[]) => {
  const actions = changer([...liste(transitionsDe(f).find((t) => t.id === transition)?.onComplete)]);
  return changerTransition(f, transition, { onComplete: actions.length ? actions : null });
};
/** Écrit le message d'une transition : neuf, ou celui qui est à cette place. */
export function ecrireSuite(f: Fiche, transition: string, v: SaisieMessage, place?: number): { operations: Operation[] } | { erreur: string } {
  const t = transitionsDe(f).find((x) => x.id === transition);
  if (!t) return { erreur: 'Cette transition n\'existe plus.' };
  const citables = citablesDeLaFiche(f.champsDeMessage ?? []);
  const [subject, body] = [enMots(v.objetMessage.trim(), citables), enMots(v.texteMessage.trim(), citables)];
  const to = versDeLaFiche(v.a!);
  const ancien = place === undefined ? null : t.onComplete?.[place]?.notify;
  if (ancien && f.messages?.[ancien.template]) {
    return { operations: [avecSuites(f, transition, (a) => a.map((x, i) => (i === place ? { notify: { ...ancien, to } } : x))), { op: 'modifierNotification', module: f.module, notification: ancien.template, changements: { subject, body: body || null } }] };
  }
  const label = `${t.label ?? t.id} : ${f.entite?.label ?? f.label}`;
  const nom = nomEnTirets(label, f.messagesPris ?? []);
  const ecran = ecransDuCycle(f)[0]?.nom;
  return { operations: [
    avecSuites(f, transition, (a) => [...a, { notify: { to, template: nom } }]),
    { op: 'ajouterNotification', module: f.module, notification: nom, definition: { label, entity: objetLocal(f), subject, ...(body ? { body } : {}), ...(ecran ? { screen: ecran } : {}) } },
  ] };
}
/** Ne plus envoyer un message : il disparaît avec l'envoi, sauf si autre chose s'en sert. */
export function retirerSuite(f: Fiche, transition: string, place: number): { operations: Operation[] } {
  const modele = transitionsDe(f).find((t) => t.id === transition)?.onComplete?.[place]?.notify?.template;
  return { operations: [avecSuites(f, transition, (a) => a.filter((_, i) => i !== place)), ...(modele && f.messages?.[modele] && !f.messages[modele].partage && !f.messages[modele].attendu ? [{ op: 'supprimerNotification', module: f.module, notification: modele } as Operation] : [])] };
}
