// Derniers passages des scénarios joués dans le studio (docs/conception-ecrans-scenarios.md, section 7.3). Chaque résultat
// est gardé avec l'empreinte de ce dont il dépend : le modèle et le jeu d'essai, puis son propre scénario. Modifier un
// scénario ne périme que lui ; modifier le modèle les périme tous. Rien n'est écrit dans le projet : au redémarrage du
// studio, tout redevient « non joué », car seul le bon de livraison fait preuve.
import { empreinteEspace } from '../assistant/propositions.js';
import { empreinteDocument, empreinteDossier, empreinteImplementations } from '../empreintes.js';
import { jouerLesScenarios } from './besoin.js';

/** Fichiers dont un résultat ne dépend pas : le besoin, les approbations, les modèles de cycle de vie, et les scénarios (suivis un à un). */
const HORS_DU_MODELE = /^(requirements\.json|signoffs\.json|lifecycle-templates\.json|modules\/[^/]+\/features\/[^/]+\/scenarios\.json)$/;

const empreinteDuModele = (espace) => [
  empreinteEspace({ fichiers: new Map([...espace.fichiers].filter(([f]) => !HORS_DU_MODELE.test(f))), ressources: espace.ressources }),
  empreinteImplementations(espace.dossier), espace.catalogue ? empreinteDossier(espace.catalogue) : null,
].join('|');

/** Empreinte de chaque scénario : « module:id » → empreinte. Le titre et les liens de couverture ne changent pas un résultat. */
function empreintesDesScenarios(espace) {
  const r = new Map();
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/[^/]+\/scenarios\.json$/.exec(f);
    for (const { label, description, covers, holdout, ...s } of (m && doc?.scenarios) || []) r.set(`${m[1]}:${s.id}`, empreinteDocument(s));
  }
  return r;
}

export function creerPassages() {
  const passages = new Map();
  let bilan = null; // dernier passage demandé : { date, valide, erreurs, absentes }

  /** État de chaque scénario de l'espace : « module:id » → { etat: 'non joué' | 'vert' | 'rouge' | 'périmé', … }. */
  function etats(espace) {
    const modele = passages.size ? empreinteDuModele(espace) : null;
    return new Map([...empreintesDesScenarios(espace)].map(([id, empreinte]) => {
      const p = passages.get(id);
      if (!p) return [id, { etat: 'non joué' }];
      const cause = p.modele !== modele ? 'modele' : p.scenario !== empreinte ? 'scenario' : null;
      return [id, { etat: cause ? 'périmé' : p.resultat.ok ? 'vert' : 'rouge', ...(cause ? { cause } : {}), date: p.date, resultat: p.resultat }];
    }));
  }

  /**
   * Joue un scénario, ou tous. Un modèle avec des erreurs ne se joue pas, et une panne n'est pas un résultat : les
   * passages précédents restent.
   */
  async function jouer(espace, scenario = undefined) {
    const modele = empreinteDuModele(espace);
    const empreintes = empreintesDesScenarios(espace);
    const r = await jouerLesScenarios(espace, { scenario, detail: true });
    const date = new Date().toISOString();
    bilan = { date, valide: r.valide, erreurs: r.erreurs ?? [], absentes: r.absentes, modele };
    for (const [id, resultat] of r.resultats) passages.set(id, { modele, scenario: empreintes.get(id), date, resultat });
    return r;
  }

  /** Résultats encore à jour, sous la forme que lit la page « Besoin » ; null si rien n'est à jour. */
  function aJour(espace) {
    const resultats = new Map([...etats(espace)].filter(([, e]) => e.etat === 'vert' || e.etat === 'rouge').map(([id, e]) => [id, e.resultat]));
    const recent = bilan && bilan.modele === empreinteDuModele(espace) ? bilan : null;
    if (!resultats.size && !recent) return null;
    return { valide: true, erreurs: [], absentes: [], ...recent, resultats };
  }

  /** Nombre de scénarios joués, puis périmés par un changement du modèle. */
  const perimes = (espace) => [...etats(espace).values()].filter((e) => e.etat === 'périmé').length;

  return { etats, jouer, aJour, perimes };
}
