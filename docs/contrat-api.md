# Contrat d'API des applications fabriquées

Toute application fabriquée par defar expose la même API, quelle que soit la technologie du serveur, et toute interface (web, mobile) ne parle qu'à cette API. C'est la couture stable de la fabrique : on peut remplacer le serveur ou ajouter une interface sans toucher au modèle, et les scénarios (`docs/scenarios.md`) se jouent contre n'importe quelle cible.

Le contrat se déduit entièrement du modèle : rien n'y est écrit à la main. La cible `spring-react` en est la première mise en œuvre (`docs/cibles/spring-react.md`).

## Principes

- JSON sur HTTP, préfixe `/api`. Les noms d'entités, d'attributs, de transitions et de rôles sont ceux du modèle.
- Une entité se désigne par son module et son nom : `/api/data/reservations/Reservation`.
- Le serveur applique **toujours** les droits, les filtres sur les données, les validations et le workflow ; l'interface ne fait que les anticiper pour l'affichage.
- Dates : `date` → `AAAA-MM-JJ` ; `time` → `HH:MM[:SS]` ; `datetime` → instant ISO 8601 avec décalage (`2027-01-11T09:00:00Z`). Une date-heure reçue sans décalage est lue dans le fuseau de l'application (`locale.timezone` du manifeste).
- Nombres : `integer`, `decimal` et `amount` sont des nombres JSON ; le serveur les traite en décimal exact.
- Identifiants : chaînes opaques (UUID).
- Les propriétés techniques d'un enregistrement commencent par `_` ; aucun attribut du modèle ne peut commencer ainsi.

## Authentification

- En production : jeton porteur OIDC (`Authorization: Bearer …`). Les rôles **applicatifs** (`app.json`, rubrique `roles`) sont lus dans le jeton ; le serveur en déduit les rôles de module.
- En mode essai (voir plus bas) et en développement : authentification HTTP Basic avec les **personas** des jeux d'essai (`fixtures.json`), qui portent directement des rôles de module.
- Sans authentification valide : `401`. Seuls `/api/meta/public` et la sonde de santé sont anonymes.

## Enregistrement

```json
{
  "id": "0193e0a2-7b1c-7c3e-9a55-2f6d1c9e4b10",
  "_display": "Comité de direction",
  "_version": 3,
  "_audit": { "createdBy": "awa", "createdAt": "2027-01-04T08:12:00Z", "updatedBy": "awa", "updatedAt": "2027-01-04T08:15:10Z" },
  "_allowed": { "update": true, "delete": false, "transitions": ["soumettre"] },
  "_approval": null,
  "objet": "Comité de direction",
  "debut": "2027-01-11T09:00:00Z",
  "fin": "2027-01-11T11:00:00Z",
  "participants": 8,
  "statut": "BROUILLON",
  "duree": 2,
  "salle": { "id": "0193…", "_display": "Baobab" },
  "demandeur": { "id": "0193…", "_display": "Awa Diop" }
}
```

- Attributs : valeur JSON de leur type. `enum` → code. `reference`, `manyToOne`, `oneToOne` → `{ "id", "_display" }` ou `null`. `file`, `image` → `{ "id", "name", "size", "contentType" }` ou `null`. Attribut calculé → valeur, en lecture seule.
- `oneToMany` et `manyToMany` sans composition : absents de l'enregistrement ; on les lit par la liste de l'entité cible avec un filtre, ou par `/api/data/{module}/{Entité}/{id}/{relation}`.
- Composition : tableau des enregistrements enfants, complets. À l'écriture, le tableau reçu **remplace** l'ensemble : un enfant avec `id` est modifié, sans `id` il est créé, absent il est supprimé.
- Un attribut que l'utilisateur n'a pas le droit de lire est **absent**.
- `_version` : présent si l'entité a le verrouillage optimiste. `_audit` : présent si l'entité a l'audit.
- `_allowed` : ce que l'utilisateur courant peut faire sur cet enregistrement (droits, filtre d'écriture, état du workflow, gardes). `transitions` liste les transitions déclenchables maintenant.
- `_approval` : si un circuit d'approbation est en cours, `{ "transition": "valider", "circuit": "circuit-validation", "steps": [{ "label": "Chef de service", "status": "pending" | "approved" | "skipped" | "waiting", "by": "moussa", "at": "…" }], "canDecide": true }`.

En écriture, on envoie les seuls attributs à créer ou modifier ; une relation s'écrit `{ "id": "…" }`, `"…"` (l'identifiant) ou `null`. Les propriétés `_…` sont ignorées, sauf `_version`.

## Données

