#!/usr/bin/env bash
# Lance une application d'essai du socle dotnet-react (environnement « Essai ») : résout le modèle
# (node bin/resoudre.js), démarre la grappe PostgreSQL locale (cibles/spring-react/outils/postgres-local.sh,
# port 55432), crée la base defar_dotnet_<application> si besoin, construit l'application, puis la démarre au
# premier plan. Le schéma est recréé et le jeu d'essai rechargé à chaque démarrage.
#
#   outils/essai.sh <application> [--sans-construire]
#
# <application> : gestion-salles (port 18301), suivi-achats (18302) ou conges (18303).
# Ensuite : npm run scenarios -- examples/<application> --catalogue examples/catalogue --url http://127.0.0.1:<port>
#
# Réglages (variables d'environnement) : DEFAR_ESSAI_PORT (port de l'application), DEFAR_PG (chaîne de connexion
# Npgsql), DEFAR_PG_BIN, DEFAR_PG_PORT (55432), DEFAR_PG_UTILISATEUR (defar), DEFAR_MODELES (dossier qui contient
# déjà <application>/modele.json et essai.json : la résolution est alors sautée), DEFAR_PG_BASE (nom de la base de la
# grappe locale, defar_dotnet_<application> par défaut : deux hôtes de la même application sur deux bases distinctes),
# DEFAR_INTERFACE (dossier d'une interface web construite, par exemple clients/web/dist, servie à la racine).
set -euo pipefail

CIBLE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"
NOM="${1:?application attendue : gestion-salles, suivi-achats ou conges}"
case "$NOM" in
  gestion-salles) PROJET=GestionSalles; PORT_DEFAUT=18301 ;;
  suivi-achats) PROJET=SuiviAchats; PORT_DEFAUT=18302 ;;
  conges) PROJET=Conges; PORT_DEFAUT=18303 ;;
  *) echo "application inconnue : $NOM" >&2; exit 2 ;;
esac
APPLICATION="$CIBLE/applications/$NOM"
BIN="${DEFAR_PG_BIN:-/usr/lib/postgresql/16/bin}"
PORT_PG="${DEFAR_PG_PORT:-55432}"
UTILISATEUR="${DEFAR_PG_UTILISATEUR:-defar}"
BASE="${DEFAR_PG_BASE:-defar_dotnet_${NOM//-/_}}"
PORT="${DEFAR_ESSAI_PORT:-$PORT_DEFAUT}"

# Modèle résolu et jeu d'essai, toujours à jour avec examples/<application> (ou repris de DEFAR_MODELES).
mkdir -p "$APPLICATION/defar"
if [ -n "${DEFAR_MODELES:-}" ]; then
  cp "$DEFAR_MODELES/$NOM/modele.json" "$DEFAR_MODELES/$NOM/essai.json" "$APPLICATION/defar/"
else
  (cd "$DEPOT" && node bin/resoudre.js "examples/$NOM" --catalogue examples/catalogue --sortie "$APPLICATION/defar" >/dev/null)
fi

if [ -z "${DEFAR_PG:-}" ]; then
  bash "$DEPOT/cibles/spring-react/outils/postgres-local.sh" demarrer >/dev/null
  if ! "$BIN/psql" -h 127.0.0.1 -p "$PORT_PG" -U "$UTILISATEUR" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$BASE'" | grep -q 1; then
    "$BIN/createdb" -h 127.0.0.1 -p "$PORT_PG" -U "$UTILISATEUR" -E UTF8 --locale=C.UTF-8 -T template0 "$BASE"
    echo "Base $BASE créée."
  fi
  export DEFAR_PG="Host=127.0.0.1;Port=$PORT_PG;Username=$UTILISATEUR;Database=$BASE"
fi

export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
if [ "${2:-}" != "--sans-construire" ]; then
  dotnet build -c Release --nologo -v quiet "$APPLICATION/Defar.Essai.$PROJET.csproj" >/dev/null
fi

INTERFACE=()
if [ -n "${DEFAR_INTERFACE:-}" ]; then INTERFACE=(--webroot "$(cd "$DEFAR_INTERFACE" && pwd)"); fi

cd "$APPLICATION"
ASPNETCORE_ENVIRONMENT=Essai exec dotnet "$APPLICATION/bin/Release/net10.0/Defar.Essai.$PROJET.dll" \
  --contentRoot "$APPLICATION" --urls "http://127.0.0.1:$PORT" "${INTERFACE[@]}"
