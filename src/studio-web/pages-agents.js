// Pages des agents extérieurs (docs/conception-agents-mcp.md, section 5) : « Agents connectés », où chacun branche,
// change et retire les siens, et la page où il accepte celui qui se présente. Du HTML qui marche sans script ;
// client/administration.js y ajoute la copie d'une adresse ou d'une clé, et Échap.
import { document, echapper, GRILLE, icone } from './pages.js';
import { pageConnectee } from './pages-projets.js';

const jour = (ms) => new Date(ms).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const cache = (champs) => Object.entries(champs).map(([nom, v]) => `<input type="hidden" name="${nom}" value="${echapper(v)}">`).join('');
const FICTIF = 'Contenu fictif ou public seulement : ce que l\'agent lit part chez son fournisseur.';

/** Projets à cocher, puis ce que l'agent peut y faire ; `prefixe` distingue deux formulaires d'une même page. */
function champsDAcces({ projets, choisis, suivants = false, ecrire, office = false, prefixe = '' }) {
  const possibles = projets.filter((p) => p.permis);
  const autres = projets.length - possibles.length;
  const choix = (nom, valeur, coche, titre, texte, type = 'radio') => `<label class="choix"><input type="${type}" name="${nom}" value="${echapper(valeur)}"${coche ? ' checked' : ''}><span><span class="fort">${echapper(titre)}</span>${texte ? `<span class="det">${echapper(texte)}</span>` : ''}</span></label>`;
  const role = { lecteur: 'Vous y êtes lecteur : l\'agent lira seulement', concepteur: '', responsable: '' };
  return `<fieldset aria-describedby="${prefixe}projets-aide"><legend>Projets ouverts à cet agent</legend><div class="boite">${possibles.map((p) => choix('projet', p.id, choisis.includes(p.id), p.libelle, p.archive ? 'Archivé : l\'agent lira seulement' : role[p.droit], 'checkbox')).join('')}${choix('suivants', '1', suivants, 'Mes prochains projets', 'Ceux que vous créerez, et ceux qu\'il créera à votre demande s\'il peut proposer.', 'checkbox')}</div>${autres ? `<p class="det" id="${prefixe}projets-aide">${autres > 1 ? `${autres} autres projets ne sont pas montrés` : 'Un autre projet n\'est pas montré'} : son responsable doit d'abord vous autoriser, page « Membres ».</p>` : ''}</fieldset>
<fieldset><legend>Ce qu'il peut faire</legend><div class="boite">${choix('droit', 'proposer', ecrire && !office, 'Lire et proposer', 'Il prépare des changements. Rien ne change tant qu\'une personne ne les a pas acceptés dans le studio.')}${choix('droit', 'appliquer', ecrire && office, 'Lire, proposer et appliquer', 'Ses changements vont aussitôt dans le brouillon, sans votre relecture. Vous relisez encore ce qui touche un droit, une règle ou un circuit, supprime, ou fait échouer un scénario. Vous pouvez annuler chacun, et rien n\'est publié sans vous.')}${choix('droit', 'lire', !ecrire, 'Lire seulement', 'Il répond à vos questions sur le modèle.')}</div></fieldset>`;
}

/** L'agent se présente : la personne choisit ses projets et accepte, ou refuse. */
export function pageAutoriser({ personne, motDePasse, nom, hote, demande, projets, projetsChoisis = null, suivants = null, ecrire, office = false, erreur = null }) {
  const possibles = projets.filter((p) => p.permis);
  // Un seul choix possible : il est déjà fait. Plusieurs projets : la personne les coche elle-même.
  const choisis = projetsChoisis ?? (possibles.length === 1 ? [possibles[0].id] : []);
  const refuser = '<button type="submit" class="b" name="geste" value="refuser">Refuser</button>';
  return pageConnectee({ titre: `Connecter ${nom}`, personne, motDePasse, corps: `<main class="etroite agents">
