// Filtre du rôle achats:responsable sur DemandeAchat — « Les demandes des agents de la structure dont
// l'utilisateur est responsable, et de toutes les structures qui en dépendent, à tous les niveaux.
// Rien s'il n'est responsable d'aucune structure. »
// Rend l'expression du filtre, ou false (rien n'est visible).
export default function demandesDuPerimetre({ utilisateur, donnees }) {
  if (!utilisateur) return false;
  const structures = donnees.chercher('rh-socle:Structure');
  const perimetre = new Set(structures.filter((s) => s.responsable?.id === utilisateur.id).map((s) => s.id));
  if (perimetre.size === 0) return false;
  // Descente dans l'organigramme, jusqu'à ne plus rien ajouter.
  for (let ajoute = true; ajoute;) {
    ajoute = false;
    for (const s of structures) {
      if (s.parent && perimetre.has(s.parent.id) && !perimetre.has(s.id)) { perimetre.add(s.id); ajoute = true; }
    }
  }
  const codes = structures.filter((s) => perimetre.has(s.id)).map((s) => s.code);
  return { in: [{ var: 'demandeur.structure.code' }, codes] };
}
