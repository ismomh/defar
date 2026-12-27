// Studio, client : chargement de l'état de la vue courante et dessin de la page, par zone (barre du haut, menu,
// contenu) : une zone n'est redessinée que si ce qu'elle montre a changé, si bien qu'un événement du flux qui ne
// touche pas la vue garde ses détails dépliés, sa position et le focus.
import * as S from '../interface.js';
import { appeler } from './api.js';
import { amenerEnHaut, silhouette } from './commun.js';
import { PAGES, conteneursDesZones, gabarit, nommerReperes, zones } from './cadre.js';
import { VUES_MODELE, etat, racine, route } from './etat.js';
import { demarrerHorloge, majConversation, saisieEnCours } from './flux.js';
import { ficheAJour, ficheDe, lireFiches } from './modele.js';
import { vueMembres } from './membres.js';
import { lireLaPage, vuePublier, vueVersions } from './publication.js';
import { vueAccueil } from './vue-accueil.js';
import { vueAnomalies } from './vue-anomalies.js';
import { vueAssistant } from './vue-assistant.js';
import { chargerEssaiTraitement, fichesAutomatismes, vueAutomatismes } from './vue-automatismes.js';
import { vueBesoin } from './vue-besoin.js';
import { vueBon } from './vue-bon.js';
import { vueBrouillon } from './vue-brouillon.js';
import { fichesCycles, vueCycles } from './vue-cycles.js';
import { fichesDroitsALire, vueDroits } from './vue-droits.js';
import { chargerApercuModele, fichesEcrans, vueEcrans } from './vue-ecrans.js';
import { poserLePlan } from './surfaces-ecrans.js';
import { remettreLesSaisies } from './saisie.js';
import { chargerCreation } from './vue-creation-ecran.js';
import { fichesObjets, vueObjets } from './vue-objets.js';
import { fichesParametres, vueParametres } from './vue-parametres.js';
import { chargerApercuDocument, fichesDocuments, vueDocuments } from './vue-documents.js';
import { chargerEssaiReprise, fichesReprises, vueReprises } from './vue-reprises.js';
import { vuePropositions } from './vue-propositions.js';
import { fichesRegles, vueRegles } from './vue-regles.js';
import { chargerApercu, chargerRejeu, lireVues, vueRevue } from './vue-revue.js';
import { vueRelecture } from './vue-relecture.js';
import { vueNouvelle } from './vue-saisie.js';
import { chargerVocabulaire } from './surfaces-scenarios.js';
import { chargerScenarios, fichesScenarios, vueScenarios } from './vue-scenarios.js';
import { vueStructures } from './vue-structures.js';
import { effetDeLaVue } from './effet-donnees.js';
import { vueEffet, vueLivrees } from './vue-versions.js';
// Après les autres vues : leurs surfaces s'inscrivent dans saisie.js (derivations, constructeurs), qui doit être évalué.
import { fichesApplication, vueApplication } from './vue-application.js';
import { fichesEssai, vueEssai } from './vue-essai.js';

// ---- Dessin par zone ------------------------------------------------------------------------------

const VUES = {
  accueil: vueAccueil, anomalies: vueAnomalies, propositions: vuePropositions, revue: vueRevue, nouvelle: vueNouvelle, assistant: vueAssistant, brouillon: vueBrouillon, relecture: vueRelecture, livrees: vueLivrees, effet: vueEffet, besoin: vueBesoin, bon: vueBon, publier: vuePublier, versions: vueVersions, membres: vueMembres,
  objets: vueObjets, cycles: vueCycles, ecrans: vueEcrans, droits: vueDroits, automatismes: vueAutomatismes, parametres: vueParametres, documents: vueDocuments, reprises: vueReprises, structures: vueStructures, regles: vueRegles, application: vueApplication, essai: vueEssai, scenarios: vueScenarios,
};
/** Fiches que lit chaque vue du groupe « Modèle » pour la route donnée (l'élément ouvert, ou le résumé d'un module). */
const FICHES = { objets: fichesObjets, cycles: fichesCycles, ecrans: fichesEcrans, droits: fichesDroitsALire, automatismes: fichesAutomatismes, parametres: fichesParametres, documents: fichesDocuments, reprises: fichesReprises, structures: () => [], regles: fichesRegles, application: fichesApplication, essai: fichesEssai, scenarios: fichesScenarios };
/**
 * Fiches que lit la vue de la route ; plus, quand un formulaire de création de règle est ouvert près d'un champ de
 * condition (etat.panneauRegle, chantier 13, étape 8), la fiche de la fonctionnalité qui porte ses choix.
 */
