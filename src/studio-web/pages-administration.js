// Page « Administration du studio », d'après la maquette UX-E (docs/design/maquettes/UX-E/) : personnes, projets,
// limites, assistant et journal. Du HTML qui marche sans script, comme les autres pages hors d'un projet ;
// client/administration.js y ajoute la copie du lien, Échap et l'envoi immédiat d'une case cochée.
import { LIBELLES_DROITS } from './droits.js';
import { echapper } from './pages.js';
import { pageConnectee } from './pages-projets.js';

export const ONGLETS = { personnes: 'Personnes', projets: 'Projets', limites: 'Limites', assistant: 'Assistant et agents', journal: 'Journal' };
const LIMITES = [
  ['projetsOuverts', 'Projets ouverts en même temps', 'Au-delà, l\'ouverture suivante attend qu\'une place se libère.', 'projets'],
  ['essais', 'Essais en même temps', 'Applications essayées au même moment, tous projets confondus.', 'essais'],
  ['tailleProjet', 'Taille d\'un projet, ou d\'un fichier importé', 'Fichiers joints compris.', 'Mo'],
  ['personnes', 'Personnes admises', 'Administrateur compris.', 'personnes'],
];

const jour = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
/** Jour et heure, au fuseau du serveur ; le script les remet à celui de la personne, avec « aujourd'hui » et « hier ». */
const quand = (iso, attribut = 'data-quand') => { const d = new Date(iso); return `<time datetime="${echapper(iso)}" ${attribut}>${jour(iso)} à ${String(d.getHours()).padStart(2, '0')} h ${String(d.getMinutes()).padStart(2, '0')}</time>`; };
const usd = (n) => `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
/** « de Moussa », « d'Awa ». */
export const deQui = (nom) => (/^[aeiouyhàâéèêëîïôöùûü]/i.test(nom) ? `d'${nom}` : `de ${nom}`);
const cellule = (titre, contenu) => `<td data-titre="${titre}">${contenu}</td>`;
const cache = (champs) => Object.entries(champs).map(([nom, v]) => `<input type="hidden" name="${nom}" value="${echapper(v)}">`).join('');
const formulaire = (onglet, contenu, attributs = '') => `<form method="post" action="/administration/${onglet}" novalidate${attributs}>${contenu}</form>`;

/** Demande de confirmation ; `retour` : l'élément où revenir si l'on annule. */
const confirmation = ({ onglet, titre, texte, champs, bouton, retour, corps = '', erreur = null }) => `<section class="boite confirmation" role="alertdialog" aria-labelledby="conf-titre" aria-describedby="conf-texte">
<h2 id="conf-titre">${echapper(titre)}</h2><p id="conf-texte">${echapper(texte)}</p>${erreur ? `<p class="faute" role="alert">${echapper(erreur)}</p>` : ''}
${formulaire(onglet, `${cache(champs)}${corps}<div class="gestes"><button type="submit" class="b est-fort"${corps ? '' : ' autofocus'}>${echapper(bouton)}</button><a class="b est-nu" data-annuler href="/administration/${onglet}#${retour}">Annuler</a></div>`)}</section>`;

// ---- Onglets

