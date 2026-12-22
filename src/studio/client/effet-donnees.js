// Studio, client : « Effet sur les données » (docs/conception-mise-a-jour.md, M12 ; maquette docs/design/maquettes/UX-D/) :
// ce que devient l'application en service et ses données, et les questions auxquelles seul l'analyste répond. Le même
// contenu sert la relecture d'un brouillon et la préparation d'une version (vue-versions.js).
import { appeler } from './api.js';
import { date, echapper, pluriel } from './commun.js';
import { dessiner } from './dessin.js';
import { etat, route } from './etat.js';
import { nomRetenu } from './vue-documents.js';

/** La relecture d'un brouillon juge le brouillon ; la préparation d'une version, le projet publié. */
const etatDeLaPage = () => (route().vue === 'relecture' ? 'brouillon' : 'projet');

/** État de la mise à jour pour les vues qui le montrent, null pour les autres ; { erreur } si le modèle ne permet pas de le calculer. */
export async function effetDeLaVue(r, brouillon) {
  if (!['relecture', 'versions', 'effet'].includes(r.vue) || (r.vue === 'relecture' && !brouillon)) return null;
  return appeler('GET', `/api/mise-a-jour?etat=${r.vue === 'relecture' ? 'brouillon' : 'projet'}`).catch((e) => ({ erreur: e.message }));
}

export const decisionsAPrendre = (n) => `${pluriel(n, 'décision')} à prendre`;

/** « 4 décisions à prendre, 2 changements automatiques, aucune perte ». */
export function resumeDeLEffet(m) {
  const pertes = m.questions.filter((q) => q.decision?.perte).length;
  if (!m.questions.length && !m.automatiques.length) return 'Aucun effet sur les données';
  return `${m.enAttente ? decisionsAPrendre(m.enAttente) : m.questions.length ? 'Tout est décidé' : 'Rien à décider'}, ${m.automatiques.length ? pluriel(m.automatiques.length, 'changement automatique', 'changements automatiques') : 'aucun changement automatique'}, ${pertes ? pluriel(pertes, 'perte de données', 'pertes de données') : 'aucune perte'}`;
}

const circuit = (version, etapes) => `<span class="studio-petit">Version ${echapper(version)}</span><ol class="studio-pas">${etapes.map((e) => `<li${e.neuf ? ' class="est-neuf"' : ''}>${e.neuf ? '<span aria-hidden="true">+ </span>' : ''}${echapper(e.libelle)}</li>`).join('')}</ol>`;

/** Champ d'un choix qui attend une valeur. */
function champDe(q, c, valeur) {
  const id = `maj-valeur-${q.id}`;
  const attributs = `id="${id}" data-maj-valeur="${echapper(q.id)}"`;
  const options = c.saisie.champ === 'boolean' ? [{ valeur: 'true', libelle: 'Oui' }, { valeur: 'false', libelle: 'Non' }] : c.saisie.options;
  const champ = options
    ? `<select ${attributs}><option value="">Choisir…</option>${options.map((o) => `<option value="${echapper(o.valeur)}"${o.valeur === valeur ? ' selected' : ''}>${echapper(o.libelle)}</option>`).join('')}</select>`
    : `<input ${attributs} type="${c.saisie.champ}"${c.saisie.champ === 'number' ? ' step="any"' : ''} value="${echapper(valeur ?? '')}">`;
  return `<div class="studio-maj-champ"><label for="${id}">${echapper(c.saisie.libelle)}</label>${champ}${options && !options.length ? '<span class="studio-petit">Aucune relation ne mène à une structure : prenez un autre choix.</span>' : ''}</div>`;
}

const saisiePour = (id) => (etat.majSaisies[id] ??= {});

