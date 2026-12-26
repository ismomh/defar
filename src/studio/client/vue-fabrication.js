// Studio, client : page « Mise en service » d'un Studio Web qui a une fabrique (docs/conception-telechargement.md ; maquette
// UX-T) : fabriquer la version publiée, la télécharger, puis dire qu'elle est installée. Sans fabrique, la page reste celle
// de vue-versions.js, qui appelle ce module.
import { appelerStudio } from './api.js';
import { date, dateLongue, echapper, entete, page, pluriel } from './commun.js';
import { charger, dessiner } from './dessin.js';
import { etat, lectureWeb, racine, route } from './etat.js';
import { saisieEnCours } from './flux.js';
import { frise } from './vue-bon.js';

const RYTHME = 2000; // ms entre deux lectures du suivi
const DROITS = { concepteur: 'Concepteur', lecteur: 'Lecteur' };

let lue = null; // { projet, …GET /fabrication }, ou { projet, erreur }
let confirme = false; // « La version X est-elle installée ? » est ouverte
let tour = 0;
let minuterie = null;

const adresse = () => `/studio/projets/${etat.projetWeb.id}/fabrication`;
const surLaPage = () => Boolean(etat.projetWeb?.fabrique) && route().vue === 'livrees';
const viser = (geste) => racine.querySelector(`[data-fabrication="${geste}"]`)?.focus();

const versionsDe = (l) => JSON.stringify([l.demande, l.resultat, l.enService].map((x) => x?.id));

/** Garde ce qui vient d'être lu ; ne redessine que si cela change, et jamais sous une saisie. */
function recevoir(vu) {
  const [avant, versions] = [JSON.stringify(lue), lue && versionsDe(lue)];
  lue = { projet: etat.projetWeb.id, ...vu };
  if (!surLaPage()) return;
  if (JSON.stringify(lue) !== avant) dessiner({ cadreSeul: saisieEnCours() });
  // Une version préparée, finie ou mise en service change aussi l'effet sur les données, lu avec le projet.
  if (versions && versions !== versionsDe(lue)) charger({ garderMessage: true, differer: true });
  clearTimeout(minuterie);
  if (lue.demande) minuterie = setTimeout(() => { if (surLaPage()) lireFabrication(); }, document.hidden ? RYTHME * 5 : RYTHME);
}

export async function lireFabrication() {
  if (!surLaPage()) return;
  const n = tour += 1;
  let vu;
  try { vu = await appelerStudio('GET', adresse()); } catch (e) {
    // Une coupure pendant le suivi n'efface pas ce qui est montré : la lecture suivante le remettra à jour.
    vu = lue?.projet === etat.projetWeb?.id && lue.demande ? { ...lue } : { erreur: e.message };
  }
  if (n === tour && etat.projetWeb) recevoir(vu);
}
export function quitterFabrication() { clearTimeout(minuterie); tour += 1; lue = null; confirme = false; }

// ---- Ce que montre la page --------------------------------------------------------------------------------------

const petit = (t) => `<p class="studio-petit">${echapper(t)}</p>`;
const alerte = (variant, titre, texte) => `<wf-alert variant="${variant}" title="${echapper(titre)}">${echapper(texte)}</wf-alert>`;
const bouton = (geste, libelle, classe = '', reste = '') => `<button type="button" class="wf-btn${classe && ` ${classe}`}" data-fabrication="${geste}"${reste}>${echapper(libelle)}</button>`;
const taille = (octets) => (octets < 1e6 ? `${Math.max(1, Math.round(octets / 1e3))} ko` : `${Math.round(octets / 1e6)} Mo`);
const quand = (c) => `la version publiée le ${dateLongue(c.date)}${c.par?.nom ? ` par ${c.par.nom}` : ''} : « ${c.phrase} »`;

