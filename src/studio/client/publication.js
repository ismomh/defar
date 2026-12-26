// Studio, client : pages « Publier » et « Versions » du Studio Web (docs/design/maquettes/UX-E/), absentes du studio
// local. La phrase s'écrit une fois, la publication se confirme, et rien de cela ne met l'application en service.
import { appelerStudio, telechargerStudio } from './api.js';
import { echapper, entete, page, pluriel } from './commun.js';
import { heure, jour, lireContexte } from './contexte.js';
import { dessiner } from './dessin.js';
import { etat, racine, route } from './etat.js';
import { saisieEnCours } from './flux.js';
import { lireMembres, quitterMembres } from './membres.js';
import { lireFabrication, quitterFabrication } from './vue-fabrication.js';

const adresse = () => `/studio/projets/${etat.projetWeb.id}`;
const TRACES = { bon: 'M5 12.500l4.500 4.500L19 7.500', attention: 'M12 4l9 16H3zM12 10v4M12 17h.01', rien: 'M6 12h12' };
const ouEnEst = () => { const b = etat.projet.brouillon; return !b ? null : etat.projetWeb.version ? `Brouillon, ${pluriel(b.etapes ?? 0, 'étape')}` : 'Premier brouillon'; };
const puces = (liste) => `<ul class="studio-puces">${liste.map((x) => `<li>${echapper(x)}</li>`).join('')}</ul>`;
const bouton = (nom, libelle, classe = '', reste = '') => `<button type="button" class="studio-bouton ${classe}" data-publication="${nom}" ${reste}>${echapper(libelle)}</button>`;
const mentionEchec = (n) => `${pluriel(n, 'scénario')} en échec`;

/** Redessine, sauf sous une saisie en cours : elle est gardée, et la page se met à jour à la sortie du champ. */
const redessiner = () => {
  const surLaListe = document.activeElement?.id === 'version-avec';
  dessiner({ cadreSeul: saisieEnCours() && !surLaListe });
  if (surLaListe) viser('#version-avec');
};
const viser = (selecteur) => racine.querySelector(selecteur)?.focus();

// ---- Publier ------------------------------------------------------------------------------------------------------

let lue = null; // GET …/publication : { projet, brouillon, changements, erreurs, scenarios, autrePersonne, demande }, ou { erreur }
let phrase = null; // ce que la personne a écrit ; null tant qu'elle n'a rien touché
let manque = false;
let confirme = false;
let tour = 0;

export async function lirePublication() {
  const n = tour += 1;
  let r;
  try { r = await appelerStudio('GET', `${adresse()}/publication`); } catch (e) { r = { erreur: e.message }; }
  if (n !== tour) return;
  lue = { projet: etat.projetWeb.id, ...r };
  if (route().vue === 'publier') redessiner();
}

const phraseProposee = () => (etat.projetWeb.droit === 'responsable' && !lue?.autrePersonne ? lue?.demande?.phrase ?? '' : '');
const phraseMontree = () => phrase ?? phraseProposee();

function controle({ nom, classe, trace, texte, lien, vers }) {
  return `<li class="${classe}"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="${TRACES[trace]}"></path></svg><div><p><strong>${echapper(nom)}</strong></p><p class="studio-petit">${echapper(texte)}</p></div>${lien ? `<a href="${vers}">${echapper(lien)}</a>` : ''}</li>`;
}

