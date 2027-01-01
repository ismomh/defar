// Automatismes, côté calcul : l'horaire d'un traitement, ce qu'une réaction fait, les opérations d'une création, et les
// phrases « Quand… alors… » de la chaîne (docs/refonte-studio-defar.md, section 5.3, schéma 5).
import type { Construite } from '../api/saisies';
import type { Element, Fiche, Operation } from '../api/types';
import type { Option } from '../atelier/champs';
import type { LienSchema, NoeudSchema } from '../schema';
import { MESSAGE_VIDE, type SaisieMessage } from './Message';
import { ajoutsPour, champInconnu, citablesDeLEvenement, enMots, versDeLEvenement, type ChampDeMessage, type Charge, type Citable, type Destinataire } from './messages';
import { nomDeChamp, nomDObjet, nomEnTirets } from './noms';

const options = (paires: [any, string][]): Option[] => paires.map(([valeur, libelle]) => ({ valeur, libelle }));

// ---- Horaire -------------------------------------------------------------------------------------------------------

export type Frequence = 'jour' | 'semaine' | 'mois' | 'intervalle';
export const FREQUENCES = options([['jour', 'Chaque jour'], ['semaine', 'Chaque semaine'], ['mois', 'Chaque mois'], ['intervalle', 'À intervalle régulier']]);
export const JOURS = options([['monday', 'Lundi'], ['tuesday', 'Mardi'], ['wednesday', 'Mercredi'], ['thursday', 'Jeudi'], ['friday', 'Vendredi'], ['saturday', 'Samedi'], ['sunday', 'Dimanche']]);
export const JOURS_DU_MOIS = options([...Array.from({ length: 28 }, (_, i): [any, string] => [i + 1, i ? String(i + 1) : '1er']), ['last', 'Dernier jour du mois']]);
export const INTERVALLES = options([['PT5M', '5 minutes'], ['PT10M', '10 minutes'], ['PT15M', '15 minutes'], ['PT20M', '20 minutes'], ['PT30M', '30 minutes'], ['PT1H', '1 heure'], ['PT2H', '2 heures'], ['PT3H', '3 heures'], ['PT4H', '4 heures'], ['PT6H', '6 heures'], ['PT8H', '8 heures'], ['PT12H', '12 heures']]);

export interface Horaire { frequence: Frequence; heure: string; jour: string; jourDuMois: number | 'last'; intervalle: string }
/** Ce que dit un horaire du modèle (daily, weekly, monthly, every), complété pour qu'on puisse changer de fréquence. */
export function lireHoraire(s: any = {}): Horaire {
  return {
    frequence: s.weekly ? 'semaine' : s.monthly ? 'mois' : s.every ? 'intervalle' : 'jour',
    heure: s.weekly?.at ?? s.monthly?.at ?? s.daily ?? '08:00', jour: s.weekly?.day ?? 'monday', jourDuMois: s.monthly?.day ?? 1, intervalle: s.every ?? 'PT1H',
  };
}
export function ecrireHoraire(h: Horaire): Record<string, unknown> {
  if (h.frequence === 'intervalle') return { every: h.intervalle };
  if (h.frequence === 'semaine') return { weekly: { day: h.jour, at: h.heure } };
  if (h.frequence === 'mois') return { monthly: { day: h.jourDuMois, at: h.heure } };
  return { daily: h.heure };
}

// ---- Réactions -----------------------------------------------------------------------------------------------------

export interface SaisieReaction extends SaisieMessage { sorteReaction: string; transition: string | null }
export const REACTION_VIDE: SaisieReaction = { ...MESSAGE_VIDE, sorteReaction: '', transition: null };
/** Ce qu'une réaction peut faire ici : prévenir quelqu'un, ou franchir une transition réservée au système. */
export const sortesDeReaction = (roles: any[], transitions: any[]): Option[] => options([...(roles.length ? [['message', 'Envoyer un message'] as [string, string]] : []), ...(transitions.length ? [['transition', 'Faire avancer l\'enregistrement'] as [string, string]] : [])]);
export const sorteChoisie = (v: SaisieReaction, sortes: Option[]): string => (sortes.some((s) => s.valeur === v.sorteReaction) ? v.sorteReaction : sortes[0]?.valeur ?? '');

