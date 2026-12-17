// Traducteur du type « service » (module integrations) : un élément devient un service, primitive du
// noyau (schemas/primitives.schema.json de defar, $defs/service) : contrat normalisé (sans $ref,
// réponse retenue = plus petit code 2xx), authentification (élément, sinon contrat), délai et reprises.
// Fonction pure et synchrone : le contrat est lu par ctx.lireFichier ; config et origin sont ajoutés
// par la résolution. Un contrat refusé par le validateur fait échouer la traduction.

import { analyserContrat, authDeclaree } from '../lib/contrat.js';

export default function traduireService(service, ctx) {
  const analyse = analyserContrat(ctx.lireFichier(service.contract));
  const bloquant = analyse.problemes.find((p) => p.gravite === 'erreur');
  if (bloquant) throw new Error(`${service.contract} : ${bloquant.message}`);

  let auth = authDeclaree(service.auth) ?? analyse.auth;
  if (!auth) throw new Error(`authentification indéterminée : ${analyse.raisonAuth}`);
  // L'URL de jeton du contrat reste la valeur par défaut d'un oauth2ClientCredentials déclaré.
  if (auth.kind === 'oauth2ClientCredentials' && !auth.tokenUrl && analyse.auth?.tokenUrl) auth = { ...auth, tokenUrl: analyse.auth.tokenUrl };

  const nom = ctx.id.split('/').pop();
  const id = `${ctx.module}:${nom}`;
  return {
    services: {
      [id]: {
        id,
        module: ctx.module,
        feature: ctx.feature,
        label: service.label,
        ...(service.description === undefined ? {} : { description: service.description }),
        auth,
        timeout: service.timeout ?? 'PT10S',
        retries: service.retries ?? 5,
        operations: analyse.operations,
      },
    },
  };
}
