// Page du studio : un document HTML sans étape de construction. Les composants wf (wf.js, wf.css) viennent
// du CDN à la version du registre (src/wf-registre.json) ou d'une copie locale servie sous /wf/ ;
// studio.js (JavaScript sans dépendance) dessine les vues avec ces composants à partir de l'API du studio ;
// interface.js porte ses règles d'interface (menu, revue, retour en arrière), testées sans navigateur.
// Thème « atelier » (système de design docs/design/systeme-atelier/, maquettes docs/design/studio-atelier/) : un thème de projet wf,
// jeu de variables --wf-* tirées des jetons --atelier-* de studio.css, choisi par défaut.

const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function pageStudio({ baseWf }) {
  return `<!doctype html>
<html lang="fr" data-wf-theme="atelier" data-wf-themes="atelier">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Studio defar</title>
  <link rel="stylesheet" href="${echapper(baseWf)}wf.css">
  <link rel="stylesheet" href="/studio.css">
  <script src="${echapper(baseWf)}wf.js" defer></script>
  <script src="/interface.js" defer></script>
  <script src="/studio.js" defer></script>
</head>
<body class="studio-app">
  <div id="studio"><p class="studio-chargement">Chargement du studio…</p></div>
  <noscript>Le studio a besoin de JavaScript.</noscript>
</body>
</html>
`;
}
