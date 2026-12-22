# Matrice des voies d'accès

> **Statut :** réalisée le 22 décembre 2026 (lot L4, recommandation SEC-01). La table est tenue par le code : [`src/fabrication/voies-acces.js`](../src/fabrication/voies-acces.js), comparée par `tests/voies-acces.test.js` aux routes des deux moteurs et à ce document. Une route ajoutée sans sa ligne et sans un contrôle nommé fait échouer les tests.

Elle répond à une question : **par où peut-on atteindre une donnée d'une application, et qu'est-ce qui prouve que chaque chemin refuse ceux qu'il doit refuser ?** Les contrôles sont ceux du rang 4 ([`fabrication.md`](fabrication.md), « Contrôles dérivés du modèle ») : ils se jouent en boîte noire sur chaque application fabriquée, refus compris.

## Voies de l'API

Toute voie qui n'est pas servie à tous répond `401` sans authentification (famille `anonyme`). Les voies des paramètres, des reprises et de la vérification d'un document n'existent que si le modèle en déclare.

| Méthode | Voie | Ce qui décide | Contrôles |
|---|---|---|---|
| `GET` | `/api/meta/public` | servie à tous : nom, charte, connexion | `anonyme` |
| `GET` | `/api/meta/assets/:empreinte` | servie à tous, pour le seul logo et la seule police du thème ; toute autre ressource est introuvable | `anonyme` |
| `GET` | `/api/meta/session` | sa propre identité et ses rôles qui valent | `portee`, `anonyme` |
| `GET` | `/api/meta/app` | fonctionnalités, entités, membres et écrans de ses rôles | `droits`, `portee`, `reference`, `anonyme` |
| `GET` | `/api/openapi.json` | les seules routes et entités de ses rôles | `voies`, `anonyme` |
| `GET` | `/api/data/:module/:entite` | droit de lire l'entité ; lignes de sa portée et de ses filtres | `droits`, `portee`, `reference`, `anonyme` |
| `POST` | `/api/data/:module/:entite` | droit de créer ; membres en écriture seulement ; enregistrements liés et fichiers qu'il lit | `droits`, `portee`, `validation`, `anonyme` |
| `GET` | `/api/data/:module/:entite/aggregate` | comme la liste : portée, filtres, attributs lisibles | `agregats`, `portee`, `reference`, `anonyme` |
| `GET` | `/api/data/:module/:entite/defaults` | droit de créer | `droits`, `anonyme` |
| `POST` | `/api/data/:module/:entite/validate` | droit de créer, ou de modifier l'enregistrement désigné, sans rien dire d'un enregistrement caché | `cloisonnement`, `portee`, `anonyme` |
| `GET` | `/api/data/:module/:entite/:id` | enregistrement visible, attributs lisibles | `cloisonnement`, `portee`, `anonyme` |
| `PATCH` | `/api/data/:module/:entite/:id` | enregistrement visible et modifiable, membres en écriture | `cloisonnement`, `portee`, `anonyme` |
| `DELETE` | `/api/data/:module/:entite/:id` | enregistrement visible, droit de supprimer | `cloisonnement`, `anonyme` |
| `POST` | `/api/data/:module/:entite/:id/transitions/:transition` | enregistrement visible, transition de ses rôles, état de départ, approbateur attendu | `transitions`, `cloisonnement`, `portee`, `exclusions`, `anonyme` |
| `POST` | `/api/data/:module/:entite/:id/transitions/:transition/validate` | comme la transition | `cloisonnement`, `anonyme` |
| `GET` | `/api/data/:module/:entite/:id/_history` | comme la fiche ; les seules valeurs que la fiche montre | `historique`, `anonyme` |
| `GET` | `/api/data/:module/:entite/:id/_changes` | enregistrement visible par un rôle qui a le droit `history` sur l'entité ; les seules valeurs que la fiche montre, et celles des lignes que la personne lit | `journal`, `anonyme` |
| `GET` | `/api/data/:module/:entite/_changes` | suppressions et exports : droit `history` sans filtre et sur toutes les structures | `journal`, `anonyme` |
| `GET` | `/api/data/:module/:entite/:id/_documents/:nom` | enregistrement visible par un rôle qui cite le document | `documents`, `anonyme` |
| `GET` | `/api/data/:module/:entite/:id/:relation` | enregistrement visible, relation lisible, puis portée de l'entité liée | `cloisonnement`, `anonyme` |
| `POST` | `/api/screens/:module/:ecran/validate` | écran d'une de ses fonctionnalités, droit de créer | `assistants`, `anonyme` |
| `POST` | `/api/screens/:module/:ecran/conditions` | écran d'une de ses fonctionnalités, enregistrement visible | `voies`, `cloisonnement`, `portee`, `anonyme` |
| `GET` | `/api/screens/:module/:ecran/export` | écran servi à la personne ; lignes et colonnes de ses listes | `exports`, `anonyme` |
| `GET` | `/api/tasks` | les étapes qui l'attendent | `personnel`, `exclusions`, `reference`, `anonyme` |
| `GET` | `/api/tasks/count` | le nombre des mêmes | `personnel`, `anonyme` |
| `GET` | `/api/notifications` | les siennes | `personnel`, `anonyme` |
| `GET` | `/api/notifications/count` | le nombre des siennes non lues | `personnel`, `anonyme` |
| `GET` | `/api/notifications/:id` | la sienne, où mène le lien d'un courriel ; celle d'autrui est introuvable | `personnel`, `courriels`, `anonyme` |
| `POST` | `/api/notifications/:id/read` | la sienne ; celle d'autrui est introuvable | `personnel`, `anonyme` |
| `POST` | `/api/files` | toute personne connectée ; type et taille de l'attribut nommé | `fichiers`, `anonyme` |
| `GET` | `/api/files/:id` | son déposant, ou qui lit l'attribut sur un enregistrement qui le porte ; jamais un spécimen de signature | `fichiers`, `documents`, `anonyme` |
| `GET` | `/api/documents/verification/:code` | toute personne connectée qui détient le code | `documents`, `anonyme` |
| `GET` | `/api/settings` | toute personne connectée, en lecture | `parametres-applicatifs`, `anonyme` |
| `PUT` | `/api/settings/:module/:nom` | droit d'écriture sur le paramètre | `parametres-applicatifs`, `anonyme` |
| `DELETE` | `/api/settings/:module/:nom` | droit d'écriture sur le paramètre | `parametres-applicatifs`, `anonyme` |
| `GET` | `/api/settings/:module/:nom/history` | droit d'écriture sur le paramètre | `parametres-applicatifs`, `anonyme` |
| `GET` | `/api/imports` | les reprises de ses rôles | `reprise`, `anonyme` |
| `POST` | `/api/imports/:module/:nom/check` | rôle qui cite la reprise, fenêtre ouverte | `reprise`, `anonyme` |
| `GET` | `/api/imports/:module/:nom/runs` | rôle qui cite la reprise | `reprise`, `anonyme` |
| `GET` | `/api/imports/:module/:nom/runs/:id` | rôle qui cite la reprise | `reprise`, `anonyme` |
| `POST` | `/api/imports/:module/:nom/runs/:id/apply` | rôle qui cite la reprise, opérateur du contrôle, fenêtre ouverte, même fichier et même plan | `reprise`, `anonyme` |
| `GET` | `/api/imports/:module/:nom/runs/:id/report` | rôle qui cite la reprise | `reprise`, `anonyme` |
| `GET` | `/api/replacements` | toute personne connectée, pour ceux qu'elle a donnés ou reçus ; ceux d'un module : rôle qui en gère les remplacements | `remplacements`, `anonyme` |
| `POST` | `/api/replacements` | toute personne connectée, pour sa propre absence ; pour autrui : rôle qui gère les remplacements du module | `remplacements`, `anonyme` |
| `GET` | `/api/replacements/candidates` | toute personne connectée, nom et identifiant seulement ; chercher une personne à remplacer : rôle qui gère les remplacements | `remplacements`, `anonyme` |
| `POST` | `/api/replacements/:id/stop` | la personne absente, son remplaçant, ou un rôle qui gère les remplacements du module | `remplacements`, `anonyme` |
| `toutes` | `/api/services/:module/:api` | API d'une de ses fonctionnalités, puis droits sur l'entité ; champs déclarés seulement | `voies`, `portee`, `anonyme` |
| `toutes` | `/api/services/:module/:api/:id` | la même règle, et l'enregistrement visible | `voies`, `anonyme` |
| `toutes` | `/api/external/:version/:module/:api` | comme une API interne, à la version déclarée | `voies`, `anonyme` |
| `toutes` | `/api/external/:version/:module/:api/:id` | comme une API interne, à la version déclarée | `voies`, `anonyme` |