function personnes({ personnes: liste, moi, motsDePasse, vue }) {
  const { lien, retrait, saisie = {}, faute } = vue;
  const champ = (id, libelle, attributs) => `<div class="champ"><label for="${id}">${libelle}</label><input id="${id}" name="${id}" autocomplete="off" maxlength="200" value="${echapper(saisie[id])}" aria-describedby="aide-ajout"${faute ? ' aria-invalid="true"' : ''}${attributs}></div>`;
  const carte = lien && `<section class="boite confirmation est-large" aria-labelledby="lien-titre"><h2 id="lien-titre" tabindex="-1" autofocus>${echapper(`${lien.nouveau ? 'Nouveau lien' : 'Lien'} pour ${lien.nom}`)}</h2>
<p>Copiez-le maintenant : il ne sera plus jamais affiché. Transmettez-le vous-même, à cette personne seulement.</p>
<div class="lien"><input id="lien" aria-label="Lien à transmettre" readonly value="${echapper(lien.url)}"><button type="button" class="b est-fort" data-copier hidden>Copier le lien</button></div>
<p class="det" role="status" data-copie>Il sert une fois, jusqu'au ${jour(lien.jusqua)}. ${lien.nouveau ? 'Le mot de passe actuel reste valable tant qu\'un nouveau n\'est pas choisi.' : 'Un responsable doit encore ajouter la personne à un projet.'}</p>
<div><a class="b" href="/administration/personnes">J'ai transmis le lien</a></div></section>`;
  const ajout = `<section aria-labelledby="ajout-titre" class="ajout"><h2 id="ajout-titre">Ajouter une personne</h2>${formulaire('personnes', `${cache({ geste: 'admettre' })}<div class="ligne-ajout">${champ('nom', 'Prénom et nom', '')}${champ('identifiant', 'Identifiant', ' autocapitalize="none" spellcheck="false" placeholder="prenom.nom@organisation.exemple"')}<button type="submit" class="b">Ajouter</button></div><p id="aide-ajout" class="${faute ? 'faute' : 'det'}"${faute ? ' role="alert"' : ''}>${echapper(faute ?? (motsDePasse ? 'Le studio prépare un lien, avec lequel la personne choisit son mot de passe.' : 'La personne se connecte avec le compte de votre organisation.'))}</p>`)}</section>`;
  const derniere = (p) => (p.connexion ? quand(p.connexion) : p.lien ? `Jamais. Lien valable jusqu'au ${jour(p.lien)}` : motsDePasse ? 'Jamais. Aucun lien en cours' : 'Jamais');
  const gestes = (p) => (p.id === moi.id ? '' : `<div class="gestes">${motsDePasse ? formulaire('personnes', `${cache({ geste: 'lien', personne: p.id })}<button type="submit" class="b" aria-label="${echapper(`Nouveau lien pour ${p.nom}`)}">Nouveau lien</button>`) : ''}<a class="b" id="p-${p.id}" href="/administration/personnes?retirer=${p.id}" aria-label="${echapper(`Retirer l'accès ${deQui(p.nom)}`)}">Retirer l'accès</a></div>`);
  return `${retrait ? confirmerRetrait(retrait) : ''}${lien ? carte : retrait ? '' : ajout}
<table class="tab adm adm-personnes"><thead><tr><th scope="col">Personne</th><th scope="col">Dans le studio</th><th scope="col">Dernière connexion</th><th scope="col"><span class="vh">Action</span></th></tr></thead>
<tbody>${liste.map((p) => `<tr><th scope="row"><span class="fort">${echapper(p.nom)}</span>${p.nom === p.identifiant ? '' : `<span class="det">${echapper(p.identifiant)}</span>`}</th>${cellule('Dans le studio', `${p.administrateur ? 'Administrateur' : 'Admis'}${p.id === moi.id ? ', vous' : ''}`)}${cellule('Dernière connexion', derniere(p))}<td>${gestes(p)}</td></tr>`).join('\n')}</tbody></table>
${motsDePasse ? '<p class="det">« Nouveau lien » sert à une personne qui a oublié son mot de passe. Le studio n\'envoie aucun courriel : vous transmettez le lien vous-même.</p>' : ''}`;
}

/** Retrait d'un accès ; pour chaque projet dont la personne est la seule responsable, un remplaçant à nommer. */
function confirmerRetrait({ personne, projets, possibles, choisis = {}, erreur }) {
  const base = { onglet: 'personnes', titre: `Retirer l'accès ${deQui(personne.nom)} ?`, champs: { geste: 'retirer', personne: personne.id }, bouton: 'Retirer l\'accès', retour: `p-${personne.id}`, erreur };
  const texte = 'Sa session s\'arrête tout de suite. Son travail reste dans ses projets, à son nom.';
  if (!projets.length) return confirmation({ ...base, texte });
  const n = projets.length;
  if (!possibles.length) {
    return `<section class="boite confirmation" role="alertdialog" aria-labelledby="conf-titre" aria-describedby="conf-texte"><h2 id="conf-titre">${echapper(base.titre)}</h2><p id="conf-texte">${echapper(`C'est la seule personne responsable de ${projets.map((p) => p.libelle).join(', ')}, et personne d'autre ne peut la remplacer. Ajoutez d'abord une personne au studio.`)}</p><div class="gestes"><a class="b" data-annuler autofocus href="/administration/personnes#${base.retour}">Fermer</a></div></section>`;
  }
  const corps = `<div class="remplacants">${projets.map((p, i) => `<div class="champ"><label for="r-${p.id}">${echapper(`Nouveau responsable de ${p.libelle}`)}</label><select id="r-${p.id}" name="remplacant-${p.id}"${i ? '' : ' autofocus'} required${erreur && !choisis[p.id] ? ' aria-invalid="true"' : ''}><option value="">Choisir…</option>${possibles.map((q) => `<option value="${q.id}"${choisis[p.id] === q.id ? ' selected' : ''}>${echapper(q.nom === q.identifiant ? q.nom : `${q.nom} (${q.identifiant})`)}</option>`).join('')}</select></div>`).join('')}</div>`;
  return confirmation({ ...base, corps, texte: `${texte} C'est la seule personne responsable de ${n} projet${n > 1 ? 's' : ''} : nommez qui prend la suite.` });
}

