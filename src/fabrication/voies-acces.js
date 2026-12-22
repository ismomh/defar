// Matrice des voies d'accès (docs/matrice-acces.md, recommandation SEC-01) : table fermée des routes d'une application
// fabriquée, avec ce qui en décide l'accès et les familles de contrôles dérivés (rang 4) qui exercent son refus.
// tests/voies-acces.test.js compare la table aux routes de la référence et de spring-react, et au document : une route
// ajoutée sans sa ligne, donc sans contrôle nommé, fait échouer les tests.

/**
 * Voies : { methode, motif, acces, controles, si?, essai? }.
 *  - acces : « anonyme » (sans authentification), « connecte » (toute personne connectée, qui n'y lit que ce qui est à
 *    elle ou public), « droits » (rôles, portée et filtres de l'entité ou de l'élément visé) ;
 *  - controles : familles de src/fabrication/controles.js qui exercent la voie, refus compris (« anonyme » s'y ajoute
 *    d'office pour toute voie qui n'est pas anonyme : 401 sans authentification) ;
 *  - si : rubrique du modèle sans laquelle la voie n'est pas servie ; « delegation » : un circuit qui admet un remplaçant.
 */
export const VOIES = [
  { methode: 'GET', motif: 'meta/public', acces: 'anonyme', controles: ['anonyme'] },
  { methode: 'GET', motif: 'meta/assets/:empreinte', acces: 'anonyme', controles: ['anonyme'] },
  { methode: 'GET', motif: 'meta/session', acces: 'connecte', controles: ['portee'] },
  { methode: 'GET', motif: 'meta/app', acces: 'droits', controles: ['droits', 'portee', 'reference'] },
  { methode: 'GET', motif: 'openapi.json', acces: 'droits', controles: ['voies'] },
  { methode: 'GET', motif: 'data/:module/:entite', acces: 'droits', controles: ['droits', 'portee', 'reference'] },
  { methode: 'POST', motif: 'data/:module/:entite', acces: 'droits', controles: ['droits', 'portee', 'validation'] },
  { methode: 'GET', motif: 'data/:module/:entite/aggregate', acces: 'droits', controles: ['agregats', 'portee', 'reference'] },
  { methode: 'GET', motif: 'data/:module/:entite/defaults', acces: 'droits', controles: ['droits'] },
  { methode: 'POST', motif: 'data/:module/:entite/validate', acces: 'droits', controles: ['cloisonnement', 'portee'] },
  { methode: 'GET', motif: 'data/:module/:entite/:id', acces: 'droits', controles: ['cloisonnement', 'portee'] },
  { methode: 'PATCH', motif: 'data/:module/:entite/:id', acces: 'droits', controles: ['cloisonnement', 'portee'] },
  { methode: 'DELETE', motif: 'data/:module/:entite/:id', acces: 'droits', controles: ['cloisonnement'] },
  { methode: 'POST', motif: 'data/:module/:entite/:id/transitions/:transition', acces: 'droits', controles: ['transitions', 'cloisonnement', 'portee', 'exclusions'] },
  { methode: 'POST', motif: 'data/:module/:entite/:id/transitions/:transition/validate', acces: 'droits', controles: ['cloisonnement'] },
  { methode: 'GET', motif: 'data/:module/:entite/:id/_history', acces: 'droits', controles: ['historique'] },
  { methode: 'GET', motif: 'data/:module/:entite/:id/_changes', acces: 'droits', controles: ['journal'] },
  { methode: 'GET', motif: 'data/:module/:entite/_changes', acces: 'droits', controles: ['journal'] },
  { methode: 'GET', motif: 'data/:module/:entite/:id/_documents/:nom', acces: 'droits', controles: ['documents'] },
  { methode: 'GET', motif: 'data/:module/:entite/:id/:relation', acces: 'droits', controles: ['cloisonnement'] },
  { methode: 'POST', motif: 'screens/:module/:ecran/validate', acces: 'droits', controles: ['assistants'] },
  { methode: 'POST', motif: 'screens/:module/:ecran/conditions', acces: 'droits', controles: ['voies', 'cloisonnement', 'portee'] },
  { methode: 'GET', motif: 'screens/:module/:ecran/export', acces: 'droits', controles: ['exports'] },
  { methode: 'GET', motif: 'tasks', acces: 'connecte', controles: ['personnel', 'exclusions', 'reference'] },
  { methode: 'GET', motif: 'tasks/count', acces: 'connecte', controles: ['personnel'] },
  { methode: 'GET', motif: 'notifications', acces: 'connecte', controles: ['personnel'] },
  { methode: 'GET', motif: 'notifications/count', acces: 'connecte', controles: ['personnel'] },
  { methode: 'GET', motif: 'notifications/:id', acces: 'connecte', controles: ['personnel', 'courriels'] },
  { methode: 'POST', motif: 'notifications/:id/read', acces: 'connecte', controles: ['personnel'] },
  { methode: 'POST', motif: 'files', acces: 'connecte', controles: ['fichiers'] },
  { methode: 'GET', motif: 'files/:id', acces: 'droits', controles: ['fichiers', 'documents'] },
  { methode: 'GET', motif: 'documents/verification/:code', acces: 'connecte', controles: ['documents'], si: 'documents' },
  { methode: 'GET', motif: 'settings', acces: 'connecte', controles: ['parametres-applicatifs'], si: 'settings' },
  { methode: 'PUT', motif: 'settings/:module/:nom', acces: 'droits', controles: ['parametres-applicatifs'], si: 'settings' },
  { methode: 'DELETE', motif: 'settings/:module/:nom', acces: 'droits', controles: ['parametres-applicatifs'], si: 'settings' },
  { methode: 'GET', motif: 'settings/:module/:nom/history', acces: 'droits', controles: ['parametres-applicatifs'], si: 'settings' },
  { methode: 'GET', motif: 'imports', acces: 'droits', controles: ['reprise'], si: 'imports' },
  { methode: 'POST', motif: 'imports/:module/:nom/check', acces: 'droits', controles: ['reprise'], si: 'imports' },
  { methode: 'GET', motif: 'imports/:module/:nom/runs', acces: 'droits', controles: ['reprise'], si: 'imports' },
  { methode: 'GET', motif: 'imports/:module/:nom/runs/:id', acces: 'droits', controles: ['reprise'], si: 'imports' },
  { methode: 'POST', motif: 'imports/:module/:nom/runs/:id/apply', acces: 'droits', controles: ['reprise'], si: 'imports' },
  { methode: 'GET', motif: 'imports/:module/:nom/runs/:id/report', acces: 'droits', controles: ['reprise'], si: 'imports' },
  { methode: 'GET', motif: 'replacements', acces: 'connecte', controles: ['remplacements'], si: 'delegation' },
  { methode: 'POST', motif: 'replacements', acces: 'connecte', controles: ['remplacements'], si: 'delegation' },
  { methode: 'GET', motif: 'replacements/candidates', acces: 'connecte', controles: ['remplacements'], si: 'delegation' },
  { methode: 'POST', motif: 'replacements/:id/stop', acces: 'connecte', controles: ['remplacements'], si: 'delegation' },
  { methode: '*', motif: 'services/:module/:api', acces: 'droits', controles: ['voies', 'portee'] },
  { methode: '*', motif: 'services/:module/:api/:id', acces: 'droits', controles: ['voies'] },
  { methode: '*', motif: 'external/:version/:module/:api', acces: 'droits', controles: ['voies'] },
  { methode: '*', motif: 'external/:version/:module/:api/:id', acces: 'droits', controles: ['voies'] },
];

/** La voie est-elle servie pour ce modèle (rubrique si présente et non vide) ? */
export const voieServie = (voie, modele) => (voie.si === 'delegation'
  ? (modele.workflows ?? []).some((w) => Object.values(w.approvals ?? {}).some((c) => c.delegation))
  : !voie.si || Object.keys(modele[voie.si] ?? {}).length > 0);
