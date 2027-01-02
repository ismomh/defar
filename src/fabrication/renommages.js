// Trace des renommages d'un projet, pour les migrations de la base de production.
//
// Le renommage est une opération tracée de l'outillage (docs/edition.md) : elle ajoute une ligne à renames.json, à la
// racine du projet (schemas/renames.schema.json ; docs/conception-mise-a-jour.md, M2). Une cible qui migre une base
// d'une version du modèle à la suivante a besoin de savoir qu'une entité ou un attribut a été renommé, pour renommer la
// table ou la colonne (données gardées) au lieu de la supprimer et d'en créer une vide. Ce module rend ces renommages,
// dans l'ordre où ils ont été faits, au format « defar-renommages/1 » que lisent les cibles (spring-react :
// OutilMigrations --renommages). Le modèle résolu (defar-modele/1) n'en dit rien : il décrit un état, pas un historique.
//
// Retenu : les genres entite, membre, parametre (la valeur en service d'un paramètre applicatif,
// docs/conception-parametres.md, section 12), document (la marque des documents déjà figés,
// docs/conception-documents.md, décision 20), reprise (les lots déjà appliqués), action (l'historique la nomme) et code (les valeurs d'une liste,
// états compris), transition, circuit et etape (les circuits enregistrés et l'historique), fonctionnalite (l'identifiant du cycle de vie
// gardé avec un circuit, celui d'un minuteur) ; les rôles et règles ne touchent pas la base. La cible rapporte la trace
// au modèle de la version précédente et écarte ce qui ne s'y applique pas sans ambiguïté.
//
// Avant renames.json, la trace n'était que dans les propositions acceptées (<projet>/.defar/propositions/, que Git
// ignore). Celles qui datent d'alors (décision sans `renommagesConsignes`) sont encore lues, avant le fichier.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ouvrirRegistre } from '../assistant/propositions.js';

export const FORMAT_RENOMMAGES = 'defar-renommages/1';
const GENRES = new Set(['entite', 'membre', 'parametre', 'document', 'reprise', 'action', 'code', 'transition', 'circuit', 'etape', 'fonctionnalite']);
const GENRE_DE = { entity: 'entite', member: 'membre', setting: 'parametre', document: 'document', import: 'reprise', action: 'action', code: 'code', transition: 'transition', circuit: 'circuit', step: 'etape', feature: 'fonctionnalite' };
const AVEC_ENTITE = new Set(['membre', 'transition', 'circuit', 'etape']);
const numero = (id) => Number(/^p(\d+)$/.exec(id ?? '')?.[1] ?? 0);

/**
 * Renommages d'entités, de membres, de paramètres applicatifs et de documents faits sur le projet par l'outillage, dans
 * l'ordre : propositions d'avant renames.json, puis renames.json, lu dans `copie` pour un brouillon ouvert ; suivis de
 * ceux des modules du catalogue dont se sert `modele` (résolu), quand `catalogue` et `modele` sont donnés.
 * @returns {{ format: string, renommages: { genre, module, entite?, ancien, nouveau, source, date? }[] }}
 */
export function renommagesDuProjet(dossierProjet, { copie = dossierProjet, catalogue, modele } = {}) {
  return { format: FORMAT_RENOMMAGES, renommages: [
    ...renommagesDesPropositions(dossierProjet), ...lignesDe(join(copie, 'renames.json')), ...renommagesDuCatalogue(catalogue, modele),
  ] };
}

function lignesDe(fichier, origine = '') {
  const consignes = existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')).renames ?? [] : [];
  return consignes.map((r, i) => ({
    genre: GENRE_DE[r.kind], module: r.module, ...(r.entity ? { entite: r.entity } : {}), ...(r.enum ? { enumeration: r.enum } : {}), ...(r.circuit ? { circuit: r.circuit } : {}), ancien: r.from, nouveau: r.to,
    source: `${origine}renames.json, ligne ${i + 1}`,
  }));
}

/**
 * Renommages que tracent les modules du catalogue dont le modèle se sert, dans leur propre renames.json. Une
 * application monte d'un coup de plusieurs versions d'un module : le fichier les garde donc tous, et chaque version
 * livrée archive ceux qu'elle connaissait déjà.
 */
function renommagesDuCatalogue(catalogue, modele) {
  if (!catalogue) return [];
  return Object.entries(modele?.modules ?? {}).filter(([, m]) => m.origin !== 'local')
    .flatMap(([nom]) => lignesDe(join(catalogue, nom, 'renames.json'), `catalogue, ${nom}/`));
}

/** Renommages des propositions acceptées avant que l'opération renommer n'écrive renames.json. */
function renommagesDesPropositions(dossierProjet) {
  const lignes = [];
  for (const p of ouvrirRegistre(dossierProjet).lister()) {
    if (p?.statut !== 'acceptée' || !p.decision || p.decision.renommagesConsignes || !Array.isArray(p.operations)) continue;
    if (p.publication?.statut === 'abandonné') continue;
    if (p.decision.cible === 'brouillon' && p.publication?.statut !== 'publié') continue;
    const indices = Array.isArray(p.decision.indices) ? p.decision.indices : p.operations.map((_, i) => i);
    for (const i of indices) {
      const op = p.operations[i];
      if (op?.op !== 'renommer' || !GENRES.has(op.genre)) continue;
      lignes.push({
        genre: op.genre, module: op.module, ...(op.genre === 'membre' ? { entite: op.entite } : {}), ancien: op.ancien, nouveau: op.nouveau,
        source: `proposition ${p.id}, ligne ${i + 1}`, date: p.decision.date ?? null, ordre: [numero(p.id), i],
      });
    }
  }
  lignes.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.ordre[0] - b.ordre[0] || a.ordre[1] - b.ordre[1]);
  return lignes.map(({ ordre, ...l }) => l);
}

/** Lit un fichier de trace (format defar-renommages/1) ; erreur claire sinon. */
export function lireRenommages(fichier) {
  const trace = JSON.parse(readFileSync(fichier, 'utf8'));
  if (trace?.format !== FORMAT_RENOMMAGES || !Array.isArray(trace.renommages)) {
    throw new Error(`${fichier} : trace des renommages attendue ({ "format": "${FORMAT_RENOMMAGES}", "renommages": [...] })`);
  }
  for (const r of trace.renommages) {
    if (!GENRES.has(r?.genre) && !['role', 'regle'].includes(r?.genre)) throw new Error(`${fichier} : genre de renommage inconnu : ${JSON.stringify(r)}`);
    if (!r.module || !r.ancien || !r.nouveau || (AVEC_ENTITE.has(r.genre) && !r.entite) || (r.genre === 'code' && !r.enumeration) || (r.genre === 'etape' && !r.circuit)) {
      throw new Error(`${fichier} : renommage incomplet (module, ancien, nouveau ; entite pour un membre, une transition, un circuit ou une étape, enumeration pour un code, circuit pour une étape) : ${JSON.stringify(r)}`);
    }
  }
  return trace;
}

/** Trace du projet (options de renommagesDuProjet), suivie de celle d'un fichier donné (facultatif). */
export function traceDesRenommages(dossierProjet, fichier = null, options = {}) {
  const duProjet = renommagesDuProjet(dossierProjet, options);
  if (!fichier) return duProjet;
  const lue = lireRenommages(fichier);
  return { format: FORMAT_RENOMMAGES, renommages: [...duProjet.renommages, ...lue.renommages.map((r, i) => ({ source: `${fichier}, ligne ${i + 1}`, ...r }))] };
}