export const fichesDeLaRoute = (r) => {
  const fiches = FICHES[r.vue] ? FICHES[r.vue](r) : [];
  const p = etat.panneauRegle;
  return p?.fonctionnalite ? [...fiches, { sorte: 'fonctionnalite', module: p.module, nom: p.fonctionnalite }] : fiches;
};

// ---- Ce qui peut se dessiner sans attendre le serveur ------------------------------------------------
// Un changement de page se voit aussitôt : la page entière si le navigateur a déjà de quoi la dessiner (elle est relue
// ensuite, et redessinée si elle a changé), sinon le menu et la barre, puis, passé DELAI, la silhouette du contenu.

export const DELAI = 120; // ms avant la silhouette : une réponse rapide remplace la page d'avant sans clignoter
let chargee = null; // adresse dont l'état a été chargé en dernier
const majLues = new WeakSet(); // effets d'une mise à jour lus par un chargement, et non rendus par une action
let attendue = null; // adresse dont l'attente dépasse DELAI
const lues = new Map(); // lecture propre à une page (besoin, bon…) → état du modèle sur lequel elle a été faite

const cleDe = (r) => JSON.stringify(r);
const etatDuModele = (projet = etat.projet) => `${projet?.empreinte}|${projet?.brouillon?.id ?? ''}`;
const lectureDesAnomalies = (r) => `anomalies?${new URLSearchParams(Object.entries(r.filtres).filter(([, v]) => v))}`;

/** Vrai si tout ce que montre la page de la route est déjà lu, sur l'état du modèle connu du navigateur. */
function dessinable(r) {
  if (chargee === cleDe(r)) return true;
  if (r.creation || ['nouvelAutomatisme', 'explication'].includes(r.element?.sorte)) return false;
  if (['revue', 'relecture', 'livrees', 'effet'].includes(r.vue)) return false;
  const lue = (nom) => lues.get(nom) === etatDuModele();
  if (r.vue === 'anomalies') return lue(lectureDesAnomalies(r));
  if (['besoin', 'bon', 'brouillon'].includes(r.vue)) return lue(r.vue);
  if (r.vue === 'assistant') return Boolean(etat.moteur);
  if (r.vue === 'structures' && etat.structures?.empreinte !== etat.index?.empreinte) return false;
  if (r.vue === 'scenarios' && (!lue('scenarios') || (r.element?.sorte === 'scenario' && etat.passage?.pour !== `${r.element.module}:${r.element.nom}`))) return false;
  return fichesDeLaRoute(r).every((f) => ficheAJour(f, etat.index?.empreinte));
}

/** Contenu montré quand l'attente se prolonge : la colonne d'une vue « Modèle », tirée de l'index, ou une silhouette. */
function contenuEnAttente(r) {
  const colonne = FICHES[r.vue] && !r.creation && !['nouvelAutomatisme', 'explication'].includes(r.element?.sorte)
    && !(r.vue === 'essai' && !ficheDe({ sorte: 'jeuEssai' })) && !(r.vue === 'scenarios' && !etat.scenarios);
  if (colonne) return VUES[r.vue]();
  return `<div class="studio-page" data-page-en-attente><header class="studio-entete"><div><h1>${PAGES[r.vue] ?? `Proposition ${r.id}`}</h1></div></header>${silhouette('Chargement…')}</div>`;
}

/** Une autre question ou un autre filtre de la même page : son contenu reste en place jusqu'à la réponse. */
const memePage = (r) => (r.vue === 'anomalies' && dessinees?.vue === 'anomalies') || (r.element?.sorte === 'explication' && dessinees?.route === CLE_EXPLICATION);
const CLE_EXPLICATION = JSON.stringify({ vue: 'droits', element: 'explication' });

/** Lit d'avance les fiches de la page d'un lien (survolé, touché, atteint au clavier). */
export function preparer(ancre) {
  if (!etat.index || !etat.projet) return;
  const r = route(ancre);
  if (FICHES[r.vue]) lireFiches(FICHES[r.vue](r), etat.index.empreinte);
}

