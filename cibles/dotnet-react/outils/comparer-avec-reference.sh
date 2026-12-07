#!/usr/bin/env bash
# Comparaison différentielle du socle dotnet-react avec le moteur de référence, sur une application d'exemple
# (gestion-salles par défaut, suivi-achats ou conges) : lance le serveur de référence (port 18300) et l'application
# d'essai .NET (port 18301, outils/essai.sh), envoie les mêmes requêtes aux deux
# (cibles/spring-react/outils/comparer-reference.mjs, commun aux cibles), puis les arrête. Demande la grappe
# PostgreSQL locale (démarrée par essai.sh).
#
#   outils/comparer-avec-reference.sh [<application>] [--sans-construire] [--details] [--sans-processus]
#
# Ports : DEFAR_PORT_REFERENCE (18300) et DEFAR_ESSAI_PORT (18301).
# Par défaut, la comparaison passe --messages-libres (les messages par défaut ne sont pas garantis mot pour mot,
# docs/contrat-api.md, « Erreurs ») et compare aussi le processus (transitions, circuits, tâches, notifications,
# échéances, événements : étape 3) ; --sans-processus le laisse de côté. --avec-processus, l'ancien réglage, est
# admis et ne change plus rien.
set -euo pipefail

CIBLE="$(cd "$(dirname "$0")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"
OUTILS_JAVA="$DEPOT/cibles/spring-react/outils"
JOURNAUX="${DEFAR_JOURNAUX:-$(mktemp -d)}"
PORT_REFERENCE="${DEFAR_PORT_REFERENCE:-18300}"
PORT_SOCLE="${DEFAR_ESSAI_PORT:-18301}"
ESSAI=()
OPTIONS=(--messages-libres)
APPLICATION=gestion-salles
for argument in "$@"; do
  case "$argument" in
    gestion-salles|suivi-achats|conges) APPLICATION="$argument" ;;
    --sans-construire) ESSAI=(--sans-construire) ;;
    --details) OPTIONS+=(--details) ;;
    --avec-processus) ;;
    --sans-processus) OPTIONS+=(--sans-processus) ;;
    *) echo "argument inconnu : $argument" >&2; exit 2 ;;
  esac
done

attendre() {
  for _ in $(seq 1 240); do
    curl -sf -o /dev/null "$1" && return 0
    sleep 0.5
  done
  echo "$1 ne répond pas (journaux dans $JOURNAUX)" >&2
  return 1
}

arreter() {
  "$OUTILS_JAVA/arreter-port.sh" "$PORT_REFERENCE" >/dev/null || true
  "$OUTILS_JAVA/arreter-port.sh" "$PORT_SOCLE" >/dev/null || true
}
trap arreter EXIT

(cd "$DEPOT" && node bin/essayer.js "examples/$APPLICATION" -c examples/catalogue --port "$PORT_REFERENCE" >"$JOURNAUX/reference.log" 2>&1 &)
DEFAR_ESSAI_PORT="$PORT_SOCLE" "$CIBLE/outils/essai.sh" "$APPLICATION" "${ESSAI[@]}" >"$JOURNAUX/socle.log" 2>&1 &
attendre "http://127.0.0.1:$PORT_REFERENCE/sante"
attendre "http://127.0.0.1:$PORT_SOCLE/sante"
OPTIONS_NON_VIDES=()
for o in "${OPTIONS[@]}"; do [ -n "$o" ] && OPTIONS_NON_VIDES+=("$o"); done
node "$OUTILS_JAVA/comparer-reference.mjs" --reference "http://127.0.0.1:$PORT_REFERENCE" --socle "http://127.0.0.1:$PORT_SOCLE" "${OPTIONS_NON_VIDES[@]}"
