// Phrases du cloisonnement par structure (docs/conception-cloisonnement.md, section 9 « Comparaison et studio ») :
// portée d'un rôle, condition de rattachement, chemin de cloisonnement d'une entité, organisation d'un module.
// Partagées par la comparaison (src/comparaison.js) et la matrice des rôles du studio (src/studio/vues-droits.js),
// calculées à partir des métadonnées, jamais rédigées par l'IA.
import { existsSync, readFileSync } from 'node:fs';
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
export function texteCourtCondition(condition) {
  if (!condition || typeof condition !== 'object') return null;
  return `réservé à ${condition.structure}${condition.includeDescendants ? ' et en dessous' : ''}`;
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
