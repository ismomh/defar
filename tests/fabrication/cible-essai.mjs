// Cible d'essai pour les tests de l'atelier : le moteur de référence servi en HTTP (comme une vraie
// cible : assemblage, construction, démarrage), avec une construction d'îlot seul qui refuse un fichier
// marqué « NE SE CONSTRUIT PAS » (à la manière d'une compilation qui échoue).
import { readFileSync } from 'node:fs';
import { cibleDeReference } from '../../src/fabrication/cibles.js';
import { ILOTS_INTEGRES } from '../../src/execution/workflow.js';

export default {
  ...cibleDeReference,
  nom: 'essai',
  description: 'Cible d\'essai des tests : le moteur de référence, avec une construction d\'îlot',
  ilotsIntegres: [...ILOTS_INTEGRES.keys()],
  async verifierIlot({ fichier }) {
    const source = readFileSync(fichier, 'utf8');
    const ligne = source.split('\n').findIndex((l) => l.includes('NE SE CONSTRUIT PAS'));
    return ligne < 0 ? { ok: true, sortie: '' } : { ok: false, sortie: `${fichier}:${ligne + 1}: erreur : symbole introuvable` };
  },
};