export interface NomsPris { elements: string[]; reactions: string[]; evenements: string[]; messages: string[] }
/** Ce que l'événement d'une réaction emporte déjà, et ce que son objet peut dire. */
export interface Source { champs?: ChampDeMessage[]; charge?: Charge }
/** Le message d'une réaction tel que le modèle l'écrit, et ce que l'événement doit emporter de plus pour le dire. */
function ecrireMessage(v: SaisieReaction, { champs = [], charge = {} }: Source) {
  const citables = citablesDeLEvenement(champs, charge);
  const { to, ajouts } = versDeLEvenement(v.a!, charge);
  return { to, subject: enMots(v.objetMessage.trim(), citables), body: enMots(v.texteMessage.trim(), citables), ajouts: { ...ajouts, ...ajoutsPour([v.objetMessage, v.texteMessage], citables) } };
}
/** Un événement déjà là emporte ce qu'un message lui demande de plus. */
const completerLEvenement = (module: string, evenement: string, charge: Charge, ajouts: Charge): Operation[] => (Object.keys(ajouts).length ? [{ op: 'modifierEvenement', module, evenement, changements: { payload: { ...charge, ...ajouts } } }] : []);
/**
 * Opérations qui ajoutent une réaction à un événement ; un message neuf est écrit avec elle. Il porte sur l'événement,
 * même quand un objet est en jeu : il ne lit que ce que l'événement emporte, complété au besoin (`source`).
 */
export function ajouterReaction({ module, fonctionnalite, evenement, titre, pris, sorte, source = {} }: { module: string; fonctionnalite: string; evenement: string; titre: string; pris: NomsPris; sorte: string; source?: Source }, v: SaisieReaction): Operation[] {
  const abonnement = nomEnTirets(titre, pris.reactions);
  const abonner = (reaction: unknown): Operation => ({ op: 'ajouterAbonnement', module, fonctionnalite, abonnement, label: titre, evenement, reaction });
  if (sorte === 'transition') return [abonner({ transition: v.transition })];
  const notification = nomEnTirets(titre, pris.messages);
  const m = ecrireMessage(v, source);
  return [
    ...completerLEvenement(module, evenement, source.charge ?? {}, m.ajouts),
    { op: 'ajouterNotification', module, notification, definition: { label: titre, event: evenement, subject: m.subject, ...(m.body ? { body: m.body } : {}) } },
    abonner({ notify: { to: m.to, template: notification } }),
  ];
}
const requis = (v: string | null) => (String(v ?? '').trim() ? null : 'Ce champ est obligatoire.');
export const controlerMessage = (v: SaisieMessage, citables: Citable[]) => ({ a: v.a ? null : 'Choisissez qui prévenir.', objetMessage: requis(v.objetMessage) ?? champInconnu(v.objetMessage, citables), texteMessage: champInconnu(v.texteMessage, citables) });
export const controlerReaction = (v: SaisieReaction, sorte: string, source: Source = {}) => (sorte === 'transition' ? { transition: requis(v.transition) } : controlerMessage(v, citablesDeLEvenement(source.champs ?? [], source.charge)));

