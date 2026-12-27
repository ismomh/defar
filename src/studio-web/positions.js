// « Reprendre où vous en étiez » : le dernier projet et la dernière page de chaque personne, notés par la page du projet
// (clients/studio/src/cadre/seance.ts) dans <donnees>/studio/positions/<personne>.json. Chacun ne lit que la sienne.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Refus } from './registre.js';

/** Ancre d'une page du studio, telle qu'elle peut revenir dans une adresse ; '' sinon. */
export const ancreSure = (v) => (typeof v === 'string' && /^#\/[\w%./?=&~:-]{0,500}$/.test(v) ? v : '');

export function creerPositions({ donnees }) {
  const dossier = join(donnees, 'studio', 'positions');
  mkdirSync(dossier, { recursive: true, mode: 0o700 });
  const fichier = (personne) => join(dossier, `${personne}.json`);
  return {
    lire(personne) { try { return existsSync(fichier(personne)) ? JSON.parse(readFileSync(fichier(personne), 'utf8')) : null; } catch { return null; } },
    noter(personne, projet, { ancre, ou }) {
      if (typeof ou !== 'string' || ou.length > 300) throw new Refus(400, 'page attendue');
      writeFileSync(`${fichier(personne)}.neuf`, JSON.stringify({ projet, ancre: ancreSure(ancre), ou: ou.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() }), { mode: 0o600 });
      renameSync(`${fichier(personne)}.neuf`, fichier(personne));
    },
    retirer(personne) { rmSync(fichier(personne), { force: true }); },
  };
}
