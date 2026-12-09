// Registre des propositions d'un projet : chaque proposition (de l'assistant par le serveur MCP, ou
// saisie dans le studio) est enregistrée dans <projet>/.defar/propositions/<id>.json, pour que l'analyste
// la retrouve dans le studio et y décide. Le dossier .defar/ n'est pas une métadonnée du projet : l'espace
// de travail l'ignore, et il ne se versionne pas.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const FORMAT_PROPOSITION = 'defar-proposition/1';
export const STATUTS = ['en attente', 'acceptée', 'refusée', 'périmée'];

/** Empreinte du contenu des métadonnées d'un espace : deux espaces de même contenu ont la même. */
export function empreinteEspace(espace) {
  const h = createHash('sha256');
  for (const cle of [...espace.fichiers.keys()].sort()) h.update(cle).update('\0').update(JSON.stringify(espace.fichiers.get(cle))).update('\0');
  // Fichiers illisibles (espace ouvert avec `tolerant`, studio) : leur texte compte aussi, pour qu'une réparation
  // ou une nouvelle écriture change l'empreinte.
  for (const cle of [...(espace.illisibles?.keys() ?? [])].sort()) h.update('illisible\0').update(cle).update('\0').update(espace.illisibles.get(cle).texte).update('\0');
  return h.digest('hex');
}

const numero = (id) => Number(/^p(\d+)$/.exec(id)?.[1] ?? 0);

/** Registre sur le disque : lecture, création (identifiant p1, p2… sans collision) et mise à jour. */
export function ouvrirRegistre(dossierProjet) {
  const dossier = join(dossierProjet, '.defar', 'propositions');
  const chemin = (id) => {
    if (!/^p\d+$/.test(id ?? '')) return null;
    return join(dossier, `${id}.json`);
  };
  const ids = () => (existsSync(dossier) ? readdirSync(dossier).filter((f) => /^p\d+\.json$/.test(f)).map((f) => f.slice(0, -5)) : []);
  const lire = (id) => {
    const c = chemin(id);
    return c && existsSync(c) ? JSON.parse(readFileSync(c, 'utf8')) : null;
  };
  const ecrire = (p) => writeFileSync(chemin(p.id), `${JSON.stringify(p, null, 2)}\n`);
  return {
    dossier,
    lire,
    /** Toutes les propositions, la plus récente d'abord. */
    lister: () => ids().sort((a, b) => numero(b) - numero(a)).map(lire),
    /** Enregistre une nouvelle proposition sous le premier identifiant libre ; rend l'identifiant. */
    creer(contenu) {
      mkdirSync(dossier, { recursive: true });
      let n = Math.max(0, ...ids().map(numero)) + 1;
      for (;;) {
        const id = `p${n}`;
        try {
          writeFileSync(chemin(id), `${JSON.stringify({ format: FORMAT_PROPOSITION, id, ...contenu }, null, 2)}\n`, { flag: 'wx' });
          return id;
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
          n += 1; // un autre processus (assistant ou studio) a pris ce numéro entre-temps
        }
      }
    },
    mettreAJour(id, changements) {
      const p = lire(id);
      if (!p) return null;
      const nouvelle = { ...p, ...changements };
      ecrire(nouvelle);
      return nouvelle;
    },
  };
}