function controles() {
  const { erreurs, scenarios: s } = lue;
  if (erreurs) {
    return [{ nom: `${pluriel(erreurs, 'erreur')} du modèle`, classe: 'est-erreur', trace: 'attention', texte: 'Une erreur empêche de publier.', lien: erreurs > 1 ? 'Voir les erreurs' : 'Voir l\'erreur', vers: '#/anomalies' },
      { nom: 'Scénarios non joués', classe: 'est-neutre', trace: 'rien', texte: 'Ils se jouent une fois le modèle sans erreur.' }];
  }
  const modele = { nom: 'Modèle sans erreur', classe: 'est-bon', trace: 'bon', texte: 'Tout ce que décrit le modèle se tient.' };
  if (!s.total) return [modele, { nom: 'Aucun scénario à jouer', classe: 'est-neutre', trace: 'rien', texte: 'Le projet n\'en a pas encore.' }];
  if (s.echecs.length) return [modele, { nom: mentionEchec(s.echecs.length), classe: 'est-attention', trace: 'attention', texte: `« ${s.echecs[0]} »${s.echecs.length > 1 ? ` et ${pluriel(s.echecs.length - 1, 'autre')}` : ''}. ${s.echecs.length > 1 ? 'Ils n\'empêchent' : 'Il n\'empêche'} pas de publier, mais la version le portera.`, lien: s.echecs.length > 1 ? 'Voir les scénarios' : 'Voir le scénario', vers: '#/besoin' }];
  if (s.nonJoues) return [modele, { nom: `${pluriel(s.nonJoues, 'scénario')} non ${s.nonJoues > 1 ? 'joués' : 'joué'}`, classe: 'est-neutre', trace: 'rien', texte: 'Les autres sont réussis.', lien: 'Voir les scénarios', vers: '#/besoin' }];
  return [modele, { nom: s.total > 1 ? 'Tous les scénarios réussis' : 'Le scénario est réussi', classe: 'est-bon', trace: 'bon', texte: 'L\'application fait ce que les scénarios attendent.' }];
}

/** Ce qui empêche cette personne d'agir maintenant, ou null. */
function blocage() {
  const { droit, main, moi } = etat.projetWeb;
  if (lue.erreurs) return ['La publication attend la correction de l\'erreur.', 'Le brouillon est gardé tel quel ; rien ne presse.'];
  if (etat.projetWeb.archive) return ['Ce projet est archivé.', 'Demandez à l\'administrateur du studio de le rouvrir pour publier.'];
  if (droit === 'lecteur') return ['Votre droit sur ce projet est Lecteur.', 'Un concepteur peut demander la publication, un responsable peut publier.'];
  if (main && main.id !== moi.id) return [`${main.nom} modifie ce brouillon depuis ${heure(main.depuis)}.`, droit === 'responsable' ? 'Attendez que la main soit rendue, ou reprenez-la depuis la barre du haut.' : 'Vous pourrez demander la publication quand la main sera libre.'];
  return null;
}

function formulaire(demandeur) {
  const { version } = etat.projetWeb;
  const d = lue.demande;
  const echecs = lue.scenarios.echecs.length;
  const aide = manque ? 'Écrivez une phrase : elle sert à retrouver la version plus tard.'
    : lue.autrePersonne ? 'Ce projet demande qu\'une personne qui n\'a pas modifié le brouillon le publie. Vous l\'avez modifié : un autre responsable publiera.'
      : demandeur ? 'Elle sera proposée au responsable, qui pourra la changer.'
        : d ? `Proposée par ${d.par.nom}, vous pouvez la changer.` : 'Exemple : « Ajoute le congé exceptionnel ».';
  const suite = confirme && !demandeur
    ? `<section class="studio-carte-confirmation" role="alertdialog" aria-labelledby="publier-titre" aria-describedby="publier-texte"><h2 id="publier-titre">Publier « ${echapper(phraseMontree().trim())} » ?</h2><div id="publier-texte"><p>${echapper(`Cette version devient la référence du projet${version ? ` ; celle du ${jour(version.date)} reste dans la liste` : ''}.${echecs ? ` Elle portera la mention « ${mentionEchec(echecs)} ».` : ''}`)}</p><p class="studio-petit">Rien n'est mis en service.</p></div><div class="studio-actions">${bouton('publier', 'Publier la version', 'est-accent')}${bouton('annuler', 'Annuler', 'est-nu')}</div></section>`
    : `<div class="studio-actions">${bouton('demander', demandeur ? 'Demander la publication' : 'Publier…', 'est-accent')}<a class="studio-bouton est-nu" href="#/brouillon">Revenir au brouillon</a></div>`;
  return `<section class="studio-pile"><div class="studio-phrase"><label for="publier-phrase">Ce que cette version apporte, en une phrase (obligatoire)</label><input id="publier-phrase" type="text" maxlength="120" autocomplete="off" value="${echapper(phraseMontree())}" aria-describedby="publier-aide"${manque ? ' aria-invalid="true"' : ''}><p id="publier-aide" class="${manque ? 'est-faute' : 'studio-petit'}">${echapper(aide)}</p></div>${suite}</section>`;
}

