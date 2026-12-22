# Second pilote, guichet de formulaires : constats, écart et périmètre

Analyse de la note du 8 décembre 2026, « Besoin du second pilote : un guichet de formulaires ». Elle couvre les cinq points demandés et s'inscrit dans l'ordre validé de [`programme-version-utilisable.md`](programme-version-utilisable.md). **Validé par Ismaël le 8 décembre 2026 : les décisions 2 à 18 sont retenues telles que recommandées ; la décision 1 attend ses réponses.** Les ajouts au programme sont inscrits dans [`programme-version-utilisable.md`](programme-version-utilisable.md), section « Ajouts du second pilote ».

**Amendement du 22 décembre 2026 (DA-22) :** le pilote se fait sur des formulaires et des données fictifs, dans [`pilote/`](../pilote), sans dépôt privé ; mode d'emploi : [`pilote-temps-1.md`](pilote-temps-1.md). Les sections 5 et 9 gardent le cadrage d'origine, valable pour un projet réel.

**Confidentialité.** Le besoin vient d'une organisation réelle, mais **le projet du pilote vit hors de ce dépôt public**, dans un dépôt privé. Ici, tout est générique et fictif : familles, formulaires, sites, structures et personnes. Aucun document, gabarit ou nom réel n'entre dans ce dépôt.

Les numéros de ligne sont ceux du 8 décembre 2026. Pour `cibles/spring-react`, en cours de modification par l'étape 6 des primitives, ils sont pris au commit `5a25e5a`. Verdicts : **V** vrai, **F** faux, **PF** partiellement faux.

## Décisions qui reviennent à Ismaël

Les décisions 1 à 8 répondent aux points de la section 10 de la note ; les décisions 9 à 18 viennent de l'analyse.

Décision du 8 décembre 2026 : les recommandations 2 à 18 sont retenues ; la décision 1 (dépôt privé, analyste, structure qui valide) reste à prendre par Ismaël. *Le 9 décembre 2026, sa recommandation est retenue par délégation, à revoir par Ismaël (section 9).*

1. **Dépôt du pilote, analyste et structure qui valide les trois formulaires** (points 1 et 8 de la note). Choix d'Ismaël seul. Le studio et la chaîne prennent déjà un chemin de projet en argument.
2. **Modélisation : l'option A pour le pilote, et l'« interface d'entités » (A+I) comme trajectoire** (chantier 22). Recommandation : oui.
   Raison : A est la seule option qui tient aujourd'hui, saisie en un écran et circuit propre compris. A+I ajoute la vue transversale sans migrer de données, pourvu que les membres communs portent le même nom partout.
3. **Spécimen de signature.** Recommandation : déposé par un service qui tient un registre, lisible ensuite par le seul rendu.
   Raison : deux rôles réservent l'image à son propriétaire (constat 10), mais le déposant la télécharge à vie et les approbateurs lisent tout. Le chantier 2 amendé crée donc un accès « rendu seulement ».
4. **Demandes en cours quand un formulaire change.** Recommandation : elles finissent sous l'ancienne version.
   Raison : le document doit rester vrai. Cela demande des gabarits versionnés (2) et une décision de reprise (8), inutiles au pilote.
5. **Envoi en lot.** Recommandation : un courriel par document.
   Raison : le journal et l'échec se tiennent document par document, et les destinataires diffèrent. Aucun formulaire du pilote ne prévoit d'envoi.
6. **Site et structure.** Recommandation : un seul axe, le site étant un niveau de la hiérarchie des structures, avec une portée « même site ».
   Raison : c'est le point 5 du chantier 4, et cela évite un second cloisonnement à vérifier.
7. **Intérim.** Recommandation : après le pilote (chantier 20).
   Raison : c'est un chantier entier (absences, trace « au titre de », document) ; l'escalade sur délai, qui existe, pallie l'absence.
