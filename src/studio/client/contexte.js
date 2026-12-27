// Studio, client : barre de contexte et prise en main du Studio Web (docs/design/maquettes/UX-E/), sans effet dans le
// studio local. La barre dit quel projet on regarde, quel brouillon ou quelle version, et qui le modifie ; les fiches
// passent en lecture quand une autre personne a la main (saisie.js, enLecture). Une saisie en cours au moment où la main
// est reprise est gardée dans l'onglet, puis remise dans son champ quand la main se libère.
import { adresseDe } from '../adresses.js';
import { appelerStudio } from './api.js';
import { montrerAvis, remettreAvis, retirerAvis } from './avis.js';
import { echapper, pluriel } from './commun.js';
import { contenuPerime, dessiner } from './dessin.js';
import { etat, lectureWeb, racine } from './etat.js';
import { saisieEnCours } from './flux.js';
import { basculerNouveau, libelleDuPassage, nouveauServi } from './passage.js';

const GARDEE = 'defar-saisie-gardee';
const TRACES = {
  grille: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', bas: 'M6 9l6 6 6-6', crayon: 'M4 20l1-4L16.5 4.5l3 3L8 19zM14 7l3 3',
  jouer: 'M7 4.5v15l12-7.5z',
};
const trace = (nom, taille = 18) => `<svg width="${taille}" height="${taille}" viewBox="0 0 24 24" aria-hidden="true"><path d="${TRACES[nom]}"></path></svg>`;
export const heure = (iso) => { const d = new Date(iso); return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`; };
export const jour = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const prenom = (nom) => nom.split(' ')[0];
export const initiales = (nom) => nom.split(/[\s.@-]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
const adresse = () => `/studio/projets/${etat.projetWeb.id}`;

/** Redessine sans toucher au champ où l'on écrit. */
const redessiner = () => dessiner({ cadreSeul: saisieEnCours() && !document.activeElement.readOnly && Boolean(document.activeElement.closest('main')) });

let menu = null; // « projets », « contexte », « confirmation », « compte », ou rien
let projets = null; // liste du sélecteur, lue à son ouverture
let gardee = null; // { element, cle, libelle, avant, valeur } : saisie que la reprise de la main a interrompue
let avisReprise = null; // { par, le } : la main m'a été reprise
let avisLibre = null; // { titre, texte } : la main vient de se libérer
let brouillonVu = null; // brouillon pour lequel le contexte a été lu

// ---- Ce que la barre montre ------------------------------------------------------------------------------------

/** Le brouillon ou la version que l'on regarde, en mots ; `court` pour un écran étroit. */
function quoi() {
  const b = etat.projet.brouillon;
  const v = etat.projetWeb.version;
  if (b) {
    const nom = !v ? 'Premier brouillon' : `Brouillon, ${pluriel(b.etapes ?? 0, 'étape')}`;
    return { nom, court: 'Brouillon', origine: v ? `Il part de la version du ${jour(v.date)}, « ${v.phrase} », par ${v.par.nom}.` : 'Ce projet n\'a encore jamais été publié.' };
  }
  if (!v) return { nom: 'Jamais publié', court: 'Jamais publié', origine: 'Aucun brouillon en cours.' };
  return { nom: `Version du ${jour(v.date)}`, court: `Version du ${jour(v.date)}`, origine: `« ${v.phrase} ». Aucun brouillon en cours.` };
}

function panneauContexte(q) {
  const { main, moi, droit } = etat.projetWeb;
  const aMoi = main?.id === moi.id;
  const b = etat.projet.brouillon;
  if (menu === 'confirmation' && main && !aMoi) {
    const n = b?.etapes ?? 0;
    return `<section class="studio-bulle" role="alertdialog" aria-labelledby="reprise-titre" aria-describedby="reprise-texte">
<h2 id="reprise-titre">Reprendre la main à ${echapper(main.nom)} ?</h2>
<div id="reprise-texte"><p>Son travail est gardé : ${b ? `le brouillon conserve ${n > 1 ? `ses ${pluriel(n, 'étape')}` : 'son contenu'}, à son nom, et vous continuez à partir de là.` : 'aucun brouillon n\'est ouvert.'}</p><p class="studio-petit">Dernière saisie à ${heure(main.derniere)}. ${echapper(prenom(main.nom))} passera en lecture et verra que vous avez repris la main.</p></div>
<div class="studio-bulle-gestes"><button type="button" class="studio-bouton est-fort" data-web="reprendre">Reprendre la main</button><button type="button" class="studio-bouton est-nu" data-web="fermer">Annuler</button></div></section>`;
  }
  const texte = aMoi ? 'Les autres membres lisent et essaient pendant ce temps. La main se rend d\'elle-même après 30 minutes sans saisie.'
    : etat.projetWeb.archive ? 'Ce projet est archivé : vous pouvez le lire, l\'essayer et exporter ses versions. Pour le modifier, demandez à l\'administrateur du studio de le rouvrir.'
    : droit === 'lecteur' ? 'Votre droit sur ce projet est Lecteur : vous lisez et vous essayez.'
      : main ? (droit === 'responsable' ? `Dernière saisie à ${heure(main.derniere)}. En tant que responsable, vous pouvez reprendre la main.` : 'Vous lisez et vous essayez. Un avis vous le dira dès que la main se libérera.')
        : `${b ? 'Votre première saisie prend la main.' : 'Votre première saisie ouvre un brouillon et prend la main.'}${b ? ' Vous pouvez aussi la prendre maintenant.' : ''}${etat.projetWeb.demande ? ' Cela annule la demande de publication en attente.' : ''}`;
  const geste = aMoi ? ['rendre', 'Rendre la main'] : main && droit === 'responsable' ? ['confirmer', 'Reprendre la main…'] : !main && droit !== 'lecteur' && b ? ['prendre', 'Prendre la main'] : null;
  return `<section class="studio-bulle" aria-label="Version et prise en main">
<div><h2 class="studio-bulle-sur">Ce que vous voyez</h2><p><strong>${echapper(q.nom)}</strong></p><p class="studio-petit">${echapper(q.origine)}</p>${b ? '<p><a href="#/brouillon" data-web-lien>Voir les étapes du brouillon</a></p>' : ''}</div>
<div class="studio-bulle-suite"><h2 class="studio-bulle-sur">Qui modifie</h2><p><strong>${aMoi ? `Vous, depuis ${heure(main.depuis)}` : main ? `${echapper(main.nom)}, depuis ${heure(main.depuis)}` : 'Personne pour l\'instant'}</strong></p><p class="studio-petit">${echapper(texte)}</p>${geste ? `<p><button type="button" class="studio-bouton" data-web="${geste[0]}">${geste[1]}</button></p>` : ''}</div></section>`;
}

function listeProjets() {
  if (!projets) return '<nav class="studio-bulle est-liste" aria-label="Changer de projet"><p class="studio-petit">Lecture de vos projets…</p></nav>';
  const etatDe = (p) => {
    const qui = p.main ? (p.main.id === etat.projetWeb.moi.id ? 'vous modifiez' : `${prenom(p.main.nom)} modifie`) : 'personne ne modifie';
    return p.archive ? 'Archivé' : p.resume?.brouillon ? `Brouillon, ${qui}` : p.resume?.version ? `Version du ${jour(p.resume.version.date)}` : 'Jamais publié';
  };
  return `<nav class="studio-bulle est-liste" aria-label="Changer de projet">${projets.map((p) => `<a href="/p/${p.id}/"${p.id === etat.projetWeb.id ? ' aria-current="true"' : ''}><span>${echapper(p.libelle)}</span><span class="studio-petit">${echapper(etatDe(p))}</span></a>`).join('')}<hr><a href="/">Tous mes projets</a></nav>`;
}

function menuCompte() {
  const { moi } = etat.projetWeb;
  const theme = window.defarTheme;
  return `<div class="studio-bulle est-liste est-a-droite"><p><strong>${echapper(moi.nom)}</strong></p>${theme ? `<button type="button" data-web="theme">Passer au thème ${theme.sombre() ? 'clair' : 'sombre'}</button>` : ''}${nouveauServi() ? `<button type="button" data-web="nouveau">${libelleDuPassage()}</button>` : ''}${moi.administrateur ? '<a href="/administration/personnes">Administration du studio</a>' : ''}<a href="/agents">Agents connectés</a>${moi.motDePasse ? '<a href="/mot-de-passe">Changer mon mot de passe</a>' : ''}<button type="button" data-web="sortir">Se déconnecter</button></div>`;
}

const bouton = (nom, ouvert, contenu, attributs) => `<button type="button" data-web-menu="${nom}" aria-expanded="${ouvert}" ${attributs}>${contenu}</button>`;

/** Barre du haut du Studio Web. `page` : { nom, lien } de la page ouverte ; `recherche`, `etatModele`, `suite` : ceux du studio. */
export function barreWeb({ page, recherche, etatModele, suite }) {
  const { main, moi, droit } = etat.projetWeb;
  const q = quoi();
  const nom = etat.projetWeb.libelle;
  const aMoi = main?.id === moi.id;
  const qui = aMoi ? 'Vous modifiez' : main ? `${prenom(main.nom)} modifie` : etat.projetWeb.archive ? 'Archivé' : droit === 'lecteur' && !etat.projet.brouillon ? 'Lecture' : 'Personne ne modifie';
  const contexteOuvert = menu === 'contexte' || menu === 'confirmation';
  return `<a class="studio-ctl" href="/" aria-label="Mes projets" title="Mes projets">${trace('grille')}</a>
<div class="studio-menu-web">${bouton('projets', menu === 'projets', `<strong>${echapper(nom)}</strong>${trace('bas', 12)}`, `class="studio-ctl" aria-label="${echapper(`${nom}, changer de projet`)}"`)}${menu === 'projets' ? listeProjets() : ''}</div>
${page ? `<a class="studio-page-web" href="${echapper(page.lien)}">${echapper(page.nom)}</a>` : ''}
<div class="studio-menu-web">${bouton('contexte', contexteOuvert, `<span class="studio-quoi"><span class="studio-large">${echapper(q.nom)}</span><span class="studio-court">${echapper(q.court)}</span></span>${aMoi ? trace('crayon', 14) : main ? `<span class="studio-avatar est-petit" aria-hidden="true">${echapper(initiales(main.nom))}</span>` : ''}<strong>${echapper(qui)}${main && !aMoi ? `<span class="studio-large"> depuis ${heure(main.depuis)}</span>` : ''}</strong>`, `class="studio-ctl est-borde" aria-label="${echapper(`${q.nom}. ${aMoi ? 'Vous modifiez' : main ? `${main.nom} modifie depuis ${heure(main.depuis)}` : etat.projetWeb.archive ? 'Projet archivé' : 'Personne ne modifie'}. Voir le détail`)}"`)}${contexteOuvert ? panneauContexte(q) : ''}</div>
<span class="studio-ressort"></span>
${recherche}
${etatModele}
<button type="button" class="studio-bouton est-essai" data-action="essayer" aria-label="Essayer">${trace('jouer', 12)}<span class="studio-pas-telephone">Essayer</span></button>
${suite}
<div class="studio-menu-web">${bouton('compte', menu === 'compte', `<span class="studio-avatar" aria-hidden="true">${echapper(initiales(moi.nom))}</span>`, `class="studio-ctl" aria-label="Compte de ${echapper(moi.nom)}"`)}${menu === 'compte' ? menuCompte() : ''}</div>`;
}

/** Publier le brouillon : d'un geste dans le studio local ; par la page « Publier » dans le Studio Web. */
export function boutonPublier(erreurs) {
  const w = etat.projetWeb;
  if (!w) return `<wf-button primary icon="upload" data-action="brouillon-publier"${erreurs ? ' disabled' : ''}>Publier dans le projet</wf-button>`;
  if (w.droit === 'lecteur') return '';
  const libelle = w.droit === 'responsable' ? (w.demande ? 'Relire et publier' : 'Publier…') : w.demande ? 'Voir la demande' : 'Demander la publication…';
  return `<wf-button primary icon="upload" href="#/publier">${libelle}</wf-button>`;
}
export const noteDeDemande = () => { const d = etat.projetWeb?.demande; return d ? `<p class="studio-note est-info">${echapper(d.par.nom)} demande la publication : « ${echapper(d.phrase)} ».</p>` : ''; };

/** Raison de la lecture, en tête d'une fiche. */
export function raisonLecture() {
  const { main, droit } = etat.projetWeb;
  if (lectureWeb() === 'retire') return '<p class="studio-raison" data-raison><strong>Vous n\'êtes plus membre de ce projet.</strong></p>';
  if (lectureWeb() === 'archive') return '<p class="studio-raison" data-raison><strong>Ce projet est archivé.</strong> Vous pouvez le lire, l\'essayer et exporter ses versions.</p>';
  if (lectureWeb() === 'lecteur') return `<p class="studio-raison" data-raison><strong>${etat.projet.brouillon ? 'Vous lisez le brouillon.' : 'Vous lisez la version de référence.'}</strong> Votre droit sur ce projet est Lecteur : vous lisez et vous essayez.</p>`;
  if (avisReprise) return `<p class="studio-raison" data-raison><strong>Lecture.</strong> ${echapper(main.nom)} modifie ce projet depuis ${heure(main.depuis)}.</p>`;
  return `<p class="studio-raison" data-raison><strong>${echapper(main.nom)} modifie ce projet depuis ${heure(main.depuis)}.</strong> Les champs se rouvriront dès que la main sera libre.${droit === 'responsable' ? ' <button type="button" class="studio-lien" data-web="confirmer">Reprendre la main…</button>' : ''}</p>`;
}

// ---- Après chaque dessin -----------------------------------------------------------------------------------------

/** Gestes qui écrivent, hors des surfaces de saisie (celles-ci suivent enLecture d'elles-mêmes). */
const ECRITURES = ['accepter', 'accepter-brouillon', 'refuser', 'recalculer', 'refaire-assistant', 'annuler-saisie', 'refaire-saisie', 'approuver-rendu', 'brouillon-abandonner', 'brouillon-ouvrir', 'brouillon-revenir', 'brouillon-revenir-confirmer', 'conv-envoyer', 'conv-arreter', 'hypothese-confirmer', 'hypothese-rejet-saisir', 'hypothese-rejeter', 'preparer', 'creation-creer', 'bon-fabriquer', 'bon-signer', 'proposer', 'revue-brouillon-demander', 'revue-demander', 'revue-retour', 'revue-retour-saisir', 'deposer-fichier-import', 'deposer-gabarit'];

export function apresDessin() {
  if (!etat.projetWeb) return;
  const lecture = lectureWeb();
  for (const b of racine.querySelectorAll('[data-action]')) {
    const a = b.dataset.action;
    const ferme = ECRITURES.includes(a) && lecture;
    if (ferme && !b.hasAttribute('disabled')) {
      b.setAttribute('disabled', '');
      b.setAttribute('data-verrou', '');
      b.title = lecture === 'main' ? `${etat.projetWeb.main.nom} modifie ce projet` : lecture === 'retire' ? 'Vous n\'êtes plus membre de ce projet' : lecture === 'archive' ? 'Ce projet est archivé' : 'Votre droit sur ce projet est Lecteur';
    } else if (!ferme && b.hasAttribute('data-verrou')) for (const x of ['disabled', 'data-verrou', 'title']) b.removeAttribute(x);
  }
  remettreAvis();
  // Un brouillon ouvert, publié ou abandonné change ce dont la barre parle.
  const b = etat.projet?.brouillon?.id ?? null;
  if (b !== brouillonVu) { brouillonVu = b; lireContexte().catch(() => {}); }
}

/** Relit le contexte (droit, version, main) ; redessine s'il a changé. */
export async function lireContexte() {
  const avant = JSON.stringify(etat.projetWeb);
  const p = await appelerStudio('GET', adresse());
  etat.projetWeb = { ...etat.projetWeb, ...p };
  if (JSON.stringify(etat.projetWeb) !== avant) { avertir(); redessiner(); }
}

/** La personne vient d'être retirée du projet : ce qui est à l'écran reste, sa saisie en cours se recopie. */
export function surRetrait() {
  if (!etat.projetWeb || etat.projetWeb.retire) return;
  garderSaisie();
  etat.projetWeb = { ...etat.projetWeb, retire: true, main: null };
  for (const nom of ['main', 'taille']) retirerAvis(nom);
  montrerAvis('retire', `<div class="studio-avis-texte" role="alert"><h2>Vous n'êtes plus membre de ce projet</h2><p>Un responsable vous en a retiré. Ce que vous avez enregistré est gardé dans le projet.</p>${gardee ? `<p>La saisie que vous étiez en train de faire n'y est pas : recopiez-la si vous en avez besoin.</p>${extrait()}` : ''}<p class="studio-petit">Pour y revenir, demandez à un responsable du projet de vous y ajouter.</p><div class="studio-bulle-gestes"><a class="studio-bouton" href="/">Aller à mes projets</a>${gardee ? '<button type="button" class="studio-bouton est-nu" data-web="copier">Copier le texte</button>' : ''}</div></div>`, 'est-attente');
  contenuPerime();
  dessiner();
}