/** Changement d'adresse : montre aussitôt ce qui peut l'être, puis charge la page. */
export async function naviguer({ garderMessage = false } = {}) {
  const r = route();
  let attente = null;
  let entiere = false;
  if (etat.projet && dessinees && racine.contains(dessinees.cadre)) {
    if (!garderMessage) etat.message = null;
    entiere = dessinable(r);
    dessiner();
    if (entiere) chargerApercuModele();
    else attente = setTimeout(() => { if (cleDe(route()) === cleDe(r)) { attendue = cleDe(r); dessiner(); } }, DELAI);
  }
  // Page déjà entière : si l'on y a commencé une saisie, son redessin attend qu'elle soit finie.
  try { await charger({ garderMessage: garderMessage || entiere, differer: entiere && saisieDansLeContenu }); } finally { clearTimeout(attente); }
}
const saisieDansLeContenu = () => saisieEnCours() && Boolean(conteneursDesZones()?.contenu.contains(document.activeElement));

// Zones dessinées : texte de chacune et cadre où elles sont (null avant le premier dessin, ou si la page a perdu
// son cadre : erreur affichée à la place).
let dessinees = null; // { cadre, barre, menu, contenu, route, vue }
// <details> du contenu tels que le dessin les a rendus (ouverts ou non) : ce que l'analyste en a changé depuis est
// rendu au contenu redessiné (même résumé, même élément porteur), comme le reste de ce qu'il a sous les yeux.
let detailsDessines = new WeakMap();

/** Clé d'un <details> : l'élément porteur le plus proche (son premier attribut data-*), le résumé, le rang. */
function clesDesDetails(conteneur) {
  const vus = new Map();
  return [...conteneur.querySelectorAll('details')].map((d) => {
    const porteur = d.parentElement?.closest('*:is([data-modele-entite], [data-modele-cycle], [data-modele-automatisme], [data-modele-droits], [data-ligne], [data-hypothese-ligne], [data-exigence], [data-reserve], [data-groupe-reserves], [data-apercu-ecran], [data-vue-ecran], [data-vue-droits], section, wf-card)');
    const attribut = porteur ? [...porteur.attributes].find((a) => a.name.startsWith('data-')) : null;
    const base = `${porteur ? `${porteur.localName}[${attribut ? `${attribut.name}=${attribut.value}` : ''}]` : ''}|${d.querySelector(':scope > summary')?.textContent.trim() ?? ''}`;
    const rang = vus.get(base) ?? 0;
    vus.set(base, rang + 1);
    return { d, cle: `${base}|${rang}` };
  });
}
/**
 * Clé stable de l'élément qui a le focus, pour le retrouver dans une zone redessinée : son lien (href), son action
 * (data-action et l'élément qu'elle vise), un attribut data-* qui le nomme, ou le texte de son résumé avec son rang ;
 * null si rien ne le désigne sans ambiguïté.
 */
function cleDuFocus(el, conteneur) {
  if (!el || el === document.body || !conteneur.contains(el)) return null;
  const tous = (sel) => [...conteneur.querySelectorAll(sel)];
  const rang = (sel) => ({ sel, rang: tous(sel).indexOf(el) });
  const attr = (n) => el.getAttribute(n);
  if (el.hasAttribute('data-titre-fiche')) return rang('[data-titre-fiche]');
  if (el.localName === 'a' && attr('href')) return rang(`a[href="${CSS.escape(attr('href'))}"]`);
  if (attr('data-action')) return rang(`[data-action="${CSS.escape(attr('data-action'))}"]${['data-element', 'data-module', 'data-panneau', 'data-position', 'data-membre'].map((n) => (attr(n) ? `[${n}="${CSS.escape(attr(n))}"]` : '')).join('')}`);
  if (el.localName === 'summary') {
    const texte = el.textContent.trim();
    return { sel: 'summary', texte, rang: tous('summary').filter((s) => s.textContent.trim() === texte).indexOf(el) };
  }
  // Un champ de wf (wf-input, wf-select) : son hôte porte le data-* qui le nomme.
  // Un champ d'une surface de saisie (chantier 13) : sa clé (data-cle-champ), ou le champ de recherche d'une liste.
  const hote = el.closest('[data-cle-champ], [data-chercher-choix], [data-recherche], [data-filtre-colonne], [data-persona], [data-persona-modele], [data-personne-structures], [data-filtre-anomalies], [data-reserve-lue], [data-signataire], [data-explication-choix]');
  if (hote && conteneur.contains(hote)) {
    const a = [...hote.attributes].find((x) => x.name.startsWith('data-'));
    return { sel: `[${a.name}${a.value ? `="${CSS.escape(a.value)}"` : ''}] ${el.localName}`, rang: tous(`[${a.name}${a.value ? `="${CSS.escape(a.value)}"` : ''}] ${el.localName}`).indexOf(el) };
  }
  return null;
}
/** Rend le focus à l'élément de même clé dans la zone redessinée ; sinon au titre de la fiche, s'il y en a un. */
function rendreLeFocus(cle, conteneur) {
  let cible = null;
  if (cle) {
    const candidats = [...conteneur.querySelectorAll(cle.sel)].filter((x) => cle.texte === undefined || x.textContent.trim() === cle.texte);
    cible = candidats[cle.rang] ?? candidats[0] ?? null;
  }
  cible ??= conteneur.querySelector('[data-modele-detail] [data-titre-fiche]');
  cible?.focus({ preventScroll: true });
}

