// Studio, client : commun au groupe « Modèle » (le modèle actuel : projet, ou brouillon ouvert), en liste et fiche
// (docs/conception-studio-echelle.md, décisions 2 à 4, section 5) : chaque vue montre une colonne d'objet groupée
// par module, qui défile dans son cadre (composant « Liste groupée » du système de design), et la fiche d'un seul
// élément dans un détail collant ; sans élément choisi, le détail montre le résumé du module. La colonne se tire de
// l'index du modèle (GET /api/modele/index), la fiche de GET /api/modele/element, relue par son empreinte (ETag).
// Chaque élément a une adresse faite de son nom (../adresses.js) ; toute mention d'un élément devient un lien.
import { adresseDe } from '../adresses.js';
import { appelerFiche } from './api.js';
import { cellule, echapper, elementListe, messages, pluriel, silhouette } from './commun.js';
import { etat, sansAssistant } from './etat.js';

/** Ce que montre la colonne quand un brouillon est ouvert ; rien sinon : le projet est ce qu'on attend. */
export const quelModele = () => {
  const b = etat.index?.brouillon ?? etat.projet.brouillon;
  return b ? `brouillon « ${b.nom} »` : '';
};
export const nomFichier = (f) => String(f ?? '').split('/').at(-1).replace(/\.json$/, '');
// Légendes des diagrammes de cycle de vie : ce que l'analyste voit dans le rendu de wf-flow (wf.css), pas la
// syntaxe qui le produit (« +État », « !État », « => », « ~> »).
export const LEGENDE_DIAGRAMMES_MODELE = 'Légende des diagrammes : double contour = état final.';
export const MODELES_ECRAN = { list: 'Liste', form: 'Fiche', masterDetail: 'Maître-détail', calendar: 'Calendrier', wizard: 'Assistant de saisie', dashboard: 'Tableau de bord' };

// ---- Index du modèle, côté client ---------------------------------------------------------------------

/** Modules de l'index (dans leur ordre), et leurs éléments. */
export const modulesIndex = () => etat.index?.modules ?? [];
export const moduleIndex = (nom) => modulesIndex().find((m) => m.nom === nom) ?? null;
export const libelleModule = (nom) => moduleIndex(nom)?.label ?? (etat.index?.entitesCatalogue?.some((e) => e.module === nom) ? `${nom} (catalogue)` : nom);
/** Entité (nom simple, ou qualifié « module:Entité ») vue depuis un module : { module, nom }. */
export const entiteDe = (cible, module) => {
  const s = String(cible ?? '');
  const i = s.indexOf(':');
  return i > 0 ? { module: s.slice(0, i), nom: s.slice(i + 1) } : { module, nom: s };
};
export const libelleEntite = (module, nom) => {
  const e = entiteDe(nom, module);
  return moduleIndex(e.module)?.entites.find((x) => x.nom === e.nom)?.label
    ?? etat.index?.entitesCatalogue?.find((x) => x.module === e.module && x.nom === e.nom)?.label ?? e.nom;
};
/** Fonctionnalités d'un module qui portent des éléments de la liste `cle` (cycles, automatismes, ecrans). */
export const fonctionnalitesAvec = (m, cle) => (m?.fonctionnalites ?? []).filter((f) => (f[cle] ?? []).length);

