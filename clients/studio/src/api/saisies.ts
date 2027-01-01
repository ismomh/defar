// Saisies directes (docs/conception-edition-directe.md, sections 5 et 9) : une opération typée par geste, envoyée avec
// l'empreinte de la fiche qu'elle garde. Celles d'une page partent l'une après l'autre, chacune construite sur la fiche
// que la précédente a rendue. L'état de la dernière se lit au même endroit partout (atelier/EtatSaisie.tsx).
import { adresseDe } from '../../../../src/studio/adresses.js';
import { creerMagasin } from '../magasin';
import { enClair } from '../metier/revue';
import { appeler, ErreurApi } from './client';
import { lireContexte, message, web } from './etat';
import { clientRequetes, CLES, ficheConnue, perimer, rangerFiche, relireModules, requeteFiche } from './requetes';
import type { Anomalie, Element, Fiche, Operation } from './types';

export interface Lien { libelle: string; href: string }
export interface Statut { etat: 'encours' | 'ecrit' | 'attention' | 'refus' | 'info'; texte: string; liens?: Lien[]; annulable?: boolean }
export const statut = creerMagasin<Statut | null>(null);

/** Écriture en attente parce qu'une autre personne a la main (Studio Web) : gardée dans l'onglet, remise ensuite. */
export interface Gardee { projet: string; personne: string; element: Element; empreinteElement: string | null; operation: Operation; suite?: Operation | Operation[] | null; libelle: string; valeur: string }
const CLE_GARDEE = 'defar-saisie-gardee-2';
export const gardee = creerMagasin<Gardee | null>(null);
export function garder(g: Gardee | null) {
  gardee.poser(g);
  try { if (g) sessionStorage.setItem(CLE_GARDEE, JSON.stringify(g)); else sessionStorage.removeItem(CLE_GARDEE); } catch { /* gardée dans la page seulement */ }
}
export function retrouverGardee(projet: string, personne: string) {
  try {
    const g = JSON.parse(sessionStorage.getItem(CLE_GARDEE) ?? 'null');
    if (g?.projet === projet && g.personne === personne) gardee.poser(g);
  } catch { /* rien de gardé */ }
}

// ---- Écritures de cette page, que le flux renverra ---------------------------------------------------------------
const ecritures = new Set<string>();
export const estPropre = (d: { ecriture?: string; ecritures?: string[] }) => {
  const ids = d.ecritures ?? (d.ecriture ? [d.ecriture] : []);
  return ids.length > 0 && ids.every((id) => ecritures.has(id));
};
export const enVol = { n: 0, apres: () => {} };
async function ecrire(chemin: string, corps: unknown) {
  enVol.n += 1;
  try {
    const r = await appeler('POST', chemin, corps);
    if (r.ecriture) ecritures.add(r.ecriture);
    return r;
  } finally {
    enVol.n -= 1;
    if (!enVol.n) enVol.apres();
  }
}

let file: Promise<unknown> = Promise.resolve();
function enFile<T>(f: () => Promise<T>): Promise<T> {
  const suite = file.then(f, f);
  file = suite.catch(() => {});
  return suite;
}
/** Écriture qui n'est pas une opération (trancher une hypothèse) : à son tour, et la page est à jour avant la suivante. */
export const ecrireEnFile = (chemin: string, corps: unknown) => enFile(async () => { const r = await ecrire(chemin, corps); await perimer(); return r; });
/** Tenue quand les saisies déjà parties ont leur réponse. */
export const apresLesSaisies = () => enFile(async () => {});

/**
 * Éléments créés à l'instant, dont la page dit la suite (« Et maintenant ? », metier/Suites.tsx). Gardés pour l'onglet :
 * recharger la page ne fait pas perdre le fil ; « Plus tard » les retire.
 */
