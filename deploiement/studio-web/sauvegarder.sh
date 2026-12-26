#!/bin/bash
# Sauvegarde du Studio Web sans l'arrêter : projets, versions, brouillons, comptes et journal.
#   ./sauvegarder.sh            écrit sauvegardes/studio-<instant UTC>.tar.gz ; garde les 14 dernières
# DEFAR_SAUVEGARDES : autre dossier. DEFAR_SAUVEGARDES_GARDEES : autre nombre.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
dossier=${DEFAR_SAUVEGARDES:-sauvegardes}
gardees=${DEFAR_SAUVEGARDES_GARDEES:-14}
[[ $gardees =~ ^[1-9][0-9]*$ ]] || { echo "DEFAR_SAUVEGARDES_GARDEES : un nombre supérieur à zéro est attendu" >&2; exit 2; }
mkdir -p "$dossier"
fichier="$dossier/studio-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
trap 'rm -f "$fichier.partiel"' EXIT
# Code 1 de tar : un fichier a changé pendant la lecture. Chaque fichier est remplacé d'un seul geste, et une écriture de
# plusieurs fichiers laisse son intention : le studio la termine ou l'annule à la relance.
docker compose exec -T studio sh -c 'tar -C /donnees -czf - . || [ $? -eq 1 ]' </dev/null >"$fichier.partiel"
# Pas de « grep -q » : il s'arrête à la première ligne trouvée, tar échoue alors d'écrire la suite, et pipefail refuse une
# sauvegarde bonne.
tar -tzf "$fichier.partiel" | grep -x './studio/registre.json' >/dev/null || { echo "sauvegarde illisible ou incomplète" >&2; exit 1; }
sync
mv "$fichier.partiel" "$fichier"
ls -1 "$dossier"/studio-*Z.tar.gz | sort -r | tail -n +"$((gardees + 1))" | while read -r ancien; do rm -f -- "$ancien"; done
echo "Sauvegarde : $fichier ($(du -h "$fichier" | cut -f1)). Copiez-la hors de ce serveur."
