// Studio, client : « Expliquer un droit », second onglet de la vue « Droits » (maquette UX-B,
// docs/design/maquettes/UX-A-B-C-L5). Une question en quatre choix, gardée dans l'adresse ; la réponse et le
// raisonnement viennent du serveur (src/studio/explication.js, sur le moteur de référence). Rien n'est accordé ici.
import { adresseDe } from '../adresses.js';
import { echapper as echapperTexte, elementFil, messages, pluriel } from './commun.js';
import { etat } from './etat.js';

/** Texte échappé, aux guillemets insécables (la réponse est en grand : « ne doit pas finir une ligne). */
const echapper = (t) => echapperTexte(t).replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»');

/** Au-delà, l'arbre ne montre que les structures couvertes, celle de la personne et celle de l'enregistrement. */
const ARBRE_ENTIER = 30;
const REPONSES = { oui: ['Oui', 'reussi'], non: ['Non', 'echoue'], inconnue: ['On ne sait pas', 'reserve'] };
const lienQuestion = (choix) => adresseDe({ sorte: 'explication', ...choix });

/** « Matrice | Expliquer un droit », en tête de la vue « Droits ». */
export const ongletsDroits = (actif) => `<nav class="studio-droits-onglets" aria-label="Manière de lire les droits"><a href="#/modele/droits"${actif === 'matrice' ? ' aria-current="page"' : ''}>Matrice</a><a href="${lienQuestion({})}"${actif === 'expliquer' ? ' aria-current="page"' : ''}>Expliquer un droit</a></nav>`;

/** Lien « Expliquer » d'une ligne rôle et objet, dans une cellule de tableau. */
export const lienExpliquer = (role, objet, precision) => `<a class="studio-expliquer" href="${echapper(lienQuestion({ role, objet }))}" aria-label="${echapper(`Expliquer : ${precision}`)}">Expliquer</a>`.replace(/\|/g, '\\|');

/** Les premières lignes d'une liste, le reste replié ; balise : ul et sa classe. */
function listeRepliable(lignes, max, autre, autres, classe = '') {
  const ul = (l) => `<ul${classe ? ` class="${classe}"` : ''}>${l.join('')}</ul>`;
  if (lignes.length <= max + 1) return ul(lignes);
  return `${ul(lignes.slice(0, max))}<details><summary>${pluriel(lignes.length - max, autre, autres)}</summary>${ul(lignes.slice(max))}</details>`;
}

/** Choix courants de la question, tels que l'adresse les écrit. */
const choixCourants = (x) => ({ personne: x.demande.persona, objet: x.demande.entite, action: x.demande.action, enregistrement: x.demande.enregistrement, structure: x.demande.structure });

/** Choix possibles de chaque liste, dans l'ordre montré : [{ valeur, texte }]. */
function options(x) {
  const c = x.choix;
  const homonymes = new Set(c.entites.map((e) => e.label).filter((l, i, t) => t.indexOf(l) !== i));
  return {
    personne: c.personas.map((p) => ({ valeur: p.id, texte: p.label })),
    objet: c.entites.map((e) => ({ valeur: e.ref, texte: homonymes.has(e.label) ? `${e.label} (${e.module})` : e.label })),
    action: c.actions.map((a) => ({ valeur: a.id, texte: a.label })),
    enregistrement: c.enregistrements.map((r) => ({ valeur: r.id, texte: r.etat ? `${r.label} (${r.etat})` : r.label })),
    structure: c.structures.map((s) => ({ valeur: s.cle, texte: s.label })),
  };
}

/** Un choix de la question : l'adresse change, la page relit la réponse. Un autre objet prend son premier enregistrement. */
export function choisirDansLaQuestion(cle, index) {
  const x = etat.explication;
  const valeur = x && options(x)[cle]?.[index]?.valeur;
  if (!valeur) return;
  location.hash = lienQuestion({ ...choixCourants(x), ...(cle === 'objet' ? { enregistrement: null, structure: null } : {}), [cle]: valeur });
}

