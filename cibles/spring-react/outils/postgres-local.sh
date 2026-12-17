#!/usr/bin/env bash
# Grappe PostgreSQL locale pour les essais et les tests du socle spring-react.
#
#   outils/postgres-local.sh demarrer   crée la grappe si besoin, puis la démarre
#   outils/postgres-local.sh arreter    arrête la grappe (les données restent sur le disque)
#   outils/postgres-local.sh etat       dit si la grappe répond
#
# La grappe n'écoute que sur 127.0.0.1 et fait confiance aux connexions locales (pas de mot de passe) :
# elle ne sert qu'aux essais. Les tests qui demandent une base lisent son adresse dans la variable
# d'environnement DEFAR_TEST_JDBC_URL, affichée par « demarrer » et « etat ».
#
# Réglages (variables d'environnement) : DEFAR_PG_BIN, DEFAR_PG_RACINE, DEFAR_PG_PORT, DEFAR_PG_UTILISATEUR.
set -euo pipefail

BIN="${DEFAR_PG_BIN:-/usr/lib/postgresql/16/bin}"
RACINE="${DEFAR_PG_RACINE:-/var/lib/postgresql/defar-essai}"
PORT="${DEFAR_PG_PORT:-55432}"
UTILISATEUR="${DEFAR_PG_UTILISATEUR:-defar}"
DONNEES="$RACINE/data"
JOURNAL="$RACINE/journal"
ADRESSE_JDBC="jdbc:postgresql://127.0.0.1:$PORT/postgres?user=$UTILISATEUR"

# initdb et pg_ctl refusent de tourner en root : on passe alors par le compte « postgres ».
comme_postgres() {
  if [ "$(id -u)" -eq 0 ]; then
    su postgres -c "$1"
  else
    bash -c "$1"
  fi
}

repond() {
  "$BIN/pg_isready" -q -h 127.0.0.1 -p "$PORT"
}

demarrer() {
  if repond; then
    echo "La grappe répond déjà sur le port $PORT."
  else
    if [ ! -f "$DONNEES/PG_VERSION" ]; then
      comme_postgres "mkdir -p '$RACINE' && '$BIN/initdb' -D '$DONNEES' -A trust -U '$UTILISATEUR' --locale=C.UTF-8 -E UTF8 >/dev/null"
      echo "Grappe créée dans $DONNEES."
    fi
    comme_postgres "'$BIN/pg_ctl' -D '$DONNEES' -o \"-p $PORT -k '$RACINE' -c listen_addresses=127.0.0.1\" -l '$JOURNAL' -w start >/dev/null"
    echo "Grappe démarrée sur le port $PORT (journal : $JOURNAL)."
  fi
  echo "export DEFAR_TEST_JDBC_URL='$ADRESSE_JDBC'"
}

arreter() {
  if [ ! -f "$DONNEES/postmaster.pid" ]; then
    echo "La grappe est déjà arrêtée."
    return 0
  fi
  comme_postgres "'$BIN/pg_ctl' -D '$DONNEES' -m fast -w stop >/dev/null"
  echo "Grappe arrêtée."
}

etat() {
  if repond; then
    echo "La grappe répond sur le port $PORT."
    echo "export DEFAR_TEST_JDBC_URL='$ADRESSE_JDBC'"
  else
    echo "La grappe ne répond pas sur le port $PORT."
    return 1
  fi
}

case "${1:-}" in
  demarrer) demarrer ;;
  arreter) arreter ;;
  etat) etat ;;
  *)
    echo "Usage : $0 demarrer | arreter | etat" >&2
    exit 2
    ;;
esac
