# Cible `spring-react`

La cible `spring-react` est un **socle** qui exécute le modèle résolu d'une application (format
« defar-modele/1 », ou « defar-modele/2 » quand le modèle requiert des primitives : minuteurs, appels sortants,
transitions système) sur Spring Boot 4.2, Java 21 et PostgreSQL 16. Elle ne génère pas de code par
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
| `cibles/spring-react/applications/gestion-salles/`, `applications/suivi-achats/` | applications fabriquées d'essai : socle + modèle résolu de l'exemple + ses implémentations Java |
| `cibles/spring-react/cible.js`, `fabriquer.js` | contrat de cible (`assembler`, `construire`, `demarrer`) et commande de fabrication |
| `cibles/spring-react/gabarit/` | gabarit du projet Maven d'une application fabriquée (pom avec Jib pour l'image OCI, classe de lancement, configuration, `Dockerfile`, `compose.yaml`, `integration.env`, README) |
| `cibles/spring-react/outils/` | `postgres-local.sh` (grappe PostgreSQL des essais), `modeles-de-test.sh` (modèles résolus), `essai-gestion-salles.sh`, `essai-suivi-achats.sh` (applications d'essai), `comparer-avec-reference.sh [--projet …]` (comparaison différentielle), `arreter-port.sh`, `keycloak-local.sh`, `royaume-keycloak.mjs`, `parcours-keycloak.mjs` (production contre un vrai Keycloak), `renommages-bout-en-bout.mjs` (migrations successives avec un renommage accepté), `inspecter-image.mjs` (contrôle d'une archive d'image OCI) |
| `<module>/implementations/spring-react/*.java` | implémentations Java des parties « à implémenter » d'un module, à côté de celles de référence (`implementations/reference/*.js`) |

Une application fabriquée range son modèle résolu dans `src/main/resources/defar/modele.json` (et
`essai.json` pour le mode essai) ; le socle le charge au démarrage. Ses ressources (gabarits, logo, polices et,
en mode essai, fichiers d'essai) sont rangées à côté, sous `src/main/resources/defar/ressources/<empreinte>.<extension>` ;
le socle vérifie chaque nom et chaque empreinte SHA-256 au démarrage (`defar.socle.modele.Ressources`, bean de
`SocleAutoConfiguration`, qui les lit par le chargeur du contexte) et refuse de démarrer sur un fichier mal nommé ou altéré, ou sur un jeu d'essai qui cite
un fichier d'essai absent (`JeuDEssai.charger(flux, ressources)`). `Chargement` dépose un fichier d'essai cité dans
`defar_fichier` sous l'identifiant de la référence (`docs/modele-resolu.md`, « Ressources »).
Le logo et la police du système de design (`designSystem.logo` et `font`, `{ resource, mediaType }` dans le
modèle résolu) doivent figurer parmi ces ressources, sans quoi le socle refuse de démarrer
(`Moteur.verifierRessourcesDuTheme`, appelée par `SocleMoteurAutoConfiguration`). `GET /api/meta/assets/{empreinte}`
les sert sans jeton (`SecuriteAutoConfiguration` l'ouvre, comme `/api/meta/public`), elles seules, avec
`Cache-Control: public, max-age=31536000, immutable` ; `Meta` les cite sous ce chemin dans `/api/meta/public` et
`/api/meta/app`, et `OpenApi` décrit la route si le modèle en cite.

Le thème de l'organisation est lu au démarrage dans le fichier que nomme `DEFAR_THEMES` (`defar.socle.modele.Themes`,
portage de `src/themes.js` ; `docs/conception-themes-organisation.md`) et servi par `/api/meta/public`. Un fichier fautif ou
un nom inconnu laisse le thème par défaut ou le thème standard, avec un avertissement au journal.

## Ce que fait le socle aujourd'hui

| Paquetage | Rôle |
|---|---|
| `defar.socle.json` | valeurs JSON du socle : tout nombre est un décimal exact |
| `defar.socle.modele` | modèle résolu chargé en objets immuables (`ChargeurModele`, `Modele`) ; `/1` et `/2` |
| `defar.socle.primitives` | bibliothèque pure des primitives, figée par les vecteurs `minuteurs.json` et `services.json` : échéances (`Echeances`), construction d'une requête sortante (`RequeteSortante`), simulateur, catégories et issues, conversion des réponses (`Reponses`), sous-ensemble de JSON Schema et motifs admis (`SchemaJson`) |
| `defar.socle.expressions` | évaluateur des expressions de [`docs/expressions.md`](../expressions.md) |
| `defar.socle.donnees` | schéma PostgreSQL déduit du modèle, traduction des filtres en SQL paramétré, magasin |
| `defar.socle.moteur` | sessions, droits (`403` ou `404`, visibilité traduite en SQL), écritures et validations (`422` groupées), lectures, listes, jeu d'essai, paramètres applicatifs (`ParametresApplicatifs`), rôles réservés à une structure et écriture de l'organisation (`Rattachements`), cloisonnement des données par structure (`Cloisonnement`), erreurs RFC 9457 |
| `defar.socle.api` | routes de [`docs/contrat-api.md`](../contrat-api.md) (`Routeur`), méta `defar-meta/1`, habillage HTTP (`ControleurApi`), sonde `/sante` |
| `defar.socle.processus` | workflow (transitions, circuits d'approbation, délais, relances, escalades, tâches), événements (journal transactionnel, livraison après la transaction, réactions), notifications, reprise périodique, minuteurs (`Minuteurs`), file des appels sortants (`Appels`), expéditeur et client HTTP (`Expediteur`, `ClientHttp`), configuration des services (`ConfigurationDesServices`) |
| `defar.socle.ilots` | interfaces des parties « à implémenter » et leur recensement |
| `defar.socle.securite` | serveur de ressources OIDC (jeton porteur), identité lue dans le jeton, réponses `401`, CORS, en-têtes de sécurité, garde du mode essai |
| `defar.socle.migrations` | migrations Flyway écrites depuis le modèle (`Migration`, `OutilMigrations`), vérification de la base au démarrage |
| `defar.socle.essai` | mode essai (profil Spring `essai`) : authentification Basic par persona, jeu d'essai chargé au démarrage |
| `defar.socle.configuration` | auto-configuration Spring Boot |

Le workflow, les approbations, les événements et les notifications passent par l'interface
`defar.socle.moteur.Processus`, mise en œuvre par `defar.socle.processus.MoteurDeProcessus`. La sécurité
OIDC, les migrations et l'exploitation sont décrites plus bas (« Sécurité », « Migrations », « Exploitation »).

## Processus

Portage de `src/execution/workflow.js`, `evenements.js` et des routes de processus de `api.js`.

- **Transitions** : mêmes contrôles que la référence, dans le même ordre, donc mêmes refus. L'enregistrement
  est verrouillé (`SELECT … FOR UPDATE`) pendant la transition.
- **Circuits d'approbation** (`defar_approbation`, étapes en `jsonb`) : ouverture à l'entrée dans l'état,
  approbateurs par rôle, utilisateur ou règle (`roleMembers`, îlot `IlotApprobateur`), séquentiel ou
  parallèle avec quorum, étapes conditionnelles, `onNoApprover`, enchaînement, `onReject`, fermeture,
  délais, relances et escalades (`POST /api/essai/horloge` à l'essai, `ReprisePeriodique` en production,
  propriété `defar.processus.reprise`, une minute par défaut). Tâches : `/api/tasks` et `/api/tasks/count`.
- **Événements** (`defar_evenement`) : écrits dans la transaction de l'action qui les émet (`emit`,
  `lifecycle`, `onComplete`, minuteur, résultat d'un appel sortant), livrés **après** elle, un événement par
  transaction. Chaque événement porte une **profondeur** (colonne `profondeur`) : 0 pour une action, un
  minuteur ou un tiers, + 1 pour ce qu'émet une réaction ; au-delà de 32, il n'est pas livré et l'échec
  `chaine-trop-longue` est consigné (`abonnement` nul). À l'essai, la livraison va jusqu'au repos, puis joue
  les tentatives d'appel dues contre le simulateur (500 au plus par requête, au-delà erreur `500`, les appels
  restant dans la file). En production, la livraison qui suit une action est **bornée** : les événements émis
  sur ce fil, leurs descendants, et avant chacun les événements en attente plus anciens du même
  enregistrement ; une erreur n'en remonte jamais (l'action est acquise) et la reprise périodique livre le
  reste. Une erreur transitoire de la base (SQLSTATE `40001`, `40P01`, `57P01`, classe `08`) annule toute la
  livraison de l'événement, qui est repris. Chaque réaction (`notify`, `create`, `callApi`, `callService`,
  `transition`, îlot `IlotReaction`) s'exécute
  derrière un point de reprise : son échec annule ses seules écritures et est consigné (`defar_echec`),
  l'événement est tout de même tenu pour livré. Un seul livreur à la fois, toutes instances confondues
  (verrou consultatif de transaction `pg_advisory_xact_lock`, même clé que `dotnet-react`) : celui qui attend
  reprend au premier événement non livré, l'ordre d'émission est gardé (défaut D20 de `dotnet-react`, sondé
  et corrigé ici, `LivraisonConcurrenteTest`). Les échéances traitent **un circuit par transaction**, pris par
  `FOR UPDATE SKIP LOCKED` : elles n'attendent jamais un circuit tenu ailleurs, le laissent au passage
  suivant et ne peuvent donc pas s'interbloquer avec une décision ou une réaction ; un circuit dont le
  traitement échoue est annulé seul et journalisé, les autres passent, puis la première erreur est relevée
  (`500` pour `POST /api/essai/horloge`, journal pour la reprise périodique) et le circuit en échec est repris
  au passage suivant (`EcheancesConcurrentesTest`).
- **Historique des actes** (`defar_historique`, tables du système version 6 ; étape 2 du chantier 18,
  [`conception-documents.md`](../conception-documents.md), section 4 ; portage de `src/execution/historique.js`,
  `defar.socle.processus.Historique`) : journal en ajout seul, écrit **dans la transaction de l'acte** par la
  création (`created`, après la validation), la transition (`transition`, avec ses libellés figés, `from`, `to`
  et les valeurs exigées), chaque décision ou passage d'étape (`step`, une étape passée au nom du système avec
  l'instant de son passage comme `openedAt`) et la fermeture d'un circuit (`closed`, `closedBy` : la transition,
  ou `deleted` au nom de qui supprime), dans l'ordre de la référence ; rien n'est écrit pendant un chargement
  (jeu d'essai, données de référence installées, `given` d'un scénario : `Moteur.pendantUnChargement`), ni par un
  acte refusé ou une validation à blanc (la transaction est annulée). Le nom de la personne (`par_libelle`), les
  libellés (`libelles`, `jsonb`) et les valeurs (`valeurs`, `jsonb`, identifiants bruts) sont figés à l'acte ;
  `GET /api/data/{module}/{entité}/{id}/_history` les sert à qui lit l'enregistrement, par la règle de la fiche
  (`Lecture.visible` : `404`, ou `403` sans droit sur l'entité ; ancien approbateur et portée compris), valeurs
  filtrées par le niveau de lecture et liens `{ id, _display }` comme la fiche, paginé (50 par défaut, 200 au
  plus), avec `order=desc` (inverse exact, avant la pagination) et `kind` (sortes retenues, avant la pagination ;
  valeur inconnue refusée en `400` avant le contrôle d'accès), et `round` après `run` dans les entrées `step` et
  `closed`, calculé à la lecture par `Approbations.tours` sur `defar_approbation`, jamais stocké
  ([`conception-suivi-contrat.md`](../conception-suivi-contrat.md), E5 et E6) ; `POST /api/essai/observer` avec `history: true` sert le journal sans contrôle de droits. Une entité sans
  workflow n'a pas la route (`404`). L'OpenAPI décrit la route (`historique.<n>`), le schéma `EntreeHistorique`
  et les paramètres `tailleHistorique`, `ordreHistorique` et `sortesHistorique`, comme la référence. `_approval`
  porte `run` et `round`, et son étape attendue `dueAt` et `late` quand elle déclare un délai ; une tâche porte
  `dueAt` dans le même cas (`MoteurDeWorkflow.echeance`, E3). Les colonnes `etat_depart`, `etat_arrivee` et
  `etape_ouverte_le` gardent `from`, `to` et `openedAt`, que la liste de la conception ne nommait pas. La table
  n'est jamais purgée (conservation : chantier 23).
  **Migration** d'une base de tables du système en version 5 ou moins : la migration suivante crée la table et
  y reconstitue, une fois, les circuits déjà clos de `defar_approbation` (`migrations.ReconstitutionDesCircuits`,
  décision 13) : une entrée `step` par étape décidée ou passée, dans l'ordre des étapes, et une entrée `closed`,
  marquées `source` « reconstitue », noms lus dans l'annuaire (`defar_utilisateur`) au moment de la migration, le
  login à défaut ; libellé du circuit et nom d'étape tirés du modèle migré ; `openedAt` d'une étape passée à
  l'ouverture déduit (ouverture du circuit, ou dernière décision d'une étape précédente en séquence) ;
  `closedBy` : la transition du circuit approuvé, la transition de refus du modèle pour un circuit rejeté, rien
  pour un circuit annulé ; ni création, ni transition, ni valeur. Les circuits encore ouverts ne sont pas repris.
  La migration le dit en « À SAVOIR », avec la requête qui compte les entrées reconstituées.
  **Renommages tracés** : sur une base qui a déjà la table, la migration met à jour sa colonne `entite` et
  renomme les clés de `valeurs` des membres renommés (« Renommages tracés » ci-dessous). Pour une entrée `step`,
  la colonne `transition` garde la transition du circuit, jamais servie : elle ordonne les valeurs d'un accord
  selon ses `requires`, un nom de circuit pouvant être partagé par deux transitions.
- **Notifications** (`defar_notification`) : rendu des gabarits avec les formats français de la référence,
  `/api/notifications`, `/count`, `/{id}/read`.
- **API déclarées** : `/api/services/…` (opérations du modèle, et `custom` par un îlot `IlotApi`, dans une
  transaction suivie de la livraison des événements) et `/api/external/…`.

### Personnes écartées des approbateurs

`excludeApprovers` d'un circuit ([`conception-exclusion-approbateurs.md`](../conception-exclusion-approbateurs.md), capacité
`excludedApprovers/1`) : `MoteurDeWorkflow.designer` retire des approbateurs l'auteur, l'auteur déclaré d'une reprise et
les personnes que désignent ces relations, à l'ouverture d'une étape, à l'escalade et dans la prévision des circuits
d'une reprise ; `attend` relit l'exclusion sur l'enregistrement à chaque décision. Une étape que l'exclusion a vidée
reste ouverte, même avec `onNoApprover: skip`. `ChargeurModele` refuse l'option sans la capacité. Rien ne change en
base. Tests : `ExclusionDesApprobateursTest`.

### Remplacement d'un approbateur absent

`delegation` d'un circuit ([`conception-remplacements.md`](../conception-remplacements.md), capacité `delegation/1`),
portage de `src/execution/remplacements.js` ; comportement dans [`execution.md`](../execution.md).

- **Table `defar_remplacement`** (tables du système, version 14) : une ligne par période, `modules` en `jsonb`. Rien
  n'est recopié dans `defar_approbation` : `Remplacements` lit les lignes du jour à chaque requête, et l'étape décidée
  garde sous `onBehalfOf` la personne remplacée.
- **Décision** (`MoteurDeWorkflow`) : la ligne du remplacement est verrouillée (`FOR SHARE`) avant d'être relue. Un
  arrêt déjà écrit empêche la décision qui l'attendait ; un arrêt demandé pendant la décision attend qu'elle finisse.
  Le verrou de la demande fait qu'un seul de deux accords simultanés du même remplaçant passe.
- **Listes et « Mes tâches »** : la condition SQL des approbateurs reçoit en plus les personnes que l'utilisateur
  remplace ; pas une requête par demande.
- **Annonce** du premier jour par le passage périodique, une seule fois (`FOR UPDATE SKIP LOCKED`, colonne `annonce`).
- **Annuaire persistant** (D13) : une personne citée par un remplacement en cours ou à venir n'est ni oubliée ni
  purgée avant sa fin.
- `ChargeurModele` refuse l'option, dans un circuit du modèle comme dans un circuit gardé, et la rubrique
  `replacements` d'un rôle sans la capacité.

Tests sur PostgreSQL : `RemplacementsTest` (dont l'arrêt pendant une décision et deux accords simultanés),
`AnnuairePersistantTest`.

### Actions métier

Actions en phrases (capacité `actions/1` ; [`execution.md`](../execution.md), « Actions » ;
[`conception-actions-metier.md`](../conception-actions-metier.md), DA-52). `defar.socle.processus.Actions` est le portage
de `src/execution/actions.js`. Un abonnement `blocking` est joué par `Evenements` au moment où l'événement est émis, dans
la transaction de l'acte ; un abonnement ordinaire l'est à la livraison.

- **Verrous.** Une action attend d'abord son tour (`Magasin.attendreSonTourDeControle`, le verrou des contrôles qui lisent
  d'autres enregistrements). Elle verrouille ensuite la fiche de départ et celles qu'elle a trouvées
  (`FOR NO KEY UPDATE`, `Magasin.verrouiller`), et les relit si leur version a changé.
- **Version contrôlée à l'écriture.** `Magasin.remplacer` n'écrit que si la ligne porte encore la version lue ; sinon,
  conflit (SQLSTATE `40001`). Cela vaut pour toute écriture, action ou non.
- **Rejeu de l'acte.** `Moteur.transactionRejouee` rejoue l'acte entier sur un conflit ou un interblocage, cinq essais au
  plus, puis répond `409`, `conflict` (« ces données changent en ce moment même : réessayez »). Un circuit clos
  entre-temps par quelqu'un d'autre y passe aussi, au lieu d'une erreur `500`. La livraison d'un événement en production
  garde sa règle : une seule reprise, puis la reprise périodique.
- **Rejouer un échec.** `exploitation/rejouer.sh` liste les réactions en échec (`defar_echec`) et en demande le rejeu,
  une par une ou toutes (`--tous`). La reprise périodique les joue dans la minute : réussi, l'échec porte `rejoue_le` ;
  encore en échec, son motif est mis à jour et la demande est levée. Un abonnement disparu du modèle donne
  `reaction-disparue`. Ni une route ni un écran : c'est un geste d'exploitant.

Tests : `VecteursActionsTest`, `ActionsALEssaiTest` (réponses et données égales à celles de la référence, modèles et cas
écrits par `outils/modeles-actions.mjs`), `ActionsSimultaneesTest`, `RejeuDesEchecsTest`.

## Documents d'un enregistrement

Étape 5 de [`conception-documents.md`](../conception-documents.md) (section 12), portage de
`src/execution/documents.js` et de `src/pdf/pdf.js` ; la cible déclare `documents/1` (`cible.js`). Sans cette
capacité, le chargeur du modèle refuse la rubrique `documents`, la rubrique `documents` d'un rôle, un membre
`renderOnly` et une action `produce` (« documents sans la capacité documents/1 : … »).

- **PDF** (`defar.socle.documents.Pdf`, Apache PDFBox 3.0.8) : inventaire d'un gabarit (même forme que la
  référence, vecteur `gabarits.json`), remplissage (texte brut, retours à la ligne gardés ; cases, boutons radio
  et listes par leur valeur d'export ; image d'un bouton ajustée et centrée), chaque champ en lecture seule, PDF
  non aplati (décision 17), mention « Document non définitif » ou « Document définitif » en bas de chaque page,
  valeurs canoniques jointes sous `valeurs.json`, producteur et créateur « defar », dates en UTC. Une valeur qui
  ne s'écrit pas (option absente, longueur maximale dépassée, image illisible) fait échouer le rendu : `422`,
  `{ path: attachTo (ou le nom du document à la demande), code: "document", message: "« libellé » ne peut pas
  être produit : …" }`, et rien n'est gardé.
