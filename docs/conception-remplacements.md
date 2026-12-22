# Remplacer un approbateur absent

> **Statut :** conçue le 22 décembre 2026, **retenue par délégation** le même jour ([registre](decisions/registre.md), DA-32). **Réalisée le même jour, étapes 1 à 5** (modèle et moteur de référence, `spring-react`, documents, fabrication et outillage, écrans ; section 11). Ismaël a **validé la maquette UX-I** le 22 décembre 2026, avec les choix qui l'accompagnaient ; il peut encore revenir sur chaque décision (section 10).
> **Origine :** chantier 20 de la [feuille de route](feuille-de-route.md) (lot L6), recommandation BUS-02, décision D-H7 ([DA-17](decisions/registre.md)). Le besoin a été relevé par le second pilote (E13 de [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md)).
> **Essais :** règles des sections 3 et 4 jouées le 22 décembre 2026 sur une copie jetable du moteur de référence (section 8). Ce qui concerne `spring-react` est lu dans le code, pas exécuté.
> **Vocabulaire :** la **personne absente** est l'approbateur désigné par le circuit. Son **remplaçant** décide à sa place pendant une période. Un **remplacement** est la ligne qui le dit.

## 1. Le besoin

Moussa dirige un service et s'absente deux semaines. Les demandes de son équipe attendent son accord. Aujourd'hui :

- la relance ne va qu'à la personne absente ;
- une escalade, si l'analyste l'a prévue, ajoute une autre personne, mais seulement après le délai ;
- sinon, quelqu'un lui retire son rôle dans le fournisseur d'identité et le donne à un collègue. Rien n'en garde la trace, et cela ne marche pas quand l'approbateur est trouvé par une règle (« le chef du demandeur »).

Le schéma du circuit accepte pourtant `"delegation": true`, que l'analyste coche déjà dans le studio. Aucun moteur ne le lit ; le bon le relève comme « sans effet ».

## 2. Résumé des décisions

| N° | Décision |
|---|---|
| D1 | Un remplacement ouvre **les étapes d'approbation** de la personne absente, jamais ses rôles |
| D2 | Le remplaçant **s'ajoute** ; la personne absente peut toujours décider |
| D3 | Il est **calculé à chaque requête**, jamais recopié dans le circuit |
| D4 | Le circuit doit l'autoriser : `delegation`, avec un rôle exigé du remplaçant si l'analyste le veut |
| D5 | La personne le déclare elle-même ; un rôle habilité peut le faire pour elle |
| D6 | Dates de début et de fin obligatoires, un an au plus, jamais dans le passé, aucun motif enregistré |
| D7 | Pas de chaîne : le remplaçant d'un remplaçant ne décide pas |
| D8 | L'auteur et les personnes écartées le restent, même comme remplaçants |
| D9 | Qui a décidé une étape en remplacement n'en décide aucune autre du même tour, et inversement |
| D10 | Le remplaçant lit la demande tant qu'on l'attend, puis celles qu'il a décidées |
| D11 | Chaque décision garde les deux noms ; la signature est celle de qui a décidé |
| D12 | Le remplaçant est prévenu comme un approbateur, plus une fois au début |
| D13 | Une personne remplacée n'est pas oubliée par l'annuaire pendant son absence |
| D14 | Capacité d'exécution `delegation/1`, demandée seulement par un circuit qui l'emploie |

## 3. Ce que fait un remplacement

### D1. Les approbations, rien d'autre

Le remplaçant peut accorder et refuser (`onReject`) les étapes où la personne absente est attendue. Il ne reçoit ni ses rôles, ni ses écrans, ni ses autres droits.

| Situation | Réponse |
|---|---|
| Congé, mission, maladie | un remplacement |
| Poste vacant ou nouveau titulaire, étape désignée par un **rôle** | donner le rôle à la personne qui assure l'intérim, dans le fournisseur d'identité |
| Même cas, étape désignée par une **règle** sur l'annuaire (« responsable de la structure ») | changer le responsable dans l'annuaire |
| Tâches hors approbation (traiter, commander) | elles vont à un rôle : il faut un second porteur de ce rôle |