function corpsDUneQuestion(q) {
  if (q.decision && !saisiePour(q.id).ouverte) {
    const d = q.decision;
    return `<div class="studio-maj-reponse${d.perte ? ' est-perte' : ''}"><wf-icon name="check"></wf-icon><div><strong>${echapper(d.texte)}</strong><p class="studio-petit">${echapper(`Décidé par ${d.par}, le ${date(d.le)}`)}</p></div><wf-button ghost data-action="maj-modifier" data-question="${echapper(q.id)}">Modifier</wf-button></div>`;
  }
  const s = saisiePour(q.id);
  const seul = q.choix.length === 1 ? q.choix[0] : null;
  const choisi = seul ?? q.choix.find((c) => c.choix === s.choix);
  const radios = `<fieldset class="studio-maj-choix"><legend class="studio-hors-ecran">${echapper(q.texte)}</legend>${q.choix.map((c) => `<label><input type="radio" name="maj-${echapper(q.id)}" value="${echapper(c.choix)}" data-maj-choix="${echapper(q.id)}"${c === choisi ? ' checked' : ''}><span><strong>${echapper(c.titre)}</strong>${c.detail ? `<span class="studio-petit">${echapper(c.detail)}</span>` : ''}</span>${c.perte ? '<span class="studio-maj-effet est-perte">Perte</span>' : c.propose ? '<span class="studio-maj-effet">Proposé</span>' : ''}</label>`).join('')}</fieldset>`;
  if (s.perte && choisi?.perte) {
    return `${radios}<div class="studio-maj-perte" role="alertdialog" aria-labelledby="maj-perte-${echapper(q.id)}" data-maj-perte><strong id="maj-perte-${echapper(q.id)}">${echapper(choisi.titre)} ?</strong><p>Après la mise en service, seule la sauvegarde faite juste avant permettrait de retrouver ces données.</p><div class="studio-actions"><wf-button danger data-action="maj-decider" data-perte data-question="${echapper(q.id)}">${echapper(choisi.titre)}</wf-button><wf-button data-action="maj-perte-annuler" data-question="${echapper(q.id)}">Annuler</wf-button></div></div>`;
  }
  const manque = !choisi || (choisi.saisie && [undefined, ''].includes(s.valeur));
  return `${radios}${choisi?.saisie ? champDe(q, choisi, s.valeur) : ''}<div class="studio-actions"><wf-button data-action="maj-decider" data-question="${echapper(q.id)}"${manque ? ' disabled' : ''}>${choisi?.perte ? `${echapper(choisi.titre)}…` : 'Confirmer ce choix'}</wf-button>${q.decision ? `<wf-button ghost data-action="maj-garder" data-question="${echapper(q.id)}">Garder la réponse actuelle</wf-button>` : ''}</div>`;
}

/** D'où viennent les nombres affichés, ou pourquoi il n'y en a pas. */
const sourceDesNombres = (m) => (m.repetition
  ? ` Nombres relevés le ${date(m.repetition.le)}, lors d'un essai sur une copie des données.`
  : ' Aucun essai n\'a encore été fait sur une copie des données : le studio ne peut donc pas dire combien d\'enregistrements sont touchés. Vous pouvez décider quand même.');

const question = (m, q) => `<article class="studio-maj-question" id="maj-${echapper(q.id)}" tabindex="-1" data-maj-question="${echapper(q.id)}">
<header><h3>${echapper(q.texte)}</h3><span class="studio-maj-effet ${q.decision ? (q.decision.perte ? 'est-perte' : 'est-decide') : 'est-a-decider'}">${q.decision ? (q.decision.perte ? 'Perte' : 'Décidé') : 'À décider'}</span></header>
${q.touches === null ? '' : `<p class="studio-petit" data-maj-touches>${echapper(q.touches ? pluriel(q.touches, 'enregistrement concerné', 'enregistrements concernés') : 'Aucun enregistrement concerné')}</p>`}
${q.circuits ? `<div class="studio-maj-circuits">${circuit(m.enService.version, q.circuits.avant)}${circuit('à venir', q.circuits.apres)}</div>` : ''}
${corpsDUneQuestion(q)}
</article>`;

