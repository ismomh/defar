#!/usr/bin/env bash
# Joue les parcours Playwright du client web (clients/web/e2e) contre le socle dotnet-react : trois hôtes d'essai .NET
# (outils/essai.sh, bases defar_dotnet_e2e_<application> de la grappe locale) servent clients/web/dist sur 18381,
# 18383 et 18385, à la place des serveurs de référence de clients/web/playwright.config.ts.
#
#   outils/parcours-client-web.sh [arguments de playwright test]     # par exemple : --project conges, -g calendrier
#
# Demande : clients/web construit (npm run build) et ses dépendances installées, Chromium de Playwright
# (PLAYWRIGHT_BROWSERS_PATH ou DEFAR_CHROMIUM). Les hôtes sont construits ici puis lancés sans reconstruction.
# Réglages : DEFAR_E2E_PORT_SALLES, DEFAR_E2E_PORT_ACHATS, DEFAR_E2E_PORT_CONGES, DEFAR_INTERFACE (autre dist/),
# DEFAR_E2E_SORTIE (dossier des résultats, outils/e2e/resultats par défaut).
set -euo pipefail

CIBLE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPOT="$(cd "$CIBLE/../.." && pwd)"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
for application in GestionSalles:gestion-salles SuiviAchats:suivi-achats Conges:conges; do
  projet="${application%%:*}"; nom="${application##*:}"
  (cd "$DEPOT" && node bin/resoudre.js "examples/$nom" --catalogue examples/catalogue --sortie "$CIBLE/applications/$nom/defar" >/dev/null)
  dotnet build -c Release --nologo -v quiet "$CIBLE/applications/$nom/Defar.Essai.$projet.csproj" >/dev/null
done
cd "$DEPOT/clients/web"
exec npx playwright test -c "$CIBLE/outils/e2e/playwright.config.mjs" --trace off "$@"
