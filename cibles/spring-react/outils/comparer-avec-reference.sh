#!/usr/bin/env bash
# Comparaison différentielle avec le moteur de référence, sur l'exemple gestion-salles : lance le serveur
# de référence (port 18209) et l'application d'essai (port 18201), envoie les mêmes requêtes aux deux
# (outils/comparer-reference.mjs), puis les arrête. Demande la grappe PostgreSQL locale.
#
#   outils/comparer-avec-reference.sh [--sans-construire] [--details]
set -euo pipefail

CIBLE="$(cd "$(dirname "$0")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"
JOURNAUX="${DEFAR_JOURNAUX:-$(mktemp -d)}"
CONSTRUIRE=1
DETAILS=()
for argument in "$@"; do
  case "$argument" in
    --sans-construire) CONSTRUIRE=0 ;;
    --details) DETAILS=(--details) ;;
    *) echo "argument inconnu : $argument" >&2; exit 2 ;;
  esac
done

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
  "$CIBLE/outils/arreter-port.sh" 18201 >/dev/null || true
}
trap arreter EXIT

if [ "$CONSTRUIRE" -eq 1 ]; then
  mvn -q -f "$CIBLE/pom.xml" -pl applications/gestion-salles -am package -DskipTests
fi
(cd "$DEPOT" && node bin/essayer.js examples/gestion-salles -c examples/catalogue --port 18209 >"$JOURNAUX/reference.log" 2>&1 &)
"$CIBLE/outils/essai-gestion-salles.sh" --sans-construire >"$JOURNAUX/socle.log" 2>&1 &
attendre http://127.0.0.1:18209/sante
attendre http://127.0.0.1:18201/sante
node "$CIBLE/outils/comparer-reference.mjs" --reference http://127.0.0.1:18209 --socle http://127.0.0.1:18201 "${DETAILS[@]}"