/**
 * Une vue a mis à jour une partie de son contenu sur place (aperçu, vues métier, conversation, sélection…) : le
 * contenu dessiné ne correspond plus à son texte, et le prochain dessin le remplace même si son texte n'a pas changé.
 */
export function contenuPerime() {
  if (dessinees) dessinees.contenu = null;
}
function noterDetails(conteneur) {
  detailsDessines = new WeakMap();
  for (const d of conteneur.querySelectorAll('details')) detailsDessines.set(d, d.open);
}
/** Dépliés ou repliés par l'analyste depuis le dernier dessin : clé → ouvert. */
function detailsChanges(conteneur) {
  return new Map(clesDesDetails(conteneur).filter(({ d }) => detailsDessines.has(d) && detailsDessines.get(d) !== d.open).map(({ d, cle }) => [cle, d.open]));
}

/**
 * Dessine la page. Premier dessin (ou page sans cadre) : tout le gabarit. Ensuite, par zone : la barre du haut,
 * le menu et le contenu ne sont remplacés que si leur texte a changé (ou si la vue a mis à jour son contenu sur
 * place, contenuPerime). Un contenu redessiné sur la même adresse garde ce que l'analyste a déplié ou replié, la
 * position de défilement de la colonne des lignes et celle du détail ; dans une même vue du groupe « Modèle », la
 * colonne d'objet garde sa position d'un élément à l'autre. La position de la page reste, la page gardant sa hauteur.
 */
/** Ligne de l'élément ouvert : amenée dans le cadre de la colonne d'objet si elle n'y est pas (sans faire défiler la page). */
function montrerLigneActive() {
  const corps = racine.querySelector('.studio-colonne-objets .studio-revue-corps');
  const ligne = corps?.querySelector('a.est-actif');
  if (!ligne) return;
  const c = corps.getBoundingClientRect();
  const l = ligne.getBoundingClientRect();
  if (l.top < c.top || l.bottom > c.bottom) corps.scrollTop += l.top - c.top - Math.max(0, (c.height - l.height) / 3);
}

const titreDeLaPage = (r) => `${PAGES[r.vue] ?? `Proposition ${r.id}`} · Studio defar · ${etat.projet.app.label ?? ''}`;

/** La barre et le menu de l'adresse ouverte, sans toucher au contenu. */
function dessinerLeCadre(r) {
  const conteneurs = conteneursDesZones();
  const z = zones(r, '');
  for (const zone of ['barre', 'menu']) {
    if (z[zone] === dessinees[zone]) continue;
    const cle = cleDuFocus(document.activeElement, conteneurs[zone]);
    conteneurs[zone].innerHTML = z[zone];
    dessinees[zone] = z[zone];
    if (cle) rendreLeFocus(cle, conteneurs[zone]);
  }
  document.title = titreDeLaPage(r);
  nommerReperes();
  requestAnimationFrame(nommerReperes);
}

