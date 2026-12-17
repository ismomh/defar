#!/usr/bin/env bash
# Keycloak local pour éprouver l'authentification de production du socle spring-react (sans Docker).
#
#   outils/keycloak-local.sh demarrer [royaume.json…]   télécharge la distribution si besoin (Maven Central),
#                                                       démarre Keycloak en mode dev, importe les royaumes
#   outils/keycloak-local.sh importer <royaume.json>…   (ré)importe des royaumes : un royaume du même nom est
#                                                       d'abord supprimé
#   outils/keycloak-local.sh arreter                    arrête Keycloak (la base H2 reste sur le disque)
#   outils/keycloak-local.sh etat                       dit si Keycloak répond
#
# Mode dev (kc.sh start-dev) : HTTP sur 127.0.0.1 seulement, base H2 intégrée, administrateur temporaire
# admin/admin. Il ne sert qu'aux essais ; un royaume s'écrit avec outils/royaume-keycloak.mjs.
#
# Réglages (variables d'environnement) :
#   DEFAR_KC_VERSION  version de org.keycloak:keycloak-quarkus-dist (par défaut : celle déjà dépliée, sinon la
#                     dernière publiée ; DEFAR_KC_MISE_A_JOUR=1 force la recherche de la dernière)
#   DEFAR_KC_RACINE   dossier de travail, hors du dépôt (défaut : ~/.cache/defar/keycloak)
#   DEFAR_KC_PORT     port HTTP (défaut : 18280) ; DEFAR_KC_PORT_GESTION : santé (défaut : 18281)
#   DEFAR_KC_ADMIN, DEFAR_KC_ADMIN_MOT_DE_PASSE : administrateur du royaume « master » (défaut : admin/admin)
set -euo pipefail

RACINE="${DEFAR_KC_RACINE:-$HOME/.cache/defar/keycloak}"
PORT="${DEFAR_KC_PORT:-18280}"
PORT_GESTION="${DEFAR_KC_PORT_GESTION:-18281}"
ADMIN="${DEFAR_KC_ADMIN:-admin}"
ADMIN_MDP="${DEFAR_KC_ADMIN_MOT_DE_PASSE:-admin}"
DEPOT="https://repo.maven.apache.org/maven2/org/keycloak/keycloak-quarkus-dist"
URL="http://127.0.0.1:$PORT"
JOURNAL="$RACINE/journal"
PID="$RACINE/keycloak.pid"

repond() {
  curl -sf -o /dev/null --max-time 2 "$URL/realms/master/.well-known/openid-configuration"
}

# Dernière version publiée, lue dans les métadonnées Maven (balise <release>).
derniere_version() {
  curl -sSf "$DEPOT/maven-metadata.xml" | sed -n 's:.*<release>\(.*\)</release>.*:\1:p' | head -1
}

# Distribution déjà dépliée, ou téléchargée, contrôlée (SHA-1 publié par Maven Central) puis dépliée.
installer() {
  local version="${DEFAR_KC_VERSION:-}"
  if [ -z "$version" ]; then
    local deja
    deja=$(ls -d "$RACINE"/keycloak-*/ 2>/dev/null | sort -V | tail -1 || true)
    if [ -n "$deja" ] && [ -z "${DEFAR_KC_MISE_A_JOUR:-}" ]; then
      DOSSIER="${deja%/}"
      return 0
    fi
    version=$(derniere_version)
    [ -n "$version" ] || { echo "Version de Keycloak introuvable sur Maven Central." >&2; exit 1; }
  fi
  DOSSIER="$RACINE/keycloak-$version"
  [ -x "$DOSSIER/bin/kc.sh" ] && return 0
  mkdir -p "$RACINE"
  local zip="$RACINE/keycloak-quarkus-dist-$version.zip"
  if [ ! -f "$zip" ]; then
    echo "Téléchargement de Keycloak $version depuis Maven Central…"
    curl -sSf -o "$zip.partiel" "$DEPOT/$version/keycloak-quarkus-dist-$version.zip"
    mv "$zip.partiel" "$zip"
  fi
  local attendu obtenu
  attendu=$(curl -sSf "$DEPOT/$version/keycloak-quarkus-dist-$version.zip.sha1" | cut -c1-40)
  obtenu=$(sha1sum "$zip" | cut -c1-40)
  if [ "$attendu" != "$obtenu" ]; then
    rm -f "$zip"
    echo "Empreinte SHA-1 inattendue pour $zip (attendue $attendu, obtenue $obtenu) : archive supprimée." >&2
    exit 1
  fi
  local depliage
  depliage=$(mktemp -d "$RACINE/depliage.XXXXXX")
  (cd "$depliage" && unzip -q "$zip")
  mv "$depliage/keycloak-$version" "$DOSSIER"
  rmdir "$depliage"
  echo "Keycloak $version déplié dans $DOSSIER."
}

