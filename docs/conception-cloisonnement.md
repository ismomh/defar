# Conception : cloisonnement par structure

Document de conception du 8 décembre 2026. **Validé par Ismaël le 9 décembre 2026 : les quatorze décisions de la section 1 sont retenues telles que recommandées, dont la clé `includeDescendants` de la décision 8 et l'ordre en deux temps de la décision 13.** Il traite le chantier 4 de la note « seize chantiers ». Il suit l'ordre et les six décisions validés de [`programme-version-utilisable.md`](programme-version-utilisable.md). Il applique [`conception-capacites.md`](conception-capacites.md) et [`conception-parametres.md`](conception-parametres.md), validées (pour les paramètres : la décision 10 lève « 4 après le 5 », la décision 6 exclut toute valeur par structure).

**Ce qui vient de l'analyse du pilote, validée par Ismaël le 8 décembre 2026** ([`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), commit `ca6b79d`) : un seul axe, où le site est un niveau de la hiérarchie (décision 6) ; une condition de rattachement `for` sur un rôle (décision 12) ; les affectations explicites laissées à cette conception (décision 13) ; une nouvelle version de `rh-socle` (décision 17). Ces points sont acquis. Les décisions 2, 3 et 8 ci-dessous ne soumettent que ce qu'elles y ajoutent : les formes exactes de la portée (2), la place des antennes sous leur site, à confirmer sur l'organigramme réel (3), l'étendue de `for` et sa clé `includeDescendants`, qui **amende** la forme `scope: "descendants"` de l'analyse (8). La décision 13 tranche une contradiction d'ordre entre documents validés.

Les numéros de ligne sont ceux du commit `7798ab4`. Ceux de `src/assistant` et `src/studio` ont pu bouger avec l'étape 8 des primitives, réalisée depuis (commit `99cbae6`).

## 1. Décisions qui reviennent à Ismaël

Décision du 9 décembre 2026 : les quatorze recommandations sont retenues.

1. **Une portée par rôle, qui se compose par un « et » avec le filtre, à l'intérieur de chaque rôle. Elle ne fait que restreindre. Le système et les approbateurs ne changent pas.**
   Raison : les droits s'additionnent rôle par rôle (`moteur.js`:524-547). Un « et » sur la session annulerait un rôle transverse dès qu'un autre rôle est restreint ; un « ou » annulerait la restriction. Écarté : une portée globale à la session.
2. **Portées : `structure`, `descendants`, `{ "level": "<code>" }` et `all`. `{ level }` prend le sous-arbre de la structure de rattachement si elle est de ce niveau, sinon celui de son premier ancêtre de ce niveau. Une seule structure de rattachement par personne.** (Le principe est acquis : analyse, décision 6 ; seules les formes sont soumises.)
   Raison : `{ level }` est la forme générique de « même site », et le rattachement existe déjà (`Agent.structure`, obligatoire : `rh-socle/domain.json`:27). Écartées : les affectations explicites rôle × structure, plus justes mais plus lourdes, que le pilote n'exige pas (analyse, décision 13).
3. **Le site est un niveau de l'arbre : un site dépend de la DG, et ses antennes dépendent de lui. Le lien d'une antenne avec son service central n'est pas dans l'arbre.** (Le site comme niveau est acquis : analyse, décision 6 ; la place des antennes est soumise. Organisation fictive de l'analyse, l. 199.)
   Raison : avec une seule récursion par `parent`, `for: SITE-NORD` couvre tout le personnel du site. Mais « son chef de service » devient, par `managerOf`, le responsable de l'antenne, puis le chef de site, et non le chef du service central (`rules.managerOf.js`:8-12). Écarté : placer les antennes sous leur service et ajouter une relation `site` sur `Structure`, qui donne deux parents à tenir d'accord. **À confirmer sur l'organigramme réel du pilote avant l'étape 1**, puisque F3 en dépend.
4. **Le noyau connaît une forme, l'arbre, et sait calculer la portée. Une version de `rh-socle` déclare son organisation dans un bloc `organization` de `module.json`. Tout module qui écrit `dataScope`, `scope` ou `for` déclare une dépendance vers ce module, et le bloc ne nomme que des éléments exportés : les entités, et l'énumération des niveaux.**
   Raison : la « source » de `rh-socle` est faite de tables locales, et `source` est une chaîne que personne ne lit (`rules.schema.json`:52 ; `resolution.js`:273). Seul le noyau peut traduire la hiérarchie en SQL et restreindre `roleMembers`. Écartés : des règles `toImplement` réécrites pour chaque cible ; `organization` dans `app.json`, parce que c'est au fournisseur de décrire sa forme (`conception-capacites.md`, décision 8). **Amende `CLAUDE.md`** (section 2, « règles à source »).
5. **Écrire l'organisation est réservé aux rôles sans `for` et dont la portée, s'ils en ont une, est `all`. Cela couvre la création et la suppression d'une `Structure`, son `parent`, son niveau, sa clé, et `Agent.structure`. Personne ne modifie son propre rattachement. Une boucle dans `parent` est refusée à l'écriture. Dans la nouvelle version, `Structure` et `Agent` portent `audit`.**
   Raison : toute la portée repose sur ces données, que `rh-socle:administrateur` écrit (`rh-socle/roles.json`). Or le contrôle de périmètre ne porte que sur l'entité écrite (`moteur.js`:855, 978). Écarté : cloisonner `Agent` et `Structure`, ce qui empêcherait de choisir un agent. Administrer l'organisation reste une fonction de confiance, et le bon le dit.
6. **`behaviors.dataScope` nomme une relation vers-un, ou un chemin de telles relations (`agent.structure`), qui aboutit à l'entité de l'organisation. Avec un chemin, l'historique suit la personne réaffectée : l'ancien responsable perd la vue de ses anciennes demandes, et le nouveau voit le passé. Une relation directe fige la structure. L'enfant d'une composition d'une entité cloisonnée est cloisonné d'office par `<inverse>.<chemin du parent>`, accès direct compris.**
   Raison : `conges` rattache ses demandes par `agent.structure` (`examples/conges/modules/conges/domain.json`:226-231). Aujourd'hui, un enfant cité par un rôle se lit seul (`meta.js`:130-132 ; `moteur.js`:1118-1135). Écartés : la relation directe seule, qui obligerait à recopier la structure ; une opération de transfert ; refuser tout droit direct sur l'enfant, ce qui casserait des modèles valides.
7. **`scope` est obligatoire sur tout rôle qui touche une entité cloisonnée : il la lit ou l'écrit, il écrit une relation vers elle, ou il est désigné (approbateurs, destinataires, `roleMembers`) dans un circuit ou une réaction qui la touche.**
   Raison : une portée explicite oblige à penser le rôle transverse (`all`). Un rôle d'approbateurs n'a besoin d'aucun droit (`workflow.js`:38-42) ; sans `scope`, on n'aurait aucune portée à lui appliquer. Écartées : une portée par défaut, qui restreindrait en silence ; une portée par entité, qui s'écrit avec deux rôles.
8. **`for: { "structure": "<clé>", "includeDescendants": true }` filtre la liste des rôles de module d'une session. Ce filtre est recalculé à chaque requête, à la construction de la session, et dans `membresDuRole`. Tous les usages en héritent : fonctionnalités, API déclarées, `hasRole`, rôles des écrans, `moduleRoles`, transitions, parties à implémenter, `roleMembers`, droit d'écriture des paramètres. La clé est contrôlée contre le jeu d'essai, puis à chaque démarrage.** (La condition `for` est acquise : analyse, décision 12. Soumis ici : son étendue, et la clé `includeDescendants`, qui amende la forme de l'analyse.)
   Raison : les rôles servent partout par `session.roles` (`moteur.js`:342, 407, 588-592, 1527 ; `meta.js`:37, 91 ; `api.js`:89 ; `Meta.java`:93, 199-200). Dans la référence, ils sont fixés à l'inscription (`moteur.js`:173-176). Écartés : écarter le rôle dans `rolesSur` seulement, ce qui laisserait ouverts les écrans, `hasRole` et les API ; `for.scope` (analyse, l. 48), homonyme de la portée. **Amende `CLAUDE.md`** : l'accès dépend d'une donnée, et `roleMembers` cesse d'être une règle sans source.
