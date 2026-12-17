#!/usr/bin/env bash
# Construit et lance l'application d'essai gestion-salles (profil « essai ») sur http://127.0.0.1:18201.
# Demande la grappe PostgreSQL locale (outils/postgres-local.sh demarrer) ; la base defar_gestion_salles
# y est créée si besoin. Le schéma est refait et les données d'essai rechargées à chaque démarrage.
#
#   outils/essai-gestion-salles.sh            construit puis lance (au premier plan)
#   outils/essai-gestion-salles.sh --sans-construire
#
# Réglages (variables d'environnement) : DEFAR_ESSAI_PORT (18201), DEFAR_ESSAI_JDBC_URL, DEFAR_PG_BIN,
# DEFAR_PG_PORT (55432), DEFAR_PG_UTILISATEUR (defar).
set -euo pipefail

CIBLE="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${DEFAR_PG_BIN:-/usr/lib/postgresql/16/bin}"
PORT_PG="${DEFAR_PG_PORT:-55432}"
UTILISATEUR="${DEFAR_PG_UTILISATEUR:-defar}"
BASE="defar_gestion_salles"
APPLICATION="$CIBLE/applications/gestion-salles"

if [ -z "${DEFAR_ESSAI_JDBC_URL:-}" ]; then
  if ! "$BIN/psql" -h 127.0.0.1 -p "$PORT_PG" -U "$UTILISATEUR" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$BASE'" | grep -q 1; then
    "$BIN/createdb" -h 127.0.0.1 -p "$PORT_PG" -U "$UTILISATEUR" -E UTF8 --locale=C.UTF-8 -T template0 "$BASE"
    echo "Base $BASE créée."
  fi
fi

if [ "${1:-}" != "--sans-construire" ]; then
  mvn -q -f "$CIBLE/pom.xml" -pl applications/gestion-salles -am package -DskipTests
fi

exec java -jar "$APPLICATION/target/defar-essai-gestion-salles-0.1.0-SNAPSHOT.jar" --spring.profiles.active=essai
