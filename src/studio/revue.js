// Page de revue exportée (studio, « Demander une revue », docs/studio.md) : un seul fichier HTML, en lecture
// seule, qui reprend la revue d'une proposition en attente pour un relecteur qui n'a pas le studio : la demande,
// les lignes dans le périmètre, les points à trancher avec leur raison, « Ce que verra l'utilisateur » pour
// chaque persona du jeu d'essai qui voit un écran touché, et les vues métier.
//
// Autonome : styles en ligne (jetons --atelier-* repris de studio.css, clair et sombre), aucun script, aucun
// appel réseau (une politique de sécurité du contenu interdit scripts, images distantes, cadres et formulaires),
// les composants wf de l'aperçu rendus en HTML statique (wf-statique.js).
//
// Sûreté : tout texte du modèle, de la demande et des retours est échappé ; les lignes passent par
// masquerProposition (scénarios tenus à l'écart) avant d'arriver ici ; les vues métier et l'aperçu ne lisent
// pas les scénarios. Rien n'est inventé : chaque libellé et chaque nombre vient du registre des propositions,
// des vues calculées par la plateforme ou du moteur de référence.
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { echapper } from '../maquettes/html.js';
import { CSS_WF_STATIQUE, rendreStatique } from './wf-statique.js';

const ICI = new URL('.', import.meta.url);

/** Règles d'interface du studio (interface.js, script classique), lues dans un bac à sable. */
function reglesInterface() {
  const bac = createContext({});
  runInContext(readFileSync(new URL('./interface.js', ICI), 'utf8'), bac);
  return bac.defarStudio;
}
const S = reglesInterface();

/**
 * Jetons du système de design repris de studio.css (une seule source) : déclarations --atelier-* du thème
 * clair et du thème sombre.
 */
