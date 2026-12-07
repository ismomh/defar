// Traçabilité du besoin (requirements.json) : couverture d'une exigence par les scénarios qui la vérifient.
// Un seul calcul, partagé par le bon de livraison (src/fabrication/chaine.js) et la page « Besoin » du studio
// (src/studio/besoin.js) : une exigence est « en échec » dès qu'un de ses scénarios échoue, « couverte » si
// au moins un réussit et aucun n'échoue, « non couverte » sinon (aucun scénario, ou aucun joué).

/**
 * @param {string[]|undefined} references  scénarios cités par `verifiedBy` (« module:identifiant »)
 * @param {(id: string) => boolean|null|undefined} resultat  dernier résultat connu d'un scénario (null : non joué)
 * @returns {{ scenarios: Array<{ id: string, ok: boolean|null }>, verts: number, rouges: string[], verdict: 'couverte'|'en échec'|'non couverte' }}
 */
export function couvertureExigence(references, resultat) {
  const scenarios = (references ?? []).map((id) => ({ id, ok: resultat(id) ?? null }));
  const verts = scenarios.filter((s) => s.ok === true).length;
  const rouges = scenarios.filter((s) => s.ok === false).map((s) => s.id);
  return { scenarios, verts, rouges, verdict: rouges.length ? 'en échec' : verts ? 'couverte' : 'non couverte' };
}
