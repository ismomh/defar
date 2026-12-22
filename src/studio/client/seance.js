// Studio, client : session du Studio Web (src/studio-web/), sans effet dans le studio local, qui n'en a pas.
// Une session expirée pendant le travail ne fait pas quitter la page : un bandeau demande le mot de passe, la saisie en
// cours reste dans son champ, et les requêtes refusées repartent d'elles-mêmes après la connexion (api.js, demander).
// Un studio qui ne répond plus se signale de même : la page réessaie toutes les 10 secondes, puis la saisie repart.
// Maquette : docs/design/maquettes/UX-E/ (écran « Session expirée pendant un travail »).
import { JETON, appelerStudio, seance } from './api.js';
import { montrerAvis, retirerAvis } from './avis.js';
import { echapper, pluriel } from './commun.js';
import { poserContexte, surRetrait } from './contexte.js';
import { etat, racine } from './etat.js';

const ADRESSE_PROJET = /^\/p\/[a-z0-9-]+\/$/;
let moi = null; // personne qui a ouvert la page : elle seule peut s'y reconnecter
let bandeau = null;
let attente = null; // { promesse, tenir } pendant que la session manque
let finEssais = 0;

const entetes = { 'x-defar-jeton': JETON };
const lireMoi = async () => { const r = await fetch('/studio/moi', { headers: entetes }); return r.ok ? r.json() : null; };

/** Où l'on est, gardé dans l'onglet : la page de connexion le redit si la page est rechargée sans session. */
function retenirOuLOnEst() {
  if (!etat.projet || !moi) return;
  const fiche = racine.querySelector('[data-modele-detail] [data-titre-fiche]')?.textContent.trim();
  const page = [document.title.split(' · ')[0], fiche].filter(Boolean).join(' › ');
  const ou = [etat.projet.app?.label, page].filter(Boolean).join(' › ');
  try { sessionStorage.setItem('defar-ou', JSON.stringify({ projet: location.pathname, ou, identifiant: moi.identifiant })); } catch { /* stockage refusé */ }
  // Et au serveur, pour « Reprendre où vous en étiez » : `keepalive`, la page est en train de partir.
  fetch(`/studio/projets/${location.pathname.split('/')[2]}/position`, { method: 'POST', keepalive: true, headers: { ...entetes, 'content-type': 'application/json' }, body: JSON.stringify({ ancre: location.hash, ou: page }) }).catch(() => {});
}

/** Prépare la page d'un projet du Studio Web ; tenue une fois son contexte lu, avant le premier dessin. */
export async function demarrerSeance() {
  if (!ADRESSE_PROJET.test(location.pathname)) return;
  seance.reprendre = reprendre;
  seance.attendre = attendreLeRetour;
  seance.retirer = surRetrait;
  window.addEventListener('pagehide', retenirOuLOnEst);
  // Sur un téléphone, une page mise de côté peut être fermée sans « pagehide ».
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') retenirOuLOnEst(); });
  // Reconnectée dans un autre onglet (ou par l'organisation) : la page le voit en revenant au premier plan.
  window.addEventListener('focus', async () => {
    if (!attente || !moi) return;
    const m = await lireMoi().catch(() => null);
    if (m?.id === moi.id) reconnecte();
  });
  try {
    moi = await lireMoi();
    if (moi) poserContexte(await appelerStudio('GET', `/studio${location.pathname.replace('/p/', '/projets/').slice(0, -1)}`), moi);
  } catch { /* la page s'ouvre sans la barre du Studio Web ; un rechargement la rend */ }
}

function reprendre() {
  if (!attente) {
    let tenir;
    attente = { promesse: new Promise((ok) => { tenir = ok; }), tenir };
    seance.enCours = true;
    montrer();
  }
  return attente.promesse;
}

// ---- Panne : le studio ne répond plus ----------------------------------------------------------------------------

const ESSAI = 10000;
let panne = null; // { promesse, tenir, horloge, montree }

function attendreLeRetour() {
  if (!panne) {
    let tenir;
    seance.enCours = true;
    panne = { promesse: new Promise((ok) => { tenir = ok; }), tenir, horloge: null, montree: false };
    essayer();
  }
  return panne.promesse;
}

/** Le studio répond-il ? Sinon, le dire et réessayer plus tard. Une coupure d'un instant ne montre rien. */
async function essayer() {
  const p = panne;
  clearTimeout(p.horloge);
  const la = await fetch('/sante', { cache: 'no-store', signal: AbortSignal.timeout(ESSAI) }).then((r) => r.ok, () => false);
  if (panne !== p) return;
  if (la) { finDePanne(); return; }
  clearTimeout(p.horloge);
  p.horloge = setTimeout(essayer, ESSAI);
  if (p.montree) return;
  p.montree = true;
  const e = montrerAvis('panne', `<div class="studio-avis-texte" role="alert"><h2>Le studio ne répond plus</h2><p>Vos saisies enregistrées sont gardées${etat.projet?.brouillon ? ' dans le brouillon' : ''}. Ce que vous êtes en train d'écrire reste sur cette page : ne la fermez pas.</p><p class="studio-petit">Nouvel essai automatique toutes les 10 secondes. La saisie partira d'elle-même au retour du service.</p><div class="studio-bulle-gestes"><button type="button" class="studio-bouton">Réessayer maintenant</button></div></div>`, 'est-attente est-panne');
  const bouton = e.querySelector('button');
  bouton.addEventListener('click', async () => {
    if (bouton.getAttribute('aria-disabled')) return;
    bouton.setAttribute('aria-disabled', 'true');
    bouton.textContent = 'Essai en cours…';
    await essayer();
    bouton.removeAttribute('aria-disabled');
    bouton.textContent = 'Réessayer maintenant';
  });
}

