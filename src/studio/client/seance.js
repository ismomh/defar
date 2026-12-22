// Studio, client : session du Studio Web (src/studio-web/), sans effet dans le studio local, qui n'en a pas.
// Une session expirée pendant le travail ne fait pas quitter la page : un bandeau demande le mot de passe, la saisie en
// cours reste dans son champ, et les requêtes refusées repartent d'elles-mêmes après la connexion (api.js, demander).
// Maquette : docs/design/maquettes/UX-E/ (écran « Session expirée pendant un travail »).
import { JETON, seance } from './api.js';
import { echapper, pluriel } from './commun.js';
import { dessiner } from './dessin.js';
import { etat, racine, route } from './etat.js';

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

export function demarrerSeance() {
  if (!ADRESSE_PROJET.test(location.pathname)) return;
  lireMoi().then((m) => { moi = m; }).catch(() => {});
  fetch(`/studio${location.pathname.replace('/p/', '/projets/').slice(0, -1)}`, { headers: entetes }).then((r) => (r.ok ? r.json() : null)).then((p) => {
    etat.projetWeb = p;
    if (p && !p.version && etat.projet && route().vue === 'accueil') dessiner();
  }).catch(() => {});
  seance.reprendre = reprendre;
  window.addEventListener('pagehide', retenirOuLOnEst);
  // Sur un téléphone, une page mise de côté peut être fermée sans « pagehide ».
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') retenirOuLOnEst(); });
  // Reconnectée dans un autre onglet (ou par l'organisation) : la page le voit en revenant au premier plan.
  window.addEventListener('focus', async () => {
    if (!attente || !moi) return;
    const m = await lireMoi().catch(() => null);
    if (m?.id === moi.id) reconnecte();
  });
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

/** Le bandeau vit à côté des zones dessinées (cadre.js) : un redessin de la page ne le touche pas. */
function placer(contenu, classe) {
  bandeau?.remove();
  bandeau = document.createElement('section');
  bandeau.className = `studio-seance ${classe}`;
  bandeau.innerHTML = contenu;
  const cadre = racine.querySelector(':scope > wf-layout > .wf-layout');
  if (cadre) cadre.insertBefore(bandeau, cadre.querySelector(':scope > main')); else racine.prepend(bandeau);
}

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
  seance.enCours = false;
  placer('<p role="status">Vous êtes reconnecté. Votre saisie est là où vous l\'aviez laissée.</p>', 'est-reprise');
  const montre = bandeau;
  setTimeout(() => montre.remove(), 8000);
  if (avaitLeFocus) { const m = racine.querySelector('main'); if (m) { m.tabIndex = -1; m.focus({ preventScroll: true }); } }
  tenir();
}
