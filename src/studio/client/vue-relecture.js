// Studio, client : relecture d'un brouillon entier (docs/conception-studio-echelle.md, décision 10, section 8), de la
// même forme que la revue d'une proposition. À gauche : le contrôle, les étapes en lecture (numéro, origine, demande,
// nombre de changements), les changements faits à la main hors des étapes, signalés, puis la différence finale entre
// le projet et la copie de travail ; en pied, « Publier dans le projet », le geste qui conclut. À droite : « Ce que
// verra l'utilisateur » et « Modèle », calculés sur cette différence (colonne de la revue, vue-revue.js).
import * as S from '../interface.js';
import { date, echapper, messages, page, pluriel } from './commun.js';
import { etat } from './etat.js';
import { tableAnomalies, lieuAnomalie } from './vue-anomalies.js';
import { decisionsAPrendre } from './effet-donnees.js';
import { colonneDetail, detailLigne } from './vue-revue.js';

/** Un changement de la différence finale : résumé, sorte, marque « hors des étapes », détails et détail technique repliés. */
const ligneChangement = (c, i) => {
  const l = { changements: [c], operation: { op: '' } };
  return `<div class="studio-ligne est-decidee" data-changement="${i}">
  <div class="studio-ligne-tete"><span class="studio-ligne-titre">${echapper(c.resume)}</span>${c.horsEtapes ? '<wf-badge variant="warning">hors des étapes</wf-badge>' : ''}<span class="studio-sorte">${echapper(S.sorteLigne(l))}</span></div>
  <div class="studio-ligne-detail">${detailLigne(l)}</div>
</div>`;
};

// ---- Différence finale repliée par module puis par élément (chantier 13, section 4) ------------------------------

/** Au plus autant de changements : la différence se montre dépliée ; au-delà, chaque élément se déplie à la demande. */
export const DEPLIE_JUSQUA = 12;

/** Groupes de la différence : [{ cle, label, elements: [{ cle, label, element, indices }] }], dans l'ordre d'arrivée. */
export function groupesDeLaRelecture(changements) {
  const modules = new Map();
  changements.forEach((c, i) => {
    const g = c.groupe ?? { module: null, moduleLabel: 'Autres changements', element: null, elementLabel: 'Autres changements' };
    const cm = g.module ?? '';
    if (!modules.has(cm)) modules.set(cm, { cle: cm, label: g.moduleLabel, elements: new Map() });
    const ce = g.element ? JSON.stringify([g.element.sorte, g.element.fonctionnalite ?? '', g.element.nom ?? '']) : '';
    const els = modules.get(cm).elements;
    if (!els.has(ce)) els.set(ce, { cle: `${cm}|${ce}`, label: g.elementLabel, element: g.element, indices: [] });
    els.get(ce).indices.push(i);
  });
  return [...modules.values()].map((m) => ({ ...m, elements: [...m.elements.values()] }));
}

/** Lignes d'un élément de la différence (dessinées quand il est déplié). */
export const lignesDeLElement = (changements, indices) => indices.map((i) => ligneChangement(changements[i], i)).join('\n');

/** Différence finale : un <details> par module, un par élément, avec le nombre de ses changements ; lignes à la demande. */
function differenceRepliee(changements) {
  const tout = changements.length <= DEPLIE_JUSQUA;
  const ouverts = etat.relectureOuverts ?? new Set();
  return groupesDeLaRelecture(changements).map((m) => {
    const n = m.elements.reduce((k, x) => k + x.indices.length, 0);
    const elements = m.elements.map((x) => {
      const ouvert = tout || ouverts.has(x.cle);
      const hors = x.indices.some((i) => changements[i].horsEtapes);
      return `<details class="studio-groupe-relecture studio-groupe-element" data-groupe-element="${echapper(x.cle)}"${ouvert ? ' open' : ''}><summary><span>${echapper(x.label)}</span> <span class="studio-petit">${echapper(pluriel(x.indices.length, 'changement'))}</span>${hors ? ' <wf-badge variant="warning">hors des étapes</wf-badge>' : ''}</summary><div data-changements-element="${echapper(x.cle)}">${ouvert ? lignesDeLElement(changements, x.indices) : ''}</div></details>`;
    }).join('\n');
    return `<details class="studio-groupe-relecture" data-groupe-module="${echapper(m.cle)}" open><summary><strong>${echapper(m.label)}</strong> <span class="studio-petit">${echapper(`${pluriel(n, 'changement')} · ${pluriel(m.elements.length, 'élément')}`)}</span></summary>${elements}</details>`;
  }).join('\n');
}