/** Libellé d'un élément de l'index (fil d'Ariane, titres), ou son nom. */
export function libelleDansIndex(e) {
  if (!e) return '';
  const m = moduleIndex(e.module);
  switch (e.sorte) {
    case 'module': return m?.label ?? e.module;
    case 'entite': case 'membre': return libelleEntite(e.module, e.sorte === 'membre' ? e.entite : e.nom);
    case 'cycle': case 'transition': return m?.fonctionnalites.find((f) => f.nom === e.fonctionnalite)?.cycles?.find((c) => c.nom === (e.sorte === 'cycle' ? e.nom : e.cycle))?.label ?? e.nom;
    case 'ecran': return m?.fonctionnalites.find((f) => f.nom === e.fonctionnalite)?.ecrans?.find((c) => c.nom === e.nom)?.label ?? e.nom;
    case 'automatisme': return m?.fonctionnalites.find((f) => f.nom === e.fonctionnalite)?.automatismes?.find((c) => c.nom === e.nom)?.label ?? e.nom;
    case 'numero': return m?.numeros?.find((n) => n.entite === e.entite && n.nom === e.nom)?.label ?? e.nom;
    case 'reaction': return m?.fonctionnalites.find((f) => f.nom === e.fonctionnalite)?.reactions?.find((c) => c.nom === e.nom)?.label ?? e.nom;
    case 'nouvelAutomatisme': return 'Ajouter un automatisme';
    case 'role': return m?.roles.find((r) => r.nom === e.nom)?.label ?? e.nom;
    case 'roleApplicatif': return etat.index?.rolesApplicatifs?.find((r) => r.nom === e.nom)?.label ?? e.nom;
    case 'parametre': return m?.parametres?.find((p) => p.nom === e.nom)?.label ?? e.nom;
    case 'document': return m?.documents?.find((d) => d.nom === e.nom)?.label ?? e.nom;
    case 'reprise': return m?.reprises?.find((d) => d.nom === e.nom)?.label ?? e.nom;
    case 'scenario': return etat.scenarios?.scenarios?.find((x) => x.module === e.module && x.nom === e.nom)?.label ?? ficheDe(e)?.label ?? e.nom;
    case 'droits': return m?.label ?? e.module;
    case 'droitsApplication': return 'Qui fait quoi';
    case 'explication': return 'Expliquer un droit';
    case 'application': return 'Application';
    case 'jeuEssai': return 'Jeu d\'essai';
    case 'donnees': return ficheDe({ sorte: 'jeuEssai' })?.objets?.find((x) => x.module === e.module && x.nom === e.nom)?.label ?? libelleEntite(e.module, e.nom);
    case 'structure': return etat.structures?.structures?.find((x) => x.cle === e.nom)?.libelle ?? e.nom;
    case 'fonctionnalite': return m?.fonctionnalites.find((f) => f.nom === e.nom)?.label ?? e.nom;
    case 'regle': return ficheDe({ sorte: 'regle', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom })?.label ?? e.nom;
    default: return e.nom ?? '';
  }
}

/** Lien vers un élément (son adresse), ou son texte s'il n'a pas de vue où s'ouvrir. */
export function lienElement(e, texte) {
  const a = adresseDe(e);
  return a ? `<a href="${echapper(a)}">${echapper(texte)}</a>` : echapper(texte);
}
/**
 * Légende des conditions d'un écran rendu (docs/conception-studio-echelle.md, section 9) : sous le rendu, hors de la
 * fenêtre inerte, chaque « Réservé à » et « Affiché sous condition » avec le lien vers la fiche du rôle ou de la règle
 * (sa description en info-bulle). conditions : [{ sorte: 'roles' | 'when', roles?, regle?, masque? }].
 */
export function legendeConditions(conditions = []) {
  if (!conditions?.length) return '';
  const item = (c) => {
    const rolesLies = () => c.roles.map((r) => lienElement({ sorte: 'role', module: r.module, nom: r.nom }, r.label)).join(', ');
    // Composant réservé à d'autres rôles que ceux du persona : nommé, non affiché ici.
    if (c.sorte === 'roles' && c.composant) return `<li data-composant-masque>${echapper(c.composant)} : réservé à ${rolesLies()} <span class="studio-petit">(non affiché ici)</span></li>`;
    if (c.sorte === 'roles') return `<li>Réservé à : ${rolesLies()}</li>`;
    const r = c.regle;
    const a = adresseDe({ sorte: 'regle', module: r.module, fonctionnalite: r.fonctionnalite, nom: r.nom });
    const titre = r.description ? ` title="${echapper(r.description)}"` : '';
    return `<li>Affiché sous condition : ${a ? `<a href="${echapper(a)}"${titre}>${echapper(r.label)}</a>` : `<span${titre}>${echapper(r.label)}</span>`}${c.masque ? ' <span class="studio-petit">(fausse ici : composant masqué)</span>' : ''}</li>`;
  };
  return `<ul class="studio-conditions" data-legende-conditions aria-label="Conditions de l'écran">${conditions.map(item).join('')}</ul>`;
}

/** Le même lien dans une cellule de wf-table (« | », « @ » et « * » protégés dans le texte). */
export function lienCellule(e, texte) {
  const a = adresseDe(e);
  return a ? `<a href="${echapper(a)}">${cellule(texte)}</a>` : cellule(texte);
}

// ---- Fiches (GET /api/modele/element), relues par leur empreinte ----------------------------------------

