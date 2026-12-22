// Tableaux exportés par le moteur de référence, que le socle doit rendre à l'identique (ExportsTest) :
// <sortie>/<projet>/exports.json, liste de { persona, chemin, requete, statut, corps }. Horloge et données du jeu d'essai,
// parties à implémenter absentes, comme dans les tests du socle.
//
//   node outils/exports-de-reference.mjs <dossier de sortie>
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { creerApi } from '../../../src/execution/api.js';
import { creerMoteur } from '../../../src/execution/moteur.js';
import { resoudreProjet } from '../../../src/resolution.js';
import { chargerProjet } from '../../../src/projet.js';
import { tableauxExportables } from '../../../src/tableaux-exportes.js';

const exemple = (nom) => fileURLToPath(new URL(`../../../examples/${nom}`, import.meta.url));
const [sortie] = process.argv.slice(2);

/** Filtres, recherches et tris joués en plus de l'écran nu, dont chaque phrase de la feuille « À propos ». */
const PLUS = {
  'suivi-achats': [
    { persona: 'fatou', ecran: 'achats:demande-list', requete: { q: 'papier' } },
    { persona: 'fatou', ecran: 'achats:demande-list', requete: { filter: { and: [{ '==': [{ var: 'statut' }, 'BROUILLON'] }, { '>=': [{ var: 'total' }, 1500.5] }] } } },
    { persona: 'fatou', ecran: 'achats:demande-list', requete: { filter: { or: [{ in: ['a', { var: 'objet' }] }, { '!=': [{ var: 'objet' }, null] }] }, sort: '-objet' } },
    { persona: 'fatou', ecran: 'achats:demande-list', requete: { filter: { '==': [{ var: 'inconnu' }, 1] } } },
    { persona: 'fatou', ecran: 'achats:demande-list', requete: { format: 'pdf' } },
    { persona: 'fatou', ecran: 'achats:demande-list', requete: { table: 'inconnu' } },
  ],
  conges: [
    { persona: 'khady', ecran: 'conges:tableau-absences', requete: { table: 'absences-par-service' } },
    { persona: 'khady', ecran: 'conges:tableau-absences', requete: { table: 'absences-par-service', q: 'x' } },
    { persona: 'khady', ecran: 'conges:tableau-absences', requete: { table: 'absences-par-service', sort: '-count' } },
    { persona: 'khady', ecran: 'conges:tableau-absences', requete: { filter: { and: [{ '>=': [{ var: 'dateDebut' }, '2027-01-01'] }, { in: [{ var: 'statut' }, ['APPROUVEE', 'REFUSEE']] }, { '==': [{ var: 'agent' }, 'inconnu'] }] } } },
  ],
  'epreuve-cloisonnement': [],
};

for (const [projet, plus] of Object.entries(PLUS)) {
  const { modele, essai, ressources } = resoudreProjet(await chargerProjet(exemple(projet), { catalogue: exemple('catalogue') }));
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appels = [];
  for (const persona of Object.keys(essai.personas)) {
    for (const [ecran, s] of Object.entries(modele.screens)) if (tableauxExportables(s.content).length) appels.push({ persona, ecran, requete: {} });
  }
  const resultats = [...appels, ...plus].map(({ persona, ecran, requete }) => {
    const texte = Object.fromEntries(Object.entries({ format: 'values', ...requete }).map(([cle, v]) => [cle, typeof v === 'string' ? v : JSON.stringify(v)]));
    const chemin = `/api/screens/${ecran.replace(':', '/')}/export`;
    const { status, corps } = api.traiter({ methode: 'GET', chemin, identifiant: persona, requete: texte });
    return { persona, chemin, requete: texte, statut: status, corps };
  });
  mkdirSync(`${sortie}/${projet}`, { recursive: true });
  writeFileSync(`${sortie}/${projet}/exports.json`, `${JSON.stringify(resultats, null, 1)}\n`);
  process.stdout.write(`${projet} : ${resultats.length} exports, ${resultats.filter((r) => r.statut === 200).length} rendus\n`);
}
