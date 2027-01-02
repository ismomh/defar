#!/usr/bin/env bash
# Régénère les modèles résolus et jeux d'essai lus par les tests du socle et par les applications d'essai
# gestion-salles, suivi-achats et conges (et les épreuves des primitives, du cloisonnement, des documents et de la reprise pour les tests du socle), depuis les projets d'exemple du dépôt. À relancer quand l'exemple ou la résolution
# (src/resolution.js) change.
#
#   outils/modeles-de-test.sh
set -euo pipefail

CIBLE="$(cd "$(dirname "$0")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"

cd "$DEPOT"
node bin/resoudre.js examples/gestion-salles -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/gestion-salles"
node bin/resoudre.js examples/suivi-achats -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/suivi-achats"
node bin/resoudre.js examples/conges -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/conges"
# Application d'épreuve des primitives (defar-modele/2 : minuteurs, appels sortants, transitions système).
node bin/resoudre.js examples/epreuve-primitives -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/epreuve-primitives"
# Projet d'épreuve du cloisonnement (defar-modele/2, organization/1 et dataScope/1 : rôles réservés à une structure,
# écriture de l'organisation, portées des rôles sur les entités cloisonnées ; docs/conception-cloisonnement.md).
node bin/resoudre.js examples/epreuve-cloisonnement -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/epreuve-cloisonnement"
# Projet d'épreuve des documents (defar-modele/2, documents/1 : document à la demande et figé, spécimens de signature,
# code de vérification ; docs/conception-documents.md), avec ses ressources (gabarit, fichiers d'essai).
node bin/resoudre.js examples/epreuve-documents -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/epreuve-documents"
# Projet d'épreuve de la reprise de données (defar-modele/2, import/1 : lots CSV et xlsx, contrôle à blanc et
# application, marque _import et historique ; docs/conception-reprise.md), avec ses fichiers d'import d'essai.
node bin/resoudre.js examples/epreuve-reprise -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/epreuve-reprise"
# … et, par persona, le document OpenAPI et /api/meta/session du moteur de référence, que le socle doit rendre à
# l'identique (RepriseALEssaiTest : routes /api/imports, schémas des lots, marque _import, imports: true).
node --input-type=module -e "
import { mkdirSync, writeFileSync } from 'node:fs';
import { demarrer } from './src/execution/demarrage.js';
const sortie = process.argv[1];
mkdirSync(sortie + '/openapi', { recursive: true });
mkdirSync(sortie + '/session', { recursive: true });
const { api } = await demarrer('examples/epreuve-reprise', { catalogue: 'examples/catalogue' });
for (const persona of Object.keys(api.traiter({ methode: 'GET', chemin: '/api/essai/personas' }).corps.personas)) {
  for (const [dossier, chemin] of [['openapi', '/api/openapi.json'], ['session', '/api/meta/session']]) {
    writeFileSync(sortie + '/' + dossier + '/' + persona + '.json', JSON.stringify(api.traiter({ methode: 'GET', chemin, identifiant: persona }).corps, null, 2) + '\\n');
  }
}
" "$CIBLE/socle/src/test/resources/defar/epreuve-reprise"
# Projet d'épreuve des règles qui lisent d'autres enregistrements (defar-modele/2, expressions/2 ; MesuresALEssaiTest).
node bin/resoudre.js examples/epreuve-regles -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/epreuve-regles"
# Références séquentielles : numéro attribué à la création (epreuve-documents sans assign) et enfant de composition
# numéroté (epreuve-cloisonnement, LigneMateriel.code), comme tests/numerotation.test.js (NumerotationALEssaiTest).
node "$CIBLE/outils/modeles-numerotation.mjs" "$CIBLE/socle/src/test/resources/defar"
# Actions métier en phrases (defar-modele/2, actions/1) : budget engagé avec l'approbation (ActionsSimultaneesTest), et
# suites d'étapes avec les réponses du moteur de référence (ActionsALEssaiTest).
node "$CIBLE/outils/modeles-actions.mjs" "$CIBLE/socle/src/test/resources/defar"
# Paramètres applicatifs (defar-modele/2, settings/1) : gestion-salles et neuf paramètres, avec l'OpenAPI et
# /api/meta/app du moteur de référence par persona (ParametresApplicatifsTest).
node "$CIBLE/outils/modele-parametres.mjs" "$CIBLE/socle/src/test/resources/defar/parametres"
node bin/resoudre.js examples/gestion-salles -c examples/catalogue -o "$CIBLE/applications/gestion-salles/src/main/resources/defar"
node bin/resoudre.js examples/suivi-achats -c examples/catalogue -o "$CIBLE/applications/suivi-achats/src/main/resources/defar"
node bin/resoudre.js examples/conges -c examples/catalogue -o "$CIBLE/applications/conges/src/main/resources/defar"
# Documents OpenAPI du moteur de référence (GET /api/openapi.json) par persona de gestion-salles :
# le socle doit rendre les mêmes (EcartsDuContratTest), route …/{id}/_history et schéma EntreeHistorique compris
# (historique des actes, chantier 18).
node --input-type=module -e "
import { mkdirSync, writeFileSync } from 'node:fs';
import { demarrer } from './src/execution/demarrage.js';
const sortie = process.argv[1];
mkdirSync(sortie, { recursive: true });
const { api } = await demarrer('examples/gestion-salles', { catalogue: 'examples/catalogue' });
for (const persona of Object.keys(api.traiter({ methode: 'GET', chemin: '/api/essai/personas' }).corps.personas)) {
  const doc = api.traiter({ methode: 'GET', chemin: '/api/openapi.json', identifiant: persona }).corps;
  writeFileSync(sortie + '/' + persona + '.json', JSON.stringify(doc, null, 2) + '\n');
}
" "$CIBLE/socle/src/test/resources/defar/gestion-salles/openapi"
# Tableaux exportés par le moteur de référence (GET /api/screens/{module}/{écran}/export?format=values), un document par
# projet : chaque écran pour chaque persona, et le refus quand il y en a un. Le socle doit rendre les mêmes (ExportsTest).
node "$CIBLE/outils/exports-de-reference.mjs" "$CIBLE/socle/src/test/resources/defar"
# Délais par étape calculés par le moteur de référence après les mêmes actes (DelaisParEtapeTest).
node "$CIBLE/outils/delais-de-reference.mjs" "$CIBLE/socle/src/test/resources/defar"
# Modèle des vecteurs d'agrégats (tests/vecteurs/agregats.json), rejoués par VecteursAgregatsTest.
node --input-type=module -e "
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { modeleDesVecteurs } from './tests/vecteurs/modele-agregats.js';
const sortie = process.argv[1];
mkdirSync(sortie, { recursive: true });
const doc = JSON.parse(readFileSync('tests/vecteurs/agregats.json', 'utf8'));
writeFileSync(sortie + '/modele.json', JSON.stringify(modeleDesVecteurs(doc), null, 2) + '\\n');
" "$CIBLE/socle/src/test/resources/defar/agregats"
# Modèles des vecteurs de documents (tests/vecteurs/documents.json), un par vecteur, rejoués par VecteursDocumentsTest :
# même modèle résolu que le test du moteur de référence (tests/vecteurs/modele-documents.js).
node --input-type=module -e "
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fichiersDesVecteurs, modeleDuVecteur } from './tests/vecteurs/modele-documents.js';
const sortie = process.argv[1];
mkdirSync(sortie, { recursive: true });
const doc = JSON.parse(readFileSync('tests/vecteurs/documents.json', 'utf8'));
const fichiers = fichiersDesVecteurs(doc, 'tests/vecteurs');
doc.vecteurs.forEach((v, i) => writeFileSync(sortie + '/' + String(i + 1).padStart(2, '0') + '.json', JSON.stringify(modeleDuVecteur(doc, v, fichiers), null, 2) + '\\n'));
" "$CIBLE/socle/src/test/resources/defar/documents"