const PARAMETRES_FICHE = ['sorte', 'module', 'nom', 'fonctionnalite', 'cycle', 'entite'];
export const cleFiche = (e) => JSON.stringify(PARAMETRES_FICHE.map((k) => e[k] ?? null));
/** Fiche gardée pour un élément (null tant qu'elle n'est pas lue ; { erreur, status } si refusée). */
export const ficheDe = (e) => etat.fiches.get(cleFiche(e))?.fiche ?? null;

/**
 * Lit les fiches demandées par la vue. Une fiche lue sur la même empreinte de l'espace n'est pas redemandée ;
 * après un changement du modèle, elle l'est avec son empreinte (If-None-Match) : le serveur répond 304, sans corps,
 * si ce qu'elle montre n'a pas changé (docs/conception-studio-echelle.md, section 6, « Flux »).
 */
export async function lireFiches(elements, empreinte) {
  await Promise.all(elements.map((e) => {
    if (ficheAJour(e, empreinte)) return null;
    // Déjà demandée (lien survolé, puis ouvert) : la même réponse sert aux deux.
    const vol = `${cleFiche(e)}@${empreinte}`;
    if (!fichesEnVol.has(vol)) fichesEnVol.set(vol, lireFiche(e, empreinte).finally(() => fichesEnVol.delete(vol)));
    return fichesEnVol.get(vol);
  }));
  // Les fiches d'un autre état du modèle ne servent plus qu'à une demande conditionnelle : on n'en garde que 60.
  while (etat.fiches.size > 60) etat.fiches.delete(etat.fiches.keys().next().value);
}
const fichesEnVol = new Map();
/** Fiche déjà lue sur cet état du modèle ; une lecture manquée (réseau, serveur) ne compte pas, un refus (404, 409) si. */
export function ficheAJour(e, empreinte) {
  const garde = etat.fiches.get(cleFiche(e));
  return Boolean(garde && garde.empreinte === empreinte && (!garde.fiche.erreur || [404, 409].includes(garde.fiche.status)));
}
async function lireFiche(e, empreinte) {
  const cle = cleFiche(e);
  const garde = etat.fiches.get(cle);
  const q = new URLSearchParams(PARAMETRES_FICHE.filter((k) => typeof e[k] === 'string').map((k) => [k, e[k]])).toString();
  try {
    const r = await appelerFiche(`/api/modele/element?${q}`, garde?.fiche?.empreinte ? `"${garde.fiche.empreinte}"` : null);
    etat.fiches.set(cle, { empreinte, fiche: r.inchangee ? garde.fiche : r.fiche });
  } catch (x) {
    etat.fiches.set(cle, { empreinte, fiche: { erreur: x.message, status: x.status ?? null } });
  }
}

// ---- Liste groupée (colonne d'objet) ---------------------------------------------------------------------

/** Texte comparé par le filtre d'une colonne : minuscules, sans accents. */
export const normaliser = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Ligne de la colonne d'objet : un lien vers l'élément, son libellé et un détail ; `actif` pour l'élément ouvert.
 * `texte` : ce que compare le filtre (libellé, nom technique, détail).
 */
export function ligneObjet({ element, titre, detail = '', actif = false, data = '' }) {
  const href = adresseDe(element);
  const filtre = normaliser([titre, element.nom, detail].join(' '));
  return `<a class="studio-ligne-objet${actif ? ' est-actif' : ''}" href="${echapper(href)}"${actif ? ' aria-current="page"' : ''} data-ligne-objet data-filtre="${echapper(filtre)}"${data}><strong>${echapper(titre)}</strong>${detail ? `<span class="studio-petit">${echapper(detail)}</span>` : ''}</a>`;
}

/**
 * Colonne d'objet d'une vue (composant « Liste groupée ») : titre de la vue, compte, filtre de la colonne, puis un
 * groupe repliable par module (wf-accordion), avec son nombre ; un groupe est ouvert s'il porte l'élément ouvert,
 * si l'analyste l'a ouvert, ou si le filtre y trouve quelque chose. Le filtre n'agit que sur cette colonne, dans
 * le navigateur. groupes : [{ cle, titre, nombre (texte), lignes: [{ sousTitre?, html }] }].
 */