- **Lignes répétées** (`rows`, `documentRows/1`) et **nombre de lignes au plus** (`maxItems/1`) : mêmes valeurs et
  mêmes refus que la référence (`Documents.lignesDesRangees`, `Validation.lignesAuPlus`), vecteurs « lignes
  répétées » de `tests/vecteurs/documents.json`. Sans la capacité, le chargeur refuse le modèle. Deux lignes
  ajoutées au même instant par l'API de leur propre entité peuvent dépasser la borne d'une ligne : la liste
  suivante le refuse, et le document aussi. À la migration, une borne nouvelle ou abaissée donne une remarque
  « À SAVOIR » avec la requête qui compte les enregistrements au-dessus (`Migration.listesBornees`).
- **Police par défaut** : DejaVu Sans, celle de la référence (`src/pdf/polices/`), embarquée dans le socle sous
  `defar/socle/polices/` avec sa licence (`LICENCE-DejaVu.txt` : licence des polices Bitstream Vera, avec les
  ajouts de DejaVu dans le domaine public ; reproduction et redistribution libres, y compris dans un logiciel
  vendu, à condition de garder la notice ; la police ne se vend pas seule, et une version modifiée ne porte ni
  « Bitstream » ni « Vera » dans son nom ; elle n'est pas modifiée ici). Elle est embarquée **entière**, pas en sous-ensemble : PDFBox régénère l'apparence des champs avec
  la police lue dans `/DR`, qu'un sous-ensemble laisserait sans programme de glyphes jusqu'à l'enregistrement ;
  un PDF pèse ainsi environ 435 Ko. Les caractères hors WinAnsi (`ŋ`) sont rendus.
- **Police du projet** (`designSystem.font`, jetons du thème) : quand le système de design en déclare une, elle
  remplace DejaVu Sans dans chaque document (`Moteur.policeDesDocuments`, lue parmi les ressources reçues avec le
  modèle), embarquée entière elle aussi. PDFBox n'embarque pas une police OTF à contours CFF (« True Type fonts
  using CFF outlines are not supported »), ni une police dont la licence inscrite (`fsType` de la table OS/2)
  interdit l'embarquement (« This font does not permit embedding ») ; il refuse d'écrire un caractère sans
  glyphe (« No glyph for U+00E7 »). Le validateur refuse donc dans un projet à documents
  (`police-non-embarquable`) une police CFF, une police à licence restrictive et une police à laquelle manque un
  caractère du français, de sorte que le socle ne les reçoit jamais. Au rendu, `Pdf.remplir` vérifie la licence
  (`Pdf.interditDEmbarquer`) et chaque caractère d'un texte, d'une option et de la mention (`exigerGlyphes`,
  fins de ligne exceptées) avant PDFBox, et refuse avec les messages de la référence (« la police du document ne
  dessine pas « ç » (champ « reference ») ») : un document qu'une valeur rend impossible à écrire est un `422`
  dans les deux moteurs (vecteurs « rendus » de `tests/vecteurs/documents.json`, `VecteursDocumentsTest`).
- **Valeurs canoniques** (`defar.socle.processus.Documents`, format `defar-document-valeurs/1`) : sources
  `value` (chemin d'attributs à travers des relations vers un, lu comme le système ; à la demande, la suite
  d'un chemin qui traverse une relation vers une entité cloisonnée vaut vide si la cible n'est pas visible à un
  rôle qui cite le document), `step` (dernier tour du circuit dans `defar_approbation`, puis dernière entrée
  d'étape de ce tour dans `defar_historique`), `transition` (dernière entrée de la transition), `show` (`by`, `onBehalfOf`,
  `at`, `outcome`, `signature` : spécimen du registre dont le titulaire est l'enregistrement utilisateur de la
  personne consignée), `status`, `verification`, `blank`. La mise en forme des textes suit le type du membre
  (`defar.socle.moteur.MiseEnForme`, tirée des notifications) ; un texte est normalisé en NFC, ses fins de ligne
  en `\n`, vide en `null`. Les vecteurs `tests/vecteurs/documents.json` sont rejoués **en base**
  (`VecteursDocumentsTest` : modèle du vecteur écrit par `outils/modeles-de-test.sh` sous
  `defar/documents/NN.json`, lignes, fichiers, tours et entrées d'historique insérés en SQL, puis le calcul du
  socle), avec le vecteur des gabarits, le code de vérification et la police.
- **Routes** : `GET /api/data/{module}/{entité}/{id}/_documents/{nom}` (le format d'abord : autre que `values`,
  `400` « format admis : values » ; `404` si l'enregistrement n'est pas visible, `403` sans droit sur l'entité ou
  si aucun rôle qui cite le document ne le voit lui-même ; le PDF en `inline`, `Cache-Control: no-store`, ou ses
  valeurs avec `?format=values`) ; `GET /api/documents/verification/{code}`, déclarée seulement si le modèle a
  des documents (code normalisé : majuscules, sans espaces ni tirets, O → 0, I et L → 1 ; `404` « code de
  vérification inconnu » ; sinon `{ document, label, producedAt, sha256 }`, plus `record { id, label }` si
  l'utilisateur lit l'enregistrement). `_allowed.documents` (noms courts) et `documents` d'une entité dans
  `/api/meta/app` ne paraissent que sur une entité qui a des documents ; l'OpenAPI décrit la route après
  `_history`, les schémas `ValeursDeDocument`, `VerificationDeDocument` et `FichierRenduSeul`, et `documents` de
  `Permissions`, comme la référence. `POST /api/essai/observer` accepte `document: { name, produced }`.
- **Production figée** : l'action `produce` d'une transition s'exécute dans sa transaction, après les actions
  qui la précèdent ; le fichier `<nom>.pdf` est déposé au nom du système (`depose_par` vide) avec sa marque
  (colonnes `produit_document`, `produit_enregistrement`, `produit_sha256`, `produit_code` de `defar_fichier`,
  version 7 des tables du système) et devient la valeur de l'attribut `attachTo`, lu ensuite par la règle des
  fichiers. Le code de vérification est celui de la décision 17 (Crockford, `XXXX-XXXX-XXXX`,
  `defar.socle.documents.CodeDeVerification`), tiré de l'identifiant du fichier et de l'empreinte des valeurs
  sans code ; il est propre à la cible.
- **Spécimens** (`renderOnly`) : un fichier qui devient la valeur d'un attribut `renderOnly` reçoit la marque
  `specimen` (colonne de `defar_fichier`, jamais retirée) ; `Lecture.lireFichier` le refuse d'abord (`404`
  « fichier inconnu », déposant et titulaire compris) ; un spécimen cité par un attribut ordinaire est refusé
  (`422`, `format`, « fichier inconnu ») ; la fiche présente l'attribut par `{ name, size, contentType }`. Seul
  devient spécimen un fichier que la personne vient de déposer : un document figé, un fichier déposé par une autre
  personne (le système et le chargement du jeu d'essai mis à part) ou déjà porté par un autre attribut d'un
  enregistrement vivant (`Magasin.fichierPorteAilleurs`) est refusé (`422`, « fichier inconnu »). Le brouillon des
  conditions d'affichage ignore les attributs `renderOnly` et s'évalue dans `Magasin.essayer`, sans rien valider ;
  un dépôt pendant un essai (validation à blanc, transition qui produit) ne touche pas au disque. Un attribut
  devenu `renderOnly` par une mise à jour du modèle : la migration marque les fichiers qu'il porte déjà
  (`Migration.specimens`, section « Spécimens de signature » du script), et `Lecture.lireFichier` ne compte jamais
  un attribut `renderOnly` parmi les porteurs d'un fichier.
- **Ressources** : le gabarit d'un document est une ressource vérifiée au démarrage (`Ressources`) ; un document
  dont le gabarit manque refuse de démarrer l'application.

## Références séquentielles

Depuis l'étape 8 du chantier des documents (15 décembre 2026, [`conception-documents.md`](../conception-documents.md),
section 5 ; comportement : [`execution.md`](../execution.md), « Références séquentielles »), capacité `sequences/1`.

