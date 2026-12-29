// Page de revue exportée (studio, « Demander une revue », docs/studio.md) : un seul fichier HTML, en lecture
// seule, qui reprend la revue d'une proposition en attente pour un relecteur qui n'a pas le studio : la demande,
// les lignes dans le périmètre, les points à trancher avec leur raison, « Ce que verra l'utilisateur » (chaque écran
// touché une fois, vu par un persona qui le voit, les autres nommés ; personas demandés en plus à la suite), et les
// vues métier.
//
// Autonome : styles en ligne (jetons --atelier-* repris de jetons.css, clair et sombre), aucun script, aucun
// appel réseau (une politique de sécurité du contenu interdit scripts, images distantes, cadres et formulaires),
// les composants wf de l'aperçu rendus en HTML statique (wf-statique.js).
//
// Sûreté : tout texte du modèle, de la demande et des retours est échappé ; les lignes passent par
// masquerProposition (scénarios tenus à l'écart) avant d'arriver ici ; les vues métier et l'aperçu ne lisent
// pas les scénarios. Rien n'est inventé : chaque libellé et chaque nombre vient du registre des propositions,
// des vues calculées par la plateforme ou du moteur de référence.
import { readFileSync } from 'node:fs';
import { echapper } from '../maquettes/html.js';
import { CSS_WF_STATIQUE, rendreAvecIcones } from './wf-statique.js';
// Règles d'interface du studio (module ES partagé avec la page du studio).
import * as S from './interface.js';

const ICI = new URL('.', import.meta.url);

/**
 * Jetons du système de design repris de jetons.css (une seule source) : déclarations --atelier-* du thème
 * clair et du thème sombre.
 */
