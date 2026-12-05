# Cible spring-react : avancement

Passage de témoin entre les étapes du chantier (fondations, données, processus, production). Chaque étape
le lit d'abord et le tient à jour : ce qui est fait **et vérifié** (avec la commande), ce qui est en cours,
ce qui reste, les choix de conception et les pièges.

## Étape 1 — Fondations (en cours)

| Sujet | État |
|---|---|
| Projet Maven (`pom.xml` parent, module `socle`), Spring Boot 4.2.0, Java 21 | écrit, pas encore vérifié |
| `outils/postgres-local.sh` (demarrer, arreter, etat) | fait, vérifié à la main (grappe sur le port 55432) |
| Chargement du modèle résolu | à faire |
| Évaluateur des expressions | à faire |
| Traduction des filtres en SQL | à faire |
| Schéma de base de données (DDL) | à faire |

## Commandes

```sh
cibles/spring-react/outils/postgres-local.sh demarrer        # affiche la ligne « export DEFAR_TEST_JDBC_URL=… »
export DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar'
mvn -q -f cibles/spring-react/pom.xml verify
cibles/spring-react/outils/postgres-local.sh arreter
```