Une condition d'affichage (`when`) n'est jamais une frontière : elle cache un composant, elle ne protège pas une donnée.

## Voies hors de l'API

| Voie | Ce qui décide | Vérifié par |
|---|---|---|
| `/api/essai/…` | servies en mode essai seulement ; l'application refuse de démarrer en essai avec une connexion réelle configurée | `SecuriteProductionTest`, `GardeDuModeEssaiTest` |
| Client web, `/sante` | servis à tous : aucune donnée de l'application | `SecuriteProductionTest` |
| `/actuator/…` | port de gestion séparé, jamais publié par le mandataire | essai d'exploitation (job « Exploitation » de la CI) |
| Appels sortants, événements, minuteurs | aucun n'est une entrée : ils agissent au nom du système, selon le modèle | familles `appels` et `minuteurs` |

## Ce que la matrice a révélé

Trois défauts, présents dans la référence comme dans `spring-react`, donc invisibles à leur comparaison. Ils sont corrigés dans les deux, et les contrôles de la famille `fichiers` les reverraient :

1. **Se faire servir le fichier d'autrui.** Rattacher à son propre enregistrement le fichier d'une autre personne, en citant son identifiant, le rendait lisible. L'identifiant ne se devine pas, mais rien d'autre ne protégeait. Une personne ne rattache plus qu'un fichier qu'elle lit ; sinon, « fichier inconnu ».
2. **Contourner le type et la taille.** Un fichier déposé sans nommer l'attribut échappait à `accept` et `maxSize`. Ils sont aussi vérifiés au rattachement.
3. **Extensions et familles de types.** Le schéma admet `.docx` et `image/*` dans `accept`, mais aucun fichier n'y répondait : tous étaient refusés.

Aucun contrôle n'exerçait jusque-là : les écritures sans authentification, les validations à blanc et les éléments liés d'un enregistrement caché, les API déclarées d'une application sans cloisonnement, l'OpenAPI de chacun, les notifications d'autrui et les fichiers joints.

## Limites

- Les contrôles vérifient que l'application applique le modèle. Un droit accordé à tort **dans** le modèle passe : c'est la relecture de la matrice des droits et les scénarios métier qui le voient.
- Une partie à implémenter s'exécute dans l'application, avec accès aux données : ses règles et sa relecture sont dans [`code-specifique.md`](code-specifique.md) (EXT-03).
- La taille maximale n'est exercée qu'une fois par valeur, et pas au-delà de 10 Mo.
- `dotnet-react`, en pause, n'a pas été repris : les trois défauts y restent, et les familles nouvelles les signaleront à sa reprise.