function paquet(r) {
  if (!r.present) return petit('Le fichier n\'est plus gardé par le studio. Une version en service se retrouve chez l\'exploitant ; une autre se fabrique de nouveau.');
  const bon = etat.projet.bon?.id === r.id ? ' <a href="#/bon">Lire le bon de livraison</a>' : '';
  return `<div class="studio-paquet" data-paquet="${echapper(r.version)}"><wf-icon name="box"></wf-icon><div><strong>${echapper(r.nom)}</strong><span class="studio-petit">${echapper(`${taille(r.taille)} · Fabriquée le ${dateLongue(r.fini)}, demandée par ${r.par.nom}`)}</span><span class="studio-petit">${echapper(r.reserves ? `Conforme avec ${pluriel(r.reserves, 'réserve')}.` : 'Conforme.')}${bon}</span></div><a class="wf-btn wf-btn-primary" href="${echapper(`${adresse()}/fichier?version=${encodeURIComponent(r.version)}`)}" download>Télécharger</a></div>
<details><summary>Ce que contient le fichier, et ce qu'il faut pour l'installer</summary><ul class="studio-puces"><li>L'application prête à lancer, avec sa base de données, sa sauvegarde et un mode d'emploi pas à pas</li><li>Le bon de livraison, la liste des composants et les empreintes de contrôle</li></ul>${petit('Pour l\'installer : un serveur Linux avec Docker, un nom d\'adresse, et un fournisseur d\'identité (par exemple Keycloak) pour les comptes des utilisateurs. Le jeu d\'essai n\'est pas dans le fichier. Pour seulement voir l\'application, « Essayer » suffit.')}</details>`;
}

/** Ce qui empêche cette personne de fabriquer maintenant, ou null. */
function empechement(m) {
  const { droit, main } = etat.projetWeb;
  if (etat.projetWeb.archive) return 'Ce projet est archivé : rouvrez-le pour en fabriquer une version.';
  if (droit !== 'responsable') return `Un responsable du projet peut fabriquer une version. Votre droit sur ce projet est ${DROITS[droit] ?? droit}.`;
  if (m.brouillon) return 'Un brouillon est en cours : publiez-le ou abandonnez-le avant de fabriquer une version.';
  if (lectureWeb() === 'main') return `${main.nom} a la main sur ce projet : attendez que la main soit rendue.`;
  if (m.enAttente) return 'Répondez d\'abord aux décisions ci-dessus.';
  return null;
}

/** Numéro et bouton pour lancer une fabrication, ou la raison pour laquelle on ne le peut pas. */
function formulaire(m, numero, libelle, note) {
  const raison = empechement(m);
  if (etat.projetWeb.droit !== 'responsable' || etat.projetWeb.archive) return petit(raison);
  const arret = raison || !lue.enMarche;
  return `<div class="studio-version-preparer"><wf-input data-maj-version label="Numéro de la version" value="${echapper(numero)}"></wf-input>${bouton('fabriquer', libelle, 'wf-btn-primary', arret ? ' disabled aria-describedby="fabrication-note"' : '')}</div><p class="studio-petit" id="fabrication-note">${echapper(raison ?? note)}</p>`;
}

function echecsDe(r) {
  const { echecs: x } = r;
  if (!x?.lignes.length) return r.message ? petit(`Ce que dit la fabrique : ${r.message}`) : '';
  const lien = x.rang === 0 ? '<a href="#/anomalies">Voir les anomalies</a>' : [1, 3].includes(x.rang) ? '<a href="#/modele/scenarios">Ouvrir les scénarios</a>' : '';
  return `<div class="studio-liste">${x.lignes.map((l) => `<div class="studio-bon-ligne"><span><strong>${echapper(l.titre)}</strong>${l.detail ? `<span class="studio-petit">${echapper(l.detail)}</span>` : ''}</span>${l.tenuAEcart ? '<span class="studio-petit">Tenu à l\'écart</span>' : ''}</div>`).join('')}</div>${x.total > x.lignes.length ? petit(`et ${pluriel(x.total - x.lignes.length, 'autre')}.`) : ''}${lien ? `<p>${lien}</p>` : ''}`;
}
function titreDEchec({ echecs: x }) {
  if (!x?.total) return 'La fabrication s\'est interrompue';
  if (x.rang === 1 && x.lignes.every((l) => !l.scenario)) return 'La version n\'est pas prête : aucun scénario ne la vérifie';
  const quoi = x.rang === 0 ? pluriel(x.total, 'erreur du modèle', 'erreurs du modèle') : `${pluriel(x.total, [1, 3].includes(x.rang) ? 'scénario' : 'vérification')} ${x.total > 1 ? 'ont' : 'a'} échoué`;
  return `La version n'est pas prête : ${quoi}`;
}