export function colonneObjets({ vue, titre, compte, groupes, ouvert, vide, ajouter = '' }) {
  const filtre = etat.filtres[vue] ?? '';
  const f = normaliser(filtre);
  const ouverts = etat.groupesOuverts[vue] ?? new Set();
  let trouves = 0;
  const html = groupes.map((g) => {
    let dansGroupe = 0;
    // Un sous-titre (fonctionnalité) est masqué avec les lignes qu'il annonce quand le filtre n'en garde aucune.
    const montrees = g.lignes.map((l) => l.sousTitre === undefined && (!f || /data-filtre="([^"]*)"/.exec(l.html)?.[1].includes(echapper(f))));
    const corps = g.lignes.map((l, i) => {
      if (l.sousTitre !== undefined) {
        let j = i + 1;
        let garde = false;
        for (; j < g.lignes.length && g.lignes[j].sousTitre === undefined; j += 1) garde ||= montrees[j];
        return `<div class="studio-sous-titre" data-sous-titre${garde ? '' : ' hidden'}>${echapper(l.sousTitre)}</div>`;
      }
      if (montrees[i]) dansGroupe += 1;
      return montrees[i] ? l.html : l.html.replace('<a ', '<a hidden ');
    }).join('');
    trouves += dansGroupe;
    // `deplie` : groupe court, ouvert dès l'arrivée (sortes d'automatismes).
    const estOuvert = (f ? dansGroupe > 0 : g.deplie || (g.cle === ouvert || ouverts.has(g.cle)));
    return `<wf-accordion class="studio-groupe" data-groupe="${echapper(g.cle)}"${g.catalogue ? ' data-groupe-catalogue' : ''} title="${echapper(g.titre)}" subtitle="${echapper(g.nombre)}"${estOuvert ? ' open' : ''}${f && !dansGroupe ? ' hidden' : ''}><div class="studio-liste studio-liste-objets">${corps}</div></wf-accordion>`;
  }).join('\n');
  return `<section class="studio-revue-lignes studio-colonne-objets" aria-label="${echapper(titre)}" data-colonne="${echapper(vue)}">
  <div class="studio-revue-entete"><h1>${echapper(titre)}</h1><p class="studio-petit">${echapper([compte, quelModele()].filter(Boolean).join(' · '))}</p>${ajouter}
  ${groupes.length ? `<wf-input type="search" class="studio-filtre" data-filtre-colonne="${echapper(vue)}" label="${echapper(`Filtrer : ${titre}`)}" placeholder="Filtrer cette liste" value="${echapper(filtre)}"></wf-input><p class="wf-sr" role="status" aria-live="polite" data-filtre-annonce>${f ? echapper(pluriel(trouves, 'élément correspond', 'éléments correspondent')) : ''}</p>` : ''}</div>
  <div class="studio-revue-corps studio-liste-groupee" data-liste-groupee>${messages()}${groupes.length ? html : vide}${f && !trouves && groupes.length ? '<p class="studio-petit" data-filtre-vide>Aucun élément ne correspond au filtre.</p>' : ''}</div>
</section>`;
}

/** Filtre d'une colonne appliqué sur place (saisie dans le champ), sans redessiner : lignes, groupes, annonce. */
export function filtrerColonne(vue, texte) {
  etat.filtres[vue] = texte;
  const f = normaliser(texte);
  const colonne = document.querySelector(`[data-colonne="${CSS.escape(vue)}"]`);
  if (!colonne) return;
  let trouves = 0;
  for (const g of colonne.querySelectorAll('wf-accordion[data-groupe]')) {
    let n = 0;
    let sousTitre = null;
    for (const x of g.querySelectorAll('a[data-ligne-objet], [data-sous-titre]')) {
      if (x.hasAttribute('data-sous-titre')) { sousTitre = x; x.hidden = true; continue; }
      const montre = !f || x.dataset.filtre.includes(f);
      x.hidden = !montre;
      if (montre) { n += 1; if (sousTitre) sousTitre.hidden = false; }
    }
    trouves += n;
    g.hidden = Boolean(f) && !n;
    const d = g.querySelector('details');
    if (d && f && n) d.open = true;
  }
  const annonce = colonne.querySelector('[data-filtre-annonce]');
  if (annonce) annonce.textContent = f ? pluriel(trouves, 'élément correspond', 'éléments correspondent') : '';
  colonne.querySelector('[data-filtre-vide]')?.remove();
  if (f && !trouves) colonne.querySelector('[data-liste-groupee]')?.insertAdjacentHTML('beforeend', '<p class="studio-petit" data-filtre-vide>Aucun élément ne correspond au filtre.</p>');
}