Un intérim long est un vrai changement de responsabilité : il se fait là où la responsabilité est tenue, et ses droits suivent. Le remplacement couvre l'absence d'une personne qui garde sa fonction.

*Écarté :* prêter tous les rôles pendant la période. Le remplaçant verrait et modifierait bien plus que ce qui l'attend, et chaque règle de droit devrait connaître deux personnes.

### D2. S'ajouter, comme l'escalade

La liste des approbateurs de l'étape ne change pas. La personne absente garde ses tâches et peut décider si elle revient plus tôt ou lit ses messages. Le premier qui décide clôt l'étape. Relances, échéances et escalade continuent sans changement.

### D3. Calculé, jamais recopié

Pour chaque étape en attente, le moteur demande : la personne connectée remplace-t-elle aujourd'hui l'un des approbateurs ? Cela donne sans travail de plus :

- les demandes **déjà en attente** au début de l'absence apparaissent chez le remplaçant ;
- à la fin, ou si le remplacement est arrêté, elles le quittent à la requête suivante ;
- aucun circuit ouvert n'est réécrit, donc rien à migrer.

La personne absente doit **elle-même pouvoir encore décider** : rôle toujours porté, portée qui couvre l'enregistrement, non écartée. Un remplacement ne donne jamais plus que ce qu'avait la personne remplacée. En production, ses rôles sont ceux de sa dernière connexion : un rôle retiré pendant l'absence n'est connu qu'à son retour (section 9).

*Écarté :* ajouter le remplaçant à la liste figée, comme l'escalade. Il faudrait retrouver et corriger tous les circuits ouverts au début, à la fin et à chaque arrêt.

### D4. L'analyste l'autorise, circuit par circuit

```json
"delegation": true
"delegation": { "role": "chef-de-service" }
```

- **Absente ou `false`** : aucun remplacement sur ce circuit. C'est le défaut.
- **`true`** : la personne absente choisit parmi les utilisateurs de l'application.
- **Un rôle** : le remplaçant doit porter ce rôle du module au moment de décider. Si l'entité est cloisonnée, la portée de ce rôle doit couvrir l'enregistrement : un chef du site Sud ne remplace pas au site Nord.

Rôle inconnu : `reference-inconnue`. Le descripteur de référence suit le renommage et « Utilisé par ». Le schéma reste compatible ; seul le sens de `true` passe de « sans effet » à « exécuté ». Aucun projet d'exemple ne l'emploie.

*Écarté :* exiger d'office le même rôle que la personne absente. Une directrice ou un gestionnaire est souvent seul à porter le sien : personne ne pourrait remplacer.

### D5. Qui le déclare

- **Soi-même.** Tout utilisateur connecté peut nommer son remplaçant. S'il n'approuve jamais rien, sa ligne n'a pas d'effet.
- **Un gestionnaire, pour une absence imprévue.** Une rubrique du rôle, `"replacements": "write"`, l'autorise pour les circuits de son module. Comme pour la reprise de données, ce rôle est sans `for` et, s'il porte une portée, de portée `all`. Il ne peut pas se nommer lui-même remplaçant : ce serait s'accorder un pouvoir de décision. Il peut arrêter tout remplacement qui touche son module, même déclaré plus largement : arrêter ne fait que retirer un pouvoir, et les deux personnes sont prévenues.
- **Le remplaçant n'a pas à accepter**, mais il peut mettre fin à un remplacement qu'il ne peut pas assurer.

Un remplacement vaut pour tous les modules, ou pour ceux qu'on choisit ; celui d'un gestionnaire, pour les siens seulement. Plusieurs remplaçants peuvent se partager une même période : l'un est parfois l'auteur de la demande et ne peut pas la décider.

### D6. Une période, sans motif

- Deux dates, incluses, dans le fuseau de l'application. La fin est obligatoire et au plus 366 jours après le début : un pouvoir oublié s'éteint seul. On recrée une ligne pour prolonger.
- Le début est aujourd'hui ou plus tard. Une décision déjà prise ne se régularise pas après coup.
- **On ne demande pas le motif.** Une absence peut tenir à la santé ; l'application n'a pas besoin de le savoir (P-20).
- Une ligne ne se modifie pas : on l'arrête et on en crée une autre. Elle garde qui l'a créée, quand, et qui l'a arrêtée. Elle ne se supprime pas.