<div><h1>${echapper(`Connecter ${nom} au studio ?`)}</h1><p class="det">${echapper(`Il agira en votre nom, dans les projets choisis ici. Après votre accord, vous repartirez vers ${hote}.`)}</p></div>
${hote === 'votre poste' || hote.startsWith('l\'application') ? '<p class="note est-neutre">Continuez seulement si vous venez de lancer cette connexion vous-même, sur cet appareil.</p>' : ''}
${erreur ? `<p class="note" role="alert">${echapper(erreur)}</p>` : ''}
<form method="post" action="/oauth/autoriser" novalidate>${cache({ demande })}
${champsDAcces({ projets, choisis, suivants: suivants ?? !possibles.length, ecrire, office })}
<p class="det">${FICTIF} Il ne peut ni publier, ni gérer les membres. Vous pouvez le retirer à tout moment, dans « Agents connectés ».</p>
<div class="gestes"><button type="submit" class="b est-accent" name="geste" value="autoriser">Autoriser</button>${refuser}</div></form></main>` });
}

/** Retour chez l'agent : d'elle-même quand le navigateur le permet, sinon par le bouton. */
export const pageRetour = ({ nom, adresse, accepte }) => document(accepte ? `${nom} est autorisé` : 'Connexion refusée', `<main class="carte"><p class="marque">${icone(GRILLE, 20)}Studio</p>
<div class="titre"><h1>${echapper(accepte ? `${nom} est autorisé` : `${nom} n'est pas connecté`)}</h1><p>Vous retournez à l'agent. Si rien ne se passe, continuez vous-même.</p></div>
<a class="bouton" href="${echapper(adresse)}">Continuer</a></main>`, 'entree').replace('</title>', `</title><meta http-equiv="refresh" content="0;url=${echapper(adresse)}">`);

const copiable = (id, libelle, valeur) => `<div class="lien" data-copie-de="${id}"><input id="${id}" aria-label="${echapper(libelle)}" readonly value="${echapper(valeur)}"><button type="button" class="b" data-copier hidden>Copier</button><span class="vh" role="status" data-copie></span></div>`;

function brancher(adresse) {
  const etapes = (titre, liste) => `<details class="boite aide-agent"><summary>${titre}</summary><ol>${liste.map((x) => `<li>${x}</li>`).join('')}</ol></details>`;
  const code = (t) => `<code>${echapper(t)}</code>`;
  return `<section class="groupe" aria-labelledby="brancher-titre"><h2 id="brancher-titre">Connecter un agent</h2><p>Donnez cette adresse à votre agent. Il vous ramènera ici pour choisir les projets.</p>
${copiable('adresse', 'Adresse à donner à l\'agent', adresse)}
${etapes('Claude, sur le web ou l\'ordinateur', ['Ouvrez les réglages, puis « Connecteurs ».', 'Ajoutez un connecteur personnalisé, et collez l\'adresse.', 'Choisissez « Se connecter », puis vos projets.'])}
${etapes('Claude Code', [`Dans un terminal : ${code(`claude mcp add --transport http defar ${adresse}`)}`, `Dans Claude Code : ${code('/mcp')}, puis « defar » et la connexion.`])}
${etapes('ChatGPT', ['Dans les réglages des applications et connecteurs, activez le mode développeur (selon votre abonnement).', 'Créez une application, collez l\'adresse, et choisissez OAuth.', 'Connectez-la, puis choisissez-la dans une conversation.'])}
${etapes('Un autre agent', ['S\'il sait se connecter à un serveur MCP distant, l\'adresse suffit.', 'S\'il demande une clé, créez-la plus bas.'])}</section>`;
}

const OUVERTS = (a, noms) => [...noms, ...(a.suivants ? [noms.length ? 'vos prochains projets' : 'Vos prochains projets'] : [])].join(', ') || 'Aucun, l\'agent ne voit rien';
const DROIT = (a) => (!a.ecrire ? 'Lit seulement' : a.office ? 'Lit, propose et applique au brouillon' : 'Lit et propose');
function liste(acces, projets) {
  if (!acces.length) return '<p class="det">Aucun agent connecté.</p>';
  const nomDe = (id) => projets.find((p) => p.id === id && p.permis)?.libelle;
  const cellule = (titre, contenu) => `<td data-titre="${titre}">${contenu}</td>`;
  const usage = (a) => `${a.vu ? `Le ${jour(a.vu)}` : 'Jamais'}${a.sorte === 'cle' ? `<span class="cap">Clé valable jusqu'au ${jour(a.expire)}</span>` : ''}`;
  return `<table class="tab adm adm-agents"><thead><tr><th scope="col">Agent</th><th scope="col">Projets</th><th scope="col">Dernier usage</th><th scope="col"><span class="vh">Action</span></th></tr></thead>
<tbody>${acces.map((a) => { const noms = a.projets.map(nomDe).filter(Boolean); return `<tr><th scope="row"><span class="fort">${echapper(a.nom)}</span><span class="det">${a.sorte === 'cle' ? 'Par une clé' : echapper(`Par ${a.hote}`)}</span></th>${cellule('Projets', `${echapper(OUVERTS(a, noms))}<span class="cap">${DROIT(a)}</span>`)}${cellule('Dernier usage', usage(a))}<td><div class="gestes"><a class="b" id="m-${a.id}" href="/agents?modifier=${a.id}" aria-label="${echapper(`Changer les accès de ${a.nom}`)}">Changer</a><a class="b" id="r-${a.id}" href="/agents?retirer=${a.id}" aria-label="${echapper(`Retirer ${a.nom}`)}">Retirer</a></div></td></tr>`; }).join('\n')}</tbody></table>`;
}

function confirmerRetrait(a) {
  return `<section class="boite confirmation" role="alertdialog" aria-labelledby="conf-titre" aria-describedby="conf-texte"><h2 id="conf-titre">${echapper(`Retirer ${a.nom} ?`)}</h2><p id="conf-texte">Il perd l'accès tout de suite. Ses propositions restent dans le studio.</p>
