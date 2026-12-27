// Studio, client : cadre de la page (direction « Atelier », docs/design/studio-atelier/) : barre du haut, menu latéral à
// icônes repliable (état mémorisé), fil d'Ariane ; repères nommés, titres de cartes, zones qui défilent en largeur.
// Le cadre se dessine par zone (barre, menu, contenu) : voir dessin.js.
import * as S from '../interface.js';
import { echapper, elementFil, estEtroit, pluriel } from './commun.js';
import { apresDessin, barreWeb } from './contexte.js';
import { VUES_MODELE, etat, racine, sansAssistant } from './etat.js';
import { REPLI, liaison } from './flux.js';
import { ficheDe, libelleDansIndex } from './modele.js';
import { LIBELLE_DU_PASSAGE, nouveauServi } from './passage.js';

// ---- Cadre : barre du haut, menu latéral -------------------------------------------------------

export const PAGES = {
  accueil: 'Vue d\'ensemble', anomalies: 'Anomalies', propositions: 'Propositions', nouvelle: 'Saisir une proposition', assistant: 'Assistant', brouillon: 'Brouillon', relecture: 'Relecture du brouillon', livrees: 'Mise en service', effet: 'Effet sur les données', besoin: 'Besoin', bon: 'Bon de livraison', publier: 'Publier', versions: 'Versions publiées', membres: 'Membres',
  objets: 'Objets gérés', cycles: 'Cycles de vie', ecrans: 'Écrans', droits: 'Droits', automatismes: 'Automatismes', parametres: 'Paramètres', documents: 'Documents', reprises: 'Reprises de données', structures: 'Structures', regles: 'Fonctionnalités', application: 'Application', essai: 'Jeu d\'essai', scenarios: 'Scénarios',
};
export { VUES_MODELE };

/** Libellé d'un attribut ou d'une relation, lu dans la fiche de son entité (le nom technique tant qu'elle n'est pas lue). */
function libelleMembre(e) {
  const f = ficheDe({ sorte: 'entite', module: e.module, nom: e.entite });
  const m = [...(f?.attributs ?? []), ...(f?.relations ?? [])].find((x) => x.nom === e.nom);
  return m?.label ?? e.nom;
}

/** Fil d'Ariane (wf-breadcrumb) : l'application, puis la page, puis l'élément ouvert d'une vue du groupe « Modèle ». */
function filAriane(r) {
  const app = elementFil(etat.projet?.app.label ?? 'Studio');
  if (r.vue === 'accueil') return app;
  if (r.vue === 'revue') return [`${app}@#/`, 'Propositions@#/propositions', elementFil(r.id)].join('|');
  if (r.vue === 'nouvelle') return [`${app}@#/`, 'Propositions@#/propositions', PAGES.nouvelle].join('|');
  if (r.vue === 'relecture') return [`${app}@#/`, 'Brouillon@#/brouillon', 'Relecture'].join('|');
  if (r.vue === 'effet') return [`${app}@#/`, 'Mise en service@#/livrees', PAGES.effet].join('|');
  if (VUES_MODELE.includes(r.vue) && r.element) {
    const e = r.element;
    const libelle = e.sorte === 'module' ? `Module ${libelleDansIndex(e)}` : e.sorte === 'membre' ? `${libelleDansIndex(e)} › ${libelleMembre(e)}` : e.sorte === 'droits' ? `Module ${libelleDansIndex(e)}` : libelleDansIndex(e);
    return [`${app}@#/`, `${PAGES[r.vue]}@#/modele/${r.vue}`, elementFil(libelle)].join('|');
  }
  if (r.creation) return [`${app}@#/`, `${PAGES[r.vue]}@#/modele/${r.vue}`, r.vue === 'scenarios' ? 'Écrire un scénario' : 'Créer un écran'].join('|');
  return `${app}@#/|${PAGES[r.vue]}`;
}

/** État du modèle courant (projet, ou brouillon ouvert) ; un lien vers les anomalies s'il a des erreurs. */
function etatModele() {
  const p = etat.projet;
  const e = p?.validation.erreurs ?? 0;
  const ou = p?.brouillon ? `Brouillon ${p.brouillon.id}` : 'Modèle';
  if (e) return `<a class="studio-etat est-erreur" href="#/anomalies">${echapper(`${ou} : ${pluriel(e, 'erreur')}`)}</a>`;
  return `<span class="studio-etat">${echapper(`${ou} valide`)}</span>`;
}

