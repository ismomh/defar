// Studio, client : relecture d'un brouillon entier (docs/conception-studio-echelle.md, décision 10, section 8), de la
// même forme que la revue d'une proposition. À gauche : le contrôle, les étapes en lecture (numéro, origine, demande,
// nombre de changements), les changements faits à la main hors des étapes, signalés, puis la différence finale entre
// le projet et la copie de travail ; en pied, « Publier dans le projet », le geste qui conclut. À droite : « Ce que
// verra l'utilisateur » et « Modèle », calculés sur cette différence (colonne de la revue, vue-revue.js).
import * as S from '../interface.js';
import { date, echapper, messages, page, pluriel } from './commun.js';
import { etat } from './etat.js';
import { tableAnomalies, lieuAnomalie } from './vue-anomalies.js';
import { colonneDetail, detailLigne } from './vue-revue.js';

/** Un changement de la différence finale : résumé, sorte, marque « hors des étapes », détails et détail technique repliés. */
const ligneChangement = (c, i) => {
  const l = { changements: [c], operation: { op: '' } };
  return `<div class="studio-ligne est-decidee" data-changement="${i}">
  <div class="studio-ligne-tete"><span class="studio-ligne-titre">${echapper(c.resume)}</span>${c.horsEtapes ? '<wf-badge variant="warning">hors des étapes</wf-badge>' : ''}<span class="studio-sorte">${echapper(S.sorteLigne(l))}</span></div>
  <div class="studio-ligne-detail">${detailLigne(l)}</div>
</div>`;
};

/** Étapes en lecture : les étapes actives, dans l'ordre ; les étapes annulées par un retour en arrière, comptées. */
function etapesEnLecture(r) {
  const actives = r.etapes.filter((e) => e.statut !== 'annulée');
  const annulees = r.etapes.length - actives.length;
  const ligne = (e) => `<li data-etape-lecture="${e.numero}"><strong>${echapper(`Étape ${e.numero}`)}</strong> · proposition <a href="#/propositions/${echapper(e.proposition)}">${echapper(e.proposition)}</a>${e.source ? ` <span class="studio-petit">(${echapper(S.ORIGINES[e.source] ?? e.source)})</span>` : ''}${e.demande ? ` · « ${echapper(e.demande)} »` : ''} · <span class="studio-petit">${echapper(e.changementsInconnus ? 'changements non détaillés' : pluriel(e.changements, 'changement'))}</span></li>`;
  return `<div class="studio-sous-titre">${echapper(`Étapes (${actives.length})`)}</div>
<p class="studio-petit studio-consigne">Chaque proposition acceptée dans le brouillon en est une étape, donnée ici pour mémoire : la relecture porte sur leur effet d'ensemble.${annulees ? ` ${echapper(`${pluriel(annulees, 'étape annulée', 'étapes annulées')} par un retour en arrière n'y ${annulees > 1 ? 'comptent' : 'compte'} pas.`)}` : ''}</p>
${actives.length ? `<ol class="studio-etapes-lecture" data-etapes-lecture>${actives.map(ligne).join('')}</ol>` : '<p class="studio-petit">Aucune étape : le brouillon n\'a reçu aucune proposition.</p>'}`;
}

/** Changements faits à la main dans la copie de travail depuis la dernière étape : signalés comme tels. */
function blocHorsEtapes(h) {
  if (!h) return '';
  const depuis = h.etape ? `depuis l'étape ${h.etape}` : 'depuis son ouverture';
  const titre = h.changements ? `${pluriel(h.changements.length, 'changement fait', 'changements faits')} à la main dans le brouillon, hors des étapes (${depuis})` : `Le brouillon a été modifié à la main, hors des étapes (${depuis})`;
  return `<wf-alert variant="warning" title="${echapper(titre)}" data-hors-etapes>Ils ne viennent d'aucune proposition. Ils sont dans la différence ci-dessous, marqués « hors des étapes » ; un retour à une étape les écarterait.${h.changements?.length ? `<ul class="studio-resumes">${h.changements.map((c) => `<li>${echapper(c.resume)}</li>`).join('')}</ul>` : ''}</wf-alert>`;
}

