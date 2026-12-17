#!/usr/bin/env bash
# Arrête le processus qui écoute sur un port local (et lui seul) : application d'essai ou serveur de référence.
#
#   outils/arreter-port.sh 18201
set -euo pipefail
PORT="${1:?port attendu}"
PID="$(lsof -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
if [ -z "$PID" ]; then
  echo "Rien n'écoute sur le port $PORT."
  exit 0
fi
kill "$PID"
for _ in $(seq 1 50); do
  kill -0 "$PID" 2>/dev/null || { echo "Processus $PID (port $PORT) arrêté."; exit 0; }
  sleep 0.2
done
echo "Le processus $PID (port $PORT) ne s'arrête pas." >&2
exit 1
