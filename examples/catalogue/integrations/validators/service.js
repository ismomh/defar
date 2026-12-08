// Vérification d'un élément « service » (module integrations), appelée par le validateur de defar
// après la validation contre schemas/service.schema.json (voir docs/types-elements.md dans defar).
// Le contrat est lu par ctx.lireFichier (fichier du module consommateur) ; s'il manque au contexte,
// seules les vérifications sans contrat sont faites.

import { analyserContrat, authDeclaree, memeAuth } from '../lib/contrat.js';

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** Nom du service : nom du fichier de l'élément, sans dossier ni .json. */
export function nomElement(fichier) {
  return String(fichier).split(/[\\/]/).pop().replace(/\.json$/, '');
}

const decrireAuth = (a) => (a.kind === 'apiKey' ? `apiKey (en-tête ${a.header})` : a.kind);

export default function verifierService(service, ctx) {
  const nom = nomElement(ctx.fichier);
  if (!KEBAB.test(nom)) {
    ctx.erreur('nom-d-element-invalide', [],
      `le nom du fichier « ${nom}.json » doit être en kebab-case (ex. sirh.json) : c'est le nom du service, qui donne ses variables de configuration`);
  }
  if (typeof ctx.lireFichier !== 'function') return {};

  let texte;
  try {
    texte = ctx.lireFichier(service.contract);
  } catch (e) {
    ctx.erreur('contrat-illisible', ['contract'], `contrat « ${service.contract} » illisible : ${e.message}`);
    return {};
  }
  const analyse = analyserContrat(texte);
  for (const p of analyse.problemes) {
    const signaler = p.gravite === 'avertissement' ? ctx.avertissement : ctx.erreur;
    signaler(p.code, ['contract'], `${service.contract} : ${p.message}`);
  }
  if (!analyse.contrat) return {};

  const declaree = authDeclaree(service.auth);
  if (!declaree && !analyse.auth && analyse.raisonAuth) {
    ctx.erreur('authentification-indeterminee', [],
      `l'authentification du service ne se déduit pas du contrat (${analyse.raisonAuth}) : la donner dans auth`);
  } else if (declaree && analyse.auth && !memeAuth(declaree, analyse.auth)) {
    ctx.avertissement('auth-incoherente', ['auth'],
      `auth vaut ${decrireAuth(declaree)} alors que le contrat demande ${decrireAuth(analyse.auth)}`);
  }
  return {};
}
