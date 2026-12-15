# Conception : reprise de données depuis un ancien outil

Document de conception du 14 décembre 2026. **Statut : retenue par délégation le 14 décembre 2026 (« carte blanche » du porteur), à revoir par Ismaël.** Chaque recommandation de la section 1 est écrite pour être retenue telle quelle. Révisé le même jour après relecture : niveau d'export, mise à jour bornée, droits de la rubrique, cloisonnement, OpenAPI, ordre sans différé.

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

4. **Un contrôle à blanc obligatoire, puis une application tout ou rien.**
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

5. **Contrôles : ceux d'une création, plus l'unicité dans le fichier.**
   - **Chaque ligne est jugée comme une création ou une modification : formes des valeurs, obligatoires, options des attributs, contraintes du domaine, unicité (en base et entre les lignes du fichier), règles `validation` de l'entité (parties à implémenter comprises), existence des cibles, gardes de l'écriture de l'organisation.**
   - **Deux exemptions seulement, déclarées par la reprise : `notInPast` sur des membres nommés, repris en colonne ou en constante, et des règles `validation` nommées de l'entité. Chaque exemption est une réserve au bon. Aucune exemption sur l'entité d'une dépendance (décision 1).**
   - **Un membre calculé ne se reprend pas. Les valeurs par défaut s'appliquent aux membres non repris, évaluées comme par le système (`currentUser` vaut `null`).**
   - **La structure de rattachement d'une entité cloisonnée n'est jamais prise de l'opérateur : la reprise d'une entité cloisonnée doit reprendre, en colonne ou en constante, le premier membre de son chemin vers l'organisation (`behaviors.dataScope`), sinon le validateur la refuse (`reprise-sans-structure`). Une valeur vide laisse l'enregistrement hors de toute portée restreinte (avertissement `hors-de-toute-portee`).**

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
   - **L'état d'un enregistrement existant n'est jamais changé par une reprise (`etat-modifie`).**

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

9. **Répétable et idempotente.**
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

17. **Stockage : deux tables du système dans `spring-react`, version 9.**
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

**Application.** Contrôles 1 à 5, puis : lot inconnu (`404`) ; lot déjà appliqué (`409`, `import-applied`) ; empreinte du fichier différente (`409`, `import-file-changed`) ; empreinte du modèle résolu différente (`409`, `import-stale`) ; lot avec au moins un refus (`409`, `import-has-rejections`). Puis tout est rejugé dans une transaction ; au moindre refus, elle est annulée et la réponse est `422` avec le nouveau compte rendu, et ce lot refusé est journalisé (`status: "rejected"`) dans une transaction à lui, hors de celle qui a été annulée. Les compteurs sont avancés en dernier (décision 15).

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

Une modification par reprise n'écrit pas d'entrée : le journal du 18 ne garde que les actes du cycle de vie (`conception-documents.md`, décision 1), et l'état ne change pas (décision 6). Avec `openCircuits`, l'ouverture du circuit suit l'entrée de création, comme dans tout circuit ; l'auteur retenu figure comme ouvreur du circuit (`openedBy`), jamais comme auteur de l'entrée.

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

*Étape 1 réalisée le 15 décembre 2026 (lecteurs et conversions dans la référence).*

**Ce qui est fait.**

