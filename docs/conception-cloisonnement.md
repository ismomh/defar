# Conception : cloisonnement par structure

Document de conception du 8 décembre 2026, **à valider avant tout code**. Il traite le chantier 4 de la note « seize chantiers ». Il suit l'ordre et les six décisions validés de [`programme-version-utilisable.md`](programme-version-utilisable.md). Il applique trois documents validés : [`conception-capacites.md`](conception-capacites.md), [`conception-parametres.md`](conception-parametres.md) (sa décision 10 lève « 4 après le 5 », sa décision 6 exclut toute valeur par structure) et [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), validée le 8 décembre 2026 (commit `ca6b79d`).

Les numéros de ligne sont ceux du commit `7798ab4`. Ceux de `src/assistant` et `src/studio` peuvent bouger, car l'étape 8 des primitives est en cours.

**Ce que l'analyse du pilote a déjà tranché, et qu'on reprend sans le rediscuter :**
- un seul axe, où le site est un niveau de la hiérarchie des structures, avec une portée « même site » (décision 6, l. 24) ;
- une condition de rattachement `for` sur un rôle de `roles.json`, pour réserver une fonctionnalité à un site (décision 12, l. 44-51) ;
- une nouvelle version de `rh-socle`, qui porte notamment le niveau « site » (décision 17, l. 65).

Les affectations explicites rôle × structure ont été renvoyées à cette conception (décision 13, l. 52). Le pilote n'attend que la partie « réduite » du chantier : F3 sur plusieurs sites (`programme-version-utilisable.md`:20 ; analyse, l. 180).

## 1. Décisions qui reviennent à Ismaël

1. **Une portée par rôle, qui se compose par un « et » avec le filtre, à l'intérieur de chaque rôle. Elle ne fait que restreindre. Le système et les approbateurs ne changent pas.**
   Raison : les droits s'additionnent rôle par rôle (`moteur.js`:524-547). Un « et » sur toute la session annulerait un rôle transverse dès qu'un autre rôle est restreint ; un « ou » annulerait la restriction. Écarté : une portée globale à la session, lecture littérale de la note.
2. **Les portées sont `structure`, `descendants`, `{ "level": "<niveau>" }` (le sous-arbre de son ancêtre de ce niveau, d'où « même site ») et `all`. Une personne a une seule structure de rattachement. Pas d'affectations explicites.**
   Raison : `{ level }` est la forme générique de « même site », et le rattachement existe déjà (`Agent.structure`, obligatoire : `rh-socle/domain.json`:27). Écartés : les affectations explicites rôle × structure (point 1 de la note), plus justes mais plus lourdes, et que le pilote n'exige pas (analyse, l. 52).
3. **Le noyau connaît une forme, l'arbre, et sait calculer la portée. `rh-socle`, dans la version validée pour le pilote, déclare son organisation dans un bloc `organization` de `module.json` : entité, `parent`, niveau et rattachement.**
   Raison : la « source » de `rh-socle` est faite de tables locales, et `source` est une chaîne que personne ne lit (`rules.schema.json`:52 ; `resolution.js`:273). Seul le noyau peut traduire la hiérarchie en SQL et restreindre `roleMembers`. Écartés : des règles `toImplement`, calculées en mémoire et réécrites pour chaque cible ; `organization` dans `app.json` (note), parce que c'est au fournisseur de décrire sa forme (`conception-capacites.md`, décision 8). C'est un amendement de `CLAUDE.md` (section 2).
4. **`behaviors.dataScope` garde sa clé. Il nomme une relation vers-un, ou un chemin de telles relations (`agent.structure`), qui aboutit à l'entité de l'organisation. Une relation directe fige la structure ; un chemin suit l'enregistrement désigné. Déplacer un enregistrement est une modification ordinaire, bornée par le contrôle de périmètre.**
   Raison : `conges` rattache ses demandes par `agent.structure`, sans relation `structure` (`conges/domain.json`:226-231). Le contrôle de périmètre empêche déjà de sortir de sa portée (`moteur.js`:855, 978 ; `Ecriture.java`:369, 519). Écartés : la relation directe seule, qui obligerait à recopier la structure ; une opération de transfert avec son droit (note), un verbe de plus pour un cas déjà couvert.
5. **`scope` est obligatoire sur tout rôle qui accède à une entité cloisonnée. `for: { "structure": "<clé>", "scope": "structure" | "descendants" }` (par défaut `descendants`) vaut pour les fonctionnalités, les droits et `roleMembers` du rôle. La clé est contrôlée contre le jeu d'essai, puis à chaque démarrage en production.**
   Raison : une portée explicite oblige à penser le rôle transverse (`all`). La clé d'une donnée ne se vérifie pas dans le modèle (limite reconnue par l'analyse, l. 51). Écartés : une portée par défaut (`structure`), qui restreindrait en silence ; une portée par entité, qui s'écrit avec deux rôles.
