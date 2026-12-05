#!/usr/bin/env bash
# Régénère les modèles résolus et jeux d'essai lus par les tests du socle et par les applications d'essai
# gestion-salles et suivi-achats, depuis les projets d'exemple du dépôt. À relancer quand l'exemple ou la résolution
# (src/resolution.js) change.
#
#   outils/modeles-de-test.sh
set -euo pipefail

CIBLE="$(cd "$(dirname "$0")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"

cd "$DEPOT"
node bin/resoudre.js examples/gestion-salles -c examples/catalogue -o "$CIBLE/socle/src/test/resources/defar/gestion-salles"
node bin/resoudre.js examples/gestion-salles -c examples/catalogue -o "$CIBLE/applications/gestion-salles/src/main/resources/defar"
node bin/resoudre.js examples/suivi-achats -c examples/catalogue -o "$CIBLE/applications/suivi-achats/src/main/resources/defar"
