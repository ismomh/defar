// Ce que le bon de livraison dit des décisions permises sur plusieurs dossiers à la fois (docs/conception-actions-groupees.md,
// M1 ; docs/fabrication.md, « Bon de livraison ») : la section « Décisions permises en nombre », dès qu'une transition
// `bulk` est une décision d'approbation (elle porte un circuit, ou un circuit la nomme comme refus). Tout se déduit du
// modèle résolu ; une autre action groupée (« Affecter ») n'y paraît pas : personne n'y approuve rien.

const cellule = (t) => String(t ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const libelleEntite = (e, ref) => (typeof e?.label === 'object' ? e.label.singular : e?.label) ?? ref.split(':').pop();

/** Section « Décisions permises en nombre » : { section } (null si aucune). */
export function decrireActionsGroupees({ modele }) {
  const decisions = (modele.workflows ?? []).flatMap((w) => (w.transitions ?? []).filter((t) => t.bulk).flatMap((t) => {
    const circuits = Object.entries(w.approvals ?? {}).filter(([nom, c]) => t.approval === nom || c.onReject === t.id);
    if (!circuits.length) return [];
    return [{
      transition: `${w.id}/${t.id}`, libelle: t.label ?? t.id, entite: w.entity, libelleEntite: libelleEntite(modele.entities?.[w.entity], w.entity),
      refus: circuits.some(([, c]) => c.onReject === t.id), circuits: circuits.map(([nom, c]) => c.label ?? nom),
    }];
  }));
  return { section: decisions.length ? { decisions } : null };
}

/** La section en Markdown. */
export function actionsGroupeesEnMarkdown(section) {
  return [
    '## Décisions permises en nombre', '',
    'Un approbateur peut prendre ces décisions sur plusieurs dossiers cochés dans une liste, sans ouvrir chacun d\'eux. Chaque dossier garde ses contrôles, son historique et ses notifications ; un refus du serveur ne touche que son dossier. Les autres décisions se prennent dossier par dossier.', '',
    '| Décision | Objet | Circuit |', '|---|---|---|',
    ...section.decisions.map((d) => `| ${cellule(d.libelle)}${d.refus ? ' (refus)' : ''} | ${cellule(d.libelleEntite)} | ${d.circuits.map(cellule).join(' ; ')} |`), '',
  ];
}