### D7. Pas de chaîne

Si Mariama remplace Ibrahima et part à son tour, son propre remplaçant ne reçoit pas les demandes d'Ibrahima. Sinon une décision finirait chez quelqu'un que la première personne n'a jamais choisi. La page avertit quand un remplaçant est lui-même absent sur la période, sans l'interdire.

## 4. La séparation des tâches

### D8. Ceux qui sont écartés le restent

Le remplaçant est jugé comme un approbateur à chaque décision : ni l'auteur de la demande (sauf `allowSelfApproval`), ni l'auteur déclaré d'une reprise, ni une personne d'`excludeApprovers`. La personne absente non plus : écartée d'une demande, elle ne peut pas y envoyer quelqu'un.

### D9. Une seule décision par tour

Fatou, gestionnaire, remplace Ibrahima, directeur. Sur une même demande, elle viserait l'étape du directeur puis la sienne : deux visas prévus, une seule personne. L'essai le confirme : sans règle, une seule personne valide la demande.

**Règle.** Une personne qui a décidé une étape en remplacement n'en décide aucune autre du même tour, à aucun titre. Une personne qui a décidé en son nom ne décide plus en remplacement dans ce tour.

- Entre les deux titres pour **la même étape**, son nom propre l'emporte.
- En parallèle, un accord en son nom vaut toujours pour toutes ses étapes ; un accord en remplacement ne vaut que pour une.
- **Risque accepté :** l'étape suivante peut n'avoir plus personne pour la décider. La sortie est le même outil : Fatou, ou un gestionnaire, nomme un remplaçant à Fatou. Vérifié à l'essai. La fiche dit : « Vous avez déjà décidé une étape de cette demande en remplacement. »
- Le cumul de deux étapes par une personne **désignée deux fois par l'analyste** ne change pas : D-H5 le garde pour après le pilote.

*Écarté :* permettre le cumul et l'inscrire à l'historique. Un remplacement est décidé par un utilisateur, pas par l'analyste ; il ne doit pas défaire un contrôle du modèle.

### D10. Ce que lit le remplaçant

Il lit la demande entière tant qu'une étape l'attend, comme tout approbateur, même hors de sa structure. Ensuite il ne garde que celles qu'il a décidées. Les autres lui redeviennent invisibles. La personne absente en est avertie au moment de choisir : « Cette personne lira les demandes qui vous attendent. »

## 5. La trace

### D11. Deux noms, une signature

| Lieu | Ajout au contrat |
|---|---|
| Historique, entrées `step`, et `transition` que cette décision franchit | `onBehalfOf: { login, label }`, figé comme `by` |
| `_approval.steps[]` décidée | `onBehalfOf` |
| `_approval.steps[]` en attente | `replacedBy: [{ login, label }]` sur l'approbateur, pour savoir à qui s'adresser ; ni dates, ni module |
| `GET /api/tasks` | `onBehalfOf` ; absent si la personne est attendue en son nom |

`by` reste **toujours** la personne qui a décidé. Un client qui ignore `onBehalfOf` affiche donc un nom vrai. L'écran écrit : « Approuvée par Mariama Ba, en remplacement de Ibrahima Sow ».

**Documents.** La signature rendue est celle du remplaçant, jamais celle de la personne absente. Une source `"show": "onBehalfOf"` écrit le nom de la personne remplacée, vide sinon. Le validateur avertit (`remplacement-non-mentionne`) quand un document montre une étape d'un circuit à remplacement sans ce champ. La valeur de `by` ne change pas : une mention ajoutée d'office déborderait d'un champ dimensionné pour un nom.

**Rôle exercé (D-H4).** Quand le journal probant le notera, ce sera le rôle au titre duquel la personne *absente* était désignée. Les deux informations se complètent.

## 6. Prévenir

### D12. Les notifications

