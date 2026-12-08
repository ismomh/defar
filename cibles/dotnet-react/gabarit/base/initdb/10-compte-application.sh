#!/bin/bash
# Compte de l'application dans la base (compose.yaml) : joué par l'image officielle postgres à la première
# initialisation du volume seulement (docker-entrypoint-initdb.d), en superutilisateur « postgres ».
# Le compte de l'application est propriétaire du schéma de ses tables (DEFAR_BASE_SCHEMA : les migrations y créent
# tables, index, séquence et collation) et n'a ni SUPERUSER, ni CREATEDB, ni CREATEROLE : une injection SQL ou une
# partie à implémenter fautive ne peut donc ni exécuter de commande sur le serveur (COPY … TO PROGRAM), ni lire ses
# fichiers, ni créer de compte. Il garde CREATE sur la base (l'exécutant des migrations demande le schéma par
# « CREATE SCHEMA IF NOT EXISTS »). Écrit par la fabrication defar (cible dotnet-react).
set -euo pipefail
: "${DEFAR_BASE_UTILISATEUR:?compte de l'application à fournir}"
: "${DEFAR_BASE_MOT_DE_PASSE:?mot de passe du compte de l'application à fournir}"
: "${DEFAR_BASE_SCHEMA:?schéma des tables à fournir}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v compte="$DEFAR_BASE_UTILISATEUR" -v mot_de_passe="$DEFAR_BASE_MOT_DE_PASSE" -v base="$POSTGRES_DB" \
  -v schema="$DEFAR_BASE_SCHEMA" <<'SQL'
CREATE ROLE :"compte" LOGIN PASSWORD :'mot_de_passe' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON DATABASE :"base" FROM PUBLIC;
GRANT CONNECT, TEMPORARY, CREATE ON DATABASE :"base" TO :"compte";
CREATE SCHEMA :"schema" AUTHORIZATION :"compte";
SQL
