// Catalogue de test qui garde rh-socle 1.4.2, la version d'avant le bloc organization
// (docs/conception-cloisonnement.md, section 14) : tests/projets/catalogue-sans-organisation/rh-socle est la
// copie de examples/catalogue/rh-socle en 1.4.2, sans ses parties à implémenter des cibles (la référence
// garde les siennes). Les autres modules du catalogue d'exemple ne sont pas recopiés : catalogueSansOrganisation
// compose, dans un dossier temporaire, le catalogue d'exemple où rh-socle est remplacé par cette version.
// Sert à cloisonnement-sans-organisation (aucun module du projet ne porte organization) et à vérifier qu'un
// projet garde, avec l'ancienne version, le modèle résolu d'avant le chantier.
import { cpSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('../..', import.meta.url));
export const RH_SOCLE_SANS_ORGANISATION = join(racine, 'tests/projets/catalogue-sans-organisation/rh-socle');

/** Dossier d'un catalogue complet (modules de examples/catalogue) où rh-socle est en 1.4.2, sans organization. */
export function catalogueSansOrganisation() {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-catalogue-sans-organisation-'));
  const exemple = join(racine, 'examples/catalogue');
  for (const nom of readdirSync(exemple)) {
    if (nom !== 'rh-socle') cpSync(join(exemple, nom), join(dossier, nom), { recursive: true });
  }
  cpSync(RH_SOCLE_SANS_ORGANISATION, join(dossier, 'rh-socle'), { recursive: true });
  return dossier;
}
