#!/usr/bin/env bash
# Comparaison différentielle avec le moteur de référence, sur un exemple (gestion-salles par défaut) : lance
# le serveur de référence (port 18209) et l'application d'essai (gestion-salles 18201, suivi-achats 18202,
# conges 18203), envoie les mêmes requêtes aux deux (outils/comparer-reference.mjs), puis les arrête.
# Demande la grappe PostgreSQL locale.
#
#   outils/comparer-avec-reference.sh [--projet gestion-salles|suivi-achats|conges] [--sans-construire] [--details]
set -euo pipefail

CIBLE="$(cd "$(dirname "$0")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"
JOURNAUX="${DEFAR_JOURNAUX:-$(mktemp -d)}"
CONSTRUIRE=1
DETAILS=()
PROJET=gestion-salles
while [ $# -gt 0 ]; do
  case "$1" in
    --sans-construire) CONSTRUIRE=0 ;;
    --details) DETAILS=(--details) ;;
    --projet) PROJET="${2:?--projet demande le nom de l exemple}"; shift ;;
    *) echo "argument inconnu : $1" >&2; exit 2 ;;
  esac
  shift
done
case "$PROJET" in
  gestion-salles) PORT_SOCLE=18201 ;;
  suivi-achats) PORT_SOCLE=18202 ;;
  conges) PORT_SOCLE=18203 ;;
  *) echo "exemple inconnu : $PROJET (gestion-salles, suivi-achats ou conges)" >&2; exit 2 ;;
esac

attendre() {
  for _ in $(seq 1 120); do
    curl -sf -o /dev/null "$1" && return 0
    sleep 0.5
  done
  echo "$1 ne répond pas (journaux dans $JOURNAUX)" >&2
  return 1
}

arreter() {
  "$CIBLE/outils/arreter-port.sh" 18209 >/dev/null || true
  "$CIBLE/outils/arreter-port.sh" "$PORT_SOCLE" >/dev/null || true
}
trap arreter EXIT

if [ "$CONSTRUIRE" -eq 1 ]; then
  mvn -q -f "$CIBLE/pom.xml" -pl "applications/$PROJET" -am package -DskipTests
fi
(cd "$DEPOT" && node bin/essayer.js "examples/$PROJET" -c examples/catalogue --port 18209 >"$JOURNAUX/reference.log" 2>&1 &)
"$CIBLE/outils/essai-$PROJET.sh" --sans-construire >"$JOURNAUX/socle.log" 2>&1 &
attendre http://127.0.0.1:18209/sante
attendre "http://127.0.0.1:$PORT_SOCLE/sante"
node "$CIBLE/outils/comparer-reference.mjs" --reference http://127.0.0.1:18209 --socle "http://127.0.0.1:$PORT_SOCLE" "${DETAILS[@]}"
