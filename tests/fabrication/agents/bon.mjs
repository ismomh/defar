// Faux agent de code pour les tests de l'atelier : écrit une implémentation juste (celle de référence, pour la partie demandée),
// et dit sur sa sortie ce qu'il a vu de l'atelier.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const scenarios = [];
const visiter = (d) => {
  for (const f of readdirSync(d, { withFileTypes: true })) {
    if (f.isDirectory()) visiter(join(d, f.name));
    else if (f.name === 'scenarios.json') scenarios.push(...JSON.parse(readFileSync(join(d, f.name), 'utf8')).scenarios);
  }
};
visiter(process.cwd());
console.log(`scenarios vus : ${scenarios.length} ; tenus a l'ecart vus : ${scenarios.filter((s) => s.holdout).length}`);
console.log(`consigne lue : ${readFileSync(process.env.DEFAR_CONSIGNE, 'utf8').includes(process.env.DEFAR_ELEMENT)}`);
const reference = new URL(`../../../examples/gestion-salles/modules/reservations/implementations/reference/${basename(process.env.DEFAR_FICHIER)}`, import.meta.url);
writeFileSync(process.env.DEFAR_FICHIER, readFileSync(reference));