8. **Exigences E10 à E19.** Recommandation : confirmées et dans le pilote, E10, E12, E14, E15, et E18 si le pilote compte plusieurs sites ; confirmées pour après le pilote, E11 (native avec le 22), E16 sur le traitement (après l'étape 6 ; elle existe sur les approbations) et E17 (chantier 19) ; E13 reportée (décision 7) ; E19 confiée à une étude (chantier 23).
   Raison : ce qui entre dans le pilote tient aujourd'hui ou dans les chantiers qu'il exige (section 5) ; à trois formulaires, trois tableaux suffisent pour E11.
9. **Amender le chantier 2.** Recommandation : oui. PDF à champs obligatoire (son point 1 tranché) ; `.odt` converti une fois en `.docx` par l'analyste ; emplacements d'image liés à une étape du circuit ; rendu à la demande marqué « non définitif » ; effet « produire et attacher » à la clôture, avec empreinte ; code de vérification ; accès au spécimen par le rendu seul ; ligne du bon « l'image n'est pas une preuve ».
   Raison : c'est la décision 3 de la note, alors que le chantier 2 range la signature dans son « Hors champ ».
10. **Ordre interne du chantier 2.** Recommandation : réaliser d'abord le document d'un enregistrement et le PDF à champs, puis l'export Excel et les synthèses. C'est l'inverse de la feuille de route (export Excel en 1, gabarits en 4, PDF à champs en 5).
    Raison : le temps 2 du pilote (décision 14) n'attend que le document d'un enregistrement.
11. **Inscrire six chantiers nouveaux.** Recommandation : oui.
    - **18**, historique des circuits clos : rang 7, juste avant le 2 ; le seul que le pilote exige.
    - **19**, référence séquentielle : rang 7, avec le 2.
    - **20**, délégation et intérim : rang 12.
    - **21**, actions sur plusieurs lignes : rang 12.
    - **22**, interfaces d'entités : conception au rang 8, pendant le pilote ; réalisation avant d'étendre le guichet au-delà de trois formulaires.
    - **23**, étude des données sensibles : rang 12, avant d'ouvrir Santé et Finances.

    Le **17** (envoi des courriels) est déjà inscrit par la décision 4 du programme ; le pilote ne le demande pas.
    Raison : aucun chantier du programme ne couvre ces six besoins.
12. **Réserver une fonctionnalité à un site (E18) sans contredire « accès par `roles.json` seulement ».** Recommandation : ajouter au chantier 4 une condition de rattachement sur un rôle de module. Le rôle ne vaut que pour les utilisateurs rattachés à la structure ou en dessous, pour ses fonctionnalités, ses droits et `roleMembers` :

    ```json
    "demandeur-nord": { "label": "Demandeur du Site Nord", "features": ["niveau-acces"],
                        "for": { "structure": "SITE-NORD", "scope": "descendants" } }
    ```

    Raison : l'accès reste dans `roles.json` et le site dans le modèle, qu'un rôle par site tenu par le fournisseur d'identité en sortirait. Limite : `SITE-NORD` est une clé de donnée, vérifiable seulement contre les données de référence. *Amendé et réalisé le 9 décembre 2026 ([`conception-cloisonnement.md`](conception-cloisonnement.md), décision 8, étapes 2 et 3) : la clé `scope` de `for`, homonyme de la portée d'un rôle, devient `includeDescendants` (`"for": { "structure": "SITE-NORD", "includeDescendants": true }`), qui vaut `false` si elle est omise (défaut à confirmer) ; la clé est contrôlée contre le jeu d'essai (`structure-inconnue`), puis à chaque démarrage.*
13. **Affectations explicites « tel rôle sur telle structure »** (point 1 du chantier 4). Recommandation : ne rien trancher ici et laisser la question à la conception du 4 ; la décision 12 repose sur le rattachement de l'utilisateur, l'option légère.
    Raison : le pilote n'a pas besoin de plus, et les affectations explicites sont « plus justes et plus lourdes ».
14. **Pilote en deux temps** (avance une partie du rang 8). Recommandation : oui.
    - **Temps 1**, dès le 13 réalisé et la version de `rh-socle` livrée (décision 17) : F1 et F2, sans document ; F3 aussi si le pilote ne compte qu'un site.
    - **F3 sur plusieurs sites**, après le chantier 4.
    - **Temps 2**, après le chantier 2 : documents et signatures.

    L'ordre validé 5 puis 4 est gardé : il ne retarde que F3 sur plusieurs sites, de la durée du 5, qui est petit. *Tranché par la décision 13 de [`conception-cloisonnement.md`](conception-cloisonnement.md) : les étapes 1 à 3 (organisation et `for`) ne dépendaient pas du 5, les étapes 4 à 6 (`dataScope`) l'ont suivi ; le 5 et le 4 sont réalisés (8 et 9 décembre 2026).*
    Raison : la mesure clé (le troisième formulaire coûte-t-il moins que le premier ?) ne dépend pas du document, et les manques se découvrent plus tôt.
15. **Un approbateur sans rôle sur l'entité lit l'enregistrement, mais ne télécharge pas ses pièces jointes** (constat 10 ter). Recommandation : corriger le code pour suivre la doc, dans les deux moteurs.
    Raison : un chef qui valide doit ouvrir le justificatif. La correction touche `moteur/Lecture.java` et `moteur.js`, que l'étape 6 ne modifie pas aujourd'hui ; elle se fait quand même à une frontière d'étape, par prudence.
    Réalisé le 8 décembre 2026 : dans les deux moteurs, le téléchargement suit la règle de lecture de l'enregistrement porteur, approbateur actuel ou ancien sans rôle sur l'entité compris (`lireFichier`), et la référence lit désormais, comme le socle `spring-react` le faisait déjà, l'enregistrement d'un approbateur sans rôle (elle le refusait en `403`, lecture et décision comprises) ; tests `tests/execution-achats.test.js` (« décision 15 ») et `FichiersDesApprobateursTest` ; pas de scénario, le format ne sait ni déposer ni télécharger un fichier.
16. **Taille du projet d'épreuve (point 3 du chantier 14).** Recommandation : 30 formulaires fictifs en option A, soit environ 45 entités et 7 modules, au-delà de la cible (25 à 30 entités, 5 ou 6 modules) ; construit dès maintenant, comme le permet le rang 1.
    Raison : c'est la taille réelle du besoin ; regrouper des familles pour tenir en 6 modules donnerait une structure qu'aucune application réelle n'aurait.
17. **Données du personnel (E10).** Recommandation : une version de `rh-socle`, préparée dans le catalogue avant le temps 1 sans attendre le 4 : fonction, poste, date d'embauche, prise de service, niveau « site » sur `Structure`, règle de filtre « structure désignée = la mienne ». Fiches chargées comme données de référence, puis tenues à la main pendant le pilote par le rôle `administrateur` de `rh-socle` (`roles.json`:9-12).
    Raison : `spring-react` n'installe une ligne qu'une fois et ne la réécrit jamais (`docs/cibles/spring-react.md`:463-470) ; sans tenue, le préremplissage deviendrait faux.
18. **`upsert/1` et émission par élément d'une réponse.** Recommandation : les inscrire comme addendum aux primitives, que ce pilote déclenche (`conception-primitives.md`:679, point 6), conçus avec le 3 qui s'en sert aussi, réalisés après l'étape 8 si la tenue à la main ne suffit pas.
    Raison : la synchronisation planifiée ne s'écrit pas sans eux ; ce n'est pas une dépendance au chantier 3.

## 1. Constats vérifiés

| Constat | Verdict | Preuve |
|---|---|---|
| 1. Les circuits couvrent séquentiel, parallèle, quorum, étape conditionnelle, délai avec relance et escalade, approbateur par rôle, par personne ou par règle | PF | Déclaré : `business-lifecycle/schemas/workflow.schema.json`:133-148, 154-158, 179-182. Résolu : `resolution.js`:493-499, 530-553. Exécuté : `workflow.js`:242-249, 316, 323-335, 481-522 ; `MoteurDeWorkflow.java`:389-405, 474-498, 824-838. Éprouvé : `suivi-achats/.../demander-achat/workflow.json`:84-115. Réserves : (a) quorum `all` ou `any`, en parallèle seulement, sans « n sur m » ; dans une étape, un seul approbateur suffit (`workflow.js`:14, 352) ; (b) `delegation` acceptée (`workflow.schema.json`:156) puis jetée (`resolution.js`:530-546) ; (c) délai sur une étape d'approbation seulement |
| Dire si : la désignation convient à des signataires désignés par leur fonction | — | `{ user }` est un login écrit dans le modèle, donc non ; un rôle de module est global. Mais une règle `approver` locale sur un chemin désigne déjà « le responsable de la structure choisie » ou « l'agent désigné par un champ » : `referentCategorie` (`suivi-achats/.../demander-achat/rules.json`:194-200, `{ var: "categorie.referent" }`), employée à `workflow.json`:114, couverte par `approuver-demandes/scenarios.json`:41. `Structure.responsable` existe (`rh-socle/domain.json`:14) et la vue suit les relations à toute profondeur (`moteur.js`:246-270) |
| 2. `rh-socle` : Structure, Agent, `managerOf`, `sameStructureAs` ; ni site, ni fonction, ni date d'embauche | V | `rh-socle/module.json`:8-11, 16-19 ; `domain.json`:4-30 ; `features/structures/rules.json`:4-19. Le point d'extension `entities.Agent.attributes: add` (`module.json`:24-27) n'est pas exécutable : `app.schema.json`:76-90 n'accepte que des chemins, `resolution.js`:113-115 n'applique que `hide`. `sameStructureAs` ne prend qu'un membre qui désigne un Agent |
| 3. Une liste se lie à une seule entité | V | `screen.schema.json`:16, 110-117 ; `Tableau.tsx`:196-198. Seule exception, figée : « Mes tâches » (`workflow.js`:211-237 ; `api.js`:166-167) |
| 4. Un workflow s'attache à une entité par son attribut d'état. Dire si : plusieurs circuits choisis par un discriminant | V | `workflow.schema.json`:12-13, 39 ; `resolution.js`:407-411. Pas de discriminant natif ; plusieurs workflows sur une entité tournent en machines concurrentes (`validateur-execution.js`:111 ; `validateur.js`:659-662 ; `moteur.js`:122-125). Émulation dans UN workflow : un `when` par étape (`workflow.js`:316), ou un état par formulaire. **Piège** : chaque circuit qui part de l'état atteint s'ouvre sans évaluer son `when` (`workflow.js`:277-281 ; `MoteurDeWorkflow.java`:440-447), et `_approval` ne montre que le premier (`workflow.js`:173) |
| 5. Ni héritage, ni spécialisation, ni attributs communs réutilisables | V | `domain.schema.json`:98-134 (`additionalProperties: false`) ; `behaviors` ne donne que des champs techniques (:437-452) |
| 6. Aucune action ne porte sur plusieurs lignes | V | `Tableau.tsx`:388-409 (pas de `rowSelection`) ; `selectable` désigne UNE ligne (:207-213) ; l'export CSV porte sur toute la liste (:222-234) ; toutes les routes portent sur un `{id}` (`api.js`:139-167 ; `contrat-api.md`:192-197) |
| 7. La seule affectation est celle des étapes d'approbation. Dire si : « affecter à un agent de ma structure » s'exprime | V | `workflow.js`:211-237. S'exprime : relation vers `rh-socle:Agent`, `requires` (`workflow.schema.json`:73-79), `set` avec `currentUser` (`operateurs.js`:206-211), filtre `currentUser`, `count` groupé par agent (`agregats.js`:77-88, 257) ; trace des réaffectations par journal (2.2), jamais éprouvée. Manque : le filtre « structure désignée = la mienne » (`sameStructureAs` ne prend pas une Structure ; un `field` est un membre, pas un chemin : `validateur.js`:1033-1036) ; le filtre de choix d'une relation (`domain.schema.json`:331) ; une nouvelle valeur exigée (`requires` se satisfait de l'ancienne : `workflow.js`:463). Rien d'éprouvé sur `spring-react` |
| 8. La délégation est annoncée, pas exécutée | V | `metamodele.md`:446 ; `types-elements.md`:115. Absente de `src/execution` et du socle Java ; classée « sans effet, non planifié » (`conception-capacites.md`:154). Une étape ne garde que `by` et `at` (`workflow.js`:352) |
| 9. `_approval` rend le circuit en cours. Dire si : l'historique d'un circuit clos reste lisible | V | **Non.** Le circuit clos est gardé (`workflow.js`:368-388 ; `Approbations.java`:50-51), mais les lectures filtrent `open` (`workflow.js`:12, 172-173 ; `Approbations.java`:69-91). Aucune route ne sert `_approvals` (`api.js`:238-243). Les lignes closes ne servent qu'à la lecture par les anciens approbateurs (`Approbations.java`:93-109, sans filtre `open`) |
| 10. Les types `file` et `image` existent. Dire si : une image peut être réservée à son propriétaire | PF | **Oui par deux rôles tenus par tous** : l'un sans filtre avec `attributes: { specimen: none }`, l'autre filtré par `currentUser` avec `specimen: read`. Le niveau d'un membre est le plus haut des seuls rôles dont le filtre retient la ligne (`moteur.js`:519-544 ; `execution.md`:82, 84 ; `Moteur.java`:744-748), et le téléchargement le vérifie (`moteur.js`:1583 ; `moteur/Lecture.java`:1037). **Non** face au déposant, qui télécharge à vie (`moteur.js`:1575 ; `moteur/Lecture.java`:1024), aux approbateurs (10 bis) et pour « lisible par le seul rendu », faute de moteur de rendu |
| 10 bis (ajouté). Un approbateur lit tous les membres, même à `none`, même après la clôture | V | `moteur.js`:533, 541 ; `execution.md`:83-84 ; `Moteur.java`:748. Voulu, mais contraire à E19 dès qu'une étape est hiérarchique |
| 10 ter (ajouté). Un approbateur sans rôle sur l'entité ne télécharge pas les pièces jointes | V | Promis par `execution.md`:442 et `contrat-api.md`:241 ; le code saute les entités sans rôle (`moteur.js`:1578 ; `moteur/Lecture.java`:1029). Dans `conges`, le rôle filtré des valideurs masque le défaut (`valider-demandes/rules.json`:8) |
| 11. Aucune référence séquentielle | V | `domain.schema.json`:141-146 ; aucun opérateur de compteur (`operateurs.js`:8-15, 176-212) ; identifiants UUID opaques (`execution.md`:50) |
| 12. Aucun courriel n'est envoyé | V | Canal déclarable (`notifications.schema.json`:33-36), seulement consigné (`evenements.js`:265-280 ; `Notifications.java`:44-50 et 108, écriture dans `defar_notification`) ; destinataire réduit à un login (`evenements.js`:225-228) ; pas de pièce jointe (`notifications.schema.json`:20-50) |
| 13. Un traducteur produit des primitives. Dire si : aussi des éléments du noyau | V | **Non.** Sortie fermée (`primitives.schema.json`:4, 7-29) et règle écrite (`types-elements.md`:96). Le domaine est vérifié (`validateur.js`:94) et gelé (`primitives.js`:165) avant la traduction (`validateur.js`:96, 674) ; rôles et écrans sont vérifiés après (:102-103), mais la sortie fermée interdit d'en produire |
| E14 (ajouté). Pièce jointe exigée sous condition, par ligne d'un tableau | V | `requiredIf` (`domain.schema.json`:412-420) exécuté sur tout membre, `file` compris (`moteur.js`:767-768) ; lignes de composition validées (`execution.md`:160) ; dépôt dans une ligne (`Saisie.tsx`:2, 212) |
| E15 (ajouté). Rejet avec motif, retour pour correction, retrait | V | `requires: ["motifRefus"]` et `onReject` (`suivi-achats/.../workflow.json`:46, 86) ; resoumission depuis `REFUSEE` (:14) ; `annuler` (:52-56). Chaque entrée dans l'état ouvre un circuit et clôt l'ancien `cancelled` (`workflow.js`:372-384) ; le motif est écrasé au tour suivant. Une demande en circuit ne se modifie plus (`editableStates` : `workflow.js`:35) |

## 2. Modélisation (6.1)

### 2.1 Ce qui décide

- **Une entité par écran, par liste, par agrégat, par règle et par workflow** (`screen.schema.json`:16, 110 ; `rules.schema.json`:37 ; `workflow.schema.json`:12). Une ligne de tableau ouvre un écran fixe (`screen.schema.json`:106).
- **La saisie ne traverse pas les relations.** Un chemin traversant se lit seulement (`client-web.md`:41 ; `champs.ts`:94) ; une composition imbriquée dans une ligne est figée (`Champ.tsx`:227).
- **Une relation vers un autre module n'a pas d'inverse** (`validateur.js`:414-417), et les droits ne portent que sur les entités du module (`roles.schema.json`:36-40).
- **Une réaction crée un enregistrement à partir d'un événement, mais ne met pas à jour une autre entité.** `create` (`subscriptions.schema.json`:55-67 ; `evenements.js`:152-154 ; `Evenements.java`:245) crée dans le module de l'abonnement (`validateur.js`:920-923), sur un événement qui peut venir d'un autre module (`budget/.../suivre-budget/subscriptions.json`, sur `achats:DemandeApprouvee`). Un événement de cycle de vie peut ne partir que si certains champs changent (`achats/events.json`:52 ; `evenements.js`:67-68). `callApi update` ne vise que l'enregistrement de l'événement (`evenements.js`:215-216).
- **Aucun contrôle dérivé ne vérifie le contenu d'un circuit** (`controles.js`:364-385, 676-688) : seuls les scénarios le font.

### 2.2 Les options

| Option | Tient aujourd'hui | Ce qui manque | Coût d'un formulaire de plus | Vérifiabilité |
|---|---|---|---|---|
| **A.** Une entité par formulaire | **oui** : saisie en un écran avec tableau, circuit propre, F3 conditionnel par `when` | vue transversale (E11, E9) ; mémoire du patron | environ 12 membres, 9 transitions, 4 règles, 2 écrans et des droits recopiés ; un changement de patron coûte N éditions | la meilleure : scénarios, contrôles et traçabilité par formulaire |
| **B.** `Demande` commune avec un détail | **en partie** : données, liste et agrégats transversaux | saisie en deux écrans ; un seul workflow, donc circuit émulé (un mode pour tous, ou environ 40 états) ; un seul module | workflow partagé, filtres de droits recopiés par `demande.…` | chaque retouche du workflow fait rejouer les 30 formulaires |
| **C.** Type `form` traduit | **non** | lever `types-elements.md`:96 ; expansion avant la vérification du domaine ; renommage, édition, studio et migrations aveugles à ce qui est engendré | 30 lignes, mais le patron vit en JavaScript, hors de portée de l'analyste | sur le résolu ; le bon doit montrer l'expansion |
| **D** (ajoutée). Une seule entité large et typée | pour le pilote seulement | défauts de circuit de B ; environ 300 attributs ; droits par attribut fixes, donc fuite des familles sensibles | une édition de l'entité partagée | faible : tout touche tout |

Variantes hybrides :

- B avec un circuit par détail : l'état de `Demande` ne suit plus le circuit.
- Un agrégat transversal : impossible, un agrégat porte sur une seule entité.
- **A avec un journal en ajout seul**, alimenté par des réactions `create` : exprimable aujourd'hui, jamais éprouvé. Il trace les réaffectations (événement `updated` limité à `agentTraitant`, transition réflexive dont le `set` porte l'auteur par `currentUser`) et les transitions franchies (`emit` dans `onComplete` : `workflow.js`:414-415). Limites : un journal par module de famille ; la réaction s'exécute en système, donc l'auteur vient d'un attribut ; l'historique d'un circuit clos reste inexprimable, aucune étape n'émettant d'événement.

### 2.3 Trajectoire : l'interface d'entités (A+I, chantier 22)

- **Déclaration.** `interfaces.Demande` porte les membres communs (demandeur, bénéficiaire, structure destinataire, agent traitant, référence, version, dates) et l'énumération d'états commune. Une entité la déclare par `implements: ["guichet:Demande"]`.
- **Résolution.** Elle recopie les membres dans chaque entité, qui garde sa table, son workflow, ses règles et ses scénarios.
- **Ce qui est nouveau :** une ressource en lecture `/api/<interface>` (liste, recherche, agrégats, avec `_type`) ; en lecture, l'union des droits des variantes, sans aucun droit déclaré sur l'interface (section 7, point 4) ; un aiguillage de la ligne vers l'écran de sa variante ; côté `spring-react`, un `UNION ALL` de branches, chacune avec son filtre traduit.
- **Ce qu'elle apporte.** E11, E9 et la file d'E8 deviennent natifs ; le patron se change une fois et le validateur contrôle la conformité. Aucune donnée à migrer depuis A si les noms communs sont identiques, alors que B et D ne convergent pas vers A+I sans migration. Une opération `ajouterVariante` crée un formulaire depuis l'interface.

## 3. Analyse d'écart

| Exigence | Existe aujourd'hui | Chantier | Ce qui manque encore | Pilote |
|---|---|---|---|---|
| E1 circuits | oui (constat 1), y compris « responsable de la structure choisie » et « agent désigné par un champ », par règle `approver` locale sur un chemin (preuve : `suivi-achats`) | 4 pour la désignation par portée (`roleMembers`), 20 | approbateurs d'un rôle limités à un site (décision 12) ; quorum « n sur m » ; délégation | **oui** ; le 4 seulement pour F3 sur plusieurs sites |
| E2 document rempli | non (`Bouton.tsx`:202 ; `espace.js`:23, 32-36) | 2 | PDF à champs ; `.odt` converti en `.docx` ; listes nominatives remplacées par le contenu ; fichiers non JSON (section 7, point 6) | **oui** |
| E3 signature | type `image` ; `by`/`at` d'étape | 2 amendé, 18 | spécimen lu par le seul rendu ; emplacement lié à une étape (image du `by`) ; historique dans le contenu (18) ; document figé avec empreinte ; code de vérification ; ligne au bon. Signature du demandeur captée par `set` à la soumission | **oui** |
| E4 document à chaque étape | écran et `_approval` | 2 amendé | rendu à la demande ; « non définitif » ; règle « dernier circuit » si la demande a été rouverte | **oui** |
| E5 courriel, unité ou lot | canal consigné, jamais envoyé | 17, 2 point 6 | destinataires hors utilisateurs ; pièce jointe ; journal ; lot (21) | non |
| E6, E18 site et structure | `dataScope` non lu (`ChargeurModele.java`:114-118) ; filtres de rôle | 4 | niveau « site » et portée « même site » (décision 6) ; condition de rattachement d'un rôle (décision 12) | **oui** pour F3, sauf pilote sur un site |
| E7 évolution | migrations et renommages (chantier 7) | 8, 2 | version et date d'effet ; gabarits versionnés ; sort des circuits ouverts | non |
| E8 affectation | relation, `requires`, `set`, filtre, agrégat (constat 7) | 4, 21 ; `rh-socle` | filtre « structure désignée = la mienne » (règle de `rh-socle`, décision 17) ; filtre de choix d'une relation (4) ; trace des réaffectations par journal (2.2), à éprouver ; lot (21) | minimale : **oui**, elle tient aujourd'hui pour une structure destinataire fixée par formulaire |
| E9 rapports | agrégats (`agregats.js`:77-88) ; délai total par attribut calculé | 2, 18, 22 | délais par étape ; totaux tous formulaires confondus (22) | non |
| E10 préremplissage | copie par `set` à la soumission (`workflow.js`:407) | aucun (pas le 1) | données du personnel (décision 17) ; `upsert/1` pour synchroniser (décision 18) | **oui** (F2) |
| E11 mes demandes | une liste par entité ; tableau de bord à plusieurs tableaux | 22 | liste sur plusieurs entités | non : trois tableaux suffisent |
| E12 pour un tiers | s'exprime par deux relations vers `rh-socle:Agent` (`demandeur` en lecture seule, `beneficiaire` modifiable), jamais éprouvé ; `conges` fait l'inverse (`agent` en lecture seule, défaut `currentUser` : `conges/domain.json`:219-231) | — | « autre, à préciser » par un texte et `requiredIf` ; « mes demandes » exige la relation `demandeur`, `currentUser` désignant un enregistrement et non le login de `_audit` (`execution.md`:85) ; un bénéficiaire demandeur est écarté des approbateurs sauf `allowSelfApproval` (`workflow.js`:252-255) ; un scénario à prévoir dans le projet du pilote | **oui** |
| E13 intérim | non (constat 8) | 20 | délégation, absence, « au titre de » | non (décision 7) |
| E14 pièce sous condition | oui | — (pas le 9) | rien | **oui** |
| E15 rejet, retour, retrait | oui | 18 | historique des motifs successifs | **oui** |
| E16 délais, relances | sur les approbations | 1 | sur le traitement : `job` avec `forEach` et notification, après l'étape 6 | non |
| E17 référence | non | 19 (le 2 exclut la « numérotation légale ») | attribut de numérotation | non : le code de vérification s'appuie sur l'identifiant |
| E19 données sensibles | non (constats 10 et 10 bis) | 23 | étude | non |

## 4. Où placer ce qui manque

### 4.1 Ajouts aux chantiers existants

- **Chantier 2** : décisions 9 et 10, et les gabarits versionnés. L'effet « produire et attacher » touche aux réactions : il est noté dans la conception du 2 et soumis, sans toucher à la réalisation des primitives.
- **Chantier 4** : niveau « site » et portée (décision 6) ; condition de rattachement d'un rôle (décision 12) ; filtre de choix d'une relation, qui prolonge « ne peut pas sortir de sa portée ».
- **Chantier 8** : version et date d'effet d'un formulaire ; demandes en cours ; circuits ouverts.
- **Primitives** : addendum `upsert/1` et émission par élément (décision 18).
- **Catalogue, hors chantier** : la version de `rh-socle` (décision 17).

### 4.2 Chantiers nouveaux proposés

| # | Nom | Place proposée | Raison |
|---|---|---|---|
| 17 | Envoi réel des courriels : destinataires, pièce jointe, journal | déjà inscrit (décision 4 du programme) | non demandé par le pilote ; la pièce jointe attend le 2 |
| 18 | Historique des circuits clos, lisible par l'API et par le contenu du rendu : étape, `by`, `at` | rang 7, **avant le 2**, conçu avec lui | le document signé en dépend ; aucune réaction ne le reconstitue (2.2) |
| 19 | Référence séquentielle : format, compteur par période, attribution à une transition, séquence PostgreSQL | rang 7, avec le 2 | petit ; le document la porte |
| 20 | Délégation et intérim, avec le « titre » d'une étape ; retire le différé `delegation` (`conception-capacites.md`:154) | rang 12 | gros, non indispensable au pilote |
| 21 | Actions sur plusieurs lignes (API en lot, sélection, contrôles) ; transitions et réaffectations dans l'historique | rang 12 | envoi et affectation en lot |
| 22 | Interfaces d'entités (2.3) | conception au rang 8 ; réalisation avant d'étendre le guichet au-delà de trois formulaires | trajectoire de l'option A |
| 23 | Données sensibles : droits, lecture par les approbateurs (10 bis), canaux annexes, conservation | conception au rang 12, avant Santé et Finances | E19 |

Changements d'ordre soumis : le 18 inséré avant le 2, l'ordre interne du 2 (décision 10), le pilote en deux temps (décision 14). Aucun chantier validé n'est déplacé.

## 5. Périmètre du pilote

**Formulaires.** F1, puis F2, puis F3, dans une seule application, en option A avec un patron commun nommé à l'identique. F1 éprouve l'alternative de saisie, la composition, E14 et la signature du demandeur seul ; F2 le préremplissage et deux validations dans deux directions ; F3 le site, le bénéficiaire tiers, l'étape conditionnelle, cinq emplacements et le PDF à champs.

**Chantiers exigés, liste exacte :**

- **13**, édition directe (le 14 le précède dans l'ordre validé, sans être exigé pour lui-même) ;
- **la version de `rh-socle`** (décision 17), avant le temps 1 ;
- **4, réduit** au niveau « site » et à la condition de rattachement d'un rôle, pour F3 ; rien si le pilote ne compte qu'un site ;
- **préalable `controles.js`**, puisque le 4 et le 2 y ajoutent des familles ;
- **15**, réalisé après l'étape 8 : les notions du 2 déclarent leur capacité ;
- **18**, puis **2 amendé**, limité au document d'un enregistrement, au PDF à champs, à la signature et au rendu à la demande.

Le **chantier 1** précède tout cela, mais le pilote n'utilise ni `job` ni `service`.

**À ne pas attendre :** 3, 5 (sauf ordre gardé, décision 14), 8, 9, 10 ; 16 au-delà des jetons conçus avec le 2 ; 6, 11, 12 ; 17, 19 à 23 ; l'addendum `upsert/1` ; dans le 2, les synthèses et l'export Excel.

**Mesures.** Celles de [`pilote-conges.md`](pilote-conges.md) et de la section 8 de la note, dont **le temps du troisième formulaire comparé au premier**. Mesure ajoutée : la dérive du patron entre les trois entités (membres communs nommés ou typés différemment), qui prépare le 22.

**Réussite.** Les trois formulaires vont de la saisie au document signé et conservé sur `spring-react`, avec un bon sans réserve cachée, et le troisième a coûté nettement moins que le premier.

## 6. Projet d'épreuve du chantier 14 (fictif)

**Application `guichet-epreuve`**, dans `examples/`, en option A, constructible dès maintenant (rang 1, des données seulement).

**Modules.** `guichet` porte le commun : le catalogue `Formulaire` (`referenceList` : famille, site réservé, structure destinataire, version), `Specimen` (réservé à son propriétaire par deux rôles, constat 10) et `FicheAgent`. Un module par famille (`personnel`, `sante`, `finances`, `acces`, `moyens`, `monetique`) dépend de `guichet` et de `rh-socle`.

**Sites et structures, inventés.** Trois sites (Nord, Sud, Est). Une Direction générale, avec la Direction 1 (Service du personnel, Service santé), la Direction 2 (Service logistique, Service sécurité), la Direction 3 (Service budget, Service trésorerie), un Service cartes et un Service contrôle. Une antenne par site pour le personnel, la logistique et la sécurité. Personas par fonction (`agent.nord.1`, `chef.securite.sud`…), sans nom de personne.

**Rôles.** Onze rôles applicatifs : agent, gestionnaire du personnel, responsable de structure destinataire, agent traitant, administrateur du guichet, pilotage, chef sécurité, contrôleur, responsable budget, référent santé, gestionnaire finances. Ils se composent d'environ 30 rôles de module, chaque module déclarant les siens (`roles.schema.json`:36-40 ; `app.schema.json`:92-97). La hiérarchie passe par une règle `approver`.

**Formulaires génériques (30).**

| Famille | Formulaires |
|---|---|
| Personnel (5) | déclaration sur l'honneur ; situation de famille (F1) ; titres de transport (F2) ; désignation de bénéficiaires ; parcours académique et professionnel |
| Santé (4) | questionnaire de reprise ; d'accès au site ; visiteur ; aptitude |
| Finances (6) | ordre de virement ; virement de salaire ; versement d'espèces ; réclamation ; autorisation de dépense ; déclaration d'endettement |
| Accès (5) | niveau d'accès (F3, réservé à un site) ; répertoire partagé ; courrier partagé ; badge visiteur ; restitution de badge |
| Moyens (6) | expédition de courrier ; impression ; photocopie ; vol et hôtel ; intervention ; coordination des déplacements |
| Monétique (4) | assistance ; personnalisation ; opposition ; mainlevée |

**Tailles par option**, pour 30 formulaires dont 12 à tableau, plus 3 entités communes :

| Option | Modules | Entités | Écrans | Workflows | Règles nommées |
|---|---|---|---|---|---|
| **A** (recommandée) | 7 | 45 | ≈ 68 (2 par formulaire, plus 8 communs) | 30 | ≈ 125 (4 par formulaire, plus communes) |
| A+I | 7 | 45 (+1 interface) | ≈ 68 ; « mes demandes », file et charge déclarées une fois | 30 | ≈ 125 : une règle porte sur une seule entité (`rules.schema.json`:37) |
| B | **1** (imposé) | 46 | ≈ 70 (saisie en deux écrans) | 1, avec environ 40 états | ≈ 40, plus 30 filtres de droits recopiés |
| C | 7 | 3 en source (30 éléments `form`), 45 après expansion | comme A, après expansion | 30, après expansion | ≈ 10 en source |
| D | 1 | 16 (environ 300 attributs sur `Demande`) | ≈ 38 | 1 | ≈ 10, plus environ 200 `requiredIf` |

En option A, l'épreuve dépasse la cible du chantier 14 en entités et en modules, et atteint ses 60 écrans (décision 16). Santé et Finances y figurent pour la taille ; tout est fictif.

## 7. Contradictions avec `CLAUDE.md` ou un document existant

1. **E18 et « Accès aux fonctionnalités déclaré uniquement dans `roles.json` »** (`CLAUDE.md`) : voir la décision 12.
2. **Délégation** : annoncée (`metamodele.md`:446 ; `types-elements.md`:115), acceptée par le schéma, jetée par la résolution, exécutée par aucun moteur, sans avertissement du validateur.
3. **Téléchargement par un approbateur** : la doc et le code divergent ; voir la décision 15.
4. **A+I contre « droits sur les entités du module »** (`roles.schema.json`:36-37). L'interface vit dans `guichet`, les variantes dans six modules : un droit posé sur l'interface en donnerait sur les entités d'autres modules. Seule l'union des droits des variantes, en lecture, est retenue (2.3) ; la conception du 22 lève ce point, ou range l'interface et ses variantes dans un même module.
5. **Point d'extension `add` de `rh-socle`** (`module.json`:24-27) : déclaré, mais inexprimable dans le manifeste et non appliqué.
6. **Gabarits binaires (PDF à champs, `.docx`) contre « Métadonnées en JSON »** (`CLAUDE.md`). C'est la décision commune aux chantiers 2 et 3 sur les fichiers non JSON (`programme-version-utilisable.md`:41 ; `src/espace.js` ne lit que du `.json`), que la décision 9 rend obligatoire. La relecture passe alors par la liste des emplacements extraite du gabarit.
7. **Option C contre `types-elements.md`:96** et contre « on relit le modèle » (`CLAUDE.md`) : raison principale de l'écarter.
8. **Chantier 2, « Hors champ »** : signature et numérotation légale. La note l'amende pour la signature ; la numérotation passe au 19.
9. **Estimations de la note à corriger** : E14 existe (pas le 9) ; E10 n'est pas couverte par le 1 ; E16 l'est en partie, après l'étape 6 ; E1 manque le quorum « n sur m », mais les approbateurs par structure choisie existent ; E15 existe ; E12 s'exprime sans avoir été éprouvée.
10. **« Signataires désignés par leur fonction, jamais par leur nom »** : `{ user }` permet le contraire. Proposition : l'assistant ne l'emploie pas dans ce projet, sans changer le schéma.

## 8. Ce qui ne sera pas fait

- Aucun code, aucun schéma modifié, aucune réalisation des primitives interrompue, aucun fichier modifié hors de ce document, rien sous `cibles/dotnet-react`.
- Aucun document, gabarit ou nom réel dans ce dépôt ; le projet du pilote n'est pas créé ici.
- Le pilote n'aborde ni Santé et Finances, ni l'intérim, ni le courriel, ni le lot, ni l'évolution d'un formulaire en service, ni les délais par étape, ni la signature à certificat.

## 9. Décision 1 : recommandation retenue par délégation (9 décembre 2026, à revoir par Ismaël)

Sur demande du porteur (« recommande et applique »). Aucun nom réel n'entre ici : les personnes et la structure sont nommées dans le dépôt privé seulement.

- **Dépôt.** Un dépôt GitHub **privé** distinct, au nom générique (proposé : `defar-pilote-formulaires`), qui contient le projet defar du pilote (`app.json`, modules, `requirements.json`, jeu d'essai **fictif ou anonymisé**), la note de besoin et le journal du pilote. Il utilise defar par un clone à une version datée de ce dépôt et le catalogue `examples/catalogue` (puis `rh-socle` à sa version livrée). Raison : le studio et la chaîne prennent déjà un chemin de projet en argument ; rien de réel ne transite par le dépôt public, et les bons de livraison du pilote restent privés. Sa création n'est pas faite d'ici : elle demande l'accord explicite du porteur.
- **Analyste.** Une personne **du métier**, non développeuse, de la structure qui instruit les formulaires : c'est l'utilisateur visé par le studio, et la mesure du pilote (« le temps du troisième formulaire comparé au premier », section 6) n'a de sens que si elle n'est pas faite par le porteur. Ismaël l'accompagne au premier formulaire seulement, puis se tient en retrait ; ses interventions sont notées au journal.
- **Structure qui valide.** La structure **propriétaire des trois formulaires**, celle qui les instruit au quotidien : elle relit les scénarios et signe le bon de livraison. La direction informatique est consultée pour la mise en production (rang 10), pas pour la validation fonctionnelle.
- **Première tâche du temps 1** (dans le dépôt privé) : confronter l'organigramme réel à la décision 3 de [`conception-cloisonnement.md`](conception-cloisonnement.md) (antennes sous leur site), avant la saisie de F3.
