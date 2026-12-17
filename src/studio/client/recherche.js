// Studio, client : recherche dans le modèle (docs/conception-studio-echelle.md, décision 4 ; composant « Recherche »
// du système de design). Le champ est dans la barre du haut (cadre.js) ; les résultats, groupés par sorte, dans un
// panneau à part, hors des zones dessinées (le flux ne l'efface pas). Touche « / » pour y aller, flèches pour
// parcourir les résultats, Entrée pour ouvrir le plus proche, Échap pour fermer. GET /api/modele/recherche?q=.
import { adresseDe } from '../adresses.js';
import { appeler } from './api.js';
import { echapper, pluriel } from './commun.js';
import { etat } from './etat.js';
import { libelleModule, normaliser } from './modele.js';

const ATTENTE = 120; // ms entre la dernière frappe et la demande
let minuterie = null;
let derniere = null; // dernière réponse montrée
let sorteChoisie = null; // sorte à laquelle l'analyste a restreint la recherche (« et N autres » d'un groupe)
let numero = 0; // rang de la dernière demande (une réponse plus ancienne est ignorée)

const champ = () => document.querySelector('wf-input[data-recherche] input');
function panneau() {
  let p = document.getElementById('studio-recherche-resultats');
  if (!p) {
    p = document.createElement('div');
    p.id = 'studio-recherche-resultats';
    p.className = 'studio-recherche-resultats';
    p.setAttribute('data-recherche-resultats', '');
    p.setAttribute('role', 'region');
    p.setAttribute('aria-label', 'Résultats de la recherche');
    p.hidden = true;
    document.body.append(p);
  }
  return p;
}
export const rechercheOuverte = () => !panneau().hidden;

/** Adresse d'un résultat (calculée côté client si le serveur ne l'a pas mise). */
const adresseResultat = (x) => x.adresse ?? adresseDe(x);
/** Ce qui situe un résultat : son entité, son cycle, son module. */
function situer(x) {
  const ou = x.module ? libelleModule(x.module) : 'application';
  if (x.sorte === 'enumeration') return `liste de valeurs · ${ou}`;
  if (x.sorte === 'membre') return `champ de ${x.entiteLabel ?? x.entite} · ${ou}`;
  if (x.sorte === 'transition') return `transition de ${x.cycleLabel ?? x.cycle} · ${ou}`;
  if (x.sorte === 'regle') return `règle de « ${x.fonctionnaliteLabel ?? x.fonctionnalite} » · ${ou}`;
  if (x.sorte === 'cycle') return `${x.fonctionnaliteLabel ?? x.fonctionnalite} · ${ou}`;
  if (x.sorte === 'structure') return [x.niveauLabel, x.nom, 'structure du jeu d\'essai'].filter(Boolean).join(' · ');
  if (x.catalogue) return `module du catalogue ${x.module}`;
  return x.nom !== x.label ? `${x.nom} · ${ou}` : ou;
}
/**
 * Résultat qu'ouvre Entrée : le premier montré qui a une adresse. Le serveur range devant le groupe qui porte un
 * libellé égal au texte cherché, si bien que la marque et l'ordre affiché ne se contredisent pas.
 */
const meilleur = (r) => (r?.resultats ?? []).find(adresseResultat) ?? null;

function rendre(r) {
  if (r.erreur) return `<p class="studio-petit" role="status">${echapper(`Recherche impossible : ${r.erreur}`)}</p>`;
  const premier = meilleur(r);
  const libelleSorte = r.sorte ? r.groupes[0]?.libelle ?? r.sorte : null;
  const montres = r.resultats.length;
  const statut = !r.total ? `Aucun résultat pour « ${r.q} »${libelleSorte ? ` (${libelleSorte})` : ''}`
    : `${pluriel(r.total, 'résultat')}${libelleSorte ? ` (${libelleSorte})` : ''} pour « ${r.q} »${r.total > montres ? ` : ${pluriel(montres, 'montré')}` : ''}`;
  const toutes = r.sorte ? '<p class="studio-recherche-sortes"><button type="button" class="studio-lien-bouton" data-recherche-sorte="">Chercher dans toutes les sortes</button></p>' : '';
  const groupes = r.groupes.map((g) => {
    const lignes = r.resultats.filter((x) => x.sorte === g.sorte).map((x) => {
      const a = adresseResultat(x);
      const contenu = `<strong>${echapper(x.label)}</strong><span class="studio-petit">${echapper(situer(x))}</span>`;
      return `<li>${a ? `<a href="${echapper(a)}" data-resultat${x === premier ? ' class="est-premier" aria-describedby="studio-recherche-entree"' : ''}>${contenu}</a>` : `<span class="studio-recherche-sans-vue">${contenu}</span>`}</li>`;
    }).join('');
    const autres = !r.sorte && g.nombre > g.montres ? `<li><button type="button" class="studio-lien-bouton" data-recherche-sorte="${echapper(g.sorte)}">${echapper(`et ${pluriel(g.nombre - g.montres, 'autre')} : les voir`)}</button></li>` : '';
    return `<section class="studio-recherche-groupe" data-recherche-groupe="${echapper(g.sorte)}"><h2>${echapper(`${g.libelle} (${g.nombre})`)}</h2><ul>${lignes}${autres}</ul></section>`;
  }).join('');
  return `<p class="studio-petit" role="status" aria-live="polite" data-recherche-statut>${echapper(statut)}</p>${toutes}${premier ? '<p class="wf-sr" id="studio-recherche-entree">Ouvert par Entrée depuis le champ de recherche</p>' : ''}${groupes}`;
}