- Une étape s'ouvre, ou est relancée : le remplaçant reçoit le même modèle que l'approbateur (`approval-requested`, `approval-reminder`), avec la variable `{{_onBehalfOf}}`. Le modèle par défaut ajoute « En remplacement de … ». La personne absente reçoit toujours la sienne.
- Au début : une seule notification, `replacement-started`, « Vous remplacez Ibrahima Sow du 4 au 15 janvier ; 6 demandes attendent déjà. » Elle part à la création si la période commence le jour même, sinon au premier passage des échéances de ce jour.
- Quand un remplacement est déclaré par un gestionnaire, ou arrêté par qui que ce soit, les personnes concernées autres que l'auteur du geste sont prévenues (`replacement-changed`).
- **Courriel.** Il suit la notification et ne connaît aucune règle de remplacement (chantier 17, DA-30).

### D13. L'annuaire

`spring-react` peut oublier une personne qui ne s'est plus connectée depuis `defar.annuaire.conservation`. Avec une durée d'un mois, un congé de cinq semaines suffirait : le rôle n'aurait plus de porteur, les nouvelles étapes plus d'approbateur, et le remplacement plus d'effet. Une personne citée par un remplacement en cours ou à venir est donc gardée jusqu'à sa fin.

Un remplaçant se choisit parmi les personnes connues de l'annuaire, donc déjà connectées une fois ou déclarées par l'exploitant.

## 7. Réalisation

**Modèle.** `business-lifecycle` 2.7.0. La notion quitte la table du différé (`approval.delegation`, `src/capacites.js`) et sa sonde s'inverse. **D14** : capacité `delegation/1`, donc `defar-modele/2`, seulement pour un circuit qui l'emploie ; les autres modèles restent identiques à l'octet. Un socle qui ne la connaît pas refuse de démarrer ; c'est le cas de `dotnet-react`, en pause.

**Contrat.** Routes présentes seulement avec la capacité :

| Route | Effet |
|---|---|
| `GET /api/replacements` | les miens, donnés et reçus ; `?scope=managed` pour un gestionnaire |
| `POST /api/replacements` | `{ absent?, replacement, from, to, modules? }` ; `absent` réservé au gestionnaire |
| `POST /api/replacements/{id}/stop` | la personne absente, le remplaçant ou un gestionnaire |
| `GET /api/replacements/candidates?q=` | recherche dès deux lettres, 20 résultats, nom et identifiant seulement |

Refus (`422`) : période invalide, soi-même, personne inconnue, même remplaçant déjà nommé sur une période qui chevauche, remplaçant sans effet car aucun circuit visé ne l'admet. `403` pour qui n'a pas le droit.

**Données.** Table `defar_remplacement` dans `spring-react`, `_replacements` dans la référence. Le nom de la personne remplacée entre dans les étapes de `defar_approbation` et dans `defar_historique`. Le numéro de version des tables du système se prend à la fusion. Le renommage d'un module suit dans la table.

**Requêtes.** Le moteur lit d'abord les personnes que l'utilisateur remplace aujourd'hui, presque toujours aucune. Sans remplacement, les requêtes actuelles ne changent pas. Sinon, la recherche porte sur quelques logins de plus. Le filtre `awaitingDecision`, les listes et `conditionApprobateur` suivent la même règle ; leur coût se mesure sur le banc de charge du L4.

**Mise à jour d'une application** ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M7). Un circuit ouvert finit comme il a commencé : `delegation` fait partie de la définition gardée. Retirer l'option ne retire donc pas les remplacements aux demandes déjà ouvertes. Les remplacements en cours restent valables d'une version à l'autre.

**Studio et bon.** La case « Un approbateur peut déléguer » devient « Une personne absente peut être remplacée », avec le choix « par tout utilisateur » ou « par un porteur du rôle … ». `modifierCircuit` accepte la forme nouvelle. Section « Remplacements » du bon : circuits qui l'admettent, rôle exigé, rôles gestionnaires.

**Écrans** ([maquette UX-I](design/maquettes/UX-I/README.md)) : page « Remplacements », ouverte depuis le menu de la personne ; vue du gestionnaire ; mention dans « Mes tâches », la fiche et l'historique ; circuit dans le studio.

## 8. Ce que les essais ont montré

Prototype dans une copie jetable de la référence, sur `gestion-salles` modifié. Les 815 tests rejoués (moteur de référence et personnes écartées) passent, sauf un qui lit un document absent de la copie.

