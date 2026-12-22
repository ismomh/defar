// Ce que le bon de livraison dit de la mise à jour d'une application en service (docs/conception-mise-a-jour.md, M11 ;
// docs/fabrication.md, « Mise à jour ») : la section « Mise à jour » quand une version est en service, avec ce que
// deviennent les données, les réponses de l'analyste et la répétition sur une copie de la base. Tout se lit dans les
// archives du projet (releases/), sauf les scénarios de mise à jour, que la chaîne joue au rang 3.
import { ECARTS, lignesDeLaRepetition } from '../mise-a-jour/repetition.js';
import { miseAJourAVenir, repetitionDeposee } from '../mise-a-jour/versions.js';

export const SANS_VERSION = 'Migration des données d\'une version antérieure de l\'application : aucune version n\'est déclarée en service (`mettre-a-jour --en-service`), l\'application est supposée partir d\'une base vide.';
export const VOLUMES = 'Mise à jour : le volume et la qualité des données réelles. La répétition compte et relit une copie de la base ; elle ne juge pas ce que disent ces données.';
export const RETOUR = 'Une fois la nouvelle version ouverte aux utilisateurs, revenir à l\'ancienne veut dire restaurer la sauvegarde faite juste avant : ce qui a été saisi depuis est perdu.';
/** Ce qui change le chemin de demandes déjà en cours, et que seuls des dossiers réels ou un scénario de mise à jour éprouvent. */
const SUR_LES_DEMANDES_EN_COURS = new Set(['approval', 'state']);

const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const accord = (n, un, plusieurs) => (n > 1 ? plusieurs : un);

function decision({ text: question, choices, decision: d }) {
  if (!d) return { question, reponse: null };
  const choix = choices.find((c) => c.choice === d.choice);
  const valeur = d.value === undefined ? '' : ` (${typeof d.value === 'boolean' ? (d.value ? 'oui' : 'non') : d.value})`;
  return { question, reponse: `${choix.label.split(' : ')[0]}${valeur}`, perte: Boolean(choix.loss), par: d.by, le: d.at };
}

/**
 * Section « Mise à jour », réserves et lignes « Hors du champ » du modèle fabriqué.
 * @param {{ dossierProjet: string, catalogue?: string, modele: object, scenarios?: { resultats: object[], raison?: string } }} options
 *   scenarios : ce qu'en a joué la chaîne (src/mise-a-jour/scenarios.js)
 * @returns {{ section: object|null, reserves: string[], horsChamp: string[] }} section null sans version en service, ou si c'est elle qu'on fabrique
 */
export function decrireMiseAJour({ dossierProjet, catalogue, modele, scenarios = { resultats: [] } }) {
  const { enService, aJour, plan, modeles } = miseAJourAVenir(dossierProjet, { modele, catalogue });
  if (!enService) return { section: null, reserves: [], horsChamp: [SANS_VERSION] };
  if (JSON.stringify(modeles.avant) === JSON.stringify(modele)) return { section: null, reserves: [], horsChamp: [] };

  const deposee = repetitionDeposee(dossierProjet);
  const vaut = deposee && !deposee.perimee && aJour;
  const [depuis, vers] = [enService.version, modele.app.version];
  const phrases = (choisir) => plan.lines.filter(choisir).map((l) => l.text);
  const renommee = (l) => /-renomm(?:e|ee|es|ees)$/.test(l.code);
  const section = {
    depuis, vers, preparee: aJour,
    decisions: plan.lines.filter((l) => l.question).map(decision),
    renommages: phrases((l) => l.effect === 'automatic' && renommee(l)),
    automatiques: phrases((l) => l.effect === 'automatic' && !renommee(l)),
    repetition: vaut ? { le: deposee.rapport.at, reussie: deposee.rapport.succeeded, lignes: lignesDeLaRepetition(deposee.rapport) } : null,
    scenarios: scenarios.resultats.map(({ id, label, ok }) => ({ id, label, ok })),
    lignes: [RETOUR],
  };

  const de = `Mise à jour de la version ${depuis}`;
  const eprouves = new Set(scenarios.resultats.filter((s) => s.ok).flatMap((s) => s.covers));
  const sensibles = plan.lines.filter((l) => l.question && SUR_LES_DEMANDES_EN_COURS.has(l.kind) && !eprouves.has(l.element)).length;
  const reserves = [
    ...(aJour ? [] : [`${de} : la version ${vers} n'est pas préparée sur ce modèle (\`mettre-a-jour --preparer\`), ses décisions et sa répétition ne sont donc pas arrêtées.`]),
    ...(plan.pending ? [`${de} : ${pluriel(plan.pending, 'décision')} de l'analyste en attente sur les données existantes.`] : []),
    ...(!deposee ? [`${de} : non répétée sur une copie de la base ; à faire par l'exploitant avant la mise en service.`] : []),
    ...(deposee && !vaut ? [`${de} : répétition périmée, le modèle ou une décision a changé depuis ; à refaire avant la mise en service.`] : []),
    ...(vaut && !deposee.rapport.succeeded ? [`${de} : la répétition a trouvé un écart, la version ne doit pas être mise en service en l'état — ${deposee.rapport.problems.map((c) => ECARTS[c]).join(' ; ')}.`] : []),
    ...(sensibles ? [`${de} : ${pluriel(sensibles, 'changement')} de circuit ou d'état ${accord(sensibles, 'touche', 'touchent')} des demandes en cours, sans scénario de mise à jour ; seule la répétition ${accord(sensibles, 'l\'éprouve', 'les éprouve')}.`] : []),
    ...(scenarios.raison ? [`${de} : scénarios de mise à jour non joués, ${scenarios.raison}.`] : []),
  ];
  return { section, reserves, horsChamp: [VOLUMES] };
}

const cellule = (t) => String(t).replaceAll('|', '\\|');

/** La section en Markdown. */
export function miseAJourEnMarkdown(s) {
  const l = ['## Mise à jour', '', `Passage de la version ${s.depuis}, en service, à la version ${s.vers}.`, ''];
  if (s.decisions.length) {
    l.push('| Question sur les données existantes | Réponse de l\'analyste | Par |', '|---|---|---|');
    for (const d of s.decisions) l.push(`| ${cellule(d.question)} | ${d.reponse ? `${cellule(d.reponse)}${d.perte ? ' — **perte de données**' : ''}` : '**en attente**'} | ${d.reponse ? cellule(`${d.par}, ${d.le.slice(0, 10)}`) : '—'} |`);
  } else l.push('Aucune décision n\'était à prendre sur les données existantes.');
  l.push('');
  for (const [titre, textes] of [['Renommages, suivis par les données', s.renommages], ['Changements faits d\'office', s.automatiques]]) {
    if (textes.length) l.push(`${titre} :`, '', ...textes.map((t) => `- ${t}`), '');
  }
  l.push(s.repetition
    ? `Répétée sur une copie de la base le ${s.repetition.le.slice(0, 10)}, ${s.repetition.reussie ? 'sans écart' : '**avec un écart**'} : ${s.repetition.lignes.map((x) => `${x.libelle.charAt(0).toLowerCase()}${x.libelle.slice(1)}, ${x.valeur}`).join(' ; ')}.`
    : 'Pas de répétition qui vaille pour cette version.');
  if (s.scenarios.length) l.push('', 'Scénarios joués à cheval sur les deux versions, base mise à jour par ses vraies migrations :', '', ...s.scenarios.map((x) => `- ${x.ok ? '✔' : '✘'} ${x.label}`));
  l.push('', ...s.lignes.map((x) => `- ${x}`), '');
  return l;
}