9. **Canaux que le cloisonnement ferme en plus des filtres de rôle :**
   **(a)** Une relation écrite n'admet une cible que si elle est visible pour la session. Si la session n'a aucun rôle sur l'entité cible, la structure de la cible doit être dans la portée d'un rôle qui écrit la source. Sinon, la réponse est identique, octet pour octet, à celle d'un identifiant inexistant, y compris sur les trois validations à blanc.
   **(b)** Un chemin qui traverse une relation vers une entité cloisonnée : sa suite est omise (`fields`), ou il est refusé (`403` pour un filtre, un tri ou une colonne d'agrégat ; `400` pour une règle d'un filtre du client dont l'expression le traverse). Le validateur refuse un tel chemin dans le `search` d'un écran.
   **(c)** Les désignations par rôle sont réduites aux porteurs dont la portée couvre l'enregistrement de référence (section 6).
   **(d)** Une relation plusieurs-plusieurs ne sert que ses cibles visibles.
   Raison : ces canaux révèlent des données hors portée (`moteur.js`:727, 1071-1072, 1075-1087, 1165 ; `commun.js`:5-8). Écartés : tout fermer, y compris le libellé d'un lien, les calculs, l'unicité et le refus `in-use`, ce qui casserait l'affichage ; ne rien fermer.
10. **La portée se calcule en base dans `spring-react`, par un `WITH RECURSIVE`. Pour une liste ou un agrégat, c'est une condition SQL. Pour un seul enregistrement (fiche, périmètre, transition, pièce jointe), c'est un ensemble calculé une fois par requête. Dans la référence, elle se calcule en mémoire. Les deux chemins doivent coïncider. Les vecteurs `portee.json` fixent l'ensemble et l'appartenance d'un enregistrement donné.**
    Raison : l'accès à un enregistrement se calcule en mémoire (`Moteur.java`:782-790), et c'est lui que suivent la lecture et le périmètre (`Ecriture.java`:368, 518). Seules les listes et les agrégats passent par SQL (`moteur/Lecture.java`:253-262, 366-375). Écartés : une table de fermeture, à revoir au rang de charge (chantier 10) ; un `IN` calculé d'avance, qui lit tout l'organigramme.
11. **Deux capacités d'exécution : `organization/1` (rubrique et `for`) et `dataScope/1` (`dataScope` et `scope`), qui requiert la première. La rubrique n'est émise que si `organization/1` est requise. Un socle refuse tout modèle qui porte l'une de ces notions sans la capacité, y compris un modèle `/1`. La capacité de projet s'appelle `organization` (du noyau, au besoin) et entre à l'étape 2. `behaviors.dataScope` reste `notion-differee` jusqu'à l'étape 4.**
    Raison : on peut ainsi livrer `for` avant le cloisonnement des enregistrements. Aujourd'hui, `spring-react` retire `dataScope` en silence (`ChargeurModele.java`:149-153 ; `Meta.java`:164-165), et il ne contrôle les capacités qu'en `/2` (`ChargeurModele.java`:70-80). Écarté : une capacité de projet `dataScope`, que l'analyste activerait pour `for` alors que la notion est encore différée.
12. **Chaîne : une famille de contrôles `portee`, dont les attendus se calculent sur les données du jeu d'essai et les vecteurs, jamais en interrogeant un moteur. Il y a un contrôle et un mutant par canal, par usage de `for` et par forme de portée (section 10). Une erreur `jeu-essai-insuffisant`. Un projet d'épreuve fictif, `examples/epreuve-cloisonnement`.**
    Raison : la famille `cloisonnement` compare la liste et la fiche d'un même moteur (`controles.js`:330-356 ; depuis le découpage du 8 décembre 2026, `src/fabrication/controles/cloisonnement.js`) ; un oubli cohérent la passe. Écarté : se servir de `conges` ou de `suivi-achats`, dont les scénarios ne doivent pas changer.
13. **Ordre : les étapes 1 à 3 (organisation et `for`) ne dépendent pas du 5 et peuvent le précéder. Les étapes 4 à 6 (`dataScope`) viennent après le 5, l'un après l'autre. `rh-socle` sort en deux versions : celle du temps 1, sans bloc, puis celle qui porte `organization`, à l'étape 1.** C'est une contradiction à trancher (section 2).
    Raison : les étapes 1 à 3 ne touchent ni `Schema.java` ni `TraducteurFiltres.java`, que le 5 et le 4 partagent (programme, l. 37). La racine de `module.json` est fermée (`module.schema.json`:51). Écartés : tout le 4 après le 5 (analyse, l. 59), qui retarde F3 ; tout le 4 en parallèle du 5, avec un coût de fusion sur trois fichiers.
14. **Pilote : un F3 réservé à un site s'écrit avec `for` seul, donc avec les étapes 1 à 3 (section 4). `{ level }` et la décision 9c ne servent qu'à un formulaire offert sur chaque site, avec les approbateurs de chacun.**
    Raison : le pilote n'exige que le 4 réduit (analyse, l. 180). Si tous les enregistrements de F3 appartiennent à un site, aucun canal de la décision 9 n'y sert. Écarté : un « chef sécurité du site » par `{ level }`, qui demande `dataScope` (étapes 4 et 5).

## 2. Contradictions et corrections

**Avec `CLAUDE.md`**, à amender à l'étape 8 :
- **Règles à source** (décision 4). `CLAUDE.md`, `src/regles.js`:1-4 et `metamodele.md`:404 disent qu'elles viennent du catalogue. Le noyau parcourt désormais un arbre, mais seulement celui que déclare un module du catalogue, et il ne connaît aucune source. Texte proposé : « Le noyau sait restreindre par un arbre de structures déclaré par un module du catalogue ; les règles qui interrogent une source restent dans le catalogue. »
- **Accès par `roles.json` ; désignation par le nom** (décision 8). `for` garde l'accès dans `roles.json`, mais le fait dépendre d'une donnée, dont la clé n'est suivie par aucun renommage.
- **`roleMembers`, règle « sans source »** (décisions 8 et 9c). Elle dépendra de l'organigramme et du rattachement.
- **Références entre modules** : respectées par la dépendance et les exports qu'exige la décision 4.

**Entre documents validés : l'ordre du 5 et du 4.** La décision 10 des paramètres (`conception-parametres.md`:29, commit `2fdacbe`) et `CLAUDE.md` (« À faire », point 6) lèvent « 4 après le 5 ». L'analyse, validée ensuite (commit `ca6b79d`), garde « 5 puis 4 » (l. 59). Le programme (l. 18, ajouté par `ca6b79d`) dit « réalisation après le 5 », et sa l. 37 justifie l'enchaînement par trois fichiers partagés. La décision 13 propose de lever la dépendance de contenu pour les étapes 1 à 3 seulement, et de garder l'enchaînement pour les étapes 4 à 6. **Ismaël tranche.**

**Autres corrections**
- **`dataScope` est dit « différé », à tort.** `conception-agregats.md`:371 le dit « signalé », ce qu'il n'est pas (`conception-capacites.md`:34). `orientation.md`:121 promet un signalement qui n'existe pas. `spring-react` le retire dès le chargement : le record `Comportements` n'a pas de champ pour lui (`modele/Entite.java`:36).
- **Analyse, décision 17** : la règle de filtre « structure désignée = la mienne » reste dans la version du temps 1. Elle sert à choisir un agent (analyse, l. 81) et ne recouvre pas une portée. Là où elle imiterait la portée d'un rôle, `scope: "structure"` la remplace après l'étape 4.
- **Différé** : une notion nouvelle s'inscrit au différé dans le commit de son schéma (`conception-capacites.md`:162). Ici, chaque schéma arrive avec son exécution dans la référence (section 12), et le bloc `organization` seul ne promet rien.
- **`conception-capacites.md`:90** : `rh-socle` ne porte pas de bloc `activation`, mais il portera `organization`. Son point d'extension `add` (`module.json`:25) est inexécutable (`resolution.js`:113-115) : un niveau demande donc une version.
- **Lignes qui ont glissé** : `validateur.js`:431-433 (programme, l. 129) est aujourd'hui à 448-450 ; `ChargeurModele.java`:114-118 ou 117-118 (`conception-capacites.md`:43 et 154 ; analyse, l. 134) est aujourd'hui à 149-153.

**Affirmations de la note à corriger**
- « Le validateur signale `dataScope` » : faux (programme, l. 129).
- « Rien ne garantit qu'un agrégat respecte le cloisonnement » : faux. Un agrégat porte sur une liste (`src/execution/agregats.js`:216-229), et la famille `agregats` le vérifie (`controles.js`:494 ; depuis le découpage du 8 décembre 2026, `src/fabrication/controles/agregats.js`).
- « Les approbateurs se cherchent dans la structure de l'enregistrement » : non, un rôle désigne tous ses porteurs (`workflow.js`:244 ; `MoteurDeWorkflow.java`:399-400).
- « S'applique aux tâches et aux API déclarées » : vrai pour les API déclarées, sauf `custom`, qui lit sans droits (`api.js`:108-117). Une tâche suit le login de l'approbateur désigné (`workflow.js`:212-239).
- « À la création, la structure prend celle de l'utilisateur » : cela ne vaut que pour une relation directe. Point 3, « les anciens enregistrements restent » : un chemin fait l'inverse (décision 6).
- Point 2, « groupes du fournisseur d'identité » : l'annuaire ne garde que des rôles (`Annuaire.java`:27).

## 3. Ce que garantit le cloisonnement

Soit une entité cloisonnée E et une personne U. Un rôle de U ne compte pour un enregistrement de E que si deux conditions sont réunies : la structure de l'enregistrement est dans la portée de ce rôle pour U, et le filtre du rôle le montre. Ce qui en découle ne change pas : visibilité, cumul des droits, niveau des membres, périmètre (`execution.md`:79-88).

| Cas | Effet |
|---|---|
| Rôle `all` | aucune restriction |
| Rôle `for` d'une personne hors de la structure | le rôle n'existe pas pour elle, nulle part (décision 8) |
| Personne sans fiche, ou fiche sans structure | un rôle restreint ne voit rien (`moteur.js`:475-478) ; un rôle `for` ne vaut pas |
| Enregistrement sans structure | vu des seuls rôles `all` |
| Système, réactions, parties à implémenter, `forEach` | voient tout (`execution.md`:89) |
| Approbateur désigné, même ancien | lit l'enregistrement hors de sa portée (`workflow.js`:38-42) |

**Pourquoi les filtres de rôle ne suffisent pas.**
1. **Pas de hiérarchie.** Il faut l'écrire à la main, en mémoire, en lisant toutes les structures (`roles.responsable.DemandeAchat.js`:5-18). `sameStructureAs` ne compare qu'à la structure directe (`rules.sameStructureAs.js`:6-8).
2. **Pas de « même site ».** `map` sur `[{ "currentUser": [] }]` lit bien la structure, mais `map` n'est pas traduisible dans un filtre de rôle (`evaluation.js`:535-537).
3. **Pas de déclaration unique** : il faut une règle par rôle et par entité, sans garde contre l'oubli.
4. **Des canaux leur échappent** (décision 9) : on peut rattacher tout enregistrement existant (`moteur.js`:727) ; un chemin n'est contrôlé que membre par membre (`moteur.js`:567-586) ; un rôle désigne tous ses porteurs (`evenements.js`:226).

**Exemple fictif**, d'après l'organisation de l'analyse (l. 199) et la décision 3.
- La `DG` a pour enfants trois directions, chacune avec ses services (par exemple `DIR-2`, avec `SVC-LOG` et `SVC-SEC`), le service cartes et le service contrôle, et les sites `SITE-NORD`, `SITE-SUD` et `SITE-EST` (niveau `site`).
- Chaque site a trois antennes : `ANT-PERS-N`, `ANT-LOG-N` et `ANT-SEC-N` pour le Nord.

Pour U rattaché à `ANT-SEC-N` :
- `structure` donne `ANT-SEC-N`, et `descendants` y ajoute ce qui en dépend ;
- `{ "level": "site" }` donne le sous-arbre de `SITE-NORD`, et `all` donne tout.

Une personne rattachée à `SITE-NORD` même a aussi ce sous-arbre (« ou soi-même »). Une personne rattachée à `SVC-SEC` n'a aucun site, donc `{ level: site }` ne lui donne rien.

## 4. Le pilote : étapes 1 à 3

Seul ce qui suit sert à F3 réservé au site Nord.
- `rh-socle`, d'abord dans la version du temps 1, puis dans celle qui porte `organization`.
- Deux rôles :
  ```json
  "demandeur-nord":     { "label": "Demandeur du site Nord", "for": { "structure": "SITE-NORD" },
                          "features": ["demander-acces"], "entities": { "DemandeAcces": "write" } },
  "chef-securite-nord": { "label": "Chef sécurité du site Nord", "for": { "structure": "SITE-NORD" },
                          "features": ["valider-acces"], "entities": { "DemandeAcces": "read" } }
  ```
- Le circuit désigne `{ "role": "chef-securite-nord" }`, réduit par `for` dans `membresDuRole`. « Son chef de service » reste `managerOf` (décision 3).
- La capacité `organization` est activée.
- Dans le jeu d'essai, une personne est rattachée sous `SITE-NORD` et une autre au-dehors.

Rien de `dataScope`, de `scope` ni de la décision 9 n'est nécessaire.

## 5. Formes source

**`rh-socle`, version qui porte l'organisation.** La contrainte `^1.4` des exemples reste satisfaite (`gestion-salles/app.json`:12). La version apporte :
- une énumération `NiveauStructure` (`direction`, `service`, `site`, `antenne`, `unite`), exportée, et un attribut facultatif `niveau` ;
- `scope: "all"` sur `administrateur` ;
- le bloc :

```json
"organization": { "entity": "Structure", "parent": "parent", "level": "niveau",
                  "members": { "entity": "Agent", "structure": "structure" } }
```

Ce bloc est refusé dans un module local. Un projet en a un au plus, et son entité `members` doit être celle de `app.auth.user` (`app.schema.json`:108-119). Un `{ "level": "site" }` se lit comme un code de `rh-socle:NiveauStructure`.

**Entité** : `"behaviors": { "dataScope": "beneficiaire.structure" }`. Une relation directe (`"structure"`) prend par défaut, à la création, la structure de l'utilisateur.

**Rôle après le pilote** : `"chef-securite": { "label": "Chef sécurité", "scope": { "level": "site" }, "entities": { "DemandeAcces": "read" } }`. Un rôle d'application hérite de tout cela par `includes`.

## 6. Où le cloisonnement s'applique

| Canal | Avec la portée | État actuel |
|---|---|---|
| Rôles de la session : fonctionnalités, API déclarées, `hasRole`, écrans, `moduleRoles`, parties à implémenter | filtrés par `for` | `moteur.js`:342, 407, 588-592, 1527 ; `meta.js`:37, 91 ; `api.js`:89 |
| Liste, recherche, tri, filtre, calendrier, export CSV, choix d'une relation | lignes visibles seulement | `moteur.js`:1118-1166 |
| Fiche ; route `/{id}/{relation}` | `404` hors portée ; cibles restreintes | `moteur.js`:1026-1043 ; `api.js`:153-161 |
| Plusieurs-plusieurs servie dans la fiche | **nouveau** : cibles visibles seulement | `moteur.js`:1071-1072 |
| Création, modification | périmètre existant | `moteur.js`:855, 978 ; `Ecriture.java`:368, 518 |
| Transition | **nouveau** : `403` si son `set` sort la structure de la portée | `moteur.js`:1483-1488 |
| Relation écrite, et les validations à blanc | **nouveau** : décision 9a | `moteur.js`:727 ; `api.js`:147, 152, 163 |
| Chemins (`fields`, filtre, tri, colonnes d'agrégat, `search`, règle d'un filtre client) | **nouveau** : décision 9b | `moteur.js`:567-586, 1165 ; `commun.js`:5-8 |
| Agrégats | candidats d'une liste | `agregats.js`:216-229 |
| Désignations par rôle | **nouveau** : porteurs qui satisfont `for` et dont la portée couvre l'enregistrement de référence | ci-dessous |
| Tâches, notifications, pièces jointes | suivent la désignation et la visibilité | `workflow.js`:212-239 ; `moteur.js`:1572-1587 |

**L'enregistrement de référence**, pour chaque désignation :
- approbateurs d'une étape : l'enregistrement du circuit (`workflow.js`:244) ;
- `notify` d'un circuit : son enregistrement (`workflow.js`:410-412) ;
- `notify` d'un abonnement : `ev.entity` et `ev.record` si l'entité est cloisonnée ; sinon, seul `for` réduit (`evenements.js`:149) ;
- `roleMembers` : la vue de l'appel, qui porte son entité (`moteur.js`:255, 370).

Sans enregistrement cloisonné, par exemple pour un `job`, seul `for` réduit. Un rôle qui ne retient personne déclenche `onNoApprover`.

**Ce qui reste ouvert**, écrit au bon dans « Hors du champ » :
- le libellé `_display` d'un lien (`moteur.js`:1066-1068) ;
- les calculs qui comptent hors portée (`moteur.js`:246-293) ;
- l'unicité (`moteur.js`:745), et le refus `409 in-use`, qui révèle qu'un enregistrement hors portée désigne la cible (`moteur.js`:1003-1004) ;
- les parties à implémenter, les API `custom` et les règles de filtre `toImplement` appelées par un filtre du client ;
- les conditions `when`, qui ne rendent que des booléens ;
- la lecture par un ancien approbateur ; les noms dans `_audit` et `_approval` ;
- le contenu des notifications adressées par une expression ou une règle : elles sont rendues avec les valeurs de l'enregistrement (`evenements.js`:226-229, 265-280). Comme un approbateur `managerOf`, c'est une désignation voulue par l'analyste.

## 7. Exécution

**Sémantique commune** (`execution.md`, « Droits et cloisonnement ») :
- la portée se calcule à chaque requête, et `descendants` est la fermeture par `parent` ;
- `{ level }` prend la structure de rattachement ou son premier ancêtre de ce niveau ;
- le calcul s'arrête sur une boucle, car des données chargées en SQL peuvent en contenir malgré la garde de la décision 5 ;
- la structure d'un enregistrement est vide si un maillon du chemin est vide.

**Référence.**
- `session()` (`moteur.js`:182-186) et `membresDuRole` (l. 189-191) filtrent les rôles par `for`, au lieu de les figer dans `inscrire` (l. 173-176).
- Un module `portee.js` est appelé dans le filtre de chaque rôle (l. 526-532), avec un cache par rôle pour une liste.

**`spring-react`.**
- `sessionDe` (`Moteur.java`:248-257), déjà appelé à chaque requête, et `membresDuRole` (l. 277-285) filtrent par `for`. `membresDuRole` joint l'annuaire à la fiche par le login.
- Pour une liste ou un agrégat, la condition de chaque rôle (`moteur/Lecture.java`:253-262, 366-375) prend un `AND` :
  ```sql
  s.structure_id IN (WITH RECURSIVE d(id) AS (SELECT ? UNION SELECT c.id FROM structure c JOIN d ON c.parent_id = d.id) SELECT id FROM d)
  ```
- Pour un seul enregistrement, `acces` (`Moteur.java`:782-790) teste l'appartenance de la structure de la vue à l'ensemble de la même requête, calculé une fois par requête.
- Le chemin du `dataScope` devient des jointures (`spring-react.md`:199-200) : le validateur exige des relations vers-un, donc aucun repli en mémoire n'est nécessaire.

**Seconde cible.** `execution.md`, `modele-resolu.md` et `tests/vecteurs/portee.json` suffisent. Les vecteurs couvrent une boucle, une profondeur 4, une orpheline, un niveau absent et un rattachement au niveau même. Ils donnent l'ensemble par portée et l'appartenance d'enregistrements donnés.

## 8. Modèle résolu et capacité

- **Rubrique `organization`**, après `moduleRoles` : `{ module, entity: "rh-socle:Structure", parent, level, members: { entity: "rh-socle:Agent", structure } }`. Elle n'est émise que si `organization/1` est requise, et elle ne s'ajoute qu'aux rubriques de `/2` (`moteur.js`:27-31 ; `ChargeurModele.java`:62-67).
- `behaviors.dataScope` devient un tableau de segments, et `moduleRoles[r]` gagne `scope` et `for`.
- **`capacitesRequises`** (`primitives.js`:284-292) ajoute `organization/1` si un rôle porte `for`, et les deux capacités si une entité porte `dataScope`. Le modèle passe alors en `/2` (`resolution.js`:445-455).
- **Chargeurs** : ils refusent `dataScope`, `scope`, `for` et `organization` sans la capacité, y compris en `/1`.
- **À tenir** : `CAPACITES` (`primitives.js`:278), `Modele.CAPACITES` (`Modele.java`:52), le record `Comportements`.
- **Sortie du différé** : le commit de l'étape 4 retire `behaviors.dataScope` de `NOTIONS_DIFFEREES` et inverse la sonde (`conception-capacites.md`:162).
- **Capacité de projet** (`CAPACITES_DU_NOYAU`, étape 2) :
  - `organization`, « Organisation et cloisonnement », `level: "onDemand"`, `requires: []` ;
  - `execution` : `["organization/1"]`, puis `"dataScope/1"` à l'étape 4 ;
  - usage : `for`, `scope` ou `dataScope` ;
  - `exploitation` : « L'organigramme et le rattachement sont des données de l'application, écrites par les seuls rôles transverses. Une personne sans fiche ou sans structure ne voit aucun enregistrement cloisonné. » ; « Un changement de rattachement, ou le déplacement d'une structure, change la portée de la personne ou de tout le sous-arbre dès la requête suivante. »

## 9. Outillage

**Validation**, qui remplace le contrôle de `validateur.js`:448-450 :

| Code | Quand |
|---|---|
| `reference-inconnue` (existant) | segment de `dataScope` inconnu |
| `capacite-non-activee` (existant) | `for`, `scope` ou `dataScope` sans la capacité `organization` |
| `cloisonnement-sans-organisation` | aucun module du projet ne porte `organization` |
| `dependance-non-declaree`, `entite-non-exportee`, `element-non-exporte` (existants, `validateur.js`:341, 351, 246) | dépendance ou export manquant (décision 4) |
| `cloisonnement-chemin-invalide` | chemin qui n'est pas fait de relations vers-un, ou qui n'aboutit pas à l'entité de l'organisation |
| `composant-sans-inverse` | enfant de composition d'une entité cloisonnée sans relation inverse |
| `portee-non-declaree` | rôle sans `scope` dans un cas de la décision 7 |
| `organisation-ecrite-par-role-restreint` | rôle qui écrit l'organisation avec `for` ou une portée autre que `all` |
| `chemin-traverse-cloisonnement` | chemin `search` d'un écran qui traverse une relation vers une entité cloisonnée |
| `niveau-inconnu` ; `organisation-incoherente` | `{ level }` hors de l'énumération ; bloc invalide, deux organisations, ou `members` différent de `auth.user` |
| `structure-inconnue`, `jeu-essai-insuffisant` (validateur d'exécution) | clé de `for` absente du jeu d'essai ; jeu d'essai trop pauvre (section 10) |

**Cascade.** Sur un même lieu, seul le premier code applicable de cet ordre sort : `reference-inconnue`, `capacite-non-activee`, `cloisonnement-sans-organisation`, `dependance-non-declaree`, puis les autres. Avant l'étape 4, `notion-differee` tient pour `dataScope` la place de `capacite-non-activee` (`conception-capacites.md`:126, 228). Une portée sans effet est une entrée du relevé (`conception-capacites.md`, décision 4).

**Renommage.** `references.js`:60 passe du genre « membre » au genre « chemin ». Un code de niveau rejoint les trous du chantier 8. En production, une clé de `for` absente de la base donne au démarrage l'avertissement « le rôle ne vaut pour personne ».

**Comparaison et studio.** Exemples de phrases : « Les demandes d'accès sont désormais cloisonnées par la structure du bénéficiaire. » ; « Le rôle Chef sécurité voit son site entier. » Dans le studio, la matrice des rôles (`vues-droits.js`) gagne une colonne « Portée » et un badge « réservé à … ».

**Opérations typées** (après l'étape 8) : `cloisonnerEntite`, `decloisonnerEntite`, `definirPortee` et `conditionnerRole { role, structure, includeDescendants? }`. Elles échouent en nommant `activerCapacite` si la capacité n'est pas activée.

## 10. Chaîne et bon

- **Personas.** Ils sont rattachés par leur fiche `Agent`, sans champ nouveau (`trial.schema.json`:50 ; `validateur-execution.js`:466-477).
- **`jeu-essai-insuffisant`.** Pour chaque rôle restreint, le jeu d'essai doit compter :
  - deux structures sœurs et une fille, avec au moins un enregistrement de chaque entité cloisonnée dans chacune ;
  - deux personas du rôle, un dans chaque sœur ;
  - pour `{ level }`, une cousine du même site et un autre site, avec un enregistrement dans chacun.

  Pour `for`, il faut une personne rattachée sous la structure et une autre au-dehors.
- **Attendus.** La chaîne les calcule à partir des données du jeu d'essai, du chemin `dataScope` et de la fonction des vecteurs, sans interroger le moteur contrôlé. Les scénarios n'ont besoin d'aucune étape nouvelle (`scenarios.schema.json`:106, 166-176).
- **Famille `portee`**, où chaque contrôle a son mutant :

| Canal | Contrôle (persona de la sœur A) | Mutant |
|---|---|---|
| Liste, `q`, tri, filtre, calendrier, export | lignes = attendu | portée oubliée dans la liste |
| Fiche, `/{id}/{relation}`, plusieurs-plusieurs | `404` sur B ; cibles de B absentes | portée oubliée dans `acces` |
| Création, modification, `set` d'une transition | `403` hors portée | périmètre sans portée |
| Relation écrite, trois validations à blanc | corps identique à celui d'un identifiant inexistant | cible jugée sur l'existence |
| Chemins (`fields`, filtre, tri, colonnes, règle de filtre) | suite omise, `403` ou `400` | contrôle membre par membre |
| Agrégats ; `GET /files/{id}` | compte = attendu ; `404` sur B | agrégat sur tout ; fichier sans portée |
| Désignations (circuit, `notify`, `roleMembers`) | porteurs = attendu | `membresDuRole` sans portée ni `for` |
| `for` : fonctionnalités, API, `hasRole`, écrans, `moduleRoles` | absents hors de la structure | `for` appliqué dans `rolesSur` seul |
| Formes | `structure` exclut la fille ; `descendants` voit la fille, pas la sœur ; `{ level }` voit la cousine, pas l'autre site | `structure` pris pour `descendants` ; `{ level }` sans « soi-même » |
| Écriture de l'organisation | `403` sur son propre rattachement ; `422` pour une boucle | garde absente |

- **Bon.** Une ligne « Cloisonnement par structure » (entités, rôles, portées, canaux vérifiés), et les lignes « Hors du champ » de la section 6.

## 11. Compatibilité et migration

- Les quatre projets restent valides sans modification, et `grep dataScope examples` est vide. Leurs modèles restent en `/1`, car la rubrique n'est émise que sur besoin (décision 11). Ils ne changent que par l'attribut facultatif de `rh-socle`. Il faut donc régénérer les modèles embarqués (`tests/primitives-resolution.test.js`:197-198), et la colonne s'ajoute par `ADD COLUMN` (`spring-react.md`:453).
- Un rattachement changé vaut dès la requête suivante (décision 6 pour l'historique). Déplacer un enregistrement n'est permis que s'il reste modifiable par son auteur.
- Si l'on cloisonne une entité qui a déjà des données par une relation nouvelle, les enregistrements existants n'ont pas de structure : seuls les rôles `all` les voient. La migration le signale en « À SAVOIR », avec un décompte et un `UPDATE` proposé ; le détail relève du chantier 8.

## 12. Ordre de réalisation

Ce chantier vient après les capacités (rang 2), le découpage de `controles.js` (rang 4) et l'étape 8. Les étapes 4 à 6 viennent aussi après le 5 (décision 13). Chaque étape finit avec `npm test` vert et les quatre projets inchangés. La version du temps 1 de `rh-socle` (catalogue seulement) peut sortir avant tout cela.

1. **Spécification, vecteurs, schéma et validation du bloc `organization`** ; version de `rh-socle` qui le porte ; modèles embarqués.
2. **`for`** (schéma, validateur, référence), décision 5, `organization/1`, capacité de projet.
3. **`for` dans `spring-react`** ; projet d'épreuve ; famille `portee` pour `for`. **F3 réservé à un site est alors possible.**
4. **`dataScope` et `scope`** (schémas, validateur, référence), canaux de la décision 9, `dataScope/1`, sortie du différé.
5. **`dataScope` dans `spring-react`** : `WITH RECURSIVE`, ensemble par requête, jointures, canaux.
6. **Chaîne** : contrôles sur `dataScope`, mutants, `jeu-essai-insuffisant`, bon.
7. **Outillage** : renommage, comparaison, opérations, studio.
8. **Documents** : `CLAUDE.md`, `orientation.md`:121, `conception-agregats.md`:371, `conception-capacites.md`:90 et 154, programme l. 18, analyse l. 48.

## 13. Hors champ

- les affectations explicites et les rattachements multiples ; un second axe (décision 3) ;
- les groupes du fournisseur d'identité ; une valeur de paramètre par structure ;
- les canaux restés ouverts (section 6) ; le cloisonnement d'`Agent` et de `Structure` ;
- les données sensibles (E19, chantier 23) ; la table de fermeture.

Les rapports (2) et la reprise (3) reprendront la portée dans leurs conceptions.

## 14. Tests attendus

- **Schémas** : cas valides (chaque forme de `scope`, `for` avec ou sans `includeDescendants`, chemin, `organization`) et invalides (portée inconnue, `for` sans structure, bloc dans un module local).
- **Validateur**, par mutation, avec `examples/catalogue`, dont `rh-socle` passe à la nouvelle version (`tests/validateur.test.js`:15). On attend une seule anomalie par code, selon la cascade. La mutation l. 96-97 garde sa seule `reference-inconnue`. `cloisonnement-sans-organisation` se teste avec un catalogue de test sous `tests/projets/` qui garde `rh-socle` 1.4.2.
- **Vecteurs** `portee.json`, joués par les deux moteurs.
- **Exécution** :
  - cumul d'un rôle `all` et d'un rôle restreint ; personne sans fiche ; enregistrement sans structure ;
  - création hors portée ; transition dont le `set` sort de la portée ;
  - relation vers une cible hors portée, sur l'écriture et à blanc ; chemin omis ; plusieurs-plusieurs ;
  - désignations réduites et `onNoApprover` ;
  - `for` sur chaque usage de la décision 8, dont un changement de rattachement d'une requête à l'autre ;
  - écriture de l'organisation refusée.
- **Résolution** : `/1` inchangé ; `/2` avec `organization/1` seule, puis avec les deux capacités ; refus par un chargeur qui ne les connaît pas ; refus d'un `/1` qui porte `dataScope`.
- **Chaîne et outillage** : famille `portee` et ses mutants ; lignes du bon ; renommage d'un segment ; opérations et refus sans activation.

## 15. Points douteux

- **L'organigramme réel du pilote**, hors de ce dépôt, peut contredire la décision 3.
- **L'énumération des niveaux, fixée par `rh-socle`.** Un niveau propre à une organisation demandera une nouvelle version. Une liste de référence serait plus souple, mais ses codes seraient des données, comme la clé de `for`.
- **Le coût de la décision 9b dans `spring-react`**, à mesurer à l'étape 5.
- **Le défaut de structure à la création.** C'est un comportement du noyau, sans expression : `currentUser` rend la fiche, non sa structure.

## Notes de réalisation

*Étape 1 réalisée le 9 décembre 2026.* Spécification : [`metamodele.md`](metamodele.md) (« Organisation », bloc `organization`, formes de la portée, ce qui s'en servira par étapes ; une ligne dans « Sécurité » et dans « Descripteur de module »), [`schemas.md`](schemas.md) (« Organisation »), [`validateur.md`](validateur.md) (« Organisation »), [`modele-resolu.md`](modele-resolu.md) (rubrique `organization` et capacités `organization/1`, `dataScope/1`, spécifiées et marquées « à venir » ; exemple de `modules` en 1.5.0), [`execution.md`](execution.md) (« Portée d'un rôle », sémantique commune garantie) ; [`contrat-api.md`](contrat-api.md) ne change pas (aucune route ni réponse nouvelle). Schéma : bloc `organization` de `module.json` (`$defs/organization` : `entity`, `parent`, `level` facultatif, `members.entity`, `members.structure`). Validation : `src/validateur-organisation.js` (`verifierOrganisation`, appelé après les modules ; codes `organisation-incoherente` et les existants `reference-inconnue`, `entite-non-exportee`, `element-non-exporte`, une seule anomalie par bloc). Évaluateur de référence de la portée : `src/portee.js` (`indexerOrganisation`, `descendantsDe`, `ancetreDeNiveau`, `ensembleDePortee`, `dansLaPortee`, `structureDe`, `appartient`), qu'aucun droit n'emploie encore. Vecteurs : `tests/vecteurs/portee.json` (deux organisations fictives, 30 ensembles et 28 appartenances : chaque forme, rattachement absent, enregistrement sans structure, chemin et maillon vide, boucle de deux structures et structure parente d'elle-même, orpheline, profondeur 4, niveau absent, rattachement au niveau même), décrits dans `tests/vecteurs/README.md`. Catalogue : `rh-socle` 1.5.0 (bloc `organization`, énumération exportée `NiveauStructure`, attribut facultatif `Structure.niveau`, `behaviors.audit` écrit sur `Structure` et `Agent`) ; catalogue de test `tests/projets/catalogue-sans-organisation/` (`rh-socle` 1.4.2) et son assembleur `tests/projets/catalogue-sans-organisation.js`. Renommage : les cinq références du bloc entrent dans `REFERENCES_NOYAU` (`src/references.js`). Aucun projet d'exemple ne change (contraintes `^1.4` satisfaites), aucun `scenarios.json` non plus. Tests : `tests/portee.test.js` (vecteurs et forme du fichier, portée inconnue, enregistrements liés, noms de champs du bloc, maillon par identifiant), `tests/validateur-organisation.test.js` (une mutation par cas : six `reference-inconnue`, deux `entite-non-exportee`, une `element-non-exporte`, huit `organisation-incoherente` : bloc local, clé, parent vers une autre entité, parent obligatoire, niveau, rattachement, `auth.user`, deux organisations ; trois acceptations : parent qualifié, sans niveau, sans `auth.user` ; renommage ; compatibilité des quatre projets qui dépendent de `rh-socle`), cas de schéma `tests/valides/module/organisation*.json` (2) et `tests/invalides/module/organisation-*.json` (4) ; `tests/validateur.test.js` : la mutation « version du catalogue hors contrainte » passe de `^1.5` à `^1.6`. Preuves : `npm test` 3007 tests, 3005 réussis, 2 ignorés, aucun échec (2910 avant) ; les cinq projets valides à zéro anomalie avec `examples/catalogue`, scénarios verts (22, 45, 35, 11, 126) ; avec `rh-socle` 1.4.2, les modèles résolus de gestion-salles, suivi-achats, conges et guichet-epreuve sont identiques octet pour octet à ceux d'avant l'étape ; avec la 1.5.0, ils ne changent que par la version de `rh-socle`, l'énumération `rh-socle:NiveauStructure` et le membre `niveau` de `rh-socle:Structure` (epreuve-primitives ne change pas). Modèles embarqués de `spring-react` régénérés (`outils/modeles-de-test.sh`) : les trois `modele.json` des applications et les quatre du socle qui contiennent `rh-socle` (dont celui des paramètres), plus `gestion-salles/openapi/fatou.json` et `parametres/{meta,openapi}/fatou.json` (schéma et regroupements de `Structure` avec `niveau`) ; ceux des applications sont identiques (`cmp`) aux modèles résolus. La migration d'une base de l'ancien modèle de gestion-salles au nouveau est automatique : `ALTER TABLE "rh_socle_structure" ADD COLUMN "niveau" text CONSTRAINT "ck_rh_socle_structure_niveau" CHECK (…)`. Suite Maven : 1317 tests du socle et 2 des applications, verts, après l'ajout de cette contrainte `CHECK` aux attendus de `SchemaSqlTest` ; les quatre applications fabriquées sur `spring-react` restent « conformes avec réserves ». **Écarts de réalisation** :
- **Codes de niveau en majuscules.** Les codes d'énumération suivent `^[A-Z][A-Z0-9_]*$` (`domain.schema.json`, `enumCode`) : `NiveauStructure` vaut `DIRECTION`, `SERVICE`, `SITE`, `ANTENNE`, `UNITE`, et la portée s'écrira `{ "level": "SITE" }`, non `{ "level": "site" }` (sections 3 et 5).
- **`scope: "all"` sur `rh-socle:administrateur`** (section 5) attend l'étape 4 : le schéma des rôles n'a pas encore `scope`, et le porter changerait `moduleRoles`. La version de `rh-socle` qui l'ajoutera se décidera à l'étape 4.
- **`audit`** valait déjà `true` par défaut sur `Structure` et `Agent` : il est écrit explicitement (décision 5), sans changer le modèle résolu.
- **`level` facultatif dans le bloc.** La section 5 le montre toujours ; sans lui, l'arbre sert `structure`, `descendants` et `all`, et `{ level }` sera refusé à l'étape 4 (`niveau-inconnu`).
- **Clé et parent, précisés.** Le bloc ne nomme pas la clé (elle est celle de l'entité) ; le validateur exige une clé de texte, puisqu'elle désignera une structure dans `for`. Il exige aussi que `parent` soit facultatif : une racine n'en a pas.
- **Bloc dans un module local : `organisation-incoherente`.** La section 9 ne lui donne pas de code ; il entre dans « bloc invalide », sans code nouveau du genre d'`activation-hors-catalogue`. La section 14 le range parmi les schémas, mais le schéma ne connaît pas l'origine du module : c'est un cas du validateur.
- **`members` différent d'`auth.user`** : l'anomalie va sur `app.json` `/auth/user/entity`, ce que l'analyste écrit (le module du catalogue ne se modifie pas). Elle ne sort que si `auth.user` est déclaré et désigne une entité connue : une entité inconnue est déjà signalée (`reference-inconnue`), et un projet sans `auth.user` ne relie aucune session à une personne, question qui reviendra avec `for` (étape 2). **Deux organisations** : sur `app.json` `/modules/catalog/<i>` du second module, sans examiner son bloc.
- **Catalogue de test.** `tests/projets/catalogue-sans-organisation/` ne garde que `rh-socle` 1.4.2 (sans les parties à implémenter des cibles) ; l'assembleur compose dans un dossier temporaire le catalogue d'exemple où `rh-socle` est remplacé. Il sert dès cette étape à la compatibilité ; `cloisonnement-sans-organisation` ne peut s'y tester qu'avec `for` ou `scope` (étapes 2 et 4).
- **Rubrique et capacités non émises.** La rubrique `organization` et les capacités `organization/1` et `dataScope/1` sont spécifiées, mais `capacitesRequises` et la résolution ne changent pas : la rubrique n'est émise que si `organization/1` est requise (décision 11), ce que seul `for` fera.
- **Renommage en avance.** La section 12 met le renommage à l'étape 7 ; les références du bloc entrent dès maintenant dans `REFERENCES_NOYAU`, comme le veut `CLAUDE.md` pour toute nouvelle sorte de référence. L'outillage ne renomme que les modules locaux, qui ne portent pas le bloc ; le test l'essaie sur un module local.
- **Vecteurs, choix.** Un code de niveau absent de l'énumération donne une portée vide (vecteur « (choix) », le validateur le refusera avant). Une structure orpheline est une racine pour la remontée ; une structure sans niveau se traverse sans compter pour un niveau.
- **Jeu d'essai de `rh-socle`.** Les structures d'exemple restent sans niveau, pour que ni les jeux d'essai ni les scénarios des projets ne changent ; le projet d'épreuve de l'étape 3 portera son propre organigramme fictif.
- **`dotnet-react`**, en pause, n'est ni modifié ni lancé : ses modèles embarqués gardent `rh-socle` 1.4.2, et le job `dotnet-react` de la CI, qui résout les exemples du dépôt, n'a pas été rejoué ici.
- **Réserve de la décision 3.** La place des antennes sous leur site reste à confirmer sur l'organigramme réel du pilote, hors du dépôt ; le mécanisme de cette étape (arbre, formes, vecteurs) n'en dépend pas, seul F3 en dépendra.

*Reste pour l'étape 2* : `for` (schéma de `roles.json`, validateur dont `cloisonnement-sans-organisation` sur le catalogue de test, `structure-inconnue` contre le jeu d'essai, dépendance vers le module de l'organisation), filtre des rôles de la session et de `membresDuRole` dans la référence, décision 5 (écriture de l'organisation, boucle refusée, propre rattachement), capacité d'exécution `organization/1` et rubrique `organization` émise, chargeur qui la refuse sans la capacité, capacité de projet `organization` (`CAPACITES_DU_NOYAU`, énumération d'`activations`).

*Étape 2 réalisée le 9 décembre 2026.* Spécification : [`metamodele.md`](metamodele.md) (« Rôle réservé à une structure », une ligne dans « Sécurité » et dans le tableau des capacités activables), [`schemas.md`](schemas.md) (`for` de `roles.json`, valeur `organization` d'`activations`), [`validateur.md`](validateur.md) (tableau des codes portés par `for`, usage de la capacité `organization`), [`modele-resolu.md`](modele-resolu.md) (capacité `organization/1` en service, `for` normalisé dans `moduleRoles`, rubrique `organization` émise), [`execution.md`](execution.md) (« Rôles réservés à une structure », « Écriture de l'organisation », code `cycle` dans « Validation »), [`contrat-api.md`](contrat-api.md) (`moduleRoles` de `/api/meta/app` et de la session, code `cycle`, refus 403 de l'écriture de l'organisation), [`fabrication.md`](fabrication.md) (phrases d'exploitation, `organization` ne garde aucune route). Schéma : `for` sur un rôle de `roles.json` (`$defs/for` : `structure` obligatoire non vide, `includeDescendants` booléen, rien d'autre). Résolution (`src/resolution.js`) : `moduleRoles[r].for` normalisé en `{ structure, includeDescendants }` ; `capacitesRequises` (`src/primitives.js`) ajoute `organization/1` dès qu'un rôle porte `for` ; la rubrique `organization` (module, entité, `parent`, `level`, `members`, noms qualifiés) s'insère juste après `moduleRoles`, et seulement alors ; `CAPACITES_D_EXECUTION` et `primitives.schema.json` connaissent `organization/1`. Validation : `verifierRolesReserves` (`src/validateur-organisation.js`, appelé juste après `verifierCapacites`), en cascade sur `/roles/<r>/for` : `capacite-non-activee` (mécanisme générique, usage `/roles/*/for`, nouvelle sorte de fichier `roles` dans `src/capacites.js`), `cloisonnement-sans-organisation`, `dependance-non-declaree`, `organisation-incoherente` (pas d'`auth.user`), `organisation-ecrite-par-role-restreint`, puis `structure-inconnue` sur `/roles/<r>/for/structure`. Capacité de projet `organization` (noyau, « au besoin », exécution `organization/1`, les deux phrases d'exploitation de la section 8) dans `CAPACITES_DU_NOYAU` et l'énumération d'`activations` ; `ROUTES_GARDEES.organization` vide dans `src/fabrication/bon-capacites.js`. Moteur de référence : `src/execution/organisation.js` (`rolesReserves`, `rattachementDe`, `filtreDesRoles`, `rolesSansStructure`, `garderEcriture`, `formeUneBoucle`) ; `Moteur.session()` et `membresDuRole()` filtrent les rôles à chaque requête (l'inscription garde tous les rôles), d'où l'héritage par les fonctionnalités, les API déclarées, `hasRole`, les rôles des écrans, `moduleRoles` de la méta et de la session, l'OpenAPI par utilisateur, les transitions, les parties à implémenter, `roleMembers` et le droit d'écriture des paramètres ; `creer`, `modifier` et `supprimer` appellent la garde de la décision 5 ; `valider` refuse une boucle de `parent` ; `controlerModele` refuse `for` sans `organization/1`, et `organization/1` sans sa rubrique. Démarrage : `demarrer` rend des `avertissements` (rôle réservé à une structure absente des données), affichés par `npm run essayer`. `spring-react` : `ChargeurModele` refuse un rôle qui porte `for` sans `organization/1`, en `/1` comme en `/2` ; `organization/1` reste inconnue du socle. Tests : `tests/validateur-roles-reserves.test.js` (13 : projet valide, chacun des six codes, cascade, `ErreurResolution` sur le catalogue de test, relevé de la capacité, `/1` inchangé, `/2` réduit à `organization/1` avec la rubrique à sa place, avec les paramètres, refus de `controlerModele`), `tests/execution-roles-reserves.test.js` (10 : chaque usage avec et sans le rattachement, avant et après un déménagement d'une requête à l'autre, `includeDescendants` et déplacement d'une structure, étape d'approbation qui attend ou se saute, les 22 scénarios de gestion-salles sur le projet d'essai, clé absente, personne sans fiche, décision 5 : propre rattachement en `PATCH` et `DELETE`, boucle `MAG` et structure parente d'elle-même, garde quand un administrateur porte `for`, modèle sans rubrique), projet d'essai `tests/projets/roles-reserves.js` (gestion-salles avec paramètres, `gestionnaire` réservé à `LOG`, structure `MAG` sous `LOG`), cas de schéma `tests/valides/roles/condition-de-rattachement.json` et `tests/invalides/roles/condition-{sans-structure,cle-inconnue,structure-vide}.json`, `ChargeurModeleTest.rolesReservesSansLaCapacite` ; attendus mis à jour pour la nouvelle capacité dans `tests/capacites.test.js`, `tests/edition-capacites.test.js`, `tests/assistant-capacites.test.js` et `tests/fabrication-primitives.test.js`. Preuves : `npm test` 3034 tests, 3032 réussis, 2 ignorés, aucun échec (3007 avant) ; les cinq projets valides à zéro anomalie avec `examples/catalogue`, scénarios verts (22, 45, 35, 11, 126) ; les `modele.json` et `essai.json` résolus des cinq projets identiques octet pour octet à ceux d'avant l'étape, les trois `modele.json` des applications identiques (`cmp`) aux modèles embarqués de `spring-react` ; `outils/modeles-de-test.sh` ne régénère rien ; suite Maven 1318 tests du socle et 2 des applications, verts. **Écarts de réalisation** :
- **`includeDescendants` vaut `false` par défaut.** La section 4 écrit `for: { structure: "SITE-NORD" }`, et la décision 3 veut qu'un rôle de site couvre tout le personnel du site, antennes comprises. Par défaut, la condition ne retient que la structure nommée, comme le dit la décision 8 ; un rôle de site s'écrira `{ "structure": "SITE-NORD", "includeDescendants": true }`. Le projet d'épreuve de l'étape 3 et le pilote devront l'écrire ainsi.
- **Code nouveau `cycle`** (422, sur `parent`) pour la boucle refusée par la décision 5 ; la section 9 ne nommait pas ce code d'exécution.
- **Pas d'`auth.user` : `organisation-incoherente`** sur `/roles/<r>/for`, sans code nouveau (aucune session ne serait reliée à une personne, donc à une structure).
- **`organisation-ecrite-par-role-restreint` sur `/for`.** Un rôle qui porte `for` et écrit l'entité de l'organisation ou le champ `members.structure` est refusé ; la moitié « portée `all` » attend `scope` (étape 4).
- **`structure-inconnue`** ne se contrôle que si le projet a un `trial.json` dont les structures sont complètes ; sinon la clé ne peut être vérifiée, et le démarrage avertit (`rolesSansStructure`) qu'un rôle réservé à une structure absente ne vaut pour personne.
- **Garde de la décision 5, étendue** à la suppression d'une fiche (la sienne, et toute fiche pour un rôle non transverse) et à la création de sa propre fiche ; l'entité des structures n'est écrite que par une session qui garde un rôle sans `for`. La garde du moteur reste même si le validateur refuse déjà un tel modèle (défense en profondeur, et modèle chargé sans validation).
- **`ErreurResolution`** si `organization/1` est requise sans organisation (catalogue sans bloc) : la résolution ne produit pas de modèle incomplet.
- **Inactif sans `organization/1`.** La rubrique, le filtre et les gardes ne s'appliquent qu'aux modèles qui la requièrent ; un modèle `/1` ou `/2` sans elle est servi comme avant.
- **`spring-react`** : seul le chargeur change à cette étape (refus de `for` sans la capacité) ; l'exécution de `for` et la capacité `organization/1` viennent à l'étape 3.
- **Opérations typées, renommage de la clé de `for` et vue du studio** restent pour l'étape 7 ; `activerCapacite` sait déjà activer `organization`, par le mécanisme générique.
- **`dotnet-react`**, en pause, n'est ni modifié ni lancé.
- **Réserve de la décision 3.** Inchangée : elle ne touche que F3 et le choix d'`includeDescendants` dans l'organigramme réel, hors du dépôt.

*Reste pour l'étape 3* : `for` dans `spring-react` (capacité `organization/1` et rubrique `organization` dans `Modele.CAPACITES` et les rubriques de `/2`, filtre dans la construction de la session et dans `membresDuRole`, gardes de la décision 5 et code `cycle`, avertissement au démarrage), projet d'épreuve `examples/epreuve-cloisonnement` (organigramme fictif, F3 réservé à un site, scénarios) et son job de CI sur les cibles `reference` et `spring-react`, famille de contrôles `portee` pour `for` et ses mutants.

*Étape 3 réalisée le 9 décembre 2026.* `spring-react` exécute `organization/1` ([`cibles/spring-react.md`](cibles/spring-react.md), « Rôles réservés à une structure » ; `cibles/spring-react/AVANCEMENT.md`) : `modele.Organisation`, `Modele.organisation`, `Modele.CAPACITES` et `RoleModule.Condition` ; `ChargeurModele` lit la rubrique `organization` et `for`, refuse `for` sans la capacité (`/1` comme `/2`), la rubrique sans la capacité et la capacité sans la rubrique ; `moteur.Rattachements` (portage de `src/execution/organisation.js`) ; `Moteur.sessionDe` et `membresDuRole` filtrent les rôles réservés à chaque requête, les descendants calculés en base par `Magasin.descendants` (`WITH RECURSIVE … UNION`, structures supprimées exclues) ; `Ecriture.creer`, `modifier`, `supprimer` appellent la garde de la décision 5 ; `Validation` refuse une boucle (`422`, `cycle`) ; avertissement « le rôle … ne vaut pour personne » journalisé au démarrage, en essai (`DemarrageEssai`) comme en production (`DonneesDeReferenceAuDemarrage`) ; `api.Meta` inchangé (tout passe par la session) ; `cible.js` déclare `organization/1`. Projet d'épreuve **fictif** `examples/epreuve-cloisonnement` (module local `acces`, `rh-socle` ^1.5 et `business-lifecycle` ^2.0 ; organigramme SITE-NORD, ANT-SEC-N, ANT-LOG-N, SITE-SUD, ANT-SEC-S, DG ; quatre rôles applicatifs ; rôles `demandeur-nord` et `chef-securite-nord` réservés au site Nord avec ses antennes, `responsable-nord` au site Nord seul, `superviseur` sans `for` ; F3 réservé à un site : le formulaire de demande d'accès ; circuit d'approbation par un rôle réservé, condition `hasRole`, nœuds `roles` d'écran, API déclarée, paramètre écrit par un rôle réservé ; 7 personas, 5 scénarios dont le refus de son propre rattachement, la boucle refusée et une mutation qui vaut à la requête suivante), ajouté à la CI sur les cibles `reference` et `spring-react` comme `epreuve-primitives`, et à `outils/modeles-de-test.sh`. Famille de contrôles `portee` (`src/fabrication/controles/portee.js`, inscrite au registre juste après `cloisonnement`) : attendus calculés sur le jeu d'essai (`src/fabrication/controles/rattachements.js` : rattachement par la fiche, structure par sa clé, descendants par `src/portee.js`), jamais en interrogeant un moteur ; par persona `moduleRoles` de la session, fonctionnalités de la méta, nœuds `roles` des écrans, conditions `hasRole`, API déclarées de type liste, `editable` des paramètres ; transitions d'un rôle réservé annoncées ou retirées et refusées en `403` ; approbateurs d'un rôle réservé (`awaiting`) ; écriture de l'organisation (propre rattachement `403`, mutation qui vaut à la requête suivante, boucle `422 cycle`). Tests : `tests/fabrication-portee.test.js` (16 : aides des rattachements, place au registre, modèle intact vert, toutes les familles vertes sur l'épreuve, aucun contrôle `portee` sur gestion-salles, et un mutant du moteur par usage de `for` : `for` appliqué à la session seule, aux approbateurs seuls, `includeDescendants` ignoré, forcé, rôles figés à la première requête, garde neutralisée, boucle acceptée, essai sans données), `tests/epreuve-cloisonnement.test.js` (5), `tests/validateur-roles-reserves.test.js` (rubrique sans la capacité refusée par `controlerModele`) ; Java : `api.RolesReservesALEssaiTest` (6), `modele.ChargeurModeleTest` (+1, un test mis à jour). Preuves : `npm test` 3055 tests, 3053 réussis, 2 ignorés, aucun échec (3034 avant) ; les cinq applications et l'épreuve valides à zéro anomalie avec `examples/catalogue`, scénarios verts (22, 45, 35, 11, 126 et 5) ; suite Maven complète avec PostgreSQL : BUILD SUCCESS, **1325 tests du socle** (1318 avant) et 2 des applications, aucun échec ni test ignoré ; épreuve fabriquée « conforme avec réserves » sur `reference` (508 contrôles sur 508, dont `portee` 50) et sur `spring-react` (rangs 0 à 5 verts, 5 scénarios sur 5, 551 contrôles sur 551, dont `portee` 50 et `reference` 43) ; `outils/modeles-de-test.sh` n'ajoute que le dossier de l'épreuve, les trois `modele.json` des applications et ceux du socle sont identiques (`cmp`) aux modèles résolus. **Écarts de réalisation** :

- **Rôles qui valent dans toutes les familles.** Le contexte commun des contrôles (`controles/contexte.js`) porte désormais, pour chaque persona, `inclus` (les rôles de ses rôles applicatifs) et `module` (ceux qui valent pour lui, `for` appliqué sur le jeu d'essai), et l'`organigramme` du jeu d'essai ; toutes les familles raisonnent sur `module`. Sans cela, `droits` et `parametres-applicatifs` attendaient sur l'épreuve des droits que `for` retire. Sans rôle réservé, `module` est inchangé.
- **Deux méthodes du moteur de référence** (`garderOrganisation`, `formeUneBoucle` de `src/execution/moteur.js`), qui délèguent à `organisation.js` : elles rendent la garde et la boucle remplaçables par les mutants des tests, sans changer le comportement.
- **Rubrique `organization` sans la capacité** refusée par les deux chargeurs (`ChargeurModele`, et `controlerModele` par symétrie), en plus de `for` sans la capacité et de la capacité sans rubrique.
- **Pas de partie à implémenter dans l'épreuve**, ni de `requirements.json` : la famille `portee` et les scénarios suffisent ; les réserves du bon sont celles des modules du catalogue et du paramètre lu par une validation.
- **Les personas du jeu d'essai sont inscrits sans calculer leur session** dans le constructeur du `Moteur` Java : la session lit désormais la base (rattachement), qui n'existe pas encore à la construction.
- **Avertissement de démarrage en production** journalisé par le bean des données de référence : coupé avec lui (`defar.donnees-de-reference.installer=false`).
- **Transition annoncée par `rolesSur`.** Sur la référence, `_allowed.transitions` passe par `rolesSur` et non par la session : le mutant « `for` appliqué à la session seule » ne laisse pas la transition annoncée ; les contrôles de transitions de la famille le relèvent par le `403` et par l'API, et le test du mutant en tient compte.
- **Garde d'un rôle réservé qui écrirait l'organisation** : non exercée par l'épreuve ni par les tests Java, puisque le validateur refuse un tel modèle (`organisation-ecrite-par-role-restreint`) ; elle l'est dans la référence par `tests/execution-roles-reserves.test.js` (modèle chargé sans validation). La garde Java en est le portage ligne à ligne.
- **Comparaison différentielle** (`outils/comparer-avec-reference.sh`) non rejouée sur l'épreuve : la famille `reference` compare déjà métadonnées, listes et actions permises par persona.
- **Bon de livraison** : pas encore de section « Cloisonnement par structure » (étape 6).
- **`dotnet-react`**, en pause, n'est ni modifié ni lancé.
- **Réserve de la décision 3.** Inchangée : l'épreuve est fictive ; F3 réservé à un site et le choix d'`includeDescendants` restent à confronter à l'organigramme réel du pilote, hors du dépôt.

*Reste pour l'étape 4* : `dataScope` et `scope` (schémas `domain.json` et `roles.json`, validateur : `scope` obligatoire sur tout rôle qui touche une entité cloisonnée, chemins vers l'organisation, `notion-differee` levée pour `dataScope`), référence (portée composée par un « et » avec le filtre, dans les listes, l'accès direct, les écritures, les agrégats, les approbateurs et les canaux de la décision 9), capacité `dataScope/1` et sa rubrique, sortie de `dataScope` du différé ; la moitié « portée `all` » de la garde de la décision 5 (`transverse` ne regarde aujourd'hui que l'absence de `for`) ; puis l'étape 5 (`dataScope` dans `spring-react`, ensemble par requête en `WITH RECURSIVE`, réutilisant `Magasin.descendants`) et l'étape 6 (contrôles sur `dataScope`, `jeu-essai-insuffisant`, section du bon).

*Relecture de l'étape 3, le 9 décembre 2026.* Huit remarques, toutes traitées ; trois importantes (1, 7, 8), corrigées dans les deux moteurs.

1. **Vecteurs de portée rejoués en Java** (importante). `moteur.VecteursPorteeTest` (13 tests, PostgreSQL) rejoue les ensembles `structure` et `descendants` de `tests/vecteurs/portee.json` : structures insérées sans les clés étrangères de la table (boucle, parente d'elle-même, orpheline), une fiche par structure ; `Magasin.descendants` rend l'ensemble attendu, et `Rattachements.filtre()` fait valoir un rôle réservé exactement aux fiches de cet ensemble, jamais à une personne sans fiche. Les formes `{ level }` et `all` viendront avec `dataScope` (étape 5).
2. **Cascade du validateur** (mineure). Sans l'activation `organization`, `verifierRolesReserves` ne joue plus : avec deux rôles réservés, le second recevait `cloisonnement-sans-organisation` en plus de l'unique `capacite-non-activee`, qui cite pourtant les deux usages. Test à deux rôles dans `tests/validateur-roles-reserves.test.js`, rouge sans la correction (13 sur 14), vert avec.
3. **`notify` et `roleMembers` dans l'épreuve** (mineure). La transition `refuser` notifie `responsable-nord` (modèle `acces-refuse`) ; l'étape du chef sécurité s'escalade après `P3D` vers une règle `roleMembers` sur `responsable-nord` (`responsablesDuSite`, fonctionnalité nouvelle `suivre-escalades`). La famille `portee` joue l'escalade (`POST /api/essai/horloge`) et la notification (`/api/essai/notifications`), attendus calculés sur le jeu d'essai ; le mutant « `membresDuRole` sans `for` » fait désormais échouer trois contrôles (désignation, escalade, notification) au lieu d'un.
4. **Identifiant non ASCII et parcours d'écran** (mineure). `nœudsARoles` devient `noeudsARoles` ; `composantsAgreges` et `composantsNommes` reposent sur `parcourirEcran` (`controles/contexte.js`), qui sert aussi les nœuds de la famille `portee`. Réorganisation pure : empreintes des contrôles identiques avant et après sur les six projets (gestion-salles 552, suivi-achats 1336, conges 940, epreuve-primitives 145, guichet-epreuve 69799, epreuve-cloisonnement 508 avant les ajouts de l'épreuve).
5. **Avertissement de démarrage en production** (mineure). `migrations.AvertissementsAuDemarrage` le journalise à la fin du démarrage du contexte, une fois, hors du profil `essai`, que l'installation des données de référence soit activée ou non ; une base illisible est dite sans empêcher le démarrage. Trois tests.
6. **`includeDescendants` faux par défaut** (mineure). Le défaut est gardé (décision 8 ; le changer ferait valoir un rôle à plus de monde que ce qu'écrit l'analyste) ; un avertissement nouveau, `condition-sans-descendants`, le signale quand la structure a des filles dans le jeu d'essai et que `includeDescendants` n'est pas écrit. L'épreuve l'écrit (`false`) pour `responsable-nord`, le projet d'essai des tests aussi. **À confirmer par Ismaël.**
7. **Approbateur sorti de la structure** (importante). La référence décide désormais comme `spring-react` (`MoteurDeWorkflow.attend`) : une personne désignée seulement par un rôle ne décide que si la session de la requête porte encore ce rôle, `for` appliqué (`attend` de `src/execution/workflow.js`, méthode `rolesPourDecider` du moteur) ; tâche retirée, `canDecide` faux, décision refusée (`403`) ; de retour dans la structure, elle décide de nouveau. `execution.md` (« Approbateur désigné par rôle ») corrigé : la phrase « la règle est sans effet sur la référence » était fausse dès qu'existe un `for`. Contrôle `portee` (approbateur muté par un persona qui écrit les rattachements), mutant `rolesPourDecider` sans `for` (le mutant « rôles figés » le relève aussi), scénario `approbateur-mute`, test de référence et test Java.
8. **Contournements de la décision 5** (importante). Fermés dans les deux moteurs : l'identifiant de connexion d'une fiche rattachée compte comme le rattachement (ni changer celui de sa fiche, ni donner le sien à une autre fiche ; le changer pour autrui demande un rôle transverse qui l'écrit) ; personne ne déplace, ne renomme ni ne change de niveau une structure dont dépend son propre rattachement, ou dont la clé, avant ou après l'écriture, est celle du `for` d'un rôle qu'il porte, qu'il vaille ou non pour lui (ce qui ferme aussi l'échange de clés). Six contrôles `portee` nouveaux, deux mutants (garde aveugle à l'identifiant ; garde aveugle au déplacement et au renommage), deux tests de référence, deux tests Java, scénario `organigramme-de-sa-propre-structure`.

Preuves : `npm test` 3062 tests, 3060 réussis, 0 échec, 2 ignorés (3007 à la fin de l'étape 3) ; scénarios 22, 45, 35, 11, 126 et 9 verts, les cinq premiers projets à zéro anomalie et aux empreintes de contrôles inchangées ; socle `spring-react` 1344 tests, 0 échec (1325 avant) ; épreuve fabriquée : `reference` 593 contrôles sur 593, `spring-react` 642 sur 642, dont `portee` 69 sur 69 ; les trois `modele.json` des applications identiques (`cmp`) aux modèles résolus.

*Écarts de réalisation.*

- **Scénarios nouveaux dans une fonctionnalité à part** (`suivre-escalades`), pour ne modifier aucun `scenarios.json` existant ; le jeu d'essai gagne le persona `rita` (administratrice locale de l'organigramme et responsable du site Sud, fictive) et sa fiche, qui servent aux gardes de la remarque 8.
- **Créer ou supprimer une structure n'est pas gardé** par la règle de la remarque 8 : une structure créée n'a encore personne ni aucun `for` qui la désigne sous sa clé ; une structure à laquelle une fiche ou une structure fille est rattachée ne se supprime pas (`409 in-use`, vérifié sur la référence). Le libellé et les autres attributs d'une structure gardée restent libres.
- **Ordre des refus** : quand une modification de `parent` tombe sous la garde (structure dont dépend son rattachement) et formerait aussi une boucle, le `403` de la garde sort avant le `422 cycle` de la validation ; le test de la boucle de la référence déplace donc une structure dont ne dépend pas la personne qui écrit.
- **`awaitingDecision` et `awaiting`** (`/api/essai/observer`) restent la liste figée, par login, comme dans `spring-react` : ils disent qui a été désigné, la décision dit qui peut décider.
- **Attendus de l'escalade** : quand l'approbateur de l'étape est un rôle, les attendus d'avant l'escalade se calculent aussi sur le jeu d'essai (et non en lisant le moteur), sans quoi un moteur fautif sur la désignation l'aurait été deux fois sans que l'escalade le dise.
- **`dotnet-react`**, en pause, n'est ni modifié ni lancé.
- **Réserve de la décision 3.** Inchangée : l'épreuve reste fictive ; `includeDescendants` et F3 réservé à un site restent à confronter à l'organigramme réel du pilote, hors du dépôt.

*Reste pour l'étape 4* : inchangé (`dataScope` et `scope`, voir la note de l'étape 3), plus la confirmation du défaut d'`includeDescendants` (remarque 6).

*Étape 4 réalisée le 9 décembre 2026.* `dataScope` et `scope` sur la référence (décisions 1, 2, 6, 7 et 9). **Schémas** : `behaviors.dataScope` de `domain.schema.json` nomme une relation ou un chemin pointé (`demandeur.structure`) ; `roles.schema.json` gagne `$defs/scope` (`structure`, `descendants`, `all`, ou `{ "level": "<CODE>" }`) ; `primitives.schema.json` déclare `dataScope/1`. **Validateur** (`verifierCloisonnement` dans `src/validateur-organisation.js`, cascade `reference-inconnue` → `capacite-non-activee` → `cloisonnement-sans-organisation` → `dependance-non-declaree` → le reste) : `cloisonnement-sans-organisation`, `cloisonnement-chemin-invalide` (attribut, plusieurs-plusieurs, chemin qui n'aboutit pas à l'entité de l'organisation), `composant-sans-inverse`, `portee-non-declaree` (tout rôle qui lit ou écrit une entité cloisonnée, ou l'enfant d'une composition cloisonnée, y compris un rôle d'approbateurs, de destinataires ou désigné par `roleMembers`), `niveau-inconnu` (`{ level }` absent des niveaux de l'organisation), `chemin-traverse-cloisonnement` (chemin `search` qui traverse une entité cloisonnée), et la moitié « portée `all` » d'`organisation-ecrite-par-role-restreint` ; `dataScope` sort de `NOTIONS_DIFFEREES` (`src/capacites.js`). **Résolution** : `behaviors.dataScope` en segments, `scope` dans `moduleRoles`, capacité `dataScope/1` qui requiert `organization/1` (`ErreurResolution` sinon), ordre `CAPACITES_D_EXECUTION` respecté. **Moteur de référence** (`src/execution/moteur.js`, `organisation.js`, `workflow.js`, `agregats.js`, `evenements.js`) : ensemble de chaque rôle calculé par requête (`structure`, `descendants`, `{ level }`, `all`) et composé par un « et » avec son filtre, à l'intérieur du rôle (`dansLaPortee`) ; enfant d'une composition cloisonné d'office par son parent ; relation directe renseignée par défaut avec le rattachement (`/defaults` compris) ; création et modification hors portée refusées ; transition dont le `set` sort la ligne de la portée refusée en `403`, annulée (le système n'est pas restreint) ; 9a : une cible invisible (relation, plusieurs-plusieurs, écran wizard, validation à blanc d'une transition) reçoit une réponse identique octet pour octet à celle d'un identifiant inexistant ; 9b : suite omise dans `fields`, `403` pour un filtre, un tri ou un agrégat qui traverse une entité cloisonnée, `400` pour une règle d'un filtre du client ; 9c : `membresDuRole` réduit aux personnes dont la portée couvre l'enregistrement, approbateurs, escalades et destinataires compris, puis `onNoApprover` (`block` relance la recherche au passage du temps) ; 9d : plusieurs-plusieurs réduit aux cibles visibles. **`spring-react`** : le chargeur refuse une entité à `dataScope` ou un rôle à `scope` sans la capacité ; `dataScope/1` reste inconnue de `Modele.CAPACITES` et de `cible.js`, d'où un refus au rang 2. **Projet d'épreuve étendu** (fictif) : structure `SITE-EST`, entités `Equipement` (cloisonné par sa relation `structure`), `DemandeMateriel` (par le chemin `demandeur.structure`, avec une composition `lignes` et un plusieurs-plusieurs) et `LigneMateriel` ; cinq rôles, un par forme de portée (`demandeur-materiel` et `gestionnaire-materiel` en `{ level: SITE }`, `responsable-materiel` en `descendants`, `correspondant-materiel` en `structure`, `controleur-materiel` en `all`) ; formulaire de demande de matériel offert sur chaque site, approuvé par le gestionnaire de son site (`{ level }`), escaladé vers les responsables par `roleMembers`, `onNoApprover: block` ; quatre personas (yann, zoe, theo, ulysse) ; deux fonctionnalités nouvelles (`demander-materiel`, `gerer-equipements`) et dix scénarios (19 en tout). Tests : `tests/validateur-cloisonnement.test.js` (12, par mutations de l'épreuve : un cas par code, cascade comprise), `tests/execution-cloisonnement.test.js` (21 : portées par forme, cumul des rôles, personne sans fiche, enregistrement sans structure, rôle sans `scope`, enfant de composition, défaut de la relation directe, création et modification hors portée, `set` d'une transition, 9a sur sept paires de requêtes, 9b, 9c, 9d, résolution `/2` et refus de `controlerModele`), cas de schéma (2 valides, 4 invalides), et mises à jour de `tests/validateur-roles-reserves.test.js`, `validateur.test.js`, `differe.test.js`, `fabrication-capacites.test.js`, `fabrication-primitives.test.js`, `fabrication-portee.test.js` et `epreuve-cloisonnement.test.js` ; Java : `ChargeurModeleTest.cloisonnementSansLaCapacite`. Preuves : `npm test` 3100 tests, 3098 réussis, 0 échec, 2 ignorés (3062 avant) ; les cinq applications et l'épreuve valides à zéro anomalie avec `examples/catalogue`, scénarios verts (22, 45, 35, 11, 126 et 19) ; épreuve fabriquée « conforme avec réserves » sur `reference` (1656 contrôles sur 1656, dont `portee` 89 ; 593 avant), refusée au rang 2 sur `spring-react` (« ne sait pas exécuter dataScope/1 ») ; suite Maven avec PostgreSQL : 1345 tests du socle, 0 échec ; modèles résolus de gestion-salles, suivi-achats et conges identiques (`cmp`) aux `modele.json` des applications et du socle, epreuve-primitives à celui du socle ; `outils/modeles-de-test.sh` relancé, aucun des 42 fichiers de ressources changé.

*Écarts de réalisation.*

- **Rôle sans `scope` fermé.** Un rôle sans `scope` qui toucherait une entité cloisonnée (modèle chargé sans validation) ne voit aucune de ses lignes : le validateur l'interdit (`portee-non-declaree`), le moteur ne devine pas une portée.
- **Notification d'un abonnement par une expression `roleMembers`** : non réduite par l'enregistrement (l'abonnement n'en porte pas toujours un) ; les notifications d'un workflow, elles, le sont.
- **Transition : seule la portée est contrôlée après le `set`**, sur les rôles qui la permettent ; leur filtre n'est pas réévalué (il ne l'était pas avant le cloisonnement).
- **9a : seules les cibles nouvelles sont jugées.** Une cible déjà liée qui sort de la portée reste admise à la réécriture du même lien, et une cible plusieurs-plusieurs cachée reste liée quand on modifie la liste visible : on ne délie pas ce qu'on ne voit pas.
- **9d : visibilité des cibles** jugée par les rôles d'accès à l'entité source qui lisent l'entité cible.
- **`composant-sans-inverse`** est implémenté bien que la résolution sache créer un lien caché : l'enfant cloisonné d'office a besoin d'un inverse nommé, que l'analyste relit.
- **« Portée sans effet »** (rôle à `scope` sans entité cloisonnée) n'est pas relevée ; la note figure dans `docs/validateur.md`.
- **`rh-socle`** : pas de `scope: all` sur `rh-socle:administrateur`, ni de nouvelle version ; ses entités ne sont pas cloisonnées, un rôle sans `scope` y reste transverse.
- **Famille `portee`** : aucun contrôle sur `dataScope` (étape 6) ; le contrôle de création vide de la famille `validation` n'exige plus la relation directe d'un cloisonnement, renseignée par défaut.
- **Écran wizard `materiel-assistant`** ajouté à l'épreuve, parce qu'un scénario ne fait `validate` que sur un écran à étapes (9a à blanc).
- **Scénarios dans des fonctionnalités nouvelles**, aucun `scenarios.json` existant modifié.
- **CI `spring-react`** : la ligne de l'épreuve vérifie le refus au rang 2 au lieu de la fabriquer ; la régénération de l'épreuve est commentée dans `outils/modeles-de-test.sh` (modèle embarqué figé à l'étape 3).
- **Bon de livraison** : pas encore de section « Cloisonnement par structure » (étape 6).
- **`dotnet-react`**, en pause, n'est ni modifié ni lancé.
- **Réserve de la décision 3.** Inchangée : l'épreuve reste fictive ; F3, le choix d'`includeDescendants` et les niveaux restent à confronter à l'organigramme réel du pilote, hors du dépôt. Le défaut `includeDescendants: false` reste **à confirmer par Ismaël**.

*Reste pour l'étape 5* : `spring-react` exécute `dataScope/1` (ensemble par requête en `WITH RECURSIVE`, réutilisant `Magasin.descendants`, et la forme `{ level }` ; jointures du chemin dans le SQL des listes, de l'accès direct, des écritures et des agrégats ; enfant d'une composition ; canaux 9a à 9d ; `set` d'une transition) ; ajout de `dataScope/1` à `Modele.CAPACITES` et à `cible.js` ; vecteurs `portee.json` rejoués pour `{ level }` et `all` ; modèle embarqué de l'épreuve régénéré, ligne de CI et `outils/modeles-de-test.sh` rétablis.
