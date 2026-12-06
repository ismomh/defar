#!/usr/bin/env bash
# Lance l'application d'essai gestion-salles sur le socle dotnet-react (environnement « Essai ») sur
# http://127.0.0.1:18301 : résout le modèle (node bin/resoudre.js), démarre la grappe PostgreSQL locale
# (cibles/spring-react/outils/postgres-local.sh, port 55432), crée la base defar_dotnet_gestion_salles si besoin,
# construit l'application, puis la démarre au premier plan. Le schéma est recréé et le jeu d'essai rechargé à
# chaque démarrage.
#
#   outils/essai-gestion-salles.sh                    résout, construit puis lance
#   outils/essai-gestion-salles.sh --sans-construire  lance la dernière construction
#
# Ensuite : npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18301
#
# Réglages (variables d'environnement) : DEFAR_ESSAI_PORT (18301), DEFAR_PG (chaîne de connexion Npgsql),
# DEFAR_PG_BIN, DEFAR_PG_PORT (55432), DEFAR_PG_UTILISATEUR (defar).
set -euo pipefail

CIBLE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"
APPLICATION="$CIBLE/applications/gestion-salles"
BIN="${DEFAR_PG_BIN:-/usr/lib/postgresql/16/bin}"
PORT_PG="${DEFAR_PG_PORT:-55432}"
UTILISATEUR="${DEFAR_PG_UTILISATEUR:-defar}"
BASE="defar_dotnet_gestion_salles"
PORT="${DEFAR_ESSAI_PORT:-18301}"

# Modèle résolu et jeu d'essai, toujours à jour avec examples/gestion-salles.
(cd "$DEPOT" && node bin/resoudre.js examples/gestion-salles --catalogue examples/catalogue --sortie "$APPLICATION/defar" >/dev/null)

if [ -z "${DEFAR_PG:-}" ]; then
  bash "$DEPOT/cibles/spring-react/outils/postgres-local.sh" demarrer >/dev/null
  if ! "$BIN/psql" -h 127.0.0.1 -p "$PORT_PG" -U "$UTILISATEUR" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$BASE'" | grep -q 1; then
    "$BIN/createdb" -h 127.0.0.1 -p "$PORT_PG" -U "$UTILISATEUR" -E UTF8 --locale=C.UTF-8 -T template0 "$BASE"
    echo "Base $BASE créée."
  fi
  export DEFAR_PG="Host=127.0.0.1;Port=$PORT_PG;Username=$UTILISATEUR;Database=$BASE"
fi

export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
if [ "${1:-}" != "--sans-construire" ]; then
  dotnet build -c Release --nologo -v quiet "$APPLICATION/Defar.Essai.GestionSalles.csproj" >/dev/null
fi

cd "$APPLICATION"
ASPNETCORE_ENVIRONMENT=Essai exec dotnet "$APPLICATION/bin/Release/net10.0/Defar.Essai.GestionSalles.dll" \
  --contentRoot "$APPLICATION" --urls "http://127.0.0.1:$PORT"
