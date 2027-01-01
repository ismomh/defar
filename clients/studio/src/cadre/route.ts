// Adresse de la page (l'ancre #/…), lue par src/studio/adresses.js.
// Une saisie composée non enregistrée n'est jamais perdue sans question : la navigation la demande d'abord.
import { adresseDe, avecPanneau, avecVue, elementDeLAdresse, panneauDeLAdresse, vueDeLAdresse } from '../../../../src/studio/adresses.js';
import { creerMagasin, useMagasin } from '../magasin';
import type { Element } from '../api/types';

export const PAGES: Record<string, string> = {
  accueil: 'Accueil', besoin: 'Besoin', anomalies: 'Anomalies', assistant: 'Assistant', propositions: 'Propositions', revue: 'Proposition', brouillon: 'Brouillon', relecture: 'Relecture du brouillon', versions: 'Versions publiées', publier: 'Publier', membres: 'Membres', bon: 'Bon de livraison', livrees: 'Mise en service', effet: 'Effet sur les données', dossier: 'Dossier de l\'application', nouvelle: 'Saisir une proposition', inconnue: 'Page introuvable',
  objets: 'Objets gérés', regles: 'Fonctionnalités', cycles: 'Cycles de vie', ecrans: 'Écrans', droits: 'Droits', automatismes: 'Automatismes', documents: 'Documents', reprises: 'Reprises de données', structures: 'Structures', parametres: 'Paramètres', application: 'Application', essai: 'Jeu d\'essai', scenarios: 'Scénarios',
};
const VUES_MODELE = ['objets', 'cycles', 'ecrans', 'droits', 'automatismes', 'parametres', 'documents', 'reprises', 'structures', 'regles', 'application', 'essai', 'scenarios'];
const SIMPLES: Record<string, string> = { '/': 'accueil', '/propositions': 'propositions', '/nouvelle': 'nouvelle', '/assistant': 'assistant', '/brouillon': 'brouillon', '/brouillon/revue': 'relecture', '/livrees': 'livrees', '/livrees/effet': 'effet', '/dossier': 'dossier', '/besoin': 'besoin', '/bon': 'bon', '/publier': 'publier', '/versions': 'versions', '/membres': 'membres', '/anomalies': 'anomalies' };

export interface Route {
  adresse: string;
  vue: string;
  /** Proposition ouverte (#/propositions/p3). */
  id?: string;
  /** Élément dont la fiche est ouverte ; un attribut ou une transition s'ouvre dans le panneau de sa fiche. */
  element: Element | null;
  panneau: Element | null;
  schema: boolean;
  creation?: { module: string; fonctionnalite: string };
  /** L'adresse ne désigne rien. */
  invalide?: boolean;
  requete: URLSearchParams;
}

/** L'élément dont la fiche montre celui-ci, quand il n'a pas la sienne. */
export function parentDe(e: Element): Element | null {
  if (e.sorte === 'membre') return { sorte: 'entite', module: e.module, nom: e.entite };
  if (e.sorte === 'acces') return { sorte: 'role', module: e.module, nom: e.role };
  if (e.sorte === 'ouverture') return { sorte: 'roleApplicatif', nom: e.role };
  if (['transition', 'etat', 'circuit', 'etape'].includes(e.sorte)) return { sorte: 'cycle', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.cycle };
  return null;
}

export function lireRoute(ancre: string): Route {
  const adresse = ancre || '#/';
  const [chemin, q = ''] = adresse.slice(1).split('?');
  const requete = new URLSearchParams(q);
  const commun = { adresse, element: null, panneau: panneauDeLAdresse(adresse) as Element | null, schema: vueDeLAdresse(adresse) === 'schema', requete };
  const p = /^\/propositions\/(p\d+)$/.exec(chemin);
  if (p) return { ...commun, vue: 'revue', id: p[1] };
  const m = /^\/modele\/([a-z]+)(\/.+)?$/.exec(chemin.replace(/\/$/, ''));
  if (m && VUES_MODELE.includes(m[1])) {
    const vue = m[1];
    const c = /^([^/&]+)\/([^/&]+)$/.exec(requete.get('nouveau') ?? '');
    if (c && !m[2]) return { ...commun, vue, creation: { module: c[1], fonctionnalite: c[2] } };
    const element = elementDeLAdresse(adresse) as Element | null;
    if (!element) return { ...commun, vue, invalide: Boolean(m[2]) };
    const parent = parentDe(element);
    return parent ? { ...commun, vue, element: parent, panneau: commun.panneau ?? element } : { ...commun, vue, element };
  }
  return { ...commun, vue: SIMPLES[chemin || '/'] ?? 'inconnue' };
}

