#!/bin/bash
# Remet le Studio Web dans l'état d'une sauvegarde : ./restaurer.sh <fichier.tar.gz> --remplacer
# Tout ce qui est présent est remplacé ; une sauvegarde de l'état présent est faite d'abord si le studio tourne.
set -euo pipefail
if [ $# -ne 2 ] || [ "$2" != --remplacer ] || [ ! -f "$1" ]; then
  echo "Usage : $0 <sauvegarde.tar.gz> --remplacer   (remplace toutes les données du studio)" >&2
  exit 2
fi
fichier=$(realpath "$1")
cd "$(dirname "$0")"
tar -tzf "$fichier" | grep -x './studio/registre.json' >/dev/null || { echo "ce fichier n'est pas une sauvegarde du studio" >&2; exit 1; }
if [ -n "$(docker compose ps -q --status running studio)" ]; then DEFAR_SAUVEGARDES_GARDEES=1000 ./sauvegarder.sh; fi
docker compose stop studio
# Extraite à côté puis mise en place : une sauvegarde coupée ne vide pas le studio.
docker compose run --rm -T --no-deps studio sh -ec '
  rm -rf /donnees/.restauration && mkdir /donnees/.restauration
  tar -C /donnees/.restauration -xzf -
  find /donnees -mindepth 1 -maxdepth 1 ! -name .restauration -exec rm -rf {} +
  find /donnees/.restauration -mindepth 1 -maxdepth 1 -exec mv {} /donnees/ \;
  rmdir /donnees/.restauration' <"$fichier"
docker compose up -d --wait studio
echo "Studio restauré depuis $(basename "$fichier")."
