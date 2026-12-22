// Pages de la passerelle : connexion, mots de passe, messages et liste des projets, d'après la maquette UX-E
// (docs/design/maquettes/UX-E/). Du HTML qui marche sans script ; client/entree.js n'y ajoute que ce que le serveur ne
// sait pas : l'heure du prochain essai sur l'horloge de la personne, et la page du studio où elle était.
const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const POLITIQUE_PAGES = "default-src 'none'; script-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const MARQUE = '<p class="marque"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"></path></svg>Studio</p>';
const OUBLI = 'Mot de passe oublié, ou pas encore de compte ? Demandez un lien à l\'administrateur du studio.';

const page = (titre, corps, { carte = true, texte = null, detail = null } = {}) => `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${echapper(titre)} · Studio defar</title><link rel="stylesheet" href="/pages.css"><script src="/entree.js" defer></script></head>
<body${carte ? ' class="entree"' : ''}><main${carte ? ' class="carte"' : ''}>${MARQUE}
<div class="titre"><h1>${echapper(titre)}</h1>${texte ? `<p>${echapper(texte)}</p>` : ''}${detail ? `<p class="aide" data-detail>${echapper(detail)}</p>` : ''}</div>
${corps}
</main></body></html>
`;
const lienBouton = (lien) => (lien ? `<a class="bouton" href="${echapper(lien.adresse)}">${echapper(lien.libelle)}</a>` : '');
const aideDe = (texte) => `<p class="aide">${echapper(texte)}</p>`;

export const pageMessage = (titre, texte, lien = null, detail = null) => page(titre, lienBouton(lien), { texte, detail });

/** « Trop d'essais » : la durée ; la page y ajoute l'heure (client/entree.js), que seul le navigateur connaît. */
export const texteAttente = (secondes) => { const n = Math.ceil(secondes / 60); return `Trop d'essais. Vous pourrez réessayer dans ${n} minute${n > 1 ? 's' : ''}.`; };

/**
 * Formulaire d'une page : l'erreur au-dessus, les champs qu'elle vise marqués. `attente` (secondes) : trop d'essais, les
 * champs et le bouton sont inactifs jusque-là.
 */
function formulaire({ action, caches = {}, champs, bouton, erreur = null, vises = [], attente = 0 }) {
  const texte = attente ? texteAttente(attente) : erreur;
  const champ = ({ nom, libelle, type = 'password', auto, valeur = '', aide = null, focus = false, attributs = '' }) => {
    const faux = !attente && vises.includes(nom);
    const decrit = [faux || attente ? 'erreur' : '', aide ? `aide-${nom}` : ''].filter(Boolean).join(' ');
    return `<div class="champ"><label for="${nom}">${echapper(libelle)}</label><input id="${nom}" name="${nom}" type="${type}" autocomplete="${auto}" value="${echapper(valeur)}" maxlength="400" required${attributs}${attente ? ' readonly' : ''}${focus && !attente ? ' autofocus' : ''}${faux ? ' aria-invalid="true"' : ''}${decrit ? ` aria-describedby="${decrit}"` : ''}>${aide ? `<p class="aide" id="aide-${nom}">${echapper(aide)}</p>` : ''}</div>`;
  };
  return `${texte ? `<p class="note" id="erreur" role="alert">${echapper(texte)}</p>` : ''}
<form method="post" action="${action}" novalidate${attente ? ` data-attente="${attente}"` : ''}>
${Object.entries(caches).map(([nom, v]) => `<input type="hidden" name="${nom}" value="${echapper(v)}">`).join('')}
${champs.map(champ).join('\n')}
<button type="submit"${attente ? ' disabled' : ''}>${echapper(bouton)}</button>
</form>`;
}

/**
 * Page de connexion du studio. `organisation` : le fournisseur d'identité est aussi proposé ; `expiree` : la personne
 * avait une session, et revient à la page qu'elle avait ouverte.
 */
