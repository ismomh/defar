#!/usr/bin/env bash
# Tests du socle dotnet-react : vecteurs de conformité (expressions et filtres, en mémoire et sur PostgreSQL),
# modèle résolu des trois applications de référence, schéma de base.
#
#   outils/tester.sh [arguments de dotnet test…]
#
# Sans DEFAR_TEST_PG, la grappe PostgreSQL locale des essais est démarrée (cibles/spring-react/outils/
# postgres-local.sh, port 55432) et désignée aux tests. Les modèles résolus sont produits par
# « node bin/resoudre.js » (Node 20 ou plus) pendant les tests, sauf si DEFAR_MODELES désigne un dossier qui
# les contient déjà (<application>/modele.json).
set -euo pipefail

ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPOT="$(cd "$ICI/../.." && pwd)"

if [ -z "${DEFAR_TEST_PG:-}" ]; then
  bash "$DEPOT/cibles/spring-react/outils/postgres-local.sh" demarrer >/dev/null
  export DEFAR_TEST_PG="Host=127.0.0.1;Port=${DEFAR_PG_PORT:-55432};Username=${DEFAR_PG_UTILISATEUR:-defar};Database=postgres"
fi

export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
exec dotnet test "$ICI/Defar.slnx" "$@"
