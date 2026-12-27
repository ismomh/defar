// Pages de la passerelle, une fois connecté : « Mes projets » et « Nouveau projet », d'après la maquette UX-E
// (docs/design/maquettes/UX-E/). Elles marchent sans script ; client/entree.js y ajoute la recherche, les filtres et les
// heures à l'horloge de la personne.
import { ecranDeChargement } from '../studio/page.js';
import { LIBELLES_DROITS } from './droits.js';
import { MODELES } from './modeles.js';
import { document, echapper, GRILLE, icone, POLITIQUE_PAGES } from './pages.js';

/** Au-delà, la liste se resserre et se filtre. */
const GRANDE_LISTE = 10;
const CHEVRON = icone('M9 5l7 7-7 7');
const FAITS_DU_DROIT = { lecteur: 'lire et essayer', concepteur: 'lire, essayer et modifier', responsable: 'modifier, publier, gérer les membres' };

const pluriel = (n, mot, mots = `${mot}s`) => `${n} ${n > 1 ? mots : mot}`;
const jour = (iso) => new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
/** Heure d'aujourd'hui : écrite au fuseau du serveur, puis remise à celui de la personne par le script. */
const heure = (iso) => { const d = new Date(iso); return `<time datetime="${echapper(iso)}">${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}</time>`; };
const initiales = (nom) => nom.split(/[\s.@-]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
const cle = (texte) => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sous = (contenu) => (contenu ? `<span class="cap">${contenu}</span>` : '');
const dit = ([texte, classe]) => `<span${classe ? ` class="${classe}"` : ''}>${echapper(texte)}</span>`;

/** Page d'une personne connectée : l'en-tête et le menu de son compte. */
export function pageConnectee({ titre, personne, motDePasse, corps, accueil = false, scripts = [] }) {
  const marque = `${icone(GRILLE, 18)}Studio`;
  return document(titre, `<header class="tete">${accueil ? `<span class="marque">${marque}</span>` : `<a class="marque" href="/" title="Mes projets">${marque}</a>`}
<details class="compte"><summary aria-label="Compte de ${echapper(personne.nom)}"><span class="avatar" aria-hidden="true">${echapper(initiales(personne.nom))}</span></summary>
<div class="menu"><p>${echapper(personne.nom)}</p>${personne.administrateur ? '<a href="/administration/personnes">Administration du studio</a>' : ''}<button type="button" data-theme hidden></button><a href="/agents">Agents connectés</a>${motDePasse ? '<a href="/mot-de-passe">Changer mon mot de passe</a>' : ''}<form method="post" action="/deconnexion"><button type="submit">Se déconnecter</button></form></div></details></header>
${corps}`, 'studio', scripts);
}

/** Ce que l'accueil dit d'un projet, en mots ; `resume` manque tant que le serveur ne l'a pas calculé. */
function decrire(p, personne) {
  const { resume: r, main, demande } = p;
  const de = (qui) => (qui.id === personne.id ? 'par vous' : `par ${qui.nom}`);
  const auteurs = (liste) => liste.map(de).join(', ');
  const b = r?.brouillon;
  const v = r?.version;
  const aMoi = main?.id === personne.id;
  const inconnu = ['Calcul en cours', 'det'];
  return {
    droit: LIBELLES_DROITS[p.droit],
    brouillon: !r ? inconnu : !b ? ['Aucun', 'det'] : b.reprise ? ['Repris d\'une version'] : v ? [pluriel(b.etapes, 'étape')] : ['Premier brouillon'],
    brouillonSous: !b ? '' : demande ? `publication demandée ${echapper(de(demande.par))}` : aMoi ? 'vous modifiez' : main ? `${echapper(main.nom.split(' ')[0])} modifie depuis ${heure(main.depuis)}` : 'personne ne modifie',
    brouillonPar: b ? auteurs(b.par) : '',
    brouillonCourt: !r ? 'Brouillon : calcul en cours' : !b ? 'Pas de brouillon' : `${v ? `Brouillon, ${pluriel(b.etapes, 'étape')}` : 'Premier brouillon'}${b.par.length ? `, ${auteurs(b.par)}` : ''}`,
    version: !r ? inconnu : v ? [`${jour(v.date)}, ${de(v.par)}`] : ['Jamais publié', 'det'],
    versionSous: v ? echapper(v.phrase) : '',
    versionCourte: !r ? 'version : calcul en cours' : v ? `version du ${jour(v.date)}` : 'jamais publié',
    etat: !r ? inconnu : r.erreurs ? [`${pluriel(r.erreurs, 'erreur')} du modèle`, 'err'] : ['Rien', 'det'],
    // Première ligne de la carte « Reprendre où vous en étiez ».
    enCours: `${!r ? 'Calcul en cours' : b ? (v ? `Brouillon, ${pluriel(b.etapes, 'étape')}` : 'Premier brouillon') : v ? `Version du ${jour(v.date)}` : 'Jamais publié'}. ${aMoi ? 'Vous avez la main.' : main ? `${echapper(main.nom)} modifie depuis ${heure(main.depuis)} : vous pouvez lire et essayer.` : 'Personne ne modifie.'}`,
    // Ce que la carte et les lignes signalent à qui peut publier.
    demande: demande && p.droit === 'responsable' ? `${demande.par.nom} demande la publication : « ${demande.phrase} »` : null,
    editeur: p.droit !== 'lecteur' && (aMoi || !main),
  };
}

function carteReprise(p, personne, { unique, position }) {
  const d = decrire(p, personne);
  const verbe = d.editeur ? 'Reprendre' : 'Ouvrir';
  const faits = [['Mon droit', [d.droit], FAITS_DU_DROIT[p.droit]], ['Brouillon', d.brouillon, echapper(d.brouillonPar)], ['Dernière version', d.version, d.versionSous], ['À corriger', d.etat, '']];
  return `<section aria-labelledby="titre-reprise" class="groupe"><h2 class="lab" id="titre-reprise">${unique ? 'Votre projet' : 'Reprendre où vous en étiez'}</h2>
<div class="boite reprise"><div class="reprise-texte"><h3>${echapper(p.libelle)}</h3><p>${echapper(position?.ou || 'Vue d\'ensemble')}</p><p class="det">${d.enCours}</p>${d.demande ? `<p>${echapper(d.demande)}. <a href="/p/${p.id}/#/publier">Relire et publier</a></p>` : ''}</div>
<a class="b est-accent" href="/p/${p.id}/${echapper(position?.ancre ?? '')}" aria-label="${echapper(`${verbe} ${p.libelle}`)}">${verbe}</a>
${unique ? `<dl>${faits.map(([nom, val, s]) => `<div><dt>${nom}</dt><dd>${dit(val)}${sous(s)}</dd></div>`).join('')}</dl>` : ''}</div></section>`;
}

function liste(projets, personne) {
  const grande = projets.length > GRANDE_LISTE;
  const lignes = projets.map((p) => ({ p, d: decrire(p, personne) }));
  const marques = ({ p }) => `data-projet="${echapper(cle(p.libelle))}"${p.resume?.brouillon ? ' data-brouillon' : ''}${p.resume?.erreurs ? ' data-corriger' : ''}`;
  const court = (val) => (grande && ['Aucun', 'Rien'].includes(val[0]) ? ['—', 'det'] : val);
  const detail = (s) => (grande ? '' : sous(s));
  return `<section aria-labelledby="titre-liste" class="groupe" data-liste>
<div class="outils"><h2 class="lab" id="titre-liste" role="status">${projets.length} projets</h2>
${grande ? `<div class="seg" role="group" aria-label="Montrer" hidden>${[['tous', 'Tous'], ['brouillon', 'Avec un brouillon'], ['corriger', 'À corriger']].map(([id, nom], i) => `<button type="button" data-filtre="${id}" aria-pressed="${i === 0}">${nom}</button>`).join('')}</div>` : ''}
<div class="cherche" hidden><label class="vh" for="recherche-projet">Rechercher un projet</label>${icone('M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13M15.5 15.5L20 20')}<input id="recherche-projet" type="search" placeholder="Rechercher un projet" autocomplete="off"></div></div>
<div class="boite rien" data-rien hidden><p>Aucun projet ne correspond.</p><button type="button" class="b" data-tout>Tout montrer</button></div>
<table class="tab${grande ? ' est-serree' : ''}"><thead><tr><th scope="col">Projet</th><th scope="col">Mon droit</th><th scope="col">Brouillon</th><th scope="col">Dernière version</th><th scope="col">À corriger</th></tr></thead>
<tbody>${lignes.map((l) => `<tr ${marques(l)}><th scope="row"><a href="/p/${l.p.id}/">${echapper(l.p.libelle)}</a></th><td>${l.d.droit}</td><td>${dit(court(l.d.brouillon))}${detail(l.d.brouillonSous)}</td><td>${dit(l.d.version)}${detail(l.d.versionSous)}</td><td>${dit(court(l.d.etat))}</td></tr>`).join('\n')}</tbody></table>
<ul class="boite cartes">${lignes.map((l) => `<li ${marques(l)}><a href="/p/${l.p.id}/"><span class="carte-texte"><strong>${echapper(l.p.libelle)}</strong><span class="cap">${l.d.droit} · ${echapper(l.d.versionCourte)}</span><span class="cap">${echapper(l.d.brouillonCourt)}</span>${l.p.resume?.erreurs ? dit(l.d.etat) : ''}</span>${CHEVRON}</a></li>`).join('\n')}</ul>
</section>`;
}

/** « Mes projets », le temps de lire les projets : envoyé d'abord quand la lecture se prolonge, puis caché par la page. */
const os = (n) => '<span class="os"></span>'.repeat(n);
const pageAttente = (personne, motDePasse) => pageConnectee({ titre: 'Mes projets', personne, motDePasse, accueil: true, corps: `<div class="large attente" aria-busy="true"><p class="h1">Mes projets</p><p class="vh" role="status">Chargement de vos projets</p>
<div class="boite os-carte" aria-hidden="true">${os(2)}</div><div class="boite" aria-hidden="true">${`<div class="os-ligne">${os(4)}</div>`.repeat(3)}</div></div>
` });
/** La même page en deux envois : [en-tête et squelette, suite], sans script. */
export function accueilEnDeux(personne, motDePasse) {
  const attente = pageAttente(personne, motDePasse);
  return { debut: attente.slice(0, attente.lastIndexOf('</body>')), suite: (page) => page.slice(page.indexOf('</header>') + '</header>'.length) };
}

/**
 * Projet qui s'ouvre : la page se redemande aussitôt affichée, et le navigateur la garde jusqu'à ce que le projet réponde
 * (client/entree.js). La page du studio montre ensuite le même écran, le temps de se charger.
 */
export const pageOuverture = (libelle) => document(libelle, `<main data-ouverture aria-busy="true">${ecranDeChargement(libelle, 'h1')}</main>`, '', [], ['/chargement.css']);

/** Page d'un état du studio (projet introuvable, trop de projets ouverts…). */
export function pageEtat({ personne, motDePasse, titre, texte, detail = null, lien = null }) {
  return pageConnectee({ titre, personne, motDePasse, corps: `<main class="etat"><h1>${echapper(titre)}</h1><p>${echapper(texte)}</p>${detail ? `<p class="det">${echapper(detail)}</p>` : ''}${lien ? `<p class="gestes"><a class="b est-accent" href="${echapper(lien.adresse)}">${echapper(lien.libelle)}</a></p>` : ''}</main>` });
}

/** « Mes projets ». `position` : dernier projet et dernière page de la personne, montrés si elle en est encore membre. */
export function pageAccueil({ personne, motDePasse, projets: siens, position }) {
  const projets = siens.filter((p) => !p.archive);
  const archives = siens.filter((p) => p.archive);
  const unique = projets.length === 1;
  const dernier = unique ? projets[0] : projets.find((p) => p.id === position?.projet);
  const sienne = position?.projet === dernier?.id ? position : null;
  return pageConnectee({ titre: 'Mes projets', personne, motDePasse, accueil: true, corps: `<main class="large">
<div class="titre-page"><h1>Mes projets</h1>${projets.length ? '<a class="b" href="/nouveau">Nouveau projet</a>' : ''}</div>
${projets.length ? '' : '<section class="boite vide"><h2>Aucun projet pour l\'instant</h2><p class="det">Créez un projet, ou demandez au responsable d\'un projet existant de vous y ajouter : il apparaîtra ici.</p><a class="b est-accent" href="/nouveau">Créer un projet</a></section>'}
${dernier ? carteReprise(dernier, personne, { unique, position: sienne }) : ''}
${projets.length > 1 ? liste(projets, personne) : ''}
${archives.length ? `<details class="archives"><summary class="det">${pluriel(archives.length, 'projet archivé', 'projets archivés')}</summary><ul>${archives.map((p) => `<li><a href="/p/${p.id}/">${echapper(p.libelle)}</a> <span class="det">· archivé</span></li>`).join('')}</ul></details>` : ''}
</main>` });
}

const choix = (nom, valeur, coche, { libelle, texte }) => `<label class="choix"><input type="radio" name="${nom}" value="${valeur}"${coche ? ' checked' : ''}><span><span class="fort">${echapper(libelle)}</span><span class="det">${echapper(texte)}</span></span></label>`;

export const POLITIQUE_IMPORT = `${POLITIQUE_PAGES}; connect-src 'self'`;
/** Dépôt, contrôle et compte rendu d'un projet exporté : dessinés par client/import.js. `taille` en Mo. */
const zoneDImport = (taille, intact) => `<section class="groupe import" aria-labelledby="titre-import" data-taille="${taille}" data-intact="${echapper(intact)}"><h2 id="titre-import">Projet exporté</h2>
<div class="depot" data-depot><p>Déposez ici le fichier .zip exporté d'un studio.<span class="cap">${taille} Mo au plus. Rien n'est créé avant votre accord.</span></p><button type="button" class="b" data-choisir>Choisir un fichier</button><input type="file" accept=".zip,application/zip" aria-label="Fichier exporté" hidden></div>
<div data-resultat aria-live="polite"></div></section>`;

/** « Importer dans … » : `empeche` { code, texte } dit pourquoi ce n'est pas possible maintenant. */
export function pageImporter({ personne, motDePasse, projet, version, taille, empeche }) {
  const retour = `/p/${projet.id}/#/versions`;
  const annuler = `<a class="b est-nu" href="${retour}">Annuler</a>`;
  return pageConnectee({ titre: `Importer dans ${projet.libelle}`, personne, motDePasse, scripts: ['/import.js'], corps: `<main class="etroite">
<div><a href="${retour}">Revenir aux versions</a><h1>Importer dans ${echapper(projet.libelle)}</h1><p class="det">Le contenu importé est comparé au projet, puis placé dans un brouillon.</p></div>
${empeche ? `<section class="note est-neutre">${empeche.code === 'brouillon-ouvert' ? '<p class="fort">Un brouillon est en cours dans ce projet.</p><p class="det">Publiez-le ou abandonnez-le avant d\'importer : un import ne se mélange jamais à un travail en cours.</p>' : `<p class="fort">${echapper(empeche.texte)}</p><p class="det">Attendez que la main soit rendue, ou reprenez-la depuis la barre du projet, puis revenez ici.</p>`}</section><div class="gestes">${annuler}</div>`
    : `<form novalidate data-importer="/studio/projets/${projet.id}">${zoneDImport(taille, 'Votre projet n\'a pas changé.')}
<div class="groupe" data-differences hidden><h2>Ce qui changerait dans ${echapper(projet.libelle)}</h2><p class="det">${version ? `Par rapport à la version du ${jour(version.date)}. ` : ''}Rien n'est écrasé : ces changements entrent dans un brouillon, que vous relisez avant de publier.</p><ul class="puces"></ul></div>
<div class="gestes"><button type="submit" class="b est-accent" hidden>Ouvrir un brouillon avec ce contenu</button>${annuler}</div></form><noscript><p class="note">L'import d'un fichier demande JavaScript dans votre navigateur.</p></noscript>`}
</main>` });
}

/** « Nouveau projet » : le nom et le point de départ ; `erreur` porte sur le nom. */
export function pageNouveau({ personne, motDePasse, nom = '', depart = 'vide', modele, taille, erreur = null }) {
  return pageConnectee({ titre: 'Nouveau projet', personne, motDePasse, scripts: ['/import.js'], corps: `<main class="etroite">
<div><a href="/">Mes projets</a><h1>Nouveau projet</h1><p class="det">Vous en serez le responsable. Le nom se change plus tard.</p></div>
<form method="post" action="/nouveau" novalidate data-importer="/studio/projets">
<div class="champ"><label for="nom">Nom du projet</label><input id="nom" name="nom" maxlength="80" autocomplete="off" value="${echapper(nom)}" required${erreur ? ' autofocus aria-invalid="true"' : ''} aria-describedby="aide-nom"><p id="aide-nom" class="${erreur ? 'faute' : 'cap'}">${echapper(erreur ?? 'Le nom que verront ses membres, par exemple « Demandes de matériel ».')}</p></div>
<fieldset><legend>Point de départ</legend><div class="boite">${choix('depart', 'vide', depart === 'vide', { libelle: 'Vide', texte: 'Vous décrivez tout vous-même.' })}${choix('depart', 'modele', depart === 'modele', { libelle: 'À partir d\'un modèle de départ', texte: 'Son contenu est copié dans votre projet. Aucun lien ensuite : si le modèle change, votre projet ne bouge pas.' })}<div data-avec-script hidden>${choix('depart', 'importe', false, { libelle: 'Importer un projet exporté', texte: 'Un fichier obtenu par « Exporter », ici ou dans un autre studio.' })}</div></div></fieldset>
<fieldset class="modeles"><legend>Modèle de départ</legend><div class="boite">${Object.entries(MODELES).map(([id, m]) => choix('modele', id, id === modele, m)).join('')}</div></fieldset>
${zoneDImport(taille, 'Rien n\'a été créé.')}
<div class="gestes"><button type="submit" class="b est-accent">Créer le projet</button><a class="b est-nu" href="/">Annuler</a></div>
</form></main>` });
}
