// Page d'essai d'un projet (maquette UX-E, « Essayer »), servie sur l'adresse de l'essai : un en-tête au-dessus de
// l'application, qui s'affiche dans un cadre de même origine. client/essai.js y lit les personnes du jeu d'essai.
import { echapper } from './pages.js';

export const POLITIQUE_ESSAI = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'";
const jour = (iso) => new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));

/** Ce qu'on essaie, tel qu'il était au lancement. */
function quoi({ brouillon, version }) {
  if (brouillon && version) return `Brouillon, ${brouillon.etapes} étape${brouillon.etapes > 1 ? 's' : ''}`;
  return brouillon ? 'Premier brouillon' : version ? `Version du ${jour(version.date)}` : 'Projet jamais publié';
}

export function pageEssai({ libelle, ecrans, interface: installee, ...essaye }) {
  const empeche = !ecrans ? ['Rien à essayer pour l\'instant', 'L\'essai montrera les écrans du projet dès que le premier sera créé.']
    : !installee ? ['L\'essai ne peut pas s\'afficher', 'L\'interface des applications n\'est pas installée sur ce serveur. Prévenez l\'administrateur du studio.'] : null;
  return `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Essai de ${echapper(libelle)} · Studio defar</title><link rel="stylesheet" href="/pages.css"><script src="/theme.js"></script><script src="/essai.js" defer></script></head>
<body class="essai"><header class="essai-tete">
<div class="essai-titre"><h1 class="fort">Essai de ${echapper(libelle)}</h1><p class="cap">${quoi(essaye)} · données fictives</p></div>
${empeche ? '' : `<div class="essai-qui"><label for="essai-personne">Essayer comme</label><select id="essai-personne" disabled></select></div>
<button type="button" class="b est-nu essai-remettre" data-remettre disabled>Remettre au départ</button>`}
<button type="button" class="b essai-quitter" data-quitter>Quitter l'essai</button>
</header>
<p class="essai-message" role="status" data-message hidden></p>
${empeche ? `<main class="essai-vide"><div class="boite"><h2>${empeche[0]}</h2><p class="det">${empeche[1]}</p></div></main>` : `<iframe class="essai-cadre" data-essai title="Application à l'essai"></iframe>`}
<p class="cap essai-pied">Personne d'autre ne voit cet essai. L'application en service, s'il y en a une, n'est pas touchée.</p>
</body></html>
`;
}