/** Menu latéral : icônes, groupes, compteurs réels ; repliable, état mémorisé (wf-sidebar remember). */
function menu(r, slot = ' slot="sidebar"') {
  const items = S.itemsMenu({ projet: etat.projet, propositions: etat.propositions, conversation: etat.conversation, vue: r.vue, web: Boolean(etat.projetWeb), assistant: !sansAssistant() });
  const etat_ = estEtroit() ? (etat.menuEtroitDeplie ? '' : ' collapsed') : ' remember="studio"';
  return `<wf-sidebar${slot} collapsible${etat_} items="${echapper(items.join('|'))}"></wf-sidebar>`;
}

const champRecherche = (invite) => `<div class="studio-recherche" role="search"><wf-input type="search" data-recherche label="Rechercher dans le modèle" placeholder="${invite}" value="${echapper(etat.recherche ?? '')}"></wf-input></div>`;

/** Contenu de la barre du haut : fil d'Ariane, état de la liaison, de l'assistant et du modèle, actions. */
function barre(r) {
  if (etat.projetWeb) {
    const e = etat.projet.validation.erreurs;
    return barreWeb({
      page: r.vue === 'accueil' ? null : r.vue === 'revue' ? { nom: 'Propositions', lien: '#/propositions' } : { nom: PAGES[r.vue], lien: VUES_MODELE.includes(r.vue) ? `#/modele/${r.vue}` : location.hash },
      recherche: champRecherche('Rechercher (touche /)'),
      etatModele: `${liaison.etat === 'repli' ? '<span class="studio-etat est-neutre" data-flux-repli>Liaison interrompue</span>' : ''}${etat.conversation?.statut === 'en cours' ? '<a class="studio-etat est-neutre" href="#/assistant">Assistant au travail…</a>' : ''}${e ? `<a class="studio-etat est-erreur" href="#/anomalies">${pluriel(e, 'erreur')}</a>` : '<span class="studio-etat">Modèle valide</span>'}`,
      suite: boutonDemanderRevue(r),
    });
  }
  return `
    <div class="studio-barre-fil"><wf-icon name="grid"></wf-icon><wf-breadcrumb items="${echapper(filAriane(r))}"></wf-breadcrumb></div>
    ${liaison.etat === 'repli' ? `<wf-badge variant="neutral" data-flux-repli>Liaison interrompue : actualisation toutes les ${REPLI / 1000} s</wf-badge>` : ''}
    ${etat.conversation?.statut === 'en cours' ? '<a class="studio-etat est-neutre" href="#/assistant">Assistant au travail…</a>' : ''}
    ${champRecherche('Rechercher dans le modèle (touche /)')}
    ${etatModele()}
    <div class="studio-barre-actions">
      ${nouveauServi() ? `<wf-button ghost data-action="nouveau-studio">${LIBELLE_DU_PASSAGE}</wf-button>` : ''}
      <wf-button secondary icon="play" data-action="essayer">Essayer</wf-button>
      ${boutonDemanderRevue(r)}
    </div>
  `;
}

export function gabarit(r, contenu) {
  return `<wf-layout full-header>
  <div slot="header" class="studio-barre${etat.projetWeb ? ' est-web' : ''}">${barre(r)}</div>
  ${menu(r)}
  ${contenu}
</wf-layout>`;
}

/**
 * Zones de la page, telles que wf-layout les place : la barre du haut (dans <header class="wf-layout-header">),
 * le menu (dans <aside class="wf-layout-sidebar">) et le contenu (dans <main class="wf-layout-main">), chacune
 * sans l'attribut slot que wf-layout retire. Dessiner une zone revient à remplacer le contenu de son conteneur :
 * le DOM obtenu est celui d'un dessin complet (signature du DOM, tests/studio-echelle).
 */
export function zones(r, contenu) {
  return {
    barre: `<div class="studio-barre${etat.projetWeb ? ' est-web' : ''}">${barre(r)}</div>`,
    menu: menu(r, ''),
    contenu,
  };
}
/** Conteneurs des zones dans une page déjà dessinée (null si la page n'a pas de cadre : premier dessin, erreur). */
export function conteneursDesZones() {
  const cadre = racine.querySelector(':scope > wf-layout > .wf-layout');
  if (!cadre) return null;
  const barre = cadre.querySelector(':scope > header.wf-layout-header');
  const menu = cadre.querySelector(':scope > aside.wf-layout-sidebar');
  const contenu = cadre.querySelector(':scope > main.wf-layout-main');
  return barre && menu && contenu ? { barre, menu, contenu } : null;
}

