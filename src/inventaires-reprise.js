// Inventaire d'un fichier d'import d'essai lu avec la source d'une reprise qui le joue (docs/conception-reprise.md,
// section 13) : partagé par l'outil projet_fichiers de l'assistant, la fiche d'une reprise du studio et la comparaison.
// La source d'un fichier vient de l'étape import d'un scénario de son module qui le cite (file) ; sans elle,
// l'inventaire devine l'encodage et le séparateur d'un CSV pour l'affichage seul (src/tableur/inventaire.js).
import { inventaireDuFichier } from './tableur/inventaire.js';

/** Reprises qui jouent un fichier d'import d'essai (« modules/<m>/imports/<nom> ») : [{ module, reprise, definition }]. */
export function reprisesDuFichier(espace, rel) {
  const m = /^modules\/([^/]+)\/imports\/([^/]+)$/.exec(rel);
  if (!m) return [];
  const [, module, nom] = m;
  const imports = espace.fichiers.get(`modules/${module}/imports.json`)?.imports ?? {};
  const vues = new Set();
  const trouvees = [];
  for (const [f, doc] of espace.fichiers) {
    if (!f.startsWith(`modules/${module}/features/`) || !f.endsWith('/scenarios.json')) continue;
    for (const sc of doc?.scenarios ?? []) {
      for (const e of sc?.steps ?? []) {
        if (!e || e.file !== nom || typeof e.import !== 'string') continue;
        const [mod, rep] = e.import.includes(':') ? e.import.split(':') : [module, e.import];
        if (mod !== module || !imports[rep] || vues.has(rep)) continue;
        vues.add(rep);
        trouvees.push({ module, reprise: rep, definition: imports[rep] });
      }
    }
  }
  return trouvees;
}

const CACHE = new WeakMap(); // octets → Map(clé de source → inventaire)

/**
 * Inventaire d'un fichier d'import d'essai de l'espace, lu avec la source de la première reprise qui le joue (et la
 * ligne d'en-tête de sa seconde feuille), ou deviné. Rend { …inventaire, reprises: [noms] } ou null si le fichier
 * n'est pas une ressource de l'espace.
 */
export function inventaireDuFichierDImport(espace, rel, { reprise = null } = {}) {
  const r = espace.ressources?.get(rel);
  if (!r) return null;
  const jouees = reprisesDuFichier(espace, rel);
  // Une reprise nommée (fiche de la reprise) lit le fichier avec sa propre source, même si aucun scénario ne l'y joue.
  const def = reprise ? (espace.fichiers.get(`modules/${rel.split('/')[1]}/imports.json`)?.imports?.[reprise] ?? null) : (jouees[0]?.definition ?? null);
  const source = def?.source ?? null;
  const lignesDEnTete = def?.lines ? { [def.lines.sheet]: def.lines.headerRow ?? 1 } : {};
  const cle = JSON.stringify([source, lignesDEnTete]);
  let parSource = CACHE.get(r.octets);
  if (!parSource) { parSource = new Map(); CACHE.set(r.octets, parSource); }
  if (!parSource.has(cle)) parSource.set(cle, inventaireDuFichier(r.octets, { source, lignesDEnTete }));
  return { ...parSource.get(cle), reprises: jouees.map((x) => x.reprise) };
}