function question(x) {
  const toutes = options(x);
  const courants = choixCourants(x);
  const liste = (cle, label) => (toutes[cle].length ? `<wf-select data-explication-choix="${cle}" label="${label}" options="${echapper(toutes[cle].map((o) => `${o.valeur === courants[cle] ? '*' : ''}${elementFil(o.texte)}`).join('|'))}"></wf-select>` : '');
  return `<section class="studio-bon-carte" aria-label="Question"><div class="studio-explication-question">
${liste('personne', 'Personne du jeu d\'essai')}${liste('objet', 'Objet')}${liste('action', 'Action')}${liste('enregistrement', 'Enregistrement')}${liste('structure', 'Dans quelle structure ?')}
</div>${x.choix.enPlus ? `<p class="studio-petit">${pluriel(x.choix.enPlus, 'enregistrement')} de plus dans le jeu d'essai, non proposés ici.</p>` : ''}</section>`;
}

function etape(s, i) {
  const [icone, etatVisuel] = { oui: ['check', 'reussi'], 'sans-effet': ['check', 'reussi'], non: ['x', 'echoue'], inconnu: ['warning', 'reserve'] }[s.etat] ?? [null, 'attente'];
  const lu = { oui: 'favorable', 'sans-effet': 'sans effet', non: 'bloque', inconnu: 'on ne sait pas' }[s.etat] ?? 'non examinée';
  const role = (r) => `<li><span class="studio-bon-statut est-${r.ok === true ? 'reussi' : r.ok === false ? 'echoue' : 'reserve'}">${r.ok === true ? 'Oui' : r.ok === false ? 'Non' : '?'}</span><span>${r.adresse ? `<a href="${echapper(r.adresse)}">${echapper(r.label)}</a>` : `<strong>${echapper(r.label)}</strong>`} <span class="studio-petit">${echapper(r.phrase)}</span></span></li>`;
  return `<li class="studio-explication-etape est-${s.etat}" data-etape="${s.cle}" data-etat="${s.etat}">
<span class="studio-bon-rang est-${etatVisuel}">${icone ? `<wf-icon name="${icone}"></wf-icon>` : i + 1}<span class="wf-sr">${lu}</span></span>
<div><h3>${echapper(s.titre)}</h3><p>${echapper(s.phrase)}</p>${s.roles.length ? listeRepliable([...s.roles].sort((a, b) => (b.ok === true) - (a.ok === true)).map(role), 4, 'autre rôle', 'autres rôles') : ''}</div>
${s.adresse ? `<a class="studio-petit" href="${echapper(s.adresse)}">Voir le cycle</a>` : ''}</li>`;
}

function arbre(x) {
  if (!x.arbre) return `<section class="studio-bon-section"><h2>Structures couvertes</h2><p class="studio-petit">Cet objet n'est pas réparti par structure.</p></section>`;
  const utiles = x.arbre.length > ARBRE_ENTIER ? x.arbre.filter((s) => s.couverte || s.sienne || s.enregistrement) : x.arbre;
  const n = x.arbre.length - utiles.length;
  const ligne = (s) => `<li class="${s.enregistrement ? 'est-visee' : ''}${s.couverte ? '' : ' est-hors'}" style="--profondeur: ${Number(s.profondeur) || 0}"><span class="studio-bon-statut est-reussi">${s.couverte ? '<wf-icon name="check"></wf-icon><span class="wf-sr">couverte</span>' : ''}</span><span>${echapper(s.label)}</span><span class="studio-petit">${[s.sienne ? 'sa structure' : '', s.enregistrement ? (x.demande.action === 'creer' ? 'la structure choisie' : 'l\'enregistrement') : ''].filter(Boolean).join(', ')}</span></li>`;
  return `<section class="studio-bon-section" data-explication-arbre><h2>Structures couvertes</h2>
<p class="studio-petit">${x.arbre.some((s) => s.couverte) ? 'Où cette personne voit des enregistrements de cet objet, tous rôles réunis.' : 'Aucune structure pour cet objet.'}</p>
<ul class="studio-liste studio-explication-arbre">${utiles.map(ligne).join('')}</ul>${n > 0 ? `<p class="studio-petit">et ${pluriel(n, 'autre structure', 'autres structures')}, non couvertes.</p>` : ''}</section>`;
}