export function jetonsAtelier(css = readFileSync(new URL('./studio.css', ICI), 'utf8')) {
  const bloc = (depuis) => {
    const debut = css.indexOf('[data-wf-theme~="atelier"] {', depuis);
    if (debut < 0) return '';
    return css.slice(debut, css.indexOf('}', debut));
  };
  const declarations = (texte) => [...texte.matchAll(/(--atelier-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(([, n, v]) => `${n}: ${v.trim()};`);
  const sombre = css.indexOf('@media (prefers-color-scheme: dark)');
  return { clair: declarations(bloc(0)), sombre: sombre < 0 ? [] : declarations(bloc(sombre)) };
}

/** Nom du fichier d'une revue : <proposition>-<horodatage>.html (horodatage ISO, « : » et « . » remplacés par « - »). */
export const nomFichierRevue = (id, date) => `${id}-${String(date).replace(/[:.]/g, '-')}.html`;

/** Date lisible (fr-FR, date longue et heure). */
export const dateLisible = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '—');

const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const MARQUES = { ajout: ['success', 'Ajouté'], modification: ['warning', 'Modifié'], suppression: ['error', 'Supprimé'], deplacement: ['info', 'Déplacé'] };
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
  const etiquettes = l.signalements.map((s) => `<span class="r-etiquette ${S.SIGNALEMENTS[s]?.classe ?? ''}">${echapper(S.SIGNALEMENTS[s]?.texte ?? s)}</span>`).join(' ');
  const raisons = l.signalements.map((s) => S.SIGNALEMENTS[s]?.aide).filter(Boolean);
  return `<article class="r-point">
  <div class="r-point-tete">${etiquettes} <strong>${echapper(S.titreLigne(l))}</strong></div>
  <p class="r-raison"><strong>Raison :</strong> ${echapper(raisons.join(' ; ') || 'signalée par la plateforme')}${l.pourquoi ? `. <strong>Pourquoi (assistant) :</strong> ${echapper(l.pourquoi)}` : ''}</p>
  ${detailLigne(l, { pourquoi: false })}
</article>`;
}

function tableAnomalies(anomalies) {
  return `<div class="w-table"><table><thead><tr><th scope="col">Gravité</th><th scope="col">Message</th><th scope="col">Élément concerné</th></tr></thead><tbody>${anomalies.map((a) => `<tr><td>${a.gravite === 'erreur' ? pastille('error', 'Erreur') : pastille('warning', 'Point d\'attention')}</td><td>${echapper(a.message)}</td><td>${echapper(a.lieu ?? a.fichier ?? '')}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---- Ce que verra l'utilisateur --------------------------------------------------------------------

const NATURES_ECRAN = { ajout: ['success', 'Nouvel écran'], modification: ['warning', 'Écran modifié'], indirect: ['neutral', 'Montre une entité modifiée'] };

function sectionApercu({ apercus, apercuIndisponible, personasSansEcran = [], vues }) {
  if (apercuIndisponible) return `<div class="w-alerte est-info"><strong>Aperçu indisponible.</strong> ${echapper(apercuIndisponible)}</div>`;
  if (!apercus.length) return '<p class="r-petit">Aucun écran touché : la proposition ne change aucun écran ni aucune entité affichée.</p>';
  const ecransVues = new Map((vues?.ecrans ?? []).map((e) => [`${e.module}:${e.ecran}`, e]));
  const blocs = apercus.map(({ persona, apercu }) => {
    const roles = persona.roles?.length ? ` (${persona.roles.join(', ')})` : '';
    const ecrans = (apercu.ecrans ?? []).map((e) => {
      const [variante, nature] = NATURES_ECRAN[e.nature] ?? NATURES_ECRAN.indirect;
      const composants = ecransVues.get(e.ref)?.composants ?? [];
      return `<section class="r-ecran">
  <h4>${echapper(`Écran « ${e.titre} »`)} ${pastille(variante, nature)}</h4>
  <p class="r-petit">${echapper(`${e.page} · tel que le voit ${persona.label}`)}</p>
  <div class="w-ecran">${rendreStatique(e.noeuds ?? [])}</div>
  ${e.sansEnregistrement ? `<p class="r-petit">${echapper(`Pour ${persona.label}, le jeu d'essai n'a aucune ligne dans cet écran : la fiche, et ce qui y change, n'apparaît pas ici.`)}</p>` : ''}
  ${composants.length ? `<ul class="r-changements">${composants.map((c) => `<li>${marque(c.nature)} ${echapper(c.resume)}</li>`).join('')}</ul>` : ''}
</section>`;
    }).join('\n');
    const caches = apercu.caches?.length ? `<p class="r-petit">${echapper(`Écrans touchés que ce persona ne voit pas (droits) : ${apercu.caches.join(', ')}.`)}</p>` : '';
    return `<section class="r-persona">
  <h3>${echapper(`Vu par ${persona.label}${roles}`)} <span class="r-petit">${echapper(pluriel(persona.visibles ?? (apercu.ecrans ?? []).length, 'écran touché', 'écrans touchés'))}</span></h3>
  ${ecrans}
  ${caches}
</section>`;
  }).join('\n');
  const horloge = apercus[0]?.apercu?.horloge;
  return `<p class="r-petit">Le modèle après la proposition entière est exécuté par le moteur de référence avec le jeu d'essai${horloge ? ` (horloge au ${echapper(String(horloge).replace('T', ' '))})` : ''} ; chaque écran touché est rendu pour chaque persona qui le voit, liens retirés.</p>
${blocs}
${personasSansEcran.length ? `<p class="r-petit">${echapper(`Personas qui ne voient aucun écran touché : ${personasSansEcran.join(', ')}.`)}</p>` : ''}`;
}

// ---- Vues métier ------------------------------------------------------------------------------------

const tableau = (entetes, lignes) => `<div class="w-table"><table><thead><tr>${entetes.map((h) => `<th scope="col">${echapper(h)}</th>`).join('')}</tr></thead><tbody>${lignes.length ? lignes.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td class="w-vide" colspan="${entetes.length}">Aucune ligne</td></tr>`}</tbody></table></div>`;

function ficheEntite(e) {
  const membres = [...(e.attributs ?? []), ...(e.relations ?? [])];
  return `<section class="w-carte">
  <div class="w-carte-tete"><div><p class="w-carte-titre">${echapper(`${e.label} (${e.module}:${e.entite})`)}</p>${e.referenceList ? '<p class="w-sous-titre">liste de référence</p>' : ''}</div>${e.nature && e.nature !== 'modification' ? marque(e.nature) : ''}</div>
  ${tableau(['Champ', 'Type', 'Obligatoire', 'Changement'], membres.map((a) => [
    `${echapper(a.label ?? a.nom)} <span class="r-petit">${echapper(a.nom)}</span>`,
    echapper(a.type),
    a.obligatoire ? 'oui' : '—',
    `${marque(a.marque) || '—'}${a.details?.length ? ` <span class="r-petit">${echapper(a.details.join(' ; '))}</span>` : ''}`,
  ]))}
  ${e.proprietes?.length ? `<p class="r-petit">Entité : ${echapper(e.proprietes.join(' ; '))}</p>` : ''}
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
const BADGES_ROLE = { ajout: 'Rôle ajouté', suppression: 'Rôle retiré', modification: 'Rôle renommé' };
const roleLigne = (l, renomme = false) => `${echapper(l.label)}${l.marque && (renomme || l.marque !== 'modification') ? ` ${pastille(MARQUES[l.marque]?.[0] ?? 'neutral', BADGES_ROLE[l.marque] ?? l.marque)}` : ''}`;

function droits(d) {
  const m = d.fonctionnalites;
  // Cloisonnement : colonne « Portée » et pastille « réservé à … », seulement si un rôle du module en porte (m.avecPortee).
  const reserve = (l) => (!l.reserve || (!l.reserve.apres && !l.reserve.avant) ? ''
    : !l.reserve.apres ? ` ${pastille('error', `plus ${l.reserve.avant}`)}` : ` ${pastille(l.reserve.marque ? 'warning' : 'info', l.reserve.apres)}`);
  const portee = (l) => (!l.portee.marque ? echapper(l.portee.apres ?? l.portee.avant ?? '—')
    : `<strong>${echapper(l.portee.apres ?? 'aucune')}</strong> ${pastille('warning', 'modifié')} <span class="r-petit">avant : ${echapper(l.portee.avant ?? 'aucune')}</span>`);
  const matrice = m ? `<p class="w-carte-titre">Rôles et fonctionnalités</p>${tableau(['Rôle', ...(m.avecPortee ? ['Portée'] : []), ...m.colonnes.map((c) => `${c.label}${c.marque === 'ajout' ? ' (nouvelle)' : c.marque === 'suppression' ? ' (retirée)' : ''}`)], m.lignes.map((l) => [
    `${roleLigne(l, true)}${m.avecPortee ? reserve(l) : ''}`,
    ...(m.avecPortee ? [portee(l)] : []),
    ...l.cases.map((c) => (c.marque ? `<strong>${c.apres ? 'Oui' : 'Non'}</strong> ${pastille(c.marque === 'accorde' ? 'success' : 'error', c.marque === 'accorde' ? 'accordé' : 'retiré')}` : c.apres ? 'Oui' : '—')),
  ]))}` : '';
  const entites = (d.entites ?? []).map((e) => `<p class="w-carte-titre">${echapper(`Droits sur ${e.label}`)}</p>${tableau(['Rôle', ...COLONNES_DROITS.map(([, t]) => t)], e.lignes.map((l) => [
    roleLigne(l),
    ...COLONNES_DROITS.map(([k]) => {
      if (!l.apres) return `<s>${echapper(l.avant?.[k] ?? '')}</s>`;
      if (!l.changees?.includes(k)) return echapper(l.apres[k] ?? '');
      return `<strong>${echapper(l.apres[k] ?? '')}</strong> ${pastille('warning', 'modifié')} <span class="r-petit">avant : ${echapper(l.avant?.[k] ?? 'aucun droit')}</span>`;
    }),
  ]))}`).join('');
  return `<section class="w-carte"><div class="w-carte-tete"><div><p class="w-carte-titre">${echapper(`Droits : ${d.label}`)}</p><p class="w-sous-titre">${echapper(`module ${d.module}`)}</p></div></div>${matrice}${entites}</section>`;
}

function sectionVues(v) {
  if (!v) return '<p class="r-petit">Vues métier non calculées.</p>';
  if (v.indisponible) return `<div class="w-alerte est-info"><strong>Vues métier indisponibles.</strong> ${echapper(v.indisponible)}</div>`;
  const ecrans = v.ecrans ?? [];
  const lesDroits = v.droits ?? [];
  if (!v.entites.length && !v.workflows.length && !ecrans.length && !lesDroits.length) return '<p class="r-petit">La proposition ne touche ni entité, ni cycle de vie, ni écran, ni droit.</p>';
  const groupe = (titre, html) => (html ? `<h3>${echapper(titre)}</h3><div class="r-cartes">${html}</div>` : '');
  return `<p class="r-petit">Entités, cycles de vie, écrans et droits touchés, avant et après, calculés par la plateforme à partir du modèle.</p>
${groupe('Objets gérés', v.entites.map(ficheEntite).join(''))}
${groupe('Cycles de vie', v.workflows.map(cycle).join(''))}
${groupe('Écrans', ecrans.map(ecran).join(''))}
${groupe('Droits', lesDroits.map(droits).join(''))}`;
}

// ---- Page -------------------------------------------------------------------------------------------

/** Politique de sécurité du contenu de la page exportée : rien d'autre que ses styles en ligne. */
export const POLITIQUE = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

/**
 * Page de revue d'une proposition.
 * @param {object} d
 * @param {{ label?: string, nom?: string, version?: string }} d.app
 * @param {object} d.proposition proposition complète, déjà passée par masquerProposition
 * @param {object} d.vues vues métier de la proposition entière
 * @param {Array<{ persona: { id, label, roles, visibles }, apercu }>} d.apercus aperçus des personas qui voient un écran touché
 * @param {string|null} [d.apercuIndisponible]
 * @param {string[]} [d.personasSansEcran]
 * @param {string} d.date date de la demande de revue (ISO)
 * @returns {string} document HTML complet
 */
export function pageDeRevue({ app = {}, proposition: p, vues, apercus = [], apercuIndisponible = null, personasSansEcran = [], date }) {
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
  <p class="r-petit">${echapper(`Proposition ${p.id} · ${S.ORIGINES[p.source] ?? p.source ?? 'origine inconnue'} · ${dateLisible(p.date)}`)} · ${pastille(STATUTS[p.statut] ?? 'neutral', p.statut)} ${pastille('info', 'en revue')}</p>
  <h1 id="r-demande">${echapper(p.demande ?? `Proposition ${p.id}`)}</h1>
  ${controle}
  ${corrigees}
  <p class="r-petit"><strong>Périmètre déclaré :</strong> ${echapper(S.perimetreTexte(p.perimetre))}</p>
  <p class="r-petit">${echapper(`${pluriel(p.lignes.length, 'ligne')} : ${pluriel(perimetre.length, 'dans le périmètre de la demande', 'dans le périmètre de la demande')}, ${pluriel(points.length, 'point à trancher', 'points à trancher')}.`)} Les résumés sont calculés par la plateforme à partir des métadonnées, jamais rédigés par l'IA ; seul le « pourquoi » vient de l'assistant.</p>
</section>
<section aria-labelledby="r-perimetre">
  <h2 id="r-perimetre">Dans le périmètre de la demande</h2>
  ${perimetre.length ? perimetre.map(ligne).join('\n') : '<p class="r-petit">Aucune ligne.</p>'}
</section>
<section aria-labelledby="r-points">
  <h2 id="r-points">${echapper(`À trancher (${points.length})`)}</h2>
  ${points.length ? `<p class="r-petit">Ces lignes ne sont ni gardées ni écartées d'office : l'analyste décide de chacune, après votre avis.</p>${points.map(point).join('\n')}` : '<p class="r-petit">Aucun point à trancher.</p>'}
</section>
<section aria-labelledby="r-apercu">
  <h2 id="r-apercu">Ce que verra l'utilisateur</h2>
  ${sectionApercu({ apercus, apercuIndisponible, personasSansEcran, vues })}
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

const CSS_REVUE = `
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