- **Lecteurs faits maison** (`src/tableur/`, sans dépendance nouvelle : ni exceljs, ni bibliothèque CSV ; `npm audit` inchangé). `zip.js` lit une archive ZIP sur `node:zlib` sous une borne de décompression commune à toute l'archive (`DECOMPRESSION_MAX`, 100 Mio), jugée deux fois : sur les tailles annoncées par le répertoire central, puis à la décompression de chaque partie lue (une partie qui se décompresse au-delà de sa taille annoncée est une archive qui ment : `decompression`). `xml.js` lit les parties au fil du texte, sans arbre (une feuille peut peser 100 Mio), et refuse toute déclaration de type de document. `xlsx.js` ouvre le classeur par ses relations (`_rels/.rels`, puis celles du classeur), lit les chaînes partagées et une feuille nommée, rangée par rangée, en ne gardant que les cellules demandées (lecture bornée, ci-dessous « Après relecture »). `csv.js` décode et analyse un CSV, lui aussi au fil du texte. `conversions.js` porte les conversions de la section 6, `lecture.js` le lot (`lireLot` : en-têtes, colonnes ignorées, lignes typées ou refusées) et `compterLignes` (contrôle des ressources), `erreurs.js` les sept codes d'erreur de lot.
- **Règles communes de la décision 18**, telles que la section 6 les écrit : décodage strict, contrôle des cinq octets non définis en Windows-1252 avant le décodage, marque d'ordre des octets UTF-8 retirée, ligne entièrement vide ignorée, nombre de cellules différent refusé (`colonnes`) ; valeurs en cache seules, nombre brut, chaîne partagée, chaîne en ligne et `t="str"` en texte, dates des systèmes 1900 et 1904, fusion lue dans sa première cellule seule, feuille et rangée masquées lues ; texte en NFC, blancs retirés, cellule vide à `null`.
- **Vecteurs** `tests/vecteurs/import.json` (30 cas) sur 22 fichiers fictifs `tests/vecteurs/fichiers/import-*`, produits par `scripts/fichiers-d-import-d-essai.mjs` (écrivain xlsx minimal et archive ZIP, outillage de test seulement ; `--verifier` rejoué par les tests). Ils exercent les sept codes d'erreur de lot et les deux codes de ligne (`colonnes`, `conversion`). Les valeurs attendues ont été relues une à une ; les dates et instants l'ont été contre un calcul indépendant (Python, `zoneinfo`). Le README des vecteurs les décrit.
- **Tests** `tests/tableur.test.js` (73) : vecteurs ; robustesse des CSV (cinq octets non définis, marques, caractère nul, UTF-16, séquences invalides, guillemets, fins de ligne mêlées, dernière ligne sans fin de ligne, blancs insécables, NFC des en-têtes) ; des archives (taille annoncée fausse, somme des parties au-delà de la borne, borne en option, archive tronquée, CRC faux, méthode bzip2, chiffrée, ZIP64, entrée en double) ; des parties XML (préfixes, entités, CDATA, runs et prononciations, `_x000D_`, `DOCTYPE`, entité inconnue, encodage UTF-16 déclaré, rangées hors d'ordre, références fausses, chaîne partagée inconnue) ; des conversions (numéros de série, arrondis, fuseau, nombres écrits en texte, milliers, énumérations, booléens, clés) ; volumes (10 000 lignes) ; contrôle des ressources.
- **Ressources** (`src/ressources.js`, sorte `fichier-d-import`) : 1 Mio (au lieu des 5 Mio provisoires du premier document) et 2 000 lignes non vides au plus (`lignesMax`, décision 11) ; un classeur illisible ou piégé est refusé avec le message du lecteur ; l'extraction donne les lignes non vides et les noms des feuilles d'un classeur (« classeur xlsx, 2 feuilles, 11 lignes, 3 Kio »).
- **Spécification** : `metamodele.md`, nouvelle section « Reprise de données » (lecture, conversions, erreurs de lot, fichiers d'import d'essai) et ligne des ressources ; `validateur.md`, ligne `ressource-invalide` (CSV en Windows-1252, taille, lignes, classeur lisible).
- **Mesures** de la lecture seule (Node 22, conteneur de la session) : 10 000 rangées de cinq colonnes, environ 90 ms pour un classeur de 270 Kio, 30 ms pour un CSV de 460 Kio, conversions comprises. Ces chiffres ne valent que pour un classeur étroit : les classeurs larges ou denses de la relecture sont mesurés ci-dessous (« Après relecture »), où la lecture prend jusqu'à 1,9 s de la cible de 10 s d'un lot (section 10).
- **Contre-épreuve hors du dépôt** : les classeurs des vecteurs s'ouvrent dans LibreOffice ; des classeurs produits par LibreOffice et par openpyxl se lisent avec les mêmes valeurs (une formule écrite par openpyxl, sans valeur en cache, y est bien une cellule en erreur). Ces fichiers ne sont pas versés : le second producteur des vecteurs reste l'utilitaire Java sur POI de l'étape 3.

**Ce qui s'écarte de la conception, ou la précise** (choix les plus prudents, fixés par les vecteurs) :

- **Fins de ligne** : un CR seul termine aussi une ligne (la décision 2 dit « CRLF ou LF ») ; c'est ce que fait commons-csv, que `spring-react` emploiera, et cela évite qu'un ancien export Mac soit lu comme une seule ligne.
- **Encodages** : la marque d'ordre des octets UTF-8 n'est retirée que dans un fichier déclaré en UTF-8 ; dans un fichier déclaré en Windows-1252, elle dit que le fichier est en UTF-8 et le rend illisible (`encodage`) au lieu d'un texte mal décodé sans bruit. Un caractère nul ou une marque UTF-16 donnent aussi `encodage` (section 18, « Encodages »). À l'étape 3, ces deux contrôles précèdent `BOMInputStream`.
- **Ligne vide** : « entièrement vide » s'entend de toutes les cellules vides ou faites de blancs, si bien qu'une ligne de séparateurs seuls (« ;;; ») est ignorée, quel que soit son nombre de cellules. Dans un classeur, elle se juge sur les cellules telles que le fichier les porte, avant l'effet des fusions (ajouté après relecture) : les fusions ne se lisent qu'après les données, et la lecture bornée doit compter une ligne dès qu'elle la lit. Une rangée dont la seule valeur est cachée sous une fusion (LibreOffice peut garder ce contenu) est donc une ligne de données sans valeur, refusée au jugement, et non une ligne ignorée.
- **En-tête** : pour un CSV, `headerRow` est le numéro de la ligne physique (comme le numéro des lignes du compte rendu). Une ligne d'en-tête vide ou absente donne `colonne-absente`. Deux en-têtes identiques donnent `colonne-en-double` même si aucune des deux colonnes n'est déclarée. Une colonne sans en-tête est ignorée sans être nommée au compte rendu (elle n'a pas de nom).
- **Cellule texte d'un classeur** : elle se convertit « comme en CSV » pour tous les types (la section 6 ne le dit que pour les dates et les booléens), ce qui couvre les nombres enregistrés comme texte. Un booléen d'un classeur ne convient qu'à un membre `boolean`, un nombre jamais à un `boolean` : les deux autres lectures (« VRAI », 1) dépendraient de la langue ou du producteur.
- **Énumérations** : une table `values` déclarée fait seule foi ; sans table, le code d'abord, puis le libellé exact s'il ne désigne qu'une valeur. La section 6 pouvait se lire comme un repli de la table vers le code ; la lecture fermée laisse voir au contrôle à blanc toute valeur que l'analyste n'a pas prévue.
- **Dates** : deux chiffres exactement pour le jour et le mois (`DD`, `MM`). Le numéro de série 60 du système 1900 (le 29 février 1900, qui n'a pas existé) et le 0 sont refusés ; POI ramène le 60 au 1er mars 1900, d'où un contrôle explicite à l'étape 3. Une date sans heure ne se lit que d'un numéro de série entier ; une heure, d'une fraction de jour sans partie entière. Les fractions sont arrondies à la milliseconde (date et heure, avec report au lendemain) et à la seconde (heure).
- **Séparateur de milliers** : l'espace fine insécable (U+202F, celle des tableurs francophones récents) s'ajoute à la liste fermée ; les groupes sont de trois chiffres exactement.
- **Relation vers plusieurs** : morceaux vides et doublons retirés (une relation vers plusieurs est un ensemble, comme au moteur) ; sans `split`, la cellule entière est une clé.
- **Classeur** : une formule sans valeur en cache est une cellule en erreur (refusée à la conversion), jamais un vide ; `t="d"` (date ISO du format strict) est lu comme un texte, tel quel ; les échappements `_xHHHH_` des chaînes partagées, des chaînes en ligne et des résultats texte de formule (`t="str"`, ajouté après relecture) sont décodés, comme POI. Une feuille qui n'est pas une feuille de calcul (graphique, dialogue, macros) ne peut pas être la source (`fichier-illisible`). L'archive est aussi refusée quand elle est chiffrée, ZIP64, multi-volume, à méthode autre que 0 ou 8, à CRC faux ou à entrée en double (`fichier-illisible`).
- **Ressources** : les 2 000 lignes se comptent sans la déclaration de la reprise (que le contrôle des ressources ne connaît pas) : lignes physiques non vides d'un CSV, rangées non vides de toutes les feuilles de calcul d'un classeur, en-têtes comprises (une feuille de graphique n'est ni lue ni comptée) ; c'est un majorant du nombre de lignes de données. Le compte s'arrête à la 2 001e ligne (« au moins 2001 lignes non vides »). La reconnaissance du CSV admet désormais un texte Windows-1252 (sans octet non défini ni caractère de contrôle), sans quoi la reprise `categories` de la section 5 n'aurait pas pu avoir de fichier d'essai.
- **`lignesMax`** : la borne de 10 000 lignes est une option de `lireLot`, pour que l'étape 2 décide de celle de la seconde feuille d'une composition (les lignes de 10 000 demandes en dépassent 10 000).
- **Banc** : `scripts/fichiers-d-import-d-essai.mjs` ne produit à cette étape que les fichiers des vecteurs ; les lots du banc (10 000 demandes et leurs lignes, section 10) viendront avec `epreuve-reprise`, à l'étape 2.
- **`spring-react`** n'est pas touché : la lecture Java (commons-csv, POI, `VecteursImportTest`) est l'étape 3. Ce qu'elle devra reproduire au-delà des bibliothèques est écrit ci-dessus (octets non définis et marque avant `BOMInputStream`, numéro 60, fusions, formule sans valeur, CR seul) ; `ZipSecureFile` ne devra refuser aucun classeur que la référence lit (la borne est de 100 Mio pour toute l'archive).

**Après relecture (15 décembre 2026).** Treize remarques, toutes retenues après vérification ; quatre sujets y figuraient deux fois (la borne mémoire, le décodage de `t="str"`, la clé date, la borne des entiers), soit neuf sujets :

- **Lecture bornée** (la borne de 100 Mio décompressés ne bornait pas la mémoire : un classeur de 178 Kio, 380 rangées de 16 000 cellules, coûtait 4,3 s et 753 Mio ; un classeur de 256 Kio, 10 000 rangées de 641 cellules, 5,4 s et 979 Mio ; un million de rangées montait à 1,2 Gio avant d'être refusé). `lireFeuille(nom, { garder, surRangee, rendre })` lit la feuille rangée par rangée : `garder(ligne)` dit quelles cellules garder (toutes, un ensemble de positions, ou aucune), et chaque cellule est pourtant analysée et contrôlée ; `surRangee` reçoit chaque rangée non vide et peut arrêter la lecture. `lireLot` juge l'en-tête dès sa lecture, ne garde ensuite que les colonnes déclarées et lève `lot-trop-grand` à la 10 001e ligne de données, sans lire la suite ; l'analyse du CSV va aussi au fil du texte (`analyserCsv(texte, separateur, surEnregistrement)`). `compterLignes(octets, { lignesMax })` ne garde aucune cellule et s'arrête à `lignesMax` + 1 (`complet: false`). Les erreurs de lot se constatent donc dans l'ordre de lecture (`metamodele.md`, « Lecture bornée ») : c'est ce qu'une lecture par événements fait d'elle-même. Le parcours XML a été allégé (nom de balise lu sans expression régulière, objet d'attributs partagé pour une balise qui n'en a pas) et la somme de contrôle passe par `zlib.crc32` quand Node l'a (22), la table restant pour Node 20 (`crc32Table`).
- **Mesures après correction** (mêmes classeurs, processus séparés, `banc-volumes.mjs` du dossier de travail) : dense (87 Mio) admis en 1,7 s, pic de 345 Mio dont 87 Mio pour le texte de la feuille et autant pour ses octets décompressés ; large (92 Mio) lu en 1,9 s, 363 Mio, et refusé comme fichier d'essai en 0,5 s ; un million de rangées refusé en 80 ms (lot) et 60 ms (fichier d'essai). Il reste un coût linéaire en la taille décompressée (décompression, décodage et parcours, environ 1,2 s pour 87 Mio), borné par les 100 Mio. Les tests rejouent ces trois classeurs, le dense dans un processus au tas limité à 160 Mio, où l'ancienne lecture échouait faute de mémoire (elle demandait plus de 256 Mio de tas) ; « lu en moins d'une seconde », proposé par la relecture, n'est pas tenu (1,7 s) : la borne des tests est de 6 s, pour la CI.
- **Étape 3** : `spring-react` lira un classeur par l'API événementielle de POI (`XSSFReader`, `ReadOnlySharedStringsTable` et un analyseur SAX), jamais par `XSSFWorkbook`, qui monte la feuille entière ; avec la même coupure à la 10 001e ligne et le même ordre des erreurs. Le CSV par `CSVParser` de commons-csv, enregistrement par enregistrement.
- **`t="str"`** : les échappements `_xHHHH_` d'un résultat texte de formule sont décodés, comme ceux des chaînes (POI les décode par `XSSFRichTextString.getString()`). Vecteur : colonne « Formule » de `import-types.xlsx` (`a_x000D_b` lu « a\rb », `_x005F_x0041_` lu « _x0041_ »).
- **Feuille de graphique** : `ouvrirClasseur` dit pour chaque feuille si elle est une feuille de calcul (`calcul`) ; `compterLignes` ne lit et ne nomme que celles-là, si bien qu'un fichier d'essai avec un graphique n'est plus `ressource-invalide`.
- **Clé date d'une relation lue d'un classeur** : une cellule nombre sous une relation (vers un ou plusieurs) dont la clé est une date se lit comme une `date` (numéro de série entier, systèmes 1900 et 1904, le 60 et le 0 du système 1900 refusés) ; elle passait auparavant par son écriture en texte (« 46447 », refusé). Vecteur : colonne « Jour clé » de `import-types.xlsx`.
- **Entiers** : `metamodele.md` disait « 2^53 au plus » ; c'est 2^53 − 1 en valeur absolue (`Number.isSafeInteger`, comme `numerotation.json`). Vecteurs : 9007199254740991 et −9007199254740991 admis, 9007199254740992 refusé, en texte CSV et en nombre de classeur.
- **Blancs et NFC dans les vecteurs** : `import-textes.csv` et `import-textes.xlsx` fixent désormais ce que seuls des tests JavaScript fixaient : en-tête et cellule en forme décomposée, U+00A0, U+202F, U+FEFF et tabulation retirés aux bords et gardés au milieu, ligne faite d'espaces insécables ignorée, milliers U+202F et U+00A0 (une espace ASCII n'en tient pas lieu). L'ensemble des blancs de `String.prototype.trim` est ainsi fixé par les vecteurs : un socle Java qui emploierait `trim()` ou `strip()`, ou oublierait `Normalizer.normalize(…, NFC)`, ne les passerait pas.
- **Heure qui existe deux fois** (recul d'automne) : le premier décalage, celui de l'heure d'été (2027-10-31 02:30 à Paris, 00:30Z), comme `atZone` de Java ; écrit dans `metamodele.md` et fixé par les vecteurs des deux fichiers `import-textes` (texte et numéro de série).
- **Tests ajoutés** (mutants survivants de la relecture) : séparateurs hors liste et `split` vide (`problemesDeFormats`), balises croisées, deux racines, `&#0;`, caractère hors Unicode, demi-codet et texte hors de la racine, en-tête numérique d'un classeur, feuille de graphique, octet 0x7F d'un texte qui n'est pas de l'UTF-8, nombre à exposant lu pour un texte, ordre des erreurs de lot, cellules gardées, ligne vide avant fusion, somme de contrôle par la table.
- **Documents** : `assistant.md` (`projet_fichiers` : lignes non vides d'un CSV ou d'un classeur, noms des feuilles), `edition.md` (contrôles d'un dépôt de fichier d'import), `conception-documents.md` (section 9 : 1 Mio et 2 000 lignes, décision 11), `validateur.md` et `tests/vecteurs/README.md`.

*Étape 2 réalisée le 15 décembre 2026 (déclaration, validateur et exécution dans la référence).*

**Ce qui est fait.**

- **Déclaration** : `schemas/imports.schema.json` (`imports.json` à la racine du module ; source CSV ou xlsx, colonnes, `match`, `onExisting`, `states`, `lines` pour une composition, `exempt.rules` ; le fichier d'essai est cité par l'étape `import` d'un scénario), rubrique `imports` de `roles.json`, chargement dans `src/projet.js` et `src/schemas.js` ; cas valides et invalides (`tests/valides/imports/`, dont une identité composée, `tests/invalides/imports/`, rôles et scénarios), mutations de `tests/validateur-reprise.test.js` (24 tests après la relecture).
- **Validateur** (`src/validateur-reprise.js`, appelé par `src/validateur.js`) : codes de la section 5, dont `reprise-entite-en-lecture` et `reprise-sans-structure`, plus `reprise-sans-identite`, `reprise-colonne-en-double`, `reprise-obligatoire-absent`, `reprise-membre-masque`, `reprise-etat-d-attente`, `reprise-role-restreint`, `reprise-exemption`, `reprise-sans-fichier-d-essai` ; le fichier d'essai d'une reprise n'est plus `ressource-orpheline` (`src/validateur-ressources.js`) ; les clés d'une reprise citées par un scénario ne sont pas `instance-inconnue` (`src/validateur-execution.js`). Tableau des codes dans `validateur.md`.
- **`rh-socle` 1.6.0** au catalogue d'exemples : `Agent` et `Structure` exportés en `write`.
- **Capacité** `import` (plateforme, au besoin) dans `src/capacites.js`, capacité d'exécution `import/1` (`src/primitives.js`, `schemas/primitives.schema.json`), ligne de la section « Capacités du projet » du bon ; **résolution** : `imports` de chaque module et `moduleRoles.imports` du modèle résolu (`src/resolution.js`, `modele-resolu.md`), constats `expect.imported` et entrées d'historique qualifiés.
- **Références** : genres `reprise` et `cle-reprise` dans `REFERENCES_NOYAU`, avec leur cas dans `src/references.js` **et** `src/utilisations.js` (« Utilisé par » d'une entité, d'un membre, d'une règle exemptée, d'un état, d'une reprise citée par un rôle ou une exigence).
- **Exécution** (`src/execution/reprise.js`, routes dans `api.js`) : `GET /api/imports`, contrôle à blanc `POST /api/imports/<module>/<nom>/check` (multipart, champ `file`), application tout ou rien `POST …/runs/<lot>/apply` (même empreinte de fichier, même modèle, lot sans refus), journal `GET …/runs` et compte rendu `GET …/runs/<lot>` filtrable par issue. Juge d'unicité par index (option `unicite` de `Moteur.valider`), index des identités et des clés par lot, point de reprise par ligne (`magasin.pointDeReprise()`), journal des lots écrit hors de la transaction du lot, fenêtre lue de `DEFAR_REPRISE_DE_DONNEES_JUSQUA` (ouverte d'office au serveur d'essai, fermable par `importClosed`). Garde de `onExisting: "update"` (marque de cette reprise et même version), égalité ordonnée des compositions (`unchanged`), issues `existe`, `modifie-depuis`, `etat-modifie`, `etat-non-admis`, `circuit-franchi`, `hors-de-toute-portee`, `doublon`, avertissement `reference-absente` ; état écrit sans transition et sans effet ; marque `_import` servie à la lecture, entrée `created` de source `import` à l'historique (`src/execution/historique.js`), compteurs des références séquentielles portés au rang lu, circuits avec auteur ; exemptions nommées des règles `validation`.
- **Contrat** : OpenAPI des cinq routes et `imports: true` de `/api/meta/session` quand une reprise est permise ; problème `import-rejected` qui porte le compte rendu (`run`).
- **Scénarios** : étape `import` (fichier du projet ou du banc, `apply`, `names`), constats `expect.import` et `expect.imported`, `importClosed` de la réinitialisation ; l'exécuteur reçoit les octets des fichiers par `ressources` (`src/execution/demarrage.js`, chaîne, atelier, assistant, `bin/scenarios.js`).
- **Client web** : page générique `/reprise` (`clients/web/src/coquille/Reprise.tsx` : fenêtre, une carte par reprise, Contrôler et Appliquer, compte rendu filtrable, journal des lots), entrée « Reprise de données » du groupe Administration, marque de reprise sur la fiche (`PageEcran.tsx`), phrase « Création par la reprise … » du panneau « Historique » ; tests vitest (`modele/reprise.test.ts`, `coquille/Reprise.test.tsx`) et parcours Playwright `e2e/reprise.spec.ts` (projet `epreuve-reprise` de `playwright.config.ts`, port 18109).
- **Projet d'épreuve** `examples/epreuve-reprise/` (fictif : demandes de fournitures, module `fournitures`, six fichiers d'essai sous `imports/`, dont un classeur avec ses erreurs et un corrigé) : 16 scénarios dont un tenu à l'écart ; fabriqué en CI sur la cible `reference` seulement.
- **Mesures de la référence** (banc de `tests/execution-reprise.test.js`, lots de `lotDuBanc`, aussi produits par `scripts/fichiers-d-import-d-essai.mjs --banc` dans un dossier temporaire ; Node 22, conteneur de la session ; chaque lot contrôlé puis appliqué en trois passages : création, second passage inchangé, lot corrigé) : 10 000 lignes, contrôle et application 2,3 à 3 s chacun à la création, 0,4 s au second passage, 1,9 à 2,4 s pour le lot corrigé (cible 10 s) ; 1 000 lignes, contrôle puis application 0,1 à 0,3 s par passage (cible 2 s). Le test ne bloque qu'au-delà de trois fois la cible.
- **Spécification** : `metamodele.md` (déclaration, rubrique `imports`, marque, historique, fenêtre), `schemas.md`, `validateur.md`, `modele-resolu.md`, `edition.md` (genres), `execution.md` (« Reprise de données »), `contrat-api.md`, `scenarios.md`, `client-web.md`.

**Ce qui s'écarte de la conception, ou la précise** (choix les plus prudents) :

- **`lines.entity`** peut être qualifiée (`module:Entité`) comme `entity` ; **`realizedBy`** d'une exigence cite une reprise sous la forme `module:imports.nom` ; une reprise inconnue citée par un rôle, une exigence ou un scénario donne `reference-inconnue`.
- **Scénarios** : le constat `expect.imported` (marque d'un enregistrement) et `names` (clés d'un lot appliqué rendues aux étapes suivantes) s'ajoutent à la section 12, ainsi que `sheet` dans les erreurs d'un constat `expect.import`.
- **Compteurs** : portés au rang le plus haut lu dans le fichier **au début** de la transaction du lot (`porterCompteur`), et non « en dernier » : c'est le seul ordre qui garantit qu'aucune création par l'application pendant le lot ne reprenne un numéro du fichier ; l'effet est le même, la transaction étant tout ou rien.
- **Codes HTTP** : un corps au-delà de la taille admise donne 413 de code `bad-request` (pas de code dédié) ; une erreur de lot (encodage, colonne absente…) donne 422 avec le code du lot ; `import-rejected` porte le compte rendu (`run`) pour que le client l'affiche sans second appel.
- **Pagination** : les pages commencent à 1 (l'exemple de la section 7 disait 0), comme les autres routes du contrat ; taille par défaut 200 pour le compte rendu, 20 pour le journal. Le filtre d'issue admet aussi `warnings` et `all`.
- **Compte rendu** : une identité vide donne `required` ; les avertissements figurent dans `errors` avec `warning: true` ; les lignes de la seconde feuille portent `sheet` et comptent dans `counts.rejected` ; l'erreur d'une ligne enfant est portée sur la ligne de son parent, refusée (`parent`).
- **Borne de 10 000 lignes** : par feuille (`lot-trop-grand`) ; le banc compte une ligne par demande.
- **Règle `montantPlafonne`** ajoutée à `epreuve-reprise` pour exercer l'exemption nommée d'une règle `validation`.
- **Non éprouvés par l'épreuve** : la garde de rattachement à soi-même (inatteignable avec le jeu d'essai) ; `hors-de-toute-portee` n'est testé que par un modèle altéré en mémoire.
- **Client** : la page lit toujours le compte rendu par la route paginée (50 lignes par page) ; champ de fichier natif ; la marque ne paraît que sur les fiches et les écrans générés, avant la ligne d'audit.
- **Outillage** : aucune opération typée ni renommage de sorte `reprise` à cette étape (étape 5) ; `/api/projet` du studio ne sert plus la description des capacités, que la carte ne lit pas : avec la capacité `import`, la réponse dépassait sa cible de taille (`api.projet.octets` de `tests/studio-echelle/cibles.js`) ; l'assistant les lit toujours par `projet_resume`. Les signatures DOM du banc du studio sont régénérées pour la ligne « Reprise de données » du tableau des capacités.
- **`rh-socle`** passe à 1.6.0 en place dans le catalogue d'exemples (pas de copie 1.5.0 gardée), comme aux versions précédentes ; la mutation de version de `tests/validateur.test.js` suit (`^1.7`).
- **`spring-react`** n'exécute pas encore la reprise (étape 3) : seuls ses `modele.json` embarqués sont régénérés (capacité et `imports` vides) ; `epreuve-reprise` n'y est pas fabriqué.

**Corrections après la relecture de l'étape 2** (15 décembre 2026, dix-huit remarques, toutes retenues après vérification ; les essais des relecteurs, rejoués, donnent désormais le résultat attendu) :

- **État vide** : une cellule d'état vide refuse la ligne (`etat-non-admis` sur sa colonne, « l'état est vide »), avant la création ; l'enregistrement ne sort plus de son cycle de vie (décisions 6 et 8). `execution.md`, point 4 du jugement.
- **`modifie-depuis` et approbation partielle** : la ligne du journal d'un lot appliqué garde, en plus de la version, le nombre d'entrées d'historique de l'enregistrement (`history`) ; la garde refuse si l'un ou l'autre a changé. Une décision d'étape d'un circuit à plusieurs étapes, qui n'avance pas la version, est ainsi vue (décision 9, section 17). Testé par un circuit « visa » altéré à deux étapes. **À reprendre à l'étape 3** (`spring-react` : même compte des entrées de `defar_historique`, gardé dans la ligne du journal) **et à l'étape 4** (famille `reprise` : cas « approbation d'une étape sur deux »).
- **Référence séquentielle attribuée à la création** : une valeur vide du fichier égale un numéro déjà attribué (comparaison de l'existant, donc `differents` de la mise à jour) : une reprise n'efface jamais un numéro, et rejouer le lot reste sans effet (`unchanged`). Testé sans les actions `assign` de l'épreuve.
- **Juge d'unicité** : les index (unicité de l'entité et des lignes de composition, identités, clés des relations, par prudence) sont bâtis au début de `jugerLot`, avant toute écriture et hors de tout point de reprise ; une ligne refusée après son écriture n'y laisse plus rien. Testé dans les deux ordres, et le juge comparé à `Moteur.valider` sans l'option `unicite` sur une contrainte unique composée (modèle altéré).
- **Temps d'une ligne existante** : les dernières écritures par une reprise, les entrées d'historique et les lignes de composition vivantes par parent sont lues une fois par lot (Map), au lieu de `derniereEcriture` et de `moteur.lies` à chaque ligne. Sur 10 000 lignes, le second passage tombe de 10,7 s et 14,9 s à 0,4 s, le lot corrigé de 19,1 s et 25,6 s à 2 s environ ; le banc mesure désormais les trois passages, et « Volumes » de `execution.md` le dit.
- **`warnings`** : compte les lignes reprises (non refusées) qui portent au moins un avertissement, une fois chacune, et le filtre `outcome=warnings` rend ces mêmes lignes, comme le disaient `contrat-api.md` et `execution.md` : le code suit le contrat. `fichier-en-erreurs` passe de `warnings: 2` à `1` (la ligne 7, refusée, ne compte plus) ; la maquette de serveur de `clients/web/src/coquille/Reprise.test.tsx` suit.
- **`record` d'une ligne `created`** : journalisé seulement pour un lot appliqué ; un contrôle à blanc ou une application refusée ne cite plus d'identifiant d'une transaction annulée. `names` demandait déjà `apply` (schéma des scénarios) et une ligne munie de `record` (exécuteur). `contrat-api.md`.
- **Exécuteur, `422 import-rejected`** : le lot refusé porté par la réponse (`run`) donne l'identifiant et le corps du constat `import` (l'identifiant devenait un objet). Le cas ne s'atteint guère par une étape seule ; `tests/epreuve-reprise.test.js` le provoque par son transport, et `scenarios.md` le dit.
- **Auteur d'un circuit ouvert** : à l'exécution, une ligne qui ouvrirait un circuit sans auteur, ou avec une personne sans identifiant de connexion, est refusée (`required` sur la colonne de l'auteur) ; au validateur, `reprise-auteur` signale une relation `author` facultative lue d'une colonne. `metamodele.md`, `validateur.md`.
- **Fenêtre** : seule une date-heure ISO 8601 avec fuseau (`Z` ou `±hh:mm`) ouvre la fenêtre ; une valeur sans fuseau, une date seule ou un texte la gardent fermée, sans erreur fatale (`spring-react` la lira en `OffsetDateTime` à l'étape 3).
- **Tests ajoutés** : au moteur (`tests/execution-reprise.test.js`, 34 tests) l'état vide, l'auteur absent, les rôles de reprise avec `for`, de portée `structure` ou filtrés (403), l'approbation partielle, le numéro attribué à la création, la correction de l'état (`etat-modifie`, état inchangé) et d'un numéro attribué (`attribute-not-writable`), l'enregistrement écrit par une autre reprise (`existe`), deux lignes de même valeur unique hors de l'identité, deux avertissements sur une ligne, l'absence de `record` d'un contrôle, la fenêtre sans fuseau ; au validateur, `for`, portée `structure` et `filter` d'un rôle, membre à `none`, exemption d'un membre non repris, `lines` d'une source CSV, `lines.entity` qui n'est pas la cible, identité composée refusée puis admise par une contrainte unique, attribut calculé, attribut fichier et relation vers une entité sans clé en colonne, auteur facultatif ; aux références, `tests/references-reprise.test.js` (renommage d'un membre suivi dans `match`, `columns`, `constants`, `states`, `exempt.notInPast`, `openCircuits.author`, `lines.relation` et `lines.columns`, d'une entité dans `entity` et `lines.entity`, d'une règle dans `exempt.rules` ; « Utilisé par » d'un membre, d'une entité de composition, d'une règle exemptée et d'une reprise). Les mutants des relecteurs sont tous tués, sauf un : le contrôle de périmètre de la création (`acces(…).roles.some(create)`), inatteignable tant qu'un rôle écrivain est de portée `all`, sans `for` ni `filter`, gardé comme défense.
- **`docs/validateur.md`** : `capacite-non-activee` est porté sur le premier usage (rubrique `imports` d'un rôle, ou imports.json), `reprise-sans-droit` sur `/imports/<n>/entity`.

*Étape 3 réalisée le 15 décembre 2026 (`spring-react`).*

**Ce qui est fait.**

- **Modèle Java** : rubriques `imports` du modèle résolu et des rôles de module (`Modele.imports`, `RoleModule.imports`), refusées par `ChargeurModele` sans la capacité `import/1`, que `cible.js` déclare ; empreinte du modèle (`Modele.empreinte`).
- **Lecteurs** (`defar.socle.tableur`) : commons-csv 1.14.1 derrière `BOMInputStream` et un décodage strict, POI 6.0.1 (dernière version corrective de la branche 6.0 au début de l'étape) en lecture événementielle (`XSSFReader`, chaînes partagées en lecture seule, SAX de `XMLHelper`), borne de décompression contrôlée sur toute l'archive avant POI (`Archive`), gardes de `ZipSecureFile` réglées sur elle, conversions de la section 6 ; `VecteursImportTest` rejoue les 32 cas de `tests/vecteurs/import.json` (30 à l'étape, plus les deux du caractère nul ajoutés à la relecture). Avis de sécurité dans `cibles/spring-react.md`, « Reprise de données ».
- **Jugement** (`moteur.Reprises`, portage de `src/execution/reprise.js`) : ordre des contrôles de la section 7, contrôle à blanc dans `Magasin.essayer`, application rejugée dans `Magasin.pointDeReprise`, un point de reprise (SAVEPOINT) par ligne ; index des clés des cibles, dernières écritures par une reprise et nombres d'entrées d'historique (garde `modifie-depuis`, report de l'étape 2) lus une fois par lot ; marque `_import` de la fiche ; entrée d'historique `created` de source `import` et circuits ouverts avec auteur (`Processus.consignerReprise`, `ouvrirCircuitsALaReprise`, `nombresDEntrees`) ; `422 import-rejected` porte le lot refusé sous `run` (`Probleme` reçoit des propriétés en plus).
- **Tables** `defar_reprise` et `defar_reprise_ligne`, version 9 des tables du système, migration 8 → 9 ; leur colonne `entite` suit un renommage tracé d'entité (règle commune aux tables `defar_*`).
- **Routes, verrou, fenêtre, corps** : routes de la section 7 ; verrou `pg_try_advisory_xact_lock(hashtext('defar_reprise'), hashtext(current_schema() || '/' || '<module:nom>'))` pris en tête de la transaction du lot, contrôle à blanc comme application, `409 import-busy` sans attente (le schéma dans la clé depuis la relecture) ; fenêtre `DEFAR_REPRISE_DE_DONNEES_JUSQUA` (propriété `defar.reprise-de-donnees.jusqua`, constante `ReglagesDuSocle.FENETRE_DE_REPRISE`), lue une fois au démarrage et journalisée, une valeur sans fuseau la laissant fermée (report de l'étape 2) ; `importClosed` de l'essai (booléen, sinon `400`) ; corps de 10 Mio, limite du conteneur au plus grand de cette taille et de celle des fichiers (`413 bad-request` au-delà, dans la forme du contrat grâce à `spring.servlet.multipart.resolve-lazily=true`, posé à la relecture) ; OpenAPI et `/api/meta/session` (`imports: true`) identiques à ceux de la référence pour les six personas d'`epreuve-reprise`. Gabarit : propriété et README.
- **Fabrication** : `epreuve-reprise` conforme avec réserves sur `spring-react` (rang 3 : 16 scénarios sur 16 ; rang 4 : 707 contrôles sur 707 ; trois réserves, celles de la référence moins la sienne propre, « aucune application de production n'a été fabriquée »), ajouté au job `spring-react` de la CI, qui produit aussi les lots du banc.
- **Tests Java** : `RepriseALEssaiTest` (11 depuis la relecture : contrat de la référence, contrôle puis application et marque, ordre des refus et fenêtre fermée à l'essai, verrou tenu par une autre connexion dans le même schéma pour le contrôle et l'application et dans un autre schéma, contrôles simultanés, octet 0x81 en Windows-1252, classeur piégé de 101 Mio, caractère nul d'une cellule, corps de 10 Mio + 1 par la route, valeur unique prise par une écriture concurrente, fenêtre hors de l'essai réglée puis éprouvée par la route), `DepotDUnLotParHttpTest` (2, vrai conteneur), `MigrationDeLaRepriseTest` (2), `SocleAutoConfigurationTest` (fenêtre lue au démarrage par le bean `moteur`), `BancDeLaRepriseTest` ; attendus des tests de migration mis à jour pour les deux tables.
- **Mesures** (section 10 ; PostgreSQL 16 local, conteneur de la session) : 10 000 demandes et leurs lignes, contrôle puis application, 19,3 s et 17,4 s à la création, 14,2 s et 14,9 s au second passage (tout inchangé), 21,2 s et 10,5 s pour le lot corrigé (cible 60 s chacun) ; 1 000 demandes, 5,4 s, 0,7 s et 2 s par passage (cible 10 s). **Coût des SAVEPOINT** (section 18) : pendant l'application des 10 000 créations, une session qui compte sans relâche les demandes de la table écrite a fait 37 402 lectures, médiane 0,35 ms (0,32 ms à vide), 95e centile 1,1 ms (0,7 ms), au plus 19 ms : le débordement du cache des sous-transactions ne gêne pas les lectures à ces volumes, et le repli de la section 18 n'est pas pris.
- **Spécification** : `cibles/spring-react.md` (section « Reprise de données » : lecture, jugement, verrou, journal et ses tables, fenêtre, taille du corps, contrat, migrations, volumes, avis, tests ; tables du système en version 9, variable de la configuration, ligne d'exploitation) ; `execution.md` (« Reprise de données » : garanti aussi par `spring-react`) ; gabarit de l'application fabriquée (propriété et README) ; `cibles/spring-react/AVANCEMENT.md`.

**Écarts et choix.**

- **Unicité** : jugée par la base (index et requête de `Validation`, qui voient les lignes déjà écrites par le lot dans sa transaction), non par un index tenu en mémoire pour le lot comme dans la référence ; la décision 15 le permet (« dans `spring-react`, l'unicité en base passe déjà par l'index de la table »). Une valeur prise par une autre transaction entre le jugement et l'écriture fait échouer l'insertion : la ligne est refusée avec le code `unique` (chemin vide), jamais une erreur 500. Seule la violation d'unicité (`DuplicateKeyException`, SQLSTATE 23505) prend ce code depuis la relecture ; toute autre erreur de la base remonte.
- **Journal** : écrit dans la transaction englobante du lot, hors de ses points de reprise (le jugement s'y annule seul), et non dans une transaction distincte ; l'effet est celui de la section 7 : le lot contrôlé et le lot refusé à l'application restent journalisés, rien du jugement n'y est gardé.
- **Compteurs** des références séquentielles portés au début du jugement, comme la référence, et non « en dernier » (section 7) ; ils restent dans la transaction du lot, donc annulés avec lui.
- **Empreinte du modèle** : SHA-256 du modèle résolu tel que le socle le relit (écriture JSON du socle), pas de son texte d'origine ; elle ne se compare qu'à elle-même, d'une requête à l'autre d'une même instance ou de deux instances de la même version.
- **Fenêtre** : la constante est dans `ReglagesDuSocle`, mais la valeur est lue par `SocleMoteurAutoConfiguration` à la construction du moteur (comme les autres réglages du moteur) : `ReglagesDuSocle` est un `EnvironmentPostProcessor` qui pose des défauts, et la fenêtre n'en a pas. La variable est aussi lue telle quelle si la correspondance souple de Spring ne la donne pas.
- **Avis de sécurité** : les bases d'avis en ligne (OSV, GitHub Advisory Database) n'étaient pas joignables depuis la session ; les versions retenues ont été vérifiées d'après les avis connus de chaque projet (`cibles/spring-react.md`), à reconfirmer en ligne avant la première mise en production.
- **`Archive`** contrôle toutes les entrées de l'archive, alors que la référence ne décompresse que les parties qu'elle lit : un classeur dont une partie inutile dépasse la borne est refusé ici (`decompression`), lu là-bas. Plus prudent ; à aligner si un fichier réel le montre.
- **Hors de `spring-react`** : `tests/fabrication-primitives.test.js` attend désormais `import/1` parmi les capacités de `cible.js` ; `execution.md` (chargement du modèle) cite `import/1` parmi les capacités que connaît la référence, oubli de l'étape 2.
- **Banc** : `scripts/fichiers-d-import-d-essai.mjs --banc` écrit aussi le lot corrigé (`demandes-<n>-corrige.xlsx`), troisième passage du banc Java, que `DEFAR_BANC_REPRISE` désigne ; sans elle, `BancDeLaRepriseTest` est ignoré.

**Reste.**

- Le second passage d'un lot inchangé coûte presque autant qu'une création (14 s pour 10 000 lignes) : chaque ligne existante relit son enregistrement et ses lignes de composition, que la référence lit une fois par lot. Dans la cible ; à grouper si un pilote le demande.
- Le renommage du nom qualifié d'une reprise dans `defar_reprise` et `defar_reprise_ligne` attend la sorte `reprise` de `renommer` (étape 5) : aucune trace ne le porte encore.
- Approbation partielle (report de l'étape 2) : étape 4.

**Corrections après relecture de l'étape 3 (15 décembre 2026).** Dix remarques, toutes retenues après vérification.

- **Unicité et autres erreurs de la base** (deux remarques) : `jugerLot` n'attrapait pas seulement la violation d'unicité, mais toute `DataIntegrityViolationException`, où Spring range aussi les erreurs de données de PostgreSQL (classe 22) et les autres violations (`NOT NULL`, `CHECK`, clé étrangère) ; elles devenaient une ligne `unique` au message faux. Seule `DuplicateKeyException` (23505) devient `unique` ; le reste remonte et annule le lot. Le cas réel était le caractère nul : une cellule `_x0000_` d'un classeur, décodée en U+0000 par les deux lecteurs, passait la normalisation ; PostgreSQL la refusait (22021) et la ligne était rangée en `unique` par `spring-react`, créée par la référence. Les deux moteurs la refusent désormais au même endroit, à la conversion de la cellule (`conversion`, sur la colonne et le membre, sans citer le texte : `src/tableur/conversions.js`, `Conversions.convertir`) ; un en-tête qui en contient rend le fichier illisible (`encodage`, `src/tableur/lecture.js`, `LectureDuLot`), comme l'octet nul d'un CSV, puisque son texte irait dans les colonnes ignorées du journal (`jsonb`, qui refuse aussi U+0000). Vecteurs : `import-caractere-nul.xlsx` (produit par `scripts/fichiers-d-import-d-essai.mjs`) et deux cas de `tests/vecteurs/import.json` (cellule partagée ou en ligne, seule ou entourée, texte et énumération ; en-tête d'une colonne ignorée), rejoués par `tests/tableur.test.js` et `VecteursImportTest` ; par la route, `RepriseALEssaiTest.unCaractereNulDansUneCelluleRefuseLaLigneASaConversion`. Spécifié dans `metamodele.md` (lecture d'un classeur). Choix : refuser plutôt que retirer le caractère, rien n'étant deviné d'un fichier (décision 2) ; une cellule d'une colonne ignorée qui en contient ne gêne pas, elle n'est pas lue.
- **Verrou et schéma** : la clé était `hashtext('<module:nom>')`, sans le schéma, alors que les autres verrous du socle (`DonneesDeReferenceAuDemarrage`, `Evenements`) le contiennent et que la section 7 prend les données de référence pour modèle ; deux applications de deux schémas d'une même base se seraient refusé leurs lots. Clé `hashtext(current_schema() || '/' || '<module:nom>')`. Le test prenait la même clé fautive sans régler son `search_path` : il règle désormais celui du socle et prend la même expression ; un verrou de la même reprise dans un autre schéma ne gêne pas (201).
- **Verrou de l'application** : seul le contrôle à blanc était éprouvé contre le verrou ; le test applique aussi un lot contrôlé auparavant pendant que le verrou est tenu (`409 import-busy` en moins de 5 s). Les mutants « verrou retiré de l'application » et « clé sans schéma » sont tués.
- **`import-busy` au contrat** : ajouté à l'ordre des contrôles de `contrat-api.md` et aux contrôles communs d'`execution.md`, après la fenêtre et avant le corps, pour le contrôle à blanc comme pour l'application ; la référence, qui traite une requête à la fois, ne le rend jamais.
- **Fenêtre lue au démarrage** : le test de `SocleAutoConfigurationTest` ne passait par aucune classe du socle. Il démarre maintenant `SocleAutoConfiguration` et `SocleMoteurAutoConfiguration` hors de l'essai sur le modèle d'`epreuve-reprise` (schéma à lui dans la base des tests), avec la propriété (ouverte, sans fuseau), sans rien, puis avec la seule variable d'environnement (passée), et lit `Moteur.reprises().fenetre()` ; puis, par le `Routeur` du contexte : `403` sans droit, `409 import-closed` fenêtre passée, `400` (contrôle suivant) fenêtre ouverte. Le test « hors de l'essai » de `RepriseALEssaiTest` passe aussi par la route (`403`, `409 import-closed`, puis `201` et `windowUntil`). Les mutants « fenêtre non lue » et « variable seule » sont tués.
- **Limite du conteneur** : la partie « par HTTP » du test de taille passait par `MockMvcBuilders.standaloneSetup`, sans conteneur ni limite. `DepotDUnLotParHttpTest` (Tomcat, port aléatoire, production, `defar.fichiers.taille-maximale=1MB`) dépose un lot de 5 Mio, qui passe le conteneur et que la route juge (`422 colonne-absente`), puis un envoi de 11 Mio. Celui-ci rendait `413` **sans corps** : le `DispatcherServlet` analysait l'envoi avant le contrôleur, comme le craignait la remarque. `ReglagesDuSocle` pose donc `spring.servlet.multipart.resolve-lazily=true` : l'envoi n'est analysé que par `ControleurApi`, qui rend `413 bad-request` dans la forme du contrat (`application/problem+json`). Cela vaut aussi pour `POST /api/files`. Les mutants « `tropVolumineux` toujours faux » et « limite du conteneur à la seule taille des fichiers » sont tués.
- **Documents** : commentaire du job de la référence dans `ci.yml` (« aussi fabriqué sur spring-react par le job spring-react ») ; ligne `import/1` de `modele-resolu.md` (« `spring-react` depuis l'étape 3 ») ; javadoc de `Schema.VERSION_SYSTEME` et commentaire de la version 9 (tables écrites dans la transaction du lot, hors du point de reprise annulé du jugement) ; puces « Jugement », « Verrou », « Taille du corps » et « Tests » de `cibles/spring-react.md`.
- **Mutants** (script hors du dépôt, rejoué sur les tests visés) : dix, tous tués, dont l'ancien `catch` remis en place (la ligne au caractère nul redevient `unique`) et le refus du caractère nul retiré de la conversion (la base le refuse, `400` par le filet du `Routeur`) ou de l'en-tête.

- **Vérifications** : `npm test` 4106 tests, 0 échec, 3 ignorés (navigateur et CDN non exigés) ; les huit projets d'exemple valides et leurs scénarios réussis (23, 45, 35, 11, 19, 126, 20, 16) ; socle `mvn -B -o install` avec la base et le banc, 1569 tests, 0 échec, 0 ignoré ; fabrication sur `spring-react` des sept projets du job de la CI, rang 3 et rang 4 entiers (dont `epreuve-reprise` 16 scénarios sur 16, 707 contrôles sur 707).

*Étape 4 réalisée le 15 décembre 2026 (chaîne).*

**Ce qui est fait.**

- **Famille `reprise`** (`src/fabrication/controles/reprise.js`), inscrite au registre de `controles.js` après `numerotation` et avant `validation`, avec son titre. Elle ne joue rien sans reprise. Droits relus du modèle par `droitDeReprise` (rubrique, rôle écrivain sans `for`, de portée `all` ou sans portée, sans `filter`, `write` avec `create`, et `update` si `onExisting: "update"`, membre repris non saisi) : `GET /api/imports` par persona, contrôle à blanc sans fichier refusé (`403 forbidden` ou `403 attribute-not-writable`) ou arrêté au corps (`400`), journal lisible par qui cite la reprise ; fenêtre fermée par `importClosed` (`409 import-closed` après les droits, journal lisible) ; OpenAPI (chemins et schémas de reprise pour qui a une reprise permise, rien pour les autres, `_import` au schéma de lecture de chaque entité visée) et `imports` de `/api/meta/session`. Parcours tirés des scénarios (`parcoursDeReprise`, avec le refus que chaque étape attend) et joués avec leurs fichiers d'import d'essai : fichier refusé comme lot (`422` et le code de l'erreur de lot) admis quand l'étape attend un refus, sans rien écrire ; sinon contrôle à blanc sans écriture (liste et versions, événements, notifications, appels), lot avec refus non appliqué (`409 import-has-rejections`), fichier changé refusé, application sans effet, lot appliqué refusé une seconde fois, marque `_import`, `_audit` exigé pour une entité auditée, à l'opérateur et à l'instant de la reprise (`createdBy` d'une création, `updatedBy` d'une modification), historique `created` de source `import` au nom de l'opérateur, du lot et avec l'état écrit, sans transition, état admis, circuit seulement avec `openCircuits` et dans un état d'attente, ouvert, sans son auteur parmi les approbateurs, second passage inchangé ; en fin de parcours, enregistrement repris puis avancé refusé au même fichier (`modifie-depuis` ou `existe`) ; compteur porté au plus grand rang repris, contrôle à blanc sans compteur avancé ; tout ou rien (lot qui corrige au moins un enregistrement contrôlé, ligne corrigée avancée ou approuvée dans l'application, `modifie-depuis` au contrôle suivant, `422 import-rejected` sans rien écrire à l'application du lot d'avant). Avec un oracle, réponses, comptes rendus, valeurs, lignes, approbateurs attendus et entrée d'historique de chaque création (hors identifiant, instant et lot) comparés à ceux de la référence, qui joue le même parcours. Sur `epreuve-reprise`, 370 contrôles avec l'oracle, 296 sans (350 et 294 avant la relecture).
- **Approbation d'une étape sur deux** (report de l'étape 2) : la variante « tout ou rien » choisit la première ligne corrigée sur laquelle un persona peut agir, transition ou décision d'étape ; une décision qui n'avance pas la version doit suffire à refuser la ligne (`modifie-depuis`, par l'entrée d'historique).
- **Contexte** : `jouerControles({ …, ressources })` et `creerContexte` passent les ressources du modèle résolu (les fichiers d'import d'essai), que la chaîne fournit au rang 4 ; `reinitialiser({ importClosed })` ferme la fenêtre, et n'envoie rien quand la clé n'est pas donnée.
- **Aides partagées** : `attributsNumerotes` et `preparerAttribution` sortent de la famille `numerotation` (même jeu de contrôles, mêmes résultats), `valeursExigees` de la famille `historique`.
- **Titre de la famille `transitions`** : « … ; l'état ne change que par une transition, hors reprise de données » (section 2).
- **Mutants** (`tests/fabrication-reprise.test.js`, moteur de référence altéré face à un oracle sain, ou sans oracle quand le contrôle propre doit suffire) : les treize de la section 17 et l'approbation d'une étape sur deux, plus six venus de la relecture (`_audit` non servi sur un enregistrement repris, modification reprise auditée au nom du système, entrée de reprise au nom de l'auteur du circuit, entrée de reprise sans état ni lot, aucun circuit ouvert, portée d'un rôle écrivain ignorée), tous tués ; le moteur sain passe tout. « Change l'état d'un existant », « approbation d'une étape sur deux » et « ouvre un circuit sans auteur » jouent un scénario de plus, ajouté dans le test avec un fichier fabriqué par `classeurDesDemandes` (une demande validée reprise refusée ; la demande en attente corrigée, sous un circuit en deux étapes ; une demande en attente d'Inès, cheffe adjointe du site Nord, donc approbatrice). Un scénario à fichier refusé comme lot (CSV Windows-1252 à octet non défini, archive qui n'est pas un classeur, tirés de `tests/vecteurs/fichiers/`) passe sur le moteur sain ; attendu sous un autre code, ou sans refus, il échoue.
- **Section « Reprise de données » du bon** (`src/fabrication/bon-reprise.js`, `decrireReprise`, `repriseEnMarkdown`) : par reprise, entité, source, identité, `onExisting`, correspondance en phrases, valeurs fixes, états écrits sans transition, ouverture des circuits et auteur, rôles, scénarios et fichiers d'essai ; réserves (reprise jouée par aucun scénario, chaque exemption, une par reprise qui écrit un état, une par reprise à `onExisting: "update"`, avertissement `reprise-sans-droit`) ; deux lignes fixes ; ligne « Hors du champ ». Câblée dans `chaine.js` et `bon.js` après « Documents ».
- **`tests/epreuve-reprise.test.js`** passe les ressources à `jouerControles` : sans elles, la famille dit que le fichier d'essai ne lui est pas transmis.
- **Spécification** : `fabrication.md` (famille au tableau, contexte, champ `reprise` du bon, section « Reprise de données », ligne « Hors du champ », titre de `transitions`).

**Écarts et choix.**

- **Droits sans fichier** : les refus se contrôlent par un contrôle à blanc sans fichier ; les droits passent avant le corps (section 7). Un persona qui a tous les droits reçoit donc `400`, et non `201`. Le contrôle avec fichier vient dans les parcours.
- **Rôles écrivains restreints** : `droitDeReprise` refuse un rôle écrivain avec `for`, une portée autre que `all` ou un `filter`. `reprise-role-restreint` ne porte que sur le rôle qui cite la reprise : un modèle valide peut donc donner à un persona un rôle qui cite la reprise sans écrire l'entité, et l'écriture par un rôle restreint (par exemple `demandeur`, de portée `structure`). `epreuve-reprise` n'a pas de tel persona. Les tests de la famille le couvrent sur un modèle altéré : `droitDeReprise` refuse un rôle écrivain de portée `structure`, avec `for` ou avec un `filter`, et la combinaison d'un rôle `lanceur` (portée `all`, `Demande` en lecture, rubrique `imports`) avec `demandeur` ; joué avec un persona qui tient cette combinaison, le contrôle « est refusé (403 forbidden) » passe sur le moteur sain et échoue sous le mutant qui ignore la portée de `demandeur`. Le moteur teste aussi ces refus à part (`tests/execution-reprise.test.js`).
- **Fichiers** : la famille ne fabrique aucun fichier ; elle joue les seuls fichiers que citent les scénarios. Une reprise qu'aucun scénario ne joue n'est vérifiée que par ses droits, sa fenêtre et l'OpenAPI, et le bon le dit en réserve.
- **Cloisonnement** : section 12, la structure du fichier est gardée, jamais celle de l'opérateur. Ce point se vérifie par la comparaison des valeurs à l'oracle (mutant « rattache l'enregistrement repris à la structure de l'opérateur »). Sans oracle, donc sur la cible `reference`, il n'a pas d'attendu propre : il faudrait relire le fichier, ce que la famille ne fait pas.
- **`existe` sur un enregistrement saisi dans l'application** : il reste aux scénarios (`demande-saisie-avant-la-reprise`). La famille contrôle `existe` et `modifie-depuis` sur un enregistrement repris puis avancé.
- **Tout ou rien** : la famille le contrôle quand un parcours rejoue un fichier qui corrige une reprise déjà faite, et que son lot corrige au moins un enregistrement sur lequel un persona peut agir (transition ou décision d'étape) : c'est cette action qui fait refuser la ligne à l'application. Un lot qui ne fait que créer ne joue pas la variante. Le changement concurrent d'une valeur unique (section 17), qui la jouerait sur un tel lot, reste aux tests du moteur et de `spring-react`.
- **`_audit`** : sa date de création doit être à 60 s au plus de `appliedAt`, et non égale. Les deux horodatages viennent de deux lectures de l'horloge.
- **Avertissements du validateur** : `reprise-sans-fichier-d-essai` et `reprise-sans-droit` sont redits par la section dans ses termes (`AVERTISSEMENTS_REPRIS`). Ils sont retirés des lignes « Avertissement du validateur » quand la section est écrite, pour ne pas être comptés deux fois. Une fabrication arrêtée avant la résolution les garde sous leur forme générique. Testé par la fabrication (rangs 0 et 1) d'une copie d'`epreuve-reprise` sans les scénarios des catégories : une seule réserve « n'est jouée par aucun scénario », aucune ligne générique ; et par `decrireReprise` avec un avertissement `reprise-sans-droit`.
- **Opérateur** : le premier persona du jeu d'essai qui a toutes les reprises du parcours permises.
- **Refus de lot attendu par une étape** : la famille joue chaque fichier avec son propre opérateur. Un refus qui tient à la personne ou à la fenêtre (`forbidden`, `attribute-not-writable`, `import-closed`) ne lui dit rien du fichier ; elle admet alors toute erreur de lot (`422`), et compare le code à l'oracle. Un refus qui tient au fichier doit être celui de l'étape. Une étape qui n'attend aucun refus et reçoit `422` est un échec.
- **`_audit` et historique** : le contrôle de `_audit` se décide par `behaviors.audit` du modèle, non par la présence du champ dans la réponse. Toutes les entités d'`epreuve-reprise` sont auditées. L'entrée d'historique est comparée à l'oracle sans `id`, `at` ni `run`, qui diffèrent d'un moteur à l'autre ; `run` est contrôlé contre l'identifiant du lot servi par la cible.
- **Circuit ouvert** : « ouvert avec `openCircuits` » a maintenant un attendu sans oracle. Dans un état de départ d'une transition à approbation, la ligne doit avoir des approbateurs attendus, sans son auteur ; dans un autre état, aucun. Le contrôle de l'auteur ne vaut que si l'auteur est un approbateur possible. Sur `epreuve-reprise`, le demandeur de R-103 n'approuve rien : c'est le test « circuit ouvert à la reprise » qui l'éprouve, avec une demande d'Inès.

**Reste.**

- `epreuve-reprise` n'a ni circuit en plusieurs étapes ni fichier qui corrige une demande en attente. Sur ce projet, l'approbation d'une étape sur deux n'est donc vérifiée que par le test du mutant, non par la fabrication.

- **Vérifications** : `npm test` 4128 tests, 0 échec, 3 ignorés (navigateur et CDN non exigés) ; les huit projets d'exemple valides et leurs scénarios réussis (23, 45, 35, 11, 19, 126, 20, 16) ; socle `mvn -B -o install`, avec la base et le banc, 1569 tests, 0 échec, 0 ignoré ; fabrication des sept projets de la CI sur `reference` et sur `spring-react`, rangs 0 à 5 réussis. `epreuve-reprise` : rang 3, 16 scénarios sur 16 ; rang 4, 1057 contrôles sur 1057, dont 350 de la famille `reprise` (707 avant elle) ; sur la référence, 952 contrôles sur 952 au rang 4, dont 294 de la famille, sans oracle.

**Relecture de l'étape 4** (huit remarques, toutes retenues ; deux portaient sur le même contrôle de `_audit`).

- **Fichier refusé comme lot** : `parcoursDeReprise` garde le refus que l'étape attend (`refus`). `jouerEtape` admet une réponse `422` sans lot (erreur de lot) quand l'étape attend un refus : « le fichier est refusé comme lot (422 <code>), rien n'est écrit », avec le code de l'étape s'il tient au fichier, puis la comparaison à l'oracle. « Rend le lot contrôlé (201) » n'est plus noté que pour un autre statut. Une étape qui n'attend pas de refus et reçoit `422` reste un échec.
- **`_audit`** : exigé dès que l'entité a `behaviors.audit`, et non plus seulement quand la fiche le porte. Une création demande `createdBy` à l'opérateur et `createdAt` à 60 s au plus d'`appliedAt`. Une modification demande `updatedBy` et `updatedAt`, sur les mêmes règles.
- **Entrée d'historique** : `by` à l'opérateur, `run` égal au lot servi et `to` égal à l'état observé. Avec un oracle, l'entrée de création est comparée à celle de la référence, sans `id`, `at` ni `run`.
- **Tout ou rien** : la condition revient à « le lot corrige au moins un enregistrement » (`counts.updated`). La note et `fabrication.md` disent maintenant ce que fait le code : la variante agit sur une ligne corrigée.
- **Circuit** : le contrôle de l'auteur n'est noté que dans un état d'attente d'une approbation, et il exige un circuit ouvert (`awaiting` non vide). Dans un autre état, la famille vérifie qu'aucun circuit n'est ouvert. Le test « circuit ouvert à la reprise » ajoute R-106, une demande en attente d'Inès (N005), qui approuve avec Hugo. Le contrôle dédié échoue sous « ouvre un circuit sans auteur », sans oracle. Le mutant « n'ouvre aucun circuit » échoue aussi sans oracle.
- **Rôles écrivains restreints** : l'écart est récrit (voir plus haut). Ajouts : assertions de `droitDeReprise` (portée `structure`, `for`, `filter`, rôle qui cite sans écrire combiné à `demandeur`) et test de famille avec un persona fictif de plus (`paul`, N006, rôle applicatif `lanceur`) contre le mutant qui ignore la portée de `demandeur`.
- **Bon** : deux tests. `decrireReprise` avec un avertissement `reprise-sans-droit` ; fabrication (rangs 0 et 1) d'une copie temporaire d'`epreuve-reprise` sans les scénarios des catégories.
- Les descriptions des contrôles d'un enregistrement écrit nomment aussi le fichier (« « fournitures:demandes », demandes-essai.xlsx, ligne 4 (créée) : … »).
- **Vérifications** : `npm test` 4138 tests, 0 échec, 3 ignorés (navigateur et CDN non exigés) ; `tests/fabrication-reprise.test.js` 32 tests (22 avant) ; les huit projets d'exemple valides et leurs scénarios réussis (23, 45, 35, 11, 19, 126, 20, 16) ; socle `mvn -B -o install`, avec la base et le banc, 1569 tests, 0 échec, 0 ignoré (rien de Java n'a changé) ; fabrication des sept projets de la CI sur `spring-react`, rangs 0 à 5 réussis. `epreuve-reprise` : sur `spring-react`, rang 4, 1077 contrôles sur 1077, dont 370 de la famille `reprise` ; sur la référence, 954 sur 954, dont 296 de la famille, sans oracle.
