# Conception : reprise de données depuis un ancien outil

Document de conception du 14 décembre 2026. **Statut : retenue par délégation le 14 décembre 2026, puis validée avec amendements par Ismaël le 15 décembre 2026 (section 0, qui l'emporte sur la suite là où elles diffèrent) ; ses deux règles restées à relire tranchées le 18 décembre 2026 (section 0.9).** Chaque recommandation de la section 1 est écrite pour être retenue telle quelle. Révisé le même jour après relecture : niveau d'export, mise à jour bornée, droits de la rubrique, cloisonnement, OpenAPI, ordre sans différé.

Il traite le **chantier 3**, reprise de données, au rang 7 de l'ordre validé le 8 décembre 2026 ([`programme-version-utilisable.md`](programme-version-utilisable.md), l. 19 : « chantiers 2 et 3, rapports et reprise, conçus ensemble et réalisés dans cet ordre »). Il est le second des deux documents de la décision 3 du programme (l. 69-70). Le premier, [`conception-documents.md`](conception-documents.md), a tranché les décisions communes : ressources non JSON et leurs emplacements (décision 15), bibliothèques (décision 16), noyau ou catalogue (décision 18), capacités (décision 19), outillage (décision 20), et ce qu'il laisse au 3 (section 15). **Ce document ne les rouvre pas** ; il les applique et tranche ce qui lui revient.

**Sources.** Les conceptions retenues donnent la forme : [`conception-parametres.md`](conception-parametres.md), [`conception-cloisonnement.md`](conception-cloisonnement.md), [`conception-primitives.md`](conception-primitives.md), [`conception-capacites.md`](conception-capacites.md), [`conception-edition-directe.md`](conception-edition-directe.md). Le programme donne les constats du chantier 3 (section « 3. Reprise de données », l. 111-122), les affirmations à corriger (l. 257) et la contradiction « L'état ne change que par une transition » (l. 274). L'analyse du second pilote, [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), donne les décisions 17 et 18 (données du personnel, `upsert/1`). La note « seize chantiers », qui contenait la feuille de route propre au chantier 3, n'est pas dans le dépôt ([`conception-edition-directe.md`](conception-edition-directe.md):87) : elle n'est connue qu'à travers le programme.

**Proportion.** Le second pilote n'attend pas ce chantier : « À ne pas attendre : 3, … ; l'addendum `upsert/1` » (analyse, l. 188). Ses fiches du personnel sont chargées comme données de référence puis tenues à la main (décision 17, l. 66-67). La première version se borne donc à ce qu'une mise en service demande : faire entrer une fois, par lots contrôlés, les enregistrements d'un ancien outil exportés en CSV ou en xlsx. Ni synchronisation, ni pièces jointes, ni historique de l'ancien outil, ni traitement en arrière-plan (section 16).

**Mesures.** Faites le 14 décembre 2026 hors du dépôt, sur une copie de `suivi-achats` chargée par le moteur de référence (Node 22, 4 cœurs), avec des lignes budgétaires fictives (script dans le dossier de travail de la session) :

| Chemin | 1 000 lignes | 5 000 | 10 000 | 20 000 |
|---|---|---|---|---|
| `charger` (sans contrôle) | 39 ms | 282 ms | 859 ms | 3 250 ms |
| `creer` par le système, validation sans la contrainte `unique` à trois champs (retirée par le script), avec un attribut `unique` | 72 ms | 2 141 ms | 8 228 ms | — |
| le même, sans l'attribut `unique` | 33 ms | — | 198 ms | — |

Une seconde passe de relecture a reproduit les mêmes ordres de grandeur (71 ms, 7 550 ms et 188 ms). Les deux premiers chemins croissent comme le carré du nombre de lignes : `charger` cherche chaque clé dans toute la liste en attente (`attente.find`, `moteur.js`:1651), et le contrôle d'unicité parcourt toute la table pour chaque ligne (`autres()`, `moteur.js`:925, appelé par attribut `unique`, l. 958, et par contrainte `unique` composée, l. 991). Le reste est linéaire. Le script retire la contrainte composée de `LigneBudgetaire` : avec elle, chaque ligne la parcourrait une seconde fois, toujours en temps quadratique. `spring-react` n'a pas été mesuré (section 10). Les numéros de ligne sont ceux du commit `1ce6e17`.

**Projets.** Les sept projets d'exemple (dont `epreuve-documents`, ajouté par le premier document) restent valides, et ce chantier ne change pas leurs scénarios. Aucun fichier de modèle de `guichet-epreuve` ne change. Un projet d'épreuve fictif s'ajoute (section 14). `cibles/dotnet-react` n'est pas touchée : tout ce qui suit y est **à reprendre à sa reprise**.

**Confidentialité.** Tous les exemples sont fictifs. Aucun fichier réel d'un ancien outil n'entre dans le dépôt, ni dans un projet, ni dans le studio (décision 11). Les fichiers d'import d'essai du dépôt sont écrits à la main ou produits par script, avec des valeurs fictives. La décision 1 du pilote n'est pas abordée.

## 0. Arbitrages d'Ismaël du 15 décembre 2026

Ismaël a relu les 21 décisions le 15 décembre 2026. Cette section les intègre ; **elle l'emporte sur les sections 1 à 18 là où elles diffèrent**, et chaque endroit amendé y renvoie. Le cadre reste celui d'une première version simple, sécurisée, vérifiable et évolutive : ces arbitrages ne demandent pas d'étendre le périmètre immédiat aux capacités futures qu'ils évoquent (section 0.6).

**Orientation.** Le chantier 3 est une **reprise ponctuelle** d'un ancien outil à la mise en service. L'import régulier, la synchronisation avec un ERP et les migrations entre versions sont d'autres besoins, à concevoir à part ; la reprise ne devient pas un ETL généraliste.

### 0.1 Statut de chaque décision

| Décision | Statut | Ce qui change |
|---|---|---|
| 1. Entité visée, niveau d'export | validée sans changement | Précisé : l'export en `write` est une autorisation contractuelle du fournisseur, pas un droit des utilisateurs ; il n'exempte d'aucune règle du module fournisseur. |
| 2. Formats et correspondance déclarés | validée sans changement | Rien n'est deviné ; aucune formule n'est recalculée ; une formule sans valeur en cache est signalée (`formule-sans-valeur`, déjà réalisé à l'étape 1) ; macros, contrôles ActiveX, DOCTYPE et entités XML refusés (réalisé). |
| 3. Identité et références | validée sans changement | Aucune identité par numéro de ligne, rien de créé implicitement, deux passes (références indépendantes de l'ordre du fichier), boucles signalées (`cycle`), supprimé jamais ranimé : déjà dans la conception. |
| 4. Contrôle à blanc, application tout ou rien | **amendée** | Le lot contrôlé est lié à l'opérateur et au plan d'effets ; l'application rejoue tout et refuse un plan qui a changé (0.2). |
| 5. Règles et exemptions | **amendée** | Une structure vide sur une entité cloisonnée devient un refus de la ligne, sauf autorisation déclarée ; liste des contrôles jamais exemptables ; exemptions visibles partout (0.2). |
| 6. États et circuits | renforcée | L'auteur d'origine n'est jamais présenté comme auteur authentifié ; circuit marqué « issu d'une reprise » ; circuit sans approbateur éligible refusé ; aucun passage automatique (0.2). |
| 7. Audit, historique, référence séquentielle | validée sans changement | Les compteurs restent transactionnels et sûrs en concurrence (`INSERT … ON CONFLICT … RETURNING`, avancés en dernier) ; la marque `_import` et le journal des lots restent consultables pendant toute la conservation. |
| 8. Droit et fenêtre | renforcée | Fenêtre fermée par défaut (déjà) ; autorisation sur toutes les routes, lecture comprise ; ouverture et fermeture journalisées avec leur motif (0.2). Console d'administration à chaud : plus tard. |
| 9. Répétable et idempotente | **amendée** | Les états modifiables (`editableStates`) ne sont plus levés par défaut ; correction d'un enregistrement clos par une option distincte, déclarée, motivée et visible ; compositions limitées aux cas sûrs (0.2). |
| 10. Volumes | renforcée | Les limites comptent les lignes de composition ; les cibles de temps sont des cibles de qualification mesurées sur une configuration documentée, avec de la concurrence ; pas de fausse barre de progression (0.2). |
| 11. Fichiers d'essai fictifs, fichier réel hors du projet | validée sans changement | Précisé : le fichier réel n'est jamais écrit sur disque par l'application, ni dans une trace technique (0.2). |
| 12. Page générique du client | validée, maquettes d'abord | Parcours complet du brief UX-R1 (prérequis et ordre, compte rendu téléchargeable, confirmation) ; maquettes Claude Design validées avant la page définitive (0.4, 0.5). |
| 13. Vérification, pas d'approbation au bon | validée sans changement | Le bon distingue conformité de la déclaration, vérification sur données fictives et validation d'exploitation du fichier réel ; jamais « fichier réel vérifié ». La confirmation humaine avant application devient un élément du contrat (0.2, décision 4). |
| 14. Outillage du studio | validée, maquettes d'abord | Brief UX-R2 ; l'assistant ne propose une correspondance que depuis l'inventaire fictif autorisé, et l'analyste la valide (0.5). |
| 15. Chemin propre à la reprise | renforcée | Validations communes mutualisées ; aucun effet externe, extensions comprises ; écriture métier et preuve durable dans la même transaction ; SAVEPOINT mesurés (0.2). |
| 16. Identifiants ordinaires | validée sans changement | Ancien identifiant dans un attribut dédié ; jamais de réactivation ni de remplacement silencieux. |
| 17. Stockage | **amendée** | Aucune valeur brute de cellule dans les erreurs ; détails d'erreur séparés des preuves durables ; numéro de version des tables fixé à la réalisation (0.2). |
| 18. Lecteurs | validée, réserve levée par l'étude | Étude des bibliothèques faite (0.3) : le lecteur borné fait maison est gardé, ses garanties étant démontrées par les vecteurs. |
| 19. Capacité `import` | validée sans changement | Routes, métadonnées et écrans exposés seulement si une reprise est déclarée et permise ; une cible qui ne sait pas l'exécuter ne l'accepte jamais en silence (rang 0 de la fabrication). |
| 20. `upsert/1` hors du chantier | validée sans changement | La résolution de l'identité, des références, la comparaison des valeurs, la détection de l'inchangé et la mise à jour ciblée vivent dans un module commun que `upsert/1` reprendra (0.2). |
| 21. Ordre de réalisation | validée, jalons ajoutés | Référence avant `spring-react` ; jalons de maquettes et de qualification (0.4). |

### 0.2 Ce qui change dans les contrats

**Lot contrôlé lié à l'opérateur, au fichier, au modèle et au plan (décision 4).**

- Le lot `checked` garde : l'empreinte du fichier (`file.sha256`), l'empreinte du modèle résolu (`model`), l'empreinte canonique de la déclaration de la reprise (`declaration`), l'opérateur (`by`) et l'**empreinte du plan** (`plan.sha256`).
- Le **plan** est la liste ordonnée, ligne par ligne, de l'issue prévue et de sa cible : `{ line, outcome, entity, record, version }`, où `record` et `version` désignent l'enregistrement existant pour `updated` et `unchanged` et valent `null` pour `created`. Son empreinte est celle de sa forme canonique (`jsonCanonique`).
- `POST …/runs/{id}/apply` porte, en plus du fichier, le champ `plan` : l'empreinte du plan que l'opérateur a lu et confirmé. C'est la forme contractuelle de la confirmation humaine (décision 13) : sans lui, `400` ; différent de celui du lot, `409 import-plan-changed`.
- Nouveaux refus de l'application, dans cet ordre, après les contrôles 1 à 5 de la section 7 : lot inconnu (`404`) ; lot d'un autre opérateur (`403`, `import-not-yours`) ; lot déjà appliqué (`409`, `import-applied`) ; empreinte du fichier (`409`, `import-file-changed`) ; empreinte du modèle ou de la déclaration (`409`, `import-stale`) ; lot avec refus (`409`, `import-has-rejections`) ; plan confirmé différent (`409`, `import-plan-changed`).
- Puis **tout est rejugé** dans la transaction : droits, fenêtre, conversions, identité, unicité, règles, portée. Si une ligne est refusée : `422 import-rejected`. Si aucune ne l'est mais que le plan rejugé diffère du plan contrôlé (une création devenue mise à jour, un inchangé devenu modifié, une version cible qui a bougé) : la transaction est annulée, `409 import-plan-changed` avec les lignes concernées (numéro, issue prévue, issue rejugée, sans valeur), et l'opérateur doit refaire un contrôle. Tout écart compte : la règle « significatif » la plus simple et la plus sûre est « différent ».
- Le contrôle à blanc n'a aucun effet métier ni externe ; il n'écrit que le journal d'administration (le lot et ses lignes).
- Aucun import partiel : inchangé.

**Exemptions et contrôles jamais exemptables (décision 5).**

- Seuls restent exemptables `notInPast` d'un membre repris et les règles `validation` nommées de l'entité du module (décision 5 inchangée sur ce point). Ne sont **jamais** exemptables, par construction (ce sont des contrôles du noyau, pas des règles nommées) : les droits et l'autorisation, l'intégrité référentielle (relations et compositions), l'unicité (attributs, contraintes composées, identité), le type et les bornes du domaine, les gardes de l'organisation (`execution.md`:112-116), et les règles du module fournisseur d'une entité de dépendance (`reprise-exemption`).
- Les exemptions sont visibles dans la fiche de la reprise du studio, dans le lot (`exemptions`, liste des membres et règles exemptés, reprise dans le compte rendu téléchargeable) et dans la section « Reprise de données » du bon (réserve nommée).
- **Cloisonnement** : une ligne d'une entité cloisonnée dont la structure est vide est **refusée** (`hors-de-toute-portee`, erreur de ligne), sauf si la reprise déclare `"unscoped": "allow"`. Cette autorisation est une réserve au bon et un avertissement de ligne au compte rendu. La structure n'est jamais déduite de l'opérateur (inchangé).
- Les validations propres à l'application, y compris une règle `toImplement`, sont appelées au contrôle à blanc et à l'application. Leur contrat est la lecture seule : elles reçoivent un contexte sans écriture ni appel sortant (`docs/execution.md`, parties à implémenter), et la transaction du contrôle est annulée. La famille `reprise` vérifie qu'un contrôle à blanc ne laisse aucune trace.

**Circuits ouverts par une reprise (décision 6).**

- `openCircuits.author` devient l'**auteur d'origine déclaré** : il sert à écarter cette personne des approbateurs (séparation des tâches) et s'affiche comme « auteur d'origine (déclaré par la reprise) ». L'ouvreur authentifié du circuit est l'opérateur : `openedBy` = opérateur, `declaredAuthor` = personne du fichier, `source: "import"` sur l'ouverture. L'entrée d'historique `created` reste au nom de l'opérateur.
- Les approbateurs sont désignés par les règles en vigueur à l'instant de la reprise (inchangé).
- Une ligne dont une étape à ouvrir n'a aucun approbateur éligible est refusée (`circuit-sans-approbateur`), quel que soit `onNoApprover` : `skip` passerait l'étape automatiquement, `block` laisserait un circuit en attente sans personne. Une ligne dont une étape se passerait dès l'ouverture (`when` fausse) est refusée comme avant (`circuit-franchi`). Aucun passage automatique d'étape à l'ouverture.
- L'état d'un enregistrement existant n'est jamais changé (`etat-modifie`, inchangé).

**Fenêtre (décision 8).**

- Toutes les routes `/api/imports…`, lecture du journal et du compte rendu comprises, exigent un rôle de la session qui cite la reprise ; l'OpenAPI ne les décrit qu'à ce rôle (inchangé).
- Fermée par défaut. Fenêtre fermée : le journal et les comptes rendus restent lisibles.
- `spring-react` lit, à côté de `DEFAR_REPRISE_DE_DONNEES_JUSQUA`, un motif obligatoire pour ouvrir (`DEFAR_REPRISE_DE_DONNEES_MOTIF`, par exemple la référence de la décision d'exploitation). Sans motif, la fenêtre reste fermée et le démarrage le dit. À chaque démarrage où la fenêtre ou son motif changent, une ligne est écrite dans `defar_reprise_fenetre` (instant, jusqu'à, motif, hôte) ; chaque lot recopie la fin et le motif de la fenêtre. L'ouverture et la fermeture sont ainsi auditables et rattachées à une décision. Une console d'administration à chaud reste hors du chantier (0.6).

**Existant, états clos et compositions (décision 9).**

- Identique : `unchanged` (inchangé). Différent : refusé `existe` par défaut ; `onExisting: "update"` explicite pour modifier, seulement un enregistrement écrit par la même reprise et intact depuis (`modifie-depuis`) ; jamais une donnée saisie dans l'application ; l'état ne change jamais.
- **États clos** : la mise à jour respecte désormais `editableStates`. Un enregistrement repris dans un état non modifiable est refusé (`etat-clos`).
- **Correction historique exceptionnelle**, forme proposée : `"correctClosed": { "reason": "Erreurs de saisie de l'ancien registre, ticket EXPL-12" }` dans la déclaration, admis seulement avec `onExisting: "update"` (sinon `reprise-correction`), motif obligatoire et non vide. Elle lève `editableStates` pour les seuls enregistrements que cette reprise a écrits et que rien n'a touchés depuis. Elle est visible : réserve nommée au bon (avec le motif), issue `updated` marquée `closedCorrection: true` au compte rendu, `_import.outcome` à `corrected` sur l'enregistrement. L'état ne change toujours pas.
- **Compositions, en V1 les seuls cas sûrs** : création d'un parent avec ses lignes ; parent et lignes égaux → `unchanged` ; mise à jour des membres du parent si ses lignes sont égales. Des lignes différentes sur un existant sont **refusées** (`composition-differente`), même avec `onExisting: "update"`. Le remplacement en bloc est différé (0.6) : vérifier que chaque ligne enfant est intacte demande de suivre la version de chaque enfant, ce qui n'est pas simple en V1.

**Volumes et traitement (décision 10).**

- 10 000 lignes par lot, **lignes de composition comprises** (somme des lignes des deux feuilles) ; 10 Mio ; 100 Mio décompressés.
- 10 s (référence) et 60 s (`spring-react`) sont des **cibles de qualification** : mesurées par le banc de la reprise sur une configuration documentée dans le compte rendu de mesure (processeur, mémoire, version de PostgreSQL), avec une session de lecture et une session d'écriture concurrentes pour `spring-react`.
- Pendant le traitement, la page montre l'étape en cours sans pourcentage inventé ; pas d'infrastructure asynchrone.

**Fichier réel et confidentialité (décisions 11 et 17).**

- Le fichier reçu est lu en mémoire (au plus 10 Mio) et n'est jamais écrit sur disque : dans `spring-react`, le seuil d'écriture du multipart sur disque est porté au-dessus de la taille maximale, et le tableau d'octets est effacé après usage, succès, échec ou interruption compris. L'application en rejoint le fichier à l'application (il est renvoyé et comparé par empreinte), jamais conservé entre les deux. Le nom du fichier n'est pas gardé.
- Aucun message d'erreur, de compte rendu ou de trace technique ne cite une valeur de cellule : numéro de ligne, colonne, chemin, code et message fixe seulement (réalisé pour les lecteurs et conversions à l'étape 1 ; à tenir pour toutes les erreurs de ligne, dont celles de la validation commune, rendues par un message sans valeur sur le chemin de la reprise).
- Séparation logique : les **preuves durables** (`defar_reprise` : lot, empreintes, plan, comptes ; `defar_reprise_ligne` : ligne, issue, entité, enregistrement, version) ne contiennent aucune donnée métier ; les **détails d'erreur** (colonne, chemin, code, message) vont dans `defar_reprise_erreur`, que la purge du chantier 23 pourra vider sans toucher la provenance ni l'idempotence.
- Le compte rendu téléchargeable (CSV, `GET …/runs/{id}/report`) suit les mêmes droits que le journal et ne contient que ces informations.
- Numéro de version des tables du système : la version qui suit celle de `Schema.VERSION_SYSTEME` au moment de l'étape 3 (9 si aucune autre migration n'est venue d'ici là).

**Effets externes et cohérence (décision 15).**

- Sur le chemin de la reprise, aucun événement, notification, abonnement, minuteur armé ni appel sortant, y compris par une partie à implémenter : le contexte de reprise retire ces capacités (dans `spring-react`, un appel sortant ou une émission sous ce contexte lève une erreur qui refuse la ligne, jamais en silence).
- Le lot `applied`, ses lignes et la marque `_import` s'écrivent **dans la même transaction** que les écritures métier : pas d'écriture métier sans preuve, ni de preuve sans écriture. Le lot `checked` et le lot `rejected` gardent leur propre journal, hors de la transaction annulée (inchangé).
- La validation commune (types, bornes, unicité, règles) est appelée telle quelle, avec le seul juge d'unicité par index en option (inchangé) ; le coût des SAVEPOINT est mesuré à l'étape 3, repli en section 18.

**Ordre des reprises (décision 12).** `GET /api/imports` donne, pour chaque reprise, `after` : les reprises du même module dont elle cite l'entité par une relation reprise (déduit du modèle, sans clé nouvelle), et `lastApplied` (instant et comptes du dernier lot appliqué). C'est une indication : rien n'empêche d'appliquer dans un autre ordre si les données de référence existent déjà ; une référence manquante reste refusée ligne par ligne (`reference`).

**Mutualisation avec `upsert/1` (décision 20).** L'identité par clé métier, la résolution des références par index, la comparaison des valeurs, la détection de l'inchangé et la mise à jour ciblée vivent dans `src/execution/identite.js` (et sa correspondance Java), sans rien de propre à la reprise ; les droits et les événements d'une synchronisation se concevront à part.

### 0.3 Étude des bibliothèques xlsx (décision 18)

Faite le 15 décembre 2026 sur les six classeurs fictifs de `tests/vecteurs/fichiers/`, dont le classeur piégé (101 Mio décompressés), le classeur à macros et celui à DOCTYPE :

| Bibliothèque | Licence, dépendances | `npm audit` | Constats |
|---|---|---|---|
| exceljs 4.4.0 | MIT, 193 paquets | 2 avis « high » (unzipper, Zip Slip ; archiver), 6 modérés | ferait échouer `npm audit --audit-level=high` en CI |
| xlsx (SheetJS) 0.18.5 sur npm | Apache-2.0 | 1 « high » (pollution de prototype, ReDoS) | les versions corrigées ne sont plus publiées sur npm |
| @e965/xlsx 0.20.3 | copie non officielle | 0 | dernière publication en juillet 2024, mainteneur tiers |
| xlsx-populate 1.21.0 | MIT, 19 paquets (jszip, sax, lodash) | 0 | peu maintenue, sans borne de décompression |
| read-excel-file 9.3.28 | MIT, 7 paquets | 0 | lit le classeur piégé sans aucune borne ; formule sans cache et cellule `#N/A` rendues `null` en silence ; classeur à macros accepté ; DOCTYPE non refusé ; dates devinées d'après le style |

Aucune ne donne les garanties demandées sans couche à nous : borne de décompression, refus explicite des formules sans valeur, des macros et du DOCTYPE, nombres lus bruts, aucune date devinée. **Recommandation retenue : garder le lecteur borné fait maison** (`src/tableur/`, environ 330 lignes pour le zip et le classeur), parce que son périmètre est étroit (lecture seule de valeurs en cache, pas de styles, pas d'écriture), que ses garanties sont démontrées par les vecteurs et les classeurs piégés, et qu'il n'ajoute aucune dépendance. Côté Java, POI (`ZipSecureFile`, analyseur XML durci) rejouera les mêmes vecteurs à l'étape 3 ; tout écart est un défaut d'un des deux moteurs. Aucune exception d'audit n'est demandée. Repli si un défaut grave apparaissait : reprise en CSV d'abord, le xlsx (et donc les compositions) ensuite.

### 0.4 Jalons

L'ordre de la section 15 est gardé (référence avant `spring-react`) ; aucune notion n'entre dans un schéma avant sa sémantique, sa validation, son exécution par la référence et ses tests. Trois jalons s'ajoutent :

1. **Maquettes de la page « Reprise de données »** (brief UX-R1) validées par Ismaël avant la page définitive du client : l'étape 2 livre la déclaration, le validateur, l'exécution et l'API dans la référence ; la page du client suit la validation des maquettes.
2. **Maquettes de l'éditeur de reprises du studio** (brief UX-R2) validées avant l'étape 5.
3. **Qualification** avant de déclarer le chantier réalisé : performance (cibles de 0.2), sécurité (classeurs piégés, fichiers malformés, droits et fenêtre sur toutes les routes), concurrence (deux lots, saisie concurrente, lecture pendant un lot), confidentialité (aucune valeur dans les messages, journaux techniques et comptes rendus ; aucun fichier sur disque).

Les projets d'exemple, leurs scénarios et le banc du studio restent inchangés ; `dotnet-react` reste en pause.

### 0.5 Critères d'acceptation et tests ajoutés

En plus de la section 17 :

- application par un autre opérateur → `403 import-not-yours` ; application sans `plan` → `400` ; avec un plan différent → `409 import-plan-changed` ;
- une création devenue mise à jour entre le contrôle et l'application (enregistrement saisi entre-temps) → `409 import-plan-changed`, rien d'écrit, lot `rejected` journalisé ; une version cible qui bouge → idem ;
- déclaration de la reprise modifiée entre le contrôle et l'application → `409 import-stale` ;
- entité cloisonnée, structure vide → ligne refusée `hors-de-toute-portee` ; avec `"unscoped": "allow"` → ligne reprise, avertissement, réserve au bon ;
- circuit dont une étape n'a pas d'approbateur, avec `onNoApprover: "skip"` puis `"block"` → ligne refusée `circuit-sans-approbateur` ; `openedBy` vaut l'opérateur, `declaredAuthor` la personne du fichier ; l'historique ne présente jamais la personne du fichier comme auteur ;
- mise à jour d'un enregistrement repris clos → `etat-clos` ; avec `correctClosed` → `updated`, `closedCorrection: true`, `_import.outcome` à `corrected`, réserve au bon avec le motif ; `correctClosed` sans `onExisting: "update"` ou sans motif → `reprise-correction` au validateur ;
- composition différente sur un existant, avec ou sans `update` → `composition-differente` ;
- lot de 6 000 parents et 4 001 lignes enfants → `lot-trop-grand` ;
- partie à implémenter qui tente un appel sortant ou une émission pendant une reprise → ligne refusée, rien d'émis ;
- lot `applied` absent si la transaction métier est annulée, et inversement (panne simulée entre les deux écritures dans `spring-react`) ;
- aucun message de `defar_reprise_erreur`, du compte rendu téléchargeable ni des journaux techniques ne contient une valeur de cellule du fichier d'essai (recherche de chaque valeur de plus de deux caractères) ; aucun fichier temporaire créé pendant une requête de reprise (`spring-react`) ;
- `defar_reprise_fenetre` reçoit une ligne quand la fenêtre change, aucune sinon ; fenêtre sans motif → fermée ;
- famille `reprise`, modèles altérés en plus : moteur qui applique un plan changé ; qui laisse appliquer un autre opérateur ; qui reprend une structure vide sans `unscoped` ; qui ouvre un circuit sans approbateur ; qui corrige un enregistrement clos sans `correctClosed` ; qui met un message avec une valeur de cellule.

Nouveaux codes : de ligne `formule-sans-valeur` (réalisé), `circuit-sans-approbateur`, `etat-clos`, `composition-differente`, et `hors-de-toute-portee` qui passe d'avertissement à erreur ; de lot `import-not-yours`, `import-plan-changed` ; du validateur `reprise-correction`. Nouvelles clés de la déclaration : `unscoped`, `correctClosed`.

### 0.6 Capacités explicitement différées

Hors de la première version, sans qu'aucune ne soit refermée par elle :

- import régulier, synchronisation avec un ERP, `upsert/1`, migrations entre versions (chantier 8), tout traitement de type ETL ;
- console d'administration pour ouvrir la fenêtre à chaud ;
- traitement asynchrone, lots au-delà des limites ;
- remplacement des lignes d'une composition existante ;
- recalcul de formules, exécution de macros ou de références externes ;
- création implicite de références, structures ou personnes ;
- approbation de la correspondance dans `signoffs.json` ;
- `.xls`, ODS, autres encodages, pièces jointes, historique et documents de l'ancien outil ;
- purge des comptes rendus (chantier 23) ;
- lecture des classeurs xlsx et reprise des compositions (lignes d'une seconde feuille), voir 0.8 ;
- `dotnet-react`.

### 0.7 Précisions incompatibles ou disproportionnées, et alternatives

- **Revérifier, pour un remplacement de composition, que chaque ligne enfant est intacte** : les lignes enfants n'ont pas d'identité déclarée dans le fichier ; il faudrait garder la version de chaque enfant écrit et la relire. Alternative retenue : refuser toute composition différente en V1 (0.2), ce qui couvre le seul cas sûr.
- **Suppression sûre d'un stockage temporaire** : un effacement sûr d'un fichier sur disque n'est pas garanti (journal du système de fichiers, SSD). Alternative retenue : ne jamais écrire le fichier sur disque (lecture en mémoire bornée à 10 Mio, tableau effacé après usage).
- **Aucune exemption de règles de confidentialité obligatoires** : le modèle n'a pas encore de notion de confidentialité (étude du chantier 23). Rien n'est donc exemptable à ce titre aujourd'hui ; la liste des contrôles jamais exemptables (0.2) l'accueillera.
- **Validations `toImplement` sans effet au contrôle à blanc** : la référence en JavaScript ne peut pas isoler complètement une implémentation. Alternative : contrat de lecture seule, contexte sans écriture ni appel, transaction annulée, et vérification par la famille `reprise` ; dans `spring-react`, le contexte de reprise lève une erreur sur tout appel sortant ou émission.
- **Ouverture de la fenêtre liée à une décision d'exploitation** : une variable de configuration ne prouve pas la décision. Alternative : motif obligatoire, journal `defar_reprise_fenetre`, motif recopié dans chaque lot.
- **Cibles mesurées avec concurrence** : la référence traite une requête à la fois ; la concurrence ne se mesure que dans `spring-react`.

Aucune autre précision n'est incompatible avec l'architecture actuelle.

### 0.8 Première version en CSV seul (choix d'Ismaël du 15 décembre 2026, 15 h 29 UTC)

Entre le lecteur xlsx fait maison (recommandé en 0.3) et une première version en CSV seul, Ismaël a choisi **le CSV seul**. Cela l'emporte sur 0.3 et sur les sections 5, 6 et 15 :

- La déclaration n'admet en V1 que `"format": "csv"` ; `"xlsx"` est refusé par le validateur (`reprise-format`, avec un message qui dit « classeur xlsx : pas encore pris en charge, enregistrez l'export en CSV »). L'opérateur enregistre l'export de l'ancien outil en CSV (UTF-8 ou Windows-1252).
- Les **compositions** (`lines`), qui demandaient une seconde feuille, sont **différées** avec le xlsx ; `lines` est refusé en V1 (`reprise-lignes`). Les critères de 0.5 sur les compositions et sur les lignes de détail comptées dans la limite attendent cette version.
- Les fichiers d'import d'essai d'une reprise sont des CSV ; un xlsx déposé sous `imports/` est refusé à l'étape 2 tant qu'aucune reprise ne peut le lire.
- Le lecteur xlsx écrit à l'étape 1 (`src/tableur/zip.js`, `xlsx.js`, classeurs fictifs et vecteurs `xlsx` de `import.json`) reste dans le dépôt, testé mais **non exposé** : aucune route ni déclaration ne l'atteint. Il sera repris, ou remplacé par une bibliothèque qui aurait mûri, quand le xlsx reviendra (avec l'export Excel du chantier 2 ou à la demande du pilote) ; la décision sera alors reprise sur l'étude de 0.3. Si Ismaël préfère qu'il soit retiré d'ici là, c'est une suppression sans autre effet.
- Côté `spring-react`, l'étape 3 n'ajoute pas POI : commons-csv seulement.
- Section 0.6 complétée : xlsx et compositions reprises figurent parmi les capacités différées.

### 0.9 Deux règles relues le 18 décembre 2026

Ces deux règles restaient à relire par Ismaël après la fusion de la PR #1. Le 18 décembre 2026, il a demandé une recommandation pour chacune et son application. Les deux sont **retenues telles quelles, avec une précision chacune** ; aucun principe de la charte n'est modifié ni contourné. Registre : [`decisions/registre.md`](decisions/registre.md), section 3.3.

**Règle 1 : une règle `validation` s'applique toujours d'office, sauf exemption nommée par une reprise, en réserve au bon.** Retenue.

- *Charte.* P-01 : l'exemption est déclarée dans le modèle (`exempt` de `imports.json`), jamais cachée. P-13 : elle ne touche que deux contrôles métier datés ou nommés (`notInPast` d'un membre repris, règles `validation` nommées de l'entité du module) ; droits, portée, intégrité référentielle, unicité, types et bornes, gardes de l'organisation et règles d'un module fournisseur ne s'exemptent jamais (0.2). P-16 : chaque exemption est une réserve nommée au bon, au lot et au compte rendu. P-18 : sans elle, une donnée historique légitime (une date de besoin passée) ne pourrait pas entrer, ou entrerait par `charger`, sans aucun contrôle.
- *Écartés.* Pas d'exemption du tout : on reprendrait moins bien, ou on fausserait les dates. Une exemption générale des contrôles datés : elle cacherait des contrôles sautés. Une exemption par une règle `when` écrite dans chaque règle : elle mêlerait la reprise au modèle métier.
- **Précision : l'exemption ne vaut que pour l'écriture par la reprise.** Elle n'est attachée ni à l'enregistrement ni à la règle. Une modification ordinaire ultérieure rejuge, comme toute modification, les contrôles des membres qu'elle change : la date d'une demande reprise reste libre tant qu'on ne la touche pas, et redevient soumise à `notInPast` si on la change (test `exemption limitée à la reprise` de `tests/execution-reprise.test.js`). Conséquence à connaître : une règle à implémenter (`toImplement`) est rejugée à chaque modification, quel que soit le membre changé ; si on l'exempte, un enregistrement repris qui la viole ne pourra plus être modifié tant qu'il la viole. L'analyste ne l'exempte que si l'implémentation tolère les données historiques. Aucun code ne change.

**Règle 2 : l'entité d'une dépendance ne se reprend que si son module l'exporte en écriture.** Retenue.

- *Charte.* P-09 : le module fournisseur est l'autorité de ses données ; l'export en `write` est son consentement explicite et versionné, sans lequel un module local écrirait dans les données d'un autre hors de tout contrat. P-19 : un module du catalogue ne se personnalise que par ses points d'extension ; d'où l'interdiction de toute exemption sur l'entité d'une dépendance (`reprise-exemption`). P-13 : l'export n'accorde aucun droit ; l'écriture reste accordée par un rôle du module fournisseur, porté par l'opérateur à côté du rôle local qui cite la reprise. P-20 : la règle réutilise le niveau d'export qui existait déjà, sans notion nouvelle.
- *Écartés.* Reprise sur toute entité exportée, même en lecture : l'export en lecture ne voudrait plus rien dire. Reprise réservée aux entités du module : l'organigramme et les fiches du personnel ne pourraient pas se reprendre.
- **Précision : `write` dans `exports.entities` veut dire « le fournisseur admet qu'un module dépendant écrive cette entité par un mécanisme du noyau qui l'exige », aujourd'hui la seule reprise.** Il n'exempte d'aucune règle du fournisseur et ne donne aucun droit aux utilisateurs. Tout autre usage futur (écriture par une réaction ou un service d'un autre module, `upsert/1`) demandera sa propre décision au registre.
- **Écart constaté et corrigé dans les documents.** Les notes de l'étape 2, `metamodele.md` et `CLAUDE.md` disaient que `rh-socle` 1.6.0 (export de `Agent` et `Structure` en `write`) était au catalogue d'exemples. Il n'y est pas : `rh-socle` y est en 1.5.0, en lecture, et `epreuve-reprise` ne reprend que des entités de son module. Le chemin admis n'était éprouvé par aucun test. Il l'est désormais au validateur, par mutation (`entité d'une dépendance exportée en write` et `exemption sur l'entité d'une dépendance exportée en write`, `tests/validateur-reprises.test.js`). L'exécution d'une reprise sur l'entité d'une dépendance (droit venu de deux modules) n'est pas encore éprouvée par un scénario : elle le sera avec la première reprise réelle qui en a besoin, en ajoutant alors un `rh-socle` exporté en `write` au catalogue d'exemples. **Fait le 22 décembre 2026** : `rh-socle` 1.6.0 est au catalogue, exporté en `write`, et `epreuve-reprise` y reprend l'organigramme et les fiches des agents dans les deux moteurs ([`conception-rh-socle-1-6.md`](conception-rh-socle-1-6.md)). Si le `rh-socle` réel du pilote garde ses entités en lecture, l'organigramme et les fiches se chargent comme données de référence (section 18, « Reprise sur une entité du catalogue »).

## 1. Décisions qui reviennent à Ismaël

Les décisions de produit (1 à 14) disent d'abord ce que voient l'opérateur de la reprise ou l'analyste. Les choix techniques (15 à 21) sont retenus sauf objection.

### Décisions de produit

1. **Déclaration : un fichier `imports.json` à la racine du module (noyau), avec une entrée par reprise, nommée `module:nom`.**
   - **Une reprise porte sur une entité de son module, ou sur une entité qu'un module dont il dépend exporte en écriture (`"Agent": "write"` dans `exports.entities` de `rh-socle`). Une entité exportée en lecture seule ne se reprend pas depuis un autre module (`reprise-entite-en-lecture`). Sur l'entité d'une dépendance, aucune exemption n'est admise : tous les contrôles du module fournisseur s'appliquent.**
   - **Elle décrit la source (CSV ou xlsx), l'identité des lignes (décision 3), la correspondance de chaque colonne avec un membre, les valeurs fixes, les états admis, les exemptions et, pour une composition, une seconde feuille.**
   - **Une reprise n'est ni un chargement du jeu d'essai, ni une donnée de référence du modèle, ni une migration entre versions (chantier 8), ni une synchronisation (`upsert/1`) : c'est l'entrée, une fois, dans une application en service, d'enregistrements venus d'un ancien outil (section 4).**

   *Ce qu'on voit.* L'analyste décrit « Demandes de l'ancien registre » : telle colonne donne telle donnée, « Validée » devient l'état « Validée ». L'application en service sait alors lire l'export de l'ancien outil.

   Raison :
   - C'est la forme des paramètres et des documents : un fichier à la racine du module (`conception-parametres.md`, décision 1 ; `conception-documents.md`, décision 6). Une reprise n'appartient à aucune fonctionnalité.
   - La reprise est une notion du noyau, tranchée par le premier document (`conception-documents.md`, décision 18) : elle contourne les transitions et touche aux droits et à l'audit, que seuls les moteurs exécutent.
   - Les fiches du personnel et l'organigramme vivent dans `rh-socle` (analyse, décision 17) : une reprise locale doit pouvoir les viser. Elle ne crée pour autant aucun droit sur une entité étrangère : l'écriture reste accordée par un rôle du module de l'entité (décision 8), puisqu'un rôle n'a de droits que sur les entités de son module (`roles.schema.json`, `entities`).
   - Le niveau d'un export, `read` ou `write`, appartient au modèle (`schemas.md`:43 ; `metamodele.md`:117), mais aucune construction ne s'en sert aujourd'hui : le validateur ne contrôle que la présence de l'entité exportée (`validateur.js`:281 et 369). La reprise est la première écriture d'un module dans l'entité d'un autre ; c'est elle qui donne son effet à ce niveau. L'export en écriture est le consentement du module fournisseur, sans lequel une reprise locale personnaliserait un module du catalogue hors de ses points d'extension (`CLAUDE.md`).
   - Une exemption lèverait un contrôle que le module fournisseur a posé (son `notInPast`, ses règles `validation`) sans passer par un point d'extension (`rules.X: override`) : elle est donc refusée sur l'entité d'une dépendance.
   - `rh-socle` 1.5.0 exporte `Agent` et `Structure` en lecture (`examples/catalogue/rh-socle/module.json`). Une version 1.6.0 du catalogue d'exemples les exporte en écriture, sans autre changement ; le projet d'épreuve en dépend (section 14). `epreuve-cloisonnement` reste sur 1.5.0.

   Écartés :
   - un type d'élément du catalogue (`import`) sans traducteur : il demanderait une extension de socle et une réserve (`conception-documents.md`, décision 18 ; programme l. 93) ;
   - une reprise déclarée dans `data/` : `data/*.json` contient des lignes, chargées sans contrôle (`execution.md`:59-68), pas une correspondance ;
   - une reprise réservée aux entités du module, qui interdirait de reprendre l'organigramme et les fiches du personnel ;
   - une reprise sur toute entité exportée, même en lecture : le droit viendrait bien d'un rôle du fournisseur, mais l'export en lecture seule ne voudrait plus rien dire ;
   - des reprises déclarées par `rh-socle` lui-même : la correspondance dépend de l'export de chaque ancien outil, que le catalogue ne connaît pas.

2. **Sources : CSV et xlsx, en liste fermée.**
   - **CSV : encodage déclaré (`utf-8`, avec ou sans marque d'ordre des octets, ou `windows-1252`), séparateur déclaré (`;`, `,` ou tabulation), guillemets doublés, fins de ligne CRLF ou LF.**
   - **xlsx : une feuille nommée ; on lit les valeurs en cache, jamais une formule.**
   - **Dans les deux cas, les colonnes se désignent par le texte de leur en-tête, sur une ligne d'en-tête déclarée. Une colonne déclarée absente rend le fichier illisible ; une colonne non déclarée est ignorée et nommée au compte rendu.**
   - **Chaque cellule se convertit selon le type du membre, par des règles fermées et des formats déclarés : format de date, séparateurs décimal et de milliers, textes du vrai et du faux, table des valeurs d'une énumération (section 6).**

   *Ce qu'on voit.* L'opérateur dépose l'export tel que l'ancien outil le produit. Une date « 03/02/2027 » ou un montant « 1 250,50 » est compris parce que l'analyste l'a déclaré, jamais deviné.

   Raison :
   - Ce sont les deux formats que produit un ancien outil de gestion et qu'ouvre un tableur. Le premier document a retenu, pour les deux, des lecteurs faits maison en Node et commons-csv et POI en Java (décision 16).
   - Un export « CSV » d'un tableur francophone est souvent en Windows-1252 : `TextDecoder('windows-1252')` le décode en Node (essai : « é€œ ») et Java a ce jeu de caractères.
   - Deviner l'encodage, le séparateur ou le format d'une date donnerait deux résultats différents selon le moteur et selon le fichier : `03/02/2027` est le 3 février ou le 2 mars.
   - Une formule recalculée dépendrait du moteur de calcul ; la valeur en cache est ce que l'utilisateur de l'ancien outil a vu.
   - Les en-têtes sont ce que l'opérateur reconnaît ; une position de colonne casse dès qu'une colonne est ajoutée à l'export.

   Écartés : ODS, l'ancien format binaire `.xls`, JSON et XML ; la détection d'encodage ; la désignation des colonnes par leur lettre ou leur rang.

3. **Identité et références.**
   - **Chaque ligne désigne son enregistrement par une identité déclarée (`match`) : la clé métier de l'entité (par défaut), un attribut `unique`, ou les champs d'une contrainte `unique` de l'entité (`["agent", "annee"]`). Une reprise sans identité est refusée au validateur.**
   - **Une relation se renseigne par la clé métier de la cible, comme au chargement : la cible est une ligne du même fichier ou un enregistrement déjà en base. Une cible sans clé métier ne peut pas être lue d'une colonne.**
   - **Rien n'est créé implicitement : une valeur de liste de référence, une structure de l'organigramme ou une personne inconnues refusent la ligne (`reference`). Les listes de référence, l'organigramme puis les fiches se reprennent d'abord, par leurs propres reprises.**

   *Ce qu'on voit.* Pour l'ancien registre, qui n'a pas de clé lisible, l'analyste ajoute un attribut « N° dans l'ancien registre », unique, et le désigne comme identité ; la colonne « Demandeur (matricule) » trouve la fiche de la personne.

   Raison :
   - Sans identité, une reprise rejouée doublerait tout (décision 9).
   - « `["agent","annee"]` n'est pas une clé métier » (programme l. 116 ; `domain.schema.json`:107-110), mais c'est une contrainte `unique` déclarée (`conges/modules/conges/domain.json`:104-110) : l'identité par contrainte couvre ce cas sans changer la clé métier.
   - Le chargement résout déjà les relations par la clé métier, sous sa forme canonique (`execution.md`:64 ; `src/cles.js`) : la même règle donne la même cible sur les deux moteurs.
   - Créer une valeur de référence manquante écrirait des données que personne n'a relues, avec un libellé tiré d'un code.

   Écartés : une identité par le rang de la ligne ; la résolution d'une relation par un autre attribut que la clé ; la création implicite des valeurs manquantes.

4. **Un contrôle à blanc obligatoire, puis une application tout ou rien.** *Amendée le 15 décembre 2026 (section 0.2) : lot lié à l'opérateur et au plan d'effets confirmé, rejeu complet.*
   - **Un lot est un fichier. Le contrôle juge toutes ses lignes et rend un compte rendu ligne par ligne : issue (`created`, `updated`, `unchanged`, `rejected`), et pour une ligne refusée, la colonne, le membre et le code de chaque erreur, avec les codes de l'API (`required`, `format`, `unique`, `reference`…) et quelques codes propres (section 7).**
   - **On n'applique qu'un lot contrôlé sans aucun refus, en renvoyant le même fichier (même empreinte), sur le même modèle. L'application rejuge tout dans sa transaction : au moindre refus, rien n'est écrit.**
   - **Le fichier source n'est pas conservé ; le lot garde son empreinte, ses comptes et son compte rendu.**

   *Ce qu'on voit.* L'opérateur dépose le fichier, lit « 118 lignes à créer, 2 refusées : ligne 7, Catégorie, valeur inconnue », corrige l'export, le dépose de nouveau, puis clique « Appliquer ».

   Raison :
   - Le contrôle à blanc existant ne porte que sur un enregistrement (`contrat-api.md`:104 et 208 ; programme l. 122).
   - Un lot partiellement appliqué laisserait des trous que les lots suivants rencontreraient en références introuvables, et sa correction se ferait à la main, enregistrement par enregistrement.
   - Rejuger dans la transaction couvre ce qui a changé entre les deux appels : un enregistrement saisi entre-temps peut prendre une valeur unique.
   - Conserver le fichier source garderait une copie de l'ancien outil dans l'application, sans usage une fois le lot appliqué.

   Écartés : une application ligne à ligne qui garde les lignes valides ; une application sans contrôle préalable ; la conservation du fichier.

5. **Contrôles : ceux d'une création, plus l'unicité dans le fichier.** *Amendée le 15 décembre 2026 (section 0.2) : structure vide refusée, contrôles jamais exemptables, exemptions visibles.*
   - **Chaque ligne est jugée comme une création ou une modification : formes des valeurs, obligatoires, options des attributs, contraintes du domaine, unicité (en base et entre les lignes du fichier), règles `validation` de l'entité (parties à implémenter comprises), existence des cibles, gardes de l'écriture de l'organisation.**
   - **Deux exemptions seulement, déclarées par la reprise : `notInPast` sur des membres nommés, repris en colonne ou en constante, et des règles `validation` nommées de l'entité. Chaque exemption est une réserve au bon. Aucune exemption sur l'entité d'une dépendance (décision 1).**
   - **Un membre calculé ne se reprend pas. Les valeurs par défaut s'appliquent aux membres non repris, évaluées comme par le système (`currentUser` vaut `null`).**
   - **La structure de rattachement d'une entité cloisonnée n'est jamais prise de l'opérateur : la reprise d'une entité cloisonnée doit reprendre, en colonne ou en constante, le premier membre de son chemin vers l'organisation (`behaviors.dataScope`), sinon le validateur la refuse (`reprise-sans-structure`). Une valeur vide laisse l'enregistrement hors de toute portée restreinte (avertissement `hors-de-toute-portee`).** *Amendé le 15 décembre 2026 : refus de la ligne, sauf `"unscoped": "allow"` (section 0.2).*

   *Ce qu'on voit.* Une demande close l'an dernier se reprend malgré « la date de besoin ne peut pas être dans le passé », parce que l'analyste l'a exemptée et que le bon le dit ; un doublon dans le fichier est signalé sur ses deux lignes ; une demande du site Sud reprise par une opératrice rattachée au site Nord reste au site Sud.

   Raison :
   - `charger` n'en fait aucun (`execution.md`:63 ; `moteur.js`:1074, `sansControle`), et la famille `validation` ne couvre ni l'unicité ni les règles nommées (programme l. 121). La reprise doit faire mieux que les deux.
   - `notInPast` compare à l'horloge de l'application (`execution.md`:72, 243) : il refuserait toute demande ancienne. Les deux exemples à dates (`gestion-salles`, `suivi-achats`) le portent (`reservations/domain.json`:48 ; `achats/domain.json`:73).
   - Une règle de validation peut lire `today` ; seule l'analyste sait si elle vaut pour une donnée historique. Une exemption implicite cacherait un contrôle sauté.
   - Un défaut `currentUser` (`execution.md`:260) ferait de l'opérateur le demandeur de toutes les demandes reprises.
   - À la création, une entité cloisonnée par une relation directe sans défaut prend la structure de l'utilisateur (`moteur.js`:1011-1016, seulement si la session n'est pas celle du système). Pour une reprise, ce serait rattacher chaque demande reprise au site de l'opérateur et la montrer aux rôles de ce site : une fuite entre structures. Évaluer les défauts « comme par le système » l'écarte déjà ; exiger le membre de cloisonnement au validateur l'écarte aussi pour un chemin à plusieurs maillons et rend la règle visible à l'analyste.
   - Une exemption d'un membre non repris serait sans objet ; elle signalerait au bon un contrôle sauté qui ne l'est pas.

   Écartés : la reprise sans contrôle de `charger` ; une exemption générale des contrôles datés ; l'exemption d'une contrainte du domaine ; la structure de l'opérateur par défaut.

6. **États et circuits : l'état s'écrit sans transition, parmi des états admis, et la reprise n'a aucun effet.**
   - **La reprise déclare, pour chaque membre d'état repris, la liste des états admis ; tout autre état refuse la ligne (`etat-non-admis`).**
   - **Aucune transition n'est franchie : pas d'`onComplete` (`set`, `notify`, `emit`, `produce`, `assign`), pas d'événement de cycle de vie, pas de notification, pas d'appel sortant.**
   - **Un état de départ d'une transition à approbation est refusé, sauf si la reprise déclare `openCircuits` avec l'auteur à retenir (`{ "author": "demandeur" }`, une relation vers l'entité des utilisateurs). Le circuit s'ouvre alors à l'instant de la reprise, comme si cette personne avait soumis, sans notification. Une ligne dont le circuit se franchirait dès son ouverture (toutes les étapes passées) est refusée (`circuit-franchi`).**
   - **L'état d'un enregistrement existant n'est jamais changé par une reprise (`etat-modifie`).** *Renforcé le 15 décembre 2026 : auteur d'origine déclaré, jamais authentifié ; `circuit-sans-approbateur` (section 0.2).*

   *Ce qu'on voit.* Les demandes validées ou refusées dans l'ancien outil arrivent closes ; celles en attente arrivent dans la corbeille du chef comme s'il venait de les recevoir, sans courriel ni alerte.

   Raison :
   - Le principe « l'état ne change que par une transition » (programme l. 274 ; titre de la famille `transitions`, `controles.js`:43) est contourné ; l'écrire seulement pour des états nommés le borne, et le moteur refuse déjà l'écriture d'un membre d'état hors système (`moteur.js`:1057-1063 et 1200).
   - Un `onComplete` rejoué écrirait des valeurs, produirait des documents et émettrait des événements pour des actes passés dans l'ancien outil.
   - Un circuit ouvert sans auteur, comme au chargement (`execution.md`:66 ; `workflow.js`:309-337, `openedBy` à `null`), n'écarte personne : le demandeur pourrait être son propre approbateur. L'auteur déclaré rétablit l'exclusion.
   - Un circuit qui se franchit à l'ouverture exécuterait l'`onComplete` de sa transition (`avancer`, `workflow.js`:340 et suivantes) : c'est un effet, donc refusé.
   - Changer l'état d'un enregistrement qui vit dans l'application contournerait ses transitions sur des actes réels.

   Écartés : ouvrir les circuits sans auteur ; refuser tout état d'attente (il faudrait finir chaque demande en cours dans l'ancien outil, ce que l'analyste peut encore choisir en n'admettant pas l'état) ; rejouer les transitions jusqu'à l'état visé.

7. **Audit, historique et référence séquentielle.**
   - **`_audit` n'est jamais falsifié : l'enregistrement est créé par l'opérateur, à l'instant de la reprise.**
   - **Chaque enregistrement écrit par une reprise porte une marque servie à sa lecture : `_import` (reprise, lot, issue, personne, instant).**
   - **Pour une entité qui a un cycle de vie, la création reçoit une entrée d'historique `created` de source `import`, avec l'état écrit (section 8).**
   - **Les dates et les auteurs de l'ancien outil se reprennent dans des attributs déclarés par l'analyste (« Date de la demande d'origine »), jamais dans l'audit ni dans l'historique.**
   - **Une référence séquentielle reprise est gardée telle quelle et unique ; le compteur de sa période est porté au plus grand rang repris. Une référence absente est attribuée à la création si son attribut n'est cité par aucune action `assign`, et reste vide sinon.**

   *Ce qu'on voit.* La fiche d'une demande reprise dit « Reprise de « Demandes de l'ancien registre » le 4 janvier 2027 par Zoé Exemple » ; sa date d'origine est une donnée à part ; la première demande saisie ensuite reçoit le numéro qui suit le plus grand numéro repris.

   Raison :
   - Le premier document l'a posé : « `_audit` n'est jamais falsifié » et une entrée `source: "import"` dit la reprise (`conception-documents.md`, section 15).
   - `_audit` n'existe que sur une entité à audit (`contrat-api.md`:61) et l'historique que sur une entité à cycle de vie (`conception-documents.md`, décision 1) : une marque propre couvre aussi les listes de référence.
   - Des dates d'origine dans `createdAt` rendraient l'audit faux sur l'acte qu'il décrit : l'écriture dans cette application.
   - La règle du compteur est celle du chargement, rendue possible par un format réversible (`conception-documents.md`, décision 4 et section 5, « Ce que la reprise (3) exigera »). Sans elle, la première attribution heurterait l'unicité.
   - « À la création si aucune action ne le cite » est la règle d'attribution du chantier 19 (`conception-documents.md`, section 5) ; une reprise ne franchit pas la transition qui porte `assign`.

   Écartés : réécrire `createdBy` et `createdAt` avec les valeurs d'origine ; reprendre l'historique des étapes de l'ancien outil dans `_history` (section 16) ; attribuer un nouveau numéro à une demande qui en avait un.

8. **Le mode reprise est borné deux fois : par un rôle et par une fenêtre ouverte par l'exploitant.**
   - **Droit : une rubrique `imports` de `roles.json` cite les reprises qu'un rôle peut contrôler et appliquer. Ce rôle est sans `for` et, s'il porte une portée, de portée `all`. Il faut aussi qu'un rôle de la session, sans `for` et de portée `all` s'il en porte une, ait le droit `write` sur l'entité visée, sans `create: false` (ni `update: false` quand `onExisting` vaut `update`). Ni ce rôle ni celui qui cite la reprise ne portent de `filter` sur l'entité visée.**
   - **Ce que la rubrique ouvre, et seulement cela : l'écriture des membres d'état cités par `states` et des membres `readOnly` du domaine (une référence séquentielle, une date posée par une action). Tout autre membre repris doit être en `write` pour la session, comme dans une saisie (`attribute-not-writable`). C'est un droit nouveau, borné à ces membres, et que seule la reprise donne.**
   - **Fenêtre : en production, la reprise n'est possible que jusqu'à l'instant fixé par l'exploitant (`DEFAR_REPRISE_DE_DONNEES_JUSQUA`, une date-heure). Sans cette valeur, ou une fois l'instant passé, toute reprise est refusée (`409`, `import-closed`). En mode essai, la fenêtre est ouverte, sauf si la réinitialisation la ferme.**
   - **Chaque lot, contrôlé, appliqué ou dont l'application est refusée, est journalisé : reprise, personne, instant, empreinte du fichier, comptes, fin de la fenêtre. Le journal reste lisible une fois la fenêtre fermée.**

   *Ce qu'on voit.* Le jour de la mise en service, l'exploitant ouvre la reprise jusqu'au vendredi soir ; la personne qui a le rôle « Reprise des données » reprend les fichiers ; le lundi, la page dit « Reprise fermée » et plus personne ne peut écrire un état sans transition.

   Raison :
   - Le programme demande de « le borner à un rôle et le rendre visible dans l'audit » (l. 274), et le chantier 15 d'y attacher un « rôle de reprise, audit » (`conception-capacites.md`:220).
   - Un rôle seul laisse ouverte en permanence une porte qui contourne les transitions. Une fenêtre ouverte dans l'application par un rôle serait ouverte par les mêmes personnes ; la fenêtre de l'exploitant sépare les deux décisions, et l'instant de fin la referme sans redémarrage.
   - L'accès reste déclaré dans `roles.json` seulement (`CLAUDE.md`) ; c'est le précédent de la rubrique `settings` (`conception-parametres.md`, décision 2) et de la rubrique `documents` (`conception-documents.md`, décision 7).
   - La portée `all` et l'absence de `for` sont la règle de l'écriture de l'organisation (`execution.md`:114) : une écriture qui contourne les transitions ne peut pas être restreinte à un site sans que ses références sortent de la portée de son auteur.
   - Exiger aussi le droit `write` sur l'entité et sur chaque membre ordinaire repris fait que la rubrique n'ouvre que ce qu'une reprise ne peut pas éviter : l'état, que personne n'écrit hors d'une transition, et les membres que le domaine réserve au système. Elle ne donne rien d'autre ; un membre que le rôle n'a qu'en lecture ne se reprend pas.
   - Un `filter` se compose avec la portée (`execution.md`, « Portée d'un rôle ») : sous un rôle filtré, l'issue d'une ligne (`existe` contre création, `unchanged` contre `existe`) dirait à l'opérateur qu'un enregistrement qu'il ne voit pas existe, et même si ses membres valent ce qu'il a deviné. Sans `filter` et de portée `all`, l'opérateur voit toute l'entité : la recherche de l'identité ne lui apprend rien.

   Écartés :
   - le rôle seul ;
   - une rubrique qui ouvre tous les membres repris, même ceux que le rôle n'a qu'en lecture : elle accorderait plus que `write` sans le dire ;
   - une recherche de l'identité sous la visibilité de l'opérateur, une ligne invisible étant refusée comme une valeur unique prise : elle garderait un canal plus fin que la règle simple « pas de `filter` » ;
   - une fenêtre ouverte et fermée dans l'application par un rôle ;
   - une commande d'exploitation sur base vide (précédent : `OutilMigrations`), qui ne sait pas reprendre formulaire par formulaire pendant la vie de l'application et contourne les contrôles de l'API.

9. **Répétable et idempotente.** *Amendée le 15 décembre 2026 (section 0.2) : `editableStates` respecté sauf `correctClosed`, compositions différentes refusées.*
   - **Une ligne dont l'enregistrement existe avec les mêmes valeurs pour tous les membres repris est « inchangée » : rien n'est écrit, la version ne bouge pas.**
   - **Avec des valeurs différentes, la ligne est refusée (`existe`), sauf si la reprise déclare `"onExisting": "update"`.**
   - **`update` ne corrige que ce qu'une reprise a écrit : l'enregistrement doit porter une marque `_import` de la même reprise, et sa version être celle qu'a écrite le dernier lot qui l'a repris (gardée dans la ligne du journal). Un enregistrement saisi dans l'application est refusé (`existe`) ; un enregistrement repris puis modifié depuis, par une saisie, une transition ou une approbation, est refusé (`modifie-depuis`).**
   - **Sur un enregistrement ainsi admis, seuls les membres repris sont modifiés, avec les contrôles d'une modification, sauf celui des états modifiables (`editableStates`) : la reprise corrige un enregistrement qu'elle a écrit tel quel, même clos. L'état ne change jamais (décision 6). C'est une réserve au bon.**
   - **Les lignes d'une composition reprise sont alors remplacées en bloc. Deux compositions sont égales quand leurs listes de lignes sont égales, dans l'ordre, sur les seuls membres repris.**
   - **Rejouer un lot déjà appliqué ne change donc rien ; rejouer un fichier corrigé ne touche que les lignes corrigées.**

   *Ce qu'on voit.* Après une coupure, l'opérateur relance le même fichier : « 120 inchangées ». Après correction de trois montants, « 3 modifiées, 117 inchangées », et le compte rendu nomme les trois. Une demande reprise puis approuvée dans l'application n'est plus corrigée par un fichier : « ligne 12 : modifiée dans l'application depuis la reprise ».

   Raison :
   - Une reprise se rejoue : fichier corrigé, lot interrompu, export refait. Le programme rattache l'écriture par clé métier, avec mise à jour quand la clé existe, au chantier 3 (l. 42 et 116).
   - Le chargement met à jour une ligne déjà connue (`execution.md`:65) sans contrôle, en remplaçant chaque membre présent dans la ligne, et ranime une ligne supprimée ; la mise à jour de la reprise ne touche que les membres de la correspondance et jamais un enregistrement supprimé.
   - Les valeurs d'un enregistrement que l'application a fait vivre (saisi, approuvé, avancé) relèvent de ses transitions, comme son état : la raison qui interdit de changer l'état (décision 6) interdit aussi de changer ces valeurs par un fichier. La version écrite par le lot dit, sans colonne de plus, que rien n'a touché l'enregistrement depuis.
   - Sur un enregistrement que seule la reprise a écrit, les états modifiables n'ont rien à protéger : aucun acte de l'application ne l'a clos. Sans cette exception, une erreur sur le montant d'une demande reprise close ne se corrigerait plus que par une migration.
   - L'égalité ordonnée d'une composition est la seule qui ne dépende pas du moteur : une ligne enfant n'a pas d'identité déclarée dans le fichier.
   - Refuser par défaut évite qu'un fichier rejoué écrase en silence une saisie faite dans l'application après la première reprise : la mise à jour est un choix déclaré, et le contrôle à blanc montre les lignes modifiées avant l'application.

   Écartés : une mise à jour par défaut ; une mise à jour de tout enregistrement de même identité, même saisi ou approuvé dans l'application ; une suppression des enregistrements absents du fichier (une reprise n'efface rien) ; une égalité de composition sans ordre.

10. **Volumes : un lot compte au plus 10 000 lignes de données et 10 Mio, et se traite dans la requête.**
    - **Un xlsx décompressé ne dépasse pas 100 Mio.**
    - **Cibles : contrôle et application d'un lot de 10 000 lignes en moins de 10 s chacun dans la référence, et de 60 s chacun dans `spring-react`, mesurés par le banc de la reprise.**
    - **Au-delà, l'opérateur découpe le fichier ; l'identité rend les lots indépendants de leur ordre, sauf pour les références entre eux.**

    *Ce qu'on voit.* Un export de 25 000 demandes se reprend en trois fichiers ; chacun se contrôle en moins d'une minute.

    Raison :
    - Le programme note qu'« il n'y a pas de file générique » (l. 90) : un traitement en arrière-plan serait une primitive de plus sur chaque socle.
    - Les mesures donnent la marge : 10 000 créations validées coûtent 198 ms sans le contrôle d'unicité par parcours, 8,2 s avec. Sur le chemin de la reprise, l'unicité (attributs et contraintes composées) est jugée par des index tenus pour le lot et pour la base, à la place du parcours `autres()` (décision 15) : c'est ce qui ramène le lot au linéaire.
    - 10 Mio restent sous la limite d'un corps du serveur de la référence (`TAILLE_MAXIMALE`, 12 Mio, `src/execution/serveur.js`:8).
    - La borne de décompression ferme la porte aux archives piégées (`conception-documents.md`, section 9).

    Écartés : un traitement asynchrone avec file et suivi ; des lots sans borne.

11. **Fichiers d'import d'essai : fictifs, dans le projet ; fichier réel : jamais dans le projet.**
    - **Un fichier d'import d'essai est une ressource du projet, sous `modules/<m>/imports/` (CSV ou xlsx, 1 Mio et 2 000 lignes au plus), avec des valeurs fictives et les en-têtes de l'export réel. Les scénarios le citent.**
    - **Le fichier réel de l'ancien outil n'entre ni dans le projet, ni dans le studio, ni dans l'assistant : il est déposé dans l'application en service par l'opérateur, et n'y est pas conservé (décision 4).**

    *Ce qu'on voit.* L'analyste prépare « demandes-essai.xlsx » avec les colonnes de l'export et vingt lignes inventées ; le fichier de production ne quitte pas l'application.

    Raison :
    - Le premier document a fixé l'emplacement et les formats, et laissé la taille au 3 (`conception-documents.md`, section 9).
    - Un fichier d'essai sert à exercer la correspondance par des cas choisis, pas à mesurer un volume : le banc des volumes produit ses fichiers hors du projet (section 10).
    - Les données d'un ancien outil sont réelles : le dépôt et le projet ne doivent jamais les porter.

    Écarté : un dépôt du fichier réel dans le studio « pour lire les en-têtes », qui ferait entrer des données réelles dans un dossier versionné.

12. **Page générique « Reprise de données » du client, hors de toute fonctionnalité, ouverte aux rôles qui citent au moins une reprise.**
    - **Elle liste les reprises permises et l'état de la fenêtre, reçoit un fichier, montre le compte rendu du contrôle, puis propose « Appliquer » quand il n'a aucun refus.**
    - **Elle montre le journal des lots de chaque reprise.**
    - **La fiche d'un enregistrement repris affiche la marque `_import`, et son panneau « Historique » l'entrée de reprise.**

    *Ce qu'on voit.* Un menu « Reprise de données » pour la seule personne qui en a le rôle, et, sur chaque demande reprise, d'où elle vient.

    - **La page et les routes ne servent que les reprises permises : `GET /api/imports` filtre par rôle, et `/api/meta/session` annonce s'il y en a au moins une, ce qui décide de l'entrée de menu (section 7, « OpenAPI et métadonnées »).**

    Raison : c'est le précédent de la page générique `/parametres`, hors de toute fonctionnalité (`App.tsx`:164), dont l'entrée de menu suit les métadonnées (`meta.settings`). Les paramètres sont lisibles par tout utilisateur connecté ; une reprise ne l'est pas, d'où le filtre par rôle.

    Écarté : un écran de reprise déclaré à la main dans une fonctionnalité de chaque application.

13. **Vérification : scénarios, famille de contrôles, section du bon, lignes « Hors du champ ». Pas d'approbation au bon.**
    - **Les scénarios gagnent une étape `import` (contrôle, ou contrôle puis application, d'un fichier d'import d'essai) et un constat `import` sur le compte rendu (section 12).**
    - **La famille de contrôles `reprise` vérifie le droit, la fenêtre, l'absence d'effet, l'idempotence, la portée, le compteur, et compare le compte rendu de la cible à celui de la référence, ligne par ligne.**
    - **Le bon ouvre une section « Reprise de données » et ajoute une ligne à « Hors du champ » : seuls les fichiers d'essai sont vérifiés. La ligne du chantier 8 (migration entre versions) est déjà corrigée par le premier document, à son étape 3 (section 12).**
    - **`signoffs.json` ne sert pas à la reprise.**

    *Ce qu'on voit.* Le bon dit, pour chaque reprise, quelles colonnes donnent quelles données, quels états entrent sans transition, quelles exemptions valent, et qu'un vrai fichier n'a jamais été vérifié.

    Raison :
    - La reprise « sort de Hors du champ » par une ligne à elle, distincte de celle du 8 (programme l. 257 ; `chaine.js`:42).
    - Une approbation de l'analyste porterait sur des données fictives qu'il a lui-même écrites : la vérification décisive est le contrôle à blanc du fichier réel en service, par l'opérateur. Le premier document laissait ce choix au 3 (`conception-documents.md`, section 15).

    Écarté : une approbation de la correspondance dans `signoffs.json`.

14. **Outillage : la correspondance se saisit dans le studio, sans JSON ; l'assistant la propose depuis l'inventaire du fichier d'essai.**
    - **Le studio gagne une vue « Reprises » au groupe « Modèle » et une fiche par reprise : à gauche, les colonnes du fichier d'essai et leur profil ; au centre, la correspondance en phrases ; à droite, le compte rendu du contrôle de ce fichier par la référence.**
    - **19 opérations typées s'ajoutent, en liste fermée (section 13). Le dépôt d'un fichier d'import d'essai est réservé à l'analyste.**
    - **L'assistant lit l'inventaire (en-têtes, type deviné, nombre de vides, valeurs distinctes quand il y en a vingt au plus) et propose la correspondance ; il ne voit jamais les octets ni un fichier tenu à l'écart.**
    - **Les reprises se renomment (genre `reprise`).**

    *Ce qu'on voit.* L'analyste choisit, pour la colonne « Statut », « État de la demande », puis remplit le tableau « Validée → Validée, En attente → Soumise » ; le compte rendu se met à jour à droite.

    Raison :
    - C'est la règle de l'édition directe : une saisie est une opération typée, jamais du JSON (`conception-edition-directe.md`, décisions 1 et 3), et le premier document l'applique aux documents (décision 20).
    - L'import de tableur est annoncé et non construit (`studio.md`:87, 99) ; la fiche de reprise en donne la première moitié, la lecture des en-têtes.
    - L'assistant ne lit qu'une extraction (`conception-documents.md`, section 9, « Assistant »).

    Écarté : un générateur de reprise qui déduit les entités du fichier ; l'import de tableur du parcours 1, qui reste à faire (section 16).

### Choix techniques, sauf objection

15. **La reprise a son propre chemin dans chaque moteur ; elle ne réutilise pas `charger` tel quel.**
    - **Elle juge chaque ligne derrière un point de reprise (`pointDeReprise`, `magasin.js`:97 ; `Magasin.pointDeReprise`, `Magasin.java`:190), si bien qu'une ligne refusée n'annule pas les autres pendant le contrôle. Dans `spring-react`, ce point de reprise est un SAVEPOINT ; son coût sur un lot entier se mesure à l'étape 3, et son repli est décrit en section 18.**
    - **Elle tient, pour le lot, des index de l'identité et des valeurs uniques (attributs `unique` et contraintes `unique` composées), et résout les clés par ces index.**
    - **Dans la référence, l'unicité de la reprise se juge par ces index et par un index de la table bâti une fois par lot, et non par le parcours `autres()` : `valider` reçoit une option qui lui passe le juge d'unicité (`{ unicite }`) ; sans l'option, la validation commune de `creer` et `modifier` reste celle d'aujourd'hui. Dans `spring-react`, l'unicité en base passe déjà par l'index de la table.**
    - **Les compteurs des références séquentielles sont avancés en fin de transaction, juste avant sa validation.**
    - **Le contrôle à blanc joue tout dans une transaction annulée (`magasin.transaction` annulée dans la référence ; `Magasin.essayer`, `Magasin.java`:171), comme une validation à blanc. Le lot et ses lignes s'écrivent ensuite, dans une transaction à eux, hors de la transaction annulée ; il en va de même d'une application refusée (`rejected`).**

    Raison :
    - `charger` ne contrôle rien, ouvre les circuits sans auteur et résout les clés par une recherche linéaire (`moteur.js`:1627-1690, 1651 ; `Chargement.java`:188-224, `parCle` l. 297) : quadratique d'après les mesures.
    - Le contrôle d'unicité de la référence parcourt la table pour chaque écriture, une fois par attribut `unique` et une fois par contrainte composée (`autres()`, `moteur.js`:925, appelé l. 958 et 991) : 8,2 s pour 10 000 lignes avec un seul attribut. Ce parcours est dans la validation commune ; un index tenu par la seule reprise ne le retirerait pas sans l'option de `valider`.
    - La transaction du magasin de la référence restaure tout à l'annulation, journal compris : un lot écrit dedans disparaîtrait avec elle.
    - Une ligne de compteur reste verrouillée jusqu'à la fin de la transaction (`conception-documents.md`, décision 14) ; l'avancer en dernier évite de faire attendre, pendant tout le lot, les attributions des utilisateurs.

    Écartés : étendre `charger` d'un mode contrôlé, qui mêlerait le chargement du jeu d'essai, gardé tel quel, et la reprise ; remplacer `autres()` par un index pour toutes les écritures de la référence, changement plus large que ce chantier, qui peut venir après si une saisie le demande.

16. **Les enregistrements repris reçoivent des identifiants ordinaires (ceux d'une création), pas un identifiant dérivé de leur clé.**

    Raison :
    - L'identité se trouve par recherche (décision 3), et « seul le caractère opaque des identifiants est garanti » (`execution.md`:50).
    - Un identifiant dérivé heurterait un enregistrement supprimé logiquement de même clé, que le chargement ranime (`moteur.js`:1682-1683) et que la reprise ne doit pas ranimer.

    Écarté : l'identifiant v5 des jeux de données.

17. **Stockage : deux tables du système dans `spring-react`, version 9.** *Amendée le 15 décembre 2026 (section 0.2) : `defar_reprise_erreur` et `defar_reprise_fenetre`, aucune valeur de cellule, version fixée à la réalisation.*
    - **`defar_reprise` : un lot par ligne (identifiant, reprise, statut `checked`, `applied` ou `rejected`, personne, instants, empreinte du fichier, empreinte du modèle, comptes, fin de la fenêtre).**
    - **`defar_reprise_ligne` : une ligne par ligne de fichier jugée (lot, numéro, issue, entité, enregistrement, version écrite, erreurs en jsonb), avec un index sur l'enregistrement.**
    - **La marque `_import` se lit par cet index à la lecture d'un enregistrement, pas dans les listes. Aucune colonne n'est ajoutée aux tables des entités.**
    - **La référence garde `_imports` et `_import_lines` dans son magasin.**

    Raison :
    - Les versions 6 à 8 sont prises par le premier document (historique, fichiers produits, compteurs ; `conception-documents.md`, section 12) ; `VERSION_SYSTEME` vaut 5 aujourd'hui (`Schema.java`:96).
    - Ajouter une colonne à chaque table d'entité serait une migration de toutes les tables du modèle pour une information rarement lue.

    Écarté : une colonne `_repris_par` sur chaque table d'entité.

18. **Lecteurs : ceux du premier document (décision 16), avec ces règles communes, fixées par `tests/vecteurs/import.json` :**
    - **CSV : décodage strict (une séquence invalide rend le fichier illisible, `encodage`) ; en `windows-1252`, les cinq octets que ce jeu ne définit pas (0x81, 0x8D, 0x8F, 0x90, 0x9D) rendent eux aussi le fichier illisible (`encodage`) sur les deux moteurs, la référence les cherchant elle-même avant de décoder ; marque d'ordre des octets retirée (`BOMInputStream` en Java) ; une ligne entièrement vide est ignorée ; un nombre de cellules différent de l'en-tête refuse la ligne (`colonnes`).**
    - **xlsx : chaîne partagée, chaîne en ligne et `t="str"` lues comme texte ; date en numéro de série dans les systèmes 1900 et 1904 ; booléen ; formule : la valeur en cache seule ; nombre lu brut, jamais par un formateur (`DataFormatter` arrondit) ; cellule fusionnée : la valeur dans la première cellule seule ; feuille ou ligne masquée : lue comme les autres.**
    - **Texte : forme NFC, blancs de début et de fin retirés ; une cellule vide vaut `null`.**

    Raison :
    - Les essais du premier document montrent les pièges (premier en-tête de commons-csv qui garde la marque d'ordre des octets, `DataFormatter` qui arrondit `0,30000000000000004`, lecteurs qui classent `t="str"` en formule ; `conception-documents.md`, décision 16). Les deux moteurs doivent rendre les mêmes lignes typées.
    - « Décodage strict » ne suffit pas en Windows-1252 : `TextDecoder('windows-1252', { fatal: true })` de Node associe chaque octet à un caractère (essai : `0x81 0x80 0xE9` rend U+0081 suivi de « €é », sans erreur), quand le décodeur de Java, réglé pour signaler un caractère sans correspondance, lève une erreur sur le même tableau. Sans règle, un même export serait accepté par la référence et refusé par `spring-react`.

    Écarté : laisser chaque moteur suivre les choix par défaut de sa bibliothèque.

19. **Capacité `import` : noyau, au besoin, capacité d'exécution `import/1`, sans `requires`.**
    - **Usages : `imports.json` non vide ; la rubrique `imports` d'un rôle.**
    - **Phrases d'exploitation au bon : la fenêtre et sa variable ; le fichier non conservé et le compte rendu gardé, dont les messages peuvent citer des valeurs du fichier.**

    Raison :
    - C'est la ligne prévue (`conception-capacites.md`:220) et retenue par le premier document (décision 19).
    - `imports` est une rubrique nouvelle du modèle résolu : un socle ancien l'ignorerait et servirait une application sans reprise en promettant le contraire ; une capacité d'exécution versionnée le fait refuser de démarrer (`conception-capacites.md`:162 et 213).
    - Le fichier source passe par la requête de la reprise, pas par `/api/files` : `files` n'est pas requise.

    Écarté : une capacité par défaut. Les routes ne sont servies que si le modèle déclare une reprise (section 7), si bien qu'une capacité par défaut n'ouvrirait rien de plus ; mais le niveau « au besoin » est celui d'une capacité qui porte une écriture sensible (un état sans transition) et demande une action de l'exploitation (la fenêtre) (`metamodele.md`, « Capacités activables ») : l'assistant ne l'active qu'en citant le besoin.

20. **`upsert/1` reste un addendum aux primitives. Ce document en conçoit la part commune avec la reprise : la désignation d'un enregistrement par une identité (`match`, décision 3), l'issue `unchanged` quand les membres cités sont égaux, et la mise à jour des seuls membres cités, jamais de l'état ni d'un enregistrement supprimé (décision 9). Le reste, propre à une synchronisation (écriture par une réaction ou par la réponse d'un service, émission par élément, droits du système), se conçoit quand un besoin de synchronisation le demandera.**

    Raison :
    - Le programme (l. 57) et l'analyse (décision 18, l. 68) disent « conçus avec le 3 » ; l'analyse précise que « ce n'est pas une dépendance au chantier 3 » (l. 69), et le pilote ne l'attend pas (l. 188). Concevoir ici ce qui se partage tient la première ligne sans attendre un besoin pour le reste.
    - `upsert/1` est une écriture par une réaction ou par la réponse d'un service, sous les règles des primitives (`conception-primitives.md`:102, 679) ; la reprise est une écriture par une personne, sous une fenêtre. Seules la désignation et la règle de mise à jour se partagent. La garde « seulement ce qu'une reprise a écrit » de la décision 9 n'en fait pas partie : une synchronisation tient des enregistrements qu'elle écrit en continu.

    Écartés : réaliser `upsert/1` dans ce chantier ; concevoir ici l'écriture par réaction et l'émission par élément, sans besoin qui en fixe la forme.

21. **Ordre : les six étapes de la section 15, après la réalisation du premier document, la référence avant `spring-react`. La déclaration n'entre au schéma que dans l'étape qui l'exécute dans la référence : aucune notion n'entre au différé.** Le troisième document, `conception-rapports.md`, se conçoit ensuite (`conception-documents.md`, décision 12).

    Raison : le rang 7 réalise le 2 puis le 3 (programme l. 19) ; la reprise s'appuie sur les ressources, l'historique et les compteurs du premier document (section 3).

## 2. Contradictions et corrections

**Entre documents**

- **« L'état ne change que par une transition »** (programme l. 274 ; titre de la famille `transitions`, `controles.js`:43) contre le mode reprise. Borné par les décisions 6 et 8 ; le titre de la famille `transitions` gagnera « hors reprise de données » à l'étape 4.
- **« Le borner à un rôle »** (programme l. 274 ; « rôle de reprise », `conception-capacites.md`:220). La décision 8 ajoute la fenêtre de l'exploitant : c'est plus strict, pas contraire.
- **« Une reprise de gros volume réutilise le traitement en arrière-plan »** (programme l. 90, jugé PF). La décision 10 traite le lot dans la requête et borne sa taille ; aucun traitement en arrière-plan n'est conçu.
- **`metamodele.md`:81** range « Imports de données » parmi les types d'éléments candidats ; la reprise est un bloc du noyau (décision 1). Le premier document l'a déjà relevé pour les trois lignes (section 2) ; la réécriture se fait à l'étape 6.
- **Taille des fichiers d'import d'essai** : « 5 Mio (à confirmer par le 3) » (`conception-documents.md`, section 9). Fixée à 1 Mio et 2 000 lignes par la décision 11.
- **`signoffs.json`** « sert aussi à approuver une correspondance d'import, si le 3 le retient » (`conception-documents.md`, section 15) : non retenu (décision 13).
- **Entrée d'historique de la reprise.** Le premier document ne donne à `created` aucun champ propre (section 4) ; la décision 7 lui ajoute `import`, `importLabel`, `run`, `to` et `toLabel` quand `source` vaut `import` (section 8).
- **Données du personnel** (analyse, décision 17) : « fiches chargées comme données de référence, puis tenues à la main ». La reprise offre un chemin de plus, une reprise de `rh-socle:Agent` depuis un export, sans rien changer à cette décision : ce n'est pas une synchronisation (décision 20).
- **Niveau d'un export** (`schemas.md`:43 ; `metamodele.md`:117) : `read` ou `write`, sans effet aujourd'hui (le validateur ne contrôle que la présence de l'export, `validateur.js`:281 et 369). La décision 1 lui donne son premier effet : une reprise ne vise l'entité d'une dépendance que si elle est exportée en `write` (`reprise-entite-en-lecture`). `rh-socle` 1.5.0 exporte `Agent` et `Structure` en `read` : le projet d'épreuve dépend d'une version 1.6.0 du catalogue d'exemples qui les exporte en `write` (section 14). La première version de ce document l'ignorait.
- **`upsert/1` « conçu avec le 3 »** (programme l. 57 ; analyse, décision 18, l. 68). Amendé : seules la règle d'identité, l'issue `unchanged` et la mise à jour des membres cités sont conçues ici (décision 20) ; l'écriture par une réaction ou un service et l'émission par élément attendent un besoin de synchronisation.
- **« Une règle `validation` portant sur une entité s'applique d'office »** (`CLAUDE.md`, « Décisions déjà prises »). La décision 5 y déroge pour une reprise de données, par une exemption déclarée et nommée au bon, jamais sur l'entité d'une dépendance. L'étape 6 propose l'amendement de `CLAUDE.md` : « … s'applique d'office, sauf exemption déclarée par une reprise de données, en réserve au bon ».
- **États modifiables** (`editableStates` ; contrôle 2 de « Ordre des contrôles en écriture », `contrat-api.md`:181). La mise à jour par reprise (décision 9) ne l'applique pas, sur les seuls enregistrements qu'une reprise a écrits et que rien n'a touchés depuis. C'est une réserve au bon de chaque reprise à `onExisting: "update"`.
- **exceljs, repli du lecteur xlsx** (`conception-documents.md`, décision 16, « Écartés ») contre la règle de CI du même document (`npm audit --audit-level=high`, sans `--omit=dev`) : exceljs 4.4.0 apporte deux avis « high » (8 avis au total d'après le premier document, 7 dont 2 « high » à un second essai). Installé tel quel, il ferait échouer la CI. Il n'est donc un repli qu'avec une exception d'audit nommée et datée, retenue par le porteur (section 18). Le premier document a été corrigé dans ce sens le 14 décembre 2026, en retenant les deux conceptions.
- **Le mot « reprise ».** Le premier document le réserve au chantier 3 (section 2). Il garde trois sens techniques qu'on ne renomme pas : la reprise périodique de `spring-react` (`DEFAR_REPRISE`, `docs/cibles/spring-react.md`:830), les reprises d'un appel sortant (`bon-primitives.js`:190) et la reprise d'un verrou abandonné (`src/ecriture.js`:12). D'où « reprise de données » dans les textes vus et `DEFAR_REPRISE_DE_DONNEES_JUSQUA` pour la fenêtre (décision 8).

**Entre documents et code (lignes qui ont glissé)**

Ce relevé reprend les citations du programme dont ce document se sert.

- Programme l. 115 : `moteur.js`:1338-1405 est aujourd'hui `charger`, l. 1627-1690 ; l'ouverture des circuits, l. 1398, est aujourd'hui l. 1687.
- Programme l. 116 : `moteur.js`:1341-1344 et 1393 sont aujourd'hui l. 1630-1632 et 1682-1683.
- Programme l. 121 : `controles.js`:654 est aujourd'hui la famille `validation`, `src/fabrication/controles/validation.js`, appelée depuis `FAMILLES_JOUEES` (`controles.js`:44).
- Programme l. 122 : `contrat-api.md`:195 est aujourd'hui la règle d'écriture du cloisonnement ; la validation à blanc d'un enregistrement est l. 104, celle d'une transition l. 208 et 216.
- Programme l. 120 : `chaine.js`:35 est aujourd'hui l. 42 (déjà relevé par le premier document, qui corrige la ligne à son étape 3).
- Programme l. 116, « `spring-react` ne met jamais à jour » : faux. `Chargement.java`:207-213 met à jour une ligne déjà présente dans un chargement et la ranime (`remplace.put(Magasin.SUPPRIME, false)`), comme la référence ; seule l'installation des données de référence au démarrage n'a lieu qu'une fois et ne réécrit jamais une ligne installée (`docs/cibles/spring-react.md`:462-470).

**Un point du code à ne pas reproduire.** `charger` met à jour une ligne déjà chargée en remplaçant chaque membre présent dans la ligne (les autres sont gardés), sans contrôle, et la ranime si elle était supprimée (`moteur.js`:1682-1683, `{ ...existant, ...valeurs, _deleted: false }` ; `Chargement.java`:207-213, `remplace.putAll(…)`). C'est juste pour le jeu d'essai, faux pour une reprise : la mise à jour de la reprise ne touche que les membres repris et jamais un enregistrement supprimé (décisions 9 et 16).

## 3. Ce que ce chantier suppose

Le premier document réalisé, en particulier :

- **ressources** (étape 3 du premier document) : table `ressources` de l'espace, empreinte du contenu, dépôt par `POST /api/ressources` et opération typée, publication du brouillon, transport à côté du modèle résolu, fichiers cités par `essai.json` seulement ;
- **historique** (étapes 1 et 2) : `_history` et `defar_historique`, constat `history` ;
- **référence séquentielle** (étape 8) : format réversible, compteurs du magasin et `defar_compteur`, règle `valeur = max(valeur, n)` du chargement ;
- **bibliothèques** : `dependencies` de la racine et `npm audit` en CI (étape 4) ; commons-csv et POI entrent avec ce chantier (décision 16 du premier document).

Et ce qui est fait avant le rang 7 : capacités (`CAPACITES_DU_NOYAU`, `capacitesRequises`, `formatMinimal`), écriture commune et opérations typées de l'édition directe, contrôles par famille (`FAMILLES_JOUEES`, `controles.js`:38), cloisonnement (`execution.md`:91-130).

## 4. Ce qu'est une reprise

| Chemin | Qui | Quand | Contrôles | Effets | Où c'est décrit |
|---|---|---|---|---|---|
| Données de référence (`seed`) | le socle | mise en service ; une ligne une fois en production | aucun | circuits ouverts sans auteur | `execution.md`:59-68 ; `DonneesDeReferenceAuDemarrage.java` |
| Jeu d'essai, `given` | l'essai | chaque réinitialisation | aucun | idem | `execution.md`:59-68 ; `scenarios.md` |
| **Reprise de données (3)** | un rôle, dans une fenêtre | une fois par lot, en service | ceux d'une création, plus l'unicité dans le lot | aucun ; circuits seulement sur déclaration, avec auteur | ce document |
| Migration (8) | le déploiement | changement de version du modèle | ceux de la migration | aucun | `Migration.java` ; chantier 8 |
| `upsert/1` (addendum) | une réaction, un service | en continu | ceux d'une écriture interne | ceux des primitives | `conception-primitives.md`:102 |

Une liste de référence propre à l'application (types de salle) reste une donnée de référence du modèle. Une liste propre à l'organisation (les fournisseurs de l'ancien outil) se reprend.

## 5. Forme source

**`imports.json`** (fictif, module `fournitures` du projet d'épreuve) :

```json
{
  "$schema": "https://fabrique.local/schemas/imports/v1.json",
  "imports": {
    "categories": {
      "label": "Catégories de l'ancien registre",
      "entity": "CategorieFourniture",
      "source": { "format": "csv", "encoding": "windows-1252", "separator": ";", "headerRow": 1 },
      "columns": {
        "Code": { "member": "code" },
        "Libellé": { "member": "libelle" }
      }
    },
    "demandes": {
      "label": "Demandes de l'ancien registre",
      "entity": "Demande",
      "source": { "format": "xlsx", "sheet": "Demandes", "headerRow": 1 },
      "match": ["numeroAncien"],
      "onExisting": "update",
      "columns": {
        "N° registre": { "member": "numeroAncien" },
        "Référence": { "member": "reference" },
        "Date de la demande": { "member": "dateOrigine", "dateFormat": "DD/MM/YYYY" },
        "Date du besoin": { "member": "dateBesoin", "dateFormat": "DD/MM/YYYY" },
        "Demandeur (matricule)": { "member": "demandeur" },
        "Catégorie": { "member": "categorie" },
        "Montant estimé": { "member": "montant", "decimal": ",", "thousands": " " },
        "Urgent": { "member": "urgent", "true": ["Oui"], "false": ["Non"] },
        "Statut": { "member": "statut", "values": { "Validée": "VALIDEE", "Refusée": "REFUSEE", "En attente": "SOUMISE" } },
        "Motif du refus": { "member": "motifRefus" }
      },
      "constants": { "origine": "ANCIEN_REGISTRE" },
      "states": { "statut": ["VALIDEE", "REFUSEE", "SOUMISE"] },
      "openCircuits": { "author": "demandeur" },
      "exempt": { "notInPast": ["dateBesoin"], "rules": [] },
      "lines": {
        "relation": "lignes", "entity": "LigneDemande", "sheet": "Lignes", "headerRow": 1, "parent": "N° registre",
        "columns": { "Article": { "member": "article" }, "Quantité": { "member": "quantite" } }
      }
    }
  }
}
```

**Règles de forme.**

- `match` : liste de membres ; par défaut, la clé métier. Un seul membre : la clé, ou un attribut `unique`. Plusieurs : exactement les champs d'une contrainte `unique` de l'entité (`domain.schema.json`:369 et 399).
- `columns` : clé = texte de l'en-tête (une donnée, jamais renommée) ; `member` = un attribut non calculé ou une relation vers un ou plusieurs de l'entité ; une relation vers plusieurs lit une liste de clés séparées par `split` (`"split": ","`).
- `constants` : valeur fixe d'un membre pour toutes les lignes (un code d'énumération, un état, un booléen, un nombre, un texte, ou la clé de la cible d'une relation).
- `states` : par membre d'état repris, en colonne ou en constante, les états admis ; obligatoire dès qu'un membre d'état est repris.
- `openCircuits.author` : une relation de l'entité vers l'entité des utilisateurs (`auth.user`, `metamodele.md`:728), reprise.
- `lines` : xlsx seulement ; `relation` est une composition de l'entité, `entity` sa cible (écrite pour que le renommage la suive, contrôlée par le validateur), `parent` la colonne de la seconde feuille qui porte l'identité du parent, sur le seul membre de `match`.
- `onExisting` : `reject` (défaut) ou `update`.

**Rubrique `imports` de `roles.json`** (fictif) :

```json
"repreneur": {
  "label": "Reprise des données",
  "scope": "all",
  "entities": { "CategorieFourniture": "write", "Demande": "write" },
  "imports": ["categories", "demandes"]
}
```

La rubrique est une liste de noms de reprises du module. Une reprise sur `rh-socle:Agent` (exporté en `write` par `rh-socle` 1.6.0) se cite de même ; le droit `write` sur `Agent` vient alors d'un rôle de `rh-socle` porté par la même personne, ici `administrateur` (décision 8). Dans l'exemple, `Demande` est cloisonnée par le demandeur : la colonne « Demandeur (matricule) » reprend le premier membre du chemin, ce qui satisfait `reprise-sans-structure`.

**Codes du validateur** (erreurs sauf mention) :

| Code | Cas |
|---|---|
| `reprise-entite-inconnue` | entité absente, ni du module ni exportée d'une dépendance déclarée |
| `reprise-entite-en-lecture` | entité d'une dépendance exportée en `read` seulement |
| `reprise-sans-identite` | pas de clé métier et pas de `match`, ou `match` qui n'est ni la clé, ni un attribut `unique`, ni une contrainte `unique` |
| `reprise-membre-inconnu` | membre inconnu, calculé, de type `file` ou `image`, ou relation vers une entité sans clé métier |
| `reprise-membre-masque` | membre repris, autre qu'un membre d'état ou un membre `readOnly` du domaine, qu'un rôle du module de l'entité ayant `write` sur elle n'a pas en `write` (`read` ou `none`) |
| `reprise-colonne-en-double` | deux colonnes vers le même membre, ou une colonne et une constante |
| `reprise-obligatoire-absent` | membre obligatoire ni repris, ni constant, ni doté d'un défaut littéral |
| `reprise-etats` | état repris sans `states`, état inconnu du cycle de vie |
| `reprise-etat-d-attente` | état de départ d'une transition à approbation, sans `openCircuits` |
| `reprise-auteur` | `openCircuits.author` qui n'est pas une relation reprise vers l'entité des utilisateurs |
| `reprise-exemption` | exemption d'un membre sans `notInPast` ou non repris (ni colonne, ni constante), d'une règle qui n'est pas une règle `validation` de l'entité, ou toute exemption sur l'entité d'une dépendance |
| `reprise-sans-structure` | entité cloisonnée (`behaviors.dataScope`) dont le premier membre du chemin vers l'organisation n'est ni repris ni constant |
| `reprise-lignes` | `lines` sur un CSV, relation qui n'est pas une composition, `entity` qui n'est pas sa cible, `parent` absent des colonnes |
| `reprise-format` | format de date hors de la liste fermée, séparateurs incohérents (décimal égal au séparateur de milliers, ou au séparateur d'un CSV) |
| `reprise-role-restreint` | rôle qui cite une reprise avec `for`, avec une portée autre que `all`, ou avec un `filter` sur l'entité visée |
| `reprise-sans-droit` | aucun rôle du projet, sans `for`, de portée `all` et sans `filter` sur l'entité, n'a `write` sur elle (sans `create: false`) (avertissement : la reprise ne pourra être appliquée par personne) |
| `reprise-sans-fichier-d-essai` | aucun scénario ne joue la reprise (avertissement, donc réserve) |
| `ressource-orpheline` | fichier d'import d'essai cité par aucun scénario (code du premier document, section 9) |
| `capacite-non-activee` | `imports.json` non vide sans la capacité `import` |

## 6. Lecture du fichier et conversions

**Lecture.** Le fichier est lu en entier, en mémoire, après les contrôles de taille. Une erreur de lot (aucune ligne jugée) a un code : `fichier-illisible`, `encodage`, `feuille-absente`, `colonne-absente`, `colonne-en-double` (deux en-têtes identiques), `lot-trop-grand` (plus de 10 000 lignes de données), `decompression` (xlsx au-delà de 100 Mio). Le numéro d'une ligne est celui que voit l'opérateur : la ligne physique d'un CSV (après la ligne d'en-tête), le numéro de rangée d'une feuille.

**Conversions** (une cellule vide vaut `null` pour tous les types ; une cellule non convertible refuse la ligne, code `conversion`, avec la colonne) :

| Type du membre | CSV (texte) | xlsx |
|---|---|---|
| `text`, `email`, `phone`, `url` | le texte, NFC, blancs retirés | texte ; un nombre, écrit sans exposant ni séparateur |
| `integer` | chiffres, signe, séparateur de milliers déclaré | nombre entier |
| `decimal`, `amount` | séparateur décimal (`.` par défaut) et de milliers (rien par défaut ; `" "`, espace insécable, `.` ou `,` déclarés) | nombre brut |
| `date` | `dateFormat` : `YYYY-MM-DD` (défaut), `DD/MM/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`, `MM/DD/YYYY` ; date du calendrier | numéro de série (systèmes 1900 et 1904), ou texte lu comme en CSV |
| `datetime` | `dateFormat` suivi de `HH:mm` ou `HH:mm:ss`, lu dans le fuseau de l'application (`locale.timezone`) | numéro de série avec fraction, dans le fuseau de l'application |
| `time` | `HH:mm` ou `HH:mm:ss` | fraction de jour |
| `boolean` | textes de `true` et `false` déclarés ; par défaut `true`/`false` | booléen, ou texte comme en CSV |
| `enum` | table `values` ; sinon le code, ou le libellé exact de la valeur | idem |
| membre d'état | comme `enum`, puis contrôle des états admis | idem |
| relation vers un | clé de la cible (forme canonique, `src/cles.js`) | idem |
| relation vers plusieurs | clés séparées par `split` | idem |

Ces règles sont du code de defar, identique sur les deux moteurs, au-dessus des lecteurs (décision 16 du premier document) ; `tests/vecteurs/import.json` les fixe.

## 7. Contrôle, application et compte rendu

**Routes** (servies seulement si le modèle déclare une reprise, capacité `import/1` ; sinon `404`) :

| Méthode et chemin | Effet |
|---|---|
| `GET /api/imports` | reprises que l'utilisateur peut lancer → `{ "window": { "open", "until" }, "items": [{ "id": "fournitures:demandes", "label", "entity", "source" }] }` |
| `POST /api/imports/{module}/{nom}/check` (multipart, champ `file`) | contrôle à blanc → `201` et le lot (`status: "checked"`) |
| `POST /api/imports/{module}/{nom}/runs/{id}/apply` (multipart, champ `file`) | application → `200` et le lot (`status: "applied"`), ou `422` `import-rejected` avec le compte rendu, rien d'écrit |
| `GET /api/imports/{module}/{nom}/runs` | journal des lots (`checked`, `applied`, `rejected`), le plus récent d'abord, paginé ; servi aussi fenêtre fermée |
| `GET /api/imports/{module}/{nom}/runs/{id}` | le lot et son compte rendu, paginé (`?outcome=rejected` par défaut) ; servi aussi fenêtre fermée |

**Ordre des contrôles du contrôle à blanc :**

1. reprise inconnue (`404`) ;
2. aucun rôle de la session, après `for`, ne cite la reprise (`403`, `forbidden`) ; aucun rôle de la session sans `for`, de portée `all` s'il en porte une et sans `filter` sur l'entité, n'a `write` sur l'entité avec `create`, et `update` quand `onExisting` vaut `update` (`403`, `forbidden`) ; un membre repris, autre qu'un membre d'état cité par `states` ou un membre `readOnly` du domaine, n'est pas en `write` pour la session (`403`, `attribute-not-writable`, avec la colonne) ;
3. fenêtre fermée (`409`, `import-closed`) ;
4. un autre lot de la même reprise en cours (`409`, `import-busy`) ; `spring-react` tente un verrou consultatif de transaction sans attendre (`pg_try_advisory_xact_lock` ; faux donne `409 import-busy`), et non `pg_advisory_xact_lock`, qui attend, comme pour les données de référence (`DonneesDeReferenceAuDemarrage.java`:57) ; la référence, qui traite une requête à la fois, ne rencontre jamais ce cas ;
5. corps : pas un envoi multipart, ou champ `file` absent (`400`) ; plus de 10 Mio (`413`) ;
6. erreur de lot (`422`, `{ "code", "message" }`, section 6) ;
7. lignes : toutes jugées, en deux passes (identités et clés du fichier d'abord, valeurs ensuite), dans l'ordre du fichier ; rendu `201` même avec des refus.

**Jugement d'une ligne** (derrière un point de reprise) :

1. conversions (section 6) ;
2. identité : une seconde ligne de même identité refuse les deux (`doublon`) ; recherche de l'enregistrement existant, hors supprimés ;
3. existant : mêmes valeurs pour tous les membres repris (une composition comparée comme une liste ordonnée, membres repris seulement) → `unchanged` ; sinon `existe`, ou, si `onExisting` vaut `update`, modification d'un enregistrement écrit par cette reprise et intact depuis (sinon `existe` s'il n'a pas de marque de cette reprise, `modifie-depuis` si sa version n'est plus celle du dernier lot) ; état différent : `etat-modifie` ;
4. états admis (`etat-non-admis`) ;
5. écriture avec les contrôles d'une création ou d'une modification, au nom de l'opérateur pour l'audit et le périmètre, valeurs par défaut évaluées avec la session du système (décision 5) : contrôles 4 à 6 de « Ordre des contrôles en écriture » (`contrat-api.md`:177-188), le contrôle 4 laissant passer les membres d'état cités par `states` et les membres `readOnly` du domaine (décision 8), exemptions retirées, unicité jugée par les index du lot et de la base (décision 15) ; le contrôle 2 (`editableStates`) ne s'applique pas, puisqu'une modification ne vise qu'un enregistrement que la reprise a écrit (décision 9) ; puis les gardes de l'écriture de l'organisation (`execution.md`:112-116 ; un refus y devient l'erreur `forbidden` de la ligne) ;
6. lignes de composition de la seconde feuille, jugées avec leur parent (chemin `lignes.2.quantite`, comme à l'API) ; une ligne de la seconde feuille dont le parent est absent ou refusé est refusée (`parent`) ;
7. référence séquentielle (décision 7) ;
8. ouverture des circuits (décision 6 ; `circuit-franchi`).

Avertissements de ligne (la ligne est reprise) : `hors-de-toute-portee` (entité cloisonnée dont le chemin vers l'organisation est vide : seule une portée `all` la verra, `execution.md`:98) ; `reference-absente` (attribut de référence séquentielle vide, attribué par une transition que la reprise ne franchit pas).

**Application.** *Amendée le 15 décembre 2026 : opérateur, plan confirmé et rejeu, section 0.2.* Contrôles 1 à 5, puis : lot inconnu (`404`) ; lot déjà appliqué (`409`, `import-applied`) ; empreinte du fichier différente (`409`, `import-file-changed`) ; empreinte du modèle résolu différente (`409`, `import-stale`) ; lot avec au moins un refus (`409`, `import-has-rejections`). Puis tout est rejugé dans une transaction ; au moindre refus, elle est annulée et la réponse est `422` avec le nouveau compte rendu, et ce lot refusé est journalisé (`status: "rejected"`) dans une transaction à lui, hors de celle qui a été annulée. Les compteurs sont avancés en dernier (décision 15).

**Journal hors de la transaction du lot.** Le contrôle à blanc s'exécute dans une transaction annulée ; le lot `checked` et ses lignes s'écrivent ensuite dans une transaction à eux (dans la référence, hors de `magasin.transaction`, qui restaure tout à l'annulation), puisque l'application les relit par `runs/{id}`.

**Lot** (forme commune aux deux moteurs) :

```json
{ "id": "…", "import": "fournitures:demandes", "label": "Demandes de l'ancien registre", "status": "checked",
  "by": { "login": "A009", "label": "Zoé Exemple" }, "checkedAt": "…", "appliedAt": null, "windowUntil": "…",
  "file": { "sha256": "…", "size": 48213, "lines": 120 },
  "counts": { "created": 110, "updated": 0, "unchanged": 6, "rejected": 4, "warnings": 1 },
  "ignoredColumns": ["Observations internes"],
  "items": [{ "line": 7, "outcome": "rejected", "errors": [{ "column": "Catégorie", "path": "categorie", "code": "reference", "message": "…" }] }],
  "page": 0, "size": 200, "total": 4 }
```

Les codes et les chemins sont garantis, les messages non (comme pour les erreurs de validation, `execution.md`:250). Le journal (`…/runs`) se lit par qui peut lancer la reprise, fenêtre ouverte ou fermée : la fenêtre borne l'écriture, pas la lecture de ce qui a été fait.

**Marque d'un enregistrement.** La lecture d'un enregistrement (`GET …/{id}`) porte `_import` : `null`, ou `{ "import", "label", "run", "outcome": "created" | "updated", "at", "by": { "login", "label" } }` pour le dernier lot qui l'a écrit. Elle n'est pas servie dans les listes.

**OpenAPI et métadonnées.** Comme pour les paramètres (`contrat-api.md`:262), rien n'est décrit quand le modèle ne déclare pas de reprise.

- `/api/openapi.json` décrit les chemins `/api/imports…` (opérations `reprises`, `controlerReprise`, `appliquerReprise`, `lotsDeReprise`, `lotDeReprise`) et les schémas `Reprise`, `LotDeReprise` et `LigneDeLot` **seulement pour un utilisateur à qui au moins une reprise est permise** (après `for`), comme le reste du document ne décrit que ce que l'utilisateur peut lire (`contrat-api.md`:413).
- Le membre `_import` (schéma `MarqueDeReprise`, nullable) figure dans le schéma de lecture `module.Entité` de chaque entité visée par une reprise, pour tout utilisateur qui lit cette entité : la marque se lit avec l'enregistrement, comme `_audit`.
- `/api/meta/session` gagne `imports: true` quand au moins une reprise est permise à l'utilisateur ; c'est ce que lit le client pour l'entrée de menu « Reprise de données ». `/api/meta/app` ne change pas : la liste des reprises, filtrée par rôle, se lit par `GET /api/imports`.
- La famille `reference` compare déjà les métadonnées de chaque persona entre la cible et la référence (`controles/reference.js`) : `imports` de `/api/meta/session` y entre de lui-même. La famille `reprise` vérifie, persona par persona, que les chemins et schémas de reprise figurent dans l'OpenAPI de qui a une reprise permise et manquent à tout autre, et que `_import` figure au schéma de lecture de l'entité visée.

## 8. États, circuits, historique, référence

**Entrée d'historique** (entité à cycle de vie, création par reprise) :

```json
{ "kind": "created", "source": "import", "import": "fournitures:demandes", "importLabel": "Demandes de l'ancien registre", "run": "…",
  "to": "VALIDEE", "toLabel": "Validée", "at": "…", "by": { "login": "A009", "label": "Zoé Exemple" } }
```

Une modification par reprise n'écrit pas d'entrée : le journal du 18 ne garde que les actes du cycle de vie (`conception-documents.md`, décision 1), et l'état ne change pas (décision 6). Avec `openCircuits`, l'ouverture du circuit suit l'entrée de création, comme dans tout circuit ; l'opérateur figure comme ouvreur du circuit (`openedBy`) et l'auteur retenu comme auteur d'origine déclaré (`declaredAuthor`), jamais comme auteur de l'entrée ni comme auteur authentifié (section 0.2).

**Documents.** Un enregistrement repris dans un état clos n'a pas de document figé : `produce` n'a pas été franchi. Son document à la demande a des emplacements d'étape et de transition vides, comme un enregistrement chargé (`conception-documents.md`, section 4, « Enregistrement chargé »). Les documents de l'ancien outil ne sont pas repris (section 16).

**Référence séquentielle.** Une valeur reprise qui suit le format avance le compteur de sa période (`valeur = max(valeur, n)`) ; une valeur qui ne le suit pas est gardée, contrôlée pour l'unicité, et n'avance rien, comme au chargement (`conception-documents.md`, section 5). Le contrôle à blanc n'avance rien.

**Minuteurs.** Un minuteur `forEach` prendra ensuite les enregistrements repris que son filtre retient, à sa prochaine échéance (`conception-primitives.md`) : le bon le dit dans la section de la reprise.

## 9. Droits, fenêtre, organisation et cloisonnement

- **Droit** : décision 8 ; contrôles 2 de la section 7. La rubrique n'ouvre que les membres d'état cités par `states` et les membres `readOnly` du domaine. Tout autre membre repris garde la règle d'une saisie : il doit être en `write` pour la session (`403`, `attribute-not-writable`), et le validateur refuse un membre qu'un rôle du module de l'entité ayant `write` sur elle n'a qu'en `read` ou `none` (`reprise-membre-masque`). Aucun des rôles en jeu ne porte de `filter` sur l'entité (`reprise-role-restreint`).
- **Fenêtre** : `spring-react` lit `defar.reprise-de-donnees.jusqua` (variable `DEFAR_REPRISE_DE_DONNEES_JUSQUA`, date-heure ISO 8601 avec fuseau). Il journalise au démarrage « Reprise de données ouverte jusqu'au … » ou « fermée ». L'instant est comparé à l'horloge de l'application à chaque requête. En mode essai, la fenêtre est ouverte, sauf `POST /api/essai/reinitialiser { "importClosed": true }` ou un scénario qui déclare `"importClosed": true`. La référence, qui ne tourne qu'à l'essai, suit la même règle.
- **Organisation** : l'organigramme et les rattachements se reprennent comme toute entité, avec les gardes de `execution.md`:112-116. Une structure peut désigner son parent par une ligne plus loin dans le fichier (deux passes). Une boucle refuse les lignes concernées (`cycle`). Personne ne reprend son propre rattachement : la ligne est refusée (`forbidden`).
- **Cloisonnement** : la portée `all` du rôle de reprise, sans `filter`, couvre tout (`execution.md`:98 et 118-130). Une cible d'une entité cloisonnée est donc toujours visible de l'opérateur, et la recherche de l'identité ne lui apprend rien qu'il ne puisse lire. La structure d'un enregistrement repris vient toujours du fichier ou d'une constante, jamais du rattachement de l'opérateur : la reprise d'une entité cloisonnée reprend le premier membre de son chemin (`reprise-sans-structure`), et les défauts s'évaluent avec la session du système, ce qui écarte le défaut d'une relation directe (`moteur.js`:1011-1016). Un enregistrement repris dont la structure est vide reçoit l'avertissement `hors-de-toute-portee`. La portée des autres rôles s'applique ensuite comme d'ordinaire. C'est la réponse à « la reprise (3) reprendra la portée dans sa conception » (`conception-cloisonnement.md`:284).
- **Rôle réservé** : la clé de structure d'un `for` est contrôlée au démarrage (`CLAUDE.md`) ; un organigramme repris après la mise en service la satisfait à la requête suivante (`execution.md`:101-108).

## 10. Volumes et cibles

| Mesure | Référence | `spring-react` |
|---|---|---|
| Contrôle à blanc d'un lot de 10 000 lignes | ≤ 10 s | ≤ 60 s |
| Application du même lot | ≤ 10 s | ≤ 60 s |
| Lot de 1 000 lignes, contrôle puis application | ≤ 2 s | ≤ 10 s |

- Les lots du banc sont produits par `scripts/fichiers-d-import-d-essai.mjs` dans un dossier temporaire, jamais dans le projet : 10 000 demandes fictives avec leurs lignes, sur `epreuve-reprise`.
- Comme les cibles du chantier 14, un temps ne bloque qu'au-delà de trois fois sa cible (`conception-edition-directe.md`, décision 12). La référence est mesurée dans `npm test` ; `spring-react` dans le job qui le fabrique en CI, avec PostgreSQL.
- Base de départ : 198 ms pour 10 000 créations validées sans contrôle d'unicité par parcours, 8,2 s avec (mesures de l'en-tête, sans la contrainte composée retirée par le script) ; le juge d'unicité par index (décision 15), qui couvre aussi les contraintes composées, vise la première.
- `spring-react` n'a pas été mesuré : chaque ligne y coûte une ou plusieurs requêtes (insertion, contrôles d'unicité par index, résolution des clés absentes du lot) et un point de reprise. La cible est à confirmer à l'étape 3 ; si elle n'est pas tenue, la résolution des clés se fait par requêtes groupées avant le jugement des lignes. Le coût des points de reprise (un SAVEPOINT par ligne) se mesure au même moment, avec une session de lecture concurrente (section 18).

## 11. Modèle résolu, capacité, `spring-react`

**Modèle résolu.** Rubrique `imports` : `{ "<module:nom>": { label, entity (qualifiée), source, match (toujours écrit), onExisting (toujours écrit), columns, constants, states, openCircuits, exempt, lines } }` ; rubrique `imports` des rôles de module. Le modèle passe à `defar-modele/2` dès qu'une reprise est déclarée (`formatMinimal`). Les fichiers d'import d'essai sont cités par `essai.json`, jamais par le modèle (`conception-documents.md`, section 8).

**Capacité** (décision 19) :

| Capacité | Niveau | Exécution | Exploitation (phrases du bon) |
|---|---|---|---|
| `import` | au besoin | `import/1` | « La reprise de données n'est possible que jusqu'à l'instant fixé par l'exploitant (`DEFAR_REPRISE_DE_DONNEES_JUSQUA`), par un rôle qui la cite ; chaque lot est journalisé. » ; « Le fichier repris n'est pas conservé ; l'application garde de chaque lot son empreinte, ses comptes et son compte rendu, dont les messages peuvent citer des valeurs du fichier. » |

**`spring-react`.**

- Tables `defar_reprise` et `defar_reprise_ligne`, version 9 des tables du système (décision 17), avec leur migration ; la migration des renommages met à jour `entite` et le nom qualifié de la reprise, comme pour les autres tables `defar_*` (`Migration.java`:413).
- Lecteurs : commons-csv 1.14.1 derrière `BOMInputStream`, POI dans la dernière version corrective de la branche 6.0 au début de l'étape 3, après consultation des avis (`conception-documents.md`, décision 16), avec `ZipSecureFile` et la borne de décompression.
- Taille admise du corps multipart propre aux routes de reprise (10 Mio), distincte de celle des fichiers (`SocleMoteurAutoConfiguration.java`:92-96).
- Réglage de la fenêtre dans `ReglagesDuSocle`.
- Vecteurs rejoués par `VecteursImportTest`.

## 12. Scénarios et vérification

**Étape `import`** (fictive) :

```json
{ "label": "La reprise refuse une catégorie inconnue", "as": "repreneur", "import": "demandes", "file": "demandes-essai.xlsx",
  "expect": { "import": { "created": 18, "rejected": 1, "errors": [{ "line": 7, "column": "Catégorie", "code": "reference" }] } } }
```

```json
{ "label": "La reprise corrigée s'applique sans effet", "as": "repreneur", "import": "demandes", "file": "demandes-essai-corrige.xlsx", "apply": true,
  "expect": { "import": { "created": 19, "rejected": 0 }, "emitted": [], "notified": [] } }
```

- `import` désigne une reprise du module de la fonctionnalité (ou `module:nom`) ; `file` un fichier de `modules/<m>/imports/`. L'exécuteur envoie les octets du fichier, pris dans les ressources de l'essai : la même étape se joue contre une cible distante (`--url`).
- Sans `apply`, l'étape contrôle ; avec `apply: true`, elle contrôle puis applique, et le constat porte sur l'application.
- Le constat `import` compare les comptes qu'il cite, et la liste `errors` entière, dans l'ordre des lignes : `line`, `code`, et `column` s'il est donné. Les messages et l'empreinte ne sont jamais comparés.
- Les refus se constatent comme ailleurs : `"refused": "forbidden"`, `"refused": "import-closed"`.
- Après une application, les étapes `read` et le constat `history` (`conception-documents.md`, section 4) vérifient les valeurs, l'état, `_import` et l'entrée de reprise.
- Une étape `import` d'un scénario tenu à l'écart masque son fichier à l'assistant (`conception-documents.md`, section 9).

**Vecteurs de conformité**, rejoués par les deux moteurs (et par `dotnet-react` à sa reprise) :

- `tests/vecteurs/import.json` : pour chaque fichier de `tests/vecteurs/fichiers/` et une déclaration de source et de colonnes, les lignes typées attendues ou l'erreur attendue (lot ou cellule). Cas : CSV en UTF-8 avec et sans marque d'ordre des octets, en Windows-1252, séquence UTF-8 invalide, octet non défini en Windows-1252 (0x81, 0x8D, 0x8F, 0x90, 0x9D : `encodage` sur les deux moteurs), `;` `,` et tabulation, CRLF et LF, guillemets doublés, retour à la ligne dans un champ, ligne vide, nombre de cellules différent ; xlsx avec chaîne partagée, chaîne en ligne, `t="str"`, formule et valeur en cache, dates en systèmes 1900 et 1904, booléen, flottant non arrondi, cellule fusionnée, feuille masquée, feuille absente ; formats de date, séparateurs, valeurs vraies et fausses, table d'énumération, clés canoniques, caractère hors Latin-1.
- Les fichiers xlsx des vecteurs viennent de deux producteurs : `scripts/fichiers-d-import-d-essai.mjs` (écrivain minimal, outillage de test seulement) et un utilitaire de test Java sur POI ; tous sont fictifs et versés dans le dépôt.

**Famille de contrôles `reprise`** (rang 4, `src/fabrication/controles/reprise.js`), pour chaque reprise et chaque persona :

- refus sans la rubrique (`403`), avec un rôle restreint par `for`, par sa portée ou par un `filter`, sur un membre ordinaire en lecture seule pour la session (`attribute-not-writable`), et fenêtre fermée (`409`) ; journal encore lisible fenêtre fermée ;
- chemins et schémas de reprise présents dans l'OpenAPI de qui a une reprise permise, absents pour tout autre persona ; `_import` au schéma de lecture de l'entité visée ;
- le contrôle à blanc n'écrit rien (comptes et listes inchangés, compteur inchangé) ;
- compte rendu de la cible égal à celui de la référence sur chaque fichier d'import d'essai : comptes, issue de chaque ligne, codes et chemins des erreurs, colonnes ignorées ;
- après l'application : aucun événement, aucune notification, aucun appel sortant ; valeurs des enregistrements repris égales à celles de la référence (par `POST /api/essai/observer`) ; état écrit sans transition ; marque `_import` et entrée d'historique présentes ; `_audit` à l'opérateur ;
- second passage du même fichier : tout `unchanged`, versions inchangées ;
- avec `onExisting: "update"` : un fichier corrigé ne modifie que les membres repris d'enregistrements écrits par la reprise ; un enregistrement modifié depuis dans l'application est refusé (`modifie-depuis`), un enregistrement saisi dans l'application aussi (`existe`) ;
- entité cloisonnée : un enregistrement repris par un opérateur rattaché à une structure garde la structure du fichier, jamais celle de l'opérateur ;
- application refusée sur un fichier changé, un lot avec refus, un lot déjà appliqué ;
- compteur avancé au plus grand rang repris, et première attribution suivante au rang d'après ;
- circuits : ouverts seulement avec `openCircuits`, l'auteur déclaré écarté des approbateurs.

Les modèles altérés qui la vérifient sont dans `tests/fabrication-reprise.test.js` (section 17).

**Rangs.** Les scénarios à étape `import` comptent aux rangs 1 et 3, la famille au rang 4. Aucun rang ne vérifie un fichier réel.

**Section « Reprise de données » du bon** (`src/fabrication/bon-reprise.js`). Pour chaque reprise :

- l'entité, la source (format, encodage, feuille), l'identité, `onExisting` ;
- la correspondance en phrases (« La colonne « Date de la demande » donne « Date de la demande d'origine », au format JJ/MM/AAAA ») et les valeurs fixes ;
- les états écrits sans transition, et l'ouverture des circuits avec son auteur ;
- les rôles qui la lancent ;
- les scénarios et les fichiers d'essai qui l'exercent.

Réserves :

- reprise jouée par aucun scénario ;
- chaque exemption (« `notInPast` n'est pas contrôlé sur « Date du besoin » pendant la reprise ») ;
- « Les états … s'écrivent sans transition : aucune action, aucun événement, aucune notification. » (une par reprise qui écrit un état) ;
- « Avec la mise à jour, un fichier corrigé modifie les enregistrements que la reprise a écrits et que rien n'a touchés depuis, même clos : les états modifiables ne s'appliquent pas à cette correction. » (une par reprise à `onExisting: "update"`) ;
- avertissement `reprise-sans-droit`.

Lignes fixes quand une reprise est déclarée :

- « Les enregistrements repris n'émettent aucun événement : un minuteur ou un abonnement qui les attend les traitera à sa prochaine échéance, ou jamais. »
- « Les dates et auteurs de l'ancien outil ne sont gardés que dans les attributs que la correspondance remplit ; l'audit et l'historique disent la reprise. »

**« Hors du champ ».** La ligne `chaine.js`:42 devient, à l'étape 3 du premier document, « Migration des données d'une version antérieure de l'application (chantier 8). ». Ce chantier ajoute, quand une reprise est déclarée : « Reprise de données depuis un ancien outil : seuls les fichiers d'import d'essai sont vérifiés, ni les fichiers réels, ni leur volume, ni leur qualité, ni leur encodage. »

## 13. Outillage

**Opérations typées** (liste fermée, 19), avec leurs refus codés (dont `capacite-non-activee` sans `import`) :

- **reprise** : `ajouterReprise` (nom, libellé, entité, source), `modifierReprise` (libellé, source, identité, `onExisting`) et `supprimerReprise` (confirmée avec « Utilisé par ») ;
- **colonnes** : `lierColonne` (colonne, membre, formats), `delierColonne` et `definirCorrespondanceDeValeurs` (table `values`) ;
- **valeurs fixes** : `fixerValeur` et `retirerValeurFixe` ;
- **états et circuits** : `admettreEtat`, `retirerEtat`, `ouvrirCircuitsALaReprise` (auteur) et `nePasOuvrirCircuitsALaReprise` ;
- **exemptions** : `exempterDeControle` (refusée sur l'entité d'une dépendance et sur un membre non repris) et `leverExemption` ;
- **compositions** : `lierLignesDeComposition` et `delierLignesDeComposition` ;
- **droits** : `autoriserReprise` et `retirerAutorisationDeReprise` (rubrique `imports`) ;
- **ressource**, réservée à l'analyste : `deposerFichierDImport`. Le retrait passe par `retirerRessource` (premier document).

`renommer` gagne la sorte `reprise`. Les liens de capacité (`liens-capacites.js`) rattachent ces opérations à la ligne `activerCapacite` de `import`.

**Studio.**

- **Vue « Reprises »** au groupe « Modèle », une adresse par reprise.
- **Fiche d'une reprise** :
  - à gauche, l'inventaire du fichier d'essai choisi : en-tête, type deviné, cellules vides, valeurs distinctes (vingt au plus) ;
  - au centre, la correspondance en phrases, saisie par des listes (membre, format, état) et un tableau pour les valeurs d'énumération ; les colonnes sans correspondance sont listées ;
  - à droite, le compte rendu du contrôle de ce fichier par la référence, sur l'état du brouillon (comme l'aperçu, par l'empreinte de l'espace, ressources comprises).
- Le profil d'un fichier tenu à l'écart reste visible de l'analyste, comme les scénarios tenus à l'écart (`studio.md`:354).
- Les cibles du banc du 14 restent tenues sur `guichet-epreuve`, qui ne déclare aucune reprise.

**Assistant.**

- `element_lire` sert la fiche d'une reprise ; `projet_fichiers` liste les fichiers d'import d'essai avec leur inventaire, jamais les octets (`conception-documents.md`, section 9).
- L'assistant propose la correspondance par les opérations typées, depuis l'inventaire et les libellés des membres.
- `deposerFichierDImport` lui est refusé.

**Descripteurs de références**, chacun à l'étape qui l'introduit (section 15) :

| Fichier | Motif | Genre |
|---|---|---|
| `imports` (nouvelle sorte de fichier) | `/imports/*` | `cle-reprise` (nouveau, sur le précédent de `cle-parametre`) |
| | `/imports/*/entity` ; `/imports/*/lines/entity` | `entite` |
| | `/imports/{i}/match/*` ; `/imports/{i}/columns/*/member` ; `/imports/{i}/openCircuits/author` ; `/imports/{i}/exempt/notInPast/*` ; `/imports/{i}/lines/relation` | `membre`, entité `@/imports/{i}/entity` |
| | `/imports/{i}/constants/*` ; `/imports/{i}/states/*` | `cle-membre`, entité `@/imports/{i}/entity` (précédent : `/subscriptions/{i}/reaction/create/set/*`, `references.js`:148) |
| | `/imports/{i}/lines/columns/*/member` | `membre`, entité `@/imports/{i}/lines/entity` |
| | `/imports/*/exempt/rules/*` | `regle` |
| `roles` | `/roles/*/imports/*` | `reprise` (nouveau) |
| `scenarios` | `/scenarios/*/steps/*/import` | `reprise` |
| `requirements` | `realizedBy` | `element-qualifie`, qui apprend la sorte reprise (`fournitures:imports/demandes`) |

Les en-têtes de colonnes, les valeurs sources de `values` et le fichier d'essai (une ressource) ne se renomment pas. Les codes d'énumération et les états cités ne se renomment pas encore : c'est le trou du chantier 8 (`CLAUDE.md`, point 6). Les genres nouveaux, `reprise` et `cle-reprise`, ont leur cas dans `references.js` et dans `utilisations.js` à la même étape que les descripteurs (étape 2), faute de quoi « Utilisé par », sur lequel s'appuient les suppressions confirmées, ignorerait les reprises (`CLAUDE.md`, « Organisation du dépôt »). Le genre `cle-membre` sous une entité désignée par un pointeur `@` existe déjà : `references.js`:148 l'emploie pour les réactions, et `contexte` résout le pointeur quel que soit le genre (`references.js`:260-268).

**Comparaison.** Une reprise se résume en phrases (« Colonne « Urgent » liée à « Urgent », Oui → vrai, Non → faux ») ; un fichier d'import d'essai remplacé, par son inventaire (« 2 colonnes ajoutées, 20 lignes au lieu de 12 »), sur le comparateur de ressources du premier document.

## 14. Projet d'épreuve

`examples/epreuve-reprise/`, **fictif** : un ancien registre de demandes de fournitures, repris dans une application neuve.

- Dépend de `rh-socle` 1.6.0, version du catalogue d'exemples qui ne diffère de 1.5.0 que par l'export de `Agent` et `Structure` en `write` (décision 1 ; organisation : SITE-NORD, SITE-SUD, sous la DG du jeu de `rh-socle`), et de `business-lifecycle` dans la version qui porte `assign`.
- Module `fournitures` : `CategorieFourniture` (liste de référence, clé `code`) ; `Demande` (cycle de vie BROUILLON → SOUMISE → VALIDEE ou REFUSEE → LIVREE, circuit « chef », référence `DF-{year}-{n:4}` attribuée à la soumission, `numeroAncien` unique, `dateOrigine`, cloisonnée par le demandeur, `dateBesoin` en `notInPast`) ; `LigneDemande` (composition).
- Reprises : `categories` (CSV Windows-1252), `structures` et `agents` (sur les entités de `rh-socle`, exportées en `write`, xlsx, sans exemption), `demandes` (xlsx à deux feuilles, `onExisting: update`, `openCircuits` avec l'auteur `demandeur`, exemption `notInPast` sur « Date du besoin », structure par le demandeur).
- Rôles : `repreneur` (sans `for`, portée `all`, sans `filter`), porté avec `administrateur` de `rh-socle` (qui donne `write` sur `Agent` et `Structure`) par la personne qui reprend ; un rôle de site restreint qui ne peut pas reprendre ; un chef par site.
- Capacités activées : `import` et `organization` (`sequences` est par défaut).
- Environ 16 scénarios, dont un tenu à l'écart : ordre des lots, référence inconnue, doublon, conversion, état non admis, exemption, circuit ouvert avec exclusion du demandeur, second passage inchangé, mise à jour, compteur avancé, fenêtre fermée, rôle restreint refusé, propre rattachement refusé, aucun effet, mise à jour refusée sur une demande approuvée depuis (`modifie-depuis`), structure gardée quand l'opératrice est rattachée à un autre site.
- Fabriqué en CI sur les cibles `reference` et `spring-react`.

## 15. Ordre de réalisation

Chaque étape garde `npm test` vert, ainsi que le job « Studio dans un navigateur », le banc du studio et la CI ; les sept projets d'exemple (dont `epreuve-documents` du premier document) restent valides, et ce chantier ne change pas leurs scénarios. Chaque étape livre ensemble le schéma, le validateur, la référence **et la spécification** de ce qu'elle introduit : aucune notion n'est acceptée par un schéma avant d'être exécutée par la référence, si bien qu'aucune n'entre au différé (`conception-documents.md`, section 3 ; `conception-capacites.md`:162 et 216). C'est pourquoi la déclaration et son exécution dans la référence forment une seule étape. La référence d'abord, `spring-react` ensuite. `dotnet-react` : à sa reprise.

1. **Lecteurs et conversions dans la référence.** Aucune notion du modèle n'y entre.
   - lecteurs CSV et xlsx faits maison (`src/tableur/`), borne de décompression, contrôle des octets non définis en Windows-1252 ;
   - conversions de la section 6 ;
   - `tests/vecteurs/import.json`, `tests/vecteurs/fichiers/`, `scripts/fichiers-d-import-d-essai.mjs` ;
   - taille et nombre de lignes des fichiers d'import d'essai dans le contrôle des ressources ;
   - spécification : `metamodele.md` (« Reprise de données », lecture), `validateur.md` (taille).
2. **Déclaration, validateur et exécution dans la référence.**
   - `imports.schema.json`, rubrique `imports` de `roles.json`, chargement dans `projet.js` ;
   - codes de la section 5, dont `reprise-entite-en-lecture` et `reprise-sans-structure` ;
   - `rh-socle` 1.6.0 au catalogue d'exemples (export de `Agent` et `Structure` en `write`) ;
   - capacité `import`, `import/1`, résolution (`imports` du modèle résolu) ;
   - descripteurs de références de la section 13, genres `reprise` et `cle-reprise` avec leur cas dans `references.js` **et** `utilisations.js` ;
   - routes, contrôle à blanc et application, juge d'unicité par index (option de `valider`), index par lot, points de reprise, journal hors de la transaction du lot, fenêtre à l'essai ;
   - garde de `onExisting: "update"` (marque et version), égalité ordonnée des compositions ;
   - marque `_import`, entrée d'historique, compteurs, circuits avec auteur ;
   - OpenAPI et `/api/meta/session` (section 7) ;
   - étape de scénario `import` et constat, `importClosed` ;
   - client : page « Reprise de données », marque sur la fiche, entrée dans le panneau « Historique » ;
   - projet `examples/epreuve-reprise/` et ses scénarios ;
   - mesures de la référence (section 10) ;
   - spécification : `metamodele.md`, `schemas.md`, `validateur.md`, `modele-resolu.md`, `edition.md` (genres), `execution.md`, `contrat-api.md`, `scenarios.md`, `client-web.md`.
3. **`spring-react`.**
   - tables de la version 9 et migration ;
   - lecteurs (commons-csv, POI), `VecteursImportTest` ;
   - routes, verrou consultatif sans attente (`pg_try_advisory_xact_lock`), fenêtre (`ReglagesDuSocle`), taille du corps, OpenAPI et `/api/meta/session` ;
   - scénarios de `epreuve-reprise` au rang 3, projet fabriqué en CI ;
   - mesures de `spring-react` (section 10), dont le coût des SAVEPOINT avec une session de lecture concurrente ; repli de la section 18 si besoin ;
   - spécification : `cibles/spring-react.md` (tables, variable, exploitation).
4. **Chaîne.**
   - famille `reprise` et ses modèles altérés ;
   - section « Reprise de données » du bon, réserves, lignes fixes et ligne « Hors du champ » ;
   - titre de la famille `transitions` (section 2) ;
   - spécification : `fabrication.md`.
5. **Outillage.**
   - les 19 opérations, `renommer` de sorte `reprise` ;
   - vue et fiche du studio, compte rendu à droite ; la matrice des droits montre la rubrique `imports` d'un rôle local à côté du droit `write` d'un rôle du module de l'entité ;
   - assistant (`element_lire`, inventaire) ;
   - comparaison ;
   - spécification : `edition.md`, `assistant.md`, `studio.md`.
6. **Documents de fin de chantier.**
   - `metamodele.md`:81 ; `conception-capacites.md`:220 ; `orientation.md` (rang 7) ;
   - `programme-version-utilisable.md` (chantier 3 et ses constats, dont la l. 116) ;
   - `CLAUDE.md` proposé, avec l'amendement de la décision « Une règle `validation` portant sur une entité s'applique d'office » (section 2) et le premier effet du niveau d'un export (décision 1).

## 16. Hors champ

- les pièces jointes de l'ancien outil (membres `file` et `image`) et ses documents produits ;
- l'historique des étapes de l'ancien outil, au-delà des attributs que l'analyste déclare ;
- le traitement en arrière-plan et les lots de plus de 10 000 lignes ou 10 Mio ;
- ODS, `.xls`, JSON, XML, la détection d'encodage, les encodages autres qu'UTF-8 et Windows-1252 ;
- la création implicite de valeurs de référence, de structures ou de personnes ;
- la suppression par reprise ;
- les compositions depuis un CSV ;
- les rôles applicatifs des personnes, qui viennent du fournisseur d'identité ;
- la synchronisation périodique et `upsert/1` (décision 20) ;
- la migration et le remplissage entre versions (chantier 8) ;
- l'import de tableur du parcours 1 du studio, qui propose des entités (`studio.md`:99) ;
- la conservation et la purge des comptes rendus (chantier 23) ;
- `cibles/dotnet-react` ;
- toute modification des fichiers de modèle de `guichet-epreuve`.

## 17. Tests attendus

Compléter par les critères de la section 0.5.

- **Schémas.** Un cas valide et un cas invalide par forme nouvelle dans `tests/valides/` et `tests/invalides/`, attendus dans `attendus.json` : `imports` (CSV, xlsx, `lines`, `match` composé), rubrique `imports`, étape et constat `import` du schéma des scénarios, `importClosed`.
- **Validateur** (mutations de `epreuve-reprise`, une anomalie par cas) : chaque code de la section 5, dont `reprise-entite-en-lecture` (la même reprise sur `rh-socle` 1.5.0), `reprise-exemption` (exemption sur une entité de `rh-socle` ; exemption d'un membre non repris), `reprise-sans-structure` (colonne « Demandeur » retirée), `reprise-etat-d-attente`, `reprise-auteur`, `reprise-role-restreint` (avec `for` ; avec une portée `structure` ; avec un `filter`), `reprise-membre-masque` (membre en `read` ; membre à `none`), `reprise-sans-identite` (`match` qui n'est pas une contrainte `unique`), `reprise-lignes` (CSV), `capacite-non-activee`.
- **Vecteurs** : `import.json`, rejoué par la référence et par `spring-react` (`VecteursImportTest`), et par `dotnet-react` à sa reprise.
- **Moteur de référence** :
  - contrôle à blanc sans écriture, compteurs compris ;
  - application tout ou rien après un changement concurrent (une valeur unique prise entre le contrôle et l'application) ;
  - doublon dans le fichier, sur ses deux lignes ;
  - `unchanged` au second passage, version inchangée ;
  - mise à jour des seuls membres repris, état jamais changé, y compris sur un enregistrement repris clos ;
  - `update` refusé sur un enregistrement saisi dans l'application (`existe`) et sur un enregistrement repris puis modifié, avancé ou approuvé (`modifie-depuis`) ;
  - composition : même liste dans le même ordre → `unchanged` ; ordre changé → `updated` ;
  - entité cloisonnée par relation directe : structure du fichier gardée, jamais celle de l'opérateur ; structure vide → `hors-de-toute-portee` ;
  - membre ordinaire repris en lecture seule pour la session → `403 attribute-not-writable` ;
  - lot `checked` relu après l'annulation de sa transaction ; application refusée journalisée `rejected` ; journal lu fenêtre fermée ;
  - unicité d'un attribut et d'une contrainte composée jugée par le juge d'unicité, avec le même résultat que `autres()` ;
  - aucun événement, notification ni appel ; aucun `onComplete` ;
  - circuit ouvert avec l'auteur déclaré écarté ; `circuit-franchi` ;
  - `_audit` à l'opérateur, `_import` et entrée d'historique ;
  - compteur avancé, valeur hors format gardée sans avancer ;
  - propre rattachement refusé ; boucle de structures refusée ;
  - enregistrement supprimé jamais ranimé ;
  - fenêtre fermée.
- **`spring-react`** : migration 8 → 9 ; deux lots simultanés de la même reprise (`409 import-busy` immédiat, sans attente) ; fichier Windows-1252 à octet non défini (`encodage`) ; application concurrente d'une saisie de même valeur unique (refus de la ligne, jamais `500`) ; fenêtre lue de la configuration et passée ; corps de plus de 10 Mio (`413`) ; xlsx piégé (`decompression`).
- **Scénarios** de `epreuve-reprise`, aux rangs 1 et 3.
- **Famille `reprise`**, vérifiée par modèles altérés (`tests/fabrication-reprise.test.js`) : moteur qui émet l'événement de création ; qui applique un lot avec refus ; qui garde les lignes valides d'un lot refusé ; qui ignore la fenêtre ; qui n'avance pas le compteur ; qui réécrit `_audit` avec une date d'origine ; qui change l'état d'un existant ; qui ouvre un circuit sans auteur ; qui rend un autre code sur une ligne ; qui arrondit un flottant ; qui met à jour un enregistrement modifié depuis la reprise ; qui rattache l'enregistrement repris à la structure de l'opérateur ; qui décrit les routes de reprise dans l'OpenAPI d'un persona sans reprise.
- **Renommage** : une reprise renommée (clé, rubrique des rôles, étape de scénario, `realizedBy`) ; un membre renommé suivi dans `match`, `columns`, `constants`, `states`, `exempt`, `lines`.
- **Outillage** : les 19 opérations, chacune avec un cas valide, ses refus et son résumé ; `deposerFichierDImport` refusé à l'assistant ; inventaire sans octets ; fichier tenu à l'écart masqué ; comparateur.
- **Navigateur** : page « Reprise de données » du client (Playwright) ; fiche de reprise du studio dans le job « Studio dans un navigateur ».
- **Volumes** : cibles de la section 10.
- **Non-régression** : les tests existants restent verts, `charger` inchangé, la validation commune de `creer` et `modifier` inchangée sans l'option d'unicité de `valider` (mêmes erreurs sur les projets d'exemple), et le banc du studio aussi.

## 18. Points douteux

Tranchés par la section 0 : la mise à jour d'un enregistrement repris clos (0.2, `correctClosed`), les messages du compte rendu (0.2, sans valeur), le lecteur xlsx (0.3).

- **Cibles de `spring-react`** non mesurées : PostgreSQL n'a pas été lancé pour ce document. 60 s pour 10 000 lignes est une estimation ; la résolution groupée des clés est le repli (section 10).
- **Transaction d'un lot** : jusqu'à une minute de transaction dans `spring-react`. Les lignes créées restent invisibles aux autres jusqu'à la fin, et une saisie concurrente d'une même valeur unique attend puis échoue d'un côté. Le bon recommande de reprendre hors des heures de saisie ; à revoir si le pilote montre une gêne.
- **Points de reprise dans PostgreSQL** : `Magasin.pointDeReprise` (`Magasin.java`:190) ouvre une transaction imbriquée, donc un SAVEPOINT ; un lot de 10 000 lignes en ouvrirait jusqu'à 10 000 dans une transaction d'une minute. Au-delà de 64 sous-transactions qui écrivent, PostgreSQL déborde le cache des sous-transactions de la session (`PGPROC_MAX_CACHED_SUBXIDS`), ce qui ralentit les lectures concurrentes (`pg_subtrans`). C'est un comportement connu de PostgreSQL, non mesuré ici, et la cible de 60 s ne l'intègre pas. Il se mesure à l'étape 3 avec une session de lecture concurrente pendant le lot. Repli : juger toutes les lignes sans écrire (contrôles seuls, unicité par les index du lot et de la base), puis, si aucune n'est refusée, écrire le lot d'un bloc, sans point de reprise ; à défaut, un point de reprise par paquet de lignes, une ligne refusée faisant rejuger son paquet ligne à ligne.
- **Fenêtre par la configuration** : l'ouvrir demande un redémarrage de l'application. Si c'est trop lourd en service, une ouverture par l'exploitant à chaud (commande d'exploitation, à côté d'`OutilMigrations`) serait l'étape suivante ; jamais une ouverture par un rôle de l'application.
- **Exemptions** : `notInPast` et des règles nommées de l'entité seulement, jamais sur l'entité d'une dépendance. Une contrainte `after` ou `between` qui compare à une date de l'année en cours n'est pas exemptable ; si un ancien outil le demande, il faudra un attribut d'origine ou une règle nommée.
- **Auteur d'un circuit ouvert** : il est pris dans les données de l'ancien outil, non authentifié. Il ne sert qu'à écarter cette personne des approbateurs ; il n'apparaît dans aucune entrée d'historique comme auteur d'un acte.
- **Messages du compte rendu** : ils peuvent citer des valeurs du fichier, gardées dans `defar_reprise_ligne` sans purge. C'est une donnée sensible possible (E19), renvoyée au chantier 23 ; la phrase d'exploitation le dit.
- **Lecteur xlsx fait maison** : son coût est inconnu. exceljs n'est pas un repli praticable tel quel : 4.4.0 apporte deux avis « high » (7 avis à un second essai, 8 d'après le premier document), qui feraient échouer `npm audit --audit-level=high` en CI (`conception-documents.md`, décision 16). Il ne le devient qu'avec une exception d'audit nommée et datée, retenue par le porteur. Sans elle, le repli est de livrer la reprise en CSV d'abord (l'opérateur enregistre l'export en CSV) ; les compositions (`lines`, xlsx seulement) attendent alors le lecteur xlsx, qui vient avec l'export Excel du chantier 2.
- **Encodages** : un export en UTF-16 (« texte Unicode » d'un tableur) ou en ISO-8859-15 est refusé (`encodage`) ; l'opérateur le réenregistre. À revoir si un ancien outil réel ne sait pas faire autrement.
- **Reprise sur une entité du catalogue** : le droit vient de deux modules (la rubrique d'un rôle local, `write` d'un rôle du catalogue) et suppose que le fournisseur exporte l'entité en `write`. Si le `rh-socle` réel du second pilote garde ses entités en lecture, l'organigramme et les fiches se chargent comme données de référence (analyse, décision 17), sans reprise. La matrice des droits du studio doit montrer les deux droits ; à vérifier à l'étape 5.
- **Mise à jour d'un enregistrement repris clos** : la décision 9 lève les états modifiables pour un enregistrement que seule la reprise a écrit. Si le porteur juge que même cette correction doit passer par une transition ou une migration, la règle devient : contrôle 2 appliqué, ligne refusée `not-editable`.
- **Numéro de version des tables** (9) : il suppose les versions 6 à 8 du premier document réalisées avant.

## Notes de réalisation

**Étape 1, réalisée le 15 décembre 2026** (lecteurs et conversions dans la référence ; décisions encore à relire par Ismaël, qui a demandé de lancer cette étape pendant sa relecture). Aucune notion du modèle n'entre : `src/tableur/` (`zip.js`, `csv.js`, `xlsx.js`, `conversions.js`, `commun.js`, point d'entrée `index.js`), vecteurs `tests/vecteurs/import.json` rejoués par `tests/vecteurs-import.test.js`, classeurs fictifs `tests/vecteurs/fichiers/import-*.xlsx` produits par `scripts/fichiers-d-import-d-essai.mjs`, contrôle des fichiers d'import d'essai dans `src/ressources.js` (1 Mio, 2 000 lignes, classeur lisible), spécification dans `metamodele.md` (« Reprise de données ») et `validateur.md` (`ressource-invalide`).

Précisions prises en réalisant, que la conception ne tranchait pas (toutes fixées par les vecteurs, donc à reproduire dans `spring-react`) :

- **Numéro d'une ligne CSV** : la ligne physique où elle commence, 1 étant la première ligne du fichier (la ligne d'en-tête comprise), comme le numéro de rangée d'une feuille ; `headerRow` désigne aussi une ligne physique.
- **Lignes vides** : une ligne CSV de blancs ou de séparateurs seuls est ignorée, comme une rangée vide d'une feuille (la conception ne parlait que d'une ligne « entièrement vide » ; les exports de tableur ajoutent souvent des lignes « ;;; »).
- **Guillemets** : un guillemet au milieu d'un champ sans guillemets est un caractère ordinaire (comportement de commons-csv) ; un caractère après un guillemet fermant, ou un guillemet jamais fermé, rendent le fichier illisible (`fichier-illisible`). CR seul compte comme une fin de ligne.
- **En-tête** : une cellule d'en-tête vide ne nomme aucune colonne (ses cellules ne sont jamais lues) ; une ligne d'en-tête vide ou absente rend le fichier illisible ; un nom de feuille se compare exactement, casse comprise.
- **Classeur** : une cellule `t="d"` (dates ISO du format strict) est lue comme texte ; une archive chiffrée, ZIP64 ou sur plusieurs volumes est illisible.
- **Arrondis** : une fraction de jour (heure, ou date et heure d'un classeur) s'arrondit à la seconde la plus proche, la moitié vers le haut ; une heure qui s'arrondit à 24:00 est refusée. Un numéro de série non entier est refusé pour un membre `date`.
- **Énumération** : la table `values` d'abord, puis le code exact, puis le libellé exact (un libellé porté par deux valeurs est refusé).
- **Relation vers plusieurs** : `split` vaut `,` par défaut dans le lecteur (le validateur de l'étape 2 dira s'il est obligatoire) ; une clé vide refuse la cellule ; les doublons sont retirés.
- **Fichier d'import d'essai** : « 2 000 lignes » compte les lignes non vides, en-tête compris, par feuille d'un classeur ; un CSV en windows-1252 est reconnu comme CSV s'il ne contient ni octet non défini ni caractère de contrôle autre que tabulation et fins de ligne (l'encodage, lui, est déclaré par la reprise).
- **Séparateur de milliers** : seuls ceux de la liste fermée ; l'espace fine insécable (U+202F) de certains tableurs récents n'en fait pas partie. À revoir si le pilote en rencontre.

**Étape 2, réalisée le 15 décembre 2026** (déclaration, validateur et exécution dans la référence ; moteur et API seuls, sans écrans : la page du client et l'éditeur du studio attendent les maquettes UX-R1 et UX-R2, section 0). Réalisé : `schemas/imports.schema.json` (CSV seul, `lines` refusé), rubrique `imports` de `roles.json`, chargement dans `src/projet.js` ; `src/validateur-reprises.js` (codes de la section 5, `reprise-entite-en-lecture` et `reprise-sans-structure` compris, étapes `import` des scénarios) ; `rh-socle` 1.6.0 au catalogue d'exemples (*corrigé le 18 décembre 2026 : non livré, voir 0.9*) ; capacité `import` et `import/1`, rubrique `imports` du modèle résolu ; genres `reprise` et `cle-reprise` dans `src/references.js` et `src/utilisations.js` ; `src/execution/reprise.js` (routes, contrôle à blanc et application, juge d'unicité par index, journal hors de la transaction, fenêtre à l'essai, marque `_import`, historique, compteurs, circuits avec auteur) ; OpenAPI et `/api/meta/session` ; étape de scénario `import`, constat `import`, `importClosed` ; projet `examples/epreuve-reprise/` (sept scénarios, dont un tenu à l'écart, et quatre fichiers d'import d'essai fictifs) ; spécification dans `metamodele.md`, `schemas.md`, `validateur.md`, `modele-resolu.md`, `edition.md`, `execution.md`, `contrat-api.md` et `scenarios.md`. Tests : `tests/validateur-reprises.test.js`, `tests/references-reprises.test.js`, `tests/execution-reprise.test.js`. Restent de l'étape 2 : la page « Reprise de données » du client, la marque sur la fiche et l'entrée du panneau « Historique » (après validation des maquettes), et les mesures de la référence (section 10).

Précisions prises en réalisant (à reproduire dans `spring-react`) :

- **Valeurs comparées d'un enregistrement existant** : une cellule vide vaut le défaut du membre, et une référence séquentielle vide le numéro déjà attribué ; sans cela, un second passage du même fichier donnait `etat-clos` ou `modifie-depuis` au lieu de `unchanged`.
- **Lot rejeté** : un lot journalisé `rejected` (rejeu en échec) ne s'applique plus (`409 import-stale`) ; il faut contrôler de nouveau.
- **Écart de l'auteur** : l'auteur déclaré (`openCircuits.author`) est écarté des approbateurs comme l'ouvreur, à l'ouverture comme à l'escalade, sauf `allowSelfApproval` ; un circuit dont la première étape (séquentiel) ou une étape (parallèle) n'aurait aucun approbateur refuse la ligne (`circuit-sans-approbateur`), un circuit franchi d'office aussi (`circuit-franchi`).
- **Étape `import`** : le fichier est désigné par son seul nom, sous `imports/` du module de la reprise ; la résolution le remplace par `{ resource, name, mediaType }` et l'exécuteur en envoie les octets (multipart en HTTP). Le constat compare les comptes cités et, s'ils sont cités, les listes entières `errors` et `lineWarnings` (avertissements) dans l'ordre des lignes. Un fichier d'import d'essai qu'aucune étape ne cite est `ressource-orpheline`.
- **Studio** : `GET /api/projet` ne sert plus la description des capacités (inutilisée par la page), pour tenir la cible de 5 000 octets malgré la ligne « Reprise de données ».

**Étape 3, réalisée le 17 décembre 2026** (`spring-react`, mandat d'Ismaël du 17 décembre 2026 : partir du code `spring-react` de `claude/keen-pasteur-kt351a`, jamais fusionnée, adapté à la section 0). Réalisé : lecteur CSV sur commons-csv sans Apache POI (section 0.8), conversions aux messages fermés de la référence (aucune valeur de cellule), `defar.socle.moteur.Reprises` porté de `src/execution/reprise.js` (plan confirmé et ses écarts, ordre des refus, `import-busy`, prévision des circuits au contrôle, auteur déclaré écarté de toutes les étapes et gardé dans `defar_approbation.auteur_declare`), tables `defar_reprise` et `defar_reprise_ligne` (version 9 des tables du système), routes et OpenAPI identiques à la référence, fenêtre et son motif (`DEFAR_REPRISE_DE_DONNEES_MOTIF`, servi en `window.reason`). Ajouts d'API demandés avec la validation des maquettes, faits dans les deux moteurs : colonnes attendues et exemptions de chaque reprise dans `GET /api/imports`, filtre `?column=` et comptes par colonne d'un lot, et une ligne créée qui ne cite son enregistrement que dans un lot appliqué. `epreuve-reprise` est conforme avec réserves sur `spring-react` (7 scénarios sur 7 au rang 3) et fabriqué en CI sur les deux cibles. Précision prise en réalisant : le plan relu de `jsonb` a ses clés réordonnées, d'où une comparaison champ par champ. Spécification : `docs/cibles/spring-react.md`, « Reprise de données » ; avancement : `cibles/spring-react/AVANCEMENT.md`. Restent : la page du client et l'éditeur du studio (maquettes validées, fichiers attendus), puis les étapes 4 à 6.

**Étape 4, réalisée le 17 décembre 2026** (chaîne). Famille de contrôles `reprise` (`src/fabrication/controles/reprise.js`, rang 4) jouée sur les fichiers d'import d'essai que citent les scénarios : droits (403, liste, OpenAPI), fenêtre fermée, contrôle à blanc sans écriture et sans valeur de cellule dans les messages, compte rendu et valeurs égaux à ceux de la référence, refus de l'application (autre fichier, autre plan, autre opérateur, lot qui a des refus, lot déjà appliqué), application sans événement, notification ni appel, marque et historique, second passage inchangé ; 113 contrôles sur `epreuve-reprise`, verts sur la référence et sur `spring-react`, vérifiés par dix modèles altérés (`tests/fabrication-reprise.test.js`). Section « Reprise de données » du bon (`src/fabrication/bon-reprise.js`), ses réserves, ses lignes fixes et sa ligne « Hors du champ » ; phrases d'une reprise partagées avec l'outillage (`src/phrases-reprises.js`). Le titre de la famille `transitions` dit « hors reprise de données ». Précisions prises en réalisant : la réserve d'une reprise à `onExisting: "update"` suit la section 0 (un enregistrement clos reste protégé sauf `correctClosed`, qui a sa propre réserve avec son motif) ; une ligne fixe de plus dit que seuls des fichiers fictifs ont été contrôlés (décision 13) ; les cas « rôle restreint par `for`, portée ou `filter` », « structure gardée » et « compteur avancé » restent aux scénarios et à la famille `portee`, faute de persona qui les porte dans `epreuve-reprise`.

**Étape 6, réalisée le 17 décembre 2026** (documents de fin de chantier) : `metamodele.md` (« Imports de données »), `conception-capacites.md` (ligne du chantier 3), `orientation.md` (rang 7), `programme-version-utilisable.md` (chantier 3, ligne du rang 7 et constats), `CLAUDE.md` proposé, avec l'amendement de « Une règle `validation` portant sur une entité s'applique d'office » et le premier effet du niveau d'un export. **Chantier réalisé (étapes 1 à 6)**, CSV seul ; restent différés le xlsx et les compositions (section 0.8).

**Étape 5, réalisée le 17 décembre 2026** (outillage et studio). Dix-sept opérations typées (`ajouterReprise` à `deposerFichierDImport`, `docs/edition.md`, « Reprises de données ») et `renommer` de genre `reprise` ; les deux opérations des compositions sont différées avec les compositions (section 0.8). Résumés de la comparaison, rubrique `imports` des rôles comprise. Studio selon la maquette UX-R2 et ses corrections : vue « Reprises », fiche, fichier d'essai tenu à l'écart marqué pour l'analyste et caché à l'assistant, inventaire par colonne, compte rendu du contrôle à blanc par la référence recalculé après chaque saisie, onglets et filtre par colonne, sans pourcentage ; saisies en médiane de 21 ms sur `epreuve-reprise` (cible 300 ms). Précision prise en réalisant : pour tenir la cible du contexte de l'assistant malgré les dix-sept opérations, le schéma de `proposer` porte `pourquoi` et `hypothese` une seule fois (`docs/assistant.md`).

