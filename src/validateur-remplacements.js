// Contrôles du remplacement d'un approbateur absent (docs/conception-remplacements.md, D4 et D5 ; docs/validateur.md,
// « Remplacements ») : rubrique replacements d'un rôle de module. Le rôle exigé du remplaçant (delegation d'un circuit) est
// contrôlé par le validateur du type workflow.

const sansPortee = (role) => role.scope === undefined || role.scope === 'all';

/** Un circuit d'approbation du module admet-il un remplaçant ? */
export function admetDesRemplacants(m) {
  return [...m.features.values()].some((f) => [...(f.elements?.values() ?? [])].some(({ document: d }) => d?.type === 'workflow'
    && Object.values(d.approvals ?? {}).some((c) => c?.delegation)));
}

export function verifierRemplacements(v, m) {
  for (const [nom, role] of Object.entries(m.roles?.roles ?? {})) {
    if (!role.replacements) continue;
    const chemin = `/roles/${nom}/replacements`;
    if (role.for) v.erreur('remplacement-role-restreint', m.fichiers.roles, chemin, `« ${nom} » est réservé à une structure (for) : la gestion des remplacements ne se confie qu'à un rôle transverse`);
    if (!sansPortee(role)) v.erreur('remplacement-role-restreint', m.fichiers.roles, chemin, `« ${nom} » porte une portée autre que all : un remplacement vaut pour toutes les demandes du module`);
    if (!admetDesRemplacants(m)) v.avertissement('remplacement-sans-effet', m.fichiers.roles, chemin, `« ${nom} » gère les remplacements, mais aucun circuit d'approbation de « ${m.nom} » n'en admet (delegation)`);
  }
}
