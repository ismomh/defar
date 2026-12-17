// Faux agent de code pour les tests de l'atelier : son premier essai ne se construit pas sur la cible ;
// relancé avec le compte rendu de la construction, il écrit l'implémentation juste (celle de référence).
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const consigne = readFileSync(0, 'utf8');
const reference = readFileSync(new URL(`../../../examples/gestion-salles/modules/reservations/implementations/reference/${basename(process.env.DEFAR_FICHIER)}`, import.meta.url), 'utf8');
if (consigne.includes('ne se construit pas sur la cible')) writeFileSync(process.env.DEFAR_FICHIER, reference);
else writeFileSync(process.env.DEFAR_FICHIER, `// NE SE CONSTRUIT PAS\n${reference}`);
