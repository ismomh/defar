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

/** Familles de contrôles qu'un cycle de vie explique ; un objet cité en entier les explique toutes. */
const DU_CYCLE = new Set(['transitions', 'exclusions', 'remplacements', 'historique', 'delais']);

/**
 * Contrôles tirés du modèle (rang 4) réussis qui portent sur ce qui réalise une exigence : ils nomment l'objet, le champ,
 * ou l'objet du cycle de vie qu'elle cite. Un compte à lire à côté du verdict, jamais une preuve de l'exigence : elle
 * reste « non couverte » sans scénario.
 * @param {string[]|undefined} references  éléments cités par `realizedBy`
 * @param {Array<{ famille: string, description: string, ok: boolean }>} controles
 * @param {(ref: string) => string|null} objetDuCycle  « module:features.f.cycle » → « module:Objet », ou null
 */
export function controlesDeLExigence(references, controles, objetDuCycle = () => null) {
  const cherches = (references ?? []).flatMap((ref) => {
    const m = /^([^:]+):entities\.([^.]+)(?:\.attributes\.([^.]+))?$/.exec(ref);
    if (m) return [{ nom: `${m[1]}:${m[2]}${m[3] ? `.${m[3]}` : ''}`, cycle: false }];
    const objet = objetDuCycle(ref);
    return objet ? [{ nom: objet, cycle: true }] : [];
  });
  if (!cherches.length) return 0;
  // Un nom n'en est pas un autre plus long : « conges:Demande » ne se lit pas dans « conges:DemandeConge ».
  const motifs = cherches.map(({ nom, cycle }) => ({ cycle, motif: new RegExp(`(?<![\\w-])${nom.replaceAll('.', '\\.')}(?!\\w)`) }));
  return controles.filter((c) => c.ok && motifs.some((m) => (!m.cycle || DU_CYCLE.has(c.famille)) && m.motif.test(c.description))).length;
}
