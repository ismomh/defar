// Page du studio : un document HTML sans étape de construction. Les composants wf (wf.js, wf.css) viennent
// du CDN à la version du registre (src/wf-registre.json) ou d'une copie locale servie sous /wf/ ;
// le client (modules ES de src/studio/client/, chargés tels quels, point d'entrée client/studio.js) dessine les
// vues avec ces composants à partir de l'API du studio ; interface.js, module ES qu'il importe, porte ses règles
// d'interface (menu, revue, retour en arrière), testées sans navigateur.
// Thème « atelier » (système de design docs/design/systeme-atelier/, maquettes docs/design/studio-atelier/) : un thème de projet wf,
// jeu de variables --wf-* tirées des jetons --atelier-* de studio.css, choisi par défaut.

import { attributsIntegrite, CDN_WF } from '../maquettes/index.js';

/**
 * Modules du client (src/studio/client/<nom>.js), servis par une liste fermée de chemins sous /client/ et
 * préchargés par la page (modulepreload) : le navigateur les demande ensemble au lieu de les découvrir import par
 * import. Le point d'entrée est client/studio.js ; interface.js et adresses.js sont servis à la racine.
 */
export const MODULES_CLIENT = [
  'actions',
  'api',
  'avis',
  'cadre',
  'clics',
  'commun',
  'contexte',
  'dessin',
  'effet-donnees',
  'etat',
  'flux',
  'historique-apercu',
  'modele',
  'personne',
  'membres', 'passage', 'publication',
  'recherche',
  'saisie',
  'seance',
  'studio',
  'surfaces-application',
  'surfaces-automatismes',
  'surfaces-besoin',
  'surfaces-cycles',
  'surfaces-droits',
  'surfaces-ecrans',
  'surfaces-en-tete',
  'surfaces-objets',
  'surfaces-regles',
  'vue-accueil',
  'vue-application',
  'vue-anomalies',
  'vue-assistant',
  'vue-automatismes',
  'vue-besoin',
  'vue-bon',
  'vue-brouillon',
  'plan-ecran', 'vue-creation-ecran',
  'vue-cycles',
  'vue-droits',
  'vue-explication',
  'vue-ecrans',
  'vue-essai',
  'vue-objets',
  'vue-parametres',
  'vue-documents',
  'surfaces-documents',
  'vue-reprises',
  'surfaces-reprises',
  'vue-propositions',
  'vue-regles',
  'vue-relecture',
  'vue-revue', 'rejeu-revue',
  'vue-scenarios',
  'etape-scenario',
  'surfaces-scenarios',
  'surfaces-vues',
  'vue-saisie',
  'vue-structures',
  'vue-fabrication',
  'vue-versions',
  'vues-metier',
];
/** Fichiers servis tels quels par le studio, à la racine (feuille de style, modules partagés avec le serveur). */
export const FICHIERS_RACINE = ['studio.css', 'chargement.css', 'interface.js', 'adresses.js', 'refonte.js'];

const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Politique de contenu de la page du studio : scripts et feuilles du studio lui-même et, quand wf vient du
 * CDN, de ce seul dossier (version du registre) ; requêtes vers le studio seulement. Les styles en ligne
 * restent permis (wf et le studio posent des attributs style) ; aucun script en ligne ni évalué.
 */
export function politiqueStudio({ baseWf }) {
  const wf = baseWf === CDN_WF ? ` ${CDN_WF}` : '';
  return [
    "default-src 'self'",
    `script-src 'self'${wf}`,
    `style-src 'self'${wf} 'unsafe-inline'`,
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * Écran montré le temps que la page se charge, remplacé par le premier dessin (chargement.css). Le studio local n'y met
 * pas de nom ; le Studio Web y écrit celui du projet, sur la page qui s'ouvre comme sur celle-ci (src/studio-web/).
 * `titre` : la balise du nom, un titre quand l'écran est toute la page.
 */
export const ecranDeChargement = (nom = null, titre = 'p') => `<div class="chargement"><span class="chargement-marque" aria-hidden="true"><i></i><i></i><i></i><i></i></span><${titre} class="chargement-nom">${echapper(nom ?? 'Studio defar')}</${titre}><p class="chargement-texte" role="status">${nom === null ? 'Ouverture du studio…' : 'Ouverture du projet…'}</p></div>`;

/** Page du studio (`nouveau` : le nouveau client est construit, on peut l'essayer) ; depuis le CDN, wf.js et wf.css portent leur empreinte (integrity, crossorigin). */
export function pageStudio({ baseWf, nouveau = false }) {
  return `<!doctype html>
<html lang="fr" data-wf-theme="atelier" data-wf-themes="atelier"${nouveau ? ' data-nouveau-studio' : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Studio defar</title>
  <link rel="stylesheet" href="${echapper(baseWf)}wf.css"${attributsIntegrite(baseWf, 'wf.css')}>
  <link rel="stylesheet" href="/studio.css">
  <link rel="stylesheet" href="/chargement.css">
  <noscript><style>.chargement { display: none; }</style></noscript>
  <script src="${echapper(baseWf)}wf.js"${attributsIntegrite(baseWf, 'wf.js')} defer></script>
${['/interface.js', '/adresses.js', '/refonte.js', ...MODULES_CLIENT.map((m) => `/client/${m}.js`)].map((f) => `  <link rel="modulepreload" href="${f}">\n`).join('')}  <script type="module" src="/client/studio.js"></script>
</head>
<body class="studio-app">
  <div id="studio">${ecranDeChargement()}</div>
  <noscript>Le studio a besoin de JavaScript.</noscript>
</body>
</html>
`;
}