6. **Canaux : le cloisonnement ferme trois canaux de plus que les filtres de rôle. (a) L'écriture d'une relation vers une cible hors portée, avec le message d'une cible absente. (b) Les chemins qui traversent une relation vers une entité cloisonnée. (c) Les approbateurs et les destinataires désignés par un rôle, réduits aux personnes dont la portée couvre l'enregistrement. Le reste est écrit au bon (section 5).**
   Raison : (a) et (b) révèlent des données hors portée (`moteur.js`:727, 1075-1087). (c) répond à F3, « le chef sécurité du site ». Écartés : tout fermer, y compris le libellé d'un lien, les calculs et l'unicité, ce qui casserait l'affichage des liens ; ne rien fermer.
7. **La hiérarchie se calcule en base dans `spring-react`, par un `WITH RECURSIVE` en sous-requête, et en mémoire dans la référence. Des vecteurs `portee.json` fixent le résultat. Pas de table de fermeture.**
   Raison : il n'y a rien de dérivé à tenir, et le résultat reste juste après une écriture SQL directe ou l'installation de données de référence. L'index de `parent_id` existe déjà (`spring-react.md`:457), et `UNION` termine même sur une boucle. Écartés : une table de fermeture, à revoir si le rang de charge (chantier 10) l'exige ; un `IN` calculé d'avance, comme dans `suivi-achats`, qui lit tout l'organigramme à chaque requête.
8. **Deux capacités d'exécution : `organization/1` (la rubrique `organization` et la condition `for`) et `dataScope/1` (`dataScope` et `scope`), qui requiert la première. Une seule capacité de projet, `dataScope`, du noyau et au besoin. Le commit qui exécute `dataScope` le retire du différé.**
   Raison : on peut livrer `for` au pilote avant le cloisonnement des enregistrements. Un socle qui ignore l'une ou l'autre capacité refuse le modèle au lieu de la retirer en silence (`ChargeurModele.java`:70-80). Écarté : une seule capacité d'exécution, qui ferait attendre au pilote la fin du chantier.
9. **Chaîne : une famille de contrôles dérivés `portee`, distincte de la famille `cloisonnement` existante, prouvée par mutation canal par canal. Une erreur `jeu-essai-insuffisant`. Un projet d'épreuve fictif, `examples/epreuve-cloisonnement`.**
   Raison : rien n'entre dans le modèle sans entrer dans la chaîne (règle commune 2), et la famille `cloisonnement` vérifie autre chose (`controles.js`:679). Écarté : se servir de `conges` ou de `suivi-achats`, dont les scénarios ne doivent pas changer.
10. **Ordre : d'abord l'organisation et `for` (étapes 1 à 3, qui suffisent à F3 sur plusieurs sites), puis `dataScope` et `scope`. Le tout après les capacités (rang 2) et le découpage de `controles.js` (rang 4), sans attendre le 5.**
    Raison : le pilote n'attend que `for` (section 10), et la levée de « 4 après le 5 » est validée (`conception-parametres.md`:29). Écarté : la « réalisation après le 5 » que le tableau du programme porte encore (l. 18).

## 2. Contradictions et corrections

**Avec `CLAUDE.md` ou un document existant**

