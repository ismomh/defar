# Cible `spring-react`

La cible `spring-react` est un **socle** qui exécute le modèle résolu d'une application (format
« defar-modele/1 ») sur Spring Boot 4.2, Java 21 et PostgreSQL 16. Elle ne génère pas de code par
application : une application fabriquée est un petit projet Maven qui dépend du socle et lui apporte son
modèle, ses migrations de base, les implémentations de ses parties « à implémenter » et l'interface web
construite. Son comportement est celui du moteur de référence (`src/execution/`), dont le socle est un
portage ; l'API est celle de [`docs/contrat-api.md`](../contrat-api.md).

Ce document décrit ce qui est en place. L'état du chantier, étape par étape, est dans
[`cibles/spring-react/AVANCEMENT.md`](../../cibles/spring-react/AVANCEMENT.md).

## Organisation

| Emplacement | Contenu |
|---|---|
| `cibles/spring-react/pom.xml` | projet Maven parent (`defar:defar-spring-react`) |
| `cibles/spring-react/socle/` | le socle (`defar:defar-socle`), bibliothèque Spring Boot auto-configurée, paquetage `defar.socle` |
| `cibles/spring-react/applications/gestion-salles/` | application fabriquée d'essai : socle + modèle résolu de gestion-salles + ses implémentations Java |
| `cibles/spring-react/outils/` | `postgres-local.sh` (grappe PostgreSQL des essais), `modeles-de-test.sh` (modèles résolus), `essai-gestion-salles.sh` (application d'essai), `comparer-avec-reference.sh` (comparaison différentielle), `arreter-port.sh` |
| `<module>/implementations/spring-react/*.java` | implémentations Java des parties « à implémenter » d'un module, à côté de celles de référence (`implementations/reference/*.js`) |

Une application fabriquée range son modèle résolu dans `src/main/resources/defar/modele.json` (et
`essai.json` pour le mode essai) ; le socle le charge au démarrage.

## Ce que fait le socle aujourd'hui

| Paquetage | Rôle |
|---|---|
| `defar.socle.json` | valeurs JSON du socle : tout nombre est un décimal exact |
| `defar.socle.modele` | modèle résolu chargé en objets immuables (`ChargeurModele`, `Modele`) |
| `defar.socle.expressions` | évaluateur des expressions de [`docs/expressions.md`](../expressions.md) |
| `defar.socle.donnees` | schéma PostgreSQL déduit du modèle, traduction des filtres en SQL paramétré, magasin |
| `defar.socle.moteur` | sessions, droits (`403` ou `404`, visibilité traduite en SQL), écritures et validations (`422` groupées), lectures, listes, jeu d'essai, erreurs RFC 9457 |
| `defar.socle.api` | routes de [`docs/contrat-api.md`](../contrat-api.md) (`Routeur`), méta `defar-meta/1`, habillage HTTP (`ControleurApi`), sonde `/sante` |
| `defar.socle.ilots` | interfaces des parties « à implémenter » et leur recensement |
| `defar.socle.essai` | mode essai (profil Spring `essai`) : authentification Basic par persona, jeu d'essai chargé au démarrage |
| `defar.socle.configuration` | auto-configuration Spring Boot |

Le workflow, les approbations, les événements et les notifications passent par l'interface
`defar.socle.moteur.Processus` ; sans elle (`SansProcessus`), une transition répond `500`
`not-implemented`. Ils viennent avec l'étape « processus », la sécurité OIDC et les migrations avec
l'étape « production ».

## Expressions

L'évaluateur Java (`Evaluateur`) est le portage de `src/evaluation.js` : mêmes opérateurs, mêmes erreurs
(codes et messages), même contrôle d'ensemble avant évaluation. Il passe tous les vecteurs de
`tests/vecteurs/`. Deux différences tiennent à Java :

- les nombres sont des `BigDecimal` de bout en bout : aucun résultat ne dépend de l'arrondi binaire, et il
  n'y a pas de dépassement ; un quotient qui ne tombe pas juste est arrondi à 34 chiffres significatifs ;
- le contexte d'évaluation est typé (`Contexte` : données, paramètres, horloge, fuseau, utilisateur,
  registre des règles) ; un fuseau inconnu est refusé à sa lecture.

## Base de données

Le schéma se déduit du modèle (`SchemaSql`) : une table par entité, des colonnes typées, des clés
étrangères, des index d'unicité (partiels quand l'entité a la suppression logique), une table de liaison
par relation à plusieurs-plusieurs, et les tables du système (`defar_evenement`, `defar_approbation`,
`defar_notification`, `defar_echec`, `defar_fichier`).

