#!/usr/bin/env bash
# Modèles résolus que lisent les tests du socle dotnet-react, en pause, par DEFAR_MODELES
# (cibles/dotnet-react/socle/Defar.Socle.Tests/Depot.cs) : gestion-salles et suivi-achats tels qu'ils sont,
# conges tel qu'il était avant l'étape 7 des primitives (docs/conception-primitives.md, section 19).
#
#   scripts/modeles-dotnet-react.sh <dossier de sortie>
#
# Depuis l'étape 7, conges est résolu en defar-modele/2 (timers/1, services/1, systemTransitions/1), que le
# chargeur du socle .NET refuse ; sans DEFAR_MODELES, les tests résoudraient l'exemple du dépôt et ses tests
# échoueraient. On résout donc l'exemple conges du commit qui précède celui où il a reçu ses événements
# (examples/conges/modules/conges/events.json, ajouté à l'étape 7), avec la résolution et le catalogue
# d'aujourd'hui. Il faut l'historique du dépôt (actions/checkout : fetch-depth: 0). Le socle .NET joue ainsi
# les mêmes tests qu'avant, sur le conges qu'il sait charger ; il reprendra l'exemple du dépôt à sa reprise.
set -euo pipefail

SORTIE="${1:?usage : scripts/modeles-dotnet-react.sh <dossier de sortie>}"
DEPOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DEPOT"
mkdir -p "$SORTIE"
SORTIE="$(cd "$SORTIE" && pwd)"

for application in gestion-salles suivi-achats; do
  node bin/resoudre.js "examples/$application" -c examples/catalogue -o "$SORTIE/$application" >/dev/null
done

ETAPE7="$(git log --diff-filter=A --format=%H -1 -- examples/conges/modules/conges/events.json)"
if [ -z "$ETAPE7" ]; then
  echo "commit de l'étape 7 introuvable (historique tronqué ? actions/checkout : fetch-depth: 0)" >&2
  exit 1
fi
ANCIEN="$(mktemp -d)"
trap 'rm -rf "$ANCIEN"' EXIT
git archive "$ETAPE7^" examples/conges | tar -x -C "$ANCIEN"
node bin/resoudre.js "$ANCIEN/examples/conges" -c examples/catalogue -o "$SORTIE/conges" >/dev/null

for application in gestion-salles suivi-achats conges; do
  if ! grep -q '"format": "defar-modele/1"' "$SORTIE/$application/modele.json"; then
    echo "$application : le modèle résolu n'est pas en defar-modele/1" >&2
    exit 1
  fi
done
echo "Modèles résolus pour dotnet-react dans $SORTIE (conges du commit ${ETAPE7:0:7}^, en defar-modele/1)."
