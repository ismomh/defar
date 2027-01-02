// Opérations lues à la demande : le schéma complet des opérations pèse plus de 70 000 caractères. L'outil operations_lire
// en donne la liste, puis la forme de celles qu'on nomme, et proposer n'en porte plus qu'un schéma allégé ; le studio
// contrôle de toute façon chaque opération (verifierEntree). Servi aux agents extérieurs (outils-agent.js) et, au banc
// d'essai seulement, à l'assistant intégré (evaluations/assistant/README.md).
import { ErreurEdition } from '../edition.js';
import { tableDesTypes } from '../operations-types.js';
import { DESCRIPTION_OPERATIONS, schemaOperations } from './outils.js';
import { sansCellesDeLAnalyste } from './scenarios.js';

const resumerOperation = (s) => { const { op, ...reste } = s.properties; return { op: op.const, ...(s.description ? { description: s.description } : {}), parametres: Object.keys(reste).map((k) => (s.required.includes(k) ? k : `${k}?`)).join(', ') }; };

/** L'outil operations_lire : la liste des opérations, ou le schéma de celles qu'on nomme. */
export const outilOperationsLire = (catalogue) => ({
  name: 'operations_lire',
  description: 'Opérations admises par proposer. Sans argument, leur liste, avec leurs paramètres (« ? » : facultatif). Avec « noms », le schéma JSON complet de celles-ci : à lire avant de s\'en servir.',
  inputSchema: { type: 'object', properties: { noms: { type: 'array', items: { type: 'string' }, description: 'Noms d\'opérations, par exemple ["ajouterEntite", "ajouterRelation"]' } } },
  executer: ({ noms } = {}) => {
    const toutes = sansCellesDeLAnalyste(schemaOperations(tableDesTypes(catalogue))).oneOf;
    if (!noms?.length) return { commun: DESCRIPTION_OPERATIONS, operations: toutes.map(resumerOperation) };
    const inconnues = noms.filter((n) => !toutes.some((s) => s.properties.op.const === n));
    if (inconnues.length) throw new ErreurEdition(`opération inconnue : ${inconnues.join(', ')} (appelez operations_lire sans argument pour la liste)`);
    return { commun: DESCRIPTION_OPERATIONS, operations: toutes.filter((s) => noms.includes(s.properties.op.const)) };
  },
});

/** Schéma de proposer sans la forme de chaque opération. */
export function schemaAllegeDeProposer({ properties: { demande, perimetre, resume, blocs, remplace, aRelire } }) {
  return {
    type: 'object',
    properties: {
      demande, perimetre, resume, blocs, remplace,
      operations: { type: 'array', minItems: 1, description: DESCRIPTION_OPERATIONS, items: { type: 'object', properties: { op: { type: 'string', description: 'Nom de l\'opération (operations_lire)' }, pourquoi: { type: 'string' }, hypothese: { type: 'boolean' } }, required: ['op', 'pourquoi'], additionalProperties: true } },
      ...(aRelire ? { aRelire } : {}),
    },
    required: ['demande', 'perimetre', 'operations'],
  };
}

/** Les outils de l'assistant intégré, avec la lecture à la demande. */
export function outilsALaDemande(outils, catalogue) {
  const rendus = outils.map((o) => (o.name !== 'proposer' ? o : {
    name: o.name, description: `${o.description} Lisez d'abord la forme des opérations par operations_lire.`, inputSchema: schemaAllegeDeProposer(o.inputSchema), executer: o.executer,
  }));
  // En mode Discuter, proposer n'est pas servi : la forme des opérations n'y sert à rien.
  if (rendus.some((o) => o.name === 'proposer')) rendus.push(outilOperationsLire(catalogue));
  Object.defineProperty(rendus, 'mode', { value: outils.mode });
  return rendus;
}