const CREES = 'defar.suites';
const lus = (): Element[] => { try { const l = JSON.parse(sessionStorage.getItem(CREES) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
export const suivis = creerMagasin<Element[]>(lus());
export const cleDeSuivi = (e: Element) => [e.sorte, e.module, e.fonctionnalite, e.nom].join('/');
export function suivre(e: Element, oui = true) {
  suivis.poser((l) => [...l.filter((x) => cleDeSuivi(x) !== cleDeSuivi(e)), ...(oui ? [e] : [])].slice(-20));
  try { sessionStorage.setItem(CREES, JSON.stringify(suivis.lire())); } catch { /* sans mémoire d'onglet, le fil vaut pour cette page */ }
}
/** Champ ou bouton touché par la dernière saisie : l'application à côté l'entoure un moment (cadre/Volet.tsx). */
export const dernierGeste = creerMagasin<{ champ?: string; transition?: string } | null>(null);
function noterLeGeste(o: any) {
  const transition = typeof o?.transition === 'string' ? o.transition : o?.transition?.id;
  const champ = o?.attribut ?? o?.relation ?? o?.membre;
  dernierGeste.poser(transition ? { transition } : typeof champ === 'string' ? { champ } : null);
}
function noterLesCreations(operations: Operation[], element: Element) {
  for (const o of operations as any[]) {
    if (o.op === 'ajouterEntite') suivre({ sorte: 'entite', module: o.module, nom: o.entite });
    if (o.op === 'ajouterTransition') suivre({ sorte: 'transition', module: o.module, fonctionnalite: o.fonctionnalite, cycle: element.sorte === 'cycle' ? element.nom : 'workflow', nom: o.transition?.id });
  }
}

// ---- Envoi --------------------------------------------------------------------------------------------------------

export type Construite = Operation | { operations: Operation[] } | { erreur: string };
/** Opération toute faite, ou construite au moment de partir sur la fiche que la page tient alors. */
export type AFaire = Construite | ((fiche: Fiche | undefined) => Construite);

export interface Reponse {
  ecrit?: boolean; sansEffet?: boolean; libelle?: string; resumes?: string[]; fiche?: Fiche | null; empreinte?: string; empreinteElement?: string;
  /** Ce qui cite l'élément supprimé et peut partir avec lui. */
  menage?: { operations: Operation[]; lieux: { sorte: string; titre?: string }[]; restent: Anomalie[] };
  touches?: { modules?: string[]; global?: boolean }; projet?: any; introduites?: Anomalie[]; corrigees?: Anomalie[];
  utilisePar?: { texte: string; [autre: string]: any }; horsSurfaces?: { texte: string }; brouillon?: any; [autre: string]: any;
}
/** Refus d'une saisie, avec le champ en cause quand le serveur le nomme. */
export class Refus extends Error {
  constructor(message: string, readonly champ: string | null = null, readonly code: string | null = null) { super(message); }
}

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;

function construire(aFaire: AFaire, element: Element): { operation: Operation; suite: Operation[] | null } {
  const c = typeof aFaire === 'function' ? aFaire(ficheConnue(element)) : aFaire;
  if ('erreur' in c && typeof c.erreur === 'string') throw new Refus(c.erreur);
  const liste = 'operations' in c ? (c as { operations: Operation[] }).operations : [c as Operation];
  return { operation: liste[0], suite: liste.length > 1 ? liste.slice(1) : null };
}

/** Empreinte que garde la saisie : celle de la fiche, ou de la page Besoin, qui n'a pas de fiche. */
const empreinteDe = (element: Element): string | null => (element.sorte === 'besoin'
  ? clientRequetes.getQueryData<any>(['besoin'])?.empreinteElement
  : ficheConnue(element)?.empreinteElement) ?? null;

/**
 * Une saisie faite depuis une liste, un schéma ou une fenêtre garde elle aussi une fiche, lue d'abord si la page ne la
 * montre pas : absente, ou lue avant une écriture, elle ferait croire que l'élément a changé ailleurs. Une fiche à
 * l'écran garde son empreinte, sauf pendant la relecture que cause notre propre saisie : elle est alors attendue.
 */
let relectures = 0;
const aLire = (element: Element) => { const q = clientRequetes.getQueryCache().find({ queryKey: CLES.fiche(element) }); return !q?.state.data || (q.state.isInvalidated && (relectures > 0 || !q.isActive())); };
const lireLaFiche = async (element: Element) => { if (element.sorte !== 'besoin' && aLire(element)) await clientRequetes.fetchQuery(requeteFiche(element)).catch(() => {}); };

const memeLieu = (a: Anomalie, e: Element) => Boolean(a.element) && a.element!.module === e.module && (a.element!.nom === e.nom || a.element!.entite === e.nom);

function direLeResultat(r: Reponse, element: Element): Statut {
  // Une exigence pas encore couverte n'est pas une faute de cette saisie : la page « Besoin » en tient le compte.
  const introduites = (r.introduites ?? []).filter((a) => !a.code?.startsWith('exigence-'));
  const ici = introduites.filter((a) => memeLieu(a, element));
  const ailleurs = introduites.filter((a) => !memeLieu(a, element));
  const textes = ['Enregistré dans le brouillon.'];
  if (r.brouillon?.nouveau) textes.push(`Brouillon « ${r.brouillon.nom} » ouvert.`);
  if (ici.length) textes.push(`À regarder ici : ${ici[0].message}${ici.length > 1 ? ` Et ${pluriel(ici.length - 1, 'autre point', 'autres points')}.` : ''}`);
  if (ailleurs.length) textes.push(`${pluriel(ailleurs.length, 'point d\'attention', 'points d\'attention')} ailleurs.`);
  const corrigees = (r.corrigees ?? []).filter((a) => !a.code?.startsWith('exigence-'));
  if (corrigees.length) textes.push(corrigees.length > 1 ? `${corrigees.length} anomalies sont corrigées.` : 'Une anomalie est corrigée.');
  const liens = [
    ...(ici.length > 1 ? [{ libelle: 'Tout voir', href: '#/anomalies' }] : []),
    ...(ailleurs.length === 1 ? [{ libelle: ailleurs[0].lieu ?? ailleurs[0].message, href: (ailleurs[0].element && adresseDe(ailleurs[0].element)) || '#/anomalies' }] : ailleurs.length ? [{ libelle: 'Voir les anomalies', href: '#/anomalies' }] : []),
  ];
  return { etat: introduites.some((a) => a.gravite === 'erreur') ? 'attention' : 'ecrit', texte: textes.join(' '), liens, annulable: true };
}

/** Range ce qu'une écriture a rendu, puis ne relit que ce qu'elle a touché. */
async function ranger(r: Reponse, element: Element | null) {
  if (element && r.fiche) rangerFiche(element, r.fiche);
  // La page Besoin n'a pas de fiche : son empreinte avance tout de suite, sans quoi la saisie suivante serait refusée.
  if (element?.sorte === 'besoin' && r.empreinteElement) clientRequetes.setQueryData<any>(['besoin'], (b: any) => b && { ...b, empreinteElement: r.empreinteElement });
  if (r.projet) clientRequetes.setQueryData(CLES.projet, r.projet);
  const relire = r.touches && !r.touches.global ? relireModules(r.touches.modules ?? []) : clientRequetes.invalidateQueries({ queryKey: CLES.index });
  const sauf: (readonly unknown[])[] = [CLES.index, CLES.conversation, CLES.propositions, ...(r.projet ? [CLES.projet] : []), ...(element && r.fiche ? [CLES.fiche(element)] : [])];
  relectures += 1;
  try { await Promise.all([relire.catch(() => {}), perimer(sauf)]); } finally { relectures -= 1; }
}

/**
 * Écrit une saisie. Rend la réponse, ou jette un `Refus` que le champ ou le formulaire montre à sa place ; la valeur
 * tapée y reste. `libelle` et `valeur` disent, dans le Studio Web, ce qui est gardé si la main vient d'être reprise.
 */
export function saisir(element: Element, aFaire: AFaire, { libelle = '', valeur = '' } = {}): Promise<Reponse> {
  return enFile(async () => {
    let en: { operation: Operation; suite: Operation[] | null } | null = null;
    await lireLaFiche(element);
    const empreinteElement = empreinteDe(element);
    try {
      en = construire(aFaire, element);
      statut.poser({ etat: 'encours', texte: 'Enregistrement…' });
      const r: Reponse = await ecrire('/api/saisies', { element, empreinteElement, operation: en.operation, ...(en.suite ? { suite: en.suite } : {}) });
      if (r.sansEffet) { statut.poser({ etat: 'info', texte: 'Rien ne change : rien n\'a été enregistré.' }); return r; }
      statut.poser(direLeResultat(r, element));
      noterLeGeste(en.operation);
      noterLesCreations([en.operation, ...(en.suite ?? [])], element);
      // La réponse suffit à redessiner la fiche ; le reste se relit sans retenir la saisie suivante.
      void ranger(r, element);
      return r;
    } catch (e) {
      const api = e instanceof ErreurApi ? e : null;
      const texte = majuscule((e as Error).message);
      if (api?.code === 'element-change' && api.donnees.fiche) {
        rangerFiche(element, api.donnees.fiche);
        statut.poser({ etat: 'refus', texte: 'Non enregistré : cet élément a changé entre-temps. La fiche est à jour et votre saisie est gardée ; validez-la de nouveau si elle convient toujours.' });
      } else statut.poser({ etat: 'refus', texte: `Non enregistré : ${texte}` });
      const w = web.lire();
      if (api?.code === 'main-prise' && en && w) {
        garder({ projet: w.id, personne: w.moi.id, element, empreinteElement, operation: en.operation, suite: en.suite, libelle, valeur });
        await lireContexte().catch(() => {});
      } else if (api?.status === 409) void perimer();
      if (e instanceof Refus) throw e;
      const champ = api?.donnees.champ ? String(api.donnees.champ).split('.').at(-1)! : null;
      throw new Refus(texte, champ, api?.code ?? null);
    }
  });
}

/**
 * « Générer… » : la page envoie ses choix, le serveur compose les opérations et les écrit en une saisie. `empreinte` : la
 * fiche de l'objet sur laquelle ces choix ont été préparés.
 */
export function generer(element: Element, demande: unknown, empreinte: string): Promise<Reponse> {
  return enFile(async () => {
    statut.poser({ etat: 'encours', texte: 'Enregistrement…' });
    try {
      const r: Reponse = await ecrire('/api/objets/generer', { demande, empreinteElement: empreinte });
      statut.poser(r.sansEffet ? { etat: 'info', texte: 'Rien ne change : rien n\'a été enregistré.' } : direLeResultat(r, element));
      if (!r.sansEffet) void ranger(r, element);
      return r;
    } catch (e) {
      const api = e instanceof ErreurApi ? e : null;
      const texte = majuscule((e as Error).message);
      statut.poser({ etat: 'refus', texte: `Non enregistré : ${texte}` });
      if (api?.code === 'main-prise') await lireContexte().catch(() => {}); else if (api?.status === 409) void perimer();
      throw new Refus(texte, api?.donnees.champ ?? null, api?.code ?? null);
    }
  });
}

/** Joue une saisie à blanc : ce qu'elle toucherait, sans rien écrire. */
export function saisirABlanc(element: Element, operation: Operation, cible?: Element, suite?: Operation[] | null): Promise<Reponse> {
  return enFile(async () => {
    await lireLaFiche(element);
    return appeler('POST', '/api/saisies', { element, empreinteElement: empreinteDe(element), operation, ...(suite ? { suite } : {}), aBlanc: true, ...(cible ? { cible } : {}) });
  });
}

/** Construit une fois l'opération d'un geste à confirmer : on confirme celle qui a été jouée à blanc. */
export const figer = (aFaire: AFaire, element: Element) => construire(aFaire, element);

/** Annule la dernière saisie directe du brouillon, ou refait la dernière annulée. */
export function defaire(sens: 'annuler' | 'refaire'): Promise<boolean> {
  return enFile(async () => {
    const pile = await clientRequetes.fetchQuery({ queryKey: CLES.saisies, queryFn: () => appeler('GET', '/api/saisies'), staleTime: 0 });
    const geste = pile?.[sens];
    if (!geste) { statut.poser({ etat: 'info', texte: sens === 'annuler' ? 'Aucune saisie directe à annuler dans ce brouillon.' : 'Aucune saisie à refaire.' }); return false; }
    try {
      const r: Reponse = await ecrire(`/api/saisies/${sens}`, { numero: geste.numero, brouillon: pile.brouillon });
      statut.poser({ etat: 'info', texte: `${sens === 'annuler' ? 'Annulé' : 'Refait'} : ${enClair(String(geste.resume ?? '').split(' ; ')[0]!).replace(/\.$/, '')}.`, annulable: sens === 'refaire' });
      await ranger(r, null);
      return true;
    } catch (e) {
      statut.poser({ etat: 'refus', texte: `${majuscule((e as Error).message)}` });
      void perimer();
      return false;
    }
  });
}

/** Une action de page a échoué : elle le dit en tête du contenu. */
export const direEchec = (titre: string) => (e: unknown) => message.poser({ ton: 'erreur', titre, texte: majuscule((e as Error).message) });
