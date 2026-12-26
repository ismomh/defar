// Studio, client : aides communes aux vues. Tout texte venu du projet passe par echapper() (contenu HTML) ou cellule()
// (cellule d'un wf-table, dont « | », « @ » et « * » structurent la syntaxe) ; en-tête, message et page de chaque vue.
import { etat } from './etat.js';

export const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const cellule = (v) => {
  let s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`);
  if (s.startsWith('*')) s = `\\${s}`;
  return echapper(s);
};
export const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
export const date = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
/** Date et heure en toutes lettres : « 22 décembre 2026 à 16:50 ». */
export const dateLongue = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '—');
/** Entrée d'un fil d'Ariane ou d'une liste d'options wf : « | » et « @ » protégés, « * » de tête aussi. */
export const elementFil = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`).replace(/^\*/, '\\*');

// Écran étroit : sous 900 px (système de design, « Mise en page »), le menu est replié par défaut, et son état
// n'écrase pas celui mémorisé sur grand écran. Sous 720 px (téléphone), déplié, il passe par-dessus le contenu.
export const etroit = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
export const estEtroit = () => Boolean(etroit?.matches);
export const telephone = window.matchMedia ? window.matchMedia('(max-width: 720px)') : null;
const STATUTS = { 'en attente': 'warning', 'acceptée': 'success', 'refusée': 'neutral', 'périmée': 'neutral' };
export const badgeStatut = (s) => `<wf-badge variant="${STATUTS[s] ?? 'neutral'}">${echapper(s)}</wf-badge>`;

function message() {
  const m = etat.message;
  if (!m) return '';
  const liens = (m.liens ?? []).map((l) => `<wf-button ghost icon="arrow-right" href="${echapper(l.href)}"${l.interne ? '' : ' target="_blank"'}>${echapper(l.libelle)}</wf-button>`).join(' ');
  // `detail` : une précision technique (fichiers écrits), repliée (relecture de l'étape 9 du chantier 13, remarque 8).
  const detail = m.detail ? `<details class="studio-technique"><summary>${echapper(m.detail.titre)}</summary><p class="studio-petit">${echapper(m.detail.texte)}</p></details>` : '';
  return `<wf-alert variant="${m.variant}" title="${echapper(m.titre)}">${echapper(m.texte ?? '')}${detail}${liens ? `<div class="studio-actions">${liens}</div>` : ''}</wf-alert>`;
}
export const messages = () => `<div class="studio-messages" role="status">${message()}</div>`;
/** Silhouette d'un contenu en cours de lecture : des lignes grises, et son annonce pour un lecteur d'écran. */
export const silhouette = (annonce) => `<div class="studio-silhouette"><span class="wf-sr" role="status">${echapper(annonce)}</span>${'<span aria-hidden="true"></span>'.repeat(4)}</div>`;
export const page = (contenu) => `<div class="studio-page">${messages()}${contenu}</div>`;
export const entete = (titre, sousTitre, actions = '') => `<header class="studio-entete"><div><h1>${echapper(titre)}</h1>${sousTitre ? `<p>${echapper(sousTitre)}</p>` : ''}</div>${actions ? `<div class="studio-actions">${actions}</div>` : ''}</header>`;
export const lienLigne = (href, ic, titre, detail, accent = false) => `<a class="studio-lien-ligne${accent ? ' est-accent' : ''}" href="${echapper(href)}"><span class="studio-icone"><wf-icon name="${ic}"></wf-icon></span><span><strong>${echapper(titre)}</strong><span class="studio-petit">${echapper(detail)}</span></span><wf-icon class="studio-chevron" name="chevron-right"></wf-icon></a>`;

// ---- Anomalies ----------------------------------------------------------------------------------

/** Détail technique replié : fichiers, pointeurs JSON et codes, pour qui corrige à la main. */
export const technique = (lignes, titre = 'Détail technique') => (lignes.length
  ? `<details class="studio-technique"><summary>${titre}</summary><ul>${lignes.map((l) => `<li><code>${echapper(l)}</code></li>`).join('')}</ul></details>`
  : '');
/** Texte d'un wf-flow : les lignes calculées par le serveur, échappées pour le HTML. */
export const flux = (texte, hauteur) => `<wf-flow height="${hauteur}">\n${echapper(texte || '')}\n</wf-flow>`;
/** Élément d'une liste d'attribut wf (columns="A|B") : « | » et « @ » protégés, sans HTML (l'attribut est échappé à part). */
export const elementListe = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`);
// Rendu d'un écran pour le regarder : son contenu est inerte (aucun champ ni bouton atteignable ni annoncé comme
// utilisable), avec une phrase pour les lecteurs d'écran à la place des contrôles ; le cadre, lui, défile encore.
export const fenetreInerte = (html, titre) => `<p class="wf-sr">${echapper(`Aperçu figé de l'écran « ${titre ?? ''} » : ses champs et ses boutons ne sont pas utilisables ici.`)}</p><div class="studio-fenetre"><div inert aria-hidden="true">${html}</div></div>`;

/**
 * Amène un élément en haut de la fenêtre, sous la barre du haut quand elle est collante (entre 721 et 900 px, la
 * colonne et la fiche s'empilent mais la barre reste collée en haut ; sous 720 px, elle défile avec la page).
 * scrollIntoView seul le placerait sous la barre, invisible (relecture de l'étape 5).
 */
export function amenerEnHaut(el) {
  if (!el) return;
  const barre = document.querySelector('.wf-layout-header');
  const collante = barre && getComputedStyle(barre).position === 'sticky';
  const marge = collante ? barre.getBoundingClientRect().height + 16 : 16;
  scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + scrollY - marge) });
}