- **Règles à source.** `CLAUDE.md`, `src/regles.js`:1-4 et `metamodele.md`:404 disent qu'elles viennent du catalogue. Le programme relevait ce changement de principe (l. 270). Avec la décision 3, le noyau parcourt un arbre, mais seulement celui qu'un module du catalogue déclare, et il ne connaît aucune source. Texte proposé pour `CLAUDE.md` : « Le noyau sait restreindre par un arbre de structures déclaré par un module du catalogue ; les règles qui interrogent une source restent dans le catalogue. »
- **Accès par `roles.json` seulement ; désignation par le nom.** `for` garde l'accès dans `roles.json`, mais le fait **dépendre d'une donnée**, le rattachement, et sa clé n'est suivie par aucun renommage. C'est une première, à écrire dans `CLAUDE.md`.
- **`dataScope` dit « différé », à tort.**
  - `conception-agregats.md`:371 le dit « différé et signalé ». Il n'est pas signalé, ce que relève déjà `conception-capacites.md`:34.
  - `orientation.md`:121 range le cloisonnement parmi les notions à différer « avec un signalement », et ce signalement n'existe pas.
  - `spring-react` le retire dès le chargement, plus tôt qu'on ne le dit. `ChargeurModele.java`:149-153 ne lit que quatre comportements, et le record `Comportements` n'a pas de champ pour lui (`modele/Entite.java`:36). `Meta.java`:164-165 ne fait que republier ces quatre-là.
- **Programme, l. 18** : « réalisation après le 5 » contredit la décision 10 des paramètres, validée, et le point 6 d'« À faire » de `CLAUDE.md`.
- **Lignes qui ont glissé** :

  | Document | Renvoi | Emplacement aujourd'hui |
  |---|---|---|
  | `programme-version-utilisable.md`:129 | `validateur.js`:431-433 | `validateur.js`:448-450 |
  | `conception-capacites.md`:43, 154 | `ChargeurModele.java`:117-118 | `ChargeurModele.java`:149-153 |
  | `analyse-pilote-formulaires.md`:134 | `ChargeurModele.java`:114-118 | `ChargeurModele.java`:149-153 |
  | `programme-version-utilisable.md` | famille `agregats` à `controles.js`:459 | `controles.js`:469-503 |
- **`conception-capacites.md`:90** dit que `rh-socle` ne porte pas de descripteur. Cela reste vrai du bloc `activation`, mais `rh-socle` portera `organization`.
- **Point d'extension `add` de `rh-socle`** (`module.json`:25) : inexécutable (`app.schema.json`:76-90 ; `resolution.js`:113-115). Un niveau demande donc une version de `rh-socle`.

**Affirmations de la note à corriger**

- « Le validateur signale `dataScope` » : faux (programme, l. 129).
- « Rien ne garantit qu'un agrégat respecte le cloisonnement » : faux. Un agrégat porte sur les enregistrements d'une liste (`agregats.js`:216-229), et la famille `agregats` le vérifie (`controles.js`:494).
- « La portée se compose par un "et" » : à l'intérieur de chaque rôle (décision 1).
- « Les approbateurs se cherchent dans la structure de l'enregistrement » : ce n'est pas le cas aujourd'hui. Un rôle désigne tous ses porteurs (`workflow.js`:244 ; `MoteurDeWorkflow.java`:399-400).
- « À la création, la structure prend celle de l'utilisateur » : cela ne vaut que pour une relation directe.
- Point 3, « les anciens enregistrements restent » : `conges` fait l'inverse (décision 4).
- « S'applique aux tâches et aux API déclarées » : une tâche suit le login de l'approbateur désigné (`workflow.js`:212-239), et une API `custom` lit sans droits (`api.js`:117).
- Point 2, « groupes du fournisseur d'identité » : l'annuaire ne garde que des rôles (`Annuaire.java`:27 ; `spring-react.md`:588-589).

## 3. Ce que garantit le cloisonnement