/**
 * « Demander une revue » (barre du haut de la maquette Revue) : sur une proposition en attente. Produit une page
 * autonome en lecture seule pour un relecteur, et note la proposition « en revue » (elle reste à décider ici).
 */
function boutonDemanderRevue(r) {
  // Revue d'un brouillon entier (décision 10) : depuis sa relecture, tant qu'il est ouvert.
  if (r.vue === 'relecture') return etat.relecture?.brouillon && etat.projet?.brouillon ? '<wf-button class="studio-confirmer" data-action="revue-brouillon-demander">Demander une revue</wf-button>' : '';
  const p = etat.proposition;
  if (r.vue !== 'revue' || !p || p.id !== r.id || p.statut !== 'en attente') return '';
  return '<wf-button class="studio-confirmer" data-action="revue-demander">Demander une revue</wf-button>';
}

/** Noms des repères de navigation que wf ne nomme pas (menu sans marque, fil d'Ariane). */
export function nommerReperes() {
  apresDessin();
  for (const n of racine.querySelectorAll('wf-sidebar > nav:not([aria-label])')) n.setAttribute('aria-label', 'Studio');
  for (const n of racine.querySelectorAll('wf-breadcrumb > nav:not([aria-label])')) n.setAttribute('aria-label', 'Fil d\'Ariane');
  // Recherche (décision 4) : raccourci « / », résultats dans un panneau à part (recherche.js).
  for (const n of racine.querySelectorAll('wf-input[data-recherche] input:not([aria-keyshortcuts])')) {
    n.setAttribute('aria-keyshortcuts', '/');
    n.setAttribute('autocomplete', 'off');
    n.setAttribute('aria-controls', 'studio-recherche-resultats');
    n.setAttribute('aria-expanded', 'false');
  }
  for (const n of racine.querySelectorAll('wf-input[data-filtre-colonne] input:not([autocomplete])')) n.setAttribute('autocomplete', 'off');
  rendreDefilablesFocalisables();
  hausserTitresDeCartes();
}
// Vue « Droits » : sous le h1 de la vue, la matrice de chaque module est une carte wf, dont wf écrit le titre en
// h3 ; il devient un h2, et ses sous-parties (Rôles et fonctionnalités, Accès à …) restent des h3 : la hiérarchie
// des titres ne saute pas de niveau.
function hausserTitresDeCartes() {
  for (const t of racine.querySelectorAll('[data-modele-droits] h3.wf-card-title')) {
    const h2 = document.createElement('h2');
    h2.className = t.className;
    h2.innerHTML = t.innerHTML;
    t.replaceWith(h2);
  }
}
// Zones qui défilent en largeur (tableaux, diagrammes de cycle de vie, sur téléphone surtout) : atteignables
// au clavier (tabindex=0, flèches pour défiler) et nommées d'après leur titre ; rendues à leur état ordinaire
// si elles ne débordent plus (fenêtre élargie). Les aperçus inertes ne sont pas concernés.
function rendreDefilablesFocalisables() {
  for (const z of racine.querySelectorAll('.wf-table-scroll, .wf-flow, .studio-fenetre')) {
    if (z.closest('[inert]')) continue;
    const deborde = z.scrollWidth > z.clientWidth + 1;
    if (deborde && !z.hasAttribute('data-defilable')) {
      // Titre le plus proche qui précède la zone (sous-partie d'une carte, sinon la carte, sinon la page).
      const titres = [...racine.querySelectorAll('h1, h2, h3, h4')].filter((h) => h.compareDocumentPosition(z) & Node.DOCUMENT_POSITION_FOLLOWING);
      const proche = titres.at(-1)?.textContent.trim();
      const carte = z.closest('.wf-card')?.querySelector('.wf-card-title')?.textContent.trim();
      const titre = carte && proche && carte !== proche ? `${carte}, ${proche}` : proche ?? carte;
      const sorte = z.classList.contains('wf-flow') ? 'Diagramme' : z.classList.contains('studio-fenetre') ? 'Aperçu' : 'Tableau';
      z.setAttribute('data-defilable', '');
      z.setAttribute('tabindex', '0');
      z.setAttribute('role', 'region');
      z.setAttribute('aria-label', `${sorte}${titre ? ` : ${titre}` : ''} (défile en largeur)`);
    } else if (!deborde && z.hasAttribute('data-defilable')) {
      for (const a of ['data-defilable', 'tabindex', 'role', 'aria-label']) z.removeAttribute(a);
    }
  }
}
addEventListener('resize', () => requestAnimationFrame(rendreDefilablesFocalisables));