- **Format** : `defar.socle.moteur.Numerotation`, portage de `src/numerotation.js` (analyse, période d'un instant
  dans le fuseau de l'application, rendu, relecture stricte, clé `module:Entité.attribut`). `ChargeurModele`
  refuse au démarrage un format invalide (même message que le validateur) et un `sequence` sans la capacité.
- **Compteur** : table `defar_compteur (attribut text, periode text, valeur bigint, PRIMARY KEY (attribut,
  periode))`, tables du système en version 8 (`periode` vide pour la période unique). Une attribution
  (`Magasin.avancerCompteur`) est une seule instruction, dans la transaction de l'acte :
  `INSERT INTO defar_compteur … VALUES (?, ?, 1) ON CONFLICT (attribut, periode) DO UPDATE SET valeur =
  defar_compteur.valeur + 1 RETURNING valeur`. La ligne reste verrouillée jusqu'à la fin de la transaction :
  deux attributions concurrentes se suivent, et une transaction annulée (refus, validation à blanc dans
  `Magasin.essayer`) ne consomme aucun numéro ; il n'y a ni séquence PostgreSQL (qui perdrait des numéros à
  l'annulation) ni lecture suivie d'une écriture. Le chargement (`Magasin.porterCompteur`) écrit `valeur =
  GREATEST(valeur, EXCLUDED.valeur)`. Le rang est borné par `Numerotation.RANG_MAXIMAL` (2^53 - 1, borne
  commune avec le moteur de référence, dont les nombres sont des doubles) : au-delà, `relire` ne reconnaît pas
  le numéro et `rendre` refuse (vecteurs « rang à la borne commune » et « rang au-delà »).
- **Où** : `Moteur.numerotesALaCreation` (calculé une fois : attributs numérotés qu'aucune action `assign` ne
  cite) est rempli par `Ecriture.creer` avant l'audit ; l'action `assign` de `MoteurDeWorkflow.franchir`, à sa
  place parmi les actions `onComplete`, écrit par le processus (`ecrireParLeProcessus`) un attribut vide ;
  `Chargement` porte les compteurs des lignes chargées (`chargerSansHistorique` et `installerLesManquantes`)
  avant l'ouverture des circuits. La réinitialisation de l'essai vide la table avec les autres. Un attribut
  numéroté n'est jamais écrit par l'appelant, même par une écriture interne (enfant de composition, réaction
  d'abonnement, `creerParLeSysteme`, `modifierParLeSysteme`) : `Ecriture.creer` et `Ecriture.modifier` gardent
  le refus `attribute-not-writable` pour lui quand l'option `interne` lève les autres contrôles (relecture de
  l'étape 8).
- **Tenue du verrou** : mesurée le 15 décembre 2026 sur `epreuve-documents` (PostgreSQL 16 local, 40 soumissions
  après 5 d'échauffement) : la soumission qui attribue le numéro prend 29 ms en médiane (p90 36 ms) ; avec la
  production figée du bon de sortie sur la même transition, 75 ms (p90 93 ms, au plus 104 ms). Le verrou de la
  ligne du compteur est donc tenu une cinquantaine de millisecondes de plus pendant le rendu : deux soumissions
  simultanées se suivent avec ce délai. Aux volumes visés, c'est sans effet ; si un gabarit lourd l'allongeait,
  le modèle attribue le numéro à une transition antérieure (cas de l'exemple : `soumettre` attribue, `valider`
  produit).
- **Migrations** : un renommage tracé d'un attribut numéroté ou de son entité réécrit `defar_compteur.attribut`
  (`Migration.compteursRenommes`, section « Références séquentielles » du script, si les tables du système de
  l'ancienne base sont en version 8 ou plus) ; un changement de période du format (`{year}` vers
  `{year}-{month}`, par exemple) est dit en « À SAVOIR », avec la requête qui liste les compteurs de l'attribut.
  Un attribut existant qui devient numéroté est dit aussi en « À SAVOIR » (`Migration.devenuNumerote`, avec la
  requête de ses valeurs) ; s'il n'était pas unique, la décision « À DÉCIDER » de son index unique porte la
  requête des doublons. Au démarrage hors essai, `CompteursAuDemarrage` (après `VerificationAuDemarrage`) porte
  chaque compteur au plus grand numéro déjà en base qui suit le format, lignes supprimées comprises, par
  `Magasin.porterCompteur` (`GREATEST`, sans effet au second démarrage) : les numéros déjà donnés ne sont jamais
  redonnés, et les valeurs hors format (« Réserve 3 ») sont laissées telles quelles.
- **Tests** : `VecteursNumerotationTest` (vecteurs `tests/vecteurs/numerotation.json` : formats, rendus,
  relectures, périodes en mémoire, compteurs en base ; transaction annulée ; huit connexions qui attribuent
  vingt-cinq numéros chacune, sans doublon ni trou), `NumerotationALEssaiTest` (par l'API, sur
  `epreuve-documents` : vide à la création, n puis n + 1, validation à blanc, refus puis nouvelle soumission,
  lignes chargées par `given`, écriture refusée, passage de l'année à Paris ; numéro à la création sur un modèle
  sans `assign` ; enfant de composition numéroté, écrit ni par l'appelant ni par le système),
  `MigrationDesCompteursTest` (table créée depuis la version 7, renommage d'attribut et d'entité, sans trace,
  changement de période, attribut existant devenu numéroté porté au démarrage).

## Reprise de données

Contrat : [`conception-reprise.md`](../conception-reprise.md) (section 0, qui l'emporte), [`contrat-api.md`](../contrat-api.md)
et [`execution.md`](../execution.md), « Reprise de données ». Capacité `import/1`. Le socle porte la référence
(`src/execution/reprise.js`) ; les fabrications d'`epreuve-reprise` sur les deux cibles en vérifient l'égalité.

- **CSV seul** en première version (choix d'Ismaël du 15 décembre 2026) : `defar.socle.tableur.Csv` et
  `LectureDuLot` sur commons-csv, UTF-8 strict, 10 000 lignes et 10 Mio au plus ; pas d'Apache POI.
- **Lot** : `POST /api/imports/{module}/{nom}/check` (multipart, champ `file`) juge chaque ligne à blanc dans
  `Magasin.essayer` et rend le plan (`{ line, outcome, entity, record, version }`) et son empreinte ;
  `POST …/apply` (champs `file` et `plan`) rejuge, compare le plan ligne par ligne (jamais par le JSON relu, que
  `jsonb` réordonne) puis écrit tout ou rien, un point de reprise par ligne. Ordre des refus : celui de la référence
  (`import-not-yours`, `import-applied`, `import-file-changed`, `import-stale`, `import-has-rejections`,
  `import-plan-changed`, `import-rejected`).
- **Verrou** : `pg_try_advisory_xact_lock` sur une clé faite du schéma et du nom qualifié ; pris ailleurs,
  `409 import-busy` sans attendre.
- **Fenêtre** : `DEFAR_REPRISE_DE_DONNEES_JUSQUA` (instant avec fuseau ; absente, sans fuseau ou passée, la reprise est fermée) et
  `DEFAR_REPRISE_DE_DONNEES_MOTIF`, lus au démarrage et servis par `GET /api/imports` (`window.open`, `until`,
  `reason`).
- **Lecture** : `GET /api/imports` (colonnes attendues, exemptions, dernier lot appliqué), `GET …/runs`,
  `GET …/runs/{run}?outcome=&column=` (comptes par colonne), `GET …/runs/{run}/report` (CSV `;` avec BOM). Aucune
  valeur de cellule dans un message ; une ligne créée ne cite son enregistrement que dans un lot appliqué.
- **Écriture** : état écrit sans transition et sans effet, marque `_import` (`created`, `updated`, `corrected`),
  entrée d'historique de source `import`, circuits ouverts avec l'auteur déclaré écarté de toutes les étapes
  (`defar_approbation.auteur_declare`), compteurs des références séquentielles portés.
- **Tables** : `defar_reprise` (lots) et `defar_reprise_ligne` (lignes jugées), version 9 des tables du système.

## Minuteurs et appels sortants

Portage de `src/execution/minuteurs.js`, `appels.js` et de la partie primitives d'`evenements.js`
([`docs/execution.md`](../execution.md), « Minuteurs », « Appels sortants », « Passage à l'essai ») ; la
bibliothèque pure (`defar.socle.primitives`) rejoue les vecteurs `tests/vecteurs/minuteurs.json` et
`services.json` (`VecteursMinuteursTest`, `VecteursServicesTest`).

- **Chargement** : `ChargeurModele` accepte `defar-modele/1` et `defar-modele/2` ; en `/2`, `capabilities` est
  obligatoire et toute capacité autre que `services/1`, `systemTransitions/1`, `timers/1` arrête le démarrage
  (« le socle ne sait pas exécuter … ») ; une rubrique inconnue est refusée dans les deux formats, comme un
  motif d'un schéma de service hors des motifs admis. La cible déclare ces trois capacités et la voie de
  configuration `environnement` (`cible.js`).
- **Minuteurs** (`defar_minuteur` : `id`, `empreinte`, `derniere`, `executions`) : initialisés au démarrage
  en production (`InstallationDesMinuteurs`) et à chaque réinitialisation à l'essai, par
  `INSERT … ON CONFLICT DO NOTHING` (dernière échéance passée, sans exécution) : deux instances qui démarrent
  ensemble n'en écrivent qu'un. Le passage (reprise périodique, `POST /api/essai/horloge`) prend chaque
  minuteur dans **sa propre transaction** par `FOR UPDATE SKIP LOCKED` : un minuteur tenu ailleurs est laissé
  au passage suivant, si bien qu'une échéance n'est exécutée qu'une fois ; les échéances manquées sont
  fusionnées en une exécution, une empreinte changée repart sans exécution. L'exécution (un événement, ou un
  par enregistrement vivant retenu par la règle `forEach`, lu sans droits, 10 000 au plus) est derrière un
  point de reprise : en échec, elle est consignée (`defar_echec.minuteur`) et consomme l'échéance ; une
  erreur transitoire de la base annule tout et l'échéance est reprise. Horloge : celle de l'application à
  l'essai, **celle de la base** (`now()`) en production, pour que des machines aux horloges décalées
  s'accordent ; l'exécution entière (règle `forEach`, `from`, horodatage des événements) voit l'instant du
  passage ainsi lu (`Moteur.aLInstant`), pas l'horloge de la machine. À l'essai seulement, une horloge ramenée en arrière recale les minuteurs.
- **Appels sortants** : la réaction `callService` évalue `with`, construit et contrôle la requête
  (`parametre-invalide` sinon) et l'écrit dans `defar_appel` (`a_envoyer`, clé
  `<événement>:<abonnement>`, corps figé), dans la transaction de la réaction. À l'essai, les tentatives
  vont au **simulateur** (simulations du jeu d'essai, remplacées par opération par `services` de
  `POST /api/essai/reinitialiser`) ; aucun client HTTP n'est instancié. En production, l'**expéditeur**
  (`Expediteur`, `SmartLifecycle`, `DEFAR_APPELS_PARALLELES` fils, réveillé après chaque livraison et toutes les
  15 s) prend un appel dû par `FOR UPDATE SKIP LOCKED` (`en_cours`, tentative + 1, bail = délai du service +
  30 s, horloge de la base), fait la requête **hors transaction**, puis écrit l'issue par une mise à jour
  conditionnelle (`tentative` et `en_cours` inchangés) : si le bail a expiré et que l'appel a été repris
  ailleurs, l'issue est jetée et `onSuccess`/`onFailure` n'est émis qu'une fois. La reprise périodique reprend
  les baux expirés (tentative interrompue, transitoire ; chaque appel dans sa transaction, si bien qu'un appel en
  échec n'arrête ni les autres ni la purge) et purge les appels réussis plus vieux que
  `DEFAR_APPELS_CONSERVATION`. À l'arrêt, une tentative interrompue n'est pas conclue : l'appel reste
  `en_cours` et la reprise le compte comme interrompu à l'expiration du bail. Un appel resté d'une version
  précédente du modèle (service, opération ou événement de résultat retiré) passe `failed`
  (`service-inconnu`, consigné dans `defar_echec`) sans être tenté. À l'essai, deux requêtes simultanées ne
  font jamais la même tentative : l'appel est relu `FOR UPDATE SKIP LOCKED`, dû, à l'état et à la tentative lus. Chaque tentative est journalisée dans `defar_tentative` (servi par
  `GET /api/essai/appels`). Délais entre tentatives : 1 min, 5 min, 15 min, 1 h, 4 h ; un échec définitif
  laisse l'appel `failed` dans la file (dernière erreur, corps figé), jamais rejoué automatiquement.
- **Client HTTP** (`ClientHttp`, `java.net.http`) : redirections non suivies, délai total de la tentative
  (jeton compris), `https` exigé sauf `…__HTTP_ADMIS=oui` (pour le service **et** le point de jeton : le
  secret du client ne part jamais en clair), requête construite à l'abri (un secret ou un jeton à caractère de
  contrôle, une adresse sans hôte donnent une erreur transitoire au motif fixe, sans la valeur), en-têtes `Idempotency-Key` (la même à chaque
  tentative) et d'authentification (`bearer`, `basic`, `apiKey`, `oauth2ClientCredentials` : jeton gardé en
  mémoire jusqu'à 60 s avant son expiration, renouvelé sur `401` dans la même tentative, client authentifié
  par `client_secret_basic` ou `client_secret_post`, portée facultative). Le corps n'est lu que pour un `2xx`,
  borné à 1 Mo. Aucun en-tête ni secret n'est journalisé (`PrimitivesEnProductionTest.aucunSecretJournalise`).
- **Configuration** (`ConfigurationDesServices`, lue par l'environnement de Spring, toutes sources) :
  variables `DEFAR_SERVICE__<MODULE>__<SERVICE>__…` (liste du bon de livraison). En production, une variable
  obligatoire absente, une valeur à caractère de contrôle, une adresse ou un point de jeton en `http` sans
  `…__HTTP_ADMIS=oui` arrêtent le démarrage en nommant la variable (jamais sa valeur) ; **à l'essai, une adresse (`…__URL`) non vide arrête
  le démarrage** : aucun appel ne doit pouvoir sortir.
- **Transitions système** (`system: true`) : franchies par le système seul (réaction `transition`, minuteur) ;
  absentes de `_allowed` et du document OpenAPI, refusées à tout utilisateur (`403 transition-forbidden`
  quand l'état les permettrait).
- **Routes d'essai** : `GET /api/essai/minuteurs` (`{ id, last, next, runs }`), `GET /api/essai/appels`
  (une entrée par tentative), `POST /api/essai/reinitialiser` avec `services` (`400` sans rien réinitialiser
  pour une simulation mal formée) ; `POST /api/essai/horloge` fait le passage : échéances des circuits,
  recalage, minuteurs, puis livraison avec les tentatives dues.

## Courriels

Une notification au canal `email` part aussi par courriel ([`conception-courriels.md`](../conception-courriels.md),
DA-30). Le message est celui de la référence (`defar.socle.courriels.Message`, vecteurs `tests/vecteurs/courriels.json`).

- **File** (`defar.socle.processus.Courriels`, table `defar_courriel`) : une ligne par notification, écrite dans sa
  transaction, et seulement si un serveur est configuré. Elle ne porte ni texte ni adresse : le texte se lit dans la
  notification, l'adresse sur la fiche de la personne (`auth.user.email`), au moment d'envoyer.
- **Envoi** (`ExpediteurDeCourriels`, un fil par instance, hors de toute transaction ; `EnvoiSmtp`) : la ligne est prise
  sous un bail de 5 minutes (`FOR UPDATE SKIP LOCKED`), l'issue s'écrit par une mise à jour conditionnelle. Deux
  instances n'envoient pas le même message ; une instance arrêtée entre l'acceptation du serveur et l'écriture de
  l'issue le fait repartir, avec le même `Message-ID`.
- **États** : `a_envoyer`, `en_cours`, `a_reprendre` (après 1, 5, 15 et 60 min, puis toutes les 4 h), et, clos,
  `envoye`, `echec` (`5xx` sur le destinataire ou le contenu), `expire` (24 h), `inutile` (déjà lue), `sans-adresse`. Une
  panne du serveur, un certificat ou des identifiants refusés, une adresse d'envoi refusée suspendent tout l'envoi une
  minute, sans perdre de message. Les lignes closes sont effacées après 30 jours.
- **Réglages** : `DEFAR_COURRIEL_…` (`ReglagesCourriel`, README d'une application, « Courriels »), contrôlés au
  démarrage. `STARTTLS` est exigé et le nom du certificat vérifié. La bibliothèque est `angus-mail`, sans
  `spring-boot-starter-mail` : ni configuration automatique, ni sonde de santé, qu'une messagerie en panne ferait échouer.
- **Suivi**, sur le port de gestion : `defar.courriels` (nombre par `etat`) et `defar.courriels.attente` (âge en secondes
  du plus ancien message en attente).
- **À l'essai**, aucun client SMTP n'existe : `GET /api/essai/courriels` rend le message exact de chaque notification,
  et l'application refuse de démarrer si `DEFAR_COURRIEL_SERVEUR` est posée.

## Paramètres applicatifs

Capacité `settings/1` ([`conception-parametres.md`](../conception-parametres.md), étape 3 ;
[`contrat-api.md`](../contrat-api.md), « Paramètres applicatifs »), portage de `src/execution/parametres.js`
(`defar.socle.moteur.ParametresApplicatifs`) : mêmes réponses, mêmes refus, mêmes messages. Les routes
(`GET /api/settings`, `PUT` et `DELETE /api/settings/{module}/{nom}`, `GET …/history`), la clé `settings` de
`/api/meta/app` et les chemins de l'OpenAPI n'existent que si le modèle déclare un paramètre. La clé `enums`
de `/api/meta/app` sert aussi, après les autres, les énumérations des paramètres de type `enum` qu'aucun membre
servi ne cite (`api.Meta`, étape 5 : la page `/parametres` du client écrit leurs libellés).

- **Stockage** (tables du système, version 5) : `defar_parametre`, une ligne par paramètre changé au moins
  une fois, clé `(module, nom)`, valeur `jsonb` (vide au défaut), `est_defaut`, `version`, auteur et instant ;
  `defar_parametre_journal`, une ligne par changement effectif (avant, après : les valeurs effectives ;
  auteur vide : « Système »), servi du plus récent au plus ancien.
- **Écriture verrouillée** : contrôles 1 à 3 du contrat (inconnu `404`, corps `400`, droit `403`), puis
  `INSERT … ON CONFLICT DO NOTHING` (ligne à son défaut, version 0, ce qui revient à « sans ligne ») et
  `SELECT … FOR UPDATE`, puis `409` si `_version` est donné et ne correspond plus, puis `422`. De deux premiers
  `PUT` simultanés, le second attend le premier et rend `409`, jamais `500`. Un refus annule la transaction,
  ligne verrouillée comprise ; un retour au défaut d'un paramètre jamais changé ne laisse pas de ligne. Le corps
  de `DELETE` est lu (facultatif : `{ _version }`).
- **Lecture : une fois par transaction**, sans cache entre transactions (`Magasin.constante`) : une requête,
  une réaction livrée, l'exécution d'un minuteur voient la valeur de leur début, et deux instances restent
  cohérentes sans invalidation. La lecture n'a lieu qu'à la première expression qui consulte un paramètre ;
  un modèle sans paramètre ne fait aucune requête de plus.
- **Opérateur `setting`** : lu dans le contexte d'évaluation (`parametresApplicatifs`) ; dans un filtre
  traduit en SQL (liste, règle `filter`), la valeur est **liée** comme un paramètre de la requête, comme `var`
  sur l'utilisateur. Rejoué par `VecteursParametresTest` et `VecteursFiltresSqlTest`
  (`tests/vecteurs/parametres.json`).
- **Essai** : `POST /api/essai/reinitialiser` accepte `settings` (`{ "module:nom": valeur }`), contrôlé comme un
  `PUT` avant tout changement (`400`), posé après le chargement des données en version 1, sans journal.
- **Migration** : voir « Paramètres applicatifs » sous « Migrations ».

## Rôles réservés à une structure

Capacité `organization/1` ([`conception-cloisonnement.md`](../conception-cloisonnement.md), décisions 5, 8 et
11, étape 3 ; [`execution.md`](../execution.md), « Rôles réservés à une structure »), portage de
`src/execution/organisation.js` (`defar.socle.moteur.Rattachements`) : mêmes rôles, mêmes refus, mêmes
messages. Un modèle sans rubrique `organization` s'exécute exactement comme avant : aucune requête de plus.

- **Chargement** : `ChargeurModele` lit la rubrique `organization` (`modele.Organisation` : module, entité des
  structures, `parent`, `level`, entité des personnes et leur membre `structure`) et la condition `for` de chaque
  rôle de module (`RoleModule.Condition` : clé de la structure, `includeDescendants`, faux par défaut). Il refuse
  un rôle qui porte `for` sans la capacité, y compris dans un modèle `defar-modele/1` ; la rubrique sans la
  capacité ; la capacité sans la rubrique. Depuis l'étape 4 du chantier, il refuse aussi une entité cloisonnée
  (`behaviors.dataScope`) ou un rôle à portée (`scope`) sans la capacité `dataScope/1`, y compris en `/1`, au lieu
  de les retirer en silence ; depuis l'étape 5, le socle exécute `dataScope/1` (voir « Cloisonnement des données
  par structure ») et refuse cette capacité sans `organization/1`.
- **Filtre des rôles, à chaque requête** : la session (`Moteur.sessionDe`) retire les rôles réservés qui ne
  valent pas pour la personne ; `membresDuRole` (approbateurs désignés par un rôle, règle `roleMembers`) ne
  garde que les personnes pour qui le rôle vaut. Le rattachement est lu sur la fiche de la personne
  (`auth.user`), la structure par sa clé métier, ses descendants **en base** par `WITH RECURSIVE`
  (`Magasin.descendants` ; l'union s'arrête d'elle-même sur une boucle, les structures supprimées
  logiquement n'en font pas partie). Rien n'est gardé entre deux requêtes : un rattachement changé, une structure
  déplacée ou renommée valent dès la requête suivante. `/api/meta/session` (`moduleRoles`), `/api/meta/app`,
  les écrans, les conditions, les droits et les transitions passent tous par cette session : `api.Meta` n'a pas
  changé.
- **Écriture de l'organisation** (décision 5) : l'entité des structures ne s'écrit (création, modification,
  suppression) que si un rôle **sans `for`** accorde l'opération ; le rattachement d'une personne (création avec
  une structure, modification qui la change, suppression) ne s'écrit que par un rôle sans `for` qui écrit ce
  membre ; personne ne modifie son propre rattachement (`403 forbidden`). L'identifiant de connexion
  (`auth.user.login`) d'une fiche rattachée compte comme le rattachement : le changer demande un rôle sans `for`
  qui l'écrit, et personne ne change celui de sa fiche ni ne donne le sien à une autre. Personne ne déplace, ne
  renomme ni ne change de niveau une structure dont dépend son propre rattachement (descendants en base par
  `Magasin.descendants`), ou dont la clé, avant ou après, est celle du `for` d'un rôle qu'il porte (`403`). Une
  structure qui dépendrait d'elle-même, de proche en proche, est refusée par la validation (`422`, code `cycle`
  sur `parent`).
- **Approbateur désigné par rôle** : comme avant (`MoteurDeWorkflow.attend`), une personne désignée seulement
  par un rôle ne décide que si sa session le porte encore ; avec `for`, la session se recalcule sur le
  rattachement, et un approbateur muté hors de la structure ne décide plus. Le moteur de référence fait de même
  depuis la relecture de l'étape 3.
- **Clé contrôlée au démarrage** (décision 8) : une fois les données en place (mode essai : après le
  chargement du jeu d'essai, `DemarrageEssai` ; production : à la fin du démarrage du contexte,
  `migrations.AvertissementsAuDemarrage`, écouteur de `ContextRefreshedEvent` joué une fois, que l'installation
  des données de référence soit activée ou non ; une base illisible n'empêche pas le démarrage et le journal le
  dit), le journal avertit pour chaque rôle réservé dont la clé ne désigne aucune
  structure : « le rôle … est réservé à la structure « … », absente des données : le rôle ne vaut pour
  personne » (mêmes textes que `src/execution/demarrage.js`, `Moteur.avertissementsDeDemarrage`). Le
  démarrage n'est pas refusé.
- Tests : `api.RolesReservesALEssaiTest` (projet d'épreuve `examples/epreuve-cloisonnement`),
  `moteur.VecteursPorteeTest` (vecteurs `structure` et `descendants` de `tests/vecteurs/portee.json` rejoués en
  base : `Magasin.descendants`, puis le filtre des rôles), `migrations.AvertissementsAuDemarrageTest` et
  `modele.ChargeurModeleTest` ; l'épreuve est fabriquée sur cette cible en CI, où la famille de contrôles
  `portee` la vérifie.

## Cloisonnement des données par structure

Capacité `dataScope/1` ([`conception-cloisonnement.md`](../conception-cloisonnement.md), décisions 1, 2, 6, 7, 9
et 10, étape 5 ; [`execution.md`](../execution.md), « Cloisonnement par structure »), portage de la partie
« cloisonnement » de `src/execution/organisation.js` et des méthodes `ensembleDuRole`, `couvre`, `cibleVisible`,
`cibleAdmise` et `traverseCloisonnement` de `src/execution/moteur.js` (`defar.socle.moteur.Cloisonnement`) :
mêmes listes, mêmes refus, mêmes messages. Un modèle sans entité cloisonnée s'exécute exactement comme avant.

- **Chargement** : `ChargeurModele` lit `behaviors.dataScope` (liste de segments ; l'enfant d'une composition
  reçoit de la résolution le chemin de son parent, prolongé) dans `Entite.cloisonnement()`, et la portée de chaque
  rôle de module (`RoleModule.Portee` : `structure`, `descendants`, `all`, ou `level` et son code) ; il refuse
  `dataScope/1` sans `organization/1`. `api.Meta` sert `behaviors.dataScope` tel que le modèle résolu l'écrit,
  comme le moteur de référence.
- **Portée d'un rôle, composée avec son filtre** : un rôle ne montre une ligne d'une entité cloisonnée que si sa
  portée la couvre **et** que son filtre la montre, à l'intérieur du rôle (`Cloisonnement.avecLaPortee`) ; un
  rôle sans portée n'en montre aucune ; le système n'est pas restreint. La structure d'une ligne est la valeur au
  bout du chemin ; un maillon vide la laisse sans structure, et seule la portée `all` la couvre. Les maillons
  intermédiaires sont lus supprimés compris (comme une jointure).
- **Listes et agrégats : une condition SQL** (décision 10). La colonne de la structure, atteinte par des jointures
  externes le long du chemin (`Jointures.suivre`, la clé étrangère même pour le dernier segment porté par la
  table), est la racine de la portée (`structure`) ou dans son sous-arbre, calculé par la base :
  `col IN (WITH RECURSIVE sous_arbre(id) AS (SELECT CAST(? AS uuid) UNION SELECT c."id" FROM structures c JOIN
  sous_arbre d ON c."parent" = d.id WHERE NOT c."_supprime") SELECT id FROM sous_arbre)` (`Magasin.dansLeSousArbre`
  ; l'union s'arrête d'elle-même sur une boucle). Pour `{ level }`, la racine est le premier ancêtre de ce niveau,
  soi compris, trouvé par une remontée récursive sur les structures vivantes qui s'arrête au premier nœud du
  niveau (`Magasin.ancetreDeNiveau`) ; s'il n'y en a pas, la portée est vide. Comme dans la référence, la racine
  même n'est pas contrôlée vivante. `all` vaut `TRUE`, une personne sans fiche ou sans structure `FALSE`.
- **Un enregistrement : un ensemble calculé une fois par requête** (fiche, périmètre de l'accès direct,
  transition, pièce jointe, désignations) : `Cloisonnement.ensemble` (structures de la portée), gardé dans la
  mémoire de la transaction (`Magasin.memoriser`, oubliée à la première écriture), auquel on teste la structure de
  la ligne (`couvre`). Hors portée, une ligne est introuvable (`404`), comme une ligne qu'un filtre cache.
- **Écritures** : création ou modification qui laisserait la ligne hors de toute portée qui l'écrit : `403` ; une
  transition dont le `set` sort la ligne de la portée de la session : `403` « cet enregistrement sortirait de votre
  périmètre », rien n'est écrit (le système et les approbations ne sont pas contrôlés). À la création, une relation
  directe vers l'organisation (chemin d'un segment) sans valeur reçoit le rattachement de l'utilisateur, `…/defaults`
  compris.
- **Canaux de la décision 9.** *9a* : une cible nouvelle d'une relation écrite (vers un, plusieurs-plusieurs,
  écran assistant, validation à blanc d'une transition) doit être visible de l'auteur, sinon la réponse est
  identique, octet pour octet, à celle d'un identifiant inexistant (`422`, code `reference`) ; une cible déjà liée
  reste liée (`Validation`, `Moteur.cibleAdmise`). *9b* : un chemin qui traverse une relation vers une entité
  cloisonnée est omis de `fields`, refusé en `403` dans un filtre, un tri ou une colonne d'agrégat, en `400` dans
  une règle appelée par le filtre du client (« filtre : la règle « … » lit « … », au-delà d'une relation vers une
  entité cloisonnée »), et ne sert pas la recherche `q`. *9c* : `membresDuRole` avec un enregistrement de référence
  ne garde que les porteurs dont la portée le couvre : approbateurs, escalades, destinataires d'une notification par
  rôle et règle `roleMembers` (sur la vue de l'appel) ; un approbateur dont la portée ne couvre plus la ligne ne
  décide plus. *9d* : un plusieurs-plusieurs ne sert que les cibles visibles ; à l'écriture, les cibles cachées
  restent liées.
- **Coût mesuré** (point douteux de la section 15) : sur l'épreuve chargée de 10 000 demandes, 2 000 structures
  sous les sites, 4 000 agents et 2 000 équipements (deux équipements par demande), la vérification d'un chemin
  (9b) coûte 150 à 200 ns, invisible à l'échelle d'une requête ; une page de 50 demandes coûte 13 à 89 ms selon
  la portée et les champs (médianes de 40 appels), contre 30 à 53 ms sans cloisonnement : `all` +2 à +12 ms,
  `{ level }` +9 à +18 ms, `descendants` +11 à +36 ms (`structure` est plus rapide : une seule ligne) ; l'essentiel
  de l'écart vient de 9d (deux cibles par ligne testées une à une) et du sous-arbre en `WITH RECURSIVE` ; agrégat
  et fiche +0,2 à +6 ms (détail dans la note « Étape 5 réalisée »
  de la conception).
- Tests : `api.CloisonnementALEssaiTest` (18 : chaque forme de portée en liste et en agrégat, fiche hors portée,
  personne sans fiche, ligne sans structure, rôle sans portée, enfant d'une composition, défaut de la relation
  directe, écritures et `set` hors portée, 9a sur sept paires de requêtes, cible déjà liée, 9b dont la recherche,
  9c dont `onNoApprover`, 9d), `moteur.VecteursPorteeTest` (tous les ensembles de `tests/vecteurs/portee.json`,
  les quatre formes, par `Cloisonnement.ensemble` et par la condition SQL sur un chemin d'un segment et un chemin
  joint, et les vecteurs d'appartenance par `Cloisonnement.couvre`), `modele.ChargeurModeleTest` ; l'épreuve est
  fabriquée sur cette cible en CI, où la famille `reference` compare listes, fiches et actions permises avec le
  moteur de référence.

## Expressions

L'évaluateur Java (`Evaluateur`) est le portage de `src/evaluation.js` : mêmes opérateurs, mêmes erreurs
(codes et messages), même contrôle d'ensemble avant évaluation. Il passe tous les vecteurs de
`tests/vecteurs/`. Deux différences tiennent à Java :

- les nombres sont des `BigDecimal` de bout en bout : aucun résultat ne dépend de l'arrondi binaire, et il
  n'y a pas de dépassement ; un quotient qui ne tombe pas juste est arrondi à 34 chiffres significatifs ;
- le contexte d'évaluation est typé (`Contexte` : données, paramètres, horloge, fuseau, utilisateur,
  registre des règles) ; un fuseau inconnu est refusé à sa lecture.

## Journal des modifications

`behaviors.history` d'une entité (capacité `changes/1` ; [`conception-journal-probant.md`](../conception-journal-probant.md)), portage de `src/execution/journal.js` ; comportement dans [`execution.md`](../execution.md).

- `defar.socle.moteur.Journal` écrit `defar_modification` (tables du système version 15) dans la transaction de l'écriture, y compris celle d'une reprise ou d'une réaction. Colonnes `contenants` (index GIN, pour lire un enregistrement avec ses lignes), `valeurs` et `contenu` en `jsonb`.
- L'export est inscrit après sa lecture, qui est une transaction en lecture seule, et avant que le fichier ne soit rendu.
- L'application n'a ni route ni requête qui modifie ou efface une entrée ; un administrateur de la base le peut, et le bon l'écrit.
- **À la mise à jour** (`JournalEnMigration`) : les noms d'attributs, d'entités, de compositions et de transitions et les codes renommés suivent ; les libellés, les rôles et les filtres d'un export restent tels que la personne les a vus. La mise à jour elle-même n'écrit rien au journal : le déplacement des enregistrements d'un état retiré est à l'historique (`migrated`), une valeur remplacée par `update.json` est au script de migration.
- Désactiver `history` garde la table et ses entrées, qui ne sont plus servies.
- **Refus d'accès** (J8) : chaque `403` d'une personne connectée écrit au journal technique une ligne `WARN` « Accès refusé à … », avec `utilisateur` et `code`, la méthode et le chemin sans clé métier, et la référence de la requête. Ni valeur reçue, ni ligne en base ; un `404` n'est pas inscrit.
- Tests : `JournalALEssaiTest`, `MigrationDuJournalTest`, constat `changes` des scénarios au rang 3 et famille `journal` au rang 4.

## Base de données

Le schéma se déduit du modèle (`SchemaSql`) : une table par entité, des colonnes typées, des clés
étrangères, des index d'unicité (partiels quand l'entité a la suppression logique), une table de liaison
par relation à plusieurs-plusieurs, et les tables du système (`defar_evenement`, `defar_approbation`,
`defar_notification`, `defar_echec`, `defar_fichier`, `defar_utilisateur`, `defar_donnee_initiale`,
`defar_minuteur`, `defar_appel`, `defar_tentative`, `defar_parametre`, `defar_parametre_journal`,
`defar_historique`, `defar_compteur`, `defar_reprise`, `defar_reprise_ligne`, `defar_courriel`,
`defar_remplacement`, `defar_modification`).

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

La base doit être créée en UTF-8, sur un PostgreSQL construit avec ICU (la collation de tri `defar_tri`
en dépend déjà). La recherche sans tenir compte de la casse (`q`, opérateur `in` sur des textes) ne dépend
pas de la locale de la base : elle passe par la collation ICU racine `pg_catalog."und-x-icu"`, que
PostgreSQL crée avec la grappe ; la vérification au démarrage refuse une base où elle manque.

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
  sous-ensemble, attribut inconnu, relation vers plusieurs enregistrements, règle « à implémenter » qui n'est
  pas un filtre.
- Exception : un filtre ou un tri de liste qui lit un **attribut calculé** (qui n'a pas de colonne) est
  évalué en mémoire, comme dans la référence : la liste filtrée en SQL par le reste (droits compris) est
  chargée, le filtre et le tri sont appliqués par l'évaluateur, puis la page est découpée. Ce repli est borné
  à 10 000 enregistrements candidats ; au-delà, la liste est refusée (`400`) et invite à filtrer davantage.

### Recherche simple (`q`)

Mêmes chemins que la référence (`lister`) : ceux de `search` du tableau de l'écran (`screen`), sinon
l'attribut d'affichage (**enregistré ou calculé**) et les attributs `text` enregistrés ; un chemin ne compte
que sur les lignes où l'utilisateur lit son premier membre ; un chemin qui s'arrête sur un enregistrement ou
un fichier n'est jamais parcouru.

- **En SQL** (`donnees.TexteCalcule`) : le texte de chaque chemin, `String(valeur ?? '')` de la référence,
  est écrit par la base. Attribut enregistré de texte (texte, adresse, téléphone, lien, énumération), entier
  (`CAST(… AS text)`), booléen (`'true'`, `'false'`) ou date (`to_char(…, 'YYYY-MM-DD')`) ; attribut calculé
  fait de `cat` de textes, nombres et booléens écrits dans l'expression et de variables (`var` sans valeur
  par défaut) : attributs de l'enregistrement, chemins de relations vers un enregistrement (jointures
  externes, sans filtre de droits, comme une vue), autres attributs calculés traduisibles ; un décimal
  seulement dans un `cat` (`trim_scale`, l'écriture sans exposant de `ecrireNombre`). Exemple : l'intitulé
  d'une demande de congé, `cat(agent.nomComplet, " du ", dateDebut, " au ", dateFin)`.
- **En mémoire** dès qu'un chemin ne se traduit pas (tout autre opérateur, calcul à implémenter, décimal hors
  d'un `cat`, date-heure, heure) : toute la recherche se fait alors sur les vues des candidats, comme le
  repli des filtres (10 000 au plus, puis `400` « filtre, tri ou recherche sur un attribut calculé… » ; un
  filtre sur des attributs enregistrés ramène la liste sous la borne). Les nombres y sont écrits comme
  `String(n)` en JavaScript (`12.5`, `1e+21`).
- **Casse** : « contient » après passage en minuscules des deux côtés, exactement `toLowerCase` de
  JavaScript (règles complètes d'Unicode, sans locale) : en SQL
  `strpos(lower((texte) COLLATE pg_catalog."und-x-icu"), lower((q) COLLATE pg_catalog."und-x-icu")) > 0`,
  en mémoire `toLowerCase(Locale.ROOT)`. Ainsi « ΟΔΟΣ » donne « οδος » (sigma final) et « İ » donne « i̇ »,
  ce que `lower()` d'une base en `C.UTF-8` (« οδοσ », « i ») ou en `C` (rien) ne donne pas. **Aucune
  normalisation** : les accents comptent (« ete » ne trouve pas « été »), une forme décomposée (NFD) ne
  trouve pas la forme composée (NFC), comme dans la référence ; `%`, `_` et `\` sont des caractères
  ordinaires (pas de `LIKE`). L'opérateur `in` d'un filtre sur deux textes suit la même règle.
- **Versions d'Unicode** : l'équivalence avec `toLowerCase` tient aux tables de casse de trois logiciels,
  celles d'ICU dans PostgreSQL (`und-x-icu`, version de la bibliothèque ICU liée au serveur, visible par
  `SELECT collversion FROM pg_collation WHERE collname = 'und-x-icu'`), celles du JDK (repli en mémoire) et
  celles de Node (référence). Elles ne diffèrent que pour les caractères ajoutés ou reclassés par une version
  d'Unicode plus récente que l'une des trois (éprouvé ici : PostgreSQL 16 avec l'ICU d'Ubuntu 24.04, JDK 21,
  Node 22, aucune différence sur les vecteurs). Une mise à jour d'ICU sur le serveur de base peut donc changer
  le résultat d'une recherche sur ces caractères rares ; PostgreSQL le signale par l'avertissement « collation
  version mismatch » (`ALTER COLLATION … REFRESH VERSION` une fois vérifié).
- **Caractère NUL** (U+0000, [`contrat-api.md`](../contrat-api.md), « Textes ») : PostgreSQL le refuse dans un
  texte, et aucun texte enregistré ne peut en contenir ; il n'est donc jamais lié en paramètre (ce qui donnait
  `500`). `q` qui en contient ne trouve rien (`200`, liste vide) ; un `filter` qui en contient (clé ou valeur)
  est refusé à sa lecture, comme un filtre illisible (`400`, « filter : le caractère U+0000 n'est pas
  admis ») ; un texte écrit (création, modification, validation à blanc) qui en contient est une
  erreur `format` (`422`) ; un nom ou un type de fichier déposé, `400`. Filet : une erreur `22021` de la base
  (texte avec NUL qu'aucun contrôle n'a arrêté) donne `400`, pas `500`. Dans les filtres que construit le socle
  lui-même (îlots, règles), une constante avec NUL est décidée sans la base (`==` faux, « contient » faux,
  ordre par son préfixe sous `COLLATE "C"`). La référence, en mémoire, ne contrôle rien de cela (`CaractereNulTest`).

## Agrégats

`GET …/aggregate` ([contrat, « Agrégat »](../contrat-api.md#agrégat)) est servi par `moteur/Agregation`,
portage de `src/execution/agregats.js` : même analyse des colonnes, mêmes messages, même ordre des refus
(`403` sans rôle sur l'entité avant toute lecture des paramètres, puis `400`, « lisible partout » `403`,
filtre `400`). Les chemins au-delà du premier membre sont contrôlés entité par entité par
`Moteur.suiteIllisible` (portage de `suiteIllisible` du moteur de référence), pour les agrégats comme pour
les filtres, tris et `fields` des listes (contrat, « Chemins à travers les relations »). Deux chemins de
calcul, au même résultat :

- **En SQL** quand ni les colonnes, ni le filtre, ni le tri ne lisent d'attribut calculé : une requête
  `GROUP BY` paramétrée (`Magasin.grouper`), construite depuis le modèle sur la condition de visibilité et
  le filtre traduit d'une liste (`Lecture.candidats`). Regroupement **par position** (`GROUP BY 1, 2`) ; une
  relation se groupe par `CAST(id AS text)`, son lien `{ id, _display }` est relu ensuite (le texte
  d'affichage peut être calculé) ; une granularité d'une date est `to_char(col, 'YYYY-MM')` (ou `'YYYY'`,
  `'YYYY-MM-DD'`), celle d'une date-heure `to_char(col AT TIME ZONE CAST(? AS text), …)` avec le fuseau de
  l'application en paramètre. Mesures : `COUNT(*)`, `COUNT(DISTINCT …)`, `COALESCE(SUM(…), 0)`,
  `ROUND(AVG(…), s + 2)`, `MIN`, `MAX`.
- **En mémoire** dès qu'un attribut calculé est cité (`sum:joursOuvres` de `conges`) : les vues des
  candidats retenus par la partie traduisible sont chargées (au plus 10 000, comme pour une liste, sinon
  `400`), puis regroupées et mesurées en `BigDecimal` (moyenne arrondie `HALF_UP`).

Dans les deux cas, le **tri et la limite** s'appliquent ensuite aux groupes, en Java, avec le comparateur
de la référence (collateur français au niveau primaire puis code, énumérations dans l'ordre de leur
déclaration, relations par `_display` puis identifiant, vides à la fin). C'est un écart assumé avec la
conception (`ORDER BY` et `LIMIT` en SQL) : les groupes sont peu nombreux, et le même comparateur garantit
le même ordre que la référence quelle que soit la collation de la base. `Meta` retire les composants
agrégés non calculables (`Agregation.calculable`), `OpenApi` décrit `…/aggregate` (`agreger.<n>`, schémas
`Agregat` et `ColonneDAgregat`). Tests : `VecteursAgregatsTest` rejoue `tests/vecteurs/agregats.json`
deux fois (SQL et mémoire forcée) sur PostgreSQL ; `AgregatsTest` couvre l'ordre des refus, « lisible
partout », la cohérence avec le total d'une liste, le repli en mémoire, le retrait de `/api/meta/app` et
OpenAPI.

## Délais par étape

`…/aggregate?source=steps` (capacité `stepDurations/1` ; [contrat](../contrat-api.md#délais-par-étape)). `modele/SourceDesEtapes`
décrit les membres d'une étape ; `Jointures` joint à la table de l'entité les étapes décidées de `defar_historique`
(`Historique.etapesDecidees`), si bien que les droits, la portée, les filtres et les regroupements restent ceux d'un
agrégat ordinaire, en une requête. Un filtre ou une mesure sur un attribut calculé passe en mémoire, comme sans source.
Aucune table du système ne change. Tests : `DelaisParEtapeTest` rejoue les actes et compare 76 lectures à celles de la
référence (`defar/suivi-achats/delais.json`, écrit par `outils/delais-de-reference.mjs`), refus compris.

## Export d'un tableau

`GET /api/screens/{module}/{écran}/export` (capacité `exports/1` ; [`conception-rapports.md`](../conception-rapports.md), R1 à R5) : même comportement et mêmes valeurs que la référence.

- `defar.socle.moteur.Exports` choisit le tableau dans l'écran filtré pour la session (`defar.socle.modele.Tableaux`), lit la liste (`Lecture.listerTout`) ou la synthèse (`Agregation`) et rend les valeurs canoniques ; `defar.socle.tableur.Classeur` écrit le classeur et le CSV avec `java.util.zip` et un écrivain XML en flux, sans POI.
- Toute la lecture se fait sur **une seule image des données** : transaction en lecture seule au niveau `REPEATABLE READ` (`Magasin.lectureSurUneImage`).
- Un filtre que la base ne sait pas exécuter seule (attribut calculé en mémoire) garde sa limite de 10 000 candidats et son refus `400`.
- Une ligne du journal technique par export : écran, format, personne, nombre de lignes et de colonnes, durée ; ni filtre ni valeur. Si l'entité est suivie, l'export s'inscrit aussi en base (« Journal des modifications »).
- Mesuré le 22 décembre 2026 : 19 002 lignes sur 6 colonnes en 2 s environ, classeur de 397 Ko.
- Tests : `VecteursTableauTest` (`tests/vecteurs/tableau.json`), `ExportsTest` (exports de `suivi-achats`, `conges` et `epreuve-cloisonnement` égaux à ceux de la référence, écrits par `outils/exports-de-reference.mjs`), `VecteursExportsTest`.

## Clés métier

`moteur/Cles` porte `src/cles.js` : une clé est `text`, `integer` ou `date`, comparée sous sa forme
canonique (`5`, `5.0` et `"5"` pour un entier ; `AAAA-MM-JJ` d'une date du calendrier). Elle sert à
l'identifiant déterministe des lignes chargées (`Chargement`), à la recherche par clé du chargement, à
`POST /api/essai/resoudre` et aux relations des charges utiles d'événements (`Evenements`) : la même
écriture désigne la même ligne que dans la référence.

## Parties « à implémenter »

Une partie « à implémenter » est une classe Java de l'application, derrière une interface du socle propre
à son usage, repérée par une annotation qui porte la référence de l'élément
(`reservations:rules.pasDeChevauchement`) :

```java
package defar.ilots.reservations;

@Ilot("reservations:rules.pasDeChevauchement")
public class PasDeChevauchement implements IlotValidation { … }
```

Interfaces : `IlotValidation`, `IlotCondition`, `IlotCalcul`, `IlotFiltre`, `IlotApprobateur` (usage
`approver`), `IlotReaction` (réaction à un événement, `ContexteReaction`) et `IlotApi` (API d'opération
`custom`, `ContexteApi`). Le socle recense les classes annotées du paquetage `defar.ilots` ; l'îlot lit les
données par `donnees()` (comptage, recherche) sans filtre de droits. Réactions et API reçoivent un
`DonneesEnEcriture` : création, modification, suppression et transition au nom du système, validées comme
toute écriture et faites dans la transaction de la partie.

**Contrôles qui lisent d'autres enregistrements.** Une partie appelée pendant la validation d'une écriture
(règle, contrainte, calcul qu'elles lisent) attend son tour avant sa première lecture par `donnees()` : un verrou
consultatif de transaction, un seul pour l'application, tenu jusqu'à la fin de l'écriture
(`Magasin.attendreSonTourDeControle`). Sans lui, deux écritures simultanées ne se voient pas et passent toutes les
deux : jusqu'au 28 décembre 2026, deux réservations du même créneau envoyées au même instant étaient acceptées
16 fois sur 30. Les écritures dont aucun contrôle ne lit d'autres enregistrements ne prennent pas ce verrou. Restent
hors de cette protection une donnée lue par un contrôle mais changée par une écriture qui n'en déclenche aucun (un
jour férié ajouté au même instant), une lecture par une relation de l'enregistrement, et la condition d'une
transition, jugée avant l'écriture. Une reprise de données dont les contrôles lisent d'autres enregistrements fait
attendre les autres jusqu'à la fin du lot. Test : `ControlesSimultanesTest`.

**Mesures des règles** (`measure`, capacité `expressions/2` ; [`expressions.md`](../expressions.md), « Mesurer d'autres
enregistrements »). `defar.socle.moteur.Mesures` donne à l'évaluateur les enregistrements d'un objet : la base écarte ce
qu'elle sait juger de la condition (`self` y est une valeur liée), l'évaluateur rejuge le reste en mémoire. Un nombre dont
toute la condition se traduit est compté en base. Une mesure d'un contrôle attend le même tour que ci-dessus.
**Limite** : une somme, une liste, une plus petite ou plus grande valeur lisent en mémoire les enregistrements retenus ;
sans condition qui les réduise, le coût croît avec la table. Tests : `VecteursMesuresTest`, `MesuresALEssaiTest`.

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

## Fabriquer une application

```sh
node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue \
     [--sortie build/gestion-salles] [--essai] [--packaging jar|war] [--migrations <dossier>] [--renommages <fichier>] \
     [--construire] [--image] [--image-base <image>] [--image-nom <nom:étiquette>] [--demarrer] [--port <n>]
```

`--image` construit aussi l'image OCI de l'application, en archive, sans démon Docker (voir « Déployer »).

`cible.js` exporte le contrat de cible de [`docs/fabrication.md`](../fabrication.md) : `nom`, `ilots`
(dossier `spring-react`, extension `java`), `contratIlot(usage)`, `assembler`, `construire` (`mvn package`)
et `demarrer` (rend `{ url, journal, arreter }`). L'assemblage :

1. valide et résout le projet, installe le socle dans le dépôt Maven local s'il a changé ;
2. réécrit le dossier de sortie (sauf `migrations/` et `target/`) depuis `gabarit/` : `pom.xml`, classe de
   lancement dans le paquetage `target.options.basePackage` (par défaut `defar.applications.<nom>`),
   `application.properties`, `application-essai.properties`, `Dockerfile`, `compose.yaml`, `integration.env`,
   `README.md`, et le royaume Keycloak de l'essai d'intégration (`keycloak/<application>.json`) ;
3. range `src/main/resources/defar/modele.json` et `essai.json` avec `--essai` seulement (le document
   OpenAPI n'est pas joint : le socle le produit depuis le modèle, `GET /api/openapi.json`), et les ressources
   sous `src/main/resources/defar/ressources/` (les fichiers d'essai avec `--essai` seulement) ;
4. copie les îlots Java des modules (`<module>/implementations/spring-react/*.java`) selon leur paquetage,
   qui doit être sous `defar.ilots` ;
5. joint l'interface web construite (`clients/web/dist`) dans `static/` : elle est servie à la racine, et
   tout chemin sans extension hors de `/api/` rend `index.html`, un fichier absent répond `404`, sauf
   `/favicon.ico` qui répond `204` sans contenu quand l'interface n'a pas d'icône (`docs/contrat-api.md`,
   « Authentification » ; `ControleurApi.icone`, sans authentification en production) ;
6. écrit la migration de la version (« Migrations », renommages tracés compris) et `fabrication.json` (version
   du socle, îlots, migration écrite, décisions en attente de tout l'historique, renommages, remarques « À SAVOIR »).

Conditionnement : `jar` exécutable par défaut ; `war` par `target.options.packaging` ou `--packaging war`
(Tomcat fourni, `SpringBootServletInitializer` ; le `war` reste exécutable par `java -jar`).

## Correspondance modèle → base

Rappel de la section « Base de données », vue par le schéma (`donnees.Schema`, construit depuis le modèle
et rendu en SQL par `SchemaSql`) :

| Élément du modèle | Objet de la base |
|---|---|
| entité `module:Entite` | table `module_entite`, clé `id uuid`, colonnes `_ordre` (séquence `defar_ordre`) et `_version` ; `_cree_par`, `_cree_le`, `_modifie_par`, `_modifie_le` avec l'audit ; `_supprime` avec la suppression logique |
| attribut stocké | colonne `snake_case` typée, toujours facultative pour la base (l'obligation est contrôlée par le moteur, avec les messages du modèle) |
| énumération | `text` + contrainte `CHECK` sur les codes |
| `unique` | index unique (partiel `WHERE NOT _supprime` en suppression logique) |
| relation vers un enregistrement, fichier, image | `<nom>_id uuid` + clé étrangère vérifiée au `COMMIT` (vers `defar_fichier` pour un fichier) |
| relation à plusieurs-plusieurs | table de liaison `<table>__<relation>` (`source_id`, supprimée avec la source ; `cible_id` ; `rang`) |
| attribut calculé | aucune colonne |
| langue de l'application | collation `defar_tri` (ICU, tri des textes) |

Cette convention fait foi pour toute cible qui range ses données dans PostgreSQL (`dotnet-react` produit le
même script, octet pour octet, sur les trois applications de référence) :

- **Noms.** Un nom du modèle devient un identifiant ainsi : un tiret bas entre une minuscule ou un chiffre et
  la majuscule qui la suit, tout en minuscules, puis tout caractère hors de `[a-z0-9_]` remplacé par un tiret
  bas (`nomComplet` → `nom_complet`, `rh-socle` → `rh_socle`, lien caché `_DemandeAchat_lignes` →
  `_demande_achat_lignes_id`). Table d'une entité : `<module>_<entité>`. Un identifiant de plus de 63
  caractères est coupé à 54 et terminé par `_` et l'empreinte CRC-32 (IEEE) du nom complet, en 8 chiffres
  hexadécimaux minuscules. Tous les identifiants sont écrits entre guillemets. Deux membres (ou deux tables)
  que la convention confond sont une erreur du modèle.
- **Contraintes et index** : `<préfixe>_<table>_<colonne>`, préfixes `ck` (codes d'une énumération), `ux`
  (unicité), `ix` (index), `fk` (clé étrangère). Chaque table d'entité a un index sur `_ordre`, sur chaque
  colonne de relation et sur chaque colonne de fichier ; une table de liaison a pour clé (`source_id`,
  `cible_id`), un index sur `cible_id`, une clé étrangère `ON DELETE CASCADE` vers la source. Toutes les clés
  étrangères sont `DEFERRABLE INITIALLY DEFERRED`. Pas d'unicité sur une relation un-à-un.
- **Colonnes techniques**, dans cet ordre : `id uuid PRIMARY KEY`, `_ordre bigint NOT NULL DEFAULT
  nextval('defar_ordre')`, `_version integer NOT NULL DEFAULT 1`, puis `_supprime boolean NOT NULL DEFAULT
  false` (suppression logique), puis `_cree_par text`, `_cree_le timestamptz`, `_modifie_par text`,
  `_modifie_le timestamptz` (audit) ; ensuite les membres stockés, dans l'ordre du modèle.
- **Collation** : `CREATE COLLATION "defar_tri" (provider = icu, locale = '<langue>-u-ks-level1',
  deterministic = false)`, `<langue>` étant `app.locale.language`.
- **Tables du système** (créées avant celles des entités ; `rang bigint NOT NULL DEFAULT
  nextval('defar_ordre')` sauf pour les fichiers ; colonnes obligatoires marquées *) :

  | Table | Colonnes | Index |
  |---|---|---|
  | `defar_fichier` | `id`, `nom`*, `type_contenu`*, `taille`* `bigint`, `contenu` `bytea`, `depose_par`, `depose_le`* `timestamptz` | — |
  | `defar_evenement` | `id`, `rang`, `evenement`*, `version`* `integer`, `entite`, `enregistrement` (texte), `charge`* `json`, `emis_le`*, `livre` `boolean NOT NULL DEFAULT false` | `ix_defar_evenement_en_attente` sur `rang` `WHERE NOT "livre"` |
  | `defar_approbation` | `id`, `rang`, `entite`*, `enregistrement`* `uuid`, `workflow`*, `transition`*, `circuit`*, `statut`*, `ouverte_par`, `ouverte_le`*, `close_par`, `close_le`, `etapes`* `jsonb` | `enregistrement`, `statut` |
  | `defar_notification` | `id`, `rang`, `destinataire`*, `modele`*, `libelle`, `canaux`* `jsonb`, `sujet`, `corps`, `entite`, `enregistrement` (texte), `ecran`, `emise_le`*, `lue` `boolean NOT NULL DEFAULT false` | `destinataire` |
  | `defar_echec` | `id`, `rang`, `abonnement`*, `evenement`*, `evenement_id`* `uuid`, `survenu_le`*, `code`*, `message`, `erreurs`* `json`, `rejeu_demande_le`, `rejoue_le` | — |
  | `defar_utilisateur` | `login` (clé primaire), `libelle`, `roles`* `jsonb`, `premiere_connexion`*, `derniere_connexion`* | — |
  | `defar_donnee_initiale` | `entite`*, `identite`* (clé primaire à deux colonnes), `enregistrement`* `uuid`, `version`*, `installee_le`*, `creee`* `boolean` | — |

  Les colonnes sans type indiqué sont `text`, les dates `timestamptz`. `defar_utilisateur` (annuaire de la
  production, voir « Sécurité ») n'a ni `id` ni `rang` : sa clé est l'identifiant de connexion. Elle est
  apparue avec la **version 2 des tables du système** (7 décembre 2026) ; `dotnet-react` tient encore son
  annuaire en mémoire et ne la crée pas. `defar_donnee_initiale` (données de référence installées en
  production, voir « Migrations ») est apparue avec la **version 3** (7 décembre 2026), pas encore dans
  `dotnet-react` non plus : jusqu'à ce qu'il s'aligne, les deux scripts diffèrent de ces deux tables (et de la
  ligne d'en-tête « Tables du système » des migrations).
- **Ordre des instructions** : séquence, collation, tables (système puis entités dans l'ordre du modèle, la
  table de liaison d'une relation avant celle de son entité), index, clés étrangères.

## Migrations

La base de production est menée par **Flyway** (`classpath:db/migration`). Les migrations ne sont pas
écrites à la main : elles se déduisent des modèles résolus successifs.

- **Première version** : `V1__initiale.sql`, le schéma complet du modèle.
- **Version suivante** : comparaison du modèle résolu de la dernière migration (`V<n>.modele.json`, gardé
  dans l'historique) et du modèle courant ; `V<n+1>__version_<x_y_z>.sql` n'est écrite que si le schéma
  change, ou qu'une entité qui a des données devient cloisonnée (ou change de chemin de cloisonnement) : la
  migration, alors sans instruction, garde la remarque et son décompte dans l'historique. Ce qui se fait sans perte est **appliqué** ; ce qui pourrait perdre ou fausser des données reste
  **en commentaire** `-- À DÉCIDER : …`, avec le SQL proposé (tableau ci-dessous). Ce qui ne change pas la
  base mais mérite d'être su est écrit en `-- À SAVOIR : …`, avec les requêtes utiles.
- L'historique vit dans `<sortie>/migrations` (ou `--migrations <dossier>`, à garder sous gestion de
  versions avec le projet) et est copié dans l'application à chaque assemblage. La fabrication
  (`fabrication.json`, sortie de `fabriquer.js`) liste les décisions en attente de **tout** l'historique,
  préfixées par le fichier (`V3__version_0_3_0.sql : la colonne …`), les renommages appliqués et les
  remarques « À SAVOIR ».

**Décisions de l'analyste.** Si le projet a une mise à jour préparée (`npm run mettre-a-jour`, `releases/<version>/`) et
que l'historique sert bien sa version de départ, ses réponses sont traduites (`defar.socle.migrations.Decisions`) : la
migration les écrit en `-- DÉCIDÉ : …`, suivies de leurs instructions, au lieu d'attendre.

| Réponse | Migration |
|---|---|
| garder, supprimer (champ, entité) | rien, ou `DROP COLUMN` et `DROP TABLE` |
| une même valeur | `UPDATE … WHERE … IS NULL` |
| remplacer ou vider une valeur de liste | contrainte levée, `UPDATE`, contrainte refaite |
| déplacer les enregistrements d'un état retiré | entrée `migrated` à l'historique, circuit ouvert clos (`closedBy: "update"`), puis l'état ; le circuit du nouvel état s'ouvre au démarrage |
| finir comme prévu | le circuit ouvert retient la version dont il suit la définition (`defar_approbation.definition`) |
| recommencer | circuit ouvert clos (`closedBy: "update"`) ; celui de la nouvelle version s'ouvre au démarrage, avec le même auteur |
| convertir | contrôle, puis `ALTER COLUMN … TYPE … USING` ; une seule valeur qui ne se convertit pas arrête tout |
| doublons corrigés avant | contrôle, puis index unique |
| suppression logique retirée | `DELETE` des enregistrements supprimés ou rien, puis `DROP COLUMN` |
| structure d'une entité cloisonnée | `UPDATE` par le chemin choisi, ou par le code de la structure |

Ce qui est confié à un développeur reste « À DÉCIDER », comme un circuit modifié sans réponse et comme toute question
que la comparaison des schémas pose sans qu'une réponse la couvre. Tant que la version n'est pas en service, sa migration est
refaite si le modèle ou les réponses changent (`V<n>.livraison.json` garde de quoi le savoir) ; une migration complétée à
la main n'est jamais effacée, la fabrication s'arrête et le dit. Tests : `MigrationDecideeTest`, et la seconde partie de
`outils/renommages-bout-en-bout.mjs`.

### Cas d'évolution

Chaque cas est éprouvé sur PostgreSQL, base en version N avec des données puis migrée en N+1, et suivi de
la vérification de la base (`MigrationTest`, un test par ligne) ; `DemarrageApresMigrationTest` enchaîne
trois versions d'une vraie application démarrée (Spring, Flyway, vérification, données de référence).

| L'analyste… | La migration | Après |
|---|---|---|
| ajoute une entité | `CREATE TABLE`, index, clés étrangères (après toutes les tables) | données des autres tables intactes |
| ajoute un attribut facultatif | `ADD COLUMN` (toujours facultative pour la base) | enregistrements existants sans valeur |
| rend un attribut obligatoire, ou en ajoute un obligatoire | rien sur la base ; « À SAVOIR » avec le nombre d'enregistrements sans valeur (`SELECT count(*) … IS NULL`) et, s'il y a une valeur par défaut, l'`UPDATE` facultatif | conforme à [`execution.md`](../execution.md), « Validation », « Moment » : les existants gardent leur valeur vide, le moteur n'exige la valeur qu'à la création et quand l'attribut est modifié. Pour un état de workflow, la remarque rappelle qu'un enregistrement sans état ne peut suivre aucune transition |
| étend une énumération | contrainte `ck_` refaite avec les nouveaux codes | valeurs gardées |
| réduit une énumération | **À DÉCIDER** : nouvelle contrainte, et la reprise proposée (`UPDATE … WHERE … IN (codes retirés)`, requête de décompte) | tant que ce n'est pas tranché, la vérification voit les codes en désaccord et refuse de démarrer |
| ajoute une relation | colonne `<nom>_id`, index, clé étrangère (table de liaison pour une plusieurs-plusieurs) | existants sans valeur |
| ajoute une liste de référence (`referenceList`, jeu de données) | `CREATE TABLE` | les lignes s'installent au démarrage suivant (« Données de référence ») |
| cloisonne une entité qui a déjà des données (`behaviors.dataScope` ajouté), ou change son chemin de cloisonnement | rien sur la base (une relation nouvelle s'ajoute comme toute colonne) ; la migration est écrite même quand le schéma ne change pas (relation déjà présente : un fichier sans instruction, que Flyway applique, garde la remarque et ses requêtes dans l'historique) ; « À SAVOIR » avec le décompte des enregistrements sans structure au bout du chemin (`SELECT count(*) … LEFT JOIN … IS NULL`, vivants seulement) et, pour une relation directe portée par l'entité, un `UPDATE` à adapter (structure désignée par sa clé) | [`conception-cloisonnement.md`](../conception-cloisonnement.md), section 11 : un enregistrement sans structure n'est vu que des rôles de portée `all` ; la reprise des structures relève du chantier 8 |
| ajoute ou modifie des lignes de référence | rien ; « À SAVOIR » | une ligne ajoutée s'installe au démarrage ; une ligne modifiée ou retirée du modèle ne change pas dans une base en service |
| rend un attribut unique (colonne qui existait), ou retire le filtre des vivants d'un index unique (suppression logique retirée) | **À DÉCIDER** : l'index unique est refusé dès que deux enregistrements portent la même valeur, comme un code retiré. En commentaire : le retrait de l'index remplacé (même nom, `DROP INDEX IF EXISTS` : l'index partiel part avec la colonne `_supprime` si la décision de la suppression logique la supprime) s'il y en a un, une garde `DO $defar$ … RAISE EXCEPTION` qui donne la requête des doublons, puis `CREATE UNIQUE INDEX` (partiel `WHERE NOT _supprime` en suppression logique) ; la requête des doublons en dernière ligne | rien n'est posé d'office. Trancher : corriger les doublons, décommenter le retrait de l'index remplacé, la garde et l'index ; la migration s'applique que la colonne `_supprime` soit supprimée ou gardée. Si des doublons restent, la garde arrête la migration, Flyway l'annule entière et le message donne la requête des doublons ; on corrige les données, on redémarre. Tant que l'index manque, la vérification refuse de démarrer |
| ajoute un attribut unique, ou restreint aux vivants un index unique sans filtre (suppression logique activée) | `CREATE UNIQUE INDEX` d'office : une colonne nouvelle est vide, un index restreint ne refuse rien | appliqué |
| active la suppression logique | `ADD COLUMN _supprime boolean NOT NULL DEFAULT false`, index uniques refaits en partiels | existants vivants |
| retire la suppression logique | **À DÉCIDER** : `DELETE … WHERE _supprime` puis `DROP COLUMN` (encadré de `SET CONSTRAINTS ALL IMMEDIATE` et `ALL DEFERRED`, voir sous le tableau), ou `DROP COLUMN` pour les rendre visibles | tant qu'il reste des supprimés et que la colonne est là, la vérification refuse de démarrer : un supprimé ne redevient jamais visible sans décision |
| renomme une entité ou un attribut **dans l'outillage** (studio, assistant) | `ALTER TABLE … RENAME TO` / `RENAME COLUMN`, index et contraintes renommés, colonne `entite` des tables du système mise à jour (voir « Renommages ») | données gardées sous le nouveau nom |
| renomme un code d'une liste ou un état **dans l'outillage** (genre `code`) | contrainte des codes levée, `UPDATE` de chaque colonne qui porte la liste, contrainte refaite ; valeurs des paramètres et de leur journal, états et `valeurs` de l'historique (voir « Codes, états et cycles de vie renommés ») | données gardées sous le nouveau code |
| renomme sans trace (fichiers édités à la main) | comme une suppression plus un ajout : **À DÉCIDER**, avec l'indice « si « X » la remplace (renommage non tracé) » et le SQL de la reprise (`UPDATE … SET nouvelle = ancienne` puis `DROP COLUMN` de l'ancienne, encadré comme ci-dessous, ou `DROP TABLE` de la nouvelle et `RENAME` de l'ancienne) | rien n'est perdu tant que ce n'est pas tranché : l'ancienne colonne ou table reste |
| retire un attribut | **À DÉCIDER** : `DROP COLUMN` proposé ; la clé étrangère d'une relation retirée est supprimée d'office | valeurs gardées ; une fois tranchée (« gardée »), « colonne en trop » n'est qu'un avertissement |
| retire une entité | **À DÉCIDER** : `DROP TABLE` proposé ; ses clés étrangères sont supprimées d'office (elle ne retient plus ce qu'elle désignait) | données gardées ; « table en trop » est un avertissement |
| change un type | **À DÉCIDER** : `ALTER COLUMN … TYPE … USING …` | tant que ce n'est pas tranché, la vérification voit le type en désaccord et refuse de démarrer |
| change la cible d'une relation, la langue | **À DÉCIDER** | idem |

Une proposition qui écrit des données (`DELETE`, `UPDATE`) puis change la structure de la même table encadre
l'`ALTER TABLE` de `SET CONSTRAINTS ALL IMMEDIATE` et `SET CONSTRAINTS ALL DEFERRED` : les clés étrangères sont
vérifiées en fin de transaction, et PostgreSQL refuse un `ALTER TABLE` tant que des vérifications attendent sur
la table (« cannot ALTER TABLE … because it has pending trigger events »). Chaque proposition, décommentée, et
toutes ensemble, s'appliquent dans la transaction de la migration (`MigrationTest`, migrations tranchées entières).

### Décider

Une migration qui garde une marque `-- À DÉCIDER :` n'est **pas appliquée** : avant chaque migration, le
socle (callback Flyway `DecisionsEnAttente`) relit le script, et s'il y reste une marque (forme Unicode NFC
ou NFD, blancs de `\s` en JavaScript : `-- À DÉCIDER :` avec une espace insécable ou fine insécable avant le
deux-points est une marque ; même expression que `decisionsEnAttente` de `cible.js`), arrête le démarrage : « La migration « V3__version_0_3_0.sql » n'est pas tranchée : 2 décision(s)
« À DÉCIDER » en attente (…). Elle n'est pas appliquée : remplacez chaque marque par l'instruction retenue,
décommentée, ou par « -- DÉCIDÉ : … », puis relivrez l'application. » Sans ce refus, Flyway appliquerait une
migration sans effet et figerait sa somme de contrôle.

Trancher, c'est éditer la migration dans l'historique avant de la livrer : décommenter l'instruction
retenue (ou écrire la reprise), ou remplacer la marque par `-- DÉCIDÉ (garder la colonne) : …`. La
fabrication relit l'historique et ne liste plus que ce qui reste. Une migration déjà appliquée ne se modifie
plus (somme de contrôle) : une décision oubliée se rattrape par une migration de plus, écrite à la main
(`V4__decision_places.sql`), ce que rappelle le message de la vérification.

La fabrication signale les décisions en attente (« ⚠ n décision(s) « À DÉCIDER » en attente… ») mais sort
avec `0` et construit l'application, qui refusera de démarrer en production. `fabriquer.js --strict` sort
avec `3` sans rien construire tant qu'il en reste : c'est l'option d'une chaîne de livraison.

### Renommages

Le renommage est une opération tracée de l'outillage ([`edition.md`](../edition.md)) ; le modèle résolu
(`defar-modele/1`) décrit un état et n'en dit rien. La fabrication lit la trace dans `renames.json`, à la racine
du projet et versionné avec lui (`src/fabrication/renommages.js`) : les renommages d'entités, de membres, de
paramètres, de documents, de reprises, de codes et de noms des cycles de vie (rôles et règles ne touchent pas la base), dans l'ordre où ils ont été faits. Les
propositions acceptées avant l'existence de ce fichier (`<projet>/.defar/propositions/*.json`) sont encore lues,
avant lui ; le `renames.json` de chaque module du catalogue utilisé, après lui. `--renommages <fichier>` y ajoute une trace écrite à part, dans ce format :

```json
{ "format": "defar-renommages/1", "renommages": [
  { "genre": "entite", "module": "reservations", "ancien": "TypeSalle", "nouveau": "CategorieSalle" },
  { "genre": "membre", "module": "reservations", "entite": "Salle", "ancien": "capacite", "nouveau": "places" } ] }
```

Le socle rejoue la trace sur le modèle de la version précédente. Un renommage n'est appliqué que s'il est
sans ambiguïté : l'ancien nom existe dans l'ancien modèle et plus dans le nouveau, le nouveau nom existe
dans le nouveau et pas dans l'ancien ; sinon il est écarté et le dit (« renommage tracé du membre « X » en
« Y » écarté : « Y » existait déjà »), et le cas retombe sur « À DÉCIDER ». Le lien caché d'une composition
(`_Entite_relation`) et la table de liaison d'une plusieurs-plusieurs suivent. Sont renommés : la table, la
colonne, l'index de clé primaire, les index `ux_`/`ix_` et les contraintes `fk_`/`ck_` qui suivent la
convention ; la colonne `entite` des tables du système (`defar_approbation`, `defar_evenement`,
`defar_notification`, `defar_donnee_initiale`, `defar_historique`…) est mise à jour, puis les clés de `valeurs`
de l'historique des actes pour les membres renommés (une instruction par entité, sous sa référence nouvelle :
sans elle, `GET …/_history` omettrait la valeur d'un membre devenu inconnu). La trace appliquée est gardée à côté
de la migration (`V<n>.renommages.json`).

**Trace consommée** : chaque migration écrite garde à côté d'elle (`V<n>.renommages.json`) toute la trace
connue quand elle l'a été ; son modèle (`V<n>.modele.json`) porte déjà ces renommages. Une fabrication
suivante ne rejoue que les lignes que ces traces ne contiennent pas (même genre, module, entité, ancien et
nouveau nom ; `renommagesNonConsommes` de `cible.js`). Les lignes se comptent : un renommage refait à
l'identique après que son ancien nom a été repris est une ligne de plus, donc rejouée. Sans cela, la trace entière, relue dans les
propositions à chaque fabrication, était rejouée à chaque version : `remarque` renommé `note` en V3, puis
`note` retiré et un nouveau `remarque` ajouté en V4, puis ce `remarque` retiré et un `note` sans rapport
ajouté en V5 donnait en V5 un `RENAME COLUMN "remarque" TO "note"` (les valeurs de l'un versées dans l'autre
sans décision). Désormais V5 garde « À DÉCIDER ». Conséquences :

- `renames.json` se versionne avec le projet : une autre machine, ou la CI, fabrique les mêmes migrations depuis
  un simple clone. Seuls les renommages faits avant ce fichier restent dans `.defar/propositions/`, que Git
  ignore : tant qu'une migration ne les a pas consommés, fabriquer sur le poste qui les a, ou les passer par
  `--renommages`. Sans trace, un renommage retombe sur « À DÉCIDER » : rien n'est perdu, mais il faut trancher à la main.
- L'historique des migrations (`<sortie>/migrations`, ou `--migrations`) se versionne lui aussi, avec ses
  `V<n>.modele.json`, `V<n>.renommages.json` et `V<n>.livraison.json`.

### Codes, états et cycles de vie renommés

Un code est une valeur : il est écrit dans les enregistrements. Un renommage tracé du genre `code`
(`{ "genre": "code", "module": …, "enumeration": …, "ancien": …, "nouveau": … }`) reprend donc les valeurs, partout où
la base porte cette liste et nulle part ailleurs (`CodesEnMigration`) : les colonnes des attributs de cette liste, les
valeurs en service des paramètres de cette liste et leur journal, les états de départ et d'arrivée de l'historique
d'une entité dont l'attribut d'état porte la liste, et les `valeurs` exigées gardées avec un acte. Un texte libre égal
au code ne change pas. Les libellés figés à l'acte restent ceux d'alors. Un attribut qui change de liste entre les deux
versions n'est pas suivi : ses codes retirés restent « À DÉCIDER ».

Les **transitions**, **circuits** et **étapes nommées** renommés (genres `transition`, `circuit`, `etape`, avec `entite`,
et `circuit` pour une étape) suivent de même dans `defar_approbation` et `defar_historique`, pour la seule entité
concernée (`CycleRenomme`). Une demande en cours retrouve ainsi sa définition et finit sous les nouveaux noms ; sans la
trace, l'application refuserait de démarrer (« Demandes en cours et mise à jour »). La personne, la date, l'issue et les
libellés d'alors restent.

Une **fonctionnalité** renommée (genre `fonctionnalite`) change l'identifiant de son cycle de vie, qui contient son nom et
que chaque circuit garde (`defar_approbation.workflow`) : sans ce suivi, un circuit rouvert après la mise à jour
recommencerait à compter ses tours. L'identifiant de ses minuteurs suit de même (`defar_minuteur`, `defar_echec`) : une
échéance passée pendant l'arrêt n'est pas perdue. Une fonctionnalité sans cycle de vie ni minuteur ne touche pas la base.

« À SAVOIR » : un événement ou un appel sortant encore en attente au moment de la mise à jour garde l'ancien code dans
son contenu, figé à l'émission. La migration ne le réécrit pas ; elle donne les requêtes qui les comptent. Il vaut
mieux laisser les files se vider avant d'arrêter la version précédente.

### Paramètres applicatifs

Les valeurs en service vivent dans `defar_parametre` : la base ne change pas de forme quand les paramètres
changent, mais une valeur peut changer de sens. Rien n'y demande de décision (`ParametresEnMigration`,
décision 9 de [`conception-parametres.md`](../conception-parametres.md)) :

- **renommage tracé** (genre `parametre` de la trace : `{ "genre": "parametre", "module": …, "ancien": …,
  "nouveau": … }`, mêmes règles d'ambiguïté que les entités ; recueillie dans les propositions comme les autres genres depuis
  l'étape 6 du chantier, ou passée par `--renommages`) : `UPDATE` de la clé dans `defar_parametre` et
  `defar_parametre_journal`, écrit tel quel ; la valeur et son journal suivent. Une ligne laissée sous le nom
  d'arrivée par un paramètre retiré d'une version antérieure est effacée juste avant (sans quoi la clé
  primaire refuserait le renommage) ; son journal reste. Sans trace, c'est un retrait et un ajout : la valeur
  reste dans la base, ignorée, et le paramètre renommé part de son défaut ;
- **définition resserrée** (borne ajoutée ou resserrée, code retiré de l'énumération, type changé autrement
  que d'entier en nombre ou entre décimal et montant) : la valeur en service qui ne convient plus revient au
  défaut — ligne du journal d'abord (auteur vide : « Système », avant la valeur, après le nouveau défaut),
  puis valeur vidée, `est_defaut` posé, version incrémentée — et c'est annoncé « À SAVOIR » ; deux
  instructions écrites telles quelles, sans effet sur une valeur qui convient ;
- **défaut changé**, **paramètre retiré** : « À SAVOIR » seulement (la ligne d'un paramètre retiré reste) ;
- **paramètre ajouté** (ni dans la version précédente, ni arrivée d'un renommage) : une valeur laissée sous ce
  nom par un paramètre retiré plus tôt, de définition inconnue, revient au défaut comme une valeur devenue
  invalide (journal « Système », deux instructions, sans condition sur la valeur) et c'est annoncé « À
  SAVOIR » : par B → A → C, une vieille valeur ne reparaît pas sous une autre définition (décision 9).

### Documents renommés

Un document figé par `produce` garde dans `defar_fichier` le nom du document qui l'a produit
(`produit_document`, tables du système en version 7 ou plus). Un renommage tracé du genre `document`
(`{ "genre": "document", "module": …, "ancien": …, "nouveau": … }`, recueilli dans les propositions depuis
l'étape 7 du chantier des documents, ou passé par `--renommages`) l'emporte : `UPDATE "defar_fichier" SET
"produit_document" = '<nouveau>' WHERE "produit_document" = '<ancien>'`, écrit tel quel dans la section
« Documents renommés » de la migration et compté parmi les instructions automatiques. Mêmes règles
d'ambiguïté que les paramètres (`Correspondance.renommesSansAmbiguite`) : un renommage dont l'ancien nom
existe encore, ou dont le nouveau existait déjà, est écarté et le dit ; sans trace, la marque reste sous
l'ancien nom, et c'est le cas d'essai `sansTraceLaMarqueResteEtUnRenommageAmbiguEstEcarte`. Une base dont les tables du système sont plus anciennes que la version 7
n'a pas de documents figés : rien n'est écrit. Tests : `MigrationDesDocumentsTest`.

### Données de référence

Les jeux de données du modèle (`seed`, listes de référence) sont installés en production **au démarrage**,
une fois par ligne, après Flyway et la vérification : sous un verrou consultatif (plusieurs instances), le
socle installe les lignes que `defar_donnee_initiale` ne connaît pas encore et y note chaque ligne (entité,
identité stable `cle:<clé métier>`, `ref:<nom>` ou `rang:<n>`, enregistrement, version du modèle, créée ou
déjà présente). Une ligne déjà dans la base (même identifiant ou même clé métier) n'est pas doublée ; une
ligne modifiée ou supprimée ensuite par l'exploitation n'est jamais rétablie, même après le renommage de son
entité. `defar.donnees-de-reference.installer=false` coupe l'installation ; le profil essai a son propre jeu.

### Version servie

Chaque migration écrite par la fabrication inscrit dans `defar_version` l'application, la version et l'empreinte du
modèle résolu (la même que garde `releases/<version>/release.json`), dans sa propre transaction. Une version nouvelle a
toujours son étape, même si aucune table ne change. Refabriquer la même version sans changer de table n'en écrit pas :
l'empreinte inscrite reste alors celle du modèle qui a écrit la dernière étape.

Au démarrage, l'application refuse une base qui est celle d'une autre application, ou que ses migrations ont laissée à
une autre version que la sienne (`base-inattendue`). Une base en avance reste jugée par sa conformité (« Revenir en
arrière »). Une base plus ancienne que la version 11 des tables du système reçoit la table à sa prochaine migration.

### Réglages de la base et listes longues

Chaque connexion règle deux paramètres de PostgreSQL (`spring.datasource.hikari.connection-init-sql`) : les requêtes sont
planifiées avec leurs valeurs, et une lecture dispersée est comptée comme sur un disque sans plateau. Une page de liste se
cherche en deux temps, les identifiants puis le contenu, et les liens et circuits de ses lignes sont lus ensemble : le nombre
de requêtes ne dépend pas de la taille de la page. Cible, seuils, mesures et banc : [`../tenue-en-charge.md`](../tenue-en-charge.md).

### Tables du système et outil

- **Tables du système** : elles ont une version (`Schema.VERSION_SYSTEME`, **16** depuis le 2 janvier 2027 :
  colonnes `rejeu_demande_le` et `rejoue_le` de `defar_echec`, voir « Actions métier » ; 15 : table `defar_modification`,
  voir « Journal des modifications » ; 14 depuis le 22 décembre 2026 : table `defar_remplacement`, voir « Remplacement d'un approbateur absent » ; 13 le même jour : colonne `definition` de `defar_approbation`, voir « Demandes en cours et mise à jour » ; 12 le même jour : table
  `defar_courriel` de la file des courriels, voir « Courriels » ; 11 le même jour : table `defar_version`, voir
  « Version servie » ; 10 le même jour : index de la
  [tenue en charge](../tenue-en-charge.md), aucune colonne ; 9 depuis le 17 décembre 2026 : tables `defar_reprise` et
  `defar_reprise_ligne`, colonne `auteur_declare` de `defar_approbation` ; 8 depuis le 15 décembre 2026 :
  table `defar_compteur` des références séquentielles, créée pour toute application ; 7 depuis le 15 décembre 2026 :
  colonnes `produit_document`, `produit_enregistrement`, `produit_sha256`, `produit_code` (facultatives, index
  sur le code) et `specimen` (`boolean NOT NULL DEFAULT false`) de `defar_fichier`, ajoutées d'office par
  `ALTER TABLE … ADD COLUMN` à une base plus ancienne, un fichier existant n'étant pas produit, et marqué spécimen
  par la même migration s'il est déjà la valeur d'un attribut `renderOnly` ;
  6 depuis le 14 décembre 2026 : table `defar_historique` de l'historique des actes du cycle de vie, créée pour toute application ; la
  migration qui l'ajoute à une base plus ancienne y reconstitue une fois les circuits déjà clos, voir
  « Historique des actes » ; 5 depuis le 8 décembre 2026 :
  tables `defar_parametre` et `defar_parametre_journal` des paramètres applicatifs, créées pour toute
  application, qu'elle déclare des paramètres ou non ; 4 depuis le 8 décembre 2026 :
  tables `defar_minuteur`, `defar_appel`, `defar_tentative`, colonne `profondeur` de `defar_evenement`,
  `defar_echec` aux colonnes `abonnement`, `evenement`, `evenement_id` facultatives et à colonne `minuteur` ;
  3 depuis le 7 décembre 2026 : `defar_donnee_initiale`), écrite dans l'en-tête de chaque migration
  (`-- Tables du système : version 16.`). Une colonne devenue facultative (même défaut) se migre d'office par
  `ALTER COLUMN … DROP NOT NULL` ; la vérification au démarrage signale une colonne d'une table du système
  encore `NOT NULL` dans la base alors que le modèle la veut facultative.
  La fabrication relit celle de la dernière migration (1 si l'en-tête ne la dit pas : migration écrite avant
  le 7 décembre 2026) et la passe à la comparaison : une base créée par un socle plus ancien reçoit les
  tables qui lui manquent dans la migration suivante, même si le modèle n'a pas changé.
- Outil en ligne de commande, sans fabrication :
  `java -cp <classpath du socle> defar.socle.migrations.OutilMigrations initiale <modele.json> <V1.sql>` ou
  `suivante <ancien.json> <nouveau.json> <V2.sql> [<version des tables du système de l'ancienne>]
  [--renommages <fichier>]` ; il affiche, en UTF-8, `{ ecrite, automatiques, aDecider, renommages, aSavoir,
  systeme }`.

**Vérification au démarrage** (hors essai, `defar.base.verifier=true` par défaut) : après Flyway, le socle
compare la base au schéma attendu (tables, colonnes et types, nullabilité, index uniques, clés étrangères et
leurs cibles, codes des énumérations, séquence, collation). Un écart arrête le démarrage avec la liste des
écarts ; une table ou une colonne en trop n'est qu'un avertissement, sauf une colonne `_supprime` restée là
alors qu'il y a des enregistrements supprimés logiquement (ils redeviendraient visibles) : c'est un écart.

## Sécurité

- **Production** (tout profil autre que `essai`) : serveur de ressources OIDC. Chaque appel à `/api/**`
  porte un jeton `Authorization: Bearer`, vérifié par signature (JWKS de l'émetteur, ou `jwk-set-uri`
  explicite, `file:` admis), émetteur, dates (tolérance d'horloge `DEFAR_OIDC_TOLERANCE`, 60 s) et audience.
  L'**émetteur est obligatoire** (`DEFAR_OIDC_ISSUER`), même avec `DEFAR_OIDC_JWK_SET_URI` seul : sans lui,
  l'application refuse de démarrer, plutôt que d'accepter un jeton de tout émetteur signé par les mêmes clés.
  L'**audience est toujours exigée** : `DEFAR_OIDC_AUDIENCES`, à défaut le nom de l'application (l'audience
  que pose le royaume généré) ; un jeton émis pour une autre application du même royaume est refusé. `exp`
  est **obligatoire** (« jeton sans date d'expiration »). L'en-tête `typ` est facultatif ; s'il est présent,
  il vaut `JWT` ou `at+jwt` (RFC 9068, `application/at+jwt` admis), sinon « type de jeton refusé ». Seules
  `/api/meta/public` et `/api/meta/assets/{empreinte}` (le logo et la police du système de design, rien en
  dessous) sont ouvertes ; la première publie `auth: { mode: "oidc", issuer, clientId, scope }` pour le
  client web. Les routes `/api/essai/**` n'existent pas.
- **Identité** : identifiant de connexion lu dans la revendication `auth.user.claim` du modèle, à défaut
  `preferred_username` ; libellé dans `name` ; rôles dans `auth.rolesClaim` (chemin pointé admis), à
  défaut `roles`, sinon `realm_access.roles` (Keycloak). Seuls les rôles de l'application sont retenus.
- **Annuaire** (`moteur.AnnuairePersistant`, table `defar_utilisateur`) : à chaque requête authentifiée,
  l'utilisateur y est inscrit ou mis à jour (libellé `name`, rôles applicatifs retenus, dernière connexion).
  Une personne **sans rôle de l'application** n'y est pas inscrite (le jeton d'un autre service du même
  royaume ne remplit pas la table) ; si elle y était, ses rôles y sont vidés. L'écriture est un seul
  `INSERT … ON CONFLICT DO UPDATE … WHERE` (rien n'est réécrit si libellé et rôles sont inchangés et la
  dernière connexion récente) : plusieurs instances écrivent la même personne sans conflit ni mémoire à
  partager, la dernière connexion ne recule jamais (`GREATEST`). `DEFAR_ANNUAIRE_CONSERVATION` (ex. `90d`,
  sans limite par défaut) oublie les personnes qui ne se sont plus connectées depuis : elles ne sont plus
  membres d'aucun rôle (approbateurs, destinataires) ni connues par leur libellé, et leur ligne est supprimée
  (au plus une fois par période de rafraîchissement).
  Une instance ne réécrit pas une personne dont le jeton n'a changé ni de libellé ni de rôles avant
  `DEFAR_ANNUAIRE_RAFRAICHISSEMENT` (5 min) : la dernière connexion est exacte à ce délai près ; un
  changement de rôles ou de nom est écrit tout de suite. Les membres d'un rôle (`roleMembers`, approbateurs et
  destinataires par rôle) et le libellé d'un identifiant sans fiche (`_audit`, approbateurs,
  `/api/meta/session`) sont **lus dans la base**, dans la transaction de l'action : toutes les instances voient
  les mêmes personnes, y compris après un redémarrage. Seule la session de l'utilisateur de la requête vient
  de la mémoire de l'instance (son jeton fait foi). Des personnes peuvent être **déclarées** par la
  configuration (`defar.annuaire.personnes[n].login`, `.libelle`, `.roles`, ou `DEFAR_ANNUAIRE_PERSONNES_n_*`) :
  connues avant de s'être présentées, elles ne sont pas écrites dans la table, et leur ligne l'emporte dès
  qu'elles se présentent. **Utilisateur jamais vu** (ni présenté, ni déclaré) : inconnu de l'annuaire, membre
  d'aucun rôle (un circuit dont l'étape ne trouve personne suit `onNoApprover`), libellé = son identifiant de
  connexion. La référence (`src/execution`) ne connaît que ses personas et ne dit rien de ce cas.
  À l'essai, l'annuaire reste en mémoire : ce sont les personas du jeu d'essai (`AnnuaireEnMemoire`).
- **Approbateur désigné par rôle** : l'étape d'un circuit garde les approbateurs trouvés à son ouverture,
  mais au moment d'approuver ou de rejeter, le rôle est **relu dans le jeton de la requête** : une personne
  retirée du rôle depuis (rétrogradée dans le fournisseur d'identité) ne décide plus (`403`, et la tâche
  disparaît de sa liste), même si l'annuaire la connaît encore. Une désignation par règle (`managerOf`…) ou
  par personne ne dépend pas du rôle et reste acquise.
- **Refus** : `401` (`unauthenticated`, en-tête `WWW-Authenticate: Bearer`) sans jeton ou jeton refusé,
  avec la raison en français dans `detail` (« jeton expiré », « émetteur inattendu », « audience inattendue »,
  « signature invalide ou clé inconnue de l'émetteur », « jeton illisible », identifiant de connexion absent ;
  la description anglaise de Spring reste dans `WWW-Authenticate`) ; `403`/`404` par les droits du modèle,
  comme à l'essai. `WWW-Authenticate` annonce les métadonnées de la ressource protégée (RFC 9728,
  `/.well-known/oauth-protected-resource`), qui nomment l'émetteur (`authorization_servers`). Leur
  `resource` et l'adresse annoncée viennent de `DEFAR_ADRESSE_PUBLIQUE` (recommandée) ; sans elle, Spring les
  déduit de la requête (en-tête `Host`, ou `X-Forwarded-*` avec `DEFAR_EN_TETES_MANDATAIRE=native`), qu'un
  appelant peut choisir. Elles annoncent `tls_client_certificate_bound_access_tokens: false` : le socle ne
  vérifie pas de lien entre jeton et certificat client (RFC 8705).
- **Web** : CORS fermé par défaut (`DEFAR_CORS_ORIGINES`), sans session ni cookie ni CSRF (jeton porteur),
  en-têtes `Content-Security-Policy` (origine du fournisseur d'identité admise en `connect-src`, `frame-src`
  et `form-action`), `X-Frame-Options: DENY` et `frame-ancestors 'none'` partout sauf sur `/oidc/retour`,
  encadrable par l'application seule (`SAMEORIGIN`, `frame-ancestors 'self'`) : le renouvellement silencieux
  de la session y revient dans un cadre caché ; `Referrer-Policy: same-origin`, `X-Content-Type-Options`,
  HSTS en HTTPS.
- **Mode essai** : authentification Basic par persona, jeu d'essai, Flyway coupé (schéma recréé). Il refuse
  de démarrer si une configuration OIDC de production est présente (`DEFAR_OIDC_ISSUER`,
  `DEFAR_OIDC_JWK_SET_URI`, `spring.security.oauth2.resourceserver.jwt.*`) et l'annonce dans le journal
  (« MODE ESSAI »). Le mot de passe des personas n'existe que dans ce profil.

## Configuration

Toute la configuration passe par des variables d'environnement (`application.properties` du gabarit,
détaillées dans le README de l'application fabriquée) :

| Variable | Rôle | Défaut |
|---|---|---|
| `DEFAR_PORT` | port HTTP | `8080` |
| `DEFAR_BASE_URL`, `DEFAR_BASE_UTILISATEUR`, `DEFAR_BASE_MOT_DE_PASSE`, `DEFAR_BASE_CONNEXIONS` | base PostgreSQL 16 (UTF-8, `C.UTF-8`) | —, —, —, `10` |
| `DEFAR_OIDC_ISSUER` | émetteur des jetons (obligatoire hors essai, même avec `DEFAR_OIDC_JWK_SET_URI`) | — |
| `DEFAR_OIDC_JWK_SET_URI` | clés de signature, si elles ne se découvrent pas par l'émetteur | — |
| `DEFAR_OIDC_CLIENT_ID`, `DEFAR_OIDC_SCOPE`, `DEFAR_OIDC_AUDIENCES` | client public du navigateur, portée, audiences exigées | —, `openid profile`, nom de l'application |
| `DEFAR_ADRESSE_PUBLIQUE` | adresse publique de l'application (`https://…`), pour les métadonnées RFC 9728 | déduite de `Host` |
| `DEFAR_OIDC_TOLERANCE` | écart d'horloge toléré sur `exp` et `nbf` | `60s` |
| `DEFAR_CORS_ORIGINES` | origines admises (liste séparée par des virgules) | aucune |
| `DEFAR_FICHIERS_STOCKAGE`, `DEFAR_FICHIERS_DOSSIER`, `DEFAR_FICHIERS_TAILLE_MAXIMALE` | fichiers en base ou sur disque, dossier partagé, taille admise | `base`, —, `12MB` |
| `DEFAR_REPRISE` | période du traitement des échéances, des minuteurs et des événements en attente | `PT1M` |
| `DEFAR_APPELS_PARALLELES` | fils de l'expéditeur des appels sortants, par instance | `4` |
| `DEFAR_APPELS_CONSERVATION` | conservation des appels sortants réussis | `P30D` |
| `DEFAR_SERVICE__<MODULE>__<SERVICE>__URL`, `__JETON`, `__UTILISATEUR`, `__MOT_DE_PASSE`, `__CLE`, `__CLIENT_ID`, `__CLIENT_SECRET`, `__JETON_URL`, `__PORTEE`, `__METHODE`, `__HTTP_ADMIS` | adresse et secrets d'un service, selon son authentification (liste du bon de livraison) ; obligatoires en production, adresse interdite à l'essai | — |
| `DEFAR_ANNUAIRE_RAFRAICHISSEMENT` | délai avant de réécrire dans l'annuaire une personne inchangée | `5m` |
| `DEFAR_ANNUAIRE_PERSONNES_<n>_LOGIN`, `_LIBELLE`, `_ROLES` | personnes connues de l'annuaire avant de s'être présentées | — |
| `DEFAR_ANNUAIRE_CONSERVATION` | durée après la dernière connexion au-delà de laquelle une personne est oubliée | sans limite |
| `DEFAR_GESTION_PORT`, `DEFAR_GESTION_DETAILS` | port de santé et métriques, détail de la santé | `8081`, `never` |
| `DEFAR_DELAI_ARRET` | délai de l'arrêt en douceur | `30s` |
| `DEFAR_EN_TETES_MANDATAIRE` | `native` derrière un mandataire inverse (`X-Forwarded-*`) | `none` |
| `DEFAR_JOURNAUX_FORMAT` | `ecs`, `logstash` ou `gelf` | `ecs` |
| `DEFAR_ENVIRONNEMENT` | nom de l'installation dans chaque ligne de journal | absent (`production` par `compose.yaml`) |
| `DEFAR_REQUETE_LENTE` | durée au-delà de laquelle une requête est journalisée (« Superviser ») ; `0` : jamais | `2s` |

### Fournisseur d'identité injoignable

La découverte OIDC est essayée au démarrage, sans en être une condition : si le fournisseur est arrêté, l'application démarre,
l'écrit au journal, et réessaie à chaque jeton (`DecodeurDeJetons.parDecouverte`). D'ici là, comme quand ses clés deviennent
illisibles en cours de route, une requête authentifiée reçoit `503` `identity-unavailable` (`EmetteurInjoignable`), jamais `401` :
la session n'est pas refusée. Aucun jeton n'est accepté sans vérification.

### Keycloak

Éprouvé contre Keycloak 26.8.2 (distribution officielle de Maven Central, mode dev, sans Docker) :

```sh
cibles/spring-react/outils/keycloak-local.sh demarrer                 # http://127.0.0.1:18280, admin/admin
node cibles/spring-react/outils/parcours-keycloak.mjs                  # gestion-salles en production : 55 contrôles
node cibles/spring-react/outils/parcours-keycloak.mjs --garder         # puis le client web sur http://127.0.0.1:18210
node cibles/spring-react/outils/royaume-keycloak.mjs examples/conges -c examples/catalogue --sortie royaume.json
cibles/spring-react/outils/keycloak-local.sh importer royaume.json
```

Le royaume (`royaume-keycloak.mjs`, depuis le modèle résolu) : les rôles de l'application en rôles du
royaume ; un client confidentiel `<application>` (comptes de service, grant « password » réservé au royaume
d'essai) ; un client public `<application>-web` (code d'autorisation, PKCE S256, retour
`<origine>/oidc/retour`, origine web pour CORS) ; une audience `<application>` sur les deux ; un utilisateur
par persona (`awa`…, mot de passe `defar-essai`). Ce qu'un vrai Keycloak demande et qu'un royaume de
production doit reprendre :

- **Identifiant de connexion** : Keycloak range les noms d'utilisateur en minuscules (`A001` deviendrait
  `a001`). L'identifiant est porté par un attribut d'utilisateur (`login`, déclaré au profil d'utilisateur de
  Keycloak 24 et suivants) et rendu dans `preferred_username` (ou `auth.user.claim`) par la portée `profile`.
  Un mappeur au niveau du client ne suffit pas (à priorité égale, celui de la portée passe après et
  l'emporte) et retirer `profile` du client fait refuser `scope=openid profile` (`invalid_scope`) : le royaume
  déclare donc ses portées clientes en entier.
- **Rôles** : `realm_access.roles` (portée `roles`), lus par défaut ; les rôles techniques de Keycloak et
  ceux qui manquent au modèle sont ignorés.
- **Client web** : l'origine exacte (port compris) dans les origines web du client, sinon l'échange du code
  est bloqué par CORS (Keycloak admet `http://127.0.0.1` sur tout port en retour, RFC 8252, pas en CORS).
- Un compte de service (client credentials) n'a pas d'identifiant de connexion : `401`.
- **Profil d'utilisateur** : `login`, `firstName` et `lastName` ne sont modifiables que par
  l'administrateur (le libellé `name` en est tiré : un utilisateur ne peut pas se donner le nom d'un autre
  dans les approbations et `_audit`) ; `email` reste à l'utilisateur.

Le parcours crée sa base comme le compose (script `base/initdb/10-compte-application.sh`) et y connecte
l'application avec le compte restreint : Flyway, la vérification et l'annuaire passent sans droit de
superutilisateur.

Vérifié dans Chromium (Playwright) avec le client web générique : connexion par la page de Keycloak, retour,
appels d'API porteurs du jeton, renouvellement silencieux par cadre caché, déconnexion (session Keycloak
fermée), aucune violation de la politique de contenu.

## Exploitation

- **Santé et métriques** : Actuator sur un port à part (`/actuator/health`, sondes `liveness` et
  `readiness`, `/actuator/metrics`, `/actuator/info`), à ne pas exposer hors du réseau d'exploitation. Voir « Superviser ».
- **Journaux** : JSON structuré (ECS) sur la sortie standard en production, texte en essai.
- **Arrêt en douceur** : sur `SIGTERM`, les requêtes en cours finissent (délai `DEFAR_DELAI_ARRET`), la
  reprise périodique s'arrête (30 s au plus), puis le pool de connexions se ferme.
- **Plusieurs instances** : la reprise périodique prend un verrou consultatif PostgreSQL
  (`pg_try_advisory_lock`, clé dérivée du nom de l'application) ; une seule instance traite les échéances à
  la fois, les autres passent leur tour. Les événements ne sont livrés que par un livreur à la fois, sous
  un verrou consultatif de transaction (voir « Processus »). Un minuteur n'est exécuté qu'une fois par
  échéance et un appel sortant n'est pris que par une instance (`FOR UPDATE SKIP LOCKED`, bail) : voir
  « Minuteurs et appels sortants » ; chaque instance a son expéditeur. Les fichiers sur disque demandent un dossier partagé. L'annuaire est dans la
  base (`defar_utilisateur`), donc commun à toutes les instances.
- **Fichiers** : en base (`defar_fichier.contenu`, par défaut) ou sur disque (`<dossier>/<2 car.>/<id>`,
  écriture dans un fichier temporaire puis renommage atomique). Au-delà de la taille admise : `413`. La taille
  des requêtes multipart est réglée sur la même limite. Téléchargement (`Lecture.lireFichier`) : le déposant,
  ou qui lit un enregistrement vivant portant le fichier dans un attribut qu'il lit, selon la règle de
  `Lecture.visible`, donc approbateur sans rôle sur l'entité compris ; sinon `404` comme un fichier absent.
- **Conteneurs** : image OCI produite par Jib sans démon Docker, `compose.yaml` de référence (PostgreSQL 16,
  l'application, Keycloak en mode dev pour l'essai d'intégration) ; `Dockerfile` pour qui a un démon Docker
  (JRE 21, même utilisateur ; Tomcat 11 pour un `war`). Voir « Déployer ».

## Déployer

### Image OCI (Jib, sans démon Docker)

```sh
node cibles/spring-react/fabriquer.js examples/gestion-salles -c examples/catalogue --image \
     [--image-base eclipse-temurin:21-jre] [--image-nom registre.exemple.org/defar/gestion-salles:0.1.0]
node cibles/spring-react/outils/inspecter-image.mjs build/gestion-salles/target/gestion-salles-image.tar
# ou, dans le projet fabriqué : mvn package jib:buildTar [-Ddefar.image.base=…] [-Ddefar.image.nom=…] [-Ddefar.image.format=Docker]
```

Le pom fabriqué porte `jib-maven-plugin` (conditionnement `jar` seulement : un `war` se dépose dans un
Tomcat existant, ou passe par son `Dockerfile`). Le but `jib:buildTar` écrit
`target/<application>-image.tar`, une archive au layout OCI, sans démon ni registre de destination ; seule
l'image de base est lue dans son registre (puis gardée dans le cache de Jib,
`~/.cache/google-cloud-tools-java/jib`). L'image :

| | |
|---|---|
| Base | `eclipse-temurin:21-jre` (Docker Hub), réglable : `--image-base`, `-Ddefar.image.base` ; `gcr.io/distroless/java21-debian12` convient aussi (sans shell : pas de sonde du compose) |
| Plateforme | `linux/amd64` |
| Point d'entrée | `java -XX:MaxRAMPercentage=75 -cp @/app/jib-classpath-file <paquetage>.Application` (forme exec : `java` reçoit `SIGTERM`) |
| Utilisateur | `10001:0`, numérique (compatible `runAsNonRoot` de Kubernetes et des uid arbitraires d'OpenShift) |
| Ports | `8080` (application et interface web), `8081` (santé, métriques) ; variables `DEFAR_PORT=8080`, `DEFAR_GESTION_PORT=8081` |
| Fichiers | volume `/fichiers` (`DEFAR_FICHIERS_DOSSIER=/fichiers`), dossier `0770` du groupe 0 : un volume nommé en hérite et reste inscriptible |
| Couches | dépendances (dont le socle, couche à part car `SNAPSHOT`), ressources (modèle résolu, migrations, interface web), classes (îlots, classe de lancement) : une nouvelle version du modèle ne change que les couches légères |
| Reproductible | date de création fixée (1970) : le même projet donne les mêmes couches et la même image |
| Rien de secret | aucune variable de base ni de fournisseur d'identité n'est figée dans l'image ; une image fabriquée avec `--essai` contient le jeu d'essai (l'inspection le signale) |

Le nom par défaut commence par `localhost/` : `docker load` d'une archive OCI ne complète pas un nom sans registre dans le
magasin d'images de Docker 29 (containerd), et l'image chargée restait introuvable sous le nom donné à compose.

Le format par défaut est OCI : `podman load -i`, `skopeo copy oci-archive:<archive> docker://<registre>/<nom>`,
et `docker load -i` depuis Docker 25 ; `-Ddefar.image.format=Docker` écrit l'archive de `docker save` pour un
Docker plus ancien. Pour pousser directement vers un registre, `mvn jib:build` (avec les accès au registre)
reste possible, mais n'est pas proposé par la fabrication.

**Registre de l'image de base injoignable** (réseau fermé, mandataire) : la construction hors ligne n'est
possible que depuis une copie de la base, à fournir. Trois replis, au choix :

- une base prise dans un registre interne (miroir) : `--image-base registre.interne/eclipse-temurin:21-jre` ;
- une archive de la base (au format de `docker save`, par exemple produite là où le registre est joignable) :
  `--image-base tar:///chemin/eclipse-temurin-21-jre.tar` ; aucune connexion n'est alors faite
  (`mvn -o` accepté) ;
- le cache de Jib, rempli lors d'une construction précédente : `mvn -o package jib:buildTar`
  (`fabriquer.js --image --hors-ligne`).

**Limite de débit de Docker Hub** : une lecture anonyme de `eclipse-temurin` est comptée par adresse IP
(une CI partagée l'atteint vite : `429 Too Many Requests`). Jib lit les accès de `~/.docker/config.json`
(`docker login`, ou un `credHelper`) et accepte `-Djib.from.auth.username=… -Djib.from.auth.password=…`
(jeton d'accès Docker Hub, passé par une variable secrète de la CI, jamais dans le pom) ; sinon, un miroir
interne par `--image-base`, ou le cache de Jib conservé d'une construction à l'autre (cache de la CI sur
`~/.cache/google-cloud-tools-java/jib`).

Le point d'entrée de Jib remplace celui de l'image Temurin (`/__cacert_entrypoint.sh`) : les certificats
d'une autorité interne (fournisseur d'identité en HTTPS signé par elle) passent par un magasin de confiance
monté et `JAVA_TOOL_OPTIONS=-Djavax.net.ssl.trustStore=…`, ou par une image de base qui les contient.

### Artefact à déployer

Ne jamais faire tourner l'application depuis `<sortie>/target/` : une nouvelle fabrication dans la même
sortie réécrit le jar pendant qu'il tourne (classes chargées à la demande : `NoClassDefFoundError` ou
`ZipException` au hasard des requêtes) et efface l'artefact de la version précédente, nécessaire pour
revenir en arrière. Copier l'artefact dans un dossier par version (`deploiement/<version>/`, README de
l'application fabriquée), ou déployer l'image OCI, immuable. `fabriquer.js --demarrer` ne sert qu'aux essais.

### `compose.yaml` de référence

Le projet fabriqué contient `compose.yaml`, `production.env.exemple`, `mandataire/Caddyfile`, les scripts
d'`exploitation/`, `integration.env` et `keycloak/<application>.json`. `.env` et `local/` (certificats, sites
du mandataire, sauvegardes) appartiennent à l'exploitant : une nouvelle fabrication ne les touche pas.

```sh
docker load -i target/gestion-salles-image.tar                         # ou podman load
cp production.env.exemple .env                                         # à remplir ; README du projet fabriqué, « Installer »
docker compose up -d --wait                                            # production
docker compose --env-file integration.env --profile integration up -d  # essai d'intégration avec Keycloak
```

| Service | Rôle |
|---|---|
| `base` | `postgres:16` (`DEFAR_IMAGE_POSTGRES`), base `<application>` en UTF-8 / `C.UTF-8` (collation ICU `und-x-icu` fournie par l'image), volume `donnees`, sonde `pg_isready`. À la première initialisation du volume, `base/initdb/10-compte-application.sh` crée le compte de l'application (`DEFAR_BASE_UTILISATEUR`), **sans** SUPERUSER, CREATEDB, CREATEROLE, REPLICATION ni BYPASSRLS, propriétaire du schéma `public` ; le superutilisateur `postgres` (mot de passe `DEFAR_BASE_MOT_DE_PASSE_ADMIN`) ne sert qu'à l'administration. Une injection ou un îlot fautif ne peut donc ni lancer de commande sur le serveur (`COPY … TO PROGRAM`) ni lire ses fichiers |
| `application` | `DEFAR_IMAGE` (défaut `localhost/<application>:<version>`, l'image de Jib ; compose ne la construit jamais lui-même) ; démarre quand la base est prête ; stockage des fichiers sur disque dans le volume `fichiers` ; port `DEFAR_PORT_PUBLIC` (8080) publié sur `DEFAR_ADRESSE_ECOUTE` (`127.0.0.1`) seulement ; 8081 reste interne ; aucun privilège du noyau |
| `mandataire` | profil `https` (`COMPOSE_PROFILES=https`) : `caddy:2` (`DEFAR_IMAGE_MANDATAIRE`), HTTPS sur `DEFAR_DOMAINE`, renvoi de HTTP, en-têtes `X-Forwarded-*` du client écartés ; certificat fourni, ACME ou interne (`DEFAR_CERTIFICAT`) |
| `keycloak` | profil `integration` seulement : `keycloak/keycloak:26.8.2` (`DEFAR_IMAGE_KEYCLOAK`) en mode dev, royaume importé au démarrage (un utilisateur par persona, mot de passe `defar-essai`), port `DEFAR_KEYCLOAK_PORT` (8180) |

Variables du compose : `DEFAR_BASE_MOT_DE_PASSE`, `DEFAR_BASE_MOT_DE_PASSE_ADMIN`, `DEFAR_OIDC_ISSUER` et
`DEFAR_OIDC_CLIENT_ID` sont obligatoires (compose refuse de démarrer sans elles) ; `DEFAR_OIDC_JWK_SET_URI`
quand le conteneur ne joint pas l'émetteur à son adresse publique ; `DEFAR_OIDC_AUDIENCES` (défaut : le nom
de l'application), `DEFAR_ADRESSE_PUBLIQUE`, `DEFAR_EN_TETES_MANDATAIRE`, `DEFAR_IMAGE`,
`DEFAR_PORT_PUBLIC`. Un volume `donnees` créé par une version antérieure du compose garde son compte (le
script ne joue qu'à la première initialisation) : y créer le compte restreint à la main (mêmes instructions
que le script) et changer `DEFAR_BASE_UTILISATEUR`. Les autres réglages (section « Configuration ») s'ajoutent sous `environment`.

Essai d'intégration : l'émetteur doit être le même pour le navigateur et pour l'application. Keycloak est
lancé avec `--hostname=http://localhost:8180` (l'émetteur écrit dans `iss`, quel que soit l'appelant) et
`--hostname-backchannel-dynamic=true` ; l'application lit les clés par le réseau de compose
(`DEFAR_OIDC_JWK_SET_URI=http://keycloak:8080/realms/<application>/…/certs`). Le royaume admet l'interface
web sur `http://localhost:8080` seulement : changer `DEFAR_PORT_PUBLIC` demande de refabriquer avec une autre
origine (`outils/royaume-keycloak.mjs --origine`). Jamais sur un serveur réel : mots de passe connus de tous.

### Santé

- `http://<instance>:8081/actuator/health/liveness` : le processus répond ; `…/readiness` : `UP` une fois les
  migrations appliquées et la base vérifiée ; Spring Boot la passe à `OUT_OF_SERVICE` dès le début de l'arrêt
  (non mesuré ici). Port à ne pas publier.
- `GET /sante` sur le port public : sonde simple pour un répartiteur.
- Compose : sonde `readiness` par le `bash` de l'image (`/dev/tcp`, sans curl). Kubernetes :
  `livenessProbe`/`readinessProbe` `httpGet` sur le port 8081, `startupProbe` pour couvrir les migrations.

### Migrations au démarrage

Chaque instance applique au démarrage les migrations Flyway qui manquent (`db/migration` dans l'image), puis
vérifie que la base correspond au modèle et **refuse de démarrer** sinon (sortie 1, écarts listés) : la sonde
`readiness` ne passe donc jamais sur une base non conforme. Flyway prend un verrou de la base pendant la
migration : deux instances lancées ensemble sur une base neuve donnent une seule application de `V1`, la
seconde attend puis trouve le schéma à jour. Une migration qui garde une marque « À DÉCIDER » n'est pas
appliquée et l'instance refuse de démarrer. Viennent ensuite les données de référence qui manquent (une fois
par ligne, sous verrou consultatif). Les migrations écrites automatiquement ajoutent surtout (tables,
colonnes, index ; renommages tracés à part) ; une version encore en service tolère ces ajouts (avertissement « en trop » à son
redémarrage), mais une colonne obligatoire ajoutée peut faire échouer ses écritures : en cas de doute, arrêter
l'ancienne version avant de démarrer la nouvelle plutôt qu'une mise à jour progressive (un renommage, lui,
casse l'ancienne version : l'arrêter d'abord). Les décisions « À DÉCIDER » (suppressions, types, codes
retirés, unicité posée sur une colonne existante) se prennent à la fabrication, jamais au démarrage.

Le **mode essai** n'applique pas de migration : il recrée son schéma à chaque démarrage, ce qui en efface les
données. Il refuse donc de démarrer sur une base qui porte l'historique des migrations d'une base de production
(la table de Flyway, `spring.flyway.table`, `flyway_schema_history` par défaut, ou `defar_migration` de la cible
`dotnet-react`) : « Le profil « essai » refuse de démarrer : la base porte la table « flyway_schema_history »… »
(`DemarrageEssai`). Pointé par erreur sur une base réelle, il s'arrête sans rien toucher.

### Demandes en cours et mise à jour

Un circuit d'approbation ouvert garde ses étapes par leur rang, et le moteur lit leur définition au même rang du
modèle en service. Après la vérification de la base, le socle contrôle donc chaque circuit ouvert
(`defar.socle.processus.CircuitsAuDemarrage`) : son entité, sa transition et son circuit existent encore, ses étapes
ont le même nombre, le même ordre et les mêmes libellés, et la transition part encore de l'état de l'enregistrement.
Sinon l'application **refuse de démarrer** et donne le nombre de demandes par écart, sans aucune valeur saisie :

```text
1 demande(s) en cours d'approbation ne correspondent plus au modèle « gestion-salles » version 0.2.0 : …
  - 1 × « reservations:Reservation », transition « valider », circuit « circuit-validation » : étapes
    « Chef de service », « Gestionnaire des salles », « Directeur » à l'ouverture, « Chef de service », « Sécurité »,
    « Gestionnaire des salles », « Directeur » dans le modèle
```

- **Que faire :** remettre en service la version précédente, laisser finir ces demandes, puis livrer la nouvelle. Le
  contrôle passe après Flyway : si une migration a changé la base, il faut d'abord restaurer la sauvegarde. Mieux
  vaut donc compter les circuits ouverts avant de livrer
  (`SELECT "workflow", "circuit", count(*) FROM "defar_approbation" WHERE "statut" = 'open' GROUP BY 1, 2`).
- **Avec une mise à jour préparée** (`npm run mettre-a-jour`), l'analyste choisit plutôt de laisser finir ces demandes ou
  de les faire recommencer. Pour celles qui finissent, le modèle livré porte leur ancien circuit sous `formerCircuits`
  (capacité `formerCircuits/1`) : ses étapes, l'action qu'il franchit et son action de refus. Le moteur le lit pour les
  seuls circuits qui retiennent cette version (`Workflows.transitionDe`), et le contrôle les compare à lui. Celles qui
  recommencent gardent leur auteur, toujours écarté des approbateurs.
- Corriger le seul libellé d'une étape suffit au refus : rien ne distingue, dans la base, un libellé corrigé d'une
  étape remplacée.
- **Ce qu'il ne voit pas :** un approbateur, une condition ou un délai changés à libellés égaux. La demande suit alors
  la nouvelle définition.
- `defar.base.verifier=false` ne lève pas ce refus. Les enregistrements supprimés ne comptent pas. Le mode essai,
  qui recrée ses données, n'est pas concerné.

`DemarrageApresMigrationTest.unCircuitOuvertQuiNeRetrouvePasSaDefinitionEmpecheDeDemarrer` l'éprouve sur PostgreSQL, avec
`uneDemandeEnCoursFinitCommePrevu` et `uneDemandeEnCoursRecommence`.

### Revenir en arrière

Les migrations ne vont que vers l'avant : le socle n'écrit pas de migration descendante. Une version
précédente de l'application **ne démarre pas** sur une base migrée par une version plus récente quand la base
ne lui est plus conforme : la vérification la refuse, en disant que la base a été migrée par une version plus
récente (« La base est en version 3 (« V3__version_0_3_0.sql »), l'application « gestion-salles » 0.2.0 n'a ses
migrations que jusqu'à la version 2 : … Redéployez la version de l'application qui a appliqué ces
migrations, ou restaurez la sauvegarde faite avant elles ; n'écrivez pas de migration pour cela. »). Si la
base lui reste conforme (une migration qui n'a fait qu'ajouter), elle démarre avec un avertissement.
Avec une livraison installée par compose, `exploitation/installer-version.sh` fait ce qui suit et le retour en une
commande ([livraison.md](../livraison.md)). Sinon, revenir en arrière, c'est donc :

1. **Avant** chaque mise à jour, `exploitation/sauvegarder.sh --a-garder` (base et fichiers), et garder l'artefact de
   la version en service (image, ou copie du jar).
2. Si la nouvelle version échoue **avant** d'avoir migré (migration refusée, « À DÉCIDER », doublons) :
   Flyway a annulé la migration entière (transaction), la base est intacte, on redéploie l'ancienne version.
3. Si la nouvelle version a migré puis doit être retirée : remettre `DEFAR_IMAGE` à l'ancienne version, puis
   `exploitation/restaurer.sh <sauvegarde> --confirmer`. Pas de `pg_restore --clean` sur la base en service : il laisse
   les tables que la nouvelle version a créées, et la mise à jour suivante échouerait dessus. Les écritures faites entre-temps sont
   perdues, sauf à les reprendre à la main.
4. Ne jamais supprimer à la main des lignes de `flyway_schema_history` ni écrire une migration « inverse » :
   l'historique de la fabrication et la base divergeraient.

`DemarrageApresMigrationTest.revenirALaVersionPrecedente` l'éprouve : base menée en V3, l'application de la
V2 refuse de démarrer avec ce message.

**Répéter avant d'installer** ([`conception-mise-a-jour.md`](../conception-mise-a-jour.md), M9). Sous le profil Spring
`repetition`, l'application migre la base qu'on lui donne, compte les enregistrements et les demandes en cours avant et
après, relit « Mes tâches » et la fiche de chaque dossier en cours, écrit une ligne `DEFAR-REPETITION {…}` puis s'arrête.
Ni le traitement périodique ni les expéditeurs (appels, courriels) ne sont créés : rien ne part, même de ce qui attendait dans la base copiée. Elle ne connaît pas l'origine de la base :
c'est `exploitation/repeter.sh` qui lui donne une copie, reconstruite depuis une sauvegarde et effacée ensuite. Les tables
se suivent par leur identifiant PostgreSQL, donc à travers un renommage. `DemarrageApresMigrationTest` et
`outils/essai-exploitation.mjs` l'éprouvent.

### Sauvegarder et restaurer

`exploitation/sauvegarder.sh` et `exploitation/restaurer.sh` du projet fabriqué (README, « Sauvegarder et restaurer »).
Trois choix les gouvernent :

- **la base avant les fichiers**, application en marche : `StockageFichiers.surDisque` écrit un fichier avant la ligne qui le
  cite et n'en efface aucun, donc tout fichier cité par la base sauvegardée est dans l'archive. Un changement de
  cette règle (effacer un fichier) demanderait de revoir la sauvegarde ;
- **reconstruire à côté, puis échanger** : la base en service n'est renommée qu'une fois la copie complète et contrôlée ;
  une sauvegarde altérée ou incomplète est refusée sans que rien ait été touché ;
- **le même chemin pour l'exercice et pour de vrai** : `--essai` s'arrête juste avant l'échange.

`outils/essai-exploitation.mjs` joue le README sur un vrai moteur de conteneurs, avec des données inventées : installation, HTTPS avec
une autorité interne, connexion dans un navigateur, sauvegarde en marche, exercice, refus, restauration, ménage, puis
serveur perdu et reconstruit. Job « Exploitation » de la CI.

### Superviser

- **Ce qui tourne** : `/actuator/info` rend la version de l'application, celle du socle et `modele.empreinte`, égale à celle
  du bon de livraison : on sait quel bon décrit l'application en service. Chaque ligne de journal porte `service.version` et
  `service.environment` (`DEFAR_ENVIRONNEMENT`).
- **Référence d'une requête** (`defar.socle.api.SuiviDesRequetes`, premier filtre) : `X-Request-Id` dans toute réponse, refus de
  la sécurité compris, `http.request.id` dans les lignes de journal de la requête, `requestId` dans le corps des `5xx`, que le
  client web affiche. Une référence reçue est reprise si elle a de 8 à 64 caractères parmi lettres, chiffres, `-` et `_`.
- **Requêtes journalisées** : réponses `5xx` et requêtes plus longues que `DEFAR_REQUETE_LENTE` (`2s` ; `0` : jamais). Ni
  personne, ni paramètres ; dans le chemin, une clé métier ou un code de vérification devient `…`, un UUID reste. Les messages
  de PostgreSQL sont privés de leur détail, qui cite des valeurs (`logServerErrorDetail=false`).
- **Fournisseur d'identité** : contributeur de santé `identite`, sondé au plus toutes les 20 secondes, compté dans
  `/actuator/health` et lu seul dans `/actuator/health/connexion` ; pas dans `readiness`, car relancer l'application n'y
  changerait rien.
- **`exploitation/etat.sh`** réunit tout cela avec le certificat, la dernière sauvegarde, les disques, les événements en
  attente depuis plus de 15 minutes, et les échecs des dernières 24 heures (`defar_echec` non rejoués, `defar_appel`).
- **`exploitation/rejouer.sh`** rejoue une réaction en échec, une fois sa cause corrigée (« Actions métier »).
- **Limites** : les traitements de fond (événements, minuteurs, appels) ne portent pas la référence de la requête qui les a
  causés ; pas de tableau de bord ni d'export Prometheus ; un serveur éteint n'envoie pas d'alerte ; la cause d'une erreur
  inattendue est journalisée telle que Java la donne et peut, rarement, citer une valeur.

### Deux instances ou plus

Sans session collante : l'API est sans état (jeton porteur). La reprise périodique ne tourne que sur une
instance à la fois (verrou consultatif), la livraison des événements prend chaque événement sous verrou,
l'annuaire est dans la base, les paramètres applicatifs sont lus dans la base une fois par transaction (pas de
cache à invalider). Le stockage `disque` demande un volume partagé par les instances (ou
`DEFAR_FICHIERS_STOCKAGE=base`). Avec compose, `docker compose up -d --scale application=2` demande de
retirer la publication du port 8080 ; le mandataire fourni (profil `https`) répartit alors les requêtes.

### Arrêt propre

`SIGTERM` (forme exec : `java` le reçoit directement, même en PID 1) : les requêtes en cours finissent (`DEFAR_DELAI_ARRET`, 30 s), la reprise périodique s'arrête,
puis le pool de connexions se ferme. Le délai du moteur doit couvrir cette durée : `stop_grace_period: 40s`
dans le compose, `terminationGracePeriodSeconds` d'au moins 40 sous Kubernetes.

## Contrat d'un îlot Java

Une partie « à implémenter » est un fichier `<module>/implementations/spring-react/<Classe>.java` :
la classe publique porte le nom du fichier, que l'atelier tire du dernier segment de l'élément en casse
« Pascal » (`rules.pasDeChevauchement` → `PasDeChevauchement.java`, `cible.fichierIlot`) ;
paquetage `defar.ilots.<module>` (sans tiret), annotation `@Ilot("<module>:<chemin de l'élément>")`,
interface de l'usage (section « Parties à implémenter »), aucun état partagé entre appels, accès aux données
par le contexte seulement. Exemple réel (`examples/gestion-salles/.../PasDeChevauchement.java`) :

```java
package defar.ilots.reservations;

@Ilot("reservations:rules.pasDeChevauchement")
public class PasDeChevauchement implements IlotValidation {
    private static final List<String> CLOSES = List.of("REJETEE", "ANNULEE");

    @Override
    public boolean valider(ContexteIlot contexte) {
        Map<String, Object> reservation = contexte.enregistrement();
        if (!(reservation.get("salle") instanceof Map<?, ?> salle) || reservation.get("debut") == null
                || reservation.get("fin") == null || CLOSES.contains(reservation.get("statut"))) return true;
        long enConflit = contexte.donnees().compter("Reservation", Map.of("and", List.of(
                Map.of("!=", List.of(Map.of("var", "id"), reservation.get("id"))),
                Map.of("==", List.of(Map.of("var", "salle"), salle.get("id"))),
                Map.of("!", Map.of("in", List.of(Map.of("var", "statut"), CLOSES))),
                Map.of("<", List.of(Map.of("var", "debut"), reservation.get("fin"))),
                Map.of(">", List.of(Map.of("var", "fin"), reservation.get("debut"))))));
        return enConflit == 0;
    }
}
```

L'atelier (`npm run implementer`) remet à l'agent le contrat de l'usage par `cible.contratIlot(usage)`.

## Limites connues

- **Circuits ouverts et mise à jour.** Hors d'une mise à jour préparée, une version qui modifie les étapes d'un circuit ne
  démarre pas tant que des demandes l'attendent (« Demandes en cours et mise à jour »). Un circuit gardé reste dans le
  modèle livré même quand plus aucune demande ne le suit
  ([`conception-mise-a-jour.md`](../conception-mise-a-jour.md), M7 et M9).
- Repli en mémoire des listes et des agrégats sur attribut calculé borné à 10 000 candidats (et de la
  recherche simple quand un de ses chemins ne se traduit pas en SQL, voir « Recherche simple »).
- Annuaire : il ne connaît que les personnes qui se sont présentées au moins une fois avec un jeton (ou
  déclarées par la configuration) ; pas de synchronisation avec le fournisseur d'identité (API
  d'administration de Keycloak, SCIM). Les rôles retirés dans le fournisseur restent dans l'annuaire jusqu'à
  la prochaine connexion de la personne (mais un approbateur désigné par rôle ne décide plus dès que son jeton
  ne porte plus le rôle) ; une personne désactivée y reste jusqu'à `DEFAR_ANNUAIRE_CONSERVATION`, ou à la
  main sans ce réglage.
- Éprouvés en CI avec Docker (« Sauvegarder et restaurer ») : `docker load`, `docker compose up`, le `Dockerfile`, HTTPS
  derrière le mandataire fourni, Keycloak compris. Non éprouvés : `podman`, un certificat ACME, plusieurs instances
  derrière le mandataire, le conditionnement `war` en conteneur.

- Minuteurs et appels sortants : la ponctualité dépend de la reprise périodique (`DEFAR_REPRISE`, une minute)
  et un appel est envoyé « au moins une fois » (un service qui ignore `Idempotency-Key` peut recevoir un
  doublon). La lecture synchrone d'un service est hors du champ. Les appels en échec définitif restent dans
  `defar_appel` sans écran d'exploitation : on les lit et les traite en SQL.

## Construire et vérifier

```sh
cibles/spring-react/outils/postgres-local.sh demarrer
export DEFAR_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/postgres?user=defar'
mvn -q -f cibles/spring-react/pom.xml verify
cibles/spring-react/outils/postgres-local.sh arreter
```

Les tests rejouent les vecteurs de conformité du dépôt (`tests/vecteurs/`, lus sur place) : toutes les
expressions en mémoire, et tous les filtres deux fois — en mémoire, puis traduits et exécutés sur
PostgreSQL ; les vecteurs d'agrégats deux fois aussi, en SQL et en mémoire. Sans `DEFAR_TEST_JDBC_URL`, les tests qui demandent une base sont ignorés et le signalent.

Application d'essai et comparaison avec le moteur de référence :

```sh
cibles/spring-react/outils/essai-gestion-salles.sh            # http://127.0.0.1:18201, personas du jeu d'essai
npm run scenarios -- examples/gestion-salles --catalogue examples/catalogue --url http://127.0.0.1:18201
cibles/spring-react/outils/essai-suivi-achats.sh              # http://127.0.0.1:18202
npm run scenarios -- examples/suivi-achats --catalogue examples/catalogue --url http://127.0.0.1:18202
cibles/spring-react/outils/essai-conges.sh                    # http://127.0.0.1:18203 (application du pilote)
npm run scenarios -- examples/conges --catalogue examples/catalogue --url http://127.0.0.1:18203
cibles/spring-react/outils/comparer-avec-reference.sh         # mêmes requêtes aux deux serveurs, écarts classés
cibles/spring-react/outils/comparer-avec-reference.sh --projet conges   # idem sur conges (ou suivi-achats)
npm run fabriquer -- examples/epreuve-primitives --catalogue examples/catalogue --cible spring-react --sortie build/epreuve
```

`--sans-historique` n'est plus utile contre le socle, qui sert l'historique des actes du cycle de vie depuis
l'étape 2 du chantier 18 (voir « Historique des actes ») et déclare `historique: true` dans son contrat : la
chaîne de fabrication rejoue les constats `history` au rang 3. L'option reste pour une application qui ne le sert
pas. `outils/modeles-de-test.sh` se relance en entier : il régénère aussi les OpenAPI par persona
d'`EcartsDuContratTest` (`socle/src/test/resources/defar/gestion-salles/openapi/`, route `…/{id}/_history` et
schéma `EntreeHistorique` compris) et `parametres/`.

L'application d'épreuve des primitives (`examples/epreuve-primitives`, modèle `/2`) se fabrique comme les
autres ; les tests du socle `PrimitivesEnProductionTest` (deux moteurs de production sur une base),
`PrimitivesALEssaiTest`, `ClientHttpTest` et `MigrationTest` (mise à niveau d'une base en version 3)
couvrent ce que la chaîne de fabrication, qui ne joue qu'une application à l'essai, ne voit pas.

Migrations de bout en bout (dossier temporaire, base neuve, tout est effacé à la fin) :

```sh
node cibles/spring-react/outils/renommages-bout-en-bout.mjs   # gestion-salles fabriquée cinq fois : 24 contrôles
```

Le script copie gestion-salles, ajoute `Salle.remarque` (V2), la renomme `note` par une proposition acceptée
du registre (V3 : `RENAME COLUMN`, valeur gardée dans la base), retire `note` et ajoute une autre `remarque`
(V4 : aucun renommage rejoué, une décision « À DÉCIDER » sur `note`, que le script tranche comme l'analyste :
colonne gardée), puis retire `remarque` et remet un `note` sans rapport (V5 : pas de `RENAME`, la seule
décision en attente de l'historique est celle de V5, sur `remarque` ; `--strict` sort 3 en la nommant). V1 à
V4 sont appliquées par `psql` à une base neuve, une transaction par fichier, chacune seulement si elle ne porte
plus de marque « À DÉCIDER » (la règle du callback Flyway, vérifiée par `decisionsEnAttente`) ; `--sans-base`
s'en passe. L'intégration continue joue ce script (job `migrations`)
et `parcours-keycloak.mjs` (job `keycloak`, Keycloak épinglé par `DEFAR_KC_VERSION` et mis en cache).

La comparaison différentielle couvre aussi les agrégats : pour chaque entité et chaque persona, comptes
simples, par relation, par période, par valeur avec `limit`, mesures numériques et bornes, deux
regroupements, et des refus (colonne mal formée, type incompatible).