export function vuePublier() {
  const { droit, version, libelle, moi } = etat.projetWeb;
  const demandeur = droit === 'concepteur' || Boolean(lue?.autrePersonne);
  const titre = entete(demandeur ? 'Demander la publication' : 'Publier une version', [libelle, ouEnEst()].filter(Boolean).join(' · '));
  const cadre = (corps) => page(`<div class="studio-publier">${titre}${corps}</div>`);
  if (!etat.projet.brouillon) return cadre('<section class="studio-note"><p><strong>Aucun brouillon à publier.</strong></p><p class="studio-petit">Une première saisie ouvre un brouillon.</p></section>');
  const sens = '<section class="studio-note est-info" aria-labelledby="publier-sens"><h2 id="publier-sens">Publier ne met rien en service</h2><p>Publier fixe la version de référence du projet : celle que les membres relisent, exportent et comparent. L\'application utilisée par les agents ne change pas.</p></section>';
  if (!lue || lue.projet !== etat.projetWeb.id || (!lue.erreur && !lue.brouillon)) return cadre(`${sens}<p role="status">Contrôle du modèle et des scénarios…</p>`);
  if (lue.erreur) return cadre(`${sens}<section class="studio-note est-attention" role="alert"><p><strong>Les contrôles n'ont pas abouti.</strong> ${echapper(lue.erreur)}.</p><div class="studio-actions">${bouton('relire', 'Réessayer')}</div></section>`);
  const arret = blocage();
  const demandeIci = lue.demande && droit !== 'lecteur' && demandeur ? lue.demande : null;
  const changements = lue.changements.length ? puces(lue.changements) : `<p class="studio-petit">${version ? 'Aucune différence avec cette version.' : 'Le projet est encore vide. Vous pouvez publier, ou attendre d\'avoir décrit un premier objet.'}</p>`;
  const demandee = demandeIci && `<section class="studio-note est-bon" role="status"><h2>Publication demandée</h2><p>Un responsable verra la demande sur l'accueil et dans le projet. ${demandeIci.par.id === moi.id ? 'Votre phrase l\'accompagne' : `Demandée par ${echapper(demandeIci.par.nom)}`} : « ${echapper(demandeIci.phrase)} ».</p><p class="studio-petit">La main est rendue. Une nouvelle saisie dans le brouillon annule la demande.</p>${demandeIci.par.id === moi.id || droit === 'responsable' ? `<div class="studio-actions">${bouton('retirer', 'Retirer la demande')}</div>` : ''}</section>`;
  return cadre(`${sens}
<section class="studio-pile" aria-labelledby="publier-changements"><h2 id="publier-changements">${version ? `Ce qui change depuis la version du ${jour(version.date)}` : 'Ce que contient cette première version'}</h2>${changements}</section>
<section class="studio-pile" aria-labelledby="publier-controles"><h2 id="publier-controles">Contrôles</h2><ul class="studio-controles">${controles().map(controle).join('')}</ul></section>
${demandee ?? (arret ? `<section class="studio-note" role="status"><p><strong>${echapper(arret[0])}</strong></p><p class="studio-petit">${echapper(arret[1])}</p></section>` : formulaire(demandeur))}`);
}