function finDePanne() {
  const { tenir, montree } = panne;
  panne = null;
  seance.enCours = Boolean(attente);
  if (montree) {
    const e = montrerAvis('panne', '<p role="status">Le studio répond de nouveau. Votre saisie reprend là où vous l\'aviez laissée.</p>', 'studio-seance est-reprise');
    setTimeout(() => { if (e.isConnected && !panne?.montree) retirerAvis('panne'); }, 8000);
  }
  tenir();
}

// ---- Session expirée ---------------------------------------------------------------------------------------------

const placer = (contenu, classe) => { bandeau = montrerAvis('seance', contenu, `studio-seance ${classe}`); };

function montrer() {
  const n = etat.projet?.brouillon?.etapes ?? 0;
  const garde = n ? `${n > 1 ? `Vos ${pluriel(n, 'étape')} sont` : 'Votre étape est'} dans le brouillon. ` : '';
  const parMotDePasse = moi?.motDePasse;
  placer(`<div class="studio-seance-texte" role="alert"><h2>Votre session a expiré</h2><p>${garde}Ce que vous étiez en train d'écrire reste ici, et sera enregistré après la connexion.</p></div>
${parMotDePasse ? `<form novalidate><input type="text" autocomplete="username" value="${echapper(moi.identifiant)}" readonly hidden>
<label for="seance-mdp">Mot de passe de ${echapper(moi.identifiant)}</label>
<div class="studio-seance-champ"><input id="seance-mdp" type="password" autocomplete="current-password" maxlength="400" aria-describedby="seance-aide"><button type="submit">Se reconnecter</button></div>
<p id="seance-aide" role="status">Oublié ? Copiez votre saisie, puis demandez un lien à l'administrateur du studio.</p></form>`
    : `<p class="studio-seance-ailleurs"><a href="${moi?.organisation ? '/connexion/organisation?suite=/' : '/connexion'}" target="_blank" rel="noopener">Se reconnecter dans un autre onglet</a>, puis revenez ici.</p>`}`, 'est-expiree');
  bandeau.querySelector('form')?.addEventListener('submit', envoyer);
}

function dire(texte, faute) {
  const aide = bandeau.querySelector('#seance-aide');
  aide.textContent = texte;
  aide.classList.toggle('est-faute', faute);
}

async function envoyer(ev) {
  ev.preventDefault();
  const champ = bandeau.querySelector('#seance-mdp');
  const bouton = bandeau.querySelector('button');
  if (bouton.disabled) return;
  if (!champ.value) { champ.setAttribute('aria-invalid', 'true'); dire('Écrivez votre mot de passe.', true); champ.focus(); return; }
  bouton.disabled = true;
  let r = null;
  let corps = {};
  try {
    r = await fetch('/studio/reconnexion', { method: 'POST', headers: { ...entetes, 'content-type': 'application/json' }, body: JSON.stringify({ identifiant: moi.identifiant, motDePasse: champ.value }) });
    corps = await r.json();
  } catch { /* dit plus bas */ }
  if (!attente) return; // reconnectée entre-temps dans un autre onglet
  if (r?.ok && corps.id === moi.id) { reconnecte(); return; }
  champ.value = '';
  champ.setAttribute('aria-invalid', 'true');
  if (corps.attente) { bloquer(champ, bouton, corps.attente); return; }
  bouton.disabled = false;
  dire(corps.code === 'mot-de-passe-refuse' ? 'Mot de passe incorrect.' : 'La connexion n\'a pas abouti. Réessayez dans un instant.', true);
  champ.focus();
}

/** Trop d'essais : l'heure du prochain, champ et bouton inactifs jusque-là. */
function bloquer(champ, bouton, secondes) {
  finEssais = Date.now() + secondes * 1000;
  const heure = new Date(Math.ceil(finEssais / 60000) * 60000);
  champ.readOnly = true;
  dire(`Trop d'essais. Vous pourrez réessayer à ${heure.getHours()} h ${String(heure.getMinutes()).padStart(2, '0')}.`, true);
  const horloge = setInterval(() => {
    if (Date.now() < finEssais && champ.isConnected) return;
    clearInterval(horloge);
    if (!champ.isConnected) return;
    champ.readOnly = false;
    champ.removeAttribute('aria-invalid');
    bouton.disabled = false;
    dire('Vous pouvez réessayer.', false);
  }, 500);
}

function reconnecte() {
  const { tenir } = attente;
  const avaitLeFocus = bandeau?.contains(document.activeElement);
  attente = null;
  seance.enCours = Boolean(panne);
  placer('<p role="status">Vous êtes reconnecté. Votre saisie est là où vous l\'aviez laissée.</p>', 'est-reprise');
  const montre = bandeau;
  setTimeout(() => { if (bandeau === montre) retirerAvis('seance'); }, 8000);
  if (avaitLeFocus) { const m = racine.querySelector('main'); if (m) { m.tabIndex = -1; m.focus({ preventScroll: true }); } }
  tenir();
}
