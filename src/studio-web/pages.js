// Pages de la passerelle : le strict nécessaire (liste des projets, messages), en HTML simple et sans script. L'accueil
// définitif attend la maquette UX-E (docs/design/studio-web/).
const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const POLITIQUE_PAGES = "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const page = (titre, corps) => `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${echapper(titre)} · Studio defar</title></head>
<body><main><h1>${echapper(titre)}</h1>
${corps}
</main></body></html>
`;

export const pageMessage = (titre, texte, lien = null) => page(titre, `<p>${echapper(texte)}</p>${lien ? `<p><a href="${echapper(lien.adresse)}">${echapper(lien.libelle)}</a></p>` : ''}`);

export const pageProjets = (personne, projets, libelles) => page('Mes projets', `<p>Bonjour ${echapper(personne.nom)}.</p>
${projets.length ? `<ul>${projets.map((p) => `<li><a href="/p/${echapper(p.id)}/">${echapper(p.libelle)}</a> (${echapper(libelles[p.droit])})</li>`).join('')}</ul>` : '<p>Vous n\'êtes membre d\'aucun projet. Un responsable peut vous ajouter au sien.</p>'}`);