/** Message d'une réaction : à qui (dans la réaction), et ce qu'il dit (dans le message, que d'autres peuvent partager). */
const sourceDe = (f: Fiche): Source => ({ champs: f.champs ?? [], charge: f.emporte?.charge ?? {} });
export const citablesDe = (f: Fiche) => { const s = sourceDe(f); return citablesDeLEvenement(s.champs!, s.charge); };
const completer = (f: Fiche, ajouts: Charge) => (f.emporte ? completerLEvenement(f.module!, f.emporte.evenement, sourceDe(f).charge!, ajouts) : []);
export function changerDestinataire(f: Fiche, d: Destinataire): Construite {
  const { to, ajouts } = versDeLEvenement(d, sourceDe(f).charge);
  return { operations: [{ op: 'modifierAbonnement', module: f.module, fonctionnalite: f.fonctionnalite, abonnement: f.nom, changements: { reaction: { notify: { ...f.definition.reaction.notify, to } } } }, ...completer(f, ajouts)] };
}
export function changerTexte(f: Fiche, cle: 'subject' | 'body', texte: string | null): Construite {
  const citables = citablesDe(f);
  const erreur = champInconnu(texte ?? '', citables);
  if (erreur) return { erreur };
  return { operations: [{ op: 'modifierNotification', module: f.module, notification: f.message.nom, changements: { [cle]: texte === null ? null : enMots(texte, citables) } }, ...completer(f, ajoutsPour([texte ?? ''], citables))] };
}

/** Suppression d'un traitement : lui, puis ses réactions, leurs messages et son événement s'ils ne servent qu'à lui. */
export function supprimerTraitement(f: Fiche | undefined): Construite {
  const t = f?.traitement;
  if (!t) return { erreur: 'ce traitement n\'est plus dans le modèle' };
  const { module } = f!;
  return {
    operations: [
      { op: 'supprimerAutomatisme', module, fonctionnalite: f!.fonctionnalite, element: f!.nom },
      ...(t.evenementPartage ? [] : [
        ...t.reactions.map((r: any) => ({ op: 'supprimerAbonnement', module, fonctionnalite: r.fonctionnalite, abonnement: r.id })),
        ...t.messages.map((m: string) => ({ op: 'supprimerNotification', module, notification: m })),
        { op: 'supprimerEvenement', module, evenement: t.evenement },
      ]),
    ],
  };
}

// ---- Service externe -------------------------------------------------------------------------------------------------

export const ATTENTES = options([5, 10, 20, 30].map((s) => [s, `${s} secondes`]));
export const TENTATIVES = options(Array.from({ length: 9 }, (_, n) => [n, n ? `${n} fois` : 'Ne pas réessayer']));
export type Reponse = 'acceptee' | 'refusee' | 'muette';
export const REPONSES = [{ valeur: 'acceptee', libelle: 'Réponse acceptée' }, { valeur: 'refusee', libelle: 'Demande refusée' }, { valeur: 'muette', libelle: 'Service indisponible' }] as const;
/** Ce qui suit chacune des trois réponses d'un service, à l'essai. */
export function suitesDe(reponse: Reponse, appel: any, service: any): string[] {
  const echec = appel.echec.map((r: any) => r.phrase);
  if (reponse === 'refusee') return ['Aucun nouvel essai : le service a répondu non.', ...echec];
  if (reponse === 'muette') return [service.tentatives ? `L'application réessaie ${service.tentatives} fois, pendant ${service.durees[service.tentatives]}.` : 'L\'application ne réessaie pas.', ...echec];
  return appel.succes.length ? appel.succes.map((r: any) => r.phrase) : ['Rien de plus : la réponse n\'est pas gardée.'];
}
const minutes = (n: number) => (n < 60 ? `${n} min` : `${n / 60} h`);
export const friseDesEssais = (s: any): { titre: string; quand: string }[] => [
  { titre: '1. Premier envoi', quand: 'tout de suite' },
  ...s.delais.slice(0, s.tentatives).map((d: number, i: number) => ({ titre: `${i + 2}. Nouvel essai`, quand: `${minutes(d)} après` })),
  { titre: 'Échec', quand: 'ce qui suit un échec' },
];

// ---- Numéro automatique ----------------------------------------------------------------------------------------------