| Méthode et chemin | Effet |
|---|---|
| `GET /api/data/{module}/{Entité}` | Liste paginée |
| `POST /api/data/{module}/{Entité}` | Création → `201` et l'enregistrement |
| `GET /api/data/{module}/{Entité}/{id}` | Lecture |
| `PATCH /api/data/{module}/{Entité}/{id}` | Modification partielle → l'enregistrement |
| `DELETE /api/data/{module}/{Entité}/{id}` | Suppression (logique si l'entité a `softDelete`) → `204` |
| `GET /api/data/{module}/{Entité}/{id}/{relation}` | Liste des enregistrements liés (`oneToMany`, `manyToMany`), mêmes paramètres qu'une liste |
| `GET /api/data/{module}/{Entité}/defaults` | Enregistrement vierge avec les valeurs par défaut, pour un formulaire de création |
| `POST /api/data/{module}/{Entité}/validate` | Valide un enregistrement sans l'enregistrer → `200` `{ "errors": [...] }` |

### Paramètres d'une liste

| Paramètre | Rôle |
|---|---|
| `page` (défaut 1), `size` (défaut 20, maximum 200) | Pagination |
| `sort` | Tri : noms d'attributs séparés par des virgules, `-` devant pour décroissant ; chemins permis (`salle.nom`) |
| `q` | Recherche plein texte simple, insensible à la casse, sur l'attribut d'affichage et les attributs `text` |
| `filter` | Expression JSON Logic, encodée dans l'URL, limitée au sous-ensemble traduisible en requête (`docs/expressions.md`) |
| `fields` | Attributs à renvoyer, séparés par des virgules ; un chemin (`salle.nom`) ajoute la valeur dans l'objet de la relation |

Réponse : `{ "items": [ … ], "page": 1, "size": 20, "total": 134 }`.

Le filtre de l'appelant se **combine par ET** avec les filtres de droits : il ne peut jamais élargir ce que l'utilisateur voit. Un filtre ou un tri sur un attribut illisible pour l'utilisateur est refusé (`403`).

### Ordre des contrôles en écriture

1. Droit d'écriture sur l'entité, puis filtre d'écriture sur l'enregistrement existant (`403`, ou `404` si l'enregistrement n'est pas visible).
2. Attributs reçus : un attribut en lecture seule pour l'utilisateur, calculé, ou portant l'état du workflow est refusé (`403`, code `attribute-not-writable`) s'il change de valeur.
3. Valeurs par défaut (création), puis verrouillage optimiste (`409` si `_version` ne correspond plus).
4. Validation : types et options des attributs, contraintes du domaine, règles `validation` de l'entité. Toutes les erreurs sont renvoyées ensemble (`422`).
5. Filtre d'écriture sur l'enregistrement modifié : on ne peut pas faire sortir un enregistrement de son propre périmètre.
6. Enregistrement, événements de cycle de vie, attributs calculés recalculés dans la réponse.

## Workflow

| Méthode et chemin | Effet |
|---|---|
| `POST /api/data/{module}/{Entité}/{id}/transitions/{transition}` | Déclenche une transition → l'enregistrement |
| `GET /api/tasks` | Étapes d'approbation en attente pour l'utilisateur courant (`page`, `size`) |
| `GET /api/tasks/count` | `{ "count": 3 }` |

Corps d'une transition : `{ "values": { "commentaire": "Salle indisponible" }, "_version": 3 }`. `values` porte les attributs exigés par la transition (`requires`) ; ils sont enregistrés avec elle.

Refus : `403` (`transition-forbidden` : rôle ou approbateur), `409` (`transition-not-available` : état de départ ou garde `when`), `422` (attribut exigé manquant, validation).

Transition avec circuit d'approbation : chaque appel d'un approbateur de l'étape en cours enregistre son accord ; l'enregistrement ne change d'état qu'à l'accord de la dernière étape. La réponse porte `_approval` à jour.

Une tâche : `{ "id", "entity": "reservations:Reservation", "record": { "id", "_display" }, "transition": "valider", "transitionLabel": "Valider", "step": "Chef de service", "since": "…", "screen": "reservations/valider-reservation/reservation-validation" }`.

## Notifications et fichiers

| Méthode et chemin | Effet |
|---|---|
| `GET /api/notifications` | Notifications de l'utilisateur (`page`, `size`, `unread=true`) |
| `POST /api/notifications/{id}/read` | Marque comme lue |
| `POST /api/files` (multipart, champ `file`, paramètres `entity` et `attribute`) | Dépose un fichier → `{ "id", "name", "size", "contentType" }` ; contrôle `accept` et `maxSize` de l'attribut |
| `GET /api/files/{id}` | Télécharge, si l'utilisateur peut lire un enregistrement qui le référence |

## Métadonnées

| Chemin | Contenu |
|---|---|
| `GET /api/meta/public` | Anonyme : nom, libellé, version, thème, mode d'authentification |
| `GET /api/meta/session` | Utilisateur courant : identifiant, nom affiché, rôles applicatifs, rôles de module, enregistrement lié (`userEntity`) |
| `GET /api/meta/app` | Le modèle **vu par l'utilisateur courant** : menu, écrans, entités, énumérations, workflows, libellés |

`/api/meta/app` est ce qui permet à une interface générique d'afficher l'application sans code propre à celle-ci : le serveur y retire les fonctionnalités, écrans, composants (`roles`), entités et attributs auxquels l'utilisateur n'a pas droit. Forme : celle du modèle résolu (`docs/modele-resolu.md`), réduite, avec pour chaque entité et attribut `access` (`read` ou `write`).

## API déclarées (`feature.json`, rubrique `api`)

Les opérations déclarées par une fonctionnalité pour d'autres applications sont exposées sous `/api/services/{module}/{id}` (visibilité `internal`) et `/api/external/v{version}/{module}/{id}` (visibilité `external`), avec le même format d'enregistrement, restreint aux `fields` déclarés :

| `operation` | Méthode | Corps ou paramètres |
|---|---|---|
| `list` | `GET` | paramètres d'une liste |
| `read` | `GET …/{recordId}` | — |
| `create` | `POST` | enregistrement |
| `update` | `PATCH …/{recordId}` | enregistrement partiel |
| `delete` | `DELETE …/{recordId}` | — |
| `transition` | `POST …/{recordId}` | `{ "values": … }` |
| `custom` | `POST` | `inputs` → `outputs` (code à implémenter) |

Elles partagent droits, règles et workflow avec les écrans. Le document OpenAPI de l'application (`GET /api/openapi.json`) décrit l'ensemble du contrat ; il est produit depuis le modèle.

## Erreurs

Toutes les erreurs suivent la RFC 9457 (`application/problem+json`) :

```json
{
  "type": "https://fabrique.local/problems/validation",
  "title": "Données invalides",
  "status": 422,
  "code": "validation",
  "detail": "2 erreurs",
  "errors": [
    { "path": "fin", "code": "after", "message": "La fin doit être après le début" },
    { "path": "", "code": "rule", "rule": "reservations:pasDeChevauchement", "message": "La salle est déjà réservée sur ce créneau" }
  ]
}
```

| Statut | `code` | Cas |
|---|---|---|
| 400 | `bad-request` | Requête illisible, filtre non traduisible, attribut inconnu |
| 401 | `unauthenticated` | Pas d'authentification valide |
| 403 | `forbidden`, `attribute-not-writable`, `transition-forbidden` | Droit manquant |
| 404 | `not-found` | Enregistrement absent **ou invisible** pour l'utilisateur |
| 409 | `conflict` (verrou optimiste), `transition-not-available`, `in-use` (suppression d'un enregistrement référencé) | État incompatible |
| 422 | `validation` | Types, contraintes, règles de validation, attributs exigés |
| 500 | `internal` | Erreur inattendue ; `not-implemented` pour une partie « à implémenter » absente |

`errors[].path` est le nom de l'attribut (ou un chemin `lignes.2.quantite` dans une composition), vide pour une erreur portant sur l'enregistrement. `errors[].code` est celui de la contrainte (`required`, `maxLength`, `min`, `max`, `pattern`, `unique`, `notInPast`, `after`, `before`, `greaterThan`, `lessThan`, `between`, `requiredIf`, `expr`, `rule`, `format`, `reference`). Les messages sont en français, ceux du modèle quand il en donne.

## Mode essai

Un profil d'exécution réservé aux essais et à la vérification (jamais actif en production) ajoute :

| Méthode et chemin | Effet |
|---|---|
| `POST /api/essai/reinitialiser` `{ "fixtures": ["base"] }` | Vide les données et charge les jeux d'essai nommés ; renvoie la table des noms symboliques → identifiants |
| `POST /api/essai/horloge` `{ "instant": "2027-01-04T08:00:00Z" }` | Fige l'horloge de l'application (`null` pour la libérer) |
| `GET /api/essai/evenements` | Événements émis depuis la dernière réinitialisation (nom, version, charge utile, entité) |
| `GET /api/essai/notifications` | Notifications produites (destinataire, modèle, contenu) |
| `GET /api/essai/non-implementes` | Parties « à implémenter » sans implémentation |

C'est sur ce mode que s'appuie l'exécuteur de scénarios : même scénario, même résultat attendu, quelle que soit la cible.