export function jetonsAtelier(css = readFileSync(new URL('./jetons.css', ICI), 'utf8')) {
  const bloc = (depuis) => {
    const debut = css.indexOf(':root {', depuis);
    if (debut < 0) return '';
    return css.slice(debut, css.indexOf('}', debut));
  };
  const declarations = (texte) => [...texte.matchAll(/(--atelier-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(([, n, v]) => `${n}: ${v.trim()};`);
  const sombre = css.indexOf('@media (prefers-color-scheme: dark)');
  return { clair: declarations(bloc(0)), sombre: sombre < 0 ? [] : declarations(bloc(sombre)) };
}

/** Nom du fichier d'une revue : <proposition>-<horodatage>.html (horodatage ISO, « : » et « . » remplacés par « - »). */
export const nomFichierRevue = (id, date) => `${id}-${String(date).replace(/[:.]/g, '-')}.html`;
/** Nom du fichier de la revue d'un brouillon entier : brouillon-<horodatage>.html (docs/conception-studio-echelle.md, section 8). */
export const nomFichierRevueBrouillon = (date) => nomFichierRevue('brouillon', date);

/** Date lisible (fr-FR, date longue et heure). */
export const dateLisible = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '—');

const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const MARQUES = { ajout: ['success', 'Ajouté'], modification: ['warning', 'Modifié'], suppression: ['error', 'Supprimé'], deplacement: ['info', 'Déplacé'], renommage: ['info', 'Renommé'] };
const pastille = (variante, t) => `<span class="w-pastille est-${variante}">${echapper(t)}</span>`;
const marque = (m) => (m && MARQUES[m] ? pastille(...MARQUES[m]) : '');
const STATUTS = { 'en attente': 'warning', 'acceptée': 'success' };

// ---- Lignes ---------------------------------------------------------------------------------------

function detailLigne(l, { pourquoi = true } = {}) {
  const [premier, ...autres] = l.changements ?? [];
  const details = premier?.details?.length ? `<ul class="r-details">${premier.details.map((d) => `<li>${echapper(d)}</li>`).join('')}</ul>` : '';
  const suite = autres.length ? `<ul class="r-resumes">${autres.map((c) => `<li>${echapper(c.resume)}${c.details?.length ? `<ul class="r-details">${c.details.map((d) => `<li>${echapper(d)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>` : '';
  const vide = (l.changements ?? []).length ? '' : '<p class="r-petit">Aucun changement visible (l\'opération ne modifie rien).</p>';
  const brut = [...new Set((l.changements ?? []).flatMap((c) => (c.technique?.length ? c.technique : [c.chemin || '/']).map((t) => (c.fichier ? `${c.fichier} ${t}` : t))))];
  const technique = brut.length ? `<details class="r-technique"><summary>Détail technique</summary><ul>${brut.map((t) => `<li><code>${echapper(t)}</code></li>`).join('')}</ul></details>` : '';
  return `${details}${suite}${vide}${pourquoi && l.pourquoi ? `<p><strong>Pourquoi :</strong> ${echapper(l.pourquoi)}</p>` : ''}${technique}`;
}

const ligne = (l) => `<article class="r-ligne">
  <div class="r-ligne-tete"><strong>${echapper(S.titreLigne(l))}</strong><span class="r-sorte">${echapper(S.sorteLigne(l))}</span></div>
  ${detailLigne(l)}
</article>`;

function point(l) {
  const signalees = S.etiquettesLigne(l);
  const etiquettes = signalees.map((e) => `<span class="r-etiquette ${e.classe}">${echapper(e.texte)}</span>`).join(' ');
  const raisons = [...(l.sensibles ?? []).map((x) => x.pourquoi.replace(/\.$/, '')), ...signalees.map((e) => e.aide).filter(Boolean)];
  const avantApres = (l.sensibles ?? []).map((x) => `<p>${l.sensibles.length > 1 ? `<strong>${echapper(x.titre)}</strong><br>` : ''}<strong>Avant :</strong> ${echapper(x.avant)}<br><strong>Après :</strong> ${echapper(x.apres)}</p>`).join('');
  return `<article class="r-point">
  <div class="r-point-tete">${etiquettes} <strong>${echapper(S.titreLigne(l))}</strong></div>
  <p class="r-raison"><strong>Raison :</strong> ${echapper(raisons.join(' ; ') || 'signalée par la plateforme')}${l.pourquoi ? `. <strong>Pourquoi (assistant) :</strong> ${echapper(l.pourquoi)}` : ''}</p>
  ${avantApres}${detailLigne(l, { pourquoi: false })}
</article>`;
}

function tableAnomalies(anomalies) {
  return `<div class="w-table"><table><thead><tr><th scope="col">Gravité</th><th scope="col">Message</th><th scope="col">Élément concerné</th></tr></thead><tbody>${anomalies.map((a) => `<tr><td>${a.gravite === 'erreur' ? pastille('error', 'Erreur') : pastille('warning', 'Point d\'attention')}</td><td>${echapper(a.message)}</td><td>${echapper(a.lieu ?? a.fichier ?? '')}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---- Ce que verra l'utilisateur --------------------------------------------------------------------

const NATURES_ECRAN = { ajout: ['success', 'Nouvel écran'], modification: ['warning', 'Écran modifié'], indirect: ['neutral', 'Touché indirectement'] };
// Rôles du persona par leurs libellés (rôles applicatifs du modèle), jamais leurs clés techniques.
const libelleRoles = (p) => (p.rolesLibelles?.length ? ` (${p.rolesLibelles.join(', ')})` : '');

/** Légende des conditions d'un écran (rôles et règles de `when`), en texte : la page exportée n'a pas de lien vers le studio. */
const legende = (conditions = []) => (conditions.length
  ? `<ul class="r-legende">${conditions.map((c) => `<li>${echapper(c.texte)}${c.sorte === 'when' && c.regle?.description ? ` <span class="r-petit">(${echapper(c.regle.description)})</span>` : ''}${c.masque && c.sorte === 'when' ? ' <span class="r-petit">(fausse ici : masqué)</span>' : ''}</li>`).join('')}</ul>`
  : '');

/** Un écran rendu : titre et nature, persona qui le voit, rendu statique, légende, composants masqués, changements. */
function ecranRendu(e, { vuPar, aussi = [], composants = [] }) {
  const [variante, nature] = NATURES_ECRAN[e.nature] ?? NATURES_ECRAN.indirect;
  const masques = S.phraseMasques(e.masques);
  return `<section class="r-ecran">
  <h4>${echapper(`Écran « ${e.titre} »`)} ${pastille(variante, nature)}</h4>
  <p class="r-petit">${echapper(`${e.page} · tel que le voit ${vuPar.label}${libelleRoles(vuPar)}`)}${aussi.length ? `<br>${echapper(`Le voient aussi : ${S.listeBornee(aussi, 8)}.`)}` : ''}</p>
  ${e.causes?.length ? `<p class="r-petit">${echapper(`Touché par : ${e.causes.join(' ; ')}.`)}</p>` : ''}
  ${e.neMontrePas ? `<p class="r-petit">${echapper(`Pour ${vuPar.label}, l'écran ne montre pas l'élément touché : il est dans des composants réservés à d'autres rôles.`)}</p>` : ''}
  <div class="w-ecran">${rendreAvecIcones(e.noeuds ?? [], e.icones)}</div>
  ${legende(e.conditions)}
  ${masques ? `<p class="r-petit">${echapper(`${masques}.`)}</p>` : ''}
  ${e.sansEnregistrement ? `<p class="r-petit">${echapper(`Pour ${vuPar.label}, le jeu d'essai n'a aucune ligne dans cet écran : la fiche, et ce qui y change, n'apparaît pas ici.`)}</p>` : ''}
  ${composants.length ? `<ul class="r-changements">${composants.map((c) => `<li>${marque(c.nature)} ${echapper(c.resume)}</li>`).join('')}</ul>` : ''}
</section>`;
}

/** Écran nommé sans être montré : vu par des personas dont aucun n'a de page à montrer. */
const ecranNomme = (e) => `<li><strong>${echapper(`Écran « ${e.titre} »`)}</strong> ${pastille(...(NATURES_ECRAN[e.nature] ?? NATURES_ECRAN.indirect))} <span class="r-petit">${echapper(`${S.majuscule(e.raison)}. ${S.phraseVoientAussi(e, { max: 8, debut: 'Le voient' })}`)}</span></li>`;

/**
 * « Ce que verra l'utilisateur » (docs/conception-studio-echelle.md, décision 6) : chaque écran touché une fois, vu
 * par un persona qui le voit, les autres personas qui le voient nommés ; les écrans touchés indirectement, repliés par
 * cause ; les personas demandés en plus, à la suite.
 */
function sectionApercu({ apercu, vues, sujet = 'la proposition' }) {
  if (!apercu) return '<p class="r-petit">Aperçu non calculé.</p>';
  if (apercu.indisponible) return `<div class="w-alerte est-info"><strong>Aperçu indisponible.</strong> ${echapper(apercu.indisponible)}</div>`;
  if (!apercu.touches) return `<p class="r-petit">Aucun écran touché : ${echapper(sujet)} ne change aucun écran ni aucun élément qu'un écran affiche.</p>`;
  const ecransVues = new Map((vues?.ecrans ?? []).map((e) => [`${e.module}:${e.ecran}`, e]));
  const rendu = (e) => ecranRendu(e, { vuPar: e.vuPar, aussi: e.aussi, composants: ecransVues.get(e.ref)?.composants ?? [] });
  const modifies = apercu.ecrans.length ? `<h3>${echapper(`Écrans modifiés (${apercu.ecrans.length})`)}</h3>${apercu.ecrans.map(rendu).join('\n')}` : '';
  const nonMontres = apercu.nonMontres?.length
    ? `<h3>${echapper(`Écrans touchés sans page à montrer (${apercu.nonMontres.length})`)}</h3><ul class="r-nommes">${apercu.nonMontres.map(ecranNomme).join('')}</ul>` : '';
  const indirects = apercu.indirects?.length
    ? `<h3>${echapper(`Écrans touchés indirectement (${apercu.indirects.reduce((n, g) => n + g.ecrans.length, 0)})`)}</h3>${apercu.indirects.map((g) => `<details class="r-groupe"><summary>${echapper(g.texte)}</summary>${g.ecrans.map(rendu).join('\n')}</details>`).join('\n')}` : '';
  const enPlus = (apercu.personasEnPlus ?? []).map(({ persona, ecrans }) => `<section class="r-persona">
  <h3>${echapper(`Vu aussi par ${persona.label}${libelleRoles(persona)}`)} <span class="r-petit">${echapper(pluriel(ecrans.length, 'écran touché', 'écrans touchés'))}</span></h3>
  ${ecrans.length ? ecrans.map((e) => (e.noeuds !== undefined ? ecranRendu(e, { vuPar: persona, composants: ecransVues.get(e.ref)?.composants ?? [] }) : `<ul class="r-nommes">${ecranNomme({ ...e, autres: [persona.label] })}</ul>`)).join('\n') : '<p class="r-petit">Cette personne ne voit aucun écran touché.</p>'}
</section>`).join('\n');
  const vus = apercu.ecrans.length + (apercu.indirects ?? []).reduce((n, g) => n + g.ecrans.length, 0);
  return `<p class="r-petit">Le modèle après ${echapper(sujet === 'la proposition' ? 'la proposition entière' : sujet)} est exécuté par le moteur de référence avec le jeu d'essai${apercu.horloge ? ` (horloge au ${echapper(S.horlogeEnClair(apercu.horloge))})` : ''}. ${echapper(`${pluriel(apercu.touches, 'écran touché', 'écrans touchés')}, ${pluriel(vus, 'montré', 'montrés')} une fois chacun, tel que le voit une personne qui le voit ; les autres personas qui le voient sont nommés. Liens retirés.`)}</p>
${modifies}
${nonMontres}
${indirects}
${enPlus}
${apercu.caches?.length ? `<p class="r-petit">${echapper(`Écrans touchés qu'aucune personne ne voit : ${apercu.caches.join(', ')}.`)}</p>` : ''}
${apercu.personasSansEcran?.length ? `<p class="r-petit">${echapper(`Personnes qui ne voient aucun écran touché : ${S.listeBornee(apercu.personasSansEcran, 12)}.`)}</p>` : ''}`;
}

// ---- Vues métier ------------------------------------------------------------------------------------

const tableau = (entetes, lignes) => `<div class="w-table"><table><thead><tr>${entetes.map((h) => `<th scope="col">${echapper(h)}</th>`).join('')}</tr></thead><tbody>${lignes.length ? lignes.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td class="w-vide" colspan="${entetes.length}">Aucune ligne</td></tr>`}</tbody></table></div>`;

function ficheEntite(e) {
  const membres = [...(e.attributs ?? []), ...(e.relations ?? [])];
  return `<section class="w-carte">
  <div class="w-carte-tete"><div><p class="w-carte-titre">${echapper(e.label)}</p><p class="w-sous-titre">${echapper([e.ancien ? `renommée : ${e.module}:${e.ancien} → ${e.module}:${e.entite}` : `${e.module}:${e.entite}`, e.referenceList && 'liste de référence'].filter(Boolean).join(' · '))}</p></div>${e.nature && e.nature !== 'modification' ? marque(e.nature) : ''}</div>
  ${tableau(['Champ', 'Type', 'Obligatoire', 'Changement'], membres.map((a) => [
    `${echapper(a.label ?? a.nom)} <span class="r-petit">${echapper(a.nom)}</span>`,
    echapper(a.type),
    a.obligatoire ? 'oui' : '—',
    `${marque(a.marque) || '—'}${a.details?.length ? ` <span class="r-petit">${echapper(a.details.join(' ; '))}</span>` : ''}`,
  ]))}
  ${e.proprietes?.length ? `<p class="r-petit">Objet : ${echapper(e.proprietes.join(' ; '))}</p>` : ''}
</section>`;
}

function cycle(w) {
  const de = (t) => `${(t.deLibelles ?? [].concat(t.de ?? [])).join(', ')} → ${t.versLibelle ?? t.vers ?? ''}`;
  return `<section class="w-carte">
  <div class="w-carte-tete"><div><p class="w-carte-titre">${echapper(`Cycle de vie : ${w.label}`)}</p><p class="w-sous-titre">${echapper(`${w.module} · ${w.fonctionnalite}`)}</p></div>${!w.avant ? marque('ajout') : !w.apres ? marque('suppression') : ''}</div>
  ${tableau(['Transition', 'De → vers', 'Changement'], (w.transitions ?? []).map((t) => [echapper(t.label ?? t.id), echapper(de(t)), `${marque(t.marque) || '—'}${t.details?.length ? ` <span class="r-petit">${echapper(t.details.join(' ; '))}</span>` : ''}`]))}
  ${w.etatsAjoutes?.length ? `<p class="r-petit">États ajoutés : ${echapper(w.etatsAjoutes.join(', '))}</p>` : ''}
  ${w.etatsRetires?.length ? `<p class="r-petit">États retirés : ${echapper(w.etatsRetires.join(', '))}</p>` : ''}
  ${w.autres?.length ? `<p class="r-petit">${echapper(w.autres.join(' ; '))}</p>` : ''}
</section>`;
}

const ecran = (e) => `<section class="w-carte">
  <div class="w-carte-tete"><div><p class="w-carte-titre">${echapper(`Écran : ${e.titre}`)}</p><p class="w-sous-titre">${echapper(`${e.module} · ${e.fonctionnaliteLabel ?? e.fonctionnalite}`)}</p></div>${e.nature !== 'modification' ? marque(e.nature) : ''}</div>
  ${(e.composants ?? []).length ? `<ul class="r-changements">${e.composants.map((c) => `<li>${marque(c.nature)} ${echapper(c.resume)}</li>`).join('')}</ul>` : '<p class="r-petit">Aucun composant changé.</p>'}
  ${e.proprietes?.length ? `<p class="r-petit">${echapper(e.proprietes.join(' ; '))}</p>` : ''}
</section>`;

const COLONNES_DROITS = [['acces', 'Accès'], ['operations', 'Opérations'], ['filtre', 'Données visibles'], ['masques', 'Attributs masqués'], ['exceptions', 'Autres exceptions']];
const colonnesDroits = (suivie) => (suivie ? [COLONNES_DROITS[0], ['modifications', 'Lit les modifications'], ...COLONNES_DROITS.slice(1)] : COLONNES_DROITS);
const BADGES_ROLE = { ajout: 'Rôle ajouté', suppression: 'Rôle retiré', modification: 'Rôle renommé' };
const roleLigne = (l, renomme = false) => `${echapper(l.label)}${l.marque && (renomme || l.marque !== 'modification') ? ` ${pastille(MARQUES[l.marque]?.[0] ?? 'neutral', BADGES_ROLE[l.marque] ?? l.marque)}` : ''}`;

function droits(d) {
  const m = d.fonctionnalites;
  // Cloisonnement : colonne « Portée » et pastille « réservé à … », seulement si un rôle du module en porte (m.avecPortee).
  const reserve = (l) => (!l.reserve || (!l.reserve.apres && !l.reserve.avant) ? ''
    : !l.reserve.apres ? ` ${pastille('error', `plus ${l.reserve.avant}`)}` : ` ${pastille(l.reserve.marque ? 'warning' : 'info', l.reserve.apres)}`);
  const portee = (l) => (!l.portee.marque ? echapper(l.portee.apres ?? l.portee.avant ?? '—')
    : `<strong>${echapper(l.portee.apres ?? 'aucune')}</strong> ${pastille('warning', 'modifié')} <span class="r-petit">avant : ${echapper(l.portee.avant ?? 'aucune')}</span>`);
  const parametres = (l) => (!l.parametres?.marque ? echapper(l.parametres?.apres ?? l.parametres?.avant ?? '—')
    : `<strong>${echapper(l.parametres.apres ?? 'aucun')}</strong> ${pastille('warning', 'modifié')} <span class="r-petit">avant : ${echapper(l.parametres.avant ?? 'aucun')}</span>`);
  const reprises = (l) => (!l.reprises?.marque ? echapper(l.reprises?.apres ?? l.reprises?.avant ?? '—')
    : `<strong>${echapper(l.reprises.apres ?? 'aucune')}</strong> ${pastille('warning', 'modifié')} <span class="r-petit">avant : ${echapper(l.reprises.avant ?? 'aucune')}</span>`);
  const matrice = m ? `<p class="w-carte-titre">Rôles et fonctionnalités</p>${tableau(['Rôle', ...(m.avecPortee ? ['Portée'] : []), ...(m.avecParametres ? ['Paramètres'] : []), ...(m.avecReprises ? ['Reprises'] : []), ...(m.avecRemplacements ? ['Remplacements'] : []), ...m.colonnes.map((c) => `${c.label}${c.marque === 'ajout' ? ' (nouvelle)' : c.marque === 'suppression' ? ' (retirée)' : ''}`)], m.lignes.map((l) => [
    `${roleLigne(l, true)}${m.avecPortee ? reserve(l) : ''}`,
    ...(m.avecPortee ? [portee(l)] : []),
    ...(m.avecParametres ? [parametres(l)] : []),
    ...(m.avecReprises ? [reprises(l)] : []),
    ...(m.avecRemplacements ? [`${echapper(l.remplacements?.apres ?? (l.remplacements?.marque ? 'Non' : l.remplacements?.avant) ?? '—')}${l.remplacements?.marque ? ` ${pastille('warning', 'modifié')}` : ''}`] : []),
    ...l.cases.map((c) => (c.marque ? `<strong>${c.apres ? 'Oui' : 'Non'}</strong> ${pastille(c.marque === 'accorde' ? 'success' : 'error', c.marque === 'accorde' ? 'accordé' : 'retiré')}` : c.apres ? 'Oui' : '—')),
  ]))}` : '';
  const entites = (d.entites ?? []).map((e) => `<p class="w-carte-titre">${echapper(`Droits sur ${e.label}`)}</p>${tableau(['Rôle', ...colonnesDroits(e.suivie).map(([, t]) => t)], e.lignes.map((l) => [
    roleLigne(l),
    ...colonnesDroits(e.suivie).map(([k]) => {
      if (!l.apres) return `<s>${echapper(l.avant?.[k] ?? '')}</s>`;
      if (!l.changees?.includes(k)) return echapper(l.apres[k] ?? '');
      return `<strong>${echapper(l.apres[k] ?? '')}</strong> ${pastille('warning', 'modifié')} <span class="r-petit">avant : ${echapper(l.avant?.[k] ?? 'aucun droit')}</span>`;
    }),
  ]))}`).join('');
  return `<section class="w-carte"><div class="w-carte-tete"><div><p class="w-carte-titre">${echapper(`Droits : ${d.label}`)}</p><p class="w-sous-titre">${echapper(`module ${d.module}`)}</p></div></div>${matrice}${entites}</section>`;
}

function sectionVues(v, sujet = 'la proposition') {
  if (!v) return '<p class="r-petit">Vues métier non calculées.</p>';
  if (v.indisponible) return `<div class="w-alerte est-info"><strong>Vues métier indisponibles.</strong> ${echapper(v.indisponible)}</div>`;
  const ecrans = v.ecrans ?? [];
  const lesDroits = v.droits ?? [];
  if (!v.entites.length && !v.workflows.length && !ecrans.length && !lesDroits.length) return `<p class="r-petit">${echapper(S.majuscule(sujet))} ne touche ni objet, ni cycle de vie, ni écran, ni droit.</p>`;
  const groupe = (titre, html) => (html ? `<h3>${echapper(titre)}</h3><div class="r-cartes">${html}</div>` : '');
  return `<p class="r-petit">Objets, cycles de vie, écrans et droits touchés, avant et après, calculés par la plateforme à partir du modèle.</p>
${groupe('Objets gérés', v.entites.map(ficheEntite).join(''))}
${groupe('Cycles de vie', v.workflows.map(cycle).join(''))}
${groupe('Écrans', ecrans.map(ecran).join(''))}
${groupe('Droits', lesDroits.map(droits).join(''))}`;
}

// ---- Page -------------------------------------------------------------------------------------------

/** Politique de sécurité du contenu de la page exportée : rien d'autre que ses styles en ligne. */
export const POLITIQUE = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

/** Notes posées par l'analyste sur les schémas, avec le numéro qu'il a sous les yeux ; rien sans note. */
const sectionNotes = (annotations) => {
  if (!annotations?.length) return '';
  const schemas = [...new Set(annotations.map((a) => a.schema))].map((s) => annotations.filter((a) => a.schema === s));
  return `<section aria-labelledby="r-notes">
  <h2 id="r-notes">Ce que l'analyste vous signale</h2>
  ${schemas.map((notes) => `<h3>${echapper(notes[0].titre)}</h3><ul class="r-resumes">${notes.map((a) => `<li><strong>${echapper(`Note ${a.n}, sur « ${a.sur} »`)}</strong> : ${echapper(a.texte)}</li>`).join('')}</ul>`).join('\n')}
</section>`;
};

/**
 * Page de revue d'une proposition.
 * @param {object} d
 * @param {{ label?: string, nom?: string, version?: string }} d.app
 * @param {object} d.proposition proposition complète, déjà passée par masquerProposition
 * @param {object} d.vues vues métier de la proposition entière
 * @param {object} d.apercu « Ce que verra l'utilisateur », chaque écran une fois (revueParEcran, apercu.js)
 * @param {string} d.date date de la demande de revue (ISO)
 * @returns {string} document HTML complet
 */
export function pageDeRevue({ app = {}, proposition: p, vues, apercu = null, date }) {
  const { clair, sombre } = jetonsAtelier();
  const nomApp = app.label ?? app.nom ?? 'Application';
  const perimetre = p.lignes.filter((l) => !S.aTrancher(l));
  const points = p.lignes.filter(S.aTrancher);
  const controle = p.introduites?.length
    ? `<div class="w-alerte est-warning"><strong>${echapper(`Accepter toutes les lignes introduirait ${pluriel(p.introduites.length, 'anomalie')}.`)}</strong></div>${tableAnomalies(p.introduites)}`
    : `<div class="w-alerte est-success">${p.valide ? 'Le modèle reste valide.' : 'Aucune anomalie introduite (le modèle en avait déjà).'}</div>`;
  const corrigees = p.corrigees?.length ? `<p class="r-petit">${echapper(`${pluriel(p.corrigees.length, 'anomalie corrigée', 'anomalies corrigées')} par la proposition.`)}</p>` : '';
  const retours = p.revue?.retours ?? [];
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${POLITIQUE}">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="studio defar">
<title>${echapper(`Revue de la proposition ${p.id} · ${nomApp}`)}</title>
<style>
:root {
  color-scheme: light dark;
  ${clair.join('\n  ')}
}
@media (prefers-color-scheme: dark) {
  :root {
    ${sombre.join('\n    ')}
  }
}
${CSS_REVUE}
${CSS_WF_STATIQUE}
</style>
</head>
<body>
<header class="r-barre">
  <p class="r-fil"><strong>${echapper(nomApp)}</strong><span aria-hidden="true">/</span><span>Propositions</span><span aria-hidden="true">/</span><span>${echapper(p.id)}</span></p>
  <span class="r-etat">${echapper(`Revue demandée le ${dateLisible(date)}`)}</span>
  <span class="w-pastille est-neutral">Lecture seule</span>
</header>
<main class="r-page">
<section class="r-entete" aria-labelledby="r-demande">
  <p class="r-petit">${echapper(`Proposition ${p.id} · ${S.libelleOrigine(p.source, p.acteur)} · ${dateLisible(p.date)}`)} · ${pastille(STATUTS[p.statut] ?? 'neutral', p.statut)} ${pastille('info', 'en revue')}</p>
  <h1 id="r-demande">${echapper(p.demande ?? `Proposition ${p.id}`)}</h1>
  ${controle}
  ${corrigees}
  <p class="r-petit"><strong>Périmètre déclaré :</strong> ${echapper(S.perimetreTexte(p.perimetre))}</p>
  <p class="r-petit">${echapper(`${pluriel(p.lignes.length, 'ligne')} : ${pluriel(perimetre.length, 'dans le périmètre de la demande', 'dans le périmètre de la demande')}, ${pluriel(points.length, 'point à trancher', 'points à trancher')}.`)} Les résumés sont calculés par la plateforme à partir des métadonnées, jamais rédigés par l'IA ; seul le « pourquoi » vient de l'assistant.</p>
</section>
${sectionNotes(p.annotations)}
<section aria-labelledby="r-perimetre">
  <h2 id="r-perimetre">Dans le périmètre de la demande</h2>
  ${perimetre.length ? perimetre.map(ligne).join('\n') : '<p class="r-petit">Aucune ligne.</p>'}
</section>
<section aria-labelledby="r-points">
  <h2 id="r-points">${echapper(`À regarder de près (${points.length})`)}</h2>
  ${points.length ? `<p class="r-petit">Ces lignes ne sont ni gardées ni écartées d'office : l'analyste décide de chacune, après votre avis.</p>${points.map(point).join('\n')}` : '<p class="r-petit">Aucun point à trancher.</p>'}
</section>
<section aria-labelledby="r-apercu">
  <h2 id="r-apercu">Ce que verra l'utilisateur</h2>
  ${sectionApercu({ apercu, vues })}
</section>
<section aria-labelledby="r-vues">
  <h2 id="r-vues">Modèle : vues métier</h2>
  ${sectionVues(vues)}
</section>
${retours.length ? `<section aria-labelledby="r-retours">
  <h2 id="r-retours">Retours déjà reçus</h2>
  ${retours.map((r) => `<blockquote class="r-retour"><p>${echapper(r.texte)}</p><footer class="r-petit">${echapper(`${r.auteur}, le ${dateLisible(r.date)}`)}</footer></blockquote>`).join('\n')}
</section>` : ''}
<footer class="r-pied">
  <p>${echapper(`Page produite par le studio defar le ${dateLisible(date)}, à partir du registre des propositions (${p.id}), du modèle et de son jeu d'essai.`)} Elle se lit sans le studio et ne change rien au projet. Pour donner votre avis, répondez à l'analyste : il enregistre votre retour dans le studio, où la proposition reste à accepter ou à refuser.</p>
</footer>
</main>
</body>
</html>
`;
}

// ---- Revue d'un brouillon entier -------------------------------------------------------------------

/** Changement de la différence finale : une ligne, avec ses détails et son détail technique replié. */
const changementBrouillon = (c) => `<article class="r-ligne">
  <div class="r-ligne-tete"><strong>${echapper(c.resume)}</strong><span class="r-sorte">${c.horsEtapes ? `${pastille('warning', 'hors des étapes')} ` : ''}${echapper(S.sorteLigne({ changements: [c], operation: { op: '' } }))}</span></div>
  ${detailLigne({ changements: [c] })}
</article>`;

/**
 * Page de revue d'un brouillon entier (docs/conception-studio-echelle.md, décision 10, section 8) : même forme que
 * celle d'une proposition. Les étapes en lecture, la différence finale entre le projet et la copie de travail (les
 * changements faits hors des étapes signalés), le contrôle, « Ce que verra l'utilisateur » (chaque écran touché une
 * fois) et les vues métier. Publier le brouillon reste le geste de l'analyste, dans le studio.
 * @param {object} d
 * @param {{ label?: string, nom?: string }} d.app
 * @param {object} d.relecture relecture du brouillon, déjà masquée (relectureDuBrouillon, `masquer`)
 * @param {object} d.vues vues métier de la différence finale
 * @param {object} d.apercu « Ce que verra l'utilisateur », chaque écran une fois (revueParEcran)
 * @param {string} d.date date de la demande de revue (ISO)
 * @returns {string} document HTML complet
 */
export function pageDeRevueBrouillon({ app = {}, relecture: r, vues, apercu = null, date }) {
  const { clair, sombre } = jetonsAtelier();
  const nomApp = app.label ?? app.nom ?? 'Application';
  const b = r.brouillon;
  const actives = r.etapes.filter((e) => e.statut !== 'annulée');
  const annulees = r.etapes.length - actives.length;
  const c = r.controle;
  const controle = c.introduites.length
    ? `<div class="w-alerte est-warning"><strong>${echapper(`Publier le brouillon introduirait ${pluriel(c.introduites.length, 'anomalie')} dans le projet.`)}</strong></div>${tableAnomalies(c.introduites)}`
    : `<div class="w-alerte est-success">${c.valide ? 'Le modèle reste valide.' : 'Aucune anomalie introduite (le projet en avait déjà).'}</div>`;
  const corrigees = c.corrigees.length ? `<p class="r-petit">${echapper(`${pluriel(c.corrigees.length, 'anomalie corrigée', 'anomalies corrigées')} par le brouillon.`)}</p>` : '';
  const etapes = actives.length
    ? `<div class="w-table"><table><thead><tr><th scope="col">Étape</th><th scope="col">Origine</th><th scope="col">Demande</th><th scope="col">Changements</th></tr></thead><tbody>${actives.map((e) => `<tr><td>${echapper(S.titreEtape(e))}</td><td>${echapper(e.source || e.saisies ? S.origineEtape(e) : '—')}</td><td>${echapper(e.saisies ? '—' : e.demande ?? '—')}</td><td>${echapper(e.changementsInconnus ? 'non détaillés' : String(e.changements))}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="r-petit">Aucune étape : le brouillon n\'a reçu aucune proposition.</p>';
  const h = r.horsEtapes;
  const hors = h ? `<div class="w-alerte est-warning"><strong>${echapper(h.changements ? `${pluriel(h.changements.length, 'changement fait', 'changements faits')} à la main dans le brouillon, hors des étapes${h.etape ? ` (depuis l'étape ${h.etape})` : ' (depuis son ouverture)'}.` : 'Le brouillon a été modifié à la main, hors des étapes (non détaillé).')}</strong> Ils ne viennent d'aucune proposition ; ils sont dans la différence ci-dessous, marqués « hors des étapes ».</div>${h.changements?.length ? `<ul class="r-resumes">${h.changements.map((x) => `<li>${echapper(x.resume)}</li>`).join('')}</ul>` : ''}` : '';
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${POLITIQUE}">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="studio defar">
<title>${echapper(`Revue du brouillon « ${b.nom} » · ${nomApp}`)}</title>
<style>
:root {
  color-scheme: light dark;
  ${clair.join('\n  ')}
}
@media (prefers-color-scheme: dark) {
  :root {
    ${sombre.join('\n    ')}
  }
}
${CSS_REVUE}
${CSS_WF_STATIQUE}
</style>
</head>
<body>
<header class="r-barre">
  <p class="r-fil"><strong>${echapper(nomApp)}</strong><span aria-hidden="true">/</span><span>Brouillon</span><span aria-hidden="true">/</span><span>${echapper(b.id)}</span></p>
  <span class="r-etat">${echapper(`Revue demandée le ${dateLisible(date)}`)}</span>
  <span class="w-pastille est-neutral">Lecture seule</span>
</header>
<main class="r-page">
<section class="r-entete" aria-labelledby="r-demande">
  <p class="r-petit">${echapper(`Brouillon ${b.id} · ouvert le ${dateLisible(b.ouvert)} · ${pluriel(actives.length, 'étape')}${annulees ? `, ${annulees} annulée${annulees > 1 ? 's' : ''} par un retour en arrière` : ''}`)} · ${pastille('info', 'en revue')}</p>
  <h1 id="r-demande">${echapper(`Brouillon « ${b.nom} »`)}</h1>
  ${controle}
  ${corrigees}
  <p class="r-petit">${echapper(`${pluriel(r.changements.length, 'changement')} par rapport au projet : la différence entre le projet et le brouillon tel qu'il est, quelles que soient les étapes qui l'ont produite.`)} Les résumés sont calculés par la plateforme à partir des métadonnées, jamais rédigés par l'IA.</p>
</section>
${sectionNotes(b.annotations)}
<section aria-labelledby="r-etapes">
  <h2 id="r-etapes">${echapper(`Étapes (${actives.length})`)}</h2>
  <p class="r-petit">Chaque proposition acceptée dans le brouillon en est une étape, comme chaque suite de saisies directes de l'analyste. Elles sont données pour mémoire : la revue porte sur leur effet d'ensemble.</p>
  ${etapes}
  ${hors}
</section>
<section aria-labelledby="r-changements">
  <h2 id="r-changements">${echapper(`Changements par rapport au projet (${r.changements.length})`)}</h2>
  ${r.changements.length ? r.changements.map(changementBrouillon).join('\n') : '<p class="r-petit">Aucun changement : le brouillon est identique au projet.</p>'}
</section>
<section aria-labelledby="r-apercu">
  <h2 id="r-apercu">Ce que verra l'utilisateur</h2>
  ${sectionApercu({ apercu, vues, sujet: 'le brouillon' })}
</section>
<section aria-labelledby="r-vues">
  <h2 id="r-vues">Modèle : vues métier</h2>
  ${sectionVues(vues, 'le brouillon')}
</section>
<footer class="r-pied">
  <p>${echapper(`Page produite par le studio defar le ${dateLisible(date)}, à partir du brouillon ${b.id}, du projet et de son jeu d'essai.`)} Elle se lit sans le studio et ne change rien au projet. Pour donner votre avis, répondez à l'analyste : c'est lui qui publie le brouillon dans le projet, ou l'abandonne, depuis le studio.</p>
</footer>
</main>
</body>
</html>
`;
}

export const CSS_REVUE = `
* { box-sizing: border-box; }
body { margin: 0; background: var(--atelier-bg); color: var(--atelier-ink); font: var(--atelier-body); -webkit-font-smoothing: antialiased; }
h1 { margin: 0; font: var(--atelier-title-page); letter-spacing: var(--atelier-title-page-tracking); overflow-wrap: anywhere; }
h2 { margin: var(--atelier-space-6) 0 var(--atelier-space-3); font: var(--atelier-title-item); letter-spacing: var(--atelier-title-item-tracking); }
h3 { margin: var(--atelier-space-5) 0 var(--atelier-space-2); font: var(--atelier-heading); }
h4 { margin: 0 0 var(--atelier-space-1); font: var(--atelier-body-strong); font-weight: 600; }
p { margin: var(--atelier-space-1) 0; }
code { font-family: var(--atelier-mono); }
.r-barre { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: var(--atelier-space-2) var(--atelier-space-4); min-height: var(--atelier-size-header); padding: var(--atelier-space-2) var(--atelier-space-4); border-bottom: 1px solid var(--atelier-hairline); background: var(--atelier-bg); }
.r-fil { flex: 1 1 auto; display: flex; flex-wrap: wrap; gap: var(--atelier-space-2); margin: 0; color: var(--atelier-ink-secondary); }
.r-fil strong { color: var(--atelier-ink); }
.r-fil span[aria-hidden] { color: var(--atelier-ink-faint); }
.r-etat { color: var(--atelier-ink-tertiary); }
.r-page { max-width: calc(var(--atelier-size-column) * 2.5); margin: 0 auto; padding: var(--atelier-space-5) var(--atelier-space-4) var(--atelier-space-7); }
.r-entete { display: flex; flex-direction: column; gap: var(--atelier-space-2); padding-bottom: var(--atelier-space-4); border-bottom: 1px solid var(--atelier-hairline); }
.r-petit { color: var(--atelier-ink-secondary); font: var(--atelier-caption); }
.r-ligne, .r-point { display: flex; flex-direction: column; gap: var(--atelier-space-1); margin: 0 0 var(--atelier-space-2); padding: var(--atelier-space-3) var(--atelier-space-4); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-lg); }
.r-point { background: var(--atelier-surface-detail); }
.r-ligne-tete, .r-point-tete { display: flex; flex-wrap: wrap; gap: var(--atelier-space-2); align-items: baseline; justify-content: space-between; }
.r-point-tete { justify-content: flex-start; }
.r-sorte { font: var(--atelier-label); color: var(--atelier-ink-secondary); }
.r-etiquette { display: inline-block; padding: 0 var(--atelier-space-2); border-radius: var(--atelier-radius-pill); font: var(--atelier-label); color: var(--atelier-changed); background: var(--atelier-changed-soft); }
.r-etiquette.est-hypothese { color: var(--atelier-assumption); background: var(--atelier-surface-muted); }
.r-etiquette.est-suppression { color: var(--atelier-removed); background: var(--atelier-surface-muted); }
.r-raison { color: var(--atelier-ink-tertiary); }
.r-details, .r-resumes, .r-changements { margin: var(--atelier-space-1) 0; padding-left: var(--atelier-space-5); }
.r-changements { list-style: none; padding-left: 0; display: flex; flex-direction: column; gap: var(--atelier-space-1); }
.r-technique summary { cursor: pointer; color: var(--atelier-ink-secondary); font: var(--atelier-caption); }
.r-technique ul { margin: var(--atelier-space-1) 0; padding-left: var(--atelier-space-5); font: var(--atelier-caption); overflow-wrap: anywhere; }
.r-persona { margin: var(--atelier-space-4) 0; }
.r-groupe { margin: var(--atelier-space-2) 0; }
.r-groupe > summary { cursor: pointer; font: var(--atelier-body-strong); }
.r-legende, .r-nommes { margin: 0; padding-left: var(--atelier-space-5); font: var(--atelier-caption); color: var(--atelier-ink-secondary); }
.r-nommes { padding-left: 0; list-style: none; display: flex; flex-direction: column; gap: var(--atelier-space-1); }
.r-ecran { display: flex; flex-direction: column; gap: var(--atelier-space-2); margin: var(--atelier-space-3) 0 var(--atelier-space-5); }
.r-cartes { display: flex; flex-direction: column; gap: var(--atelier-space-3); }
.r-retour { margin: 0 0 var(--atelier-space-3); padding: var(--atelier-space-3) var(--atelier-space-4); border-left: 2px solid var(--atelier-accent); background: var(--atelier-surface-detail); }
.r-retour p { white-space: pre-wrap; }
.r-pied { margin-top: var(--atelier-space-7); padding-top: var(--atelier-space-4); border-top: 1px solid var(--atelier-hairline); color: var(--atelier-ink-secondary); font: var(--atelier-caption); }
s { color: var(--atelier-ink-secondary); }
@media (max-width: 720px) {
  .r-page { padding: var(--atelier-space-4) var(--atelier-space-4) var(--atelier-space-6); }
  .w-ecran { padding: var(--atelier-space-3); }
}
`;
