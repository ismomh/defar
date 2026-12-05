#!/usr/bin/env bash
# Régénère les modèles résolus que lisent les tests du socle, depuis les projets d'exemple du dépôt.
# À relancer quand l'exemple ou la résolution (src/resolution.js) change.
#
#   outils/modeles-de-test.sh
set -euo pipefail

CIBLE="$(cd "$(dirname "$0")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"
RESSOURCES="$CIBLE/socle/src/test/resources/defar"

cd "$DEPOT"
node bin/resoudre.js examples/gestion-salles -c examples/catalogue -o "$RESSOURCES/gestion-salles"