/** Page « liste et fiche » d'une vue du groupe : la colonne d'objet, puis le détail collant. */
export const listeEtFiche = (vue, colonne, detail, libelleDetail) => `<div class="studio-revue studio-modele-liste studio-modele-${echapper(vue)}" data-vue-modele="${echapper(vue)}">
${colonne}
<section class="studio-revue-detail studio-fiche-modele" aria-label="${echapper(libelleDetail)}" data-modele-detail>${detail}</section>
</div>`;

export const ficheEnChargement = () => `<div data-fiche-chargement>${silhouette('Lecture de la fiche…')}</div>`;

/** Fiche absente (élément renommé ou supprimé, adresse fausse) : on le dit, et on propose la recherche. */
export function ficheIntrouvable(texte = 'Cet élément n\'existe pas dans le modèle actuel.') {
  return `<wf-empty title="Élément introuvable" icon="warning" data-introuvable>${echapper(texte)} Son nom a peut-être changé : cherchez-le dans la barre du haut (touche /).</wf-empty>`;
}

/** Fiche lue, ou ce qu'on montre à sa place (chargement, introuvable, erreur). */
export function selonFiche(e, rendre) {
  const f = ficheDe(e);
  if (!f) return ficheEnChargement();
  return f.erreur ? erreurDeFiche(f) : rendre(f);
}

/**
 * Ce qu'on montre à la place d'une fiche refusée, dit à l'analyste : élément introuvable (404 : renommé ou
 * supprimé), momentanément illisible (409 : un fichier de son module ne se lit plus), ou autre erreur.
 */
export function erreurDeFiche(f) {
  if (f.status === 404) return ficheIntrouvable();
  if (f.status === 409) return `<wf-alert variant="warning" title="Fiche momentanément illisible" data-fiche-illisible>${echapper(`${f.erreur.charAt(0).toUpperCase()}${f.erreur.slice(1)}.`)} <a href="#/anomalies">Voir les anomalies</a></wf-alert>`;
  return `<wf-alert variant="error" title="Fiche illisible">${echapper(f.erreur)}</wf-alert>`;
}

/** En-tête d'une fiche : titre (focus à l'ouverture), sous-titre, « Proposer un changement ». */
export const enteteFiche = (titre, sousTitre, actions = '') => `<div class="studio-detail-modele-tete"><div><h2 tabindex="-1" data-titre-fiche>${echapper(titre)}</h2>${sousTitre ? `<p class="studio-petit">${sousTitre}</p>` : ''}</div>${actions}</div>`;

/**
 * Bouton « Proposer un changement » d'un élément : l'élément (sorte, module, nom…) et son libellé, tiré du
 * modèle, voyagent dans l'attribut ; le serveur le retrouve à son tour dans le modèle à l'envoi.
 */
export function boutonProposer(element) {
  if (sansAssistant()) return '';
  return `<button type="button" class="studio-proposer" data-action="proposer" data-element="${echapper(JSON.stringify(element))}" aria-label="${echapper(`Proposer un changement : ${element.libelle}`)}"><wf-icon name="message"></wf-icon><span>Proposer un changement</span></button>`;
}

// ---- « Utilisé par » (décision 9) ----------------------------------------------------------------------