Soit une entité cloisonnée E et une personne U. Un rôle de U ne compte pour un enregistrement de E que si deux conditions sont réunies : la structure de l'enregistrement est dans la portée de ce rôle pour U, et le filtre du rôle le montre. Ce qui en découle ne change pas (visibilité, cumul des droits, niveau des membres, périmètre à l'écriture : `execution.md`:79-88).

| Cas | Effet |
|---|---|
| Rôle `all` | aucune restriction : c'est le rôle transverse |
| Personne sans fiche, ou fiche sans structure | un rôle restreint ne voit rien, comme `currentUser` (`moteur.js`:475-478) ; un rôle `for` ne vaut pas |
| Enregistrement sans structure | vu des seuls rôles `all` ; un rôle restreint ne peut pas le créer ainsi (contrôle de périmètre) |
| Système, réactions, parties à implémenter, `forEach` | voient tout (`execution.md`:89 ; `moteur.js`:414-434) |
| Approbateur désigné, même ancien | lit l'enregistrement hors de sa portée (`workflow.js`:38-42) |

**Pourquoi les filtres de rôle ne suffisent pas.** Ils restent permis, mais il leur manque quatre choses.

1. **Une hiérarchie.** « Et les structures qui en dépendent » ne s'écrit qu'à la main et en mémoire : c'est le filtre `toImplement` de `achats:responsable`, qui lit toutes les structures (`roles.responsable.DemandeAchat.js`:5-18 ; `DemandesDuPerimetre.java`:39-50). `sameStructureAs` ne compare qu'à la structure directe (`rules.sameStructureAs.js`:6-8).
2. **Le « même site ».** `currentUser` rend un enregistrement (`operateurs.js`:206-211), et `var` ne lit jamais un chemin depuis l'utilisateur (`evaluation.js`:209-213).
3. **Une déclaration unique.** Il faut une règle par rôle et par entité, sans garde contre l'oubli.
4. **Les canaux qui leur échappent.** On peut rattacher n'importe quel enregistrement existant (`moteur.js`:727 ; `Validation.java`:251). Les chemins `fields` ne sont contrôlés qu'au niveau du membre (`moteur.js`:1075-1087 ; `Lecture.java`:157-178). Un rôle désigne tous ses porteurs (`evenements.js`:225-226).

**Exemple fictif et conséquence du site comme niveau.** Une `DG` a pour enfants `SITE-NORD` et `SITE-SUD` (niveau `site`), et chaque site a pour enfants une antenne logistique et une antenne sécurité (`ANT-LOG-N`, `ANT-SEC-N`…). Une `DIR-MOY` (niveau `direction`) dépend directement de la `DG`.

Pour U rattaché à `ANT-SEC-N`, `structure` donne `ANT-SEC-N`, `descendants` y ajoute ce qui en dépend, `{ "level": "site" }` donne le sous-arbre de `SITE-NORD` (rien sans ancêtre de ce niveau), et `all` donne tout.

Une antenne a pour parent son site, jamais `DIR-MOY`. `managerOf` remonte donc au responsable de l'antenne, puis au chef de site (`rules.managerOf.js`:8-12). Pour F3 :
- « son chef de service » est le responsable de l'antenne ;
- « le chef sécurité du site » est un rôle `{ "level": "site" }` désigné par rôle, dont les approbateurs sont réduits au site (décision 6c).

Si l'organigramme réel du pilote met les antennes sous les directions centrales, il faudra un second axe, au plus léger une relation `site` sur `Structure` lue par la même portée `{ "level": "site" }`. Ce serait une version suivante de `rh-socle`, sans changer la forme source.

## 4. Formes source

**`rh-socle`**, version mineure validée pour le pilote. La contrainte `^1.4` des exemples reste satisfaite (`gestion-salles/app.json`:12). En plus de ce qu'a décidé l'analyse, la version apporte :
- une énumération `NiveauStructure` (`direction`, `service`, `site`, `antenne`, `unite`) et un attribut facultatif `niveau` ;
- le bloc `organization` :

```json
"organization": { "entity": "Structure", "parent": "parent", "level": "niveau",
                  "members": { "entity": "Agent", "structure": "structure" } }
```