jeton_admin() {
  curl -sSf "$URL/realms/master/protocol/openid-connect/token" \
    --data-urlencode grant_type=password --data-urlencode client_id=admin-cli \
    --data-urlencode "username=$ADMIN" --data-urlencode "password=$ADMIN_MDP" \
    | node -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>process.stdout.write(JSON.parse(t).access_token))'
}

importer() {
  repond || { echo "Keycloak ne répond pas sur $URL : lancez d'abord « $0 demarrer »." >&2; exit 1; }
  local jeton fichier royaume code
  jeton=$(jeton_admin)
  for fichier in "$@"; do
    royaume=$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).realm)' "$fichier")
    code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $jeton" "$URL/admin/realms/$royaume")
    [ "$code" = 204 ] && echo "Royaume « $royaume » supprimé."
    code=$(curl -s -o "$RACINE/import.reponse" -w '%{http_code}' -X POST -H "Authorization: Bearer $jeton" \
      -H 'Content-Type: application/json' --data-binary "@$fichier" "$URL/admin/realms")
    if [ "$code" != 201 ]; then
      echo "Import du royaume « $royaume » refusé ($code) : $(cat "$RACINE/import.reponse")" >&2
      exit 1
    fi
    echo "Royaume « $royaume » importé : émetteur $URL/realms/$royaume"
  done
}

demarrer() {
  if repond; then
    echo "Keycloak répond déjà sur $URL."
  else
    installer
    mkdir -p "$RACINE"
    echo "Démarrage de Keycloak ($(basename "$DOSSIER"), mode dev) sur $URL…"
    KC_BOOTSTRAP_ADMIN_USERNAME="$ADMIN" KC_BOOTSTRAP_ADMIN_PASSWORD="$ADMIN_MDP" \
      nohup "$DOSSIER/bin/kc.sh" start-dev --http-host=127.0.0.1 --http-port="$PORT" \
      --http-management-port="$PORT_GESTION" --health-enabled=true >"$JOURNAL" 2>&1 &
    echo $! >"$PID"
    local i
    for i in $(seq 1 180); do
      repond && break
      if ! kill -0 "$(cat "$PID")" 2>/dev/null; then
        echo "Keycloak s'est arrêté au démarrage ; fin du journal ($JOURNAL) :" >&2
        tail -20 "$JOURNAL" >&2
        exit 1
      fi
      sleep 1
    done
    repond || { echo "Keycloak ne répond toujours pas après 180 s (journal : $JOURNAL)." >&2; exit 1; }
    echo "Keycloak démarré en ${i} s (journal : $JOURNAL)."
  fi
  [ $# -eq 0 ] || importer "$@"
}

arreter() {
  if [ ! -f "$PID" ] || ! kill -0 "$(cat "$PID")" 2>/dev/null; then
    rm -f "$PID"
    echo "Keycloak est déjà arrêté."
    return 0
  fi
  # kc.sh lance java en enfant : on arrête l'enfant et le script, puis on attend leur fin.
  local pid enfants i
  pid=$(cat "$PID")
  enfants=$(pgrep -P "$pid" || true)
  kill -TERM $enfants "$pid" 2>/dev/null || true
  for i in $(seq 1 60); do
    kill -0 $enfants "$pid" 2>/dev/null || break
    sleep 0.5
  done
  if kill -0 $enfants "$pid" 2>/dev/null; then
    kill -KILL $enfants "$pid" 2>/dev/null || true
  fi
  rm -f "$PID"
  echo "Keycloak arrêté."
}

etat() {
  if repond; then
    echo "Keycloak répond sur $URL (administration : $URL/admin, $ADMIN/$ADMIN_MDP)."
  else
    echo "Keycloak ne répond pas sur $URL."
    return 1
  fi
}

commande="${1:-}"
[ $# -gt 0 ] && shift
case "$commande" in
  demarrer) demarrer "$@" ;;
  importer) [ $# -gt 0 ] || { echo "Usage : $0 importer <royaume.json>…" >&2; exit 2; }; importer "$@" ;;
  arreter) arreter ;;
  etat) etat ;;
  *)
    echo "Usage : $0 demarrer [royaume.json…] | importer <royaume.json>… | arreter | etat" >&2
    exit 2
    ;;
esac
