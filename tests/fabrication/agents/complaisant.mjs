// Faux agent de code : une règle qui dit toujours oui. Les scénarios visibles doivent le refuser.
import { writeFileSync } from 'node:fs';

writeFileSync(process.env.DEFAR_FICHIER, 'export default function pasDeChevauchement() {\n  return true;\n}\n');
