#!/usr/bin/env bash
# Lance l'application d'essai gestion-salles sur http://127.0.0.1:18301 (raccourci de outils/essai.sh gestion-salles).
#
#   outils/essai-gestion-salles.sh [--sans-construire]
set -euo pipefail
exec "$(dirname "${BASH_SOURCE[0]}")/essai.sh" gestion-salles "$@"