// ---- Versions -----------------------------------------------------------------------------------------------------

let versions = null; // { projet, liste }
let choix = null; // version montrée ; null : la plus récente
let avec = null; // ce à quoi elle est comparée ; null : la précédente
let repartirDemande = false;
let exportee = null; // { id, nom } de la version qui vient d'être exportée
const differences = new Map(); // « id|avec|empreinte » → changements, « … » pendant la lecture, ou { erreur }

export async function lireVersions() {
  const { id } = etat.projetWeb;
  try { versions = { projet: id, liste: (await appelerStudio('GET', `${adresse()}/versions`)).versions }; } catch (e) { versions = { projet: id, erreur: e.message }; }
  if (route().vue === 'versions') redessiner();
}

function comparables(liste, v) {
  const memeJour = (x) => liste.filter((y) => jour(y.date) === jour(x.date)).length > 1;
  return [...liste.filter((x) => x.id !== v.id).map((x) => ({ id: x.id, numero: x.numero, nom: `la version du ${jour(x.date)}${memeJour(x) ? ` à ${heure(x.date)}` : ''}` })), ...(etat.projet.brouillon ? [{ id: 'brouillon', nom: 'le brouillon en cours' }] : [])];
}

function lireDifferences(v, autre) {
  const cle = `${v.id}|${autre.id}|${autre.id === 'brouillon' ? etat.projet.empreinte : ''}`;
  if (!differences.has(cle)) {
    differences.set(cle, null);
    appelerStudio('GET', `${adresse()}/versions/${v.id}/changements?depuis=${autre.id}`)
      .then((r) => differences.set(cle, r.changements.map((c) => c.resume)), (e) => differences.set(cle, { erreur: e.message }))
      .finally(() => { if (route().vue === 'versions') redessiner(); });
  }
  return differences.get(cle);
}

function detail(liste, v) {
  const { droit, main, moi } = etat.projetWeb;
  const options = comparables(liste, v);
  const autre = options.find((o) => o.id === avec) ?? options.find((o) => o.numero === v.numero - 1) ?? options[0];
  const lues = autre ? lireDifferences(v, autre) : [];
  const occupe = main && main.id !== moi.id;
  const raison = etat.projetWeb.archive ? null : droit !== 'responsable' ? 'Repartir d\'une version ouvre un brouillon à partir d\'elle : c\'est réservé aux responsables du projet.'
    : etat.projet.brouillon ? 'Un brouillon est en cours : publiez-le ou abandonnez-le avant de repartir d\'une version.'
      : occupe ? `${main.nom} a la main sur ce projet : attendez que la main soit rendue, ou reprenez-la depuis la barre du haut.` : null;
  const suite = !autre ? '<p class="studio-petit">C\'est la seule version : rien à comparer pour l\'instant.</p>'
    : lues === null ? '<p class="studio-petit">Comparaison…</p>' : lues.erreur ? `<p class="studio-petit">La comparaison n'a pas abouti : ${echapper(lues.erreur)}.</p>` : lues.length ? puces(lues) : '<p class="studio-petit">Aucune différence.</p>';
  return `<section class="studio-pile" aria-labelledby="version-titre"><div><h2 class="studio-titre-version" id="version-titre">${echapper(v.phrase)}</h2><p class="studio-petit">Publiée le ${jour(v.date)} à ${heure(v.date)} par ${echapper(v.par.nom)}</p></div>
<div class="studio-actions">${droit === 'responsable' ? bouton('repartir-demander', 'Repartir de cette version…', '', raison ? 'disabled aria-describedby="version-raison"' : '') : ''}${bouton('exporter', 'Exporter')}</div>
${raison ? `<p class="studio-petit" id="version-raison">${echapper(raison)}</p>` : ''}
${exportee?.id === v.id ? `<p class="studio-note est-bon" role="status"><strong>Fichier « ${echapper(exportee.nom)} » préparé.</strong> <span class="studio-petit">Le fichier contient le modèle, ses fichiers joints et les modules utilisés. Ni brouillon, ni conversation.</span></p>` : ''}
${repartirDemande && !raison ? `<section class="studio-carte-confirmation" role="alertdialog" aria-labelledby="repartir-titre" aria-describedby="repartir-texte"><h3 id="repartir-titre">Repartir de la version du ${jour(v.date)} ?</h3><p id="repartir-texte">Un brouillon s'ouvre avec le contenu de cette version, et vous prenez la main. Toutes les versions restent dans la liste ; rien n'est publié.</p><div class="studio-actions">${bouton('repartir', 'Ouvrir le brouillon', 'est-fort')}${bouton('repartir-annuler', 'Annuler', 'est-nu')}</div></section>` : ''}
<div class="studio-pile"><div class="studio-comparer"><h3>Différences</h3>${autre ? `<label for="version-avec">par rapport à</label><select id="version-avec">${options.map((x) => `<option value="${x.id}"${x.id === autre.id ? ' selected' : ''}>${echapper(x.nom)}</option>`).join('')}</select>` : ''}</div><div aria-live="polite">${suite}</div></div></section>`;
}