Ce bloc est refusé dans un module local. Un projet en a un au plus, et son entité `members` doit être celle de `app.auth.user` (`app.schema.json`:108-119).

**Entité** (`domain.json` du module qui la possède) : `"behaviors": { "dataScope": "beneficiaire.structure" }`.
- Une relation directe (`"structure"`) prend par défaut, à la création, la structure de l'utilisateur.
- Le cloisonnement est refusé sur l'enfant d'une composition, qui suit son parent (`moteur.js`:1069-1070).

**Rôles** (`roles.json`) :

```json
"chef-securite":  { "label": "Chef sécurité", "scope": { "level": "site" }, "entities": { "DemandeAcces": "read" } },
"demandeur-nord": { "label": "Demandeur du site Nord", "scope": "structure", "for": { "structure": "SITE-NORD" },
                    "features": ["demander-acces"], "entities": { "DemandeAcces": "write" } },
"pilotage":       { "label": "Pilotage", "scope": "all", "entities": { "DemandeAcces": "read" } }
```

Un rôle d'application hérite de tout cela par `includes`.

## 5. Où le cloisonnement s'applique

| Canal | Avec la portée | État actuel |
|---|---|---|
| Liste, recherche, tri, filtre, calendrier, export CSV, choix d'une relation | lignes visibles seulement | `moteur.js`:1118-1166 ; `Tableau.tsx`:225-236 ; `Saisie.tsx`:156-171 |
| Fiche ; relation vers plusieurs | `404` hors portée ; cible restreinte | `moteur.js`:1026-1043 ; `api.js`:153-161 |
| Création, modification | périmètre existant | `moteur.js`:855, 978 |
| Transition | **nouveau** : `403` si son `set` porte la structure hors de la portée (aujourd'hui, réponse `{ id }`) ; un filtre d'état garde la réponse `{ id }` | `moteur.js`:1483-1488 |
| Relation écrite vers une entité cloisonnée | **nouveau** : cible hors portée → `422`, « l'enregistrement désigné n'existe pas » | `moteur.js`:727 |
| Chemins vers une entité cloisonnée (`fields`, filtre, tri, colonnes d'agrégat) | **nouveau** : suite omise (`fields`) ou `403` | `moteur.js`:567-586 ; `agregats.js`:200-213 |
| Agrégats | candidats d'une liste | `agregats.js`:216-229 ; `Lecture.java`:362-388 |
| Approbateurs, `roleMembers`, destinataires par rôle | **nouveau** : porteurs dont la portée couvre l'enregistrement, et qui satisfont `for` | `workflow.js`:244 ; `moteur.js`:368-371 ; `evenements.js`:225-226 |
| Tâches, notifications, pièces jointes | suivent la désignation et la visibilité | `workflow.js`:212-239 ; `evenements.js`:290-295 ; `moteur.js`:1572-1587 |
| `/api/meta/app` | fonctionnalités des seuls rôles qui valent (`for`) | `meta.js`:217 |
| OpenAPI, métadonnées d'une entité | inchangés ; `dataScope` est servi | `meta.js`:120 |

**Ce qui reste ouvert**, écrit au bon dans « Hors du champ » : le libellé `_display` d'un lien hors portée (`moteur.js`:1066-1068) ; les calculs qui comptent hors portée (`moteur.js`:246-293) ; l'unicité, jugée sur tout (`moteur.js`:745) ; les parties à implémenter et les API `custom` ; les conditions `when`, qui ne rendent que des booléens (`moteur.js`:1221-1263) ; la lecture par un ancien approbateur ; les noms dans `_audit` et `_approval`.

Un approbateur d'une autre structure désigné par une règle (`managerOf`) le reste. Si un rôle ne retient personne, `onNoApprover` s'applique (`spring-react.md`:607-608).

## 6. Exécution

**Sémantique commune** (`execution.md`, « Droits et cloisonnement ») :
- l'ensemble d'une portée se calcule à chaque requête ;
- `descendants` est la fermeture par `parent`, qui ignore les boucles ;
- `{ level }` remonte jusqu'au premier ancêtre de ce niveau (en s'arrêtant sur une boucle), puis prend son sous-arbre ;
- la structure d'un enregistrement est vide si un maillon du chemin est vide.

**Référence.** Un module `portee.js` est appelé dans le filtre de chaque rôle (`moteur.js`:526-532), avec un cache par rôle pour une liste (l. 528-530). `rolesSur` et `membresDuRole` écartent un rôle dont `for` n'est pas satisfait.

**`spring-react`.** La condition de chaque rôle (`Lecture.java`:253-262, 366-375) prend un `AND` avec la portée :

```sql
s.structure_id IN (WITH RECURSIVE d(id) AS (SELECT ? UNION SELECT c.id FROM structure c JOIN d ON c.parent_id = d.id) SELECT id FROM d)
```

- L'ancêtre de niveau, `structure` et `for` se calculent avant la requête, comme `currentUser` (`spring-react.md`:197-198).
- Le chemin du `dataScope` devient des jointures (l. 199-200). Aucun repli en mémoire n'est nécessaire : le validateur exige des relations vers-un. On évite ainsi l'échec d'un filtre de rôle non traduisible (`Lecture.java`:254).
- `membresDuRole` joint l'annuaire à la fiche par le login.

**Seconde cible.** `execution.md`, `modele-resolu.md` et `tests/vecteurs/portee.json` suffisent (organigramme avec boucle, profondeur 4, orpheline, niveau absent ; ensemble attendu par portée).

## 7. Modèle résolu et capacité

- **Rubrique `organization`**, après `moduleRoles` : `{ module, entity: "rh-socle:Structure", parent, level, members: { entity: "rh-socle:Agent", structure } }`. `behaviors.dataScope` devient un tableau de segments, et `moduleRoles[r]` gagne `scope` et `for`.
- **`capacitesRequises`** (`primitives.js`:284-292) ajoute `organization/1` si un rôle porte `for`, et les deux capacités si une entité porte `dataScope`. Le modèle passe alors en `/2` (`resolution.js`:445-455).
- **À tenir** : `CAPACITES` (`primitives.js`:278), `RUBRIQUES` (`moteur.js`:26-31), `Modele.CAPACITES` (`Modele.java`:52), le record `Comportements` (`Entite.java`:36).
- **Sortie du différé** : le commit de l'étape 4 retire `behaviors.dataScope` de `NOTIONS_DIFFEREES` et inverse la sonde (règle de retrait, `conception-capacites.md`:162).
- **Capacité de projet** (`CAPACITES_DU_NOYAU`) :
  - `dataScope`, « Cloisonnement par structure », `level: "onDemand"`, `execution: ["organization/1", "dataScope/1"]`, `requires: []` ;
  - usage : `dataScope`, `scope` ou `for` ;
  - `exploitation` : « L'organigramme et le rattachement des personnes sont des données de l'application, tenues par l'administration de `rh-socle` ou chargées : une personne sans fiche ou sans structure ne voit aucun enregistrement cloisonné. » et « Un changement de rattachement vaut dès la requête suivante. »
- **`/1` inchangé** sans cloisonnement.

## 8. Outillage

**Validation**, qui remplace le contrôle de `validateur.js`:448-450 :

| Code | Quand |
|---|---|
| `reference-inconnue` (existant) | segment de `dataScope` inconnu |
| `cloisonnement-sans-organisation` | `dataScope`, `scope` ou `for` sans module déclaré qui porte `organization` |
| `cloisonnement-chemin-invalide` | chemin qui n'est pas fait de relations vers-un, ou qui n'aboutit pas à l'entité de l'organisation |
| `cloisonnement-sur-composant` | `dataScope` sur l'enfant d'une composition |
| `portee-non-declaree` | rôle sans `scope` qui accède à une entité cloisonnée |
| `niveau-inconnu` | `{ level }` hors de l'énumération du niveau |
| `organisation-incoherente` | bloc invalide, deux organisations, ou `members` différent de `auth.user` |
| `structure-inconnue`, `jeu-essai-insuffisant` (validateur d'exécution) | clé de `for` absente du jeu d'essai ; jeu d'essai qui ne permet pas les contrôles (section 9) |

Une portée sans effet est une entrée du relevé, non un avertissement (`conception-capacites.md`, décision 4).

**Renommage.** `references.js`:60 passe du genre « membre » au genre « chemin ». Un code de niveau rejoint les trous du chantier 8. En production, une clé de `for` absente de la base donne, à la vérification de démarrage, l'avertissement « le rôle ne vaut pour personne ».

**Comparaison.** Par exemple : « Les demandes d'accès sont désormais cloisonnées par la structure du bénéficiaire. » ; « Le rôle Chef sécurité voit son site entier. »

**Opérations typées** (après l'étape 8) : `cloisonnerEntite { entite, chemin }`, `decloisonnerEntite { entite }`, `definirPortee { role, portee }`, `conditionnerRole { role, structure, scope? }`. Elles échouent en nommant `activerCapacite` si la capacité n'est pas activée.

**Studio.** La matrice rôles × entité (`vues-droits.js`) gagne une colonne « Portée » et un badge « réservé à … ». L'entité affiche « cloisonnée par … ».

## 9. Chaîne et bon

- **Personas.** Ils sont rattachés par les données (la fiche `Agent`), sans champ nouveau : le persona est fermé (`trial.schema.json`:50) et le lien avec la fiche est déjà contrôlé (`validateur-execution.js`:466-477).
- **`jeu-essai-insuffisant`.** Pour chaque rôle restreint, le jeu d'essai doit compter deux structures sœurs, une structure fille, et deux personas de ce rôle dans les deux sœurs. Pour `for`, il faut une personne rattachée sous la structure et une autre au-dehors.
- **Scénarios.** Les étapes existantes suffisent (`as`, `read`, `list`, `count`, `expect` : `scenarios.schema.json`:106, 166-176). Un rattachement change par un `update` de `rh-socle:Agent`.
- **Famille `portee`.** Pour chaque entité et chaque rôle restreint, deux personas de même rôle dans deux sœurs : aucun ne voit ni ne modifie l'enregistrement de l'autre (liste, fiche, relation, agrégat, calendrier), ne le lit par un chemin ni ne s'y rattache (`422`) ; `descendants` voit la fille et pas la sœur ; les désignations par rôle respectent la portée ; un rôle `for` est absent de `/api/meta/app` hors de sa structure. **Mutation** : pour chaque canal, un moteur qui y oublie la portée fait échouer au moins un contrôle.
- **Bon.** Une ligne « Cloisonnement par structure » (entités, rôles et portées, canaux vérifiés), et les lignes « Hors du champ » de la section 5.

## 10. Le pilote, la compatibilité, la migration

**Pilote.**
- E18 (F3 réservé à un site) et ses approbateurs du site demandent `organization` et `for`, soit les étapes 1 à 3.
- « Son chef de service » reste `managerOf`.
- Si chaque F3 appartient à un site, tous ses enregistrements sont de ce site : le cloisonnement des enregistrements (E6, étapes 4 à 6) peut attendre.
- La version de `rh-socle` peut sortir avant : son bloc est sans effet tant que le noyau ne le lit pas.

**Compatibilité.**
- Les quatre projets restent valides sans modification ; `grep dataScope examples` est vide.
- Leurs modèles résolus ne changent que par la version de `rh-socle` et son attribut facultatif. Il faut régénérer les modèles embarqués (`tests/primitives-resolution.test.js`:197-198) ; la colonne s'ajoute par `ADD COLUMN` (`spring-react.md`:453).

**Migration.**
- Un rattachement changé vaut dès la requête suivante. Un enregistrement rattaché par un chemin suit la personne ; un enregistrement rattaché par une relation directe reste.
- Déplacer un enregistrement n'est permis que s'il reste modifiable par son auteur.
- Si l'on cloisonne une entité qui a déjà des données par une relation nouvelle, les enregistrements existants n'ont pas de structure : seuls les rôles `all` les voient. La migration le signale en « À SAVOIR », avec un décompte et un `UPDATE` proposé ; le détail relève du chantier 8.

## 11. Ordre de réalisation

Ce chantier vient après les capacités (rang 2), le découpage de `controles.js` (rang 4) et l'étape 8. Chaque étape finit avec `npm test` vert et les quatre projets inchangés.

1. **Spécification et schémas** (`organization`, `scope`, `for`, `dataScope` en chemin) ; `rh-socle` et modèles embarqués ; vecteurs.
2. **Organisation et `for`** dans le validateur et la référence ; `organization/1`.
3. **`for` dans `spring-react`** (sessions, `/api/meta/app`, `membresDuRole`) ; projet d'épreuve ; famille `portee` pour `for`. **F3 sur plusieurs sites est alors possible.**
4. **`dataScope` et `scope` dans la référence**, avec les canaux de la décision 6 ; `dataScope/1` ; sortie du différé.
5. **`dataScope` dans `spring-react`** (`WITH RECURSIVE`, jointures, canaux).
6. **Chaîne** : contrôles sur `dataScope`, mutations, `jeu-essai-insuffisant`, bon.
7. **Outillage** : renommage, comparaison, opérations, studio, et leurs documents.
8. **Documents** : `CLAUDE.md`, `orientation.md`:121, `conception-agregats.md`:371, `conception-capacites.md`:90 et 154, programme l. 18.

## 12. Hors champ

Les affectations explicites et les rattachements multiples ; un second axe ; les groupes du fournisseur d'identité ; une valeur de paramètre par structure ; les canaux restés ouverts (section 5) ; le cloisonnement d'`Agent` et de `Structure` ; les données sensibles (E19, chantier 23) ; la table de fermeture. Les rapports (2) et la reprise (3) reprendront la portée dans leurs conceptions.

## 13. Tests attendus

- **Schémas** : cas valides (chaque forme de `scope`, `for` avec ou sans `scope`, chemin, `organization`) et invalides (portée inconnue, `for` sans structure, bloc dans un module local).
- **Validateur**, par mutation, avec un catalogue de test qui porte la nouvelle version de `rh-socle` : une seule anomalie par code. Avec `rh-socle` 1.4.2, on attend `cloisonnement-sans-organisation`. `tests/validateur.test.js`:96-97 garde sa seule `reference-inconnue`.
- **Vecteurs** `portee.json`, joués par les deux moteurs.
- **Exécution** : cumul d'un rôle `all` et d'un rôle restreint ; personne sans fiche ; enregistrement sans structure ; création hors portée (`403`) ; déplacement ; transition dont le `set` sort de la portée ; relation vers une cible hors portée (`422`) ; chemin omis ; désignations par rôle réduites et `onNoApprover` ; `for` sur les fonctionnalités et `roleMembers`.
- **Résolution** : `/1` inchangé ; `/2` avec `organization/1` seule, puis avec les deux capacités ; refus par un moteur qui ne les connaît pas.
- **Chaîne** : famille `portee` et ses mutants ; `jeu-essai-insuffisant` ; lignes du bon.
- **Outillage** : renommage d'un segment ; phrases ; opérations et refus sans activation.

## 14. Points douteux

- **L'énumération des niveaux, fixée par `rh-socle`.** Un niveau propre à une organisation demandera une nouvelle version. Une liste de référence serait plus souple, mais ses codes seraient des données, comme la clé de `for`.
- **Le coût de la décision 6b dans `spring-react`.** Il faut une condition de visibilité de la cible par chemin. À mesurer à l'étape 5.
- **Le défaut de structure à la création.** C'est un comportement du noyau, sans expression : `currentUser` rend la fiche, non sa structure.
- **`roleMembers` doit connaître l'entité de l'enregistrement.** Aujourd'hui, `appelerRegle` ne reçoit que la vue (`moteur.js`:362).
- **L'organigramme réel du pilote**, hors de ce dépôt, peut exiger un second axe (section 3).