export const MORCEAUX = [['L\'année', '{year}'], ['Le mois', '{month}'], ['Le compteur, 4 chiffres', '{n:4}']] as const;
export const PERIODES: Record<string, string> = { mensuelle: 'Le compteur repart à 1 chaque mois.', annuelle: 'Le compteur repart à 1 chaque année.', unique: 'Le compteur ne repart jamais à 1.' };
const cleTransition = (t: any) => `${t.fonctionnalite}/${t.id}`;
export const momentDe = (n: Fiche): string => (n.attributions.length > 1 ? 'plusieurs' : n.attributions.length ? cleTransition(n.attributions[0]) : 'creation');
export const optionsMoment = (n: Fiche): Option[] => [
  ...(n.attributions.length > 1 ? [{ valeur: 'plusieurs', libelle: `À la fin de ${n.attributions.map((t: any) => `« ${t.label} »`).join(' ou de ')}` }] : []),
  { valeur: 'creation', libelle: 'Dès la création' },
  ...n.transitions.map((t: any) => ({ valeur: cleTransition(t), libelle: `À la fin de « ${t.label} »` })),
];
/** Change le moment où un numéro est donné : une seule transition l'attribue, ou aucune (dès la création). */
export function changerMoment(n: Fiche, moment: string): Construite {
  const base = { module: n.module, attribut: n.nom };
  const operations: Operation[] = moment === 'plusieurs' ? [] : [
    ...n.attributions.filter((t: any) => cleTransition(t) !== moment).map((t: any) => ({ op: 'retirerAttributionDeReference', ...base, fonctionnalite: t.fonctionnalite, transition: t.id })),
    ...n.transitions.filter((t: any) => cleTransition(t) === moment && !n.attributions.some((a: any) => cleTransition(a) === moment)).map((t: any) => ({ op: 'attribuerReference', ...base, fonctionnalite: t.fonctionnalite, transition: t.id })),
  ];
  return operations.length ? { operations } : { erreur: 'rien n\'a changé' };
}
export const retirerNumero = (n: Fiche | undefined): Construite => (!n ? { erreur: 'ce numéro n\'est plus dans le modèle' } : n.attributions.length
  ? { erreur: `${n.attributions.map((t: any) => `La transition « ${t.label} »`).join(' et ')} l'attribue. Choisissez d'abord « Dès la création ».` }
  : { op: 'retirerReferenceSequentielle', module: n.module, entite: n.entite, attribut: n.nom });

// ---- Création --------------------------------------------------------------------------------------------------------

