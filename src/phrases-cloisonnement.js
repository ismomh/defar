// Phrases du cloisonnement par structure (docs/conception-cloisonnement.md, section 9 « Comparaison et studio ») :
// portée d'un rôle, condition de rattachement, chemin de cloisonnement d'une entité, organisation d'un module.
// Partagées par la comparaison (src/comparaison.js) et la matrice des rôles du studio (src/studio/vues-droits.js),
// calculées à partir des métadonnées, jamais rédigées par l'IA.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { guillemets, libelles } from './lieux.js';

/**
 * lire(fichier) d'un espace, avec repli sur le dossier du catalogue pour les fichiers d'un module qui n'est pas
 * dans l'espace (« modules/rh-socle/domain.json » → <catalogue>/rh-socle/domain.json) : un chemin de
 * cloisonnement traverse le plus souvent une entité du catalogue (demandeur.structure, vers rh-socle:Agent).
 */
export function lecteurAvecCatalogue(espace) {
  const cache = new Map();
  return (fichier) => {
    if (espace?.fichiers?.has(fichier)) return espace.fichiers.get(fichier);
    if (cache.has(fichier)) return cache.get(fichier);
    let doc;
    const m = /^modules\/([^/]+)\/(.+)$/.exec(fichier);
    if (m && espace?.catalogue) {
      const chemin = join(espace.catalogue, m[1], m[2]);
      try { doc = existsSync(chemin) ? JSON.parse(readFileSync(chemin, 'utf8')) : undefined; } catch { doc = undefined; }
    }
    cache.set(fichier, doc);
    return doc;
  };
}

/** Organisation du projet : { module, bloc } du premier module (local ou du catalogue) qui déclare organization, ou null. */
export function organisationDuProjet(lire) {
  const app = lire('app.json');
  const noms = [...(app?.modules?.local ?? []), ...(app?.modules?.catalog ?? []).map((c) => c?.name)].filter((n) => typeof n === 'string');
  for (const module of noms) {
    const bloc = lire(`modules/${module}/module.json`)?.organization;
    if (bloc && typeof bloc === 'object') return { module, bloc };
  }
  return null;
}

/** Libellé d'un code de niveau (énumération de l'attribut level de l'organisation), sinon le code. */
export function libelleNiveau(lire, code) {
  const org = organisationDuProjet(lire);
  if (!org?.bloc?.level || typeof org.bloc.entity !== 'string') return code;
  const L = libelles(lire);
  return L.valeur(org.module, org.bloc.entity, org.bloc.level, code);
}

/** Portée d'un rôle en clair, forme courte (colonne « Portée » du studio). Rôle sans portée : null. */
export function texteCourtPortee(scope, lire) {
  if (scope === undefined || scope === null) return null;
  if (scope === 'structure') return 'Sa structure';
  if (scope === 'descendants') return 'Sa structure et en dessous';
  if (scope === 'all') return 'Toutes les structures';
  if (typeof scope === 'object' && typeof scope.level === 'string') return `Tout son niveau ${guillemets(libelleNiveau(lire, scope.level))}`;
  return String(JSON.stringify(scope));
}

/** Portée d'un rôle en clair, complément de « voit les enregistrements cloisonnés de … ». */
export function textePortee(scope, lire) {
  if (scope === 'structure') return 'sa seule structure de rattachement';
  if (scope === 'descendants') return 'sa structure de rattachement et des structures qui en dépendent';
  if (scope === 'all') return 'toutes les structures, y compris les enregistrements sans structure';
  if (scope && typeof scope === 'object' && typeof scope.level === 'string') return `tout son niveau ${guillemets(libelleNiveau(lire, scope.level))}`;
  return guillemets(JSON.stringify(scope));
}

/** Ce que veut dire une portée { level } (détail d'un changement), ou null pour une autre portée. */
export function explicationNiveau(scope, lire) {
  if (!scope || typeof scope !== 'object' || typeof scope.level !== 'string') return null;
  return `Niveau ${guillemets(libelleNiveau(lire, scope.level))} : la structure de ce niveau à laquelle la personne est rattachée, ou la première au-dessus, et tout ce qui en dépend ; une personne rattachée au-dessus de ce niveau ne voit rien.`;
}

/** Condition de rattachement (for) en clair, forme courte : badge « réservé à … » du studio. Sans condition : null. */
export function texteCourtCondition(condition, libelleStructure = null) {
  if (!condition || typeof condition !== 'object') return null;
  // Avec les libellés du jeu d'essai (libellesDesStructures) : « réservé à « Site Nord » et en dessous » ; la clé
  // reste celle du modèle quand le jeu d'essai ne la connaît pas.
  const libelle = libelleStructure?.get?.(String(condition.structure));
  return `réservé à ${libelle ? guillemets(libelle) : condition.structure}${condition.includeDescendants ? ' et en dessous' : ''}`;
}

/**
 * Libellés des structures du jeu d'essai, par clé : Map<clé, libellé>, vide si le projet ne déclare pas
 * l'organisation. Lus sans exécuter le jeu d'essai, dans les lignes de l'entité de l'organisation : données de
 * trial.json, puis données livrées par le module qui déclare l'organisation (dossier data/ du catalogue ou du
 * projet). La clé est l'attribut `key` de l'entité, le libellé son attribut `display`.
 */
export function libellesDesStructures(espace) {
  const lire = lecteurAvecCatalogue(espace);
  const org = organisationDuProjet(lire);
  const entite = typeof org?.bloc?.entity === 'string' ? org.bloc.entity : null;
  if (!entite) return new Map();
  const def = lire(`modules/${org.module}/domain.json`)?.entities?.[entite] ?? {};
  const cle = typeof def.key === 'string' ? def.key : 'code';
  const affiche = typeof def.display === 'string' ? def.display : cle;
  const vise = (e) => e === `${org.module}:${entite}` || e === entite;
  const lignes = [];
  const ajouter = (bloc) => { if (bloc && vise(bloc.entity) && Array.isArray(bloc.rows)) lignes.push(...bloc.rows); };
  const dossier = espace?.catalogue ? join(espace.catalogue, org.module, 'data') : null;
  if (dossier && existsSync(dossier)) {
    for (const f of readdirSync(dossier).filter((x) => x.endsWith('.json')).sort()) {
      try { ajouter(JSON.parse(readFileSync(join(dossier, f), 'utf8'))); } catch { /* fichier illisible : ignoré */ }
    }
  }
  for (const [f, doc] of espace?.fichiers ?? []) if (/(^|\/)data\/[^/]+\.json$/.test(f)) ajouter(doc);
  for (const bloc of lire('trial.json')?.data ?? []) ajouter(bloc);
  const libelles = new Map();
  for (const x of lignes) if (x && x[cle] !== undefined && x[cle] !== null) libelles.set(String(x[cle]), String(x[affiche] ?? x[cle]));
  return libelles;
}

/** Condition de rattachement en clair, complément de « réservé aux personnes rattachées à … ». */
export function texteCondition(condition) {
  const cle = guillemets(String(condition?.structure));
  return condition?.includeDescendants
    ? `la structure ${cle} ou à une structure qui en dépend`
    : `la structure ${cle} même (sans les structures qui en dépendent)`;
}

/** Chemin de cloisonnement d'une entité en clair : « Demandeur › Structure » (libellés lus dans l'espace et le catalogue). */
export function texteChemin(lire, module, entite, chemin) {
  return guillemets(libelles(lire).membre(module, entite, chemin));
}
