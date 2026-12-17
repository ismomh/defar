// Modèle résolu minimal des vecteurs d'agrégats (tests/vecteurs/agregats.json) : partagé par le test du
// moteur de référence et par outils/modeles-de-test.sh de la cible spring-react, qui en tire la ressource
// lue par le socle (VecteursAgregatsTest).

/** Modèle résolu minimal des vecteurs : module « vecteurs », ses entités et ses énumérations. */
export function modeleDesVecteurs(doc, fuseau = 'UTC') {
  const entities = {};
  for (const [nom, e] of Object.entries(doc.entites)) {
    const members = {};
    for (const [m, d] of Object.entries(e.membres)) {
      members[m] = d.relation
        ? { kind: 'relation', relation: d.relation, target: `vecteurs:${d.target}`, name: m, label: d.label }
        : { kind: 'attribute', ...d, ...(d.enum ? { enum: `vecteurs:${d.enum}` } : {}), name: m };
    }
    entities[`vecteurs:${nom}`] = {
      module: 'vecteurs', name: nom, label: { singular: nom, plural: `${nom}s` }, display: e.display ?? null, key: null, referenceList: false,
      behaviors: { audit: false, softDelete: false, optimisticLock: false, history: false }, members, constraints: [], validations: [], workflows: [],
    };
  }
  const enums = Object.fromEntries(Object.entries(doc.enums).map(([n, codes]) => [`vecteurs:${n}`, { label: n, values: codes.map((code) => ({ code, label: code })) }]));
  return {
    format: 'defar-modele/1',
    app: { name: 'vecteurs', label: 'Vecteurs des agrégats', version: '1.0.0', locale: { language: 'fr', timezone: fuseau, currency: 'XOF' }, auth: {} },
    modules: { vecteurs: { name: 'vecteurs', label: 'Vecteurs', origin: 'local' } },
    roles: {}, menu: [], enums, entities, rules: {}, moduleRoles: {}, features: {}, screens: {}, workflows: [], events: {}, subscriptions: [],
    notifications: {}, elements: [], seed: [], toImplement: [],
  };
}
