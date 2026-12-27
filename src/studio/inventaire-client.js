// Inventaire mécanique du client du studio d'avant la refonte (docs/refonte-studio-defar.md, lot S0) : ce qu'il sait
// faire, lu dans son code. La table de parité (docs/design/refonte-studio/parite.json) doit citer chaque élément ;
// tests/refonte-parite.test.js échoue sinon. Module et table disparaissent avec l'ancien client (lot S10).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOMS_OPERATIONS } from '../edition.js';

const STUDIO = fileURLToPath(new URL('.', import.meta.url));
/** Opérations apportées par un type d'élément du catalogue, écrites « type.operation ». */
const OPERATION_DE_TYPE = /'((?:job|service)\.[a-zA-Z]+)'/g;
/** Opérations génériques : le client n'en envoie aucune, ces mots y nomment d'autres gestes. */
const GENERIQUES = ['ajouter', 'remplacer', 'supprimer'];

/**
 * { op, route, action, page, sorte } : listes triées. `op` : opérations typées qu'une surface envoie ; `route` :
 * adresses du serveur appelées ; `action` : gestes portés par un bouton ; `page` : vues de la route ; `sorte` : éléments
 * qui ont une adresse.
 */
export function inventaireDuClient() {
  const dossier = join(STUDIO, 'client');
  const source = readdirSync(dossier).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dossier, f), 'utf8')).join('\n').replace(/^\s*(?:\/\/|\*|\/\*\*).*$/gm, '');
  const tous = (motif, texte = source) => [...texte.matchAll(motif)].map((m) => m[1]);
  const trier = (liste) => [...new Set(liste)].sort();
  const cites = new Set(tous(/'([a-zA-Z]+)'/g));
  const etat = readFileSync(join(dossier, 'etat.js'), 'utf8');
  const objet = (nom) => tous(/: '([a-z]+)'/g, new RegExp(`const ${nom} = \\{([^}]*)\\}`).exec(etat)[1]);
  return {
    op: trier([...NOMS_OPERATIONS.filter((n) => cites.has(n) && !GENERIQUES.includes(n)), ...tous(OPERATION_DE_TYPE)]),
    route: trier(tous(/(\/(?:api|studio)\/[a-z/-]*[a-z])/g)),
    action: trier([...tous(/data-action="([a-z-]+)"/g), ...tous(/(?<![.\w])action(?: ===|:) '([a-z-]+)'/g), ...tous(/data-(?:membres|publication)="([a-z-]+)"/g)]),
    page: trier([...tous(/'([a-z]+)'/g, /VUES_MODELE = \[([^\]]*)\]/.exec(etat)[1]), ...objet('PAGES_SIMPLES'), ...objet('PAGES_WEB'), 'anomalies', 'revue']),
    sorte: trier(tous(/case '([a-zA-Z]+)':/g, readFileSync(join(STUDIO, 'adresses.js'), 'utf8').split('export function elementDeLAdresse')[0])),
  };
}