export function vueVersions() {
  const titre = entete('Versions publiées', 'Chaque publication reste ici. La plus récente est la version de référence du projet.', etat.projetWeb.droit === 'responsable' && !etat.projetWeb.archive ? `<a class="studio-bouton" href="/importer/${etat.projetWeb.id}">Importer dans ce projet…</a>` : '');
  if (!versions || versions.projet !== etat.projetWeb.id) return page(`${titre}<p role="status">Lecture des versions…</p>`);
  if (versions.erreur) return page(`${titre}<section class="studio-note est-attention" role="alert"><p>${echapper(versions.erreur)}</p></section>`);
  const { liste } = versions;
  const brouillon = ouEnEst();
  const bandeau = brouillon ? `<div class="studio-note est-rang"><p><strong>${echapper(brouillon)}</strong><span class="studio-petit">, pas encore publié</span></p><a href="#/brouillon">Voir le brouillon</a></div>` : '';
  if (!liste.length) return page(`${titre}${bandeau}<section class="studio-note"><p><strong>Aucune version pour l'instant</strong></p><p class="studio-petit">La première apparaîtra ici après la première publication.</p></section>`);
  const v = liste.find((x) => x.id === choix) ?? liste[0];
  const lignes = liste.map((x, i) => `<li><button type="button" data-publication="choisir" data-version="${x.id}"${x.id === v.id ? ' aria-current="true"' : ''}><strong>${echapper(x.phrase)}</strong><span class="studio-petit">${jour(x.date)} à ${heure(x.date)}, par ${echapper(x.par.nom)}</span>${i === 0 ? '<span class="studio-petit est-reference">Version de référence</span>' : ''}${x.echecs ? `<span class="studio-petit est-attention">${mentionEchec(x.echecs)}</span>` : ''}</button></li>`).join('');
  return page(`${titre}${bandeau}<div class="studio-versions"><section aria-label="Liste des versions"><ul>${lignes}</ul></section>${detail(liste, v)}</div>`);
}

// ---- Lecture à l'ouverture de la page, et à chaque changement annoncé par le flux ------------------------------------

export function lireLaPage() {
  if (!etat.projetWeb) return;
  const { vue } = route();
  if (vue === 'publier') lirePublication();
  if (vue === 'versions') lireVersions();
  if (vue === 'membres') lireMembres();
  if (vue === 'livrees') lireFabrication();
}
/** Événement « contexte » du flux : demande de publication, règle ou nouvelle version. */
export async function surContexte() { await lireContexte(); lireLaPage(); }

/** Une page ouverte repart d'une saisie neuve. */
export function quitterLaPage() { lue = null; phrase = null; manque = false; confirme = false; repartirDemande = false; exportee = null; choix = null; avec = null; quitterMembres(); quitterFabrication(); }