<form method="post" action="/agents">${cache({ geste: 'retirer', acces: a.id })}<div class="gestes"><button type="submit" class="b est-fort" autofocus>Retirer l'agent</button><a class="b est-nu" data-annuler href="/agents#r-${a.id}">Annuler</a></div></form></section>`;
}
function changer(a, projets) {
  return `<section class="boite confirmation est-large" aria-labelledby="mod-titre"><h2 id="mod-titre">${echapper(`Ce que peut faire ${a.nom}`)}</h2>${a.erreur ? `<p class="faute" role="alert">${echapper(a.erreur)}</p>` : ''}
<form method="post" action="/agents" class="acces" novalidate>${cache({ geste: 'modifier', acces: a.id })}${champsDAcces({ projets, choisis: a.projets, suivants: a.suivants, ecrire: a.ecrire, office: a.office, prefixe: 'mod-' })}<div class="gestes"><button type="submit" class="b est-fort">Enregistrer</button><a class="b est-nu" data-annuler href="/agents#m-${a.id}">Annuler</a></div></form></section>`;
}
function carteDeLaCle({ nom, cle, jusqua }) {
  return `<section class="boite confirmation est-large" aria-labelledby="cle-titre"><h2 id="cle-titre" tabindex="-1" autofocus>${echapper(`Clé pour ${nom}`)}</h2><p>Copiez-la maintenant : elle ne sera plus jamais affichée. Rangez-la dans les réglages de cet agent, et nulle part ailleurs.</p>
${copiable('cle', 'Clé de l\'agent', cle)}
<p class="det">Elle vaut jusqu'au ${jour(jusqua)}. L'agent l'envoie dans l'en-tête <code>Authorization: Bearer …</code></p><div><a class="b" href="/agents">J'ai rangé la clé</a></div></section>`;
}
function creerCle(projets, saisie) {
  const s = saisie ?? { nom: '', projets: [], ecrire: true };
  return `<details class="archives"${saisie ? ' open' : ''}><summary>Mon agent demande une clé</summary><form method="post" action="/agents" class="acces" novalidate>${cache({ geste: 'cle' })}<p class="det">Une clé donne le même accès sans page de connexion. Préférez l'adresse seule quand l'agent le permet.</p>${s.erreur ? `<p class="faute" role="alert">${echapper(s.erreur)}</p>` : ''}
<div class="champ"><label for="nom">Nom de l'agent</label><input id="nom" name="nom" maxlength="60" autocomplete="off" value="${echapper(s.nom)}"${s.erreur && !s.nom ? ' aria-invalid="true" autofocus' : ''}></div>${champsDAcces({ projets, choisis: s.projets, suivants: s.suivants, ecrire: s.ecrire, office: s.office, prefixe: 'cle-' })}<div class="gestes"><button type="submit" class="b">Créer la clé</button></div></form></details>`;
}

/** Page « Agents connectés » : `modifier`, `retirer`, `cle` ou `saisie` ouvrent une carte ou un formulaire. */
export function pageAgents({ personne, motDePasse, admis, adresse, acces, projets, message = null, modifier = null, retirer = null, cle = null, saisie = null }) {
  return pageConnectee({ titre: 'Agents connectés', personne, motDePasse, scripts: ['/administration.js'], corps: `<main class="large administration agents">
<div><h1>Agents connectés</h1><p class="det">Travaillez sur vos projets depuis Claude, ChatGPT ou un autre agent d'IA. Il lit le modèle et prépare des propositions ; vous les relisez dans le studio, ou vous l\'autorisez à les appliquer au brouillon.</p></div>
${message ? `<p class="note est-neutre" role="status">${echapper(message)}</p>` : ''}
${admis ? '' : '<p class="note est-neutre">L\'administrateur a coupé les agents extérieurs : aucun n\'a accès au studio en ce moment.</p>'}
${cle ? carteDeLaCle(cle) : ''}${modifier ? changer(modifier, projets) : ''}${retirer ? confirmerRetrait(retirer) : ''}
<section class="groupe" aria-labelledby="liste-titre"><h2 id="liste-titre">Vos agents</h2>${liste(acces, projets)}</section>
${admis && !cle ? `${brancher(adresse)}
${creerCle(projets, saisie)}
<p class="det">${FICTIF} N'écrivez dans un projet ni nom de personne réelle, ni mot de passe, ni donnée de production.</p>` : ''}
</main>` });
}