/** `cadreSeul` : la barre et le menu seulement ; le contenu attend la fin de la saisie en cours (flux.js). */
export function dessiner({ cadreSeul = false } = {}) {
  if (!etat.projet) return;
  const r = route();
  etat.aRedessiner = cadreSeul;
  const entiere = dessinable(r);
  const cadre = dessinees && racine.contains(dessinees.cadre);
  // Page pas encore lue : le menu et la barre suivent l'adresse, le contenu d'avant reste jusqu'à la silhouette.
  if (!entiere && cadre && (memePage(r) || attendue !== cleDe(r))) { dessinerLeCadre(r); return; }
  const z = zones(r, entiere ? VUES[r.vue]() : contenuEnAttente(r));
  // Une autre question d'« Expliquer un droit » est la même vue : le focus reste sur la liste où l'on choisit.
  const cleRoute = r.element?.sorte === 'explication' ? CLE_EXPLICATION : cleDe(r);
  const conteneurs = dessinees && racine.contains(dessinees.cadre) ? conteneursDesZones() : null;
  if (!conteneurs) {
    racine.innerHTML = gabarit(r, z.contenu);
    const c = conteneursDesZones();
    dessinees = c ? { cadre: c.contenu.parentElement, ...z, route: cleRoute, vue: r.vue } : null;
    if (c) { noterDetails(c.contenu); montrerLigneActive(); }
  } else {
    // Le focus clavier est gardé à travers un redessin (événement du flux qui touche la vue) : l'élément qui l'avait
    // est retrouvé par sa clé dans la zone remplacée (docs/conception-studio-echelle.md, section 6).
    const actif = document.activeElement;
    const remplacer = (zone, html) => {
      const avait = actif && actif !== document.body && conteneurs[zone].contains(actif);
      const cle = avait ? cleDuFocus(actif, conteneurs[zone]) : null;
      conteneurs[zone].innerHTML = html;
      return avait ? () => rendreLeFocus(cle, conteneurs[zone]) : null;
    };
    const aRendre = [];
    if (z.barre !== dessinees.barre) aRendre.push(remplacer('barre', z.barre));
    if (z.menu !== dessinees.menu) aRendre.push(remplacer('menu', z.menu));
    if (cadreSeul) z.contenu = dessinees.contenu;
    if (z.contenu !== dessinees.contenu) {
      const memeVue = dessinees.route === cleRoute;
      const memeColonne = memeVue || (VUES_MODELE.includes(r.vue) && dessinees.vue === r.vue);
      const changes = memeVue ? detailsChanges(conteneurs.contenu) : new Map();
      const colonne = memeColonne ? conteneurs.contenu.querySelector('.studio-revue-corps')?.scrollTop ?? 0 : 0;
      const detail = memeVue ? conteneurs.contenu.querySelector('.studio-fiche-modele')?.scrollTop ?? 0 : 0;
      // Sur une autre adresse, le focus suit la navigation (titre de la fiche) : on ne le rend que sur la même.
      const rendre = remplacer('contenu', z.contenu);
      if (memeVue && rendre) aRendre.push(rendre);
      for (const { d, cle } of clesDesDetails(conteneurs.contenu)) if (changes.has(cle)) d.open = changes.get(cle);
      if (colonne) { const c = conteneurs.contenu.querySelector('.studio-revue-corps'); if (c) c.scrollTop = colonne; }
      if (detail) { const c = conteneurs.contenu.querySelector('.studio-fiche-modele'); if (c) c.scrollTop = detail; }
      noterDetails(conteneurs.contenu);
      if (!memeVue) montrerLigneActive();
    }
    // Après les détails rendus (un résumé dans un <details> refermé ne prend pas le focus) ; wf peut encore
    // compléter ses composants (champs de wf-input) : on réessaie à l'image suivante si le focus est perdu.
    const rendreTout = () => { for (const f of aRendre) f?.(); };
    rendreTout();
    if (aRendre.some(Boolean)) requestAnimationFrame(() => { if (document.activeElement === document.body) rendreTout(); });
    Object.assign(dessinees, z, { route: cleRoute, vue: r.vue });
  }
  conteneursDesZones()?.contenu.toggleAttribute('data-en-attente', !entiere);
  remettreLesSaisies();
  if (r.vue === 'ecrans') poserLePlan();
  document.title = titreDeLaPage(r);
  nommerReperes();
  requestAnimationFrame(nommerReperes);
  demarrerHorloge();
  // Élément choisi dans la colonne d'objet ou par la recherche : le focus va au titre de sa fiche (sur un écran
  // étroit, la fiche est sous la colonne : elle vient dans la vue).
  if (etat.focusFiche && VUES_MODELE.includes(r.vue)) {
    const titre = document.querySelector('[data-modele-detail] [data-titre-fiche]');
    if (titre) {
      etat.focusFiche = false;
      titre.focus({ preventScroll: true });
      // L'aperçu d'un écran arrive après : le défilement est refait quand il est là (la page n'est pas encore assez haute).
      if (matchMedia('(max-width: 900px)').matches) { amenerEnHaut(titre); if (r.vue === 'ecrans') etat.amenerEcran = true; }
    }
  }
  // Arrivée par « Proposer un changement » : le focus va dans la demande, la cible est déjà posée.
  if (etat.focusDemande && r.vue === 'assistant') {
    etat.focusDemande = false;
    document.querySelector('wf-input[data-conv="demande"] textarea')?.focus();
  }
}