/** Ouvre une page en y portant un message. */
function aller(ancre, titre, texte) {
  etat.message = { variant: 'success', titre, texte };
  etat.garderMessage = true;
  location.hash = ancre;
}

// ---- Gestes -------------------------------------------------------------------------------------------------------

const GESTES = {
  relire() { lue = null; redessiner(); return lirePublication(); },
  async demander() {
    const texte = phraseMontree().trim();
    if (!texte) { manque = true; dessiner(); viser('#publier-phrase'); return; }
    if (etat.projetWeb.droit === 'responsable' && !lue.autrePersonne) { confirme = true; dessiner(); viser('[data-publication="publier"]'); return; }
    await appelerStudio('POST', `${adresse()}/demande`, { phrase: texte });
    await surContexte();
  },
  annuler() { confirme = false; dessiner(); viser('[data-publication="demander"]'); },
  async publier() {
    const texte = phraseMontree().trim();
    await appelerStudio('POST', `/p/${etat.projetWeb.id}/api/brouillon/publier`, { phrase: texte });
    lue = null;
    versions = null;
    aller('#/versions', 'Version publiée', `« ${texte} » est la version de référence du projet. Rien n'a été mis en service.`);
  },
  async retirer() { await appelerStudio('DELETE', `${adresse()}/demande`); await surContexte(); },
  choisir(cible) { choix = cible.dataset.version; avec = null; repartirDemande = false; exportee = null; etat.message = null; dessiner(); viser('[data-publication="choisir"][aria-current]'); },
  async exporter() {
    const id = choix ?? versions.liste[0].id;
    exportee = { id, nom: await telechargerStudio(`${adresse()}/archive?version=${id}`) };
    dessiner();
  },
  'repartir-demander'() { repartirDemande = true; dessiner(); viser('[data-publication="repartir"]'); },
  'repartir-annuler'() { repartirDemande = false; dessiner(); viser('[data-publication="repartir-demander"]'); },
  async repartir() {
    const v = versions.liste.find((x) => x.id === choix) ?? versions.liste[0];
    const n = versions.liste.length;
    await appelerStudio('POST', `${adresse()}/versions/${v.id}/repartir`, {});
    aller('#/brouillon', 'Brouillon ouvert', `Il reprend la version du ${jour(v.date)}, « ${v.phrase} ». Vous avez la main ; ${n > 1 ? `les ${n} versions publiées sont toujours là` : 'la version publiée est toujours là'}.`);
  },
};

document.addEventListener('click', (ev) => {
  const cible = ev.target.closest?.('[data-publication]');
  if (!cible || cible.disabled || !etat.projetWeb) return;
  cible.disabled = true;
  Promise.resolve(GESTES[cible.dataset.publication](cible)).catch((e) => {
    confirme = false;
    etat.message = { variant: 'error', titre: 'Action impossible', texte: e.message };
    dessiner();
    surContexte().catch(() => {});
  }).finally(() => { cible.disabled = false; });
});
document.addEventListener('input', (ev) => {
  if (ev.target.id !== 'publier-phrase') return;
  phrase = ev.target.value;
  if (!manque && !confirme) return;
  // La faute ou la confirmation ne valent plus pour ce texte ; le curseur reste où il est.
  [manque, confirme] = [false, false];
  const { selectionStart: debut, selectionEnd: fin } = ev.target;
  dessiner();
  const champ = racine.querySelector('#publier-phrase');
  champ?.focus();
  champ?.setSelectionRange(debut, fin);
});
document.addEventListener('change', (ev) => {
  if (ev.target.id !== 'version-avec') return;
  avec = ev.target.value;
  dessiner();
  viser('#version-avec');
});
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || !(confirme || repartirDemande)) return;
  ev.preventDefault();
  GESTES[confirme ? 'annuler' : 'repartir-annuler']();
});
