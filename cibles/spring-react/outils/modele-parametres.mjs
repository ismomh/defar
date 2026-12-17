// Modèle de test du socle pour les paramètres applicatifs (docs/conception-parametres.md, étape 3) :
// gestion-salles et neuf paramètres (tests/projets/parametres.js, avecParametresDuSocle), résolu en
// defar-modele/2 (capacité settings/1) dans socle/src/test/resources/defar/parametres/ : modele.json,
// essai.json, et par persona le document OpenAPI et /api/meta/app du moteur de référence, que le socle doit
// rendre à l'identique (ParametresApplicatifsTest), et parite.json : une suite de requêtes sur la date bornée
// et le montant (refus format et range, bornes, filtre lié, réinitialisation, journal) avec la réponse du
// moteur de référence, que le socle rejoue dans le même ordre. Appelé par outils/modeles-de-test.sh.
//
//   node cibles/spring-react/outils/modele-parametres.mjs <dossier de sortie>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../../../src/projet.js';
import { verifierProjet } from '../../../src/validateur.js';
import { resoudreProjet } from '../../../src/resolution.js';
import { formaterAnomalies } from '../../../src/anomalies.js';
import { creerMoteur } from '../../../src/execution/moteur.js';
import { creerApi } from '../../../src/execution/api.js';
import { chargerImplementations } from '../../../src/execution/implementations.js';
import { avecParametresDuSocle } from '../../../tests/projets/parametres.js';
import { ecrireRessourcesDuTransport } from '../../../src/ressources.js';

const depot = fileURLToPath(new URL('../../..', import.meta.url));
const sortie = process.argv[2];
if (!sortie) {
  console.error('Usage : node cibles/spring-react/outils/modele-parametres.mjs <dossier de sortie>');
  process.exit(2);
}
const salles = await chargerProjet(join(depot, 'examples/gestion-salles'), { catalogue: join(depot, 'examples/catalogue') });
const projet = avecParametresDuSocle(salles);
const { valide, anomalies } = verifierProjet(projet);
if (!valide) {
  console.error(formaterAnomalies(anomalies));
  process.exit(1);
}
const { modele, essai, ressources } = resoudreProjet(projet);
const ecrire = (v) => `${JSON.stringify(v, null, 2)}\n`;
mkdirSync(join(sortie, 'openapi'), { recursive: true });
mkdirSync(join(sortie, 'meta'), { recursive: true });
writeFileSync(join(sortie, 'modele.json'), ecrire(modele));
writeFileSync(join(sortie, 'essai.json'), ecrire(essai));
// Ressources transportées (docs/modele-resolu.md, « Ressources ») : aucune tant que le jeu ne cite pas de fichier d'essai.
ecrireRessourcesDuTransport(join(sortie, 'ressources'), ressources);
const { implementations } = await chargerImplementations(projet, modele);
const moteur = creerMoteur(modele, { implementations, essai, ressources });
moteur.reinitialiser();
const api = creerApi(moteur);
for (const persona of Object.keys(api.traiter({ methode: 'GET', chemin: '/api/essai/personas' }).corps.personas)) {
  writeFileSync(join(sortie, 'openapi', `${persona}.json`), ecrire(api.traiter({ methode: 'GET', chemin: '/api/openapi.json', identifiant: persona }).corps));
  writeFileSync(join(sortie, 'meta', `${persona}.json`), ecrire(api.traiter({ methode: 'GET', chemin: '/api/meta/app', identifiant: persona }).corps));
}

// Parité : chaque requête est jouée dans l'ordre depuis la réinitialisation ; une liste n'est comparée que
// par les enregistrements affichés (_display), une réinitialisation réussie par son statut, le reste par la
// réponse entière.
const DATE = '/api/settings/reservations/ouverturePlanning';
const MONTANT = '/api/settings/reservations/tarifParticipant';
const PLANNING = { methode: 'GET', chemin: '/api/data/reservations/Reservation', requete: { filter: '{"rule":"reservations:reservationsPlanifiees"}' }, liste: true };
const requetes = [
  ...['2027-02-30', '2023-02-29', '2027-1-01', '2027-01-01T00:00:00Z', 20270101, null, '', true].map((value) => ({ methode: 'PUT', chemin: DATE, corps: { value } })),
  { methode: 'PUT', chemin: DATE, corps: { value: '2025-12-31' } },
  { methode: 'PUT', chemin: DATE, corps: { value: '2028-01-01' } },
  PLANNING,
  { methode: 'PUT', chemin: DATE, corps: { value: '2026-01-01', _version: 0 } },
  PLANNING,
  { methode: 'PUT', chemin: DATE, corps: { value: '2027-12-31', _version: 1 } },
  PLANNING,
  { methode: 'PUT', chemin: DATE, corps: { value: '2027-12-31' } },
  { methode: 'DELETE', chemin: DATE, corps: { _version: 1 } },
  { methode: 'DELETE', chemin: DATE, corps: { _version: 2 } },
  PLANNING,
  { methode: 'GET', chemin: `${DATE}/history` },
  ...['0.5', '2,5', true, null, -0.01, 500.01, 1000000.01, -0].map((value) => ({ methode: 'PUT', chemin: MONTANT, corps: { value } })),
  { methode: 'PUT', chemin: MONTANT, corps: { value: 1e-7 } },
  { methode: 'PUT', chemin: MONTANT, corps: { value: 1.0000001 } },
  { methode: 'PUT', chemin: MONTANT, corps: { value: 500 } },
  { methode: 'PUT', chemin: MONTANT, corps: { value: 0 } },
  { methode: 'PUT', chemin: MONTANT, corps: { value: 12.5 } },
  { methode: 'GET', chemin: `${MONTANT}/history` },
  { methode: 'GET', chemin: '/api/settings', persona: 'awa' },
  { methode: 'POST', chemin: '/api/essai/reinitialiser', persona: null, corps: { settings: { 'reservations:ouverturePlanning': '2028-01-01' } } },
  { methode: 'POST', chemin: '/api/essai/reinitialiser', persona: null, corps: { settings: { 'reservations:tarifParticipant': 'cher' } } },
  { methode: 'POST', chemin: '/api/essai/reinitialiser', persona: null, corps: { settings: { 'reservations:ouverturePlanning': '2027-06-30', 'reservations:tarifParticipant': 0.75 } } },
  { methode: 'GET', chemin: '/api/settings', persona: 'awa' },
  PLANNING,
];
moteur.reinitialiser();
const parite = requetes.map(({ methode, chemin, corps, requete, persona = 'fatou', liste }) => {
  const r = api.traiter({ methode, chemin, corps, requete, identifiant: persona ?? undefined });
  const attendu = { methode, chemin, persona, statut: r.status };
  if (corps !== undefined) attendu.corps = corps;
  if (requete) attendu.requete = requete;
  if (liste) attendu.affiches = r.corps.items.map((e) => e._display);
  else if (r.corps !== undefined && !(chemin === '/api/essai/reinitialiser' && r.status === 200)) attendu.reponse = r.corps;
  return attendu;
});
writeFileSync(join(sortie, 'parite.json'), ecrire(parite));
console.log(`Modèle de test des paramètres écrit dans ${sortie} (${Object.keys(modele.settings).length} paramètres, capacités ${modele.capabilities.join(', ')})`);