/** Contenu de l'onglet, ou de la page « Effet sur les données » d'une version. */
export function effetSurLesDonnees() {
  const m = etat.miseAJour;
  if (!m) return '<p class="studio-petit">Calcul de l\'effet sur les données…</p>';
  if (m.erreur) return `<wf-alert variant="warning" title="Effet inconnu">${echapper(m.erreur)}</wf-alert>`;
  if (!m.enService) return '<wf-empty title="Aucune version en service" icon="info">La première version part d\'une base vide : il n\'y a pas de données à reprendre.</wf-empty>';
  const erreur = etat.majErreur ? `<wf-alert variant="error" title="Rien n'est enregistré" data-maj-erreur>${echapper(etat.majErreur)}</wf-alert>` : '';
  return `<div class="studio-maj" data-effet-donnees>
<h2>${echapper(resumeDeLEffet(m))}</h2>
<p class="studio-petit">${echapper(`Par rapport à la version ${m.enService.version}, en service depuis le ${date(m.enService.depuis)}.`)}${m.questions.length ? sourceDesNombres(m) : ''}</p>
${erreur}
${m.questions.length ? `<section aria-labelledby="maj-decisions"><h4 id="maj-decisions">Décisions</h4>${m.acteur ? '' : `<wf-input data-document-par label="Votre nom" value="${echapper(nomRetenu())}" hint="Gardé avec chaque décision"></wf-input>`}${m.questions.map((q) => question(m, q)).join('\n')}</section>` : ''}
${m.automatiques.length ? `<section aria-labelledby="maj-automatiques"><h4 id="maj-automatiques">Automatique</h4><ul class="studio-maj-lignes">${m.automatiques.map((t) => `<li>${echapper(t)}</li>`).join('')}</ul></section>` : ''}
${m.sansEffet.length ? `<details><summary>${echapper(`Sans effet sur les données : ${pluriel(m.sansEffet.length, 'changement')}`)}</summary><ul class="studio-maj-lignes">${m.sansEffet.map((t) => `<li>${echapper(t)}</li>`).join('')}</ul></details>` : ''}
</div>`;
}

/** Onglet de la relecture : son contenu n'est dessiné que s'il est ouvert. */
export function remplirOngletEffet() {
  const zone = document.querySelector('[data-effet-zone]');
  if (zone) zone.innerHTML = etat.onglets.revue === 2 ? effetSurLesDonnees() : '';
}

// ---- Gestes de l'analyste ----

/** Redessine et rend le focus à la question, ou à ce qui la suit. */
function redessinerSur(id, cible = '') {
  dessiner();
  document.querySelector(`[data-maj-question="${CSS.escape(id)}"]${cible ? ` ${cible}` : ''}`)?.focus();
}

export function choisirReponse(id, choix) {
  Object.assign(saisiePour(id), { choix, valeur: undefined, perte: false });
  etat.majErreur = null;
  redessinerSur(id, `input[value="${CSS.escape(choix)}"]`);
}

/** Valeur en cours de frappe : gardée sans redessiner ; seul le bouton suit. */
export function saisirValeur(id, valeur) {
  saisiePour(id).valeur = valeur;
  const bouton = document.querySelector(`[data-maj-question="${CSS.escape(id)}"] wf-button[data-action="maj-decider"]`);
  bouton?.toggleAttribute('disabled', valeur === '');
}

/** Valeur telle que le serveur l'attend : un nombre, un oui ou non, ou un texte. */
const valeurLue = (saisie, valeur) => (saisie.champ === 'number' ? Number(valeur) : saisie.champ === 'boolean' ? valeur === 'true' : valeur);

/** Actions « maj-* » des questions ; rend true si l'action en est une. */
export async function agirSurLEffet(action, element) {
  const id = element.dataset.question;
  if (action === 'maj-modifier' || action === 'maj-garder') {
    const d = etat.miseAJour.questions.find((q) => q.id === id).decision;
    etat.majSaisies[id] = action === 'maj-garder' ? {} : { ouverte: true, choix: d.choix, valeur: d.valeur === null ? undefined : String(d.valeur) };
    etat.majErreur = null;
    redessinerSur(id);
    return true;
  }
  if (action === 'maj-perte-annuler') {
    saisiePour(id).perte = false;
    redessinerSur(id);
    return true;
  }
  if (action !== 'maj-decider') return false;
  const q = etat.miseAJour.questions.find((x) => x.id === id);
  const s = saisiePour(id);
  const choix = q.choix.length === 1 ? q.choix[0] : q.choix.find((c) => c.choix === s.choix);
  const confirmePerte = element.hasAttribute('data-perte');
  if (choix.perte && !confirmePerte) {
    s.perte = true;
    redessinerSur(id, 'wf-button[data-action="maj-perte-annuler"] button');
    return true;
  }
  try {
    etat.miseAJour = await appeler('POST', '/api/mise-a-jour/decider', { etat: etatDeLaPage(), question: id, choix: choix.choix, ...(choix.saisie ? { valeur: valeurLue(choix.saisie, s.valeur) } : {}), confirmePerte, par: nomRetenu() });
    delete etat.majSaisies[id];
    etat.majErreur = null;
  } catch (e) {
    s.perte = false;
    etat.majErreur = e.message;
  }
  redessinerSur(id);
  if (etat.majErreur) document.querySelector('[data-maj-erreur]')?.scrollIntoView({ block: 'center' });
  return true;
}
