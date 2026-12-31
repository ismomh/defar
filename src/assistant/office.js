// Application d'office (docs/conception-application-d-office.md) : une personne autorise l'assistant ou un agent à voir ses
// propositions appliquées sans les relire une à une. Ce module dit lesquelles attendent quand même quelqu'un ; la liste
// est fermée. L'application elle-même passe par la session (outils.js), dans le brouillon seulement, jamais publiée.
import { jouerLesScenarios } from '../studio/besoin.js';

const enumerer = (l) => `${l.slice(0, 3).join(', ')}${l.length > 3 ? ` et ${l.length - 3} de plus` : ''}`;

/** Nombre de lignes faites par hypothèse : appliquées, elles restent à confirmer, et le brouillon le rappelle. */
export const hypothesesDe = (p) => p.lignes.filter((l) => l.signalements.includes('ajouté par hypothèse')).length;

/** Pourquoi une proposition attend une relecture malgré l'autorisation, en phrases ; vide : elle peut être appliquée. */
export function raisonsDeRelire(p) {
  const raisons = [];
  const dit = (signalement) => p.lignes.filter((l) => l.signalements.includes(signalement));
  const sensibles = [...new Set(dit('sensible').flatMap((l) => (l.sensibles ?? []).map((s) => s.etiquette)))];
  if (sensibles.length) raisons.push(`elle touche un droit, une règle, un circuit ou une vérification (${enumerer(sensibles).toLowerCase()})`);
  else if (dit('attente modifiée').length) raisons.push('elle change ce qu\'un scénario attend');
  if (dit('suppression').length) raisons.push('elle supprime quelque chose');
  if (dit('hors périmètre').length) raisons.push('elle va au-delà de la demande');
  if (p.introduites.some((a) => a.gravite === 'erreur')) raisons.push('elle introduit une erreur dans le modèle');
  // La dernière version répond à une retouche demandée, ou l'IA s'est corrigée d'elle-même : la personne n'a rien demandé.
  const derniere = p.revisions?.at(-1)?.date;
  if (derniere) raisons.push((p.retouches ?? []).some((r) => r.faite === derniere) ? 'c\'est la retouche que vous avez demandée : dites si elle convient' : `c'est une version corrigée par ${p.source === 'agent' ? 'l\'agent' : 'l\'assistant'}, sans demande de votre part : dites si elle convient`);
  if (p.annulations?.length) raisons.push('elle a déjà été annulée une fois');
  return raisons;
}

/** Scénarios qui ne passent plus, ou qui naissent en échec, d'un état à l'autre, en phrases ; ceux tenus à l'écart comptent sans être nommés. */
export async function scenariosPerdus(avant, apres) {
  const suivants = await jouerLesScenarios(apres);
  const echecs = [...suivants.resultats].filter(([, r]) => !r.ok).map(([id]) => id);
  if (!echecs.length) return [];
  const { resultats } = await jouerLesScenarios(avant);
  const perdus = echecs.filter((id) => resultats.get(id)?.ok !== false);
  if (!perdus.length) return [];
  const connus = new Map([...apres.fichiers].flatMap(([f, doc]) => { const m = /^modules\/([^/]+)\/features\/[^/]+\/scenarios\.json$/.exec(f); return m ? (doc?.scenarios ?? []).map((s) => [`${m[1]}:${s.id}`, s]) : []; }));
  const nommes = perdus.filter((id) => connus.get(id) && !connus.get(id).holdout).map((id) => `« ${connus.get(id).label ?? id} »`);
  return [nommes.length ? `${nommes.length > 1 ? 'des scénarios ne passent' : 'un scénario ne passe'} pas : ${enumerer(nommes)}` : 'une vérification tenue à l\'écart ne passe plus'];
}
