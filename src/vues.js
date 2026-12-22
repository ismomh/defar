// Vues d'une liste d'écran (docs/conception-vues-et-ouverture.md). Fonction pure, partagée par le validateur des
// scénarios et leur exécuteur. Le contenu est celui d'un écran au format wf : nœud = objet à une clé.
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Vue de ce nom dans un contenu d'écran (la première liste qui la déclare) ; null si aucune ne la déclare. */
export function vueDeLEcran(contenu, nom) {
  if (Array.isArray(contenu)) {
    for (const n of contenu) { const v = vueDeLEcran(n, nom); if (v) return v; }
    return null;
  }
  if (!estObjet(contenu)) return null;
  const corps = Object.values(contenu)[0];
  if (!estObjet(corps)) return vueDeLEcran(corps, nom);
  const vue = Array.isArray(corps.views) ? corps.views.find((v) => v.name === nom) : null;
  return vue ?? vueDeLEcran(corps.content ?? null, nom) ?? vueDeLEcran(Object.values(corps.slots ?? {}).flat(), nom);
}
