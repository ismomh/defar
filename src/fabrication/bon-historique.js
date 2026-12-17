// Ce que le bon de livraison dit de l'historique des actes du cycle de vie (docs/conception-documents.md,
// section 10, chantier 18 ; docs/fabrication.md, « Bon de livraison ») : la section « Historique des actes »,
// dès qu'une entité a un cycle de vie, avec les entités qui ont un historique, la vérification de la famille
// de contrôles « historique » et la ligne fixe sur la conservation. Tout se déduit du modèle résolu ; rien
// n'est ajouté au bon d'un modèle sans workflow.

/** Ligne fixe du bon dès qu'une entité a un cycle de vie (section 10). */
export const LIGNE_CONSERVATION = 'L\'historique garde les noms des personnes au moment de l\'acte, sans purge ; sa conservation relève du chantier 23.';

/** Libellé d'une entité (son singulier, ou le libellé simple), à défaut son nom court. */
const libelleEntite = (e, ref) => {
  const l = e?.label;
  return (l && typeof l === 'object' ? l.singular : l) ?? ref.split(':').pop();
};

/** Section « Historique des actes » : { section } (null pour un modèle sans cycle de vie). */
export function decrireHistorique({ modele }) {
  const refs = [...new Set((modele.workflows ?? []).map((w) => w.entity))].filter((ref) => modele.entities?.[ref]);
  if (!refs.length) return { section: null };
  return {
    section: {
      entites: refs.map((ref) => ({ entite: ref, libelle: libelleEntite(modele.entities[ref], ref) })),
      lignes: [LIGNE_CONSERVATION],
    },
  };
}

/** La section en Markdown. */
export function historiqueEnMarkdown(section) {
  const l = ['## Historique des actes', ''];
  l.push(`Entités dont les actes du cycle de vie sont consignés (création, transitions, décisions d'étape, clôtures de circuit) : ${section.entites.map((e) => `${e.libelle} (\`${e.entite}\`)`).join(', ')}. Le journal est vérifié par les constats \`history\` des scénarios (rangs 1 et 3) et par la famille de contrôles « historique » (rang 4).`);
  l.push('');
  for (const ligne of section.lignes) l.push(`- ${ligne}`);
  l.push('');
  return l;
}
