#!/usr/bin/env bash
# Régénère les modèles résolus et jeux d'essai lus par les tests du socle et par les applications d'essai
# gestion-salles, suivi-achats et conges (et l'épreuve des primitives pour les tests du socle ; celle du cloisonnement est figée jusqu'à l'étape 5), depuis les projets d'exemple du dépôt. À relancer quand l'exemple ou la résolution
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
# Projet d'épreuve du cloisonnement (defar-modele/2, organization/1 : rôles réservés à une structure, écriture de
# l'organisation) : modèle de l'étape 3, figé jusqu'à l'étape 5. Depuis l'étape 4, le projet porte dataScope et
# scope (dataScope/1), que le socle refuse encore ; on ne le régénère donc pas d'ici là (docs/conception-cloisonnement.md,
# note « Étape 4 réalisée »). Rétablir à l'étape 5 :
# node bin/resoudre.js examples/epreuve-cloisonnement -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/epreuve-cloisonnement"
# Paramètres applicatifs (defar-modele/2, settings/1) : gestion-salles et neuf paramètres, avec l'OpenAPI et
# /api/meta/app du moteur de référence par persona (ParametresApplicatifsTest).
node "$CIBLE/outils/modele-parametres.mjs" "$CIBLE/socle/src/test/resources/defar/parametres"
node bin/resoudre.js examples/gestion-salles -c examples/catalogue -o "$CIBLE/applications/gestion-salles/src/main/resources/defar"
node bin/resoudre.js examples/suivi-achats -c examples/catalogue -o "$CIBLE/applications/suivi-achats/src/main/resources/defar"
node bin/resoudre.js examples/conges -c examples/catalogue -o "$CIBLE/applications/conges/src/main/resources/defar"
# Documents OpenAPI du moteur de référence (GET /api/openapi.json) par persona de gestion-salles :
# le socle doit rendre les mêmes (EcartsDuContratTest).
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
# Modèle des vecteurs d'agrégats (tests/vecteurs/agregats.json), rejoués par VecteursAgregatsTest.
node --input-type=module -e "
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { modeleDesVecteurs } from './tests/vecteurs/modele-agregats.js';
const sortie = process.argv[1];
mkdirSync(sortie, { recursive: true });
const doc = JSON.parse(readFileSync('tests/vecteurs/agregats.json', 'utf8'));
writeFileSync(sortie + '/modele.json', JSON.stringify(modeleDesVecteurs(doc), null, 2) + '\\n');
" "$CIBLE/socle/src/test/resources/defar/agregats"