const TYPES_FOURNIS: Record<string, string> = { planification: 'job', integrations: 'service' };
/** Ce qui rend une capacité du catalogue utilisable par le module, ou null si elle l'est déjà. */
export function activation(choix: any, nom: 'planification' | 'integrations'): Operation | null {
  const x = choix.capacites[nom];
  if (x.active) return null;
  const version = x.version ? { version: x.version } : {};
  return x.auProjet ? { op: 'ajouterDependance', module: choix.module, dependance: nom, utilise: [`elementTypes.${TYPES_FOURNIS[nom]}`], ...version } : { op: 'activerCapacite', capacite: nom, module: choix.module, ...version };
}
export interface SaisieTraitement extends SaisieReaction { nom: string; fonctionnalite: string; objet: string | null; condition: string | null }
/** Un traitement naît avec son événement et sa première réaction ; il passe chaque jour à 8 h tant qu'on n'a rien réglé. */
export function creerTraitement(choix: any, v: SaisieTraitement, sorte: string): { operations: Operation[]; element: Element } {
  const { module, pris } = choix;
  const label = v.nom.trim();
  const element = nomEnTirets(label, pris.elements);
  const evenement = nomDObjet(label, pris.evenements);
  // L'événement naît avec ce que son message demande : rien à lui ajouter ensuite.
  const champs = choix.objets.find((o: any) => o.nom === v.objet)?.champs ?? [];
  const charge = sorte === 'transition' ? {} : ecrireMessage(v, { champs }).ajouts;
  return {
    operations: [
      { op: 'ajouterEvenement', module, evenement, label, ...(v.objet ? { entite: v.objet } : {}), ...(Object.keys(charge).length ? { charge } : {}) },
      ...ajouterReaction({ module, fonctionnalite: v.fonctionnalite, evenement, titre: label, pris, sorte, source: { champs, charge } }, v),
      { op: 'job.planifier', module, fonctionnalite: v.fonctionnalite, element, label, periodicite: { daily: '08:00' }, evenement, ...(v.objet ? { pourChaque: { entite: v.objet, filtre: v.condition } } : {}) },
    ],
    element: { sorte: 'automatisme', module, fonctionnalite: v.fonctionnalite, nom: element },
  };
}
/** Le numéro de l'objet lui-même, s'il y est déjà (« Numéro », « N° de demande ») : on le remplit plutôt que d'en ajouter un. */
export function textePourUnNumero(objet: any): string | null {
  const plat = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const mots = plat(String(objet?.label ?? '')).split(/\s+/);
  return (objet?.textes ?? []).find((t: any) => {
    const m = /^(?:numero|n°|no|reference|ref\.?)(?:\s+(?:de la|de l'|du|de|d')\s*(.+))?$/.exec(plat(t.label));
    return m && (!m[1] || m[1] === mots.join(' ') || m[1] === mots[0]);
  })?.nom ?? null;
}
export function creerNumero(choix: any, v: { nom: string; objet: string | null; format: string; attribut?: string | null }): { operations: Operation[]; element: Element } {
  const { module } = choix;
  const label = v.nom.trim();
  const objet = choix.objets.find((o: any) => o.nom === v.objet);
  const present = v.attribut ? objet?.textes?.find((t: any) => t.nom === v.attribut) : null;
  const attribut = present?.nom ?? nomDeChamp(label, objet?.membres ?? []);
  const base = { module, entite: v.objet, attribut };
  return {
    // L'application l'écrit seule : ce qu'on demandait à qui le saisissait n'a plus lieu d'être.
    operations: [...(present ? (present.oter.length ? [{ op: 'modifierAttribut', ...base, changements: Object.fromEntries(present.oter.map((k: string) => [k, null])) }] : []) : [{ op: 'ajouterAttribut', ...base, definition: { type: 'text', label } }]), { op: 'definirReferenceSequentielle', ...base, format: v.format.trim() }],
    element: { sorte: 'numero', module, entite: v.objet!, nom: attribut },
  };
}

// ---- Chaîne « quand ceci arrive, cela se fait » ----------------------------------------------------------------------

export interface NoeudChaine { id: string; sorte: 'evenement' | 'transition' | 'automatisme' | 'enregistrement' | 'reaction'; module: string; nom: string; label: string; fonctionnalite?: string; cycle?: string; fait?: string; champs?: string[]; entite?: string; entiteLabel?: string; voisin?: boolean; moduleLabel?: string; externe?: boolean; service?: { fonctionnalite: string; nom: string; label: string } }
export interface LienChaine { id: string; source: string; cible: string; sorte: 'declenche' | 'reagit' | 'succes' | 'echec' | 'avance' }
export interface Chaine { empreinte: string; noeuds: NoeudChaine[]; liens: LienChaine[] }

export const elementDeLaChaine = (n: NoeudChaine): Element => (n.sorte === 'enregistrement' ? { sorte: 'entite', module: n.module, nom: n.nom }
  : { sorte: n.sorte, module: n.module, ...(n.fonctionnalite ? { fonctionnalite: n.fonctionnalite } : {}), ...(n.cycle ? { cycle: n.cycle } : {}), nom: n.nom });