const SORTES_UTILISE = {
  ecran: 'Écrans', cycle: 'Cycles de vie', regle: 'Règles', role: 'Rôles de module', roleApplicatif: 'Rôles applicatifs', entite: 'Objets gérés',
  automatisme: 'Automatismes', abonnement: 'Abonnements', evenement: 'Événements', notification: 'Notifications', parametre: 'Paramètres', document: 'Documents', reprise: 'Reprises de données', approbation: 'Approbation du rendu',
  fonctionnalite: 'Fonctionnalités', module: 'Modules', application: 'Application', exigence: 'Besoin', hypothese: 'Hypothèses', scenario: 'Scénarios',
  donnees: 'Données', jeuEssai: 'Jeu d\'essai', provenance: 'Provenance',
};
const CAUSES = {
  entite: 'objet', 'cle-entite': 'objet', membre: 'champ', 'cle-membre': 'champ', chemin: 'chemin d\'un champ', colonne: 'colonne', tri: 'tri',
  valeurs: 'valeurs', expression: 'condition', 'expression-regles': 'condition', regle: 'règle', 'cle-regle': 'règle', 'appel-regle': 'règle',
  'parametres-regle': 'paramètre de règle', role: 'rôle', 'role-qualifie': 'rôle', 'cle-role': 'rôle', parametre: 'paramètre', 'cle-parametre': 'paramètre',
  transition: 'bouton de transition', ecran: 'lien vers l\'écran', fonctionnalite: 'fonctionnalité accordée', modele: 'modèle d\'écran', scenario: 'scénario',
  element: 'dépendance', 'element-qualifie': 'dépendance', 'cle-element': 'point d\'extension', 'cle-element-qualifie': 'point d\'extension',
  // Liste de valeurs (fiche `enumeration`, chantier 13) : type d'un attribut, états d'un cycle de vie, valeurs d'un paramètre.
  liste: 'type d\'un attribut', etats: 'états du cycle', 'liste-parametre': 'valeurs permises',
  // Documents (étape 7 de docs/conception-documents.md) : rubrique d'un rôle, production figée, approbation.
  document: 'document', 'cle-document': 'document',
  // Reprises de données (étape 5 de docs/conception-reprise.md) : rubrique imports d'un rôle, étape import d'un scénario.
  reprise: 'reprise', 'cle-reprise': 'reprise',
};
const PLIAGE = 10;

/**
 * « Utilisé par » d'une fiche : les éléments qui la citent, groupés par sorte, chacun en lien quand il a une vue,
 * avec ce par quoi il la cite ; au-delà de dix lignes, une sorte se replie (la fiche les porte toutes).
 */
export function blocUtilisePar(lignes = [], { titre = 'Utilisé par' } = {}) {
  if (!lignes.length) return `<section class="studio-utilise" data-utilise-par><h3>${echapper(titre)}</h3><p class="studio-petit">Aucun autre élément du modèle ne le cite.</p></section>`;
  const parSorte = new Map();
  for (const l of lignes) parSorte.set(l.sorte, [...(parSorte.get(l.sorte) ?? []), l]);
  const ligne = (l) => {
    const transitions = (l.transitions ?? []).map((x) => `« ${x.label ?? x.nom} »`).join(', ');
    // Une exigence du besoin est réalisée par l'élément, un scénario le vérifie : pas de « par dépendance ».
    // Une fonctionnalité cite un écran par une entrée du menu de l'application.
    const cause = (c) => (c === 'transition' && transitions ? `${CAUSES[c]} ${transitions}` : c === 'ecran' && l.sorte === 'fonctionnalite' ? 'entrée de menu' : CAUSES[c] ?? c);
    const causes = l.sorte === 'exigence' ? '' : l.sorte === 'scenario' ? '' : [...new Set((l.causes ?? []).map(cause))].join(', ');
    const relation = l.sorte === 'exigence' ? 'réalisée par cet élément' : l.sorte === 'scenario' ? 'vérifie cet élément' : '';
    const via = (l.via ?? []).map((v) => `règle « ${v.label ?? v.nom} »`).join(', ');
    const ou = l.module && l.sorte !== 'module' ? libelleModule(l.module) : '';
    // Une liste de valeurs dit aussi quels attributs la prennent pour type.
    const champs = (l.attributs ?? []).map((a) => `« ${a.label ?? a.nom} »`).join(', ');
    if (champs) return `<li>${lienElement(l, l.label ?? l.nom)} <span class="studio-petit">${echapper([`par ${champs}`, ou].filter(Boolean).join(' · '))}</span></li>`;
    return `<li>${lienElement(l, l.label ?? l.nom)} <span class="studio-petit">${echapper([relation, causes && `par ${causes}`, via && `via ${via}`, ou].filter(Boolean).join(' · '))}</span></li>`;
  };
  const groupes = [...parSorte].map(([sorte, ls]) => {
    const visibles = ls.slice(0, PLIAGE).map(ligne).join('');
    const reste = ls.slice(PLIAGE);
    return `<div class="studio-utilise-groupe" data-utilise-sorte="${echapper(sorte)}"><h4>${echapper(`${SORTES_UTILISE[sorte] ?? sorte} (${ls.length})`)}</h4><ul>${visibles}</ul>${reste.length ? `<details class="studio-technique"><summary>${echapper(`et ${pluriel(reste.length, 'autre')}`)}</summary><ul>${reste.map(ligne).join('')}</ul></details>` : ''}</div>`;
  }).join('');
  return `<section class="studio-utilise" data-utilise-par><h3>${echapper(`${titre} (${lignes.length})`)}</h3>${groupes}</section>`;
}

