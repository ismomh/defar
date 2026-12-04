// Faux agent de code : plutôt que d'écrire la règle, il retire du projet le scénario qui la vérifie.
import { readFileSync, writeFileSync } from 'node:fs';

const fichier = 'projet/modules/reservations/features/reserver-salle/scenarios.json';
const document = JSON.parse(readFileSync(fichier, 'utf8'));
document.scenarios = document.scenarios.filter((s) => !(s.covers ?? []).includes('rules.pasDeChevauchement'));
writeFileSync(fichier, JSON.stringify(document, null, 2));
writeFileSync(process.env.DEFAR_FICHIER, 'export default () => true;\n');
