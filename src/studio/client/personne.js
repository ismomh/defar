// Studio, client : « voir en tant que » (décision 12 de docs/conception-studio-echelle.md, section 10). Pour un
// persona du jeu d'essai : sa structure de rattachement, puis chacun de ses rôles, groupés par rôle applicatif,
// avec sa condition de rattachement (remplie ou non) et sa portée effective, c'est-à-dire les structures qu'elle
// couvre pour lui. Rien n'est simulé : le rattachement est celui du jeu d'essai (personneDuJeuDEssai, côté serveur).
// Partagé par la vue « Structures », l'aperçu d'un écran du modèle et l'aperçu d'une proposition.
import { adresseDe } from '../adresses.js';
import { echapper, pluriel } from './commun.js';
import { etat } from './etat.js';

/** Structures montrées par portée avant « et N autres ». */
const MONTREES = 6;

const libelleStructure = (cle) => etat.structures?.structures?.find((x) => x.cle === cle)?.libelle ?? cle;
const lienStructure = (cle, texte = libelleStructure(cle)) => `<a href="${echapper(adresseDe({ sorte: 'structure', nom: cle }))}">${echapper(texte)}</a>`;

function ensemble(r) {
  if (!r.vaut) return '';
  if (!r.ensemble) return '';
  if (r.ensemble.tout) return ', soit toutes les structures';
  const s = r.ensemble.structures ?? [];
  if (!s.length) return ', soit aucune structure';
  const premieres = s.slice(0, MONTREES).map((c, i) => lienStructure(c, r.ensemble.libelles?.[i] ?? libelleStructure(c))).join(', ');
  return `, soit ${premieres}${s.length > MONTREES ? echapper(`, et ${pluriel(s.length - MONTREES, 'autre')}`) : ''}`;
}

function role(r) {
  const etiquettes = [
    r.reserve && `<span class="studio-etiquette ${r.vaut ? 'est-neutre' : 'est-suppression'}">${echapper(r.vaut ? r.reserve : `écarté : ${r.reserve}`)}</span>`,
  ].filter(Boolean).join(' ');
  const portee = r.portee ? `<span class="studio-petit">${echapper(`portée : ${r.portee.charAt(0).toLowerCase()}${r.portee.slice(1)}`)}${ensemble(r)}</span>` : r.vaut ? '<span class="studio-petit">sans portée : toutes les données que ses droits ouvrent</span>' : '';
  return `<li data-role-personne="${echapper(`${r.module}:${r.nom}`)}"${r.vaut ? '' : ' data-ecarte'}><a href="${echapper(adresseDe({ sorte: 'role', module: r.module, nom: r.nom }))}">${echapper(r.label)}</a> ${etiquettes} ${portee}</li>`;
}

/** Panneau « voir en tant que » d'un persona (null : rien à montrer, le projet n'a pas d'organisation). */
export function panneauPersonne(p) {
  if (!p) return '';
  const ou = p.structure
    ? `rattachement : ${lienStructure(p.structure.cle, p.structure.libelle)}${p.structure.niveauLabel ? ` <span class="studio-petit">${echapper(`(${p.structure.niveauLabel})`)}</span>` : ''}`
    : '<span class="studio-etiquette est-suppression">sans rattachement dans le jeu d\'essai</span> : ses rôles réservés ne valent pas, ses portées ne couvrent aucune structure';
  const groupes = (p.rolesApplicatifs ?? []).map((g) => `<li>${g.nom ? `<strong>${echapper(g.label)}</strong>` : '<strong>Rôles de module</strong>'}<ul class="studio-liens">${g.roles.map(role).join('')}</ul></li>`).join('');
  return `<section class="studio-personne" data-personne="${echapper(p.id)}" aria-label="${echapper(`Voir en tant que ${p.label}`)}">
  <p><strong>${echapper(p.label)}</strong> · ${ou}</p>
  ${groupes ? `<ul class="studio-personne-roles">${groupes}</ul>` : '<p class="studio-petit">Aucun rôle dans le jeu d\'essai.</p>'}
</section>`;
}

/**
 * Recherche sur les personas d'un sélecteur « Vu par » (décision 12 : le sélecteur devient une recherche) : un champ
 * qui masque, dans le wf-select voisin, les personas dont le libellé (structure comprise) ne contient pas le texte.
 * Les rangs des options ne changent pas : le choix se lit toujours par l'indice dans la liste des personas.
 */
export const champRecherchePersona = (n) => (n > 6
  ? `<wf-input type="search" class="studio-cherche-persona" data-cherche-persona label="Chercher une personne" placeholder="Nom, rôle ou structure"></wf-input><p class="wf-sr" role="status" aria-live="polite" data-cherche-persona-annonce></p>`
  : '');

const normaliser = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Filtre les options du sélecteur voisin du champ de recherche. Le persona montré, s'il ne correspond pas, est masqué
 * comme les autres : la première personne qui correspond est alors présélectionnée (sans recalculer l'aperçu), et
 * Entrée la choisit (choisirPremierePersona). Vider le champ revient au persona montré.
 */
export function filtrerPersonas(hote, texte) {
  const zone = hote.closest('.studio-vu-par');
  const select = zone?.querySelector('wf-select select');
  if (!select) return;
  // Rang du persona montré, gardé tant que la recherche est en cours.
  if (select.dataset.montre === undefined) select.dataset.montre = String(select.selectedIndex);
  const montre = Number(select.dataset.montre);
  const t = normaliser(texte);
  const visibles = [];
  for (const o of select.options) {
    const garde = !t || normaliser(o.textContent).includes(t);
    o.hidden = !garde;
    if (garde) visibles.push(o);
  }
  if (!t) select.selectedIndex = montre;
  else if (select.options[montre]?.hidden && visibles.length) select.selectedIndex = visibles[0].index;
  else if (!select.options[montre]?.hidden) select.selectedIndex = montre;
  const annonce = zone.querySelector('[data-cherche-persona-annonce]');
  const premier = t && select.options[select.selectedIndex] && !select.options[select.selectedIndex].hidden && select.selectedIndex !== montre ? select.options[select.selectedIndex].textContent : null;
  if (annonce) {
    annonce.textContent = !t ? '' : !visibles.length ? 'Aucune personne ne correspond'
      : `${pluriel(visibles.length, 'personne correspond', 'personnes correspondent')}${premier ? ` ; Entrée pour choisir ${premier}` : ''}`;
  }
}

/** Entrée dans le champ de recherche : la première personne visible (présélectionnée) devient le persona montré. */
export function choisirPremierePersona(hote) {
  const zone = hote.closest('.studio-vu-par');
  const select = zone?.querySelector('wf-select select');
  if (!select) return false;
  const o = select.options[select.selectedIndex];
  const choisie = o && !o.hidden ? o : [...select.options].find((x) => !x.hidden);
  if (!choisie) return false;
  select.selectedIndex = choisie.index;
  delete select.dataset.montre;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** Libellé d'un persona dans « Vu par » : avec sa structure quand le projet a une organisation. */
export const libellePersona = (x) => (x.structure !== undefined ? `${x.label} · ${x.structure ? x.structure.libelle : 'sans rattachement'}` : x.label);