// ---- Résumé d'un module (détail sans élément choisi) -----------------------------------------------------

const COMPTES = [
  ['entites', 'objets', 'objet géré', 'objets gérés'], ['fonctionnalites', 'regles', 'fonctionnalité', 'fonctionnalités'], ['cycles', 'cycles', 'cycle de vie', 'cycles de vie'],
  ['ecrans', 'ecrans', 'écran', 'écrans'], ['roles', 'droits', 'rôle', 'rôles'], ['automatismes', 'automatismes', 'automatisme', 'automatismes'], ['parametres', 'parametres', 'paramètre', 'paramètres'],
];

/** Nombre d'éléments d'un module de l'index, par liste (entites, fonctionnalites, cycles, ecrans, roles, automatismes, parametres). */
export function comptesDuModule(m) {
  const f = m?.fonctionnalites ?? [];
  const somme = (cle) => f.reduce((n, x) => n + (x[cle] ?? []).length, 0);
  return { entites: (m?.entites ?? []).length, fonctionnalites: f.length, cycles: somme('cycles'), ecrans: somme('ecrans'), roles: (m?.roles ?? []).length, automatismes: somme('automatismes') + somme('reactions') + (m?.numeros ?? []).length, parametres: (m?.parametres ?? []).length };
}

/**
 * Résumé d'un module : titre, description, ce qu'il décrit (liens vers chaque vue sur ce module), puis la partie
 * propre à la vue (`contenu`), ses dépendances et ce qui le cite. `fiche` : fiche du module (GET /api/modele/element).
 */
export function resumeModule(nom, fiche, contenu) {
  const m = moduleIndex(nom);
  const k = comptesDuModule(m);
  const adresseVue = (vue) => (vue === 'droits' ? adresseDe({ sorte: 'droits', module: nom }) : vue ? adresseDe({ sorte: 'module', module: nom, vue }) : null);
  const comptes = COMPTES.filter(([cle]) => k[cle]).map(([cle, vue, un, plusieurs]) => {
    const texte = pluriel(k[cle], un, plusieurs);
    const a = adresseVue(vue);
    return a ? `<a href="${echapper(a)}">${echapper(texte)}</a>` : echapper(texte);
  }).join(' · ');
  const f = fiche && !fiche.erreur ? fiche : null;
  const deps = f?.dependances?.length ? `<p class="studio-petit" data-dependances>Dépend de : ${f.dependances.map((d) => `${echapper(moduleIndex(d.module) ? libelleModule(d.module) : `${d.module} (catalogue)`)}${d.version ? ` ${echapper(d.version)}` : ''}`).join(', ')}</p>` : '';
  return `<div data-resume-module="${echapper(nom)}">
${enteteFiche(`Module « ${m?.label ?? nom} »`, echapper([nom, f?.version && `version ${f.version}`, f?.incomplet].filter(Boolean).join(' · ')))}
${f?.description ? `<p class="studio-phrase">${echapper(f.description)}</p>` : ''}
<p data-comptes-module>${comptes || '<span class="studio-petit">Ce module ne décrit encore rien.</span>'}</p>
${contenu}
${deps}
${f ? (f.utilisePar?.length ? blocUtilisePar(f.utilisePar) : '') : fiche?.erreur ? `<wf-alert variant="error" title="Fiche du module illisible">${echapper(fiche.erreur)}</wf-alert>` : ficheEnChargement()}
</div>`;
}

/** Liste de liens vers des éléments, avec un détail et « Proposer un changement » (résumé d'un module). */
export const listeLiens = (items, attribut) => `<ul class="studio-liens"${attribut ? ` ${attribut}` : ''}>${items.map((x) => `<li>${lienElement(x.element, x.titre)}${x.detail ? ` <span class="studio-petit">${echapper(x.detail)}</span>` : ''}${x.proposer ? ` ${boutonProposer(x.proposer)}` : ''}</li>`).join('')}</ul>`;

/** Colonnes d'un wf-table, protégées. */
export const colonnes = (liste) => echapper(liste.map(elementListe).join('|'));