/**
 * Index partiel (GET /api/modele/index?modules=…) recousu à l'index gardé : les modules relus remplacent les leurs,
 * dans l'ordre de l'index complet du serveur ; le reste (rôles applicatifs, entités du catalogue, empreinte) vient
 * du morceau.
 */
function recoudre(index, morceau) {
  const relus = new Map(morceau.modules.map((m) => [m.nom, m]));
  const gardes = new Map(index.modules.map((m) => [m.nom, m]));
  const ordre = morceau.ordre ?? index.modules.map((m) => m.nom);
  if (ordre.some((n) => !relus.has(n) && !gardes.has(n))) return index; // un module inconnu : l'index sera relu entier
  const { partiel, ordre: _o, modules: _m, ...reste } = morceau;
  return { ...index, ...reste, modules: ordre.map((n) => relus.get(n) ?? gardes.get(n)) };
}

/**
 * Charge l'état de la vue courante et redessine. Avec `siChange` (événement du flux, interrogation de
 * repli), la page n'est redessinée que si ce qu'elle montre a changé, et pas pendant une saisie : elle le
 * sera quand le champ perd le focus (la saisie et la position dans la page sont ainsi gardées).
 */
export async function charger({ garderMessage = false, siChange = false, differer = false, touches = null, empreinte = null, projet: projetRendu = null } = {}) {
  const r = route();
  const cle = cleDe(r);
  const majAvant = etat.miseAJour;
  // Lectures propres à la page, demandées en même temps que l'état du projet : une page s'ouvre en un aller-retour, et
  // non en deux ou trois à la suite. Leur échec se dit là où elles sont attendues.
  const lire = (adresse) => { const p = appeler('GET', adresse); p.catch(() => {}); return p; };
  const avance = {
    fiches: etat.index ? lireFiches(fichesDeLaRoute(r), etat.index.empreinte) : null,
    anomalies: r.vue === 'anomalies' ? lire(`/api/${lectureDesAnomalies(r).replace(/\?$/, '')}`) : null,
    structures: r.vue === 'structures' && etat.index && etat.structures?.empreinte !== etat.index.empreinte ? lire('/api/modele/structures') : null,
    proposition: r.vue === 'revue' ? lire(`/api/propositions/${r.id}`).catch(() => null) : null,
    explication: r.element?.sorte === 'explication' ? lire(`/api/modele/explication?${location.hash.split('?')[1] ?? ''}`) : null,
    moteur: r.vue === 'assistant' && !etat.moteur ? lire('/api/moteur').catch(() => null) : null,
    miseAJour: ['livrees', 'effet'].includes(r.vue) ? effetDeLaVue(r, false) : null,
    page: ['besoin', 'bon', 'brouillon'].includes(r.vue) ? lire(`/api/${r.vue}`) : null,
    scenarios: r.vue === 'scenarios' && !r.creation && etat.index ? chargerScenarios(r) : null,
  };
  avance.miseAJour?.catch(() => {});
  avance.scenarios?.catch(() => {});
  // Après une saisie de cette page (décision 16 du chantier 13) : l'index n'est relu que pour les modules touchés, en
  // même temps que le reste, puis recousu à l'index gardé ; un fichier hors des modules (app.json) le fait relire entier.
  const partiel = touches && !touches.global && touches.modules?.length && etat.index && !etat.index.partiel
    ? appeler('GET', `/api/modele/index?modules=${encodeURIComponent(touches.modules.join(','))}`) : null;
  // Une saisie ne change ni la conversation ni la liste des propositions (leur flux le dirait) : elles ne sont pas relues.
  const apresSaisie = Boolean(touches) && etat.propositions && etat.conversation !== undefined;
  const [reduit, propositions, conversation, morceau] = await Promise.all([
    // L'état réduit du projet rendu par la saisie (même forme que GET /api/projet) : la page n'a pas à le relire.
    projetRendu && apresSaisie ? projetRendu : appeler('GET', '/api/projet'),
    apresSaisie ? etat.propositions : appeler('GET', '/api/propositions'),
    apresSaisie ? { conversation: etat.conversation } : appeler('GET', '/api/conversation'),
    partiel,
  ]);
  if (morceau && morceau.empreinte === reduit.empreinte && (empreinte === null || morceau.empreinte === empreinte)) etat.index = recoudre(etat.index, morceau);
  // Résumé réduit (compteurs et état) : les listes viennent de l'index du modèle, relu seulement quand l'empreinte
  // de l'espace change ; les anomalies de leur route, dans leur vue (docs/conception-studio-echelle.md, section 6).
  const index = etat.index && etat.index.empreinte === reduit.empreinte && etat.index.cible === reduit.cible ? etat.index : await appeler('GET', '/api/modele/index');
  // Anomalies de la vue, filtrées par le serveur (filtres gardés dans l'adresse).
  if (r.vue === 'anomalies') {
    const anomalies = await avance.anomalies;
    if (cleDe(route()) !== cle) return;
    etat.anomalies = anomalies;
    for (const nom of lues.keys()) if (nom.startsWith('anomalies')) lues.delete(nom); // une seule liste est gardée
  }
  const projet = { ...reduit, modules: S.modulesDuModele(index), nombreDeScenarios: index.scenarios ?? 0, rolesApplicatifs: (index.rolesApplicatifs ?? []).map((x) => ({ nom: x.nom, label: x.label })), validation: { ...reduit.validation, anomalies: r.vue === 'anomalies' ? etat.anomalies.anomalies : [] } };
  etat.index = index;
  // Fiches de la vue du groupe « Modèle » (l'élément ouvert, ou le résumé d'un module) : relues seulement si
  // l'empreinte de l'espace a changé, et alors par leur empreinte (304 si ce qu'elles montrent n'a pas changé).
  const fiches = fichesDeLaRoute(r);
  await avance.fiches;
  if (fiches.length) await lireFiches(fiches, index.empreinte);
  // Vue « Structures » : l'arbre du jeu d'essai, relu seulement quand l'empreinte de l'espace change.
  if (r.vue === 'structures' && etat.structures?.empreinte !== index.empreinte) etat.structures = await (avance.structures ?? appeler('GET', '/api/modele/structures'));
  if (r.vue === 'scenarios') {
    await (avance.scenarios ?? chargerScenarios(r));
    await chargerVocabulaire(r); // sans effet si le modèle n'a pas changé depuis
  }
  // « Expliquer un droit » : la question est dans l'adresse, la réponse se recalcule sur l'état courant.
  if (r.element?.sorte === 'nouvelAutomatisme') etat.creationAutomatisme = await appeler('GET', `/api/automatismes/creation?${new URLSearchParams(r.element.module ? { module: r.element.module } : {})}`);
  if (r.element?.sorte === 'explication') {
    const explication = await avance.explication;
    if (cleDe(route()) !== cle) return;
    etat.explication = explication;
  }
  let proposition = null;
  let vues = null;
  let vuesCle = null;
  const avant = etat.proposition?.id;
  const avantStatut = etat.proposition?.statut;
  if (r.vue === 'revue') {
    proposition = await avance.proposition;
    // Nouvelle proposition affichée, ou proposition qui repasse « en attente » sous les yeux de l'analyste
    // (retour en arrière dans le brouillon fait ailleurs) : aucun choix
    // n'est fait d'avance.
    if (proposition && (avant !== proposition.id || (proposition.statut === 'en attente' && avantStatut !== 'en attente'))) {
      Object.assign(etat, { decisions: {}, entraines: [], rejeu: null, rejeuCle: null, effets: null });
      etat.persona = null;
      etat.personasRevue = [];
      etat.indirectsOuverts = { groupes: [], ecrans: [] };
      etat.apercu = null;
      etat.apercuCle = null;
      delete etat.onglets.revue;
    }
    if (proposition) etat.sujetRevue = proposition.id;
    if (proposition) {
      // Les vues métier ne changent qu'avec la proposition, les lignes retenues ou l'état sur lequel elle s'applique.
      const cle = JSON.stringify([proposition.id, proposition.statut, proposition.statut === 'en attente' ? S.etatRevue(proposition, etat.decisions, etat.entraines.map((x) => x.indice)).composees : null]);
      const memes = etat.vues && etat.vuesCle === cle && JSON.stringify(projet) === JSON.stringify(etat.projet);
      if (memes) { vues = etat.vues; vuesCle = cle; } else {
        etat.proposition = proposition;
        ({ vues, cle: vuesCle } = await lireVues(proposition));
      }
    }
  }
  // Relecture d'un brouillon entier (décision 10) : étapes en lecture, différence finale, hors étapes, contrôle ; les
  // vues métier de la différence ne sont relues que si l'état du brouillon a changé. Entrer dans la relecture après une
  // proposition remet à zéro ce que la revue gardait (persona, écrans dépliés, onglet).
  let relecture = etat.relecture;
  if (r.vue === 'relecture') {
    if (!reduit.brouillon) relecture = { erreur: 'aucun' };
    else {
      if (etat.sujetRevue !== 'brouillon') {
        etat.sujetRevue = 'brouillon';
        Object.assign(etat, { persona: null, personasRevue: [], indirectsOuverts: { groupes: [], ecrans: [] }, apercu: null, apercuCle: null, vues: null, vuesCle: null });
        delete etat.onglets.revue;
      }
      relecture = await appeler('GET', '/api/brouillon/relecture').catch((e) => ({ erreur: e.message }));
      const cle = JSON.stringify(['brouillon', reduit.brouillon.id, reduit.empreinte]);
      if (etat.vues && etat.vuesCle === cle) vues = etat.vues;
      else vues = await appeler('GET', '/api/brouillon/vues').catch(() => null);
      vuesCle = cle;
    }
  }
  const majLue = await (avance.miseAJour ?? effetDeLaVue(r, Boolean(reduit.brouillon)));
  if (majLue) majLues.add(majLue);
  // Une action a répondu pendant cette lecture (décision, préparation, compte rendu déposé) : sa réponse est plus récente,
  // même si une autre lecture, partie avant elle aussi, a fini entre-temps.
  const miseAJour = majLue && etat.miseAJour && etat.miseAJour !== majAvant && !majLues.has(etat.miseAJour) ? etat.miseAJour : majLue;
  if (r.vue === 'assistant' && !etat.moteur) etat.moteur = await avance.moteur;
  const brouillon = r.vue === 'brouillon' ? await avance.page : etat.brouillon;
  const besoin = r.vue === 'besoin' ? await avance.page : etat.besoin;
  const bon = r.vue === 'bon' ? await avance.page : etat.bon;
  // L'adresse a changé pendant la lecture : le chargement de la nouvelle page est déjà en route, celui-ci s'efface.
  if (cleDe(route()) !== cle) return;
  chargee = cle;
  attendue = null;
  const c = conversation.conversation;
  const vuesFiches = fiches.map((f) => { const x = ficheDe(f); return x?.empreinte ?? x?.erreur ?? null; });
  const signature = JSON.stringify([r, projet, propositions, c && { ...c, evenements: undefined, cout: undefined }, proposition, vues, brouillon, besoin, r.vue === 'bon' ? bon : null, r.vue === 'relecture' ? relecture : null, miseAJour, vuesFiches, r.vue === 'anomalies' ? etat.anomalies : null, r.vue === 'structures' ? etat.structures?.empreinte ?? null : null, r.element?.sorte === 'explication' ? etat.explication : null, r.element?.sorte === 'nouvelAutomatisme' ? etat.creationAutomatisme : null, r.vue === 'scenarios' ? [etat.scenarios, etat.passage] : null, index.empreinte]);
  // Sans la liste des anomalies, lue sur sa seule page : y passer ne périme pas l'aperçu d'un écran.
  const signatureProjet = JSON.stringify({ ...projet, validation: reduit.validation });
  if (signatureProjet !== etat.signatureProjet) { etat.apercu = null; etat.modeleApercu = null; }
  Object.assign(etat, { projet, propositions, conversation: c, proposition, vues, vuesCle, brouillon, besoin, bon, relecture, miseAJour, signatureProjet });
  const lecture = r.vue === 'anomalies' ? lectureDesAnomalies(r) : ['besoin', 'bon', 'brouillon', 'scenarios'].includes(r.vue) ? r.vue : null;
  if (lecture) lues.set(lecture, etatDuModele());
  if (siChange && signature === etat.signature) { majConversation(); return; }
  etat.signature = signature;
  if (!garderMessage) etat.message = null;
  if ((siChange || (typeof differer === 'function' ? differer() : differer)) && saisieEnCours()) { etat.aRedessiner = true; return; }
  dessiner();
  chargerApercu();
  chargerRejeu();
  chargerApercuModele();
  chargerCreation();
  chargerApercuDocument();
  chargerEssaiReprise();
  chargerEssaiTraitement();
  lireLaPage();
}
