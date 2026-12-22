#!/bin/bash
# Compte de l'application dans la base (compose.yaml) : joué par l'image officielle postgres à la première
# initialisation du volume (docker-entrypoint-initdb.d), en superutilisateur « postgres », et par
# exploitation/restaurer.sh sur la base qu'il reconstruit : le compte existant est gardé, son mot de passe et ses
# attributs sont remis à ceux de la configuration.
# Le compte de l'application est propriétaire du schéma public (Flyway y crée tables, index, collations) et
# n'a ni SUPERUSER, ni CREATEDB, ni CREATEROLE : une injection SQL ou une partie à implémenter fautive ne peut
# donc ni exécuter de commande sur le serveur (COPY … TO PROGRAM), ni lire ses fichiers, ni créer de compte.
# Écrit par la fabrication defar.
set -euo pipefail
: "${DEFAR_BASE_UTILISATEUR:?compte de l'application à fournir}"
: "${DEFAR_BASE_MOT_DE_PASSE:?mot de passe du compte de l'application à fournir}"
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" \
  -v compte="$DEFAR_BASE_UTILISATEUR" -v mot_de_passe="$DEFAR_BASE_MOT_DE_PASSE" -v base="$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE %I', :'compte') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'compte') \gexec
ALTER ROLE :"compte" LOGIN PASSWORD :'mot_de_passe' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON DATABASE :"base" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"base" TO :"compte";
ALTER SCHEMA public OWNER TO :"compte";
SQL
