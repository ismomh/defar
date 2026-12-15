// Trace des renommages d'un projet, pour les migrations de la base de production.
//
// Le renommage est une opération tracée de l'outillage (docs/edition.md) : chaque proposition acceptée garde ses
// opérations dans <projet>/.defar/propositions/<id>.json. Une cible qui migre une base d'une version du modèle à
// la suivante a besoin de savoir qu'une entité ou un attribut a été renommé, pour renommer la table ou la colonne
// (données gardées) au lieu de la supprimer et d'en créer une vide. Ce module recueille ces renommages, dans l'ordre
// où ils ont été faits, au format « defar-renommages/1 » que lisent les cibles (spring-react : OutilMigrations
// --renommages). Le modèle résolu (defar-modele/1) n'en dit rien : il décrit un état, pas un historique.
//
// Retenu : les lignes « renommer » (genres entite, membre, parametre : la valeur en service d'un paramètre
// applicatif, docs/conception-parametres.md, section 12 ; et document : la marque des documents déjà figés,
// docs/conception-documents.md, décision 20 ; et reprise : le nom qualifié des lots et de leurs lignes au journal des
// reprises, docs/conception-reprise.md, section 13 ; les rôles et règles ne touchent pas la base) des
// propositions acceptées, sauf celles d'un brouillon abandonné ou encore ouvert (le projet ne les a pas). La cible
// rapporte la trace au modèle de la version précédente et écarte ce qui ne s'y applique pas sans ambiguïté.
import { readFileSync } from 'node:fs';
import { ouvrirRegistre } from '../assistant/propositions.js';

export const FORMAT_RENOMMAGES = 'defar-renommages/1';
const GENRES = new Set(['entite', 'membre', 'parametre', 'document', 'reprise']);
const numero = (id) => Number(/^p(\d+)$/.exec(id ?? '')?.[1] ?? 0);

/**
 * Renommages d'entités, de membres, de paramètres applicatifs, de documents et de reprises faits sur le projet par l'outillage (propositions
 * acceptées), dans l'ordre.
 * @returns {{ format: string, renommages: { genre, module, entite?, ancien, nouveau, source, date }[] }}
 */
export function renommagesDuProjet(dossierProjet) {
  const lignes = [];
  for (const p of ouvrirRegistre(dossierProjet).lister()) {
    if (p?.statut !== 'acceptée' || !p.decision || !Array.isArray(p.operations)) continue;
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
  return { format: FORMAT_RENOMMAGES, renommages: lignes.map(({ ordre, ...l }) => l) };
}

/** Lit un fichier de trace (format defar-renommages/1) ; erreur claire sinon. */
export function lireRenommages(fichier) {
  const trace = JSON.parse(readFileSync(fichier, 'utf8'));
  if (trace?.format !== FORMAT_RENOMMAGES || !Array.isArray(trace.renommages)) {
    throw new Error(`${fichier} : trace des renommages attendue ({ "format": "${FORMAT_RENOMMAGES}", "renommages": [...] })`);
  }
  for (const r of trace.renommages) {
    if (!GENRES.has(r?.genre) && !['role', 'regle'].includes(r?.genre)) throw new Error(`${fichier} : genre de renommage inconnu : ${JSON.stringify(r)}`);
    if (!r.module || !r.ancien || !r.nouveau || (r.genre === 'membre' && !r.entite)) {
      throw new Error(`${fichier} : renommage incomplet (module, ancien, nouveau, et entite pour un membre) : ${JSON.stringify(r)}`);
    }
  }
  return trace;
}

/** Trace du projet, suivie de celle d'un fichier donné (facultatif). */
export function traceDesRenommages(dossierProjet, fichier = null) {
  const duProjet = renommagesDuProjet(dossierProjet);
  if (!fichier) return duProjet;
  const lue = lireRenommages(fichier);
  return { format: FORMAT_RENOMMAGES, renommages: [...duProjet.renommages, ...lue.renommages.map((r, i) => ({ source: `${fichier}, ligne ${i + 1}`, ...r }))] };
}