/** Revues demandées du brouillon : la dernière, avec sa page à télécharger. */
function blocRevuesDemandees(b) {
  const derniere = b.revues?.at(-1);
  if (!derniere) return '';
  return `<div class="studio-revue-demandee" data-revue-demandee tabindex="-1" role="region" aria-label="${echapper(`Revue demandée le ${date(derniere.date)}`)}">
      <div class="studio-revue-demandee-tete"><wf-icon name="eye"></wf-icon><strong>${echapper(`Revue demandée le ${date(derniere.date)}`)}</strong>${b.revues.length > 1 ? `<span class="studio-petit">${echapper(`(${pluriel(b.revues.length, 'demande')})`)}</span>` : ''}<wf-button ghost icon="download" data-action="revue-telecharger" data-fichier="${echapper(derniere.fichier)}">Télécharger la page de revue</wf-button></div>
      <p class="studio-petit">${echapper(`Page autonome en lecture seule, à transmettre au relecteur : .defar/revues/${derniere.fichier}. Le brouillon reste à publier ou à abandonner ici.`)}</p>
    </div>`;
}

/** Contrôle : anomalies que la publication introduirait dans le projet, ou qu'elle corrigerait. */
function controle(c) {
  const introduites = c.introduites.length
    ? `<div class="studio-controle est-erreur"><wf-icon name="warning"></wf-icon>${echapper(`Publier le brouillon introduirait ${pluriel(c.introduites.length, 'anomalie')} dans le projet`)}</div>
  <details class="studio-technique"><summary>Voir les anomalies</summary>${tableAnomalies(c.introduites, '')}</details>`
    : `<div class="studio-controle"><wf-icon name="check"></wf-icon>${c.valide ? 'Le modèle reste valide' : 'Aucune anomalie introduite (le projet en avait déjà)'}</div>`;
  const corrigees = c.corrigees.length ? `<p class="studio-petit">${echapper(`${pluriel(c.corrigees.length, 'anomalie corrigée', 'anomalies corrigées')} par le brouillon : ${c.corrigees.slice(0, 3).map((a) => `${lieuAnomalie(a)} (${a.message})`).join(' ; ')}${c.corrigees.length > 3 ? '…' : ''}`)}</p>` : '';
  return `${introduites}${corrigees}`;
}

export function vueRelecture() {
  const r = etat.relecture;
  if (!etat.projet?.brouillon || r?.erreur === 'aucun') {
    return page(`<wf-empty title="Aucun brouillon ouvert" icon="git-branch">La relecture porte sur le brouillon ouvert : il a été publié ou abandonné, ou n'a pas encore été ouvert.<wf-button slot="actions" icon="git-branch" href="#/brouillon">Voir la page Brouillon</wf-button></wf-empty>`);
  }
  if (!r) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
  if (r.erreur) return page(`<wf-alert variant="error" title="Relecture impossible">${echapper(r.erreur)}</wf-alert>`);
  const b = r.brouillon;
  const erreurs = r.controle.erreurs;
  const colonneLignes = `<section class="studio-revue-lignes" aria-label="${echapper(`Brouillon ${b.id}`)}">
  <div class="studio-revue-entete">
    <div class="studio-petit">${echapper(`Brouillon ${b.id} · ouvert le ${date(b.ouvert)} · relecture du brouillon entier`)}${b.revues?.length ? ' · <wf-badge variant="info">en revue</wf-badge>' : ''}</div>
    <h1>${echapper(`Relire le brouillon « ${b.nom} »`)}</h1>
    ${blocRevuesDemandees(b)}
    ${controle(r.controle)}
  </div>
  <div class="studio-revue-corps">
    ${messages()}
    ${etapesEnLecture(r)}
    ${blocHorsEtapes(r.horsEtapes)}
    <div class="studio-sous-titre">${echapper(`Changements par rapport au projet (${r.changements.length})`)}</div>
    <p class="studio-petit studio-consigne">La différence entre le projet et le brouillon tel qu'il est, quelles que soient les étapes qui l'ont produite.</p>
    ${r.changements.length ? r.changements.map(ligneChangement).join('\n') : '<p class="studio-petit">Aucun changement : le brouillon est identique au projet.</p>'}
    <p class="studio-petit studio-mention">Les résumés sont calculés par la plateforme à partir des métadonnées, jamais rédigés par l'IA.</p>
  </div>
  <div class="studio-pied" data-actions-relecture>
    <span class="studio-compte">${echapper(erreurs ? `Le brouillon a ${pluriel(erreurs, 'erreur')} : à corriger avant de publier` : pluriel(r.changements.length, 'changement à publier', 'changements à publier'))}</span>
    <wf-button ghost icon="arrow-left" href="#/brouillon">Revenir au brouillon</wf-button>
    <span class="studio-pied-accepter"><wf-button primary icon="upload" data-action="brouillon-publier"${erreurs ? ' disabled' : ''}>Publier dans le projet</wf-button></span>
  </div>
</section>`;
  return `<div class="studio-revue" data-relecture>
${colonneLignes}
<section class="studio-revue-detail" aria-label="Ce que donne le brouillon" data-colonne-detail>${colonneDetail({ relecture: true })}</section>
</div>`;
}