/** Étape « Fabriquer la version », selon où en est le projet : { haut, corps, faite }. */
function fabriquer(m, numero, change) {
  const { demande: d, resultat: r, publiee } = lue;
  const annonce = publiee ? `<p>Elle contiendra ${echapper(quand(publiee))}.</p>` : '';
  const panne = lue.enMarche ? '' : alerte('warning', 'La fabrique du studio ne répond pas', 'Aucune version ne peut être fabriquée pour l\'instant. Prévenez l\'administrateur du studio. Le reste du studio fonctionne.');
  const arreter = (libelle) => (etat.projetWeb.droit === 'responsable' ? `<div class="studio-actions">${bouton('arreter', libelle)}</div>` : '');
  if (d) {
    const attend = d.etat === 'en-attente';
    return { haut: panne, corps: attend
      ? `<p role="status">${echapper(lue.enMarche ? `En attente : la version ${d.version} partira dès que la fabrique sera libre.` : `La version ${d.version} attend que la fabrique réponde.`)}</p>${arreter('Retirer de la file')}`
      : `<p role="status">${echapper(`Fabrication de la version ${d.version}, demandée le ${dateLongue(d.le)}. Vous pouvez continuer à travailler ou fermer cette page.`)}</p>${frise(d.etapes)}${arreter('Arrêter la fabrication')}` };
  }
  if (r?.etat === 'echec') return { haut: panne + alerte('error', titreDEchec(r), r.echecs?.total ? 'Rien n\'est à télécharger. Corrigez le projet, publiez-le, puis fabriquez de nouveau.' : 'Rien n\'est à télécharger. Fabriquez de nouveau ; si cela recommence, prévenez l\'administrateur du studio.'), corps: `${frise(r.etapes)}${echecsDe(r)}${formulaire(m, numero, 'Fabriquer de nouveau', 'Compter quelques minutes.')}` };
  if (r && !change) {
    const refaire = r.present ? '' : formulaire(m, numero, 'Fabriquer de nouveau', 'Le fichier n\'est plus gardé par le studio.');
    return { haut: panne, corps: `<p>Fabriquée à partir de ${echapper(quand(r.contenu))}.</p>${frise(r.etapes)}${refaire}${etat.projetWeb.droit === 'responsable' ? '' : petit(empechement(m))}`, faite: true };
  }
  if (r) {
    const autre = publiee && publiee.numero !== r.contenu.numero;
    return { haut: panne + alerte('info', autre ? 'Le projet a été publié de nouveau depuis cette fabrication' : 'Le projet a changé depuis cette fabrication', autre ? `Le fichier ci-dessous ne contient pas « ${publiee.phrase} », publié le ${dateLongue(publiee.date)}.` : 'Une décision a changé : le fichier ci-dessous ne la contient pas.'), corps: `${annonce}${formulaire(m, numero, 'Fabriquer de nouveau', `Tant que la ${r.version} n'est pas en service, la nouvelle fabrication la remplace.`)}` };
  }
  const attente = m.enService ? `Les utilisateurs continuent en ${m.enService.version} pendant ce temps. Compter quelques minutes.` : 'Compter quelques minutes. Une version ne se télécharge que si toutes les vérifications ont réussi.';
  return { haut: panne, corps: `${annonce}${formulaire(m, numero, 'Fabriquer la version', attente)}` };
}

function miseEnService(m, r, pret) {
  if (!pret) return petit(m.enService ? 'Se déclare ici une fois l\'essai sans écart et la version installée.' : 'Se déclare ici une fois l\'application installée sur le serveur.');
  if (etat.projetWeb.droit !== 'responsable') return petit('Un responsable la déclarera ici une fois installée.');
  if (confirme) {
    return `<section class="studio-carte-confirmation" role="alertdialog" aria-labelledby="service-titre" aria-describedby="service-texte"><h2 id="service-titre">La version ${echapper(r.version)} est-elle installée ?</h2><div id="service-texte"><p>Elle sera marquée « en service » à la date d'aujourd'hui et ne pourra plus être fabriquée de nouveau. Le studio n'agit pas sur votre serveur.</p></div><div class="studio-actions">${bouton('installer', 'Oui, elle est en service', 'wf-btn-primary')}${bouton('installer-annuler', 'Annuler', 'wf-btn-ghost')}</div></section>`;
  }
  return `${petit('Une fois l\'application installée et vérifiée sur le serveur, dites-le ici : la version ne changera plus, et la prochaine sera préparée comme une mise à jour, sans perdre les données.')}<div class="studio-actions">${bouton('installer-demander', 'La version est installée')}</div>`;
}

/**
 * La page, à partir de l'effet sur les données `m` (GET /api/mise-a-jour) et des morceaux que partage vue-versions.js :
 * `numeroPropose`, `etape`, `decisions` (liste des questions), `essai` (compte rendu de l'exploitant) et `resumeDeLEffet`, reçus
 * plutôt qu'importés : publication.js charge ce module avant ceux des surfaces de saisie.
 */
export function vueFabrication(m, { numeroPropose, etape, decisions, essai, resumeDeLEffet }) {
  const cadre = (sous, corps, titre = 'Mise en service') => page(`${entete(titre, sous)}${corps}`);
  if (!lue || lue.projet !== etat.projetWeb.id) return cadre('', '<p role="status">Lecture de la version…</p>');
  if (lue.erreur) return cadre('', alerte('warning', 'La page n\'a pas pu être lue', `${lue.erreur}.`));
  if (!lue.publiee && !lue.enService && !lue.resultat && !lue.demande) return cadre('Fabriquer l\'application et la télécharger', '<section class="studio-note"><p><strong>Rien à fabriquer pour l\'instant</strong></p><p class="studio-petit">Une version se fabrique à partir du projet publié. Publiez-le une première fois, puis revenez ici.</p></section>');
  const { demande: d, resultat: r, enService: f } = lue;
  const brouillon = m.brouillon ? '<wf-alert variant="info" title="Un brouillon est ouvert">Ses changements n\'entreront dans une version qu\'une fois publiés. <a href="#/brouillon">Voir le brouillon</a></wf-alert>' : '';
  const enPlace = m.enService ? `version ${m.enService.version}, depuis le ${date(m.enService.depuis)}` : null;
  const fichierEnService = f?.present ? paquet(f) : petit('Son fichier n\'est pas gardé ici : l\'exploitant en a un exemplaire.');

  // Rien n'a changé depuis la version en service.
  if (m.enService && m.inchange && !d && !r) {
    const declaree = f?.declaree ? `Déclarée en service le ${dateLongue(f.declaree.le)} par ${f.declaree.par.nom}. ` : '';
    return cadre(`En service depuis le ${date(m.enService.depuis)}.`, `${brouillon}<ol class="studio-version" data-version>
${etape(1, 'Fabriquer la version', f ? `<p>Fabriquée à partir de ${echapper(quand(f.contenu))}.</p>${frise(f.etapes)}` : petit('Elle a été préparée avant que ce studio ne fabrique les versions.'), true)}
${etape(2, 'Télécharger', fichierEnService, true)}
${etape(3, 'Mise en service', `<p>${echapper(`${declaree}Publiez un changement pour préparer la version suivante.`)}</p>`, true)}
</ol>`, `Version ${m.enService.version}`);
  }

  const prete = r?.etat === 'prete' ? r : null;
  const change = Boolean(prete) && !(m.preparee?.aJour && m.preparee.version === prete.version);
  const numero = d?.version ?? (prete && !change ? prete.version : etat.majVersion ?? r?.version ?? numeroPropose(m));
  const fab = fabriquer(m, numero, change);
  const telecharger = prete ? paquet(prete) : petit('Le fichier sera proposé ici dès que la fabrication aura réussi.');
  const sous = `${d ? 'Fabrication demandée.' : prete ? 'Fabriquée, pas encore en service.' : 'En préparation.'} ${enPlace ? `En service : ${enPlace}.` : prete || d ? '' : 'Aucune version n\'est encore en service.'}`.trim();
  const etapes = m.enService ? [
    [`Ce qui change depuis la version ${m.enService.version}`, `<p>${echapper(resumeDeLEffet(m))}.</p><p><a href="#/livrees/effet">Voir l'effet sur les données</a></p>${f ? `<details><summary>${echapper(`La version ${f.version}, en service`)}</summary>${fichierEnService}</details>` : ''}`, true],
    ['Décisions', decisions(m), !m.enAttente],
    ['Fabriquer la version', fab.corps, fab.faite],
    ['Télécharger', telecharger, Boolean(prete)],
    ['Essai sur une copie des données', essai(m, Boolean(prete) && !change && etat.projetWeb.droit === 'responsable'), Boolean(m.repetition?.valable)],
    ['Mise en service', miseEnService(m, prete, Boolean(prete?.present && !change && m.repetition?.valable))],
  ] : [
    ['Fabriquer la version', fab.corps, fab.faite],
    ['Télécharger', telecharger, Boolean(prete)],
    ['Mise en service', miseEnService(m, prete, Boolean(prete?.present))],
  ];
  return cadre(sous, `${fab.haut}${brouillon}<ol class="studio-version" data-version>\n${etapes.map((e, i) => etape(i + 1, ...e)).join('\n')}\n</ol>`, `Version ${prete && change ? prete.version : numero}`);
}

// ---- Gestes ----------------------------------------------------------------------------------------------------

/** Fait un acte sur la version, puis relit la page entière : le projet a pu gagner une version préparée ou en service. */
async function agir(chemin, corps) {
  const vu = await appelerStudio('POST', `${adresse()}${chemin}`, corps);
  tour += 1;
  recevoir(vu);
  await charger({ garderMessage: true }); // avant de rendre le focus
}
const GESTES = {
  async fabriquer() {
    const version = (racine.querySelector('[data-maj-version] input')?.value ?? '').trim();
    etat.message = null;
    await agir('', { version });
    etat.majVersion = null;
    viser('arreter');
  },
  async arreter() { await agir('/arreter', {}); viser('fabriquer'); },
  'installer-demander'() { confirme = true; dessiner(); viser('installer'); },
  'installer-annuler'() { confirme = false; dessiner(); viser('installer-demander'); },
  async installer() {
    const { version } = lue.resultat;
    confirme = false;
    await agir('/en-service', { version });
    etat.message = { variant: 'success', titre: `Version ${version} en service`, texte: 'Le studio garde la date. Publiez un changement pour préparer la version suivante.' };
    dessiner();
  },
};

document.addEventListener('click', (ev) => {
  const cible = ev.target.closest?.('[data-fabrication]');
  if (!cible || cible.disabled || !etat.projetWeb) return;
  cible.disabled = true;
  Promise.resolve(GESTES[cible.dataset.fabrication]()).catch((e) => {
    etat.message = { variant: 'error', titre: 'Action impossible', texte: e.message };
    dessiner();
    lireFabrication();
  }).finally(() => { cible.disabled = false; });
});
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || !confirme) return;
  ev.preventDefault();
  GESTES['installer-annuler']();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && lue?.demande) lireFabrication(); });