function placer(p) {
  const c = champ();
  if (!c) return;
  const z = c.getBoundingClientRect();
  const largeur = Math.min(Math.max(z.width, 380), innerWidth - 16);
  p.style.top = `${Math.round(z.bottom + 4)}px`;
  p.style.left = `${Math.round(Math.max(8, Math.min(z.left, innerWidth - largeur - 8)))}px`;
  p.style.width = `${Math.round(largeur)}px`;
}

function montrer(r) {
  derniere = r;
  const p = panneau();
  p.innerHTML = rendre(r);
  placer(p);
  p.hidden = false;
  champ()?.setAttribute('aria-expanded', 'true');
}

async function lancer(texte) {
  const n = ++numero;
  let r;
  const q = `q=${encodeURIComponent(texte)}${sorteChoisie ? `&sorte=${encodeURIComponent(sorteChoisie)}` : ''}`;
  try { r = await appeler('GET', `/api/modele/recherche?${q}`); } catch (x) { r = { q: texte, erreur: x.message }; }
  if (n !== numero) return null;
  montrer(r);
  return r;
}

/** Saisie dans le champ : la demande part après une courte attente ; un champ vide ferme le panneau. */
export function saisirRecherche(texte) {
  etat.recherche = texte;
  sorteChoisie = null;
  clearTimeout(minuterie);
  if (!normaliser(texte)) { numero += 1; fermerRecherche(); return; }
  minuterie = setTimeout(() => lancer(texte), ATTENTE);
}

/** Ferme le panneau ; `vider` efface aussi le texte cherché (après avoir ouvert un résultat). */
export function fermerRecherche({ vider = false } = {}) {
  clearTimeout(minuterie);
  const p = document.getElementById('studio-recherche-resultats');
  if (p) { p.hidden = true; p.innerHTML = ''; }
  champ()?.setAttribute('aria-expanded', 'false');
  if (vider) {
    numero += 1;
    etat.recherche = '';
    derniere = null;
    sorteChoisie = null;
    const c = champ();
    if (c) c.value = '';
  }
}

/** Entrée dans le champ : ouvre le résultat le plus proche (la demande part tout de suite si elle n'est pas faite). */
async function ouvrirPremier() {
  clearTimeout(minuterie);
  const texte = champ()?.value ?? '';
  if (!normaliser(texte)) return;
  const r = derniere && derniere.q === texte && !derniere.erreur ? derniere : await lancer(texte);
  const choisi = meilleur(r);
  if (!choisi) return;
  const a = adresseResultat(choisi);
  etat.focusFiche = true;
  if (location.hash === a) { fermerRecherche({ vider: true }); return; }
  location.hash = a;
}

const liens = () => [...panneau().querySelectorAll('a[data-resultat], button[data-recherche-sorte]')];

/** « et N autres » d'un groupe : la recherche est relancée sur cette sorte seule (ou sur toutes, sorte vide). */
async function restreindre(sorte) {
  sorteChoisie = sorte || null;
  const r = await lancer(champ()?.value ?? derniere?.q ?? '');
  if (r) (liens().find((x) => x.matches('a[data-resultat]')) ?? liens()[0])?.focus();
}

document.addEventListener('input', (ev) => {
  if (ev.target.closest('wf-input[data-recherche]')) saisirRecherche(ev.target.value);
});
document.addEventListener('keydown', (ev) => {
  const dansChamp = ev.target.closest?.('wf-input[data-recherche]');
  if (dansChamp) {
    if (ev.key === 'Enter') { ev.preventDefault(); ouvrirPremier(); return; }
    if (ev.key === 'ArrowDown' && rechercheOuverte()) { ev.preventDefault(); liens()[0]?.focus(); return; }
    if (ev.key === 'Escape' && rechercheOuverte()) { ev.preventDefault(); fermerRecherche(); return; }
    return;
  }
  if (ev.target.closest?.('[data-recherche-resultats]')) {
    const l = liens();
    const i = l.indexOf(document.activeElement);
    if (ev.key === 'ArrowDown') { ev.preventDefault(); l[Math.min(i + 1, l.length - 1)]?.focus(); return; }
    if (ev.key === 'ArrowUp') { ev.preventDefault(); if (i <= 0) champ()?.focus(); else l[i - 1].focus(); return; }
    if (ev.key === 'Escape') { ev.preventDefault(); fermerRecherche(); champ()?.focus(); return; }
    return;
  }
  // « / » hors d'un champ : va à la recherche.
  if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.target.closest?.('input, textarea, select, [contenteditable]')) {
    const c = champ();
    if (c) { ev.preventDefault(); c.focus(); c.select(); }
  }
});
document.addEventListener('click', (ev) => {
  if (!rechercheOuverte()) return;
  if (ev.target.closest('a[data-resultat]')) { etat.focusFiche = true; return; }
  const b = ev.target.closest('button[data-recherche-sorte]');
  if (b) { ev.preventDefault(); restreindre(b.dataset.rechercheSorte); return; }
  if (!ev.target.closest('[data-recherche-resultats], wf-input[data-recherche]')) fermerRecherche();
});
addEventListener('resize', () => { if (rechercheOuverte()) placer(panneau()); });
