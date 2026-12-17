// Faux agent de code pour les tests de l'atelier : écrit l'implémentation de référence de examples/conges pour la partie demandée.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const reference = new URL(`../../../examples/conges/modules/conges/implementations/reference/${basename(process.env.DEFAR_FICHIER)}`, import.meta.url);
writeFileSync(process.env.DEFAR_FICHIER, readFileSync(reference));
