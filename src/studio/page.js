// Écran de chargement du studio, partagé par la page du client (nouveau.js) et par celles du Studio Web (src/studio-web/).
const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Écran montré le temps que la page se charge, remplacé par le premier dessin (chargement.css). Le studio local n'y met
 * pas de nom ; le Studio Web y écrit celui du projet, sur la page qui s'ouvre comme sur celle-ci (src/studio-web/).
 * `titre` : la balise du nom, un titre quand l'écran est toute la page.
 */
export const ecranDeChargement = (nom = null, titre = 'p') => `<div class="chargement"><span class="chargement-marque" aria-hidden="true"><i></i><i></i><i></i><i></i></span><${titre} class="chargement-nom">${echapper(nom ?? 'Studio defar')}</${titre}><p class="chargement-texte" role="status">${nom === null ? 'Ouverture du studio…' : 'Ouverture du projet…'}</p></div>`;

/** Page servie quand le client n'est pas construit : ce qu'il faut lancer. */
export const pageAConstruire = () => `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio defar</title></head>
<body><h1>Le studio n'est pas construit</h1><p>Lancez <code>npm --prefix clients/studio ci</code> puis <code>npm --prefix clients/studio run build</code>, et rechargez cette page.</p></body>
</html>
`;