const enMo = (octets) => `${Math.max(0.1, octets / 1024 / 1024).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mo`;
function projets({ projets: liste, vue }) {
  const vise = liste.find((p) => p.id === vue.archiver && !p.archive);
  const geste = (p) => (p.archive
    ? formulaire('projets', `${cache({ geste: 'rouvrir', projet: p.id })}<button type="submit" class="b" aria-label="${echapper(`Rouvrir ${p.libelle}`)}">Rouvrir</button>`)
    : `<a class="b" id="j-${p.id}" href="/administration/projets?archiver=${p.id}" aria-label="${echapper(`Archiver ${p.libelle}`)}">Archiver</a>`);
  return `${vise ? confirmation({ onglet: 'projets', titre: `Archiver ${vise.libelle} ?`, texte: 'Ses membres pourront encore le lire, l\'essayer et l\'exporter, mais plus le modifier. Son brouillon est gardé. Vous pourrez le rouvrir.', champs: { geste: 'archiver', projet: vise.id }, bouton: 'Archiver le projet', retour: `j-${vise.id}` }) : ''}
${liste.length ? `<table class="tab adm adm-projets"><thead><tr><th scope="col">Projet</th><th scope="col">Responsables</th><th scope="col">Taille</th><th scope="col">État</th><th scope="col"><span class="vh">Action</span></th></tr></thead>
<tbody>${liste.map((p) => `<tr><th scope="row" class="fort">${echapper(p.libelle)}</th>${cellule('Responsables', echapper(p.responsables.join(', ')))}${cellule('Taille', enMo(p.taille))}${cellule('État', p.archive ? 'Archivé' : 'Actif')}<td>${geste(p)}</td></tr>`).join('\n')}</tbody></table>` : '<p>Aucun projet pour l\'instant.</p>'}
<p class="det">Pour lire un projet, il faut en être membre. Si un responsable vous ajoute, vous y entrez comme les autres, et le journal le garde.</p>`;
}

function limites({ limites: valeurs, bornes, vue }) {
  const { saisie = {}, faute } = vue;
  return formulaire('limites', `${LIMITES.map(([nom, libelle, texte, unite]) => {
    const [min, max] = bornes[nom];
    const faux = faute?.champ === nom;
    return `<div class="reglage"><div><label for="${nom}">${libelle}</label><p class="${faux ? 'faute' : 'det'}" id="aide-${nom}"${faux ? ' role="alert"' : ''}>${echapper(faux ? faute.texte : texte)}</p></div><input id="${nom}" name="${nom}" type="number" min="${min}" max="${max}" step="1" value="${echapper(saisie[nom] ?? valeurs[nom])}" aria-describedby="aide-${nom} unite-${nom}"${faux ? ' aria-invalid="true" autofocus' : ''}><span class="det" id="unite-${nom}">${unite}</span></div>`;
  }).join('\n')}<div><button type="submit" class="b est-accent">Enregistrer les limites</button></div>`, ` class="reglages"${faute ? '' : ' data-si-change'}`);
}

