// Studio, client : clics faits pendant qu'une action recharge la page. Une seule action s'exécute à la fois (actions.js,
// etat.occupe) ; à distance, cela peut durer plusieurs secondes. Un clic n'est alors jamais perdu en silence :
// - un geste sans conséquence (ouvrir un panneau, jouer un scénario…) est gardé, puis fait dès que l'action se termine,
//   si le même bouton est toujours là ;
// - tout autre geste n'est jamais rejoué, et un avis demande de cliquer de nouveau : une décision ou une écriture se prend
//   sur ce que la page montre, et un bouton qui vise une ligne par son rang peut, après l'action, en viser une autre.
import { etat } from './etat.js';

/** Gestes qui se gardent (liste fermée) : ils n'écrivent rien, et leur cible est nommée. */
const GARDES = new Set(['bon-detail', 'bon-exporter', 'bon-section', 'brouillon-revenir-annuler', 'confirmation-annuler', 'deplier-matrice', 'essayer', 'hypothese-rejet-annuler', 'maquettes', 'panneau-fermer', 'panneau-ouvrir', 'regle-fermer', 'revue-retour-annuler', 'scenario-deplier', 'scenario-jouer', 'scenarios-jouer']);
/** Le bouton vise une ligne par son rang (« etape:3 », « /content/2 », data-position…) : rien ne dit que ce sera la même. */
const viseUnRang = (element) => Object.entries(element?.dataset ?? {}).some(([k, v]) => /^(position|indice|rang|pointeur)$/.test(k) || /(^|[:/])\d+(?=$|[:/])/.test(v));
const DOUBLE_CLIC = 500; // ms : le second clic d'un double clic n'est pas un geste de plus
const DELAI_AVIS = 300; // ms : un clic gardé et fait aussitôt ne fait rien clignoter

let encours = null; // { cle, depuis, message, statut }
let gardes = []; // clics à faire, dans l'ordre
let minuterie = null;

const cleDuClic = (action, element) => JSON.stringify([action, Object.entries(element?.dataset ?? {}).filter(([k]) => k !== 'action').sort(([a], [b]) => (a < b ? -1 : 1))]);
const nomDuClic = (element) => (element?.getAttribute?.('aria-label') || element?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
const sujet = (nom) => (nom ? `« ${nom} »` : 'ce bouton');

/** Zone d'avis, posée vide dès la première action : un lecteur d'écran annonce ensuite ce qui s'y écrit. */
function zoneDAvis() {
  let zone = document.querySelector('[data-avis-clic]');
  if (zone) return zone;
  zone = document.createElement('div');
  zone.className = 'studio-avis-clic';
  zone.setAttribute('role', 'status');
  zone.dataset.avisClic = '';
  document.body.append(zone);
  return zone;
}
function avis(texte, { delai = 0, duree = 8000 } = {}) {
  clearTimeout(minuterie);
  minuterie = setTimeout(() => {
    const zone = zoneDAvis();
    zone.textContent = texte;
    minuterie = duree ? setTimeout(retirerAvisDeClic, duree) : null;
  }, delai);
}
function retirerAvisDeClic() {
  clearTimeout(minuterie);
  minuterie = null;
  zoneDAvis().textContent = '';
}

/** Une action commence (actions.js). */
export function noterAction(action, element) {
  zoneDAvis();
  encours = { cle: cleDuClic(action, element), depuis: Date.now(), message: etat.message, statut: etat.statutSaisie };
}

/** Un clic arrive pendant l'action en cours : il est gardé, ou l'avis dit pourquoi il ne se fera pas. */
export function retenirClic(action, element) {
  const cle = cleDuClic(action, element);
  const nom = nomDuClic(element);
  if (cle === encours?.cle) {
    if (Date.now() - encours.depuis > DOUBLE_CLIC || ['annuler-saisie', 'refaire-saisie', 'plan-deplacer'].includes(action)) avis(`${nom ? `« ${nom} »` : 'Cette action'} est déjà en cours.`);
    return;
  }
  if (!GARDES.has(action) || viseUnRang(element)) { avis(`Une action est en cours. Cliquez de nouveau sur ${sujet(nom)} quand la page sera à jour.`); return; }
  if (!gardes.some((g) => g.cle === cle)) gardes.push({ action, element, cle, nom, page: location.hash });
  avis(`Votre clic sur ${sujet(nom)} est gardé : il se fera à la fin de l'action en cours.`, { delai: DELAI_AVIS, duree: 0 });
}

/**
 * Exécute une action qui ne passe pas par `agir` (déplacer une ligne du plan d'un écran) avec la même règle : une seule à
 * la fois. Sans elle, un geste fait pendant un déplacement viserait, par son rang, le composant qui a pris la place.
 */
export async function seuleAction(action, element, faire) {
  if (etat.occupe) { retenirClic(action, element); return; }
  etat.occupe = true;
  noterAction(action, element);
  try { await faire(); } finally {
    etat.occupe = false;
    reprendreLesClics();
  }
}
let agir = null;
/** `agir` d'actions.js, qui refait un clic gardé. */
export const brancherLesClics = (f) => { agir = f; };

/** L'action est terminée : le premier clic gardé est fait, si rien ne s'y oppose ; sinon un avis le dit. */
export function reprendreLesClics() {
  const g = gardes.shift();
  if (!g) return;
  // Un refus change ce que la personne aurait fait ensuite (fermer un formulaire non enregistré…).
  const refus = (etat.message !== encours.message && ['error', 'warning'].includes(etat.message?.variant)) || (etat.statutSaisie !== encours.statut && etat.statutSaisie?.variant === 'erreur');
  const bouton = g.element.isConnected ? g.element : [...document.querySelectorAll(`[data-action="${CSS.escape(g.action)}"]`)].find((b) => cleDuClic(g.action, b) === g.cle);
  if (refus || g.page !== location.hash || !bouton || bouton.hasAttribute('disabled')) {
    gardes = [];
    avis(`Votre clic sur ${sujet(g.nom)} n'a pas été fait : ${refus ? 'l\'action précédente n\'a pas abouti' : 'la page a changé entre-temps'}. Cliquez de nouveau si besoin.`);
    return;
  }
  if (!gardes.length) retirerAvisDeClic();
  agir(g.action, bouton);
}