const qui = (x) => `<section class="studio-bon-section" data-explication-qui><h2>Qui peut le faire ?</h2>
<p class="studio-petit">${x.qui.length ? `${pluriel(x.qui.length, 'personne')} du jeu d'essai.` : 'Personne dans le jeu d\'essai, dans l\'état actuel des données.'}</p>
${x.qui.length ? listeRepliable(x.qui.map((p) => `<li><a href="${echapper(lienQuestion({ ...choixCourants(x), personne: p.id }))}"><span>${echapper(p.label)}</span>${p.structure ? `<span class="studio-petit">${echapper(p.structure)}</span>` : ''}</a></li>`), 8, 'autre personne', 'autres personnes', 'studio-liste studio-explication-qui') : ''}</section>`;

function remede(x) {
  const r = x.remede;
  if (!r) return '';
  const ouvrir = r.role?.adresse ? `<wf-button secondary href="${echapper(r.role.adresse)}">Ouvrir le rôle « ${echapper(r.role.libelle)} »</wf-button>` : '';
  const demander = r.role?.element ? `<wf-button secondary data-action="proposer" data-element="${echapper(JSON.stringify(r.role.element))}">Demander ce changement à l'assistant</wf-button>` : '';
  return `<section class="studio-bon-section" data-explication-remede><h2>Pour que la réponse change</h2><p>${echapper(r.texte)}</p>${ouvrir || demander ? `<div class="studio-actions">${ouvrir}${demander}</div>` : ''}<p class="studio-petit">Rien ne change ici : cette page explique, elle n'accorde rien.</p></section>`;
}

const VIDES = {
  essai: ['Il faut au moins une personne pour expliquer un droit', 'L\'explication part d\'une personne, de sa structure et de ses rôles. Ajoutez-les au jeu d\'essai.'],
  droits: ['Aucun rôle ne donne de droit sur un objet', 'Donnez d\'abord un accès à un rôle, dans la matrice.'],
};

function corps(x) {
  if (!x) return '<p class="studio-petit" role="status">Recherche de la réponse…</p>';
  if (x.indisponible === 'modele') return `<wf-alert variant="warning" title="Le modèle a ${pluriel(x.erreurs, 'erreur')}" data-explication-indisponible>Les droits ne peuvent pas être expliqués tant qu'il n'est pas valide. <a href="#/anomalies">Voir les anomalies</a></wf-alert>`;
  if (x.indisponible) return `<wf-empty title="${echapper(VIDES[x.indisponible][0])}" icon="shield" data-explication-indisponible>${echapper(VIDES[x.indisponible][1])}</wf-empty>`;
  if (x.vide) return `${question(x)}<wf-empty title="Aucun enregistrement de cet objet" icon="box">Le jeu d'essai n'en contient pas. Choisissez « Créer », ou un autre objet.</wf-empty>`;
  const [mot, couleur] = REPONSES[x.reponse];
  return `${question(x)}
<div class="studio-explication-corps"><div>
<section aria-live="polite" data-explication-reponse="${x.reponse}"><p class="studio-petit">${echapper(x.question)}</p><p class="studio-explication-reponse"><span class="studio-bon-verdict est-${couleur}">${mot}${x.suite ? ',' : ''}</span> ${echapper(x.suite)}</p><p>${echapper(x.message)}</p></section>
${x.etapes.length ? `<section aria-label="Raisonnement"><ol class="studio-liste studio-explication-etapes">${x.etapes.map(etape).join('')}</ol></section>` : '<p class="studio-petit">Le raisonnement détaillé n\'est pas disponible pour ce cas : la réponse est celle de l\'aperçu.</p>'}
${remede(x)}
</div><aside aria-label="La personne, ses structures et qui d'autre peut">
<section class="studio-bon-signature"><h2>${echapper(x.personne.label)}</h2>${x.personne.structure ? `<p class="studio-petit">Rattachement : ${echapper(x.personne.structure)}</p>` : ''}${x.personne.roles.length ? x.personne.roles.map((r) => `<p>Rôle : ${echapper(r)}</p>`).join('') : '<p>Aucun rôle</p>'}</section>
${arbre(x)}
${qui(x)}
</aside></div>`;
}

export const vueExplication = () => `<div class="studio-page studio-explication" data-vue-explication>${messages()}
<header class="studio-entete"><div><h1>Droits</h1><p>Qui peut faire quoi, et pourquoi. Les réponses viennent du jeu d'essai.</p></div>${ongletsDroits('expliquer')}</header>
${corps(etat.explication)}
</div>`;
