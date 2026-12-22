// Pages de la passerelle : connexion, choix du mot de passe, messages et liste des projets, en HTML sans script. L'accueil
// définitif attend la maquette UX-E (docs/design/studio-web/).
const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const POLITIQUE_PAGES = "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const page = (titre, corps, { carte = true } = {}) => `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${echapper(titre)} · Studio defar</title><link rel="stylesheet" href="/pages.css"></head>
<body><main${carte ? ' class="carte"' : ''}><p class="marque">Studio defar</p><h1>${echapper(titre)}</h1>
${corps}
</main></body></html>
`;

export const pageMessage = (titre, texte, lien = null) => page(titre, `<p>${echapper(texte)}</p>${lien ? `<p><a href="${echapper(lien.adresse)}">${echapper(lien.libelle)}</a></p>` : ''}`);

const erreurDe = (erreur) => (erreur ? `<p class="erreur" id="erreur" role="alert">${echapper(erreur)}</p>` : '');
const champ = (nom, libelle, attributs, erreur) => `<label for="${nom}">${libelle}</label><input id="${nom}" name="${nom}" ${attributs} required${erreur ? ' aria-describedby="erreur" aria-invalid="true"' : ''}>`;

/** Page de connexion du studio ; `organisation` : le fournisseur d'identité est aussi proposé. */
export const pageConnexion = ({ suite = '/', identifiant = '', erreur = null, organisation = false }) => page('Se connecter', `<form method="post" action="/connexion">
<input type="hidden" name="suite" value="${echapper(suite)}">
${champ('identifiant', 'Identifiant', `type="text" value="${echapper(identifiant)}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="200"${identifiant ? '' : ' autofocus'}`, erreur)}
${champ('motDePasse', 'Mot de passe', `type="password" autocomplete="current-password" maxlength="400"${identifiant ? ' autofocus' : ''}`, erreur)}
${erreurDe(erreur)}
<button type="submit">Se connecter</button>
</form>
${organisation ? `<a class="bouton" href="/connexion/organisation?suite=${encodeURIComponent(suite)}">Continuer avec le compte de l'organisation</a>` : ''}
<p class="aide">Mot de passe oublié, ou pas encore de compte ? Demandez un lien à l'administrateur du studio.</p>`);

/** Choix du mot de passe, par le lien d'invitation. */
export const pageMotDePasse = ({ personne, jeton, longueur, erreur = null }) => page('Choisissez votre mot de passe', `<p>${personne.nom === personne.identifiant ? '' : `Bonjour ${echapper(personne.nom)}. `}Votre identifiant est <strong>${echapper(personne.identifiant)}</strong>.</p>
<form method="post" action="/invitation">
<input type="hidden" name="jeton" value="${echapper(jeton)}">
<input type="hidden" name="identifiant" value="${echapper(personne.identifiant)}" autocomplete="username">
${champ('motDePasse', 'Mot de passe', 'type="password" autocomplete="new-password" maxlength="400" autofocus', erreur)}
<p class="aide">${longueur} caractères au moins. Une phrase de quelques mots convient bien.</p>
${champ('confirmation', 'Le même, une deuxième fois', 'type="password" autocomplete="new-password" maxlength="400"', erreur)}
${erreurDe(erreur)}
<button type="submit">Enregistrer et entrer</button>
</form>`);

export const pageProjets = (personne, projets, libelles) => page('Mes projets', `<p>Bonjour ${echapper(personne.nom)}.</p>
${projets.length ? `<ul>${projets.map((p) => `<li><a href="/p/${echapper(p.id)}/">${echapper(p.libelle)}</a> (${echapper(libelles[p.droit])})</li>`).join('')}</ul>` : '<p>Vous n\'êtes membre d\'aucun projet. Un responsable peut vous ajouter au sien.</p>'}`, { carte: false });