// ---- Avis : la main reprise, la main libre -----------------------------------------------------------------------

const extrait = () => `<div class="studio-extrait"><p class="studio-petit">${echapper(gardee.libelle)}</p><p>${echapper(gardee.valeur)}</p></div>`;
const champGarde = () => (gardee?.cle ? racine.querySelector(`[data-cle-champ="${CSS.escape(gardee.cle)}"]`) : null);

function avertir() {
  if (etat.projetWeb.retire) return;
  const { main, moi, droit } = etat.projetWeb;
  const aMoi = main?.id === moi.id;
  const n = etat.projet?.brouillon?.etapes ?? 0;
  if (gardee && droit !== 'lecteur' && !main) {
    const champ = champGarde();
    const etatDuChamp = !gardee.cle ? 'Votre texte gardé est à recopier dans son formulaire.' : champ && (champ.getAttribute('value') ?? '') === gardee.avant ? 'Votre saisie gardée peut rejoindre le brouillon. Ce champ n\'a pas changé entre-temps.' : 'Votre saisie gardée peut rejoindre le brouillon, si son champ n\'a pas changé entre-temps.';
    montrerAvis('main', `<div class="studio-avis-texte" role="status"><h2>La main est libre</h2><p>${etatDuChamp}</p>${extrait()}</div><div class="studio-bulle-gestes">${gardee.cle ? '<button type="button" class="studio-bouton est-accent" data-web="remettre">Prendre la main et remettre ma saisie</button>' : '<button type="button" class="studio-bouton est-accent" data-web="prendre">Prendre la main</button><button type="button" class="studio-bouton" data-web="copier">Copier le texte</button>'}<button type="button" class="studio-bouton est-nu" data-web="oublier">Ne pas la garder</button></div>`, 'est-libre');
  } else if (gardee && main) {
    montrerAvis('main', `<div class="studio-avis-texte" role="status"><h2>${aMoi ? 'Votre saisie est gardée' : `${echapper(main.nom)} a repris la main à ${heure(avisReprise?.le ?? main.depuis)}`}</h2><p>${aMoi ? 'Son champ a changé entre-temps : relisez-le, puis recopiez ce qui vous sert.' : `${n > 1 ? `Vos ${pluriel(n, 'étape')} sont dans le brouillon. ` : ''}La saisie que vous étiez en train de faire n'y est pas encore : elle est gardée ici.`}</p>${extrait()}<div class="studio-bulle-gestes"><button type="button" class="studio-bouton" data-web="copier">Copier le texte</button>${aMoi ? '<button type="button" class="studio-bouton est-nu" data-web="oublier">Ne plus la garder</button>' : `<span class="studio-petit">${gardee.cle ? 'Vous pourrez la remettre en un clic dès que la main sera libre.' : 'Vous pourrez la recopier dès que la main sera libre.'}</span>`}</div></div>`, 'est-attente');
  } else if (avisReprise && main && !aMoi) {
    montrerAvis('main', `<div class="studio-avis-texte" role="status"><h2>${echapper(main.nom)} a repris la main à ${heure(avisReprise.le)}</h2><p>Rien n'est perdu : ce que vous avez enregistré est dans le brouillon.</p><p class="studio-petit">Vous lisez et vous essayez. Un avis s'affichera ici quand la main se libérera.</p></div>`, 'est-attente');
  } else if (avisLibre && !main && droit !== 'lecteur') {
    montrerAvis('main', `<div class="studio-avis-texte" role="status"><h2>${echapper(avisLibre.titre)}</h2><p>${echapper(avisLibre.texte)}</p></div><button type="button" class="studio-bouton est-accent" data-web="prendre">Prendre la main</button>`, 'est-libre');
  } else retirerAvis('main');
}

/** Événement « main » du flux : { cause, main, de, demande }. */
export function surMain({ cause, main, de, demande }) {
  const w = etat.projetWeb;
  if (!w) return;
  const jeLAvais = de?.id === w.moi.id;
  if (cause === 'reprise' && jeLAvais) { garderSaisie(); avisReprise = { le: main.depuis }; } else if (!main || main.id === w.moi.id) avisReprise = null;
  const n = etat.projet?.brouillon?.etapes ?? 0;
  // Une demande de publication en attente ne s'accompagne pas d'une offre de prendre la main : cela l'annulerait.
  avisLibre = !main && !demande && !jeLAvais && de ? {
    titre: cause === 'liberee' ? 'La main est libre' : `${de.nom} a rendu la main`,
    texte: `${cause === 'liberee' ? `${de.nom} n'a rien saisi depuis 30 minutes. ` : ''}${n > 1 ? `Le brouillon garde ses ${pluriel(n, 'étape')}. ` : ''}Vous pouvez continuer à partir de là.`,
  } : null;
  w.main = main;
  w.demande = demande;
  if (menu === 'confirmation') menu = null;
  // Le champ interrompu est rendu en lecture, avec la valeur du brouillon.
  if (cause === 'reprise' && jeLAvais) { contenuPerime(); dessiner(); } else redessiner();
  avertir();
}

/** Garde la saisie en cours (champ qui a le focus et dont le texte a changé), ou celle que le serveur vient de refuser. */
export function garderSaisie(hote = document.activeElement?.closest?.('main [data-cle-champ]')) {
  const texte = hote?.querySelector('input, textarea');
  if (!etat.projetWeb || !texte || ['case', 'choix'].includes(hote.dataset.typeChamp) || texte.value === (hote.getAttribute('value') ?? '')) return;
  const saisie = hote.dataset.saisie ? JSON.parse(hote.dataset.saisie) : null;
  const fiche = racine.querySelector('[data-modele-detail] [data-titre-fiche]')?.textContent.trim();
  poserGardee({ element: saisie?.element ?? null, cle: saisie ? hote.dataset.cleChamp : null, libelle: [fiche, hote.getAttribute('label')].filter(Boolean).join(' › '), avant: hote.getAttribute('value') ?? '', valeur: texte.value });
  avertir();
}
function poserGardee(g) {
  gardee = g;
  try { if (g) sessionStorage.setItem(GARDEE, JSON.stringify({ projet: etat.projetWeb.id, personne: etat.projetWeb.moi.id, ...g })); else sessionStorage.removeItem(GARDEE); } catch { /* gardée dans la page seulement */ }
}

/** Remet la saisie gardée dans son champ, s'il n'a pas changé, puis l'enregistre. */
async function remettre() {
  await agirSurLaMain('prendre');
  const but = gardee.element && adresseDe(gardee.element);
  if (!champGarde() && but) {
    location.hash = but;
    for (let i = 0; i < 40 && !champGarde(); i += 1) await new Promise((ok) => { setTimeout(ok, 100); });
  }
  const hote = champGarde();
  const texte = hote?.querySelector('input, textarea');
  if (!texte || (hote.getAttribute('value') ?? '') !== gardee.avant) { avertir(); return; }
  texte.value = gardee.valeur;
  poserGardee(null);
  avertir();
  texte.dispatchEvent(new Event('change', { bubbles: true })); // enregistrée comme à la sortie du champ (studio.js)
  texte.focus();
}

// ---- Gestes ------------------------------------------------------------------------------------------------------

async function agirSurLaMain(action) {
  const { main } = await appelerStudio('POST', `${adresse()}/main`, { action });
  etat.projetWeb.main = main;
  avisLibre = null;
  if (main?.id === etat.projetWeb.moi.id) avisReprise = null;
}

function ouvrir(nom, focus = null) {
  menu = nom;
  redessiner();
  if (focus) racine.querySelector(focus)?.focus();
}
const DECLENCHEURS = { projets: 'projets', contexte: 'contexte', confirmation: 'contexte', compte: 'compte' };
function fermer(rendreLeFocus = true) {
  const d = DECLENCHEURS[menu];
  ouvrir(null, rendreLeFocus && d ? `[data-web-menu="${d}"]` : null);
}

async function geste(nom, cible) {
  if (nom === 'fermer') { fermer(); return; }
  if (nom === 'confirmer') { ouvrir('confirmation', '[data-web="reprendre"]'); return; }
  if (nom === 'theme') { window.defarTheme.basculer(); fermer(); return; }
  if (nom === 'nouveau') { if (!basculerNouveau()) fermer(); return; }
  if (nom === 'copier') { await navigator.clipboard.writeText(gardee.valeur); cible.textContent = 'Texte copié'; return; }
  if (nom === 'oublier') { poserGardee(null); avertir(); return; }
  if (nom === 'sortir') {
    const { url } = await appelerStudio('POST', '/studio/deconnexion', {});
    try { sessionStorage.removeItem('defar-ou'); } catch { /* stockage refusé */ }
    location.assign(url);
    return;
  }
  if (nom === 'remettre') { await remettre(); return; }
  await agirSurLaMain(nom);
  avertir();
  fermer();
}

document.addEventListener('click', (ev) => {
  if (!etat.projetWeb) return;
  const declencheur = ev.target.closest('[data-web-menu]');
  if (declencheur) {
    const nom = declencheur.dataset.webMenu;
    if (menu && DECLENCHEURS[menu] === nom) { fermer(); return; }
    ouvrir(nom, `[data-web-menu="${nom}"]`);
    if (nom === 'projets') appelerStudio('GET', '/studio/projets').then((r) => { projets = r.projets; if (menu === 'projets') { const actif = document.activeElement?.dataset?.webMenu === 'projets'; dessiner(); if (actif) racine.querySelector('.studio-bulle.est-liste a[aria-current], .studio-bulle.est-liste a')?.focus(); } }).catch(() => {});
    return;
  }
  const cible = ev.target.closest('[data-web]');
  if (cible) {
    if (cible.disabled) return;
    cible.disabled = true;
    geste(cible.dataset.web, cible).catch((e) => {
      etat.message = { variant: 'error', titre: 'Action impossible', texte: e.message };
      menu = null;
      lireContexte().catch(() => {}).finally(dessiner);
    }).finally(() => { cible.disabled = false; });
    return;
  }
  // Un clic ailleurs, ou un lien du panneau, referme le menu.
  if (menu && (!ev.target.closest('.studio-bulle') || ev.target.closest('[data-web-lien]'))) fermer(false);
});
document.addEventListener('keydown', (ev) => {
  if (!menu || ev.defaultPrevented) return;
  if (ev.key === 'Escape') { ev.preventDefault(); fermer(); return; }
  if (menu === 'projets' && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
    const liens = [...racine.querySelectorAll('.studio-bulle.est-liste a')];
    if (!liens.length) return;
    ev.preventDefault();
    const i = liens.indexOf(document.activeElement);
    liens[(i + (ev.key === 'ArrowDown' ? 1 : -1) + liens.length) % liens.length].focus();
  }
});

/** Au lancement de la page d'un projet : son contexte, lu avant le premier dessin (seance.js). */
export function poserContexte(p, moi) {
  etat.projetWeb = { ...p, moi };
  try {
    const g = JSON.parse(sessionStorage.getItem(GARDEE));
    if (g?.projet === p.id && g.personne === moi.id) gardee = g;
  } catch { /* rien de gardé */ }
}
/** Une fois la page dessinée : l'avis d'une saisie gardée avant un rechargement. */
export const premierAvis = () => { if (etat.projetWeb) avertir(); };