export const route = creerMagasin<Route>(lireRoute(location.hash));
export const useRoute = () => useMagasin(route);

// ---- Saisies non enregistrées ------------------------------------------------------------------------------------
/** Formulaires modifiés et non enregistrés : une clé par formulaire, ce qu'on perdrait. */
const enCours = new Map<string, string>();
export function noterEnCours(cle: string, quoi: string | null) { if (quoi) enCours.set(cle, quoi); else enCours.delete(cle); }
export const saisiesEnCours = () => [...enCours.values()];
/** Question posée avant de quitter une saisie (cadre/Confirmation.tsx). */
export const question = creerMagasin<{ quoi: string[]; vers: string } | null>(null);
export function abandonner() {
  const q = question.lire();
  question.poser(null);
  enCours.clear();
  if (q) location.hash = q.vers;
}

/** Va à une adresse. `remplacer` : sans nouvelle entrée dans l'historique. */
export function aller(adresse: string, { remplacer = false } = {}) {
  if (adresse === location.hash) return;
  if (remplacer) { history.replaceState(history.state, '', adresse); surChangement(); } else location.hash = adresse;
}

/** Ce qu'on compose en pleine page : le quitter, même pour la fiche du même élément, perdrait la saisie. */
const composee = (r: Route) => (r.requete.get('vue') === 'composer' ? r.requete.toString() : null);

let connue = location.hash;
function surChangement() {
  const vers = location.hash;
  const suivante = lireRoute(vers);
  const ici = route.lire();
  const memeFiche = suivante.vue === ici.vue && JSON.stringify(suivante.element) === JSON.stringify(ici.element) && JSON.stringify(suivante.panneau) === JSON.stringify(ici.panneau)
    && composee(suivante) === composee(ici);
  if (enCours.size && !memeFiche) {
    history.replaceState(history.state, '', connue || '#/');
    question.poser({ quoi: saisiesEnCours(), vers });
    return;
  }
  connue = vers;
  route.poser(suivante);
}
addEventListener('hashchange', surChangement);
addEventListener('beforeunload', (e) => { if (enCours.size) e.preventDefault(); });

// ---- Panneau de détail -------------------------------------------------------------------------------------------
/** Endroits d'où l'on est venu dans le panneau (« Retour »), et ce qui avait le focus avant son ouverture. */
const pile: string[] = [];
let origine: { element: HTMLElement; cle: string | null } | null = null;
export const profondeurPanneau = () => pile.length;

/** Ouvre un élément dans le panneau de la page, ou y ajoute une étape s'il est déjà ouvert. */
export function ouvrirPanneau(e: Element) {
  const ici = route.lire();
  // Un attribut ou une transition de la fiche ouverte a sa propre adresse.
  const parent = parentDe(e);
  const deLaPage = parent && ici.element && adresseDe(parent) === adresseDe(ici.element);
  const vers = deLaPage ? avecVue(adresseDe(e), ici.schema ? 'schema' : null) : avecPanneau(adresseDePage(ici), e);
  if (vers === location.hash) return;
  if (ici.panneau) pile.push(location.hash);
  else {
    const a = document.activeElement as HTMLElement | null;
    origine = a && a !== document.body ? { element: a, cle: a.dataset.origine ?? a.getAttribute('href') } : null;
  }
  aller(vers);
}
export function fermerPanneau() {
  pile.length = 0;
  aller(adresseDePage(route.lire()));
  // Le focus revient d'où l'on venait, même si la liste a été redessinée entre-temps.
  const o = origine;
  origine = null;
  requestAnimationFrame(() => {
    const cible = o && (o.element.isConnected ? o.element : o.cle ? document.querySelector<HTMLElement>(`[data-origine="${CSS.escape(o.cle)}"], a[href="${CSS.escape(o.cle)}"]`) : null);
    (cible ?? document.querySelector<HTMLElement>('main h1, main h2'))?.focus();
  });
}
export function retourPanneau() { const vers = pile.pop(); if (vers) aller(vers); else fermerPanneau(); }
export function viderLaPile() { pile.length = 0; }

/** Adresse de la page sans son panneau, qu'il soit porté par ?panneau= ou par l'adresse d'un attribut. */
export function adresseDePage(r: Route): string {
  const sans = avecPanneau(r.adresse, null) as string;
  const e = elementDeLAdresse(sans) as Element | null;
  const parent = e && parentDe(e);
  if (!parent) return sans;
  const q = new URLSearchParams(sans.split('?')[1] ?? '');
  for (const k of ['membre', 'etat', 'circuit', 'etape', 'objet', 'ouvre']) q.delete(k);
  const reste = q.toString();
  return `${adresseDe(parent)}${reste ? `?${reste}` : ''}`;
}