/** Agents extérieurs : les admettre ou les couper pour tout le studio, voir et retirer ceux de chacun. */
function agentsExterieurs({ admis, liste }) {
  return `<section class="groupe" aria-labelledby="agents-titre"><h2 id="agents-titre">Agents extérieurs</h2>
${formulaire('assistant', `${cache({ geste: 'agents' })}<label class="choix est-nue"><input type="checkbox" name="autorise" value="1"${admis ? ' checked' : ''} data-envoi><span><span class="fort">Admettre Claude, ChatGPT et les autres agents</span><span class="det">Chacun connecte le sien, avec son propre abonnement, dans les projets où un responsable l'autorise. Un agent propose ; une personne accepte.</span></span></label><button type="submit" class="b" data-sans-script>Enregistrer</button>`)}
${liste.length ? `<table class="tab adm adm-agents"><thead><tr><th scope="col">Agent</th><th scope="col">Personne</th><th scope="col">Dernier usage</th><th scope="col"><span class="vh">Action</span></th></tr></thead><tbody>${liste.map((g) => `<tr><th scope="row"><span class="fort">${echapper(g.nom)}</span><span class="det">${g.sorte === 'cle' ? 'Par une clé' : echapper(`Par ${g.hote}`)}</span></th>${cellule('Personne', echapper(g.qui))}${cellule('Dernier usage', g.vu ? quand(new Date(g.vu).toISOString()) : 'Jamais')}<td><div class="gestes">${formulaire('assistant', `${cache({ geste: 'retirer-agent', agent: g.id })}<button type="submit" class="b" aria-label="${echapper(`Retirer ${g.nom}, de ${g.qui}`)}">Retirer</button>`)}</div></td></tr>`).join('')}</tbody></table>` : '<p class="det">Personne n\'a encore connecté d\'agent.</p>'}</section>`;
}
const assistant = (d) => `<section class="groupe" aria-labelledby="assistant-titre"><h2 id="assistant-titre">Assistant du studio</h2>${assistantDuStudio(d)}</section>${agentsExterieurs(d.agents)}`;

function assistantDuStudio({ assistant: a, projets: liste, vue }) {
  if (!a) return '<p class="note est-neutre">L\'assistant n\'est pas installé sur ce studio : il lui faut une clé, que la personne qui tient le serveur pose elle-même. Tout ce qui sert à concevoir, essayer et publier se passe de lui.</p>';
  const part = a.plafond > 0 ? Math.min(100, (a.depense / a.plafond) * 100) : 100;
  const utiles = liste.filter((p) => p.assistant || p.depense);
  return `${formulaire('assistant', `${cache({ geste: 'autoriser' })}<label class="choix est-nue"><input type="checkbox" name="autorise" value="1"${a.coupe ? '' : ' checked'} data-envoi><span><span class="fort">Autoriser l'assistant dans ce studio</span><span class="det">Chaque responsable choisit ensuite, personne par personne, qui peut l'utiliser dans son projet.</span></span></label><button type="submit" class="b" data-sans-script>Enregistrer</button>`)}
${a.coupe ? '<p class="note est-neutre">L\'assistant n\'apparaît nulle part. Tout ce qui sert à concevoir, essayer et publier reste disponible sans lui.</p>' : `<section class="boite depense" aria-label="Dépense du mois"><p><span class="montant">${usd(a.depense)}</span> <span class="det">dépensés en ${new Date().toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })}, sur ${usd(a.plafond)}</span></p>
<svg class="jauge" role="img" aria-label="${Math.round(part)} % du plafond du mois" width="100%" height="6"><rect class="fond" width="100%" height="6" rx="3"></rect><rect width="${part.toFixed(1)}%" height="6" rx="3"></rect></svg><p class="det">Au plafond, l'assistant s'arrête et le dit. Rien d'autre ne s'arrête.</p></section>
${utiles.length ? `<table class="tab adm adm-assistant"><thead><tr><th scope="col">Projet</th><th scope="col">Personnes autorisées</th><th scope="col">Dépense du mois</th></tr></thead><tbody>${utiles.map((p) => `<tr><th scope="row" class="fort">${echapper(p.libelle)}</th>${cellule('Personnes autorisées', p.assistant)}${cellule('Dépense du mois', usd(p.depense))}</tr>`).join('')}</tbody></table>` : '<p class="det">Aucun responsable n\'a encore autorisé quelqu\'un dans son projet.</p>'}
${formulaire('assistant', `${cache({ geste: 'plafond' })}<div class="reglage"><div><label for="plafond">Plafond du mois</label><p class="${vue.faute ? 'faute' : 'det'}" id="aide-plafond"${vue.faute ? ' role="alert"' : ''}>${echapper(vue.faute ?? `${usd(a.maximum)} au plus, le maximum fixé sur le serveur. Une conversation s'arrête en plus à 3 USD.`)}</p></div><input id="plafond" name="plafond" type="number" min="0" max="${a.maximum}" step="0.01" value="${echapper(vue.saisie ?? a.plafond)}" aria-describedby="aide-plafond unite-plafond"${vue.faute ? ' aria-invalid="true" autofocus' : ''}><span class="det" id="unite-plafond">USD</span></div><div><button type="submit" class="b">Enregistrer le plafond</button></div>`, ` class="reglages"${vue.faute ? '' : ' data-si-change'}`)}`}`;
}

/** Acte du journal, en mots : jamais le contenu d'une saisie ni la phrase d'une version. */
export function phraseDeLActe(a, noms) {
  const qui = noms[a.personne] ?? 'une personne inconnue';
  const version = a.numero ? `la version ${a.numero}` : 'une version';
  const PHRASES = {
    connexion: () => 'Connexion',
    'connexion-refusee': () => (a.personne ? `Connexion refusée pour ${qui}` : 'Connexion refusée, identifiant inconnu'),
    'personne-admise': () => (a.par ? `A admis ${qui}` : `${qui} : accès donné depuis le serveur`),
    'personne-ecartee': () => `A retiré l'accès ${deQui(qui)}`,
    invitation: () => `A préparé un lien pour ${qui}`,
    'mot-de-passe-choisi': () => 'A choisi son mot de passe',
    'mot-de-passe-change': () => 'A changé son mot de passe',
    'projet-cree': () => `A créé le projet${a.agent ? ` avec ${a.agent}` : ''}`,
    'projet-renomme': () => 'A renommé le projet',
    'projet-archive': () => 'A archivé le projet',
    'projet-rouvert': () => 'A rouvert le projet',
    'membre-defini': () => [a.droit ? `A donné le droit ${LIBELLES_DROITS[a.droit]} à ${qui}` : '', a.assistant === undefined ? '' : `${a.droit ? 'et ' : 'A '}${a.assistant ? 'autorisé' : 'retiré'} l'assistant à ${qui}`].filter(Boolean).join(' '),
    'membre-retire': () => (a.par?.id === a.personne ? 'A quitté le projet' : `A retiré ${qui} du projet`),
    'main-prise': () => 'A pris la main',
    'main-reprise': () => (a.a ? `A repris la main à ${noms[a.a] ?? 'une personne inconnue'}` : 'A repris la main'),
    publication: () => `A publié ${version}`,
    'publication-demandee': () => 'A demandé la publication',
    'demande-retiree': () => 'A retiré la demande de publication',
    'regle-de-publication': () => (a.autrePersonne ? 'A demandé qu\'une autre personne publie' : 'A levé la règle « une autre personne publie »'),
    'version-reprise': () => `Est reparti de ${version}`,
    export: () => `A exporté ${version}`,
    import: () => 'A importé un fichier',
    fabrication: () => `A lancé la fabrication de l'application ${a.version}`,
    'fabrication-arretee': () => `A arrêté la fabrication de l'application ${a.version}`,
    telechargement: () => `A téléchargé l'application ${a.version}`,
    'mise-en-service': () => `A déclaré l'application ${a.version} en service`,
    conversation: () => 'A lancé l\'assistant',
    'agent-connecte': () => `A connecté l'agent ${a.agent}`,
    'agent-cle': () => `A créé une clé pour l'agent ${a.agent}`,
    'agent-modifie': () => `A changé les accès de l'agent ${a.agent}`,
    'agent-retire': () => (a.par ? `A retiré l'agent ${a.agent}${a.par.id === a.personne ? '' : `, ${deQui(qui)}`}` : `Agent ${a.agent} retiré d'office, ${deQui(qui)} : un jeton a servi deux fois`),
    'agent-lecture': () => `A lu le projet avec ${a.agent}`,
    'agent-proposition': () => `A proposé ${a.proposition} avec ${a.agent}`,
    'agent-application': () => `A fait appliquer ${a.proposition} au brouillon par ${a.agent}`,
    'agent-annulation': () => `A fait annuler ${a.proposition} par ${a.agent}`,
    'agent-retrait': () => `A retiré sa proposition ${a.proposition} avec ${a.agent}`,
    'agents-admis': () => 'A admis les agents extérieurs dans le studio',
    'agents-coupes': () => 'A coupé les agents extérieurs du studio',
    'modele-de-cycle': () => `A changé le modèle de cycle de l'organisation « ${a.modele} »`,
    limites: () => 'A changé les limites',
    'assistant-autorise': () => 'A autorisé l\'assistant dans le studio',
    'assistant-coupe': () => 'A retiré l\'assistant du studio',
    plafond: () => `A réglé le plafond de l'assistant à ${usd(a.montant)}`,
  };
  return (Object.hasOwn(PHRASES, a.acte) ? PHRASES[a.acte]() : a.acte);
}