| Cas | Résultat |
|---|---|
| Sans remplacement (témoin) | accord `403` |
| Déclaré alors que la demande attendait déjà | la tâche apparaît, accord `200`, les deux noms à l'historique |
| Circuit sans l'option | `403` |
| Remplaçant auteur, ou bénéficiaire écarté | `403` |
| Personne absente qui a perdu le rôle | `403`, tâche disparue |
| Remplaçant d'un remplaçant | `403` ; la personne absente, elle, peut décider |
| Deux étapes par la même personne, sans D9 | `200`, `200`, demande **validée par une seule personne** |
| Même cas, avec D9 | `200`, puis `403` ; un remplaçant de cette personne débloque : `200` |
| Parallèle, deux personnes absentes, un seul remplaçant | un accord sur deux |
| Lecture, pour une personne sans autre droit | `404` avant, `200` pendant et dans la liste ; après l'arrêt, `200` si décidée, `404` sinon |
| Refus par le remplaçant | admis ; le prototype n'y écrivait pas `onBehalfOf` : la clôture par refus est un second endroit à ne pas oublier |

## 9. Limites écrites

- Un rôle retiré dans le fournisseur d'identité à une personne absente n'est connu qu'à sa prochaine connexion. Son remplaçant garde le pouvoir jusqu'à la date de fin ou l'arrêt par un gestionnaire. Le bon le dit.
- Un remplacement ne se limite ni à un circuit précis, ni à un montant.
- Pas de remplaçant proposé d'office depuis l'organigramme.
- Le remplacement vaut dans une application. Un remplacement commun à toutes relève du portail (L10).
- L'application ne sait pas qui est absent : sans déclaration, seules les relances et l'escalade jouent.

## 10. Ce qu'Ismaël peut changer

1. **Qui peut remplacer (D4).** Par défaut, l'analyste choisit entre tout utilisateur et un rôle. *Autre choix : toujours exiger un rôle.*
2. **Une seule décision par tour (D9).** *Autre choix : admettre le cumul, avec trace.*
3. **Le gestionnaire (D5).** *Autre choix : seule la personne absente déclare ; une maladie imprévue attend alors l'escalade.*
4. **La durée d'un an au plus (D6).**

**Grille EXT-02.** L'existant ne suffit pas : l'escalade attend le délai et ne vise pas une personne choisie ; changer les rôles ne laisse pas de trace et ne vaut pas pour une règle. Le besoin est général à tout circuit, se dit sans code, se teste dans les deux moteurs et ne coûte rien à une application qui ne l'emploie pas. Principes : P-13, P-14, P-15, P-20 ; aucun n'est modifié.

## 11. Étapes et preuves

1. **Modèle et référence** : schéma, validateur, résolution, capacité, moteur, routes, notifications ; étape de scénario `replace` et constat `onBehalfOf` ; un test par ligne de la section 8, plus dates limites et fuseau.
2. **`spring-react`** : table, requêtes, annuaire (D13), mêmes cas sur PostgreSQL, arrêt pendant une décision, refus de démarrer sans la capacité. À la réalisation : un circuit gardé d'une version précédente (`formerCircuits`) qui porte `delegation` requiert lui aussi `delegation/1` et les deux modèles de notification.
3. **Documents** : source `onBehalfOf`, avertissement, vecteurs, dans les deux moteurs.
4. **Fabrication et outillage** : famille `remplacements` avec un mutant par règle D3, D7, D8, D9 et D10 ; section du bon, opération typée, comparaison, studio. Exemples : `epreuve-documents` et, pour la portée, `epreuve-cloisonnement`.
5. **Écrans des applications**, selon la maquette UX-I validée ; parcours et axe. *Réalisée le 22 décembre 2026 ([`client-web.md`](client-web.md), « Remplacements »).* Ajout à la maquette : le bandeau de décision porte les boutons d'accord et de refus quand l'écran du remplaçant ne les a pas, faute de quoi il ne pourrait pas décider. Limite : sans aucun écran de l'entité dans son profil, il voit la tâche sans pouvoir ouvrir la demande.

L'étape 1 touche `src/execution/workflow.js` et l'étape 2 `socle/processus` : elles passent après M7 de la mise à jour (ligne A) et se coordonnent avec le journal probant (ligne G). La conception des courriels n'attend rien d'ici.