/**
 * Un élément de la différence est déplié (événement « toggle ») : ses lignes sont dessinées sur place, et l'élément
 * reste déplié au prochain dessin.
 */
export function deplierElementRelecture(d) {
  const cle = d.dataset.groupeElement;
  const ouverts = (etat.relectureOuverts ??= new Set());
  if (d.open) ouverts.add(cle); else ouverts.delete(cle);
  const zone = d.querySelector('[data-changements-element]');
  if (!d.open || !zone || zone.childElementCount || !etat.relecture?.changements) return;
  const x = groupesDeLaRelecture(etat.relecture.changements).flatMap((m) => m.elements).find((e) => e.cle === cle);
  if (x) zone.innerHTML = lignesDeLElement(etat.relecture.changements, x.indices);
}

/** Étapes en lecture : les étapes actives, dans l'ordre ; les étapes annulées par un retour en arrière, comptées. */
function etapesEnLecture(r) {
  const actives = r.etapes.filter((e) => e.statut !== 'annulée');
  const annulees = r.etapes.length - actives.length;
  // Une étape « Saisies directes » (chantier 13) n'a pas de proposition : son origine le dit, avec le nombre de saisies.
  const quoi = (e) => (e.saisies ? echapper(`saisies directes (${pluriel(e.lignes ?? 0, 'saisie')})`) : e.reprise ? echapper(e.demande) : e.horsOutillage ? echapper('modifications faites hors des étapes') : `proposition <a href="#/propositions/${echapper(e.proposition)}">${echapper(e.proposition)}</a>`);
  const ligne = (e) => `<li data-etape-lecture="${e.numero}"${e.saisies ? ' data-etape-saisies' : ''}><strong>${echapper(`Étape ${e.numero}`)}</strong> · ${quoi(e)}${e.source || e.saisies ? ` <span class="studio-petit">(${echapper(S.origineEtape(e))})</span>` : ''}${e.demande && !e.saisies && !e.horsOutillage ? ` · « ${echapper(e.demande)} »` : ''} · <span class="studio-petit">${echapper(e.changementsInconnus ? 'changements non détaillés' : pluriel(e.changements, 'changement'))}</span></li>`;
  return `<div class="studio-sous-titre">${echapper(`Étapes (${actives.length})`)}</div>
<p class="studio-petit studio-consigne">Chaque proposition acceptée dans le brouillon en est une étape, comme chaque suite de saisies directes, donnée ici pour mémoire : la relecture porte sur leur effet d'ensemble.${annulees ? ` ${echapper(`${pluriel(annulees, 'étape annulée', 'étapes annulées')} par un retour en arrière n'y ${annulees > 1 ? 'comptent' : 'compte'} pas.`)}` : ''}</p>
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
    ${r.changements.length ? `${r.changements.length > DEPLIE_JUSQUA ? '<p class="studio-petit studio-consigne">Rangés par module, puis par élément : dépliez un élément pour lire ses changements.</p>' : ''}<div data-difference-repliee>${differenceRepliee(r.changements)}</div>` : '<p class="studio-petit">Aucun changement : le brouillon est identique au projet.</p>'}
    <p class="studio-petit studio-mention">Les résumés sont calculés par la plateforme à partir des métadonnées, jamais rédigés par l'IA.</p>
  </div>
  <div class="studio-pied" data-actions-relecture>
    <span class="studio-compte">${echapper(erreurs ? `Le brouillon a ${pluriel(erreurs, 'erreur')} : à corriger avant de publier` : pluriel(r.changements.length, 'changement à publier', 'changements à publier'))}</span>${etat.miseAJour?.enAttente ? `
    <span class="studio-petit" data-maj-attente>${echapper(`${decisionsAPrendre(etat.miseAJour.enAttente)} sur les données : vous pouvez publier maintenant et décider plus tard, seule la version attendra.`)}</span>` : ''}
    <wf-button ghost icon="arrow-left" href="#/brouillon">Revenir au brouillon</wf-button>
    <span class="studio-pied-accepter"><wf-button primary icon="upload" data-action="brouillon-publier"${erreurs ? ' disabled' : ''}>Publier dans le projet</wf-button></span>
  </div>
</section>`;
  return `<div class="studio-revue" data-relecture>
${colonneLignes}
<section class="studio-revue-detail" aria-label="Ce que donne le brouillon" data-colonne-detail>${colonneDetail({ relecture: true })}</section>
</div>`;
}