export function pageConnexion({ suite = '/', identifiant = '', erreur = null, attente = 0, organisation = false, expiree = false }) {
  const projet = suite !== '/';
  return page(expiree ? 'Votre session a expiré' : 'Se connecter', `${formulaire({
    action: '/connexion', caches: { suite, ...(expiree ? { expiree: '1' } : {}) }, bouton: expiree ? 'Se reconnecter' : 'Se connecter', erreur, attente, vises: erreur ? ['identifiant', 'motDePasse'] : [],
    champs: [
      { nom: 'identifiant', libelle: 'Identifiant', type: 'text', auto: 'username', valeur: identifiant, focus: !identifiant, attributs: ' autocapitalize="none" spellcheck="false"' },
      { nom: 'motDePasse', libelle: 'Mot de passe', auto: 'current-password', focus: Boolean(identifiant) },
    ],
  })}
${attente ? `<noscript><p><a href="/connexion?suite=${encodeURIComponent(suite)}">Réessayer</a></p></noscript>` : ''}
${organisation ? `<a class="bouton" data-organisation href="/connexion/organisation?suite=${encodeURIComponent(suite)}">Continuer avec le compte de l'organisation</a>` : ''}
${aideDe(OUBLI)}`, expiree && projet ? { texte: 'Votre brouillon est gardé, avec toutes vos saisies enregistrées.', detail: 'Après la connexion, vous reviendrez à la page que vous aviez ouverte.' } : {});
}

const champsDuChoix = (libelle, longueur, focus) => [
  { nom: 'motDePasse', libelle, auto: 'new-password', focus, aide: `${longueur} caractères au moins. Une phrase de quelques mots convient bien. N'y mettez pas votre nom.` },
  { nom: 'confirmation', libelle: 'Le même, une deuxième fois', auto: 'new-password' },
];

/** Choix du mot de passe, par le lien d'invitation. */
export const pageMotDePasse = ({ personne, jeton, longueur, erreur = null, vises = [] }) => page('Choisissez votre mot de passe', formulaire({
  action: '/invitation', caches: { jeton }, bouton: 'Enregistrer et entrer', erreur, vises, champs: champsDuChoix('Mot de passe', longueur, true),
}), { texte: `${personne.nom === personne.identifiant ? '' : `Bonjour ${personne.nom}. `}Votre identifiant est ${personne.identifiant}.` });

/** Changement de son propre mot de passe, depuis le studio ; `retour` : la page d'où l'on vient. */
export const pageChanger = ({ longueur, retour = '/', erreur = null, vises = [], attente = 0 }) => page('Changer mon mot de passe', `${formulaire({
  action: '/mot-de-passe', caches: { retour }, bouton: 'Changer le mot de passe', erreur, vises, attente,
  champs: [{ nom: 'actuel', libelle: 'Mot de passe actuel', auto: 'current-password', focus: true }, ...champsDuChoix('Nouveau mot de passe', longueur, false)],
})}
${lienBouton({ adresse: retour, libelle: 'Annuler' })}
${aideDe('Mot de passe actuel oublié ? Demandez un lien à l\'administrateur du studio.')}`, { texte: 'Vos sessions ouvertes ailleurs se fermeront. Celle-ci continue.' });

export const pageChange = (retour) => pageMessage('Votre mot de passe est changé', 'Il vaut dès la prochaine connexion. Vos autres sessions sont fermées.', { adresse: retour, libelle: 'Revenir au studio' });

/** Liste des projets, en attendant l'accueil de la maquette. */
export const pageProjets = (personne, projets, libelles, { motDePasse = false } = {}) => page('Mes projets', `${projets.length ? `<ul>${projets.map((p) => `<li><a href="/p/${echapper(p.id)}/">${echapper(p.libelle)}</a> (${echapper(libelles[p.droit])})</li>`).join('')}</ul>` : '<p>Vous n\'êtes membre d\'aucun projet. Un responsable peut vous ajouter au sien.</p>'}
${motDePasse ? '<p><a href="/mot-de-passe">Changer mon mot de passe</a></p>' : ''}`, { carte: false, texte: `Bonjour ${personne.nom}.` });