| Type du modèle | Colonne |
|---|---|
| `text`, `email`, `phone`, `url`, `enum` | `text` (les codes d'une énumération sont contrôlés par la base) |
| `integer` | `bigint` |
| `decimal`, `amount` | `numeric` |
| `boolean`, `date`, `time` | `boolean`, `date`, `time` |
| `datetime` | `timestamptz` |
| relation vers un enregistrement, `file`, `image` | `uuid`, colonne `<nom>_id` |
| attribut calculé | pas de colonne |

Les noms suivent une convention sans table de correspondance : `rh-socle:Agent` → table `rh_socle_agent`,
`nomComplet` → colonne `nom_complet`. Les contrôles d'une donnée valide (obligatoire, longueur, bornes,
règles) restent au moteur, qui rend toutes les erreurs ensemble avec les messages du modèle ; la base garde
l'intégrité (références, unicité, énumérations).

La base doit être créée en UTF-8 avec un classement de caractères qui connaît les lettres accentuées
(`C.UTF-8` ou équivalent) : la recherche sans tenir compte de la casse en dépend.

## Filtres

Un filtre (filtre d'un rôle, règle d'usage `filter`, filtre d'un écran, paramètre `filter` de l'API)
s'exécute dans la base : `TraducteurFiltres` le traduit en condition SQL, pour une entité du modèle.

- Les valeurs sont toujours des paramètres liés, jamais écrites dans la requête.
- `today`, `now`, `currentUser`, `hasRole`, et plus largement tout ce qui ne lit pas l'enregistrement, sont
  évalués avant la requête.
- Un chemin à travers des relations (`salle.type.code`) devient des jointures externes : une relation vide
  donne une valeur vide, elle n'écarte pas l'enregistrement.
- La condition retient exactement ce que retient l'évaluateur en mémoire : une comparaison est fausse sur
  une valeur vide, une négation retient les valeurs vides, deux valeurs vides sont égales, une constante
  n'est jamais convertie vers le type de la colonne, les textes s'ordonnent par points de code.
- Une règle nommée appelée par le filtre est développée sur place ; une règle « à implémenter » d'usage
  `filter` fournit son expression avant la requête.
- Ce qui ne peut pas se traduire est refusé avec l'erreur `filtre-non-traduisible` : opérateur hors du
  sous-ensemble, attribut inconnu, **attribut calculé**, relation vers plusieurs enregistrements, règle « à
  implémenter » qui n'est pas un filtre.

## Parties « à implémenter »

Une partie « à implémenter » est une classe Java de l'application, derrière une interface du socle propre
à son usage, repérée par une annotation qui porte la référence de l'élément
(`reservations:rules.pasDeChevauchement`) :

```java
package defar.ilots.reservations;

@Ilot("reservations:rules.pasDeChevauchement")
public class PasDeChevauchement implements IlotValidation { … }
```

Interfaces : `IlotValidation`, `IlotCondition`, `IlotCalcul`, `IlotFiltre` (les usages `approver` et
`reaction` viennent avec l'étape « processus »). Le socle recense les classes annotées du paquetage
`defar.ilots` ; l'îlot lit les données par `ContexteIlot.donnees()` (comptage, recherche), sous les droits
du moteur.

Sans implémentation, l'appel échoue (`500`, `not-implemented`). En mode essai seulement, il n'échoue pas :
l'absence est consignée (`GET /api/essai/non-implementes`) et le comportement par défaut de l'usage
s'applique, comme dans le moteur de référence :

| Usage | Comportement par défaut à l'essai |
|---|---|
| `validation`, `condition` | la règle est tenue pour respectée (vraie) |
| `filter` | le filtre ne montre rien |
| `computation` | la valeur est vide |
| `approver` | personne n'approuve |
| `reaction` | rien n'est fait |

## Construire et vérifier

```sh
cibles/spring-react/outils/postgres-local.sh demarrer
export DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar'
mvn -q -f cibles/spring-react/pom.xml verify
cibles/spring-react/outils/postgres-local.sh arreter
```

Les tests rejouent les vecteurs de conformité du dépôt (`tests/vecteurs/`, lus sur place) : toutes les
expressions en mémoire, et tous les filtres deux fois — en mémoire, puis traduits et exécutés sur
PostgreSQL. Sans `DEFAR_TEST_JDBC_URL`, les tests qui demandent une base sont ignorés et le signalent.

Application d'essai et comparaison avec le moteur de référence :

```sh
cibles/spring-react/outils/essai-gestion-salles.sh            # http://127.0.0.1:18201, personas du jeu d'essai
npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18201
cibles/spring-react/outils/comparer-avec-reference.sh         # mêmes requêtes aux deux serveurs, écarts classés
```