const FAITS: Record<string, string> = { message: 'Envoie un message', transition: 'Fait avancer l\'enregistrement', ecriture: 'Écrit dans l\'application', creation: 'Crée un enregistrement', developper: 'À développer' };
export const ceQueFait = (n: NoeudChaine) => (n.service ? `Appelle « ${n.service.label} »` : FAITS[n.fait ?? ''] ?? 'Réaction');

/** « Quand… » : ce qui fait survenir un événement, un déclencheur par ligne. */
export interface Declencheur { id: string; avant: string; element: Element; label: string; apres: string }
export function declencheursDe(c: Chaine, evenement: string): Declencheur[] {
  return c.liens.filter((l) => l.cible === evenement).flatMap((l) => {
    const n = c.noeuds.find((x) => x.id === l.source);
    if (!n) return [];
    const dit: [string, string] = n.sorte === 'transition' ? ['la transition', 'est faite'] : n.sorte === 'automatisme' ? ['le traitement', 'passe'] : n.sorte === 'enregistrement' ? ['un enregistrement', `est ${n.fait}${n.champs ? ` (${n.champs.join(', ')})` : ''}`]
      : ['l\'appel de', l.sorte === 'echec' ? 'échoue' : 'réussit'];
    return [{ id: l.id, avant: dit[0], element: elementDeLaChaine(n), label: n.label, apres: dit[1] }];
  });
}
/** « alors… » : ce qui se fait quand l'événement survient. */
export const reactionsDe = (c: Chaine, evenement: string): NoeudChaine[] => c.liens.filter((l) => l.source === evenement).flatMap((l) => c.noeuds.filter((n) => n.id === l.cible));

const SORTES: Record<string, string> = { evenement: 'Événement', transition: 'Transition', automatisme: 'Traitement planifié', reaction: 'Réaction' };
const LIBELLES: Record<string, string> = { succes: 'si l\'appel réussit', echec: 's\'il échoue' };
export function dessinDeLaChaine(c: Chaine): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const parId = new Map(c.noeuds.map((n) => [n.id, n]));
  const sources = new Set(c.liens.map((l) => l.source));
  const cibles = new Set(c.liens.map((l) => l.cible));
  const noeuds = c.noeuds.map((n): NoeudSchema => {
    const ici = n.voisin ? n.moduleLabel : undefined;
    const detail = n.sorte === 'reaction' ? ceQueFait(n) : n.sorte === 'enregistrement' ? `Enregistrement ${n.fait}` : SORTES[n.sorte];
    const alerte = n.sorte !== 'evenement' || n.voisin ? undefined : !cibles.has(n.id) ? 'Rien ne le déclenche' : !sources.has(n.id) && !n.externe ? 'Rien ne se passe alors' : undefined;
    return { id: n.id, titre: n.label, sorte: n.sorte === 'enregistrement' ? 'Objet' : SORTES[n.sorte]!, detail: [detail, ici].filter(Boolean).join(' · '), largeur: n.sorte === 'reaction' ? 300 : 240, ...(n.voisin ? { estompe: true } : {}), ...(alerte ? { alerte } : {}), ...(n.sorte === 'evenement' ? { forme: 'evenement' } : {}) };
  });
  const liens = c.liens.map((l): LienSchema => {
    const [a, b] = [parId.get(l.source)!, parId.get(l.cible)!];
    const phrase = l.sorte === 'reagit' ? `Quand « ${a.label} » survient : ${b.label}` : l.sorte === 'avance' ? `« ${a.label} » fait la transition « ${b.label} »` : `« ${a.label} » signale « ${b.label} »${LIBELLES[l.sorte] ? ` ${LIBELLES[l.sorte]}` : ''}`;
    return { id: l.id, source: l.source, cible: l.cible, phrase, ...(LIBELLES[l.sorte] ? { libelle: LIBELLES[l.sorte] } : {}), ...(l.sorte === 'echec' ? { pointille: true } : {}) };
  });
  return { noeuds, liens };
}