function journal({ journal: { actes, reste }, noms, projets: liste, vue }) {
  const nomDuProjet = Object.fromEntries(liste.map((p) => [p.id, p.libelle]));
  return `<p class="det">Qui a fait quoi, jamais le contenu d'une saisie. Rien ne s'efface.</p>
<table class="tab adm adm-journal"><thead><tr><th scope="col">Date</th><th scope="col">Personne</th><th scope="col">Acte</th><th scope="col">Projet</th></tr></thead>
<tbody>${actes.map((a) => `<tr>${cellule('Date', quand(a.date, 'data-date'))}${cellule('Personne', echapper(a.par?.nom ?? '—'))}${cellule('Acte', echapper(phraseDeLActe(a, noms)))}${cellule('Projet', echapper(a.projet ? nomDuProjet[a.projet] ?? a.projet : '—'))}</tr>`).join('\n')}</tbody></table>
<div class="gestes">${vue.avant ? '<a class="b" href="/administration/journal">Les plus récents</a>' : ''}${reste ? `<a class="b" href="/administration/journal?avant=${actes.at(-1).ligne}">Plus anciens</a>` : ''}</div>`;
}

const CORPS = { personnes, projets, limites, assistant, journal };

/** `donnees` : ce que lit l'onglet ; `vue` : confirmation, lien, saisie refusée ou message à montrer. */
export function pageAdministration({ onglet, personne, motDePasse, message = null, ...donnees }) {
  return pageConnectee({ titre: 'Administration du studio', personne, motDePasse, scripts: ['/administration.js'], corps: `<main class="large administration">
<div><h1>Administration du studio</h1><p class="det">Vous réglez les accès et les limites. Le contenu d'un projet reste réservé à ses membres.</p></div>
<nav class="seg" aria-label="Administration">${Object.entries(ONGLETS).map(([id, nom]) => `<a href="/administration/${id}"${id === onglet ? ' aria-current="page"' : ''}>${nom}</a>`).join('')}</nav>
${message ? `<p class="note est-neutre" role="status">${echapper(message)}</p>` : ''}
<section class="onglet" aria-label="${ONGLETS[onglet]}">${CORPS[onglet]({ moi: personne, ...donnees })}</section>
</main>` });
}
