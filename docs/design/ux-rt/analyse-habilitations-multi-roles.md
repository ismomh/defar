# Habilitations contextualisées et expérience multi-rôles : état des lieux

> **Statut :** analyse du 21 décembre 2026, **décisions D-H1 à D-H7 validées par Ismaël le 22 décembre 2026** et inscrites au registre ([DA-17](../../decisions/registre.md)). Corrigée le même jour après essais (section 10). Ce document ne modifie pas le code.
> **Question posée :** un même utilisateur exerce plusieurs responsabilités dans des périmètres différents (agent du service A, chef de projet du service B, responsable du projet BAOBAB, membre d'un comité, administrateur d'une application). Defar le permet-il déjà, avec une seule identité, sans qu'un rôle déborde de son périmètre ? Et comment le montrer à l'écran ?
> **Sources lues :** `docs/metamodele.md` (« Sécurité », « Workflows », « Organisation ») ; `docs/execution.md` (« Utilisateurs et sessions », « Droits et cloisonnement », « Portée d'un rôle », « Rôles réservés à une structure », « Cloisonnement par structure », circuits, « Tâches », « Historique ») ; `docs/contrat-api.md` (`_allowed`, `_approval`, tâches, historique, `/api/meta/session`) ; `docs/conception-cloisonnement.md` (décisions 1 à 14, section 13) ; `docs/analyse-pilote-formulaires.md` (décisions 7, 12, 13) ; `docs/decisions/registre.md` (DA-04, DA-05, DA-15) ; `docs/consolidation/B-matrice-recommandations.md` (SEC-04, SEC-05, SEC-06, BUS-02) ; `ARCHITECTURE-PRINCIPLES.md` (P-13, P-14) ; `docs/design/ux-rt/conception-suivi-approbations.md` ; `docs/design/runtime-ux-recommandations.md` ; `src/execution/workflow.js` ; client `clients/web/src/coquille/`.

## 1. Synthèse

Defar couvre déjà l'essentiel du **RBAC contextualisé**, mais sur **un seul axe** : la structure de rattachement de la personne.

- **Ce qui est couvert.** Une personne cumule des rôles. Chaque rôle ne vaut que dans sa portée, calculée à chaque requête. Les droits sont additionnés rôle par rôle, enregistrement par enregistrement, et le serveur dit ce qui est permis sur chaque fiche (`_allowed`, `canDecide`). Il n'y a donc **pas de profil à choisir** : c'est déjà le comportement voulu par le point « Activation simultanée ».
- **Ce qui est couvert autrement.** La responsabilité sur un objet (responsable du projet BAOBAB) passe par les **données** : une relation de l'objet vers la personne, un filtre de rôle et des approbateurs désignés par règle. C'est du ReBAC, sans le nom. Limite : la relation doit mener à **une seule** personne ; un comité saisi comme liste de membres n'est pas couvert, un comité défini comme rôle applicatif l'est.
- **Ce qui manque.**
  - **Plusieurs rattachements**, c'est-à-dire « tel rôle sur telle structure » pour une même personne. C'est **hors champ par décision** : décision 2 et section 13 de la conception du cloisonnement, DA-04.
  - **Délégation et intérim** (chantier 20).
  - **Affectations datées.**
  - **« En qualité de »** dans l'historique.
  - **Séparation des tâches** au-delà de l'auteur d'un circuit.
  - **Périmètre et responsabilité dans « Mes tâches ».**
  - **Sélecteur de contexte.**

Les manques de sécurité ne doivent pas être confondus avec les manques d'ergonomie. Le sélecteur de contexte et l'enrichissement de « Mes tâches » relèvent de l'**UX**. Ils peuvent se construire sur les mécanismes existants sans toucher aux droits. Les rattachements multiples, la délégation et la séparation des tâches relèvent de la **sécurité**. Ils demandent une conception, que le pilote doit d'abord justifier (DA-04).

## 2. Tableau de vérification

Légende : **Oui** = prévu et implémenté (référence et `spring-react`) ; **Prévu** = prévu, non implémenté ; **Partiel** = partiellement couvert ; **Non** = non prévu ; **Contre** = en contradiction avec une décision existante.

| Besoin | Déjà prévu ? | Implémenté ? | Mécanisme existant | Écart | Référence |
|---|---|---|---|---|---|
| Plusieurs rôles pour un utilisateur | Oui | Oui | Rôles applicatifs venus du jeton (`auth.rolesClaim`) ; rôles de module = union des `includes` | — | `execution.md`:36 ; `metamodele.md`:781-806 ; `cibles/spring-react.md`:994-996 |
| Rôle dans un périmètre déterminé | Oui | Oui | `scope` d'un rôle (`structure`, `descendants`, `{ level }`, `all`) appliqué aux entités cloisonnées (`behaviors.dataScope`) ; `for` qui réserve un rôle aux personnes rattachées à une structure ; `filter` d'un rôle | Le périmètre est **relatif au rattachement** de la personne, jamais une structure nommée par affectation | `metamodele.md`:935-975 ; `execution.md`:94-130 ; `conception-cloisonnement.md`, décisions 1, 2, 8 |
| Même rôle dans plusieurs périmètres | Non (écarté) | Non | Seule approche : un rôle `for` par structure, mais la personne doit y être **rattachée**, donc une seule | **Une seule structure de rattachement par personne** ; affectations explicites rôle × structure hors champ | `metamodele.md`:930 ; `conception-cloisonnement.md`, décision 2 et section 13 ; `analyse-pilote-formulaires.md`, décision 13 ; DA-04 |
| Rôles différents selon services, projets, applications | Partiel | Partiel | Applications : rôles propres à chaque application (son jeton, ses rôles). Services : `for` et `scope`, mais sur le seul rattachement. Projets : relation de l'objet vers la personne + filtre de rôle + approbateur par règle | Agent du service A **et** chef de projet du service B : impossible si B n'est pas sous le rattachement de la personne (sauf portée `all`, trop large) | idem ; `execution.md`:80-92 (filtres) |
| Fonction organisationnelle ≠ rôle applicatif | Oui | Oui | Fonction : rattachement (`Agent.structure`), niveau de structure, règles `rh-socle:managerOf`, `sameStructureAs`. Rôle applicatif : `roles.json` et le jeton | La fonction « chef de service » est **déduite** par règle (`managerOf`), non déclarée comme fonction ; pas d'entité « fonction » | `metamodele.md`:921-933, 449 ; `conception-cloisonnement.md`, décision 3 |
| Héritage contrôlé des habilitations organisationnelles | Oui | Oui | `scope: descendants` et `{ level }` ; `for` avec `includeDescendants` (faux par défaut) ; `onNoApprover` | Héritage seulement vers le bas de l'arbre ; jamais implicite | `execution.md`:94-102, 104-112 ; décision 8 |
| Affectations temporaires | Non | Non | Indirect : le fournisseur d'identité retire le rôle, ou l'administrateur change le rattachement ; effet dès la requête suivante | Aucune date de début ni de fin sur un rôle ou un rattachement | `execution.md`:102, 110 ; BUS-02 |
| Délégation, réaffectation | Prévu (chantier 20) | Non | `approval.delegation` accepté par le schéma, **sans effet** (notion différée, relevée au bon) ; escalade `escalateTo` (ajout d'approbateurs après délai) | Ni délégation, ni intérim, ni réaffectation d'une tâche | `metamodele.md`:449 ; `conception-capacites.md`:156 ; `analyse-pilote-formulaires.md`, décision 7 ; BUS-02 ; `conception-suivi-approbations.md`:108, 136 (E11) |
| Contrôle des permissions au niveau des objets | Oui | Oui | Visibilité par rôle (`filter` ∧ portée), niveau par membre, périmètre après écriture, canaux 9a à 9d, approbateur désigné qui lit | — | `execution.md`:80-92, 121-130 ; P-13 |
| Détermination dynamique des actions | Oui | Oui | `_allowed` (`update`, `delete`, `transitions`, `unavailable` avec motif `state`, `approval`, `forbidden`, `condition`), `_approval.canDecide`, conditions `when` évaluées par le serveur | — | `contrat-api.md`:62-72 ; `execution.md`:341 |
| Séparation des responsabilités, conflits d'intérêts | Partiel | Partiel | L'**auteur de la demande** (`openedBy`) et l'auteur déclaré d'une reprise sont écartés des approbateurs, sauf `allowSelfApproval` ; personne ne modifie son propre rattachement | Rien n'empêche la même personne de décider **deux étapes** d'un même circuit, ni d'approuver une demande **dont elle est le bénéficiaire** si un autre l'a soumise ; pas de règle d'incompatibilité entre rôles | `src/execution/workflow.js`:321-325 ; `execution.md`:331, 118 ; P-14 |
| Traçabilité de la responsabilité exercée | Partiel | Partiel | Historique en ajout seul : `by` figé (login et nom), libellé de l'étape (`stepLabel`), transition ; `_audit` du dernier auteur | Le **rôle** au titre duquel la personne agit n'est pas noté (« en qualité de ») ; pas de journal probant des mutations (DA-05, au L4) | `execution.md`:365-390 ; `contrat-api.md` « Historique » ; DA-05 ; SEC-04 |

**Modèles d'accès :**

| Concept | Couverture dans Defar | Où |
|---|---|---|
| **RBAC contextualisé** (scoped RBAC) | Oui, sur un seul axe : la portée du rôle est calculée depuis le rattachement de la personne ; les rôles s'additionnent, chacun dans sa portée | `scope`, `for`, `dataScope` |
| **ABAC** | Partiel et volontairement fermé : attributs de l'objet (état, montant, catégorie) dans les gardes `when`, les filtres de rôle et les conditions d'étape ; attributs de la personne par `currentUser`. Pas de politique ABAC générale ; DA-04 a écarté les portées par attribut | règles `filter`, `condition`, JSON Logic ; DA-04 |
| **ReBAC** | Partiel, par les données : relation de l'objet vers une seule personne (`responsable`, `demandeur`), règle `currentUser({ field })`, approbateur par règle sur un chemin | filtres de rôle ; `analyse-pilote-formulaires.md`:130 (E1) |

## 3. Fonctionnement actuel

1. **Identité unique.** Une personne a un identifiant de connexion, un nom et des rôles applicatifs. En production, ils viennent du jeton OIDC ; à l'essai, du persona. Sa fiche dans l'entité des utilisateurs (`auth.user`) porte son **rattachement**, une seule structure (`execution.md`:36-38 ; `metamodele.md`:930).
2. **Des rôles applicatifs aux rôles de module.** Un rôle applicatif regroupe des rôles de module (`includes`). Les rôles de module de la session en sont l'union, **moins** les rôles `for` dont la personne n'est pas rattachée à la structure. Ce calcul est refait **à chaque requête** (`execution.md`:36, 104-112).
3. **Droits rôle par rôle.** Pour un enregistrement, chaque rôle ne compte que si son filtre le montre et, pour une entité cloisonnée, si sa structure est dans la portée de ce rôle pour cette personne. Les droits des rôles qui le voient s'additionnent (décision 1 : un « et » dans chaque rôle, un « ou » entre rôles). Un rôle `all` n'est pas annulé par un rôle restreint (`execution.md`:80-92, 121-125).
4. **Actions affichées.** Le serveur calcule `_allowed` sur chaque fiche, avec le motif de chaque transition indisponible, et `canDecide` sur le circuit en cours. Le client n'infère rien (`contrat-api.md`:62-72 ; `conception-suivi-approbations.md`:37).
5. **Approbateurs.** Ils sont désignés par un rôle, une personne ou une règle (`managerOf`, responsable de l'objet). Ils sont réduits à ceux dont la portée couvre l'enregistrement (9c) et figés à l'ouverture de l'étape. Une désignation par rôle est revérifiée à chaque requête. L'auteur de la demande est écarté (`execution.md`:328-341).
6. **Tâches.** `GET /api/tasks` sert toutes les étapes en attente de la personne, **tous modules et toutes entités confondus**. Chaque tâche porte l'objet (`entity`, `record._display`), l'action (`transitionLabel`, `reject`), l'étape (`step`), l'ancienneté et l'échéance (`since`, `dueAt`, `late`) et l'écran où la traiter (`contrat-api.md` « Tâches »).
7. **Historique.** Le journal des actes est en ajout seul. La personne et les libellés y sont figés au moment de l'acte, et il reste lisible même après un changement d'habilitation. Il ne garde pas le rôle exercé (`execution.md`:365-390).

## 4. Couverture des cas d'utilisation

| Cas | Couverture | Comment, ou ce qui manque |
|---|---|---|
| Plusieurs rôles dans un même périmètre | **Oui** | Union des rôles ; droits additionnés par enregistrement |
| Rôles différents dans plusieurs périmètres | **Partiel** | Oui si les périmètres sont emboîtés sous le rattachement (`descendants`, `{ level }`), ou si l'un est transverse (`all`). Non pour deux structures sœurs : un seul rattachement |
| Responsabilité sur un projet transversal | **Oui, par les données** | `Projet.responsable` → personne ; rôle « chef de projet » avec filtre `currentUser({ field: "responsable" })` ; approbateur par règle sur `projet.responsable`. La responsabilité suit la donnée, pas un rôle × projet |
| Agent dans plusieurs structures | **Non (décision)** | Hors champ (décision 2, section 13 du cloisonnement ; DA-04 : à rouvrir si le pilote le montre) |
| Délégation temporaire | **Non** | Chantier 20. Contournement : rôle donné puis retiré dans le fournisseur d'identité, sans trace « pour le compte de » |
| Changement d'affectation | **Oui** | Effet dès la requête suivante (`for`, portée). Avec un `dataScope` par chemin, l'historique suit la personne ; par relation directe, la structure est figée. Une tâche désignée par personne ou par règle reste acquise (`execution.md`:341) |
| Héritage direction → services | **Oui** | `descendants`, `{ level }`, `includeDescendants` |
| Création quand plusieurs périmètres sont possibles | **Partiel** | Relation directe de cloisonnement : la structure du rattachement est le défaut, et un autre choix dans la portée est admis (périmètre contrôlé à l'écriture) ; la liste de choix ne montre que les cibles visibles (9a). L'UX ne dit pas « au titre de quel périmètre » ; pour un projet, le choix se fait parmi les projets visibles |
| Tâche ouverte depuis l'espace transversal | **Oui, à enrichir** | La tâche ouvre son écran (`screen`). Sans périmètre ni responsabilité affichés hors du libellé d'étape |
| Conflit entre responsabilités | **Partiel** | Auteur écarté. Rien pour : deux étapes d'un même circuit par la même personne ; bénéficiaire ≠ soumetteur ; rôles incompatibles |
| Interdiction d'approuver sa propre demande | **Oui, sur l'auteur** | `openedBy` écarté (`workflow.js`:325), sauf `allowSelfApproval`. Pas (confirmé par essai) sur le bénéficiaire désigné par un champ (`demandeur`) quand un autre a soumis |
| Historique après modification des habilitations | **Oui** | Personnes et libellés figés ; lecture selon les droits du moment (un ancien approbateur lit toujours) ; le rôle exercé n'est pas gardé |

## 5. Capacités disponibles et réutilisables

- **Pour la sécurité, sans rien ajouter :**
  - portée par rôle et rôles réservés ;
  - filtres de rôle ;
  - approbateurs par règle ;
  - écart de l'auteur ;
  - recalcul à chaque requête.
- **Pour l'interface :**
  - `_allowed` et ses motifs ;
  - `canDecide` ;
  - `GET /api/tasks` transversal, avec `dueAt` et `late` depuis le 21 décembre ;
  - `_approval` avec `run` et `round` ;
  - historique filtrable (`order`, `kind`) ;
  - `moduleRoles` de `/api/meta/session`, après le filtre `for`.
- **Pour l'analyste :**
  - matrice des droits par rôle applicatif, avec colonne « Portée » et badge « réservé à … » ;
  - vue « Structures » et « voir en tant que » du studio, qui montrent déjà, persona par persona, ce que chaque rôle ouvre (`docs/studio.md`, chantier 14).
- **Pour le filtrage d'une liste :** un filtre côté client ne peut que restreindre (`runtime-ux-recommandations.md`:51). Un « contexte de travail » qui ajoute un filtre sur la structure ou sur le projet n'étend donc aucun droit **par construction**.

## 6. Lacunes

**Sécurité (à concevoir avant d'être codé) :**

- **S1. Rattachements multiples ou affectations rôle × structure.** Exclus par décision (décision 2, DA-04). C'est la seule réponse propre au cas « agent en A, chef de projet en B » quand A et B sont sœurs. À ne rouvrir que sur un cas réel du pilote.
- **S2. Délégation et intérim** (chantier 20, BUS-02). Ils demandent « pour le compte de » dans l'historique et dans la tâche, une durée de validité et une limite de ce qui se délègue.
- **S3. Séparation des tâches au-delà de l'auteur.** Trois cas :
  - même personne sur deux étapes d'un circuit (en parallèle, un seul accord vaut pour toutes ses étapes : `execution.md`:337) ;
  - bénéficiaire désigné par un champ, quand un autre a soumis ;
  - rôles incompatibles.
  
  P-14 en fait un principe, sans mécanisme au-delà de l'auteur.
- **S4. Affectations datées.** Aucune échéance sur un rôle ni sur un rattachement. Le fournisseur d'identité peut la porter pour les rôles ; rien pour le rattachement.

**Traçabilité :**

- **T1. Responsabilité exercée** : l'entrée d'historique ne dit pas au titre de quel rôle la personne a agi. Pour une étape, `stepLabel` en tient lieu. Pour une transition ordinaire, rien.

**Expérience (sans effet sur les droits) :**

- **U1.** Pas de **sélecteur de contexte**.
- **U2.** « Mes tâches » ne montre ni le **périmètre** de l'objet ni la **responsabilité** exercée, en dehors du libellé d'étape.
- **U3.** `/api/meta/session` ne sert pas la liste des **périmètres de travail** de la personne : son rattachement, et les structures couvertes par la portée de chacun de ses rôles. Le client ne peut donc pas construire le sélecteur sans recalculer la portée, ce qui lui est interdit (pas de règle métier dans le client).
- **U4.** Pas d'explication « pourquoi puis-je » côté application ; le plan UX la prévoit côté studio (UX-B, `F-plan-ux-ui.md`:35).

Aucune **contradiction** avec une décision existante n'a été relevée dans les besoins exprimés, **sauf** « même rôle dans plusieurs périmètres » et « agent intervenant dans plusieurs structures ». Tous deux s'opposent à la décision 2 du cloisonnement et à DA-04 tant qu'aucun cas réel ne les justifie. Le présent document ne les tranche pas.

## 7. Recommandations UX pour les utilisateurs multi-rôles

1. **Pas de changement de profil.** Le runtime calcule déjà les droits objet par objet. Un sélecteur de profil qui réduirait les rôles de la session serait un mécanisme de sécurité de plus, en double de `scope` et `for`. Ne l'envisager que pour une séparation stricte exigée par un cas réel (voir D-H5).
2. **Sélecteur de contexte de travail, filtre de navigation seulement.**
   - **Valeurs :** « Tous mes périmètres » (le défaut), puis les périmètres de la personne :
     - sa structure de rattachement ;
     - les structures couvertes par ses rôles restreints, regroupées par niveau ;
     - éventuellement les objets dont elle est responsable (projets).
   - **Effet :** il ajoute un filtre aux listes, aux tableaux de bord et à « Mes tâches », et mémorise le choix dans la session du navigateur. Il ne change ni `_allowed`, ni l'accès direct à une fiche par lien, ni les notifications.
   - **Masqué** quand la personne n'a qu'un périmètre pertinent, ou qu'un rôle `all` sans autre rôle restreint.
   - **Libellé honnête :** « Afficher : Service B ». Jamais « Agir en tant que ».
3. **« Mes tâches » transversal, enrichi.** Pour chaque tâche, afficher :
   - **l'objet** (référence, `_display`) ;
   - **le périmètre** (structure de l'enregistrement, ou projet) ;
   - **la responsabilité** (libellé de l'étape, et plus tard « pour le compte de » avec la délégation) ;
   - **l'action attendue** (`transitionLabel`) ;
   - **l'échéance** (`dueAt`, `late`), seulement si l'étape déclare un délai (`timeout`, facultatif).
   
   Regrouper par périmètre quand il y en a plusieurs, et ne pas grouper sinon. « Traiter à la suite » (UX-RT étape 7) suit l'ordre affiché.
4. **Actions contextualisées sur la fiche.** Lire `_allowed` et `canDecide` tels quels, sans les déduire du rôle. Quand une action est indisponible, afficher son motif (`unavailable`). Sous la situation du dossier (DA-15), ajouter une ligne discrète « Étape qui vous attend : Visa du contrôle », à partir de l'étape qui attend la personne ; rien d'autre n'est inféré. Le libellé d'une étape n'est pas toujours une fonction : ne pas écrire « Vous intervenez comme ».
5. **Création quand plusieurs périmètres sont possibles.** Préremplir la structure du rattachement, comme aujourd'hui. Si le contexte de travail en désigne une autre que la portée admet, la proposer ; le serveur reste juge. Ne jamais proposer une valeur hors de la liste servie.
6. **Historique.** Montrer « par Moussa Ndiaye, Chef de service » pour une étape, à partir de `stepLabel`, déjà servi. Ne rien inventer pour les transitions ordinaires tant que T1 n'est pas tranché.
7. **Distinguer à l'écran.** Le contexte de travail est un **filtre** ; ses puces suivent la même forme que les filtres de liste, avec « Effacer » (étape 7 de la maquette). La séparation des responsabilités, elle, est une **règle du serveur**, dont le motif apparaît sur l'action refusée.

## 8. Adaptations minimales

Classées de la moins coûteuse à la plus coûteuse. Aucune n'est engagée par ce document.

| # | Adaptation | Nature | Coût | Mécanisme réutilisé |
|---|---|---|---|---|
| A1 | Afficher dans « Mes tâches » l'échéance quand elle existe (l'étape et le retard y sont déjà) ; dans la fiche, « Étape qui vous attend » | UX, client seul | faible | `step`, `_approval.steps`, `canDecide` |
| A2 | Ajouter à chaque tâche le **périmètre** de l'enregistrement (`scope: { key, label }` : la structure au bout de `dataScope`, si l'entité est cloisonnée), lu avec les droits de la personne | contrat, additif | faible | `dataScope`, chemin déjà calculé (9c) |
| A3 | Servir dans `/api/meta/session` les **périmètres de travail** : `workContexts: [{ key, label, level }]`, calculés par le serveur depuis le rattachement et la portée de chaque rôle restreint ; absent sans organisation | contrat, additif | moyen | `ensembleDePortee`, `src/portee.js`, `WITH RECURSIVE` |
| A4 | Sélecteur de contexte dans la coquille du client, appliqué comme filtre de liste (`filter` sur le chemin de cloisonnement) ; `GET /api/tasks`, paginé et sans filtre, demande un paramètre du serveur | UX, client | moyen | filtres de liste, qui ne font que restreindre |
| A5 | Enregistrer dans l'historique d'une **transition ordinaire** les rôles de module qui l'ont permise (une liste : plusieurs rôles peuvent permettre le même acte) | contrat et stockage, additif | moyen | `roles` de la transition, calcul de `autorise` |
| A6 | Séparation des tâches : option de circuit « une personne ne décide qu'une étape », et écart du bénéficiaire désigné par un champ | métamodèle (`business-lifecycle`), sécurité | moyen | `ecarte` (`workflow.js`:325) |
| A7 | Délégation et intérim | chantier 20 | élevé | `delegation` déjà au schéma |
| A8 | Rattachements multiples, ou affectation rôle × structure | conception dédiée (DA-04) | élevé | `for`, portée, vecteurs `portee.json` |

A1 à A4 répondent à toute l'orientation UX demandée **sans** rien changer aux droits. A5 et A6 renforcent la traçabilité et la séparation des tâches. A7 et A8 sont des chantiers.

## 9. Décisions validées le 22 décembre 2026

- **D-H1.** **Pas de changement de profil.** Le runtime garde l'activation simultanée des rôles, déjà en place.
- **D-H2.** **Le contexte de travail est un filtre de navigation**, jamais une frontière de sécurité. Il est calculé par le serveur (A3), appliqué comme un filtre (A4), masqué s'il n'y a qu'un périmètre. Réalisation **après le temps 1 du pilote** : avec un seul rattachement par personne, il ne sert qu'à ceux qui couvrent plusieurs structures.
- **D-H3.** **« Mes tâches » montre la structure du dossier et l'échéance** (A1, A2), A2 comme ajout additif au contrat. **L'échéance est facultative** : une étape sans délai n'en affiche aucune et n'est jamais en retard. Libellé « Étape qui vous attend ».
- **D-H4.** **Rôle exercé dans l'historique** (A5), conçu avec DA-05 (journal probant, L4) pour ne pas créer deux traces. Les actes enregistrés d'ici là ne l'auront pas.
- **D-H5.** **Séparation des tâches au-delà de l'auteur** (A6), en deux cas. Bénéficiaire : concevoir maintenant une option de circuit qui écarte la personne désignée par un champ. Cumul de deux étapes par la même personne : attendre le pilote. Pas de notion générale d'incompatibilité de rôles.
- **D-H6.** **Ni rattachements multiples ni affectations rôle × structure** (A8) : DA-04 maintenue, à rouvrir sur un cas réel du pilote. Un projet à responsable unique est porté par les données, un comité par un rôle applicatif.
- **D-H7.** **Délégation et intérim** (A7) : chantier 20, rang 12. La place de « pour le compte de » est réservée dans les maquettes seulement, sans champ au contrat.

## 10. Points vérifiés le 22 décembre 2026

Essais sur une copie jetable de `gestion-salles` modifiée, avec le moteur de référence. Ils ne sont pas encore des scénarios du dépôt.

- **Comité en relation plusieurs-plusieurs : non couvert.** Un filtre de rôle `currentUser` sur une telle relation est accepté par le validateur sans remarque, mais un membre de la liste ne voit pas l'enregistrement dans la référence. D'après le code, `spring-react` refuse ce filtre (`TraducteurFiltres`, « désigne plusieurs enregistrements ») ; ce n'est pas exécuté. Faire refuser ce filtre par le validateur reste à décider.
- **Cumul de deux étapes d'un circuit séquentiel : confirmé.** La même personne, approbatrice des deux premières étapes, les a approuvées l'une après l'autre.
- **Bénéficiaire et auteur : confirmé.** Awa soumet une réservation dont Fatou est le demandeur ; après l'accord du chef, Fatou l'approuve comme gestionnaire. Seul `openedBy` est écarté. Une étape désignée par `managerOf` n'a pas ce défaut dans l'essai : le chef désigné était le supérieur du bénéficiaire.
