# Conception : documents d'un enregistrement, historique des circuits et référence séquentielle

Document de conception du 14 décembre 2026. **Statut : retenue par délégation le 14 décembre 2026 (« carte blanche » du porteur), à revoir par Ismaël.** Chaque recommandation de la section 1 est écrite pour être retenue telle quelle.

Il traite le rang 7 de l'ordre validé le 8 décembre 2026 ([`programme-version-utilisable.md`](programme-version-utilisable.md), l. 19), dans l'ordre que fixe ce rang :

- le **chantier 18**, historique des circuits clos ;
- le **chantier 2 amendé** par le second pilote, en commençant par le document d'un enregistrement et le PDF à champs ;
- les **jetons minimaux du 16** (couleurs, logo, police), conçus avec le 2 ;
- le **chantier 19**, référence séquentielle.

Il est le premier des deux documents de la décision 3 du programme (l. 69-70 : « deux documents écrits l'un après l'autre ; le premier tranche les décisions communes »). Il tranche donc aussi ce que le chantier 3, reprise de données, partage avec le 2 : bibliothèques, fichiers non JSON, approbation au bon, capacités, noyau ou catalogue, outillage. Le second document, `conception-reprise.md`, reprendra ces décisions sans les rouvrir (section 15).

**Sources.** Ce document applique les conceptions déjà retenues : [`conception-capacites.md`](conception-capacites.md), [`conception-primitives.md`](conception-primitives.md), [`conception-parametres.md`](conception-parametres.md), [`conception-cloisonnement.md`](conception-cloisonnement.md) et [`conception-edition-directe.md`](conception-edition-directe.md). Il s'appuie sur l'analyse validée du second pilote, [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md) : décisions 3, 4, 9, 10 et 18, constats 9 à 11, exigences E2 à E4, E15 et E17, sections 4.1, 5 et 7. Deux sources ne sont pas dans le dépôt : la note « seize chantiers » et la note « Besoin du second pilote » (la première déjà relevée par [`conception-edition-directe.md`](conception-edition-directe.md):87 ; la seconde n'est connue que par la l. 3 de l'analyse). La feuille de route propre au chantier 2 n'est donc connue qu'à travers le programme et l'analyse.

**Proportion.** Le pilote exige le 18, puis le 2 « limité au document d'un enregistrement, au PDF à champs, à la signature et au rendu à la demande » (analyse, l. 184). Il n'attend ni le 19, ni le 3, ni « dans le 2, les synthèses et l'export Excel » (l. 188). Sa réussite : « Les trois formulaires vont de la saisie au document signé et conservé sur `spring-react`, avec un bon sans réserve cachée » (l. 192). La première version se borne donc à cela, plus les jetons minimaux et le 19, qui est petit. Les rapports tabulaires et périodiques, l'export Excel et le `.docx` sont renvoyés à un troisième document, au même rang (décision 12) ; les gabarits versionnés vont au chantier 8 (décision 11) ; le courriel est hors champ (section 13).

**Essais.** Ils ont été faits le 14 décembre 2026 hors du dépôt, sur des copies de `gestion-salles` et de `suivi-achats` et sur des fichiers fictifs produits par script (gabarit « Formulaire fictif de demande », personne « Zoé Exemple (fictif) »). Ils portaient sur :

- le moteur de référence : un accord en deux étapes puis la lecture après la clôture ; un refus, une nouvelle soumission, un second refus ;
- la publication d'un brouillon qui contient un fichier non JSON ;
- les bibliothèques PDF, xlsx et CSV : `@pdfme/pdf-lib` 6.2.8, `@cantoo/pdf-lib`, `pdf-lib` 1.17.1, `fontkit` 3.0.0, `pdfjs-dist`, PDFBox 3.0.8, openhtmltopdf 1.2.6, Chromium, exceljs 4.4.0, POI 6.0.1, fastexcel, SheetJS, csv-parse 7.0.3, commons-csv 1.14.1 ;
- les avis de sécurité, par `npm audit`.

Les avis côté Maven n'ont pas pu être interrogés, car le mandataire de la session a refusé l'accès.

**Numéros de ligne.** Ce sont ceux du commit `1ce6e17`. Les six projets d'exemple restent valides et leurs scénarios ne changent pas, sauf les scénarios d'historique ajoutés (section 14). Aucun fichier de modèle de `guichet-epreuve` ne change. `cibles/dotnet-react` n'est pas touchée : tout ce qui suit y est **à reprendre à sa reprise**.

**Confidentialité.** Tous les exemples de ce document sont fictifs. Les gabarits, spécimens et logos du dépôt seront produits par un script. Aucun formulaire, gabarit ni organigramme réel n'entre dans le dépôt : ceux du pilote vivront dans son dépôt privé. La décision 1 du pilote n'est pas abordée.

## 1. Décisions qui reviennent à Ismaël

Les décisions de produit (1 à 12) disent d'abord, en une phrase, ce que voient l'utilisateur ou l'analyste ; leurs mécanismes sont renvoyés aux sections de fond. Les choix techniques (13 à 21) sont retenus sauf objection.

### Décisions de produit

1. **Historique (18) : un journal en ajout seul par enregistrement de toute entité qui a un cycle de vie. Le moteur y écrit, dans la transaction de l'acte :**
   - **la création ;**
   - **chaque transition franchie, avec ses états de départ et d'arrivée et les valeurs reçues pour ses attributs exigés (`requires`), dont le motif d'un refus ;**
   - **chaque décision d'étape : accord, refus, ou étape passée, avec l'instant où l'étape est devenue attendue ;**
   - **chaque clôture de circuit, avec la transition qui l'a close.**

   **Chaque entrée fige, au moment de l'acte, la personne (login et nom), l'instant et les libellés de la transition, du circuit, de l'étape et des états. Il n'y a pas de commentaire libre : le commentaire d'une décision est un attribut exigé par sa transition, comme le motif aujourd'hui. Le journal n'est jamais purgé ; le bon le dit (section 10).**

   *Ce qu'on voit.* Sur la page d'une demande, qui a fait quoi, quand, avec quel motif, tour après tour, même après la clôture du circuit et même si la personne a quitté l'annuaire.

   Raison : le circuit clos est gardé (`_approvals`, `workflow.js`:401-422 ; `defar_approbation`, `Schema.java`:241-247), mais il ne suffit pas.
   - Le nom est résolu à la lecture (`nomDe`, `moteur.js`:369), et l'annuaire de production purge les personnes absentes (`AnnuairePersistant.java`:115-121).
   - Les libellés du circuit et de la transition sont relus dans le modèle courant (`definition`, `workflow.js`:15-18 ; `approbationEnCours`, l. 204-226).
   - `cancelled` ne dit pas quelle transition a fermé le circuit (l. 404-406).
   - Le motif d'un refus est écrit sur l'enregistrement par la transition de refus (`franchir`, `workflow.js`:435, où `declencher` envoie l'`onReject`, l. 507-508 ; les valeurs d'un accord sont écrites l. 389-392), puis écrasé au tour suivant. L'essai le montre : soumettre, refuser avec « Premier motif », soumettre de nouveau, refuser avec « Second motif » ; seul le second reste (E15, analyse l. 92 et 144).
   - Une transition sans approbation ne laisse rien hors de `_audit`, qui ne garde que le dernier auteur.
   - Les délais par étape (E9, analyse l. 138) demandent l'instant où chaque étape est devenue attendue.

   Un commentaire libre ne serait ni typé, ni validé, ni exigible par une condition, ni visible des scénarios.

   Écartés :
   - servir les lignes de `_approvals` telles quelles : noms, motifs et transitions y manquent ;
   - reconstituer l'historique par les événements : aucune étape n'en émet (analyse l. 117) ;
   - exécuter `behaviors.history` (historisation des versions, différée, `capacites.js`:148-156) : c'est une autre notion, qui reste différée ;
   - un champ « commentaire » sur chaque décision ;
   - les réaffectations, que le chantier 21 veut dans l'historique (analyse l. 167) : elles viendront avec lui (section 13).

2. **Lecture de l'historique.**
   - **Elle est permise à qui lit l'enregistrement, avec la même règle, ancien approbateur et portée compris.**
   - **Les valeurs d'une entrée sont filtrées par le niveau de lecture du membre, comme dans la fiche ; une valeur qui désigne un enregistrement lié est servie comme le lien de la fiche, jamais avec les membres de la cible.**
   - **Le client générique ajoute un panneau « Historique » à la page d'un enregistrement, dans l'ordre des actes, le plus ancien d'abord.**
   - **Les scénarios gagnent un constat `history`, et l'API une route paginée, décrite par l'OpenAPI et le contrat (section 4).**

   *Ce qu'on voit.* Celui qui voit la demande voit son historique, ni plus ni moins ; l'analyste peut écrire, dans un scénario, la suite d'actes attendue.

   Raison :
   - Le précédent est le journal d'un paramètre (`contrat-api.md`:269), mais le document et le panneau lisent une chronologie, d'où l'ordre inverse.
   - L'accès reste déclaré dans `roles.json` seulement (`CLAUDE.md`).
   - Le cloisonnement suit, puisque la lecture de l'enregistrement le contient déjà ; un lien vers une entité cloisonnée suit la règle des chemins (`execution.md`:125, décision 9b du cloisonnement).
   - Aujourd'hui, aucun scénario ne peut rien affirmer sur un circuit clos : `awaiting` ne voit que les attendus ouverts (`scenarios.md`:165).

   Écartés :
   - un droit `history` propre dans `roles.json`. Il viendra, s'il le faut, avec le chantier 23, qui étudie la lecture par les approbateurs (constat 10 bis) ;
   - un composant d'écran « historique » à déclarer : le registre de wf n'en a pas (`src/wf-registre.json`), et le panneau d'approbation est déjà générique (`PageEcran.tsx`:193).

3. **Les étapes d'un circuit peuvent porter un nom.**
   - **`name` est facultatif et unique dans le circuit, au schéma du type `workflow` (`business-lifecycle` 2.3.0).**
   - **Il devient obligatoire dès qu'un document cite l'étape.**
   - **L'historique garde le nom, le rang et le libellé figé.**
   - **Une étape se désigne par `<circuit>.<nom>`. Un nom de circuit porté par deux workflows de l'entité d'un document est refusé au validateur (`etape-ambigue`).**

   *Ce qu'on voit.* L'analyste nomme « chef » l'étape « Chef de service », et le document y attache le visa du chef, même si l'on réordonne les étapes ou change leur libellé.

   Raison :
   - Une étape n'a aujourd'hui qu'un `label` obligatoire (`workflow.schema.json`, `$defs/step`, `additionalProperties: false`). Son rang change si l'on réordonne les étapes, et son libellé n'est ni unique ni stable.
   - Un emplacement d'image « lié à une étape du circuit » (analyse, décision 9) exige une désignation stable.
   - `CLAUDE.md` désigne les éléments « par leur nom, sans identifiant caché ».
   - Les circuits sont rangés par workflow (`w.approvals[t.approval]`, `workflow.js`:315-316), et plusieurs workflows peuvent porter sur une entité (constat 4 de l'analyse) ; seules les transitions sont uniques par entité (`transition-en-double`, `validateur.js`:707).

   Écartés :
   - le rang seul : la désignation positionnelle de l'édition directe (`position-perimee`, `conception-edition-directe.md`, décision 14) protège une saisie, pas une référence durable ;
   - le libellé ;
   - ajouter le workflow à la désignation (`<workflow>.<circuit>.<nom>`) : plus lourde pour un cas que le refus suffit à écarter.

4. **Référence séquentielle (19) : une propriété `sequence` d'un attribut texte, avec un format fermé (`DM-{year}-{n:4}`).**
   - **Le format ne connaît que du texte littéral, l'année, le mois et le compteur complété par des zéros ; la période (annuelle, mensuelle ou unique) s'en déduit.**
   - **Le numéro est attribué à la création, ou par une transition nommée dans le modèle (action `assign`).**
   - **Il n'est jamais réattribué : un refus suivi d'une nouvelle soumission garde le numéro.**
   - **L'attribut est d'office unique et en lecture seule. Il est vide avant l'attribution, et n'est jamais la clé métier.**

   *Ce qu'on voit.* Chaque demande reçoit « DM-2027-0001 », puis « DM-2027-0002 », au moment que l'analyste a choisi, et le garde.

   Raison :
   - Aucun compteur ni opérateur de numérotation n'existe (constat 11 de l'analyse, l. 88 ; `operateurs.js`:8-15, 181-243).
   - Un attribut calculé n'est pas stocké, et un défaut `{ expr }` n'est évalué qu'à la création (`execution.md`:260).
   - La clé métier est obligatoire (`domain.schema.json`:107-110), donc incompatible avec une attribution tardive.
   - Une action rend explicite le moment de l'attribution et son ordre par rapport à la production d'un document (décision 7).
   - Un format sans expression libre se relit et se renomme, et il est **réversible** : on retrouve la période et le rang d'un numéro existant. Le jeu d'essai (section 5) et la reprise (chantier 3) en ont besoin pour avancer le compteur.

   Écartés :
   - un opérateur `{ "sequence": … }` dans une expression : il aurait un effet de bord dans un évaluateur pur, lu aussi par les validations à blanc et les filtres ;
   - un comportement `behaviors.numbering` à l'échelle de l'entité, qui ne dit pas à quelle transition attribuer ;
   - un compteur par structure, hors champ.

5. **Les numéros se suivent sans perte : aucun numéro n'est consommé par un refus, une validation à blanc ou une transaction annulée. Une suppression laisse un numéro inutilisé. La période est celle de l'instant de l'attribution dans le fuseau de l'application.**

   *Ce qu'on voit.* Pas de trou dans la suite des numéros, sauf là où une demande a été supprimée ; les deux moteurs donnent les mêmes numéros.

   Raison : un trou fait poser la question « où est la demande manquante ? », et les scénarios doivent pouvoir affirmer un numéro sur les deux moteurs. Le mécanisme est la décision 14.

   Cette décision et la décision 14 **amendent** « séquence PostgreSQL » de l'analyse (l. 165).

   Écarté : accepter des trous, ce que ferait une séquence PostgreSQL (décision 14).

6. **Document (2) : un fichier `documents.json` à la racine du module (noyau), avec une entrée par document, nommée `module:nom`.**
   - **Un document porte sur une entité de son module. Son gabarit est un PDF à champs du projet.**
   - **Une correspondance dit, pour chaque champ du gabarit, sa source dans une liste fermée :**
     - **une valeur de l'enregistrement, y compris à travers des relations vers-un ;**
     - **le `by`, le `at`, l'issue ou la signature d'une étape nommée ;**
     - **le `by`, le `at` ou la signature de la dernière fois qu'une transition a été franchie ;**
     - **le code de vérification ;**
     - **la mention « définitif » ou « non définitif ».**
   - **Les champs laissés vides se déclarent (`blank`).**
   - **Pour une demande rouverte, seul compte le dernier tour du circuit.**
   - **Un document ne se partage pas avec un autre module (pas d'`exports.documents` dans cette version).**
   - **Une valeur lue à travers une relation vers une entité cloisonnée suit la règle des chemins du cloisonnement (section 6, « Droits, portée et état ») : vide à la demande pour qui ne voit pas la cible, refusée au validateur dans un document figé.**

   *Ce qu'on voit.* L'analyste dépose le formulaire PDF de l'organisation, et relie chacun de ses champs, en phrases, à une donnée de la demande ou à un visa du circuit.

   Raison :
   - Le PDF à champs est obligatoire (analyse, décision 9), et l'ordre interne met le document d'un enregistrement d'abord (décision 10 de l'analyse).
   - La forme est celle des paramètres et des événements, un fichier à la racine du module (`conception-parametres.md`, décision 1). Un document n'appartient pas à une fonctionnalité : plusieurs écrans et transitions le citent.
   - Les sources d'une étape couvrent E3 : « emplacement lié à une étape (image du `by`) ; historique dans le contenu (18) » (analyse l. 132). Un circuit a une liste fixe d'étapes, et donc un nombre fixe de champs dans un gabarit.
   - La signature du demandeur est la source « transition `soumettre` ». Elle remplace la copie par `set` à la soumission qu'envisageait l'analyse (l. 132) : cette copie aurait rendu le spécimen lisible par tout lecteur de la demande.
   - Les valeurs sont rendues comme dans les notifications (`execution.md`:489-490) : une seule table de mise en forme pour les deux usages.
   - Exporter un document ne servirait à rien d'autre qu'à le citer dans les droits d'un autre module, ce qui donnerait un droit sur une entité qui n'est pas la sienne, contre « droits sur les entités du module » (`roles.schema.json`:39 ; analyse l. 98).
   - « Les rapports (2) […] reprendront la portée dans leurs conceptions » (`conception-cloisonnement.md`:284).

   Écartés :
   - un type d'élément du catalogue (décision 18) ;
   - un langage de gabarit à expressions : on relit une correspondance, pas des formules (`conception-edition-directe.md`, décision 4) ;
   - `exports.documents`, sans usage tant qu'un droit ne peut porter que sur les entités du module.

7. **Production.**
   - **À la demande, dans tout état, par un rôle qui cite le document dans une rubrique `documents` de `roles.json` et qui voit lui-même l'enregistrement, par son `filter` et sa portée, après `for`. Chaque page porte alors « Document non définitif », et rien n'est conservé.**
   - **Figé, par une action `produce` de l'`onComplete` d'une transition (`{ "produce": { "document": "bon-de-sortie", "attachTo": "bonSigne" } }`) :**
     - **le document est produit dans la transaction, après les actions qui le précèdent ;**
     - **il est attaché à un attribut `file` en lecture seule de l'entité ;**
     - **il porte son empreinte et un code de vérification ;**
     - **un échec de rendu fait échouer la transition ;**
     - **il se lit ensuite comme tout fichier de l'enregistrement.**

   *Ce qu'on voit.* Pendant la circulation, les personnes autorisées téléchargent un aperçu marqué « non définitif » ; à la clôture, le document définitif est attaché à la demande, avec un code qu'on peut vérifier.

   Raison :
   - Le pilote demande un rendu à la demande marqué « non définitif » et un document produit et attaché à la clôture, avec empreinte et code de vérification (analyse, décision 9 ; E4, l. 133).
   - Dans la transaction, il n'existe jamais d'état « validée sans document », et l'ordre des actions place la référence (décision 4) avant le document.
   - Le rendu coûte peu : 100 documents en 247 ms avec PDFBox à chaud, 450 ms avec `@pdfme/pdf-lib` (essai). La production n'a donc pas besoin de file d'attente.
   - Un droit distinct pour le rendu à la demande se justifie : les signatures d'une circulation en cours y figurent. L'accès reste déclaré dans `roles.json` (précédent : la rubrique `settings`, `conception-parametres.md`, décision 2).
   - Le rôle qui cite le document doit voir lui-même l'enregistrement, parce que le cloisonnement compose la portée rôle par rôle (`execution.md`:122-123 ; `moteur.couvre`, `workflow.js`:455). Sinon, un rôle qui cite le document, borné au site Nord, et un rôle de lecture seule qui voit tout permettraient ensemble d'obtenir le document d'une demande du site Sud : la portée cesserait de « ne faire que restreindre ».

   L'analyse rangeait l'effet « produire et attacher » dans les réactions (section 4.1, l. 153). C'est ici une action de la transition, exécutée par le noyau. Les primitives ne sont pas touchées.

   Écartés :
   - une réaction d'abonnement après la transaction, qui donne une fenêtre sans document et un échec à mettre en file ;
   - un rendu à la demande ouvert à tout lecteur ;
   - les deux conditions évaluées séparément (lecture par un rôle, rubrique par un autre) ;
   - l'aplatissement du PDF (décision 17).

8. **« Signature par le rendu seul ».**

   **Ce que cela veut dire.**
   - **Un attribut `image` déclaré `renderOnly`, sur un registre où chaque image a un titulaire unique, est un spécimen de signature.**
   - **Une fois attaché à son enregistrement, son fichier n'est plus servi à personne, déposant et titulaire compris.**
   - **Seul le moteur de rendu le lit, pour le placer dans un emplacement « signature » d'une étape ou d'une transition, d'après la personne consignée à l'historique.**
   - **Le validateur refuse que le modèle le lise ailleurs (`specimen-lu-hors-rendu`) : ni expression, ni action, ni événement, ni notification, ni écran ne peut le citer. Seules les parties à implémenter, qui voient tout, y échappent, et le bon le dit.**

   **Ce que cela ne veut pas dire.**
   - **Ce n'est pas une signature électronique : pas de certificat, aucune preuve cryptographique du consentement.**
   - **Ce n'est pas une preuve : la preuve est l'entrée d'historique, faite par une personne authentifiée à un instant, et l'intégrité du document figé tient à son empreinte.**
   - **Ce n'est pas une protection de l'image elle-même : elle est visible dans chaque document produit, par quiconque lit ce document.**

   **Le bon le dit, par une ligne fixe dès qu'un document a un emplacement de signature : « l'image n'est pas une preuve ».**

   *Ce qu'on voit.* Chacun dépose une fois l'image de sa signature ; il ne peut plus la télécharger, personne ne le peut, mais elle paraît sur les documents là où il a décidé.

   Raison :
   - C'est la décision 3 de l'analyse (l. 18-19) et sa raison : le déposant télécharge à vie (`lireFichier`, `moteur.js`:1834) et les approbateurs lisent tout (constat 10 bis, l. 86).
   - Le titulaire unique rend le choix du spécimen déterministe.
   - Fermer la route des fichiers ne suffit pas : « les expressions et les parties à implémenter voient tout » (`execution.md`:89). Un `set`, un défaut, un attribut calculé, une réaction, une charge utile d'événement ou un modèle de notification pourraient recopier l'image ; seul un refus au validateur tient la garantie par construction (section 6, « Spécimens »).

   Écartés :
   - copier le spécimen sur la demande par `set` (décision 6) ;
   - le réserver par deux rôles (constat 10), ce qui laisse le déposant et les approbateurs le lire ;
   - la signature à certificat, que le pilote n'aborde pas (analyse l. 244).

9. **Approbation au bon de livraison.**
   - **L'analyste approuve un document sur le rendu de la référence : le spécimen rempli depuis un enregistrement amené à son état par les étapes d'un scénario (non tenu à l'écart), pour un persona qu'il choisit. Un enregistrement chargé tel quel du jeu d'essai n'a pas d'historique, donc ni visa ni signature : il ne sert pas à approuver.**
   - **L'approbation est consignée dans `signoffs.json` à la racine du projet, versionné. Elle porte le scénario, l'enregistrement et le persona, les empreintes du gabarit, de l'élément document et de la police, les valeurs canoniques du spécimen, la personne et l'instant.**
   - **Elle n'est écrite que par l'analyste, depuis le studio. L'assistant et les opérations génériques en sont exclus.**
   - **Le bon ouvre une section « Documents ». Un document non approuvé sur sa version courante y est une réserve ; le bon rejoue le scénario de l'approbation et recompare les valeurs canoniques, et tout écart est une réserve « document approuvé sur un autre rendu ».**

   *Ce qu'on voit.* Dans le studio, l'analyste regarde le document rempli à la fin d'un scénario, puis clique « Approuver ce rendu » ; si le gabarit, la correspondance, un libellé ou les données du scénario changent ensuite, le bon le signale.

   Raison :
   - Le précédent est le statut d'une hypothèse : une hypothèse non confirmée est une réserve (`bon.js`:100-106), et l'assistant ne peut pas la confirmer (`scenarios.js`:270-272).
   - La provenance des parties à implémenter consigne une empreinte et fait une réserve si elle change (`chaine.js`:269).
   - `.defar/` n'est pas versionné : une approbation qui y serait rangée se perdrait au clonage.
   - Le rendu dépend aussi de ce que les empreintes ne couvrent pas : libellés d'énumération et d'états, `display` d'une entité liée, table de mise en forme, données du scénario, image du spécimen. Recomparer les valeurs canoniques couvre tout cela.
   - `charger` agit « sans contrôle » et renseigne librement l'état du workflow (`execution.md`:63) : un enregistrement chargé dans un état avancé n'a pas d'entrée d'historique, et ses emplacements d'étape sont vides.
   - L'approbation n'est pas un rang : elle ne vérifie rien automatiquement. Elle est une réserve tant qu'elle manque, comme une hypothèse.

   Écartés :
   - une rubrique de `requirements.json`, qui est le besoin et non la livraison ;
   - `.defar/` ;
   - un historique déclaré dans le jeu d'essai, qui demanderait un second format de chargement dans les deux moteurs et vérifierait des actes que le moteur n'a pas faits ;
   - une approbation sur le rendu de chaque cible : l'analyste n'a que l'aperçu de la référence ; l'écart entre cibles est borné par la décision 17 et dit au bon.

10. **Jetons minimaux du 16 : deux couleurs, un logo et une police, déposés dans le projet.**
    - **`designSystem` garde `primaryColor` et `secondaryColor` ; `logo` et `font` y deviennent des fichiers du projet (`assets/logo.png`, `assets/polices/texte.ttf`). Une URL n'est plus admise.**
    - **Le client applique la couleur principale (déjà), le logo dans la coquille et la police.**
    - **Les documents embarquent la police. Une police par défaut est fournie : DejaVu Sans, licence Bitstream Vera.**
    - **`secondaryColor` ne sert qu'à la mise en forme standard des documents (étape ultérieure). `theme`, les autres jetons, les maquettes, l'aperçu et le mode sombre restent au rang 11.**

    *Ce qu'on voit.* L'application porte le logo et la police de l'organisation, et les documents s'écrivent dans la même police, accents compris.

    Raison :
    - Le logo n'est ni lu par le client ni transporté jusqu'au socle (`App.tsx`:45-47, 102-115 ; `api/types.ts`:17 ; programme l. 43).
    - La police décide du rendu d'un champ. Avec une police standard, un caractère hors WinAnsi fait échouer pdf-lib et PDFBox, et `@cantoo/pdf-lib` le remplace sans bruit par « ? » (essai). Embarquée, la police est écrite et relue correctement par les quatre bibliothèques (essai).
    - Le socle ne doit pas dépendre des polices de son image système.
    - Une URL suppose une lecture réseau au moment du rendu (section 7).

    Écartés :
    - un thème nommé du catalogue : `module:nom` ne s'applique pas, car le catalogue ne contient que des modules (programme l. 272) ;
    - un fichier de jetons à part : `app.json` porte déjà `designSystem` (`app.schema.json`:37-46).

11. **Gabarits versionnés : renvoyés au chantier 8. Un document est produit avec le gabarit de la version en service au moment de la production. Cette décision amende la décision 4 de l'analyse (« gabarits versionnés au 2 », programme l. 59).**

    *Ce qu'on voit.* Si l'analyste remplace un gabarit, les demandes en cours prendront le nouveau à leur clôture ; le bon le dit dans « Hors du champ ».

    Raison :
    - L'analyse elle-même les juge « inutiles au pilote » (l. 20-21).
    - Garder les versions d'un gabarit pour les demandes en cours est une question de migration entre versions de l'application, c'est-à-dire du chantier 8, qui tranche aussi la « décision de reprise » de la même décision 4.

    Écarté : versionner les gabarits dès le 2, sans les autres éléments du modèle dont dépend le rendu (correspondance, libellés).

12. **Reste du chantier 2 : un troisième document, `conception-rapports.md`, conçu au rang 7 après la réalisation du 3, concevra l'export Excel, les synthèses (E9), les rapports périodiques, la mise en forme standard, les lignes répétées et le gabarit `.docx`, et tranchera alors le format produit par un gabarit `.docx`.**

    *Ce qu'on voit.* Ce document-ci livre le document d'un enregistrement ; les tableaux et exports viennent ensuite, au même rang, sans attendre un rang ultérieur.

    Raison :
    - Le rang 7 porte les chantiers 2 et 3 « réalisés dans cet ordre » (programme l. 19), et la décision 10 de l'analyse prévoit « puis l'export Excel et les synthèses » (analyse l. 32).
    - Le pilote n'attend dans le 2 ni les synthèses ni l'export Excel (analyse l. 188) : les concevoir maintenant retarderait le temps 2.
    - Après le 3, le lecteur et l'écrivain xlsx faits maison existent (décision 16), et les besoins du temps 2 seront connus.
    - Les rapports périodiques demandent une réaction « produire » pour un `job` (section 2) ; le format d'un gabarit `.docx` (`.docx` ou PDF par LibreOffice) dépend du temps 2.

    Écarté : laisser ce reste sans document ni rang.

### Choix techniques, sauf objection

13. **Les circuits déjà clos d'une application en service sont reconstitués une fois, à la migration qui crée le journal.**
    - **Chaque ligne close de `defar_approbation` donne une entrée par étape décidée ou passée et une entrée de clôture.**
    - **Ces entrées sont marquées `source: "reconstitue"`.**
    - **Les noms sont lus dans l'annuaire au moment de la migration, sinon le login.**
    - **Il n'y a ni transition ni valeur, puisque rien ne les a gardées.**
    - **La migration le dit en « À SAVOIR ».**

    Raison :
    - Les étapes closes sont gardées : aucune purge ne touche cette table, et la suppression d'un enregistrement ferme ses circuits en `cancelled` sans les effacer (`moteur/Ecriture.java`:634). Les jeter serait une perte silencieuse.
    - Aucune application réelle n'est en service aujourd'hui (le chantier 8 précède la première mise à jour, programme l. 21). Le coût se borne donc à un `INSERT … SELECT` sur la colonne `etapes`.

    Écartés :
    - un journal qui part vide ;
    - une reconstitution des transitions, impossible faute de trace.

14. **Le compteur est une ligne d'une table du système, une par attribut et par période, obtenue et avancée dans la transaction de l'acte (`INSERT … ON CONFLICT DO UPDATE SET valeur = valeur + 1 RETURNING valeur`, section 5). Ce n'est pas une séquence PostgreSQL (`nextval`). La référence en mémoire garde ses compteurs dans le magasin, restaurés à l'annulation.**

    Raison :
    - `nextval` ne revient pas en arrière quand la transaction est annulée. Or le socle joue des transitions à blanc puis les annule (`Magasin.essayer`, `Magasin.java`:171-176 ; `…/validate`, `contrat-api.md`:104, 208, 229).
    - La référence restaure ses compteurs à l'annulation (`transaction`, `magasin.js`:77-92). Avec `nextval`, les deux moteurs rendraient des numéros différents dès le premier refus, et la référence ne peut pas imiter ces trous de façon déterministe.
    - La forme `INSERT … ON CONFLICT` crée la ligne de la période à sa première attribution : aucune ligne à préparer au changement d'année.
    - La ligne verrouillée sérialise les attributions d'une même période. C'est négligeable aux volumes visés.

    Écarté : `nextval`, qui accepte des trous et une divergence certaine avec la référence.

15. **Fichiers non JSON : des *ressources* opaques, admises à des emplacements fermés, rattachées au modèle par du JSON.**
    - **Emplacements et formats :**
      - gabarits : `modules/<m>/templates/*.pdf` ;
      - logo et polices : `assets/` à la racine (PNG, JPEG ; TTF, OTF) ;
      - fichiers d'essai cités par un jeu de données : `modules/<m>/data/files/*` (PNG, JPEG, PDF) ;
      - fichiers d'import d'essai : `modules/<m>/imports/*` (CSV, xlsx ; réservé au chantier 3).
    - **Contrôles :** type vérifié par les octets de tête et taille bornée (section 9).
    - **Espace :** une table `ressources` y voit le contenu, avec une empreinte sha256 du contenu comprise dans `empreinteEspace`.
    - **Dépôt :** par une route du studio vers `.defar/depots/<empreinte>`, puis une opération typée qui cite l'empreinte. Jamais en base64 dans une opération.
    - **Édition :** jamais modifiées ni renommées, seulement déposées, remplacées ou retirées.
    - **Relecture :** par leur extraction (inventaire des champs, dimensions, colonnes).
    - **Transport :** à côté du modèle résolu, dans `ressources/<empreinte>.<ext>`, vérifiées au démarrage.

    **La règle « Métadonnées en JSON » de `CLAUDE.md` est amendée en ce sens.**

    Raison :
    - Tout l'outillage ne voit que du JSON : `espace.js`:38 et 56-57, `projet.js` (annexes), les empreintes (`empreintes.js`:15), la comparaison, le renommage et la résolution.
    - Un PDF posé dans un brouillon y est copié, mais pas publié, sans erreur ; il ne change ni l'empreinte ni la péremption (essai ; `publierBrouillon`, `brouillon.js`:296-333, écrit l'espace).
    - `empreinteDossier` hache le chemin, la taille et la date, pas le contenu (`empreintes.js`:90-111). C'est inacceptable pour une approbation.
    - Les précédents existent : l'empreinte d'un contrat lu inscrite au modèle résolu (`origin.contract`, `resolution.js`:375) et les fichiers placés à côté du modèle (`implementations/`).

    Écartés :
    - un stockage par contenu seul (`ressources/<empreinte>`), qui perd les noms et demande un ramasse-miettes ;
    - le base64 dans le JSON, qui dépasse la limite de 2 Mio du studio (`serveur.js`:50) et rend `projet_lire` et la relecture illisibles ;
    - des binaires libres n'importe où.

16. **Bibliothèques.**
    - **Node : `@pdfme/pdf-lib` 6.2.8 et `fontkit` 3.0.0, en versions exactes, dans `dependencies`. Ce sont les premières dépendances d'exécution déclarées comme telles à la racine ; Ajv, importé à l'exécution par `src/schemas.js` et par le moteur (`src/execution/api.js`:13), est aujourd'hui en `devDependencies` et passe dans `dependencies` à la même étape.**
      - Elles sont chargées à la demande (import dynamique) : un projet sans gabarit ne les charge pas.
      - CSV et xlsx sont faits maison, sur `node:zlib`, comme `yaml.js`. Le CSV dès le chantier 3 ; le xlsx avec le chantier 3 et l'export Excel. Le lecteur xlsx ne lit que les valeurs en cache et n'évalue jamais une formule.
    - **Java : `org.apache.pdfbox:pdfbox` 3.0.8 dès le chantier 2. Avec le chantier 3, `org.apache.commons:commons-csv` 1.14.1, derrière `BOMInputStream`, et `org.apache.poi:poi-ooxml` dans la dernière version corrective de la branche 6.0 au début du chantier 3, après consultation des avis par la veille Maven (6.0.1 à ce jour, publiée le 10 décembre 2026).**
    - **La CI gagne `npm audit --audit-level=high`, sans `--omit=dev`, et une veille des dépendances npm et Maven.**

    Raison :
    - L'ensemble PDF retenu compte 17 paquets et 0 vulnérabilité (`npm audit`, essai).
    - `pdf-lib` d'origine n'est plus publié depuis 2021 (1.17.1, 6 novembre 2021), et `@cantoo/pdf-lib` remplace un caractère sans bruit (essai). `@cantoo/pdf-lib` reste le repli : même API, seul l'import change.
    - Aucune bibliothèque libre de licence permissive ne lit et n'écrit les champs AcroForm en Java, sinon PDFBox. iText est sous AGPL-3.0.
    - exceljs 4.4.0 ajoute environ 190 paquets (193 le 14 décembre 2026) et 8 avis, dont 2 « high » ; il n'a plus de version stable depuis 2023 (une préversion en décembre 2024).
    - SheetJS sur npm (0.18.5) a deux avis « high », et sa version à jour n'est publiée que hors du registre.
    - POI est le seul lecteur qui ait lu sans écart les trois producteurs essayés. fastexcel-reader rend les dates en numéro brut et classe en formule les chaînes `t="str"` (essai). POI 6.0.1 n'a que quelques jours (6.0.0 date du 19 octobre 2026) : figer cette version dès aujourd'hui, sans avis consultés, serait prématuré.
    - commons-csv garde la marque d'ordre des octets dans le premier en-tête si l'on ne passe pas par `BOMInputStream` (essai).
    - La CI n'a aujourd'hui ni `npm audit` ni veille (`.github/workflows/ci.yml`). Sans `--omit=dev`, l'audit couvre aussi Ajv tant qu'il n'a pas changé de rubrique, et tout outil de développement.

    Écartés :
    - exceljs : ses deux avis « high » feraient échouer l'audit de la CI ; il ne redevient un repli du lecteur maison qu'avec une exception d'audit nommée et datée (`conception-reprise.md`, section 18) ;
    - SheetJS ;
    - iText et `mupdf` (AGPL-3.0) ;
    - openhtmltopdf et Chromium pour le rendu (décision 17) ;
    - `csv-parse`, inutile pour un format aussi simple.

17. **Un document est « le même » sur deux moteurs quand ses valeurs canoniques sont égales, jamais ses octets.**
    - **Chaque moteur calcule `defar-document-valeurs/1` avant d'écrire le PDF : gabarit, document, enregistrement, définitif ou non, valeur de chaque champ.**
    - **Il joint ce JSON au PDF (`valeurs.json`) et le sert par l'API.**
    - **Le PDF n'est pas aplati : ses champs sont remplis et marqués en lecture seule.**
    - **L'empreinte d'un document figé est propre à chaque cible : elle garantit l'intégrité dans le temps, pas l'identité entre cibles. Le bon le dit.**

    Raison :
    - Les octets diffèrent d'une bibliothèque à l'autre : 16 712, 16 749 et 16 700 octets pour un même remplissage (essai).
    - Un fichier joint par pdf-lib est relu par PDFBox (essai).
    - L'aplatissement ferait disparaître l'état des cases et des boutons radio, qui ne laissent alors que du dessin. Il ferait aussi diverger les retours à la ligne, et exigerait `pdfjs-dist` (37,6 Mo) pour relire le texte (essai).
    - L'inventaire des champs est identique entre pdf-lib et PDFBox (essai) : c'est un vecteur commun.

    Écartés :
    - comparer les octets ;
    - aplatir ;
    - un rendu HTML vers PDF pour le document d'un enregistrement. Il ferait deux piles PDF côté Java (openhtmltopdf, LGPL), un navigateur côté référence (Chromium, 9,8 s à froid), et des textes extraits différents tels quels (ligatures, essai).

18. **Noyau ou catalogue.**
    - **Au noyau : l'historique, le compteur, les documents, les ressources et (pour le chantier 3) la reprise.**
    - **Au schéma du type `workflow` : le `name` d'une étape (`business-lifecycle` 2.3.0), l'action `produce` (2.4.0) et l'action `assign` (2.5.0). Elles sont exécutées par l'aiguillage câblé dans le noyau, comme `set`, `notify` et `emit`.**
    - **Un module du catalogue n'apporte, pour ces notions, que des opérations d'outillage.**

    Raison :
    - Le rendu, le compteur et la reprise doivent être exécutés par les deux moteurs.
    - La sortie d'un traducteur est fermée (`timers`, `services`, `subscriptions`, `types-elements.md`:96). Un type sans traducteur demande une extension de socle, une réserve, et un socle qui refuse de démarrer (`fabrication.md`:169 ; `modele-resolu.md`:44).
    - L'aiguillage du `workflow` reste câblé dans le noyau (`CLAUDE.md` ; `conception-primitives.md`, section 17).
    - Une version du type par étape de réalisation (section 12) : aucune version publiée n'accepte une action que la référence n'exécute pas encore.

    Cette décision tranche la ligne « 2 rapports : module ou noyau, à trancher par le 2 » de `conception-capacites.md`:219.

    Écartés :
    - un type `report` ou `import` sans traducteur ;
    - une primitive nouvelle à la sortie des traducteurs.

19. **Capacités.**
    - **`documents` : noyau, au besoin.**
      - capacité d'exécution `documents/1` ;
      - `requires: ["files"]` ;
      - usages : `documents.json` non vide, un attribut `renderOnly`, une action `produce`.
    - **`sequences` : noyau, par défaut.**
      - capacité d'exécution `sequences/1` ;
      - usages : une propriété `sequence`, une action `assign`.
    - **L'historique, les ressources et les jetons n'ont pas de capacité.**
    - **Le chantier 3 garde `import`, noyau, au besoin, avec `import/1`.**

    Raison :
    - Le document embarque une bibliothèque et une ressource à approuver, d'où le niveau « au besoin », comme `organization`.
    - La numérotation est petite et ne demande aucune ressource à l'exploitation, d'où « par défaut », comme `settings`.
    - `renderOnly` et `assign` logent dans des objets de `/1`. Un socle ancien servirait le spécimen ou n'attribuerait rien : une notion logée dans un objet de `/1` demande une capacité d'exécution versionnée, pour qu'un tel socle refuse de démarrer (`conception-capacites.md`:162 et 213).
    - L'historique est une évolution du socle pour tout modèle, comme `_approval` : aucun modèle ne la demande.
    - Le logo et la police sont visuels : un socle qui les ignore ne trompe personne.

    Écarté : une capacité « historique », qui ne servirait qu'à la désactiver.

20. **Outillage.**
    - **24 opérations typées s'ajoutent, en liste fermée (section 11). Le dépôt d'une ressource et l'approbation sont réservés à l'analyste et refusés à l'assistant.**
    - **Le studio gagne :**
      - une vue « Documents » au groupe « Modèle » ;
      - une fiche document : inventaire du gabarit, correspondance, aperçu du spécimen à la fin d'un scénario pour un persona, bouton « Approuver ce rendu » ;
      - le panneau d'historique dans l'aperçu.
    - **L'assistant lit l'inventaire et propose la correspondance. Il ne voit jamais les octets.**
    - **Les documents se renomment (genre `document`). Les étapes, comme les circuits et les transitions, attendent le chantier 8.**
    - **Chaque nouvelle sorte de référence entre dans `REFERENCES_NOYAU` ou dans les `references` du type `workflow` à l'étape qui l'introduit (liste complète en section 9).**

    Raison :
    - C'est la règle de l'édition directe : une saisie est une opération typée, jamais du JSON (`conception-edition-directe.md`, décisions 1 et 14).
    - Le dépôt touche à des octets choisis par l'analyste.
    - L'approbation est une décision humaine (précédent : `confirmerHypothese`, `scenarios.js`:270-272).
    - Sans descripteur, le renommage et « Utilisé par » oublient la référence (`CLAUDE.md`, « Organisation du dépôt »).

    Écartés :
    - ouvrir le dépôt à l'assistant ;
    - un outil MCP qui lise un chemin local.

21. **Ordre : les neuf étapes de la section 12, la référence avant `spring-react` à chaque fois :**
    1. **historique dans la référence ;**
    2. **historique dans `spring-react` ;**
    3. **ressources ;**
    4. **document dans la référence ;**
    5. **document dans `spring-react` ;**
    6. **jetons ;**
    7. **outillage et approbation ;**
    8. **référence séquentielle (19), dans la référence puis dans `spring-react` ;**
    9. **documents de fin de chantier (orientation, programme, conceptions antérieures, `CLAUDE.md`).**

    **Le temps 2 du pilote peut commencer après l'étape 7 (outillage et approbation).** Chaque étape écrit la spécification de ce qu'elle introduit.

    Raison :
    - Le 18 précède le 2 et le pilote l'exige (analyse l. 164, 184).
    - Le 19 est au rang 7 « avec le 2 » (programme l. 19), mais le pilote ne l'attend pas (analyse l. 188). Le placer en dernier ne retarde pas le temps 2, et aucune étape du document n'en dépend : un champ peut citer l'attribut de référence comme n'importe quel attribut.
    - Une cible qui réalise une notion doit trouver sa spécification déjà écrite (précédent : `conception-cloisonnement.md`:310, spécification dès l'étape 1).

    Écarté : le 19 avant le 2, qui retarderait le temps 2 sans gain pour lui.

## 2. Contradictions et corrections

**Entre documents**

- **« Séquence PostgreSQL »** (analyse l. 165) contre l'égalité des moteurs. Amendé par la décision 14.
- **Le 19 « avec le 2 »** (`CLAUDE.md`, point 7 ; programme l. 19) contre « À ne pas attendre : … 17, 19 à 23 » (analyse l. 188). La décision 21 place le 19 en fin de rang, sans le sortir du rang.
- **« Produire et attacher » rangé dans les réactions** (analyse l. 153). C'est une action de transition (décision 7), et les primitives réalisées ne changent pas.
- **La signature du demandeur « captée par `set` à la soumission »** (analyse l. 132). Remplacée par la source « transition » (décision 6).
- **`conception-capacites.md`:219** : « un rapport périodique passe par un `job` » (la l. 110 n'en fait qu'une hypothèse : « un rapport périodique suppose `planification` s'il s'écrit avec un `job` », et reste vraie telle quelle). Un `job` n'émet qu'un événement, et aucune réaction ne produit de document (programme l. 89). Le rapport périodique est hors de ce document (décision 12, section 13). Sa conception devra ajouter une réaction « produire » ou passer par une partie `toImplement`. La ligne « module ou noyau » est tranchée par la décision 18.
- **« Métadonnées en JSON »** (`CLAUDE.md`) contre les gabarits binaires (analyse, section 7, point 6, l. 234 ; programme l. 273). Amendé par la décision 15.
- **`app.schema.json`:43** (« Chemin relatif ou URL du logo »). La décision 10 refuse l'URL. Aucun projet d'exemple ne déclare de logo.
- **`metamodele.md`:68** range le rapport parmi les types d'éléments d'une fonctionnalité (« écran, API, rapport, job »), et les l. 80-84 listent « Rapports et exports », « Imports de données » et « Données de référence initiales » comme types candidats. Les documents et la reprise sont des blocs du noyau (décision 18). Les trois passages seront réécrits à la réalisation.
- **`orientation.md`:121** et **`conception-primitives.md`:922** disent les « rapports mis en page » différés. Ils seront mis à jour à la fin du chantier (étape 9).
- **`behaviors.history`** (« Historisation des versions », `domain.schema.json`:444 ; différé, `capacites.js`:148-156 ; `execution.md`:57) n'est pas le chantier 18. Sa sonde (« aucun historique servi ») doit rester vraie : la route `_history` sert les actes du cycle de vie, pas des versions. La documentation le dira pour que le bon ne les confonde pas.
- **`execution.md`:128** laisse ouverte, au bon, « la lecture par un ancien approbateur et les noms de `_audit` et `_approval` ». L'historique ouvre le même canal (décision 2). Il est ajouté à cette ligne, sans le fermer : c'est le chantier 23.
- **« Reprise »** désigne deux choses : la reprise depuis un ancien outil (chantier 3) et « Reprise des données d'une version antérieure de l'application » (`chaine.js`:42 ; abrégé « reprise de données » par `fabrication.md`:132), qui relève du chantier 8. Le programme demande déjà la correction (l. 257). Désormais, « reprise » ne désigne que le chantier 3 ; la ligne devient « Migration des données d'une version antérieure de l'application (chantier 8). » à l'étape 3. Le chantier 8 parlera de « migration » et de « remplissage ».
- **Décision 4 du pilote** (« gabarits versionnés au 2 », programme l. 59) contre « inutiles au pilote » (analyse l. 20-21). Tranché par la décision 11 : la première version prend le gabarit de la version en service au moment de la production, et le versionnage passe au chantier 8.
- **`.odt` converti une fois en `.docx`** (analyse, décision 9) contre « PDF à champs obligatoire » et la liste exigée par le pilote (l. 184), où le `.docx` ne figure pas. Le format produit à partir d'un gabarit `.docx` n'est pas dit (le PDF exigerait LibreOffice). Le `.docx` est renvoyé au troisième document, qui tranchera ce format (décision 12) ; voir aussi les points douteux.

**Entre documents et code (principales lignes qui ont glissé)**

Ce relevé n'est pas exhaustif : il reprend les citations dont ce document se sert.

- Analyse, constat 9 (l. 84) :
  - `workflow.js`:368-388 est aujourd'hui l. 401-422 (`fermerCircuits`) ;
  - `Approbations.java`:69-91 est aujourd'hui `ouvertes`, l. 65 ;
  - `Approbations.java`:93-109 est aujourd'hui `estApprobateur`, l. 96 ;
  - `api.js`:238-243 désigne aujourd'hui les routes d'essai (`essai/observer`) ; l'affirmation reste vraie : aucune route ne sert `_approvals`.
- Analyse, constat 8 (l. 83) : `workflow.js`:352 est aujourd'hui l. 385.
- Analyse, E10 (l. 139) : `workflow.js`:407 est aujourd'hui l. 439-441.
- Programme l. 160 : `Schema.java`:228-231 est aujourd'hui l. 241-247.
- Programme l. 120 : `chaine.js`:35 est aujourd'hui l. 42, et `fabrication.md`:105 est aujourd'hui l. 132.
- Analyse l. 117 : `workflow.js`:414-415 (`emit` dans `onComplete`) est aujourd'hui l. 447-448.
- Constat 10 (analyse l. 85) : `moteur/Lecture.java`:1024 et 1037 sont aujourd'hui `lireFichier`, l. 1103 ; `moteur.js`:1575 et 1583 sont aujourd'hui dans `lireFichier`, l. 1831 et suivantes (le déposant, l. 1834).

**Défauts latents à corriger avant tout dépôt (étape 3)**

- **La publication d'un brouillon perd sans bruit tout fichier non JSON** hors de `implementations/` (essai ; `brouillon.js`:296-333).
- **`tx.lire` relit tout en UTF-8** (`ecriture.js`:457-462) : un binaire relu dans une transaction serait corrompu. `tx.ecrire` accepte déjà un `Buffer` (l. 410).

## 3. Ce que ce chantier suppose

- **Capacités** (faites) :
  - `CAPACITES_DU_NOYAU` (`capacites.js`) ;
  - `CAPACITES_D_EXECUTION` et `capacitesRequises` (`primitives.js`:283-298) ;
  - `formatMinimal` (`resolution.js`:496) ;
  - `NOTIONS_DIFFEREES` et son protocole (`capacites.js`:132-140).

  Une notion acceptée avant d'être exécutée s'inscrit au différé dans le commit de son schéma. On l'évite : chaque étape livre ensemble le schéma, le validateur, la référence et la spécification (section 12). C'est pourquoi `produce` n'entre au schéma du type qu'à l'étape 4 et `assign` qu'à l'étape 8, chacune avec une version de `business-lifecycle` (décision 18).
- **Tables du système** de `spring-react` : `VERSION_SYSTEME` vaut 5 (`Schema.java`:96). Chaque étape qui ajoute une table l'avance d'une unité, avec sa migration.
- **Édition directe** (faite) : écriture sous verrou et journal d'intention (`src/ecriture.js`), opérations typées, saisies, péremption par fichiers. Les ressources entrent dans ce cadre.
- **Contrôles par famille** : un module dans `src/fabrication/controles/` et une ligne à `FAMILLES_JOUEES` (`controles.js`:38).

## 4. Historique (chantier 18)

**Entrées.** `kind` prend l'une des valeurs suivantes :

| `kind` | Quand | Champs propres |
|---|---|---|
| `created` | création, par une personne ou le système | — |
| `transition` | transition franchie, y compris par le dernier accord ou par le système | `transition`, `transitionLabel`, `from`, `fromLabel`, `to`, `toLabel`, `values` |
| `step` | étape décidée ou passée | `circuit`, `circuitLabel`, `run`, `step` (nom, s'il existe), `rank` (à partir de 1), `stepLabel`, `openedAt` (instant où l'étape est devenue attendue : ouverture du circuit, ou décision de l'étape précédente en séquence), `outcome` (`approved`, `rejected`, `skipped`), `values` (valeurs d'un accord) |
| `closed` | circuit clos | `circuit`, `circuitLabel` (libellé figé, décision 1 : une clôture n'a pas toujours d'entrée d'étape du même tour), `run`, `outcome` (`approved`, `rejected`, `cancelled`), `closedBy` (transition, ou `deleted`) |

Champs communs :

- `at` ;
- `by: { login, label }`, figé à l'acte, `{ login: null, label: "Système" }` pour le système (`execution.md`:40) ;
- `source` : `engine`, ou `reconstitue` (décision 13). Le chantier 3 ajoutera `import`.

`run` est l'identifiant du circuit ouvert, celui de `_approvals`. Il distingue les tours d'un même circuit quand une demande est rouverte.

**Valeurs.** `values` reprend les attributs exigés (`requires`) d'une transition, ou les valeurs d'un accord, de l'enregistrement lui-même. À la lecture, chaque valeur est filtrée par le niveau de lecture du membre, comme dans la fiche. Une valeur qui désigne un enregistrement lié est servie comme le lien de la fiche (`{ id, key, _display }`), jamais avec les membres de la cible ; elle suit la règle des chemins du cloisonnement (`execution.md`:125) et garde ses réserves (`_display`, `execution.md`:128).

**Ordre d'écriture**, celui du moteur :

- **Dernier accord :**
  1. `step approved` ;
  2. `transition` ;
  3. `closed approved` ;
  4. actions `onComplete`, dont `produce` (et `assign`, à l'étape 8) ;
  5. ouverture des circuits suivants.
- **Refus :**
  1. `transition` de refus, avec son motif ;
  2. `step rejected` ;
  3. `closed rejected`.

Cet ordre suit `approuver` puis `franchir` (`workflow.js`:379-398, 426-461). Les relances et l'escalade n'y entrent pas (section 13).

**Exemple** (fictif) :

```json
{ "items": [
  { "kind": "created", "at": "2027-01-04T08:00:00Z", "by": { "login": "A001", "label": "Zoé Exemple" }, "source": "engine" },
  { "kind": "transition", "transition": "soumettre", "transitionLabel": "Soumettre", "from": "BROUILLON", "fromLabel": "Brouillon", "to": "SOUMISE", "toLabel": "Soumise", "at": "…", "by": { "login": "A001", "label": "Zoé Exemple" }, "source": "engine" },
  { "kind": "transition", "transition": "refuser", "transitionLabel": "Refuser", "from": "SOUMISE", "fromLabel": "Soumise", "to": "A_CORRIGER", "toLabel": "À corriger", "values": { "motifRefus": "Quantité à préciser" }, "at": "…", "by": { "login": "A002", "label": "Yann Fictif" }, "source": "engine" },
  { "kind": "step", "circuit": "validation", "circuitLabel": "Validation", "run": "…", "step": "chef", "rank": 1, "stepLabel": "Chef de service", "outcome": "rejected", "at": "…", "by": { "login": "A002", "label": "Yann Fictif" }, "source": "engine" },
  { "kind": "closed", "circuit": "validation", "circuitLabel": "Validation", "run": "…", "outcome": "rejected", "closedBy": "refuser", "at": "…", "by": { "login": "A002", "label": "Yann Fictif" }, "source": "engine" }
], "page": 0, "size": 50, "total": 5 }
```

**Stockage.**

- **Référence** : table `_history` de la liste de `execution.md`:46, insérée sous la transaction du magasin.
- **`spring-react`** : table `defar_historique`, version 6 des tables du système. Ses colonnes :
  - `id`, `rang`, `entite`, `enregistrement` (uuid) ;
  - `sorte`, `instant`, `par`, `par_libelle` ;
  - `transition`, `circuit`, `circuit_ouvert`, `etape`, `etape_rang`, `issue` ;
  - `libelles` (jsonb), `valeurs` (jsonb), `source`.

  Elle a un index sur `enregistrement` et n'est jamais purgée. La migration de version 6 reconstitue les circuits clos (décision 13) ; `openedAt` s'y déduit de `ouverte_le` et des décisions précédentes, gardées dans `etapes`. La migration des renommages met à jour `entite`, comme pour les autres tables `defar_*` (`Migration.java`, classe `Renommage`), et les clés de `valeurs` : un membre renommé par l'outillage renomme sa clé dans les entrées de son entité, sans quoi `GET …/_history` omettrait sans bruit la valeur (le motif d'un refus, par exemple), devenue celle d'un membre inconnu. Les noms de transition, de circuit et d'étape y restent en texte, comme dans `defar_approbation` : leur renommage est un trou du chantier 8.

**Enregistrement chargé.** `charger` (jeu d'essai, données de référence, `given` d'un scénario) agit sans contrôle et peut poser un état avancé (`execution.md`:63). Il n'écrit aucune entrée d'historique : un tel enregistrement a un journal vide, et ses emplacements d'étape et de transition dans un document sont vides. C'est pourquoi l'approbation d'un document et l'oracle de la famille `documents` portent sur un enregistrement amené à son état par les étapes d'un scénario (décision 9, section 10).

**Suppression.** Un enregistrement supprimé reçoit `closed cancelled` (`closedBy: "deleted"`) pour ses circuits ouverts. Son historique n'est plus lisible une fois l'enregistrement illisible (`404`).

**Contrat et client.**

- La route est `GET /api/data/{module}/{Entité}/{id}/_history`. Le segment `_history` ne peut pas être un nom de membre (`memberName`, `^[a-z][A-Za-z0-9]*$`, `domain.schema.json`:34) : il ne se confond pas avec la route d'une relation, `GET …/{id}/{relation}` (`contrat-api.md`:101). Le contrat le dit.
- Elle rend `{ items, page, size, total }`, avec `size` à 50 par défaut et 200 au plus, le plus ancien d'abord.
- L'ordre suit le rang d'insertion (`_seq`, `rang`), car à l'essai tous les `at` sont égaux : l'horloge est figée (essai, `2027-01-04T08:00:00Z` partout).
- Elle est permise à qui lit l'enregistrement, par la même règle (`404` sinon), ancien approbateur et portée compris. `/api/openapi.json` la décrit.
- `_approval` ne change pas.
- Le panneau « Historique » paraît sous le panneau d'approbation quand le journal n'est pas vide. Il reprend les libellés figés, l'issue et les valeurs lisibles. Il est lu à l'ouverture du panneau, pas avec l'enregistrement.

**Scénarios.** Un constat `history` porte sur une instance observée. Il liste les entrées attendues **dans l'ordre**, en même nombre ou en suffixe (`"history": { "last": [...] }`). Chaque entrée ne compare que ce qu'elle cite, et `by` s'écrit par persona. Il est lu par `POST /api/essai/observer`, sans contrôle de droits, comme `values`. Les droits de la route relèvent de la famille de contrôles `historique` (section 10).

## 5. Référence séquentielle (chantier 19)

**Forme** (fictive) :

```json
"reference": { "type": "text", "label": "Référence", "sequence": { "format": "DS-{year}-{n:4}" } }
```

```json
{ "id": "soumettre", "from": ["BROUILLON", "A_CORRIGER"], "to": "SOUMISE", "onComplete": [{ "assign": "reference" }] }
```

**Format.** Du texte littéral, `{year}` (quatre chiffres), `{month}` (deux chiffres) et `{n}` ou `{n:k}` (compteur complété par des zéros jusqu'à `k` chiffres, sans troncature au-delà). La période est annuelle avec `{year}`, mensuelle avec `{year}` et `{month}`, unique sans l'un ni l'autre. `{n}` figure une fois exactement.

**Règles.**

- `assign` (`business-lifecycle` 2.5.0, étape 8) ne remplit qu'un attribut vide.
- Un attribut à `sequence` n'est attribué que par une action `assign`, ou à la création si aucune action ne le cite.
- `required`, `key`, `default` et un droit d'écriture sur cet attribut sont refusés par le validateur.
- `unique` et `readOnly` sont implicites ; le modèle résolu les pose.
- L'attribut est servi comme un texte.
- L'instant est `moteur.instant()`, figé à l'essai. La période se calcule dans `locale.timezone`, comme `today` (`operateurs.js`).

**Compteur.**

- **Référence** : `magasin.compteurs`, une `Map` dont la clé est `module:Entité.attribut|période`, restaurée à l'annulation avec les autres compteurs du magasin (`transaction`, `magasin.js`:77-92).
- **`spring-react`** : table `defar_compteur`, clé primaire `(attribut, periode)`, colonne `valeur bigint`, version 8 des tables du système (dans l'ordre de la section 12). Le numéro s'obtient par `INSERT … ON CONFLICT DO UPDATE SET valeur = valeur + 1 RETURNING valeur`, dans la transaction de l'acte (décision 14).
- **Chargement.** `charger` (jeu d'essai, données de référence, `given` d'un scénario) porte chaque compteur au plus grand rang trouvé dans les lignes chargées, période par période, grâce à la réversibilité du format (`valeur = max(valeur, n)`, la règle de la reprise). Une valeur qui ne suit pas le format n'avance aucun compteur ; elle ne peut entrer en conflit avec un numéro attribué, qui le suit toujours. Les deux moteurs le font de même, et `tests/vecteurs/numerotation.json` le fixe (une ligne du jeu d'essai portant « DS-2027-0001 », puis une attribution qui rend « DS-2027-0002 »). Sans cela, l'unicité d'office ferait échouer la première attribution d'un scénario.

**Renommage.**

- L'attribut est un membre : son renommage est déjà tracé.
- `assign` est une référence de genre `membre`, ajoutée aux `references` du type `workflow` (`business-lifecycle` 2.5.0, sur le modèle de `/transitions/*/onComplete/*/set/field`, `module.json`:47), à l'étape 8 (section 9).
- La migration des renommages réécrit `defar_compteur.attribut`.
- Changer le format change le rendu des numéros futurs seulement.
- Changer la période (`{year}` vers `{year}-{month}`) fait partir de nouveaux compteurs. La migration le dit en « À SAVOIR ».

**Ce que la reprise (3) exigera.** Les numéros repris sont gardés tels quels. Le compteur de chaque période est porté au plus grand rang repris (`valeur = max(valeur, n)`). C'est possible parce que le format est réversible.

## 6. Document d'un enregistrement (chantier 2)

**Forme** (fictive), `modules/materiel/documents.json` :

```json
{
  "$schema": "https://fabrique.local/schemas/documents/v1.json",
  "documents": {
    "bon-de-sortie": {
      "label": "Bon de sortie de matériel",
      "entity": "DemandeSortie",
      "template": "templates/bon-de-sortie.pdf",
      "specimens": "Specimen.image",
      "fields": {
        "reference": { "value": "reference" },
        "demandeur": { "value": "demandeur" },
        "service": { "value": "demandeur.structure" },
        "urgent": { "value": "urgent" },
        "priorite": { "value": "priorite", "options": { "HAUTE": "Haute", "NORMALE": "Normale" } },
        "signature_demandeur": { "transition": "soumettre", "show": "signature" },
        "visa_chef": { "step": "validation.chef", "show": "by" },
        "visa_chef_date": { "step": "validation.chef", "show": "at" },
        "visa_chef_signature": { "step": "validation.chef", "show": "signature" },
        "statut_document": { "status": true },
        "code": { "verification": true }
      },
      "blank": ["cadre_reserve_magasin"]
    }
  }
}
```

**Sources** : liste fermée, contrôlée contre l'inventaire du gabarit.

| Source | Champ du gabarit admis | Valeur |
|---|---|---|
| `value` : chemin d'attribut, à travers des relations vers-un | texte ou multiligne ; case pour un booléen ; liste ou bouton radio pour une énumération (`options` : code → valeur d'export, sinon le code) ; image (bouton) pour un attribut `image` sans `renderOnly` | mise en forme des notifications (`execution.md`:490) ; un chemin qui traverse une relation vers une entité cloisonnée suit « Droits, portée et état » ci-dessous |
| `step` : `<circuit>.<nom>`, `show` : `by`, `at`, `outcome` ou `signature` | texte, ou image pour `signature` | entrée `step` du **dernier tour** de ce circuit (le plus récent `run` ouvert), vide si l'étape n'est pas décidée ; un nom de circuit porté par deux workflows de l'entité est refusé (`etape-ambigue`, décision 3) |
| `transition` : `id`, `show` : `by`, `at` ou `signature` | texte, ou image | dernière entrée `transition` de cet identifiant |
| `status` | texte | « Document définitif » ou « Document non définitif » |
| `verification` | texte | code de vérification (document figé seulement ; vide à la demande) |

La règle du dernier tour est celle d'E4 (« règle « dernier circuit » si la demande a été rouverte », analyse l. 133). Pour un document à la demande pendant un nouveau tour, les étapes non encore décidées sont donc vides.

**Valeurs canoniques** (`defar-document-valeurs/1`) :

```json
{ "format": "defar-document-valeurs/1", "document": "materiel:bon-de-sortie", "template": "<empreinte>", "record": "<id>", "definitive": true, "producedAt": "…",
  "fields": { "reference": "DS-2027-0001", "urgent": true, "priorite": "Haute",
              "visa_chef_signature": { "image": "<empreinte du spécimen>", "by": "A002" }, "cadre_reserve_magasin": null } }
```

Les textes sont en forme NFC, avec `\n` pour retour à la ligne.

**Gabarit.** Le validateur refuse :

- un gabarit chiffré ;
- un gabarit XFA ;
- un champ sans nom, ou des noms en double ;
- une source incompatible avec le type du champ.

Il signale (avertissement, donc réserve) un champ ni lié ni déclaré dans `blank`. L'inventaire (nom, type, options, page, rectangle, longueur maximale) est extrait à la validation et inscrit au modèle résolu.

**Rendu.**

- Les champs texte reçoivent l'apparence par défaut de la police du projet, en sous-ensemble, jamais une des 14 polices standard (décision 10).
- Une image est posée dans le bouton.
- Les champs sont marqués en lecture seule.
- `valeurs.json` est joint.
- Un rendu à la demande porte en plus, sur chaque page, la mention « Document non définitif », dessinée dans la police.

**Code de vérification.**

- Il fait douze caractères de la base 32 de Crockford, groupés par quatre. Ils sont tirés de l'empreinte sha256 de l'identifiant du fichier produit et de son empreinte (analyse l. 146 : « le code de vérification s'appuie sur l'identifiant »).
- `GET /api/documents/verification/{code}` est ouvert à tout utilisateur connecté, pour que celui qui n'a que le papier puisse vérifier. Trois cas :
  - code inconnu : `404` ;
  - code connu, enregistrement que l'utilisateur ne lit pas : `{ document, label, producedAt, sha256 }`, où `label` est le libellé du **document** (« Bon de sortie de matériel »), jamais celui de l'enregistrement ;
  - code connu, enregistrement lu : la même réponse, plus `record: { id, label }`, où ce `label` est le `_display` de l'enregistrement.

  Rien de l'enregistrement ne sort donc hors de sa lecture, portée comprise.
- Le QR code est hors champ.

**API.**

| Route | Rend |
|---|---|
| `GET /api/data/{module}/{Entité}/{id}/_documents/{nom}` | le PDF à la demande (`application/pdf`, `Content-Disposition: inline`, `Cache-Control: no-store`) ; `?format=values` : les valeurs canoniques |
| `GET /api/documents/verification/{code}` | la vérification (ci-dessus) |
| `_allowed.documents` (lecture d'un enregistrement) | les documents que l'utilisateur peut obtenir à la demande |
| `/api/meta/app` | les documents de chaque entité (`name`, `label`) |

Le segment `_documents`, comme `_history`, ne peut pas être un nom de membre : il ne se confond pas avec la route d'une relation (`contrat-api.md`:101).

Le document figé est la valeur de l'attribut `attachTo`, qui se télécharge par `/api/files/{id}`. Le fichier porte la marque `produced: { document, record, sha256, code }`. Dans `spring-react`, ce sont des colonnes de `defar_fichier` (version 7 des tables du système), sans changement de la règle de lecture.

**Droits, portée et état.**

- **Rendu à la demande** (décision 7) : il faut qu'un rôle de la session, après le filtre `for`, cite le document dans sa rubrique `documents` **et** voie lui-même l'enregistrement par son `filter` et sa portée (la composition par rôle du cloisonnement, `execution.md`:122). Sinon : `404` si aucun rôle ne voit l'enregistrement, `403` s'il est vu sans être couvert par un rôle qui cite le document. `_allowed.documents` est calculé par la même règle. Le rendu vaut dans tout état.
- **Production figée** : là où le modèle place `produce`, par le système, dans la transaction ; le document se lit ensuite comme l'attribut `attachTo` (règle de lecture des fichiers).
- **Valeurs** : les sources sont évaluées comme le système, sauf les chemins qui traversent une relation vers une entité cloisonnée (règle 9b, `execution.md`:125) :
  - à la demande, la suite d'un tel chemin (`equipement.libelle`) vaut vide si l'utilisateur qui demande le document ne voit pas l'enregistrement cible ; le lien lui-même suit la règle du lien de la fiche ;
  - dans un document figé, qui sera lu par d'autres que son producteur, un tel chemin est refusé par le validateur (`document-chemin-cloisonne`, erreur). Si le document doit porter cette valeur, le modèle la recopie sur l'enregistrement par un `set` de la transition, choix visible et relu comme toute expression, qui voit tout (`execution.md`:89).
- **Avertissement** `document-revele-membre` : un rôle qui peut obtenir le document, à la demande ou par l'attribut `attachTo`, est à `none` sur un membre qu'il affiche, qu'il soit de l'entité du document ou d'une entité atteinte par un chemin.
- Les mêmes règles valent pour les `values` d'une entrée d'historique qui désignent un enregistrement lié (section 4, « Valeurs »).

**Spécimens.**

- Forme : `"image": { "type": "image", "renderOnly": { "holder": "titulaire" } }` sur l'entité du registre ; le document désigne son registre par `"specimens": "Specimen.image"`.
- Une fois l'image attachée à son enregistrement, `GET /api/files/{id}` répond `404` à tous, déposant et titulaire compris, et la lecture de l'enregistrement rend le nom du fichier sans identifiant.
- `renderOnly.holder` désigne une relation `oneToOne`, ou `manyToOne` couverte par une contrainte `unique` (les relations n'ont pas de propriété `unique`, `domain.schema.json`), vers l'entité des utilisateurs (`auth.user.entity`).
- Le spécimen d'un `by` est l'image de l'enregistrement du registre dont le titulaire a ce login, lue au moment du rendu.
- Un document figé n'en dépend plus ensuite : il est figé.
- Pas de spécimen : l'emplacement reste vide, et les valeurs canoniques le disent (`{ "image": null, "by": "A002" }`).
- **Lecture hors du rendu refusée** (`specimen-lu-hors-rendu`, erreur du validateur). Un membre `renderOnly` ne peut être cité que par une source `signature` d'un document (à travers `specimens`) et par la déclaration de son registre. Toute autre citation est refusée :
  - expressions : `set`, `default`, attribut calculé, règles, filtres de droits, gardes et conditions `when` ;
  - `emit` et charges utiles d'événement (un champ de type `image`), réactions d'abonnement ;
  - modèles de notification ;
  - colonnes, champs et `bind` d'écran ;
  - correspondance `value` d'un document ;
  - étapes de scénario, sauf les constats lus par `POST /api/essai/observer`.

  Les citations se repèrent par les descripteurs de `REFERENCES_NOYAU` et par l'index `src/utilisations.js`, qui les inversent déjà. Les parties à implémenter voient tout et n'y sont pas soumises : le bon porte une ligne fixe (section 10). Un cas de mutation par canal entre dans les tests du validateur (section 14).

**Scénarios.** Un constat `document` porte sur une instance observée, comme `values` :

```json
{ "as": "chef", "transition": "approuver", "on": "demande",
  "expect": { "document": { "name": "bon-de-sortie", "produced": true, "fields": { "reference": "DS-2027-0001", "visa_chef": { "persona": "chef" }, "code": { "resolves": true } } } } }
```

- `produced: true` lit le document figé (le `valeurs.json` joint au fichier de l'attribut `attachTo`) ; sinon, le document à la demande, calculé comme le système.
- Il est lu par `POST /api/essai/observer`, sans contrôle de droits ; la personne de l'étape (`as`) n'y joue aucun rôle. Les droits relèvent de la famille `documents` (section 10).
- Seuls les champs cités sont comparés, plus `definitive`, déduit de `produced`. Ne sont jamais comparés : `record` (aléatoire dans `spring-react`, `Identifiants.nouveau`, `Identifiants.java`:18, déterministe dans la référence, `magasin.js`:33-35), `producedAt` et l'empreinte du fichier.
- Un champ de source `verification` se compare à une forme : `{ "resolves": true }` vérifie que le code est présent et que `GET /api/documents/verification/{code}` le résout vers ce document. Sa valeur, tirée de l'identifiant et de l'empreinte du fichier, est propre à chaque cible (décision 17).
- Une source `step` ou `transition` montrée en `by` s'écrit par persona (`{ "persona": "chef" }`), comme dans le constat `history` ; l'exécuteur la traduit en libellé.

**Fichiers d'essai.** Une ligne de jeu de données peut citer une ressource pour un attribut `file` ou `image` : `{ "image": { "resource": "data/files/specimen-a002.png" } }`. La réinitialisation la charge dans `_files`. Les scénarios peuvent ainsi rendre des signatures fictives, alors que le format ne sait toujours pas déposer un fichier (analyse, décision 15).

## 7. Jetons minimaux (chantier 16)

Exemple (fictif) dans `app.json` :

```json
"designSystem": { "theme": "institutionnel", "primaryColor": "#0B3D6E", "secondaryColor": "#5A6B7D", "logo": "assets/logo.png", "font": "assets/polices/texte.ttf" }
```

**Pas d'URL.** Une URL de logo ou de police supposerait une lecture réseau au moment du rendu : elle exposerait le socle à des requêtes forgées vers d'autres serveurs (SSRF) et empêcherait le rendu hors ligne. Le schéma la refuse (décision 10).

**Modèle résolu.** `designSystem.logo` et `designSystem.font` y deviennent `{ "resource": "<empreinte>", "mediaType": "…" }`. Le socle les sert sans authentification par `GET /api/meta/assets/{empreinte}`.

**`/api/meta/public` et `app`.** Ils servent `logo` et `font` sous la forme de chemins `/api/meta/assets/<empreinte>`. La route est anonyme, mais ne sert que les ressources citées par `designSystem`, avec `Cache-Control: immutable`.

**Client.**

- Le logo s'affiche dans la coquille, avant le nom de l'application (`Coquille.tsx`).
- La police est déclarée par `@font-face` et appliquée au jeton `fontFamily` d'Ant Design et au `body` (`styles.css`:13).
- `SystemeDeDesign` gagne `secondaryColor` et `font` (`api/types.ts`:14-18).
- Sans police déclarée, le client garde la pile système, et les documents prennent la police par défaut du socle.

**Bon.** La ligne « au-delà de la couleur principale » (`bon-capacites.js`:73 ; `fabrication.md`:132) devient « au-delà des couleurs, du logo et de la police » : elle ne nomme plus que `theme`. La police déclarée et sa licence vont dans les phrases d'exploitation de `documents`. Le dépôt d'une police vaut déclaration de l'analyste que sa licence permet l'embarquement.

## 8. Modèle résolu et capacités

Le modèle résolu passe à `defar-modele/2` dès qu'une capacité est requise (`formatMinimal`). Ses ajouts :

- `documents` : `{ "<module:nom>": { …, template: { resource, inventory } } }` ;
- `sequence` sur les attributs ;
- `renderOnly` ;
- les actions `assign` et `produce` ;
- `name` des étapes ;
- la rubrique `documents` des rôles.

**Capacités du noyau** (décision 19) :

| Capacité | Niveau | Exécution | Exploitation (phrases du bon) |
|---|---|---|---|
| `documents` | au besoin | `documents/1` | « Les documents produits sont conservés comme des fichiers de l'application : leur volume compte dans le stockage et les sauvegardes. » ; « Un spécimen de signature n'est jamais téléchargeable ; il est visible dans chaque document produit. » ; « La police embarquée est celle du projet (ou DejaVu Sans) ; sa licence doit en permettre l'embarquement. » |
| `sequences` | par défaut | `sequences/1` | « Un numéro attribué n'est jamais réutilisé ; un enregistrement supprimé laisse un numéro inutilisé. » |

**Ressources.** Elles voyagent à côté du modèle :

- `npm run resoudre -- --sortie <dossier>` écrit `modele.json`, `essai.json` et `ressources/<empreinte>.<ext>` ;
- la cible `spring-react` les copie sous `src/main/resources/defar/ressources/` (à côté de `modele.json`, `cible.js`) ;
- le socle vérifie chaque empreinte au démarrage et refuse de démarrer sinon ;
- la référence les reçoit comme une `Map` empreinte → octets.

Les fichiers d'essai et d'import ne sont cités que par `essai.json` : ils n'entrent jamais dans le modèle livré.

## 9. Ressources : règles communes (décision 15)

| Sorte | Emplacement | Formats (octets de tête) | Taille max | Cité par |
|---|---|---|---|---|
| gabarit | `modules/<m>/templates/` | PDF | 5 Mio | `documents.json` (`template`) |
| logo | `assets/` | PNG, JPEG | 512 Kio | `designSystem.logo` |
| police | `assets/polices/` | TTF, OTF | 2 Mio | `designSystem.font` |
| fichier d'essai | `modules/<m>/data/files/` | PNG, JPEG, PDF | 1 Mio | une ligne de `data/*.json` |
| fichier d'import d'essai | `modules/<m>/imports/` | CSV, xlsx | 5 Mio (à confirmer par le 3) | chantier 3 |

- **SVG refusé** (scripts possibles). Un PDF contenant du JavaScript ou des actions est refusé. Pour les xlsx, la taille décompressée est bornée (chantier 3).
- **Validation.** Une ressource citée et absente est une erreur (`ressource-introuvable`). Une ressource non citée donne un avertissement (`ressource-orpheline`). Une ressource illisible, hors format ou trop grande est une erreur (`ressource-invalide`).
- **Espace** (`src/espace.js`) :
  - table `ressources` : `rel → { octets, empreinte, type, taille }` ;
  - `cheminDeRessourceValide`, distinct de `cheminDeProjetValide`, qui reste réservé au JSON et aux opérations génériques ;
  - `clonerEspace` partage les tampons ;
  - `ecrireEspace` écrit et supprime les ressources ;
  - `tx.lireOctets`.
- **Empreinte** : `empreintesFichiers` inclut les ressources par l'empreinte de leur contenu. La péremption par fichiers, la base du brouillon, `ecartHorsEtapes` et les caches de l'aperçu et de la vérification (`apercu.js`:170 ; `verification.js`:24) suivent d'eux-mêmes.
- **Dépôt** :
  - `POST /api/ressources` du studio (multipart, limite de la sorte) écrit `.defar/depots/<empreinte>` sous le verrou commun ;
  - l'opération typée cite `{ depot: <empreinte>, … }` ;
  - une commande `npm run deposer -- <projet> <fichier> --comme <sorte> <nom>` fait de même hors du studio, comme `ecrans-wf --importer` ;
  - les dépôts non cités sont retirés à la publication du brouillon.
- **Assistant** :
  - `projet_fichiers` liste les ressources avec leur extraction : inventaire d'un gabarit ; dimensions d'une image ; colonnes et nombre de lignes d'un fichier d'import ;
  - jamais les octets ;
  - une ressource citée seulement par un scénario tenu à l'écart lui est masquée, comme ce scénario (`outils-mcp.js`:92-103).
- **Comparaison** : un comparateur de sorte « ressource » parle depuis l'extraction (« Remplacement du gabarit « Bon de sortie » : 2 champs ajoutés (…), 1 retiré »). Les empreintes avant et après vont dans le détail.
- **Renommage** :
  - une ressource ne se renomme pas, on la remplace ;
  - les noms internes (champ AcroForm, colonne) ne sont jamais des noms du modèle : la correspondance JSON les relie à des genres connus.

**Descripteurs de références.** Chaque citation nouvelle entre, à l'étape qui l'introduit, dans `REFERENCES_NOYAU` (`src/references.js`) si elle vit dans un fichier du noyau, ou dans les `references` du type `workflow` (`examples/catalogue/business-lifecycle/module.json`, précédent : `/transitions/*/onComplete/*/set/field`, l. 47) si elle vit dans un élément `workflow`. Liste complète :

| `REFERENCES_NOYAU` | `references` du type `workflow` |
|---|---|
| `documents` : `/documents/*` (clé du document, genre nouveau `cle-document`, sur le précédent de `cle-parametre`) ; `/documents/*/entity` (`entite`) ; `/documents/{d}/fields/*/value` (`chemin`, entité `@/documents/{d}/entity`) ; `/documents/*/specimens` (`membre` qualifié par son entité) ; `/documents/{d}/fields/*/step` (genre nouveau `etape`) ; `/documents/{d}/fields/*/transition` (`transition`) | `/transitions/*/onComplete/*/produce/document` (`document`), `business-lifecycle` 2.4.0, étape 4 |
| `roles` : `/roles/*/documents/*` (`document`) | `/transitions/*/onComplete/*/produce/attachTo` (`membre`, entité `@/entity`), 2.4.0, étape 4 |
| `domain` : `/entities/{e}/members/*/renderOnly/holder` (`membre`, entité `{e}`) | `/transitions/*/onComplete/*/assign` (`membre`, entité `@/entity`), 2.5.0, étape 8 |
| `signoffs` (nouvelle sorte de fichier, à la racine du projet) : `/documents/*` (`document`, forme `module:nom`) ; `/documents/*/scenario` (nom de scénario, contrôlé par le validateur comme les autres citations d'un scénario) | `/approvals/*/steps/*/name` : aucun descripteur avant le chantier 8 (les étapes ne se renomment pas encore) ; le genre `etape` ne sert qu'à « où est utilisé » |
| `scenarios` : `/scenarios/*/steps/*/expect/document/name` (`document`) | |
| `requirements` : `realizedBy` cite un document par le genre `element-qualifie` existant, qui apprend la sorte document (`materiel:documents/bon-de-sortie`) | |

Il n'y a pas de descripteur `/exports/documents/*` : un document ne s'exporte pas (décision 6). Le gabarit (`template`) est une ressource, qui ne se renomme pas.

Les genres nouveaux, `document`, `cle-document` et `etape`, ont leur cas dans `references.js` et `utilisations.js` (`CLAUDE.md`, « Organisation du dépôt »). Un test de renommage d'un document, sur le modèle de celui du genre `parametre`, vérifie que la clé, la rubrique des rôles, `produce`, `signoffs.json`, les scénarios et le besoin suivent (section 14).

## 10. Chaîne et bon

**Familles de contrôles** (rang 4), chacune un module de `src/fabrication/controles/` :

- **`historique`**
  - après chaque transition jouable par un persona, une entrée à son nom ;
  - la route refusée (`404`) à un persona qui ne lit pas l'enregistrement, portée comprise ;
  - les valeurs d'un membre à `none` absentes ;
  - une valeur qui désigne un enregistrement lié servie comme un lien, sans les membres de la cible ;
  - l'ancien approbateur lit.
- **`documents`**, pour chaque document et chaque persona :
  - rendu à la demande permis ou refusé selon la rubrique `documents`, la lecture et la portée du rôle qui cite le document, avec `403`, ou `404` hors de portée ;
  - cas de deux rôles dont un seul cite le document, et hors de sa portée, alors que l'autre voit l'enregistrement : refusé (décision 7) ;
  - cas d'un persona dont la portée couvre la demande mais pas l'équipement lié : la suite du chemin `equipement.libelle` est vide dans ses valeurs (section 6) ;
  - valeurs canoniques égales à celles de l'oracle, en lisant `?format=values` puis `valeurs.json` dans le PDF. L'oracle est la référence sur un enregistrement amené à son état par les étapes d'un scénario, jamais sur une ligne chargée telle quelle du jeu d'essai, qui n'a pas d'historique (section 4, « Enregistrement chargé ») ; `record`, `producedAt` et le code de vérification sont comparés comme dans le constat `document` (section 6, « Scénarios ») ;
  - mention « non définitif » dans les valeurs ;
  - production à la clôture : attribut rempli, empreinte égale à celle du fichier, code de vérification résolu ;
  - spécimen : `404` pour son déposant et pour son titulaire.

  Lire `valeurs.json` dans le PDF de la cible se fait avec `@pdfme/pdf-lib` ; aucun lecteur de texte PDF n'est requis (décision 17).
- **`numerotation`**
  - une validation à blanc ne consomme rien ;
  - deux attributions donnent `n` et `n + 1` ;
  - un refus suivi d'une nouvelle soumission garde le numéro ;
  - un passage d'année (`wait`) repart à 1 ;
  - une ligne du jeu d'essai qui porte déjà un numéro avance le compteur (section 5, « Chargement »).

**Rangs.** Les valeurs canoniques sont vérifiées aux rangs 1 et 3 (scénarios, constats `history` et `document`) et au rang 4 (familles). L'approbation n'est pas un rang (décision 9).

**Section « Documents » du bon** (`src/fabrication/bon-documents.js`). Pour chaque document :

- l'entité ;
- le gabarit : nom, empreinte abrégée, nombre de champs liés et laissés vides ;
- les rôles qui l'obtiennent à la demande ;
- les transitions qui le produisent ;
- les emplacements de signature ;
- l'état de l'approbation.

Réserves :

- document non approuvé sur sa version courante ;
- document approuvé sur un autre rendu : le bon rejoue le scénario de l'approbation dans la référence, recalcule les valeurs canoniques du spécimen (même enregistrement, même persona) et les compare à celles de `signoffs.json` ; un scénario disparu vaut aussi cette réserve ;
- avertissement `document-revele-membre` ;
- champ ni lié ni déclaré vide.

Lignes fixes quand un emplacement de signature existe :

- « Une image de signature illustre la décision consignée à l'historique ; elle n'en est pas la preuve. La preuve est l'entrée d'historique (personne authentifiée, instant), et l'intégrité du document figé tient à son empreinte. »
- « L'empreinte d'un document figé est propre à la cible qui l'a produit. »
- « Les parties à implémenter voient toutes les données, spécimens de signature compris : la garantie « lisible par le seul rendu » ne vaut que pour le modèle. »

Ligne fixe dès qu'une entité a un cycle de vie :

- « L'historique garde les noms des personnes au moment de l'acte, sans purge ; sa conservation relève du chantier 23. »

**« Hors du champ »**, lignes ajoutées quand un document est déclaré :

- « Aspect visuel des documents produits par la cible (coupures de ligne, apparence des champs) : seules les valeurs placées dans chaque champ sont vérifiées ; l'aspect est approuvé par l'analyste sur le rendu de la référence. »
- « Gabarits versionnés : un document est produit avec le gabarit de la version en service (chantier 8). »
- « Signature électronique à certificat. »

La ligne `chaine.js`:40 (« Rendu des écrans … vérifié … une fois pour toutes ») ne vise que les écrans et reste vraie.

## 11. Outillage

**Opérations typées** (liste fermée, 24), avec leurs refus codés (dont `capacite-non-activee` sans `documents`) :

- **historique** : `nommerEtape` ;
- **numérotation** :
  - `definirReferenceSequentielle` et `retirerReferenceSequentielle` ;
  - `attribuerReference` et `retirerAttributionDeReference` (action `assign`) ;
- **documents** :
  - `ajouterDocument`, `modifierDocument` (libellé, gabarit, registre des spécimens) et `supprimerDocument` (confirmée avec « Utilisé par ») ;
  - `lierChampDeDocument`, `delierChampDeDocument` et `laisserChampVide` ;
  - `produireALaCloture` et `retirerProductionALaCloture` (action `produce`) ;
  - `autoriserDocument` et `retirerAutorisationDeDocument` (rubrique `documents` d'un rôle) ;
  - `reserverAuRendu` et `leverReserveAuRendu` (`renderOnly`) ;
- **ressources**, réservées à l'analyste : `deposerGabarit`, `deposerLogo`, `deposerPolice`, `deposerFichierDEssai` et `retirerRessource` ;
- **jetons** : `modifierSystemeDeDesign` (couleurs) ;
- **approbation**, réservée à l'analyste : `approuverDocument`.

Les quatre opérations de numérotation arrivent avec la référence séquentielle (étape 8), les vingt autres à l'étape 7 (section 12). `renommer` gagne la sorte `document`. Les liens de capacité (`liens-capacites.js`) rattachent ces opérations à la ligne `activerCapacite` de `documents` ou de `sequences`.

**Studio.**

- **Vue « Documents »** au groupe « Modèle », avec une adresse par document.
- **Fiche d'un document** :
  - à gauche, l'inventaire du gabarit ;
  - au centre, la correspondance, en phrases (« Visa du chef : nom de la personne qui a décidé l'étape « Chef de service » ») ;
  - à droite, l'aperçu du spécimen, rendu par la référence à la fin d'un scénario (non tenu à l'écart) que l'analyste choisit, pour un persona ;
  - le bouton « Approuver ce rendu ».
- **Approbation** : elle écrit `signoffs.json` là où vit la version relue (le brouillon s'il est ouvert, sinon le projet), comme une décision sur une hypothèse (`conception-edition-directe.md`, décision 1).
- **Panneau d'historique** dans l'aperçu « Ce que verra l'utilisateur ».
- Les cibles du banc du 14 restent tenues sur `guichet-epreuve`, qui ne déclare aucun document.

**Assistant.**

- `element_lire` sert la fiche d'un document.
- L'assistant propose la correspondance à partir de l'inventaire et des libellés.
- `deposer*` et `approuverDocument` lui sont refusés, comme `confirmerHypothese`.

## 12. Ordre de réalisation

Chaque étape garde :

- `npm test` vert, ainsi que le job « Studio dans un navigateur », le banc du studio et la CI ;
- les six projets d'exemple valides, scénarios inchangés hors des ajouts nommés.

Chaque étape livre ensemble le schéma, le validateur, la référence **et la spécification** de ce qu'elle introduit (`metamodele.md`, `schemas.md`, `validateur.md`, `modele-resolu.md`, `execution.md`, et les autres documents nommés à l'étape), sur le précédent de `conception-cloisonnement.md`:310 : `spring-react` réalise toujours une notion déjà décrite. Aucune notion n'est acceptée par un schéma avant d'être exécutée par la référence, si bien qu'aucune n'entre au différé.

La référence d'abord, `spring-react` ensuite. `dotnet-react` : à sa reprise.

1. **Historique dans la référence.**
   - `business-lifecycle` 2.3.0 (`name` d'étape, `etape-ambigue`) et `_history` ;
   - route `…/_history`, OpenAPI, constat `history` ;
   - panneau du client ;
   - spécification : `metamodele.md` (nom d'étape), `schemas.md`, `validateur.md`, `modele-resolu.md`, `execution.md`, `contrat-api.md`, `scenarios.md`, `client-web.md` ;
   - scénarios d'historique ajoutés à `suivi-achats` (refus, nouvelle soumission, second refus) et à `gestion-salles` (accord en deux étapes, étape passée).
2. **Historique dans `spring-react`.**
   - `defar_historique` (version 6) ;
   - migration et reconstitution ;
   - famille `historique` et ligne fixe du bon sur la conservation ;
   - scénarios rejoués au rang 3 ;
   - spécification : `fabrication.md` (famille, ligne du bon).
3. **Ressources.**
   - espace, empreintes, `tx.lireOctets`, publication du brouillon ;
   - dépôts, route et commande ;
   - comparateur ;
   - résolution et transport, vérification au démarrage du socle ;
   - fichiers d'essai cités par les jeux de données ;
   - correction de `chaine.js`:42 et `fabrication.md`:132 ;
   - spécification : `metamodele.md` (« Ressources »), `validateur.md` (codes `ressource-*`), `edition.md`, `modele-resolu.md`, `scenarios.md` (fichiers d'essai).
4. **Document dans la référence.**
   - `documents.schema.json`, rubrique `documents` de `roles.json`, `renderOnly`, `business-lifecycle` 2.4.0 (action `produce`) ;
   - validateur : inventaire, sources, `etape-ambigue` étendu aux documents, `document-chemin-cloisonne`, `specimen-lu-hors-rendu`, `document-revele-membre` et les autres codes ;
   - dépendances `@pdfme/pdf-lib` et `fontkit` ; Ajv passe dans `dependencies` ; `npm audit --audit-level=high` en CI ;
   - rendu à la demande (règle du rôle qui cite le document et voit l'enregistrement) et figé, code de vérification, spécimens ;
   - capacité `documents`, `documents/1` ;
   - descripteurs de références des documents (section 9, sauf `assign`) ;
   - vecteurs `documents.json` et `gabarits.json` ;
   - constat de scénario `document` ;
   - projet d'épreuve `examples/epreuve-documents/` ;
   - client : menu « Documents » de la page d'un enregistrement ;
   - spécification : `metamodele.md`, `schemas.md`, `validateur.md`, `modele-resolu.md`, `execution.md`, `contrat-api.md`, `scenarios.md`, `client-web.md`.
5. **Document dans `spring-react`.**
   - PDFBox ;
   - colonnes de `defar_fichier` (version 7) ;
   - refus des spécimens dans `Lecture.lireFichier` ;
   - police par défaut embarquée ;
   - vecteurs rejoués ;
   - famille `documents` ;
   - `epreuve-documents` fabriqué en CI sur `reference` et `spring-react` ;
   - spécification : `fabrication.md` (famille `documents`).
6. **Jetons.**
   - `designSystem.logo` et `font` en ressources ;
   - `/api/meta/assets` dans les deux moteurs ;
   - client ;
   - lignes du bon ;
   - spécification : `metamodele.md` (« Système de design »), `schemas.md`, `modele-resolu.md`, `contrat-api.md`, `client-web.md`, `fabrication.md`.
7. **Outillage et approbation.**
   - les vingt opérations des documents, des ressources, des jetons, de l'historique et de l'approbation ;
   - `signoffs.json` et section « Documents » du bon (rejeu du scénario de l'approbation) ;
   - vue et fiche du studio, approbation ;
   - assistant ;
   - `renommer` de sorte `document`, `utilisations.js` ;
   - spécification : `edition.md`, `assistant.md`, `studio.md`, `fabrication.md` (section du bon).

   **Le temps 2 du pilote peut commencer ici.**
8. **Référence séquentielle**, dans la référence puis dans `spring-react` :
   - propriété `sequence`, `business-lifecycle` 2.5.0 (action `assign` : schéma, validateur, exécution, descripteur de son type) ;
   - compteurs du magasin et `charger` qui les avance ;
   - `defar_compteur` (version 8) ;
   - vecteurs `numerotation.json` ;
   - famille `numerotation` ;
   - capacité `sequences`, `sequences/1` ;
   - les quatre opérations de numérotation ;
   - `epreuve-documents` numérote ses demandes ;
   - spécification : `metamodele.md`, `schemas.md`, `validateur.md`, `modele-resolu.md`, `execution.md`, `edition.md`, `fabrication.md`.
9. **Documents de fin de chantier.**
   - `orientation.md`:121, `conception-primitives.md`:922, `conception-capacites.md`:219 ;
   - `programme-version-utilisable.md` (rang 7, troisième document de la décision 12) ;
   - `CLAUDE.md` proposé, dont l'amendement « Métadonnées en JSON ».

Les numéros de version des tables suivent l'ordre réel des étapes : chacune prend la suivante. Les versions de `business-lifecycle` aussi : une par étape qui touche le type.

## 13. Hors champ, et étapes ultérieures du chantier 2

**Étapes ultérieures du chantier 2, conçues par le troisième document, `conception-rapports.md`, au rang 7 après la réalisation du 3 (décision 12)** :

- **Lignes répétées** (une composition dans des rangées numérotées du gabarit, au plus le nombre de rangées). Une composition n'a pas de nombre maximal d'éléments (`domain.schema.json`) : le dépassement sera à trancher (refus ou page annexe).
- **Mise en forme standard** d'un document sans gabarit (en-tête au logo, tableau des valeurs, historique), dessinée par la bibliothèque PDF de chaque moteur. Elle sert aussi à une page annexe d'historique. `secondaryColor` y sert.
- **Gabarit `.docx`** (issu d'un `.odt` converti par l'analyste). Le format produit (`.docx`, ou PDF par LibreOffice, capacité au besoin) y sera tranché.
- **Export Excel** côté serveur, sur l'écrivain xlsx fait maison (décision 16) ; l'export CSV du client reste tel quel d'ici là.
- **Synthèses et rapports tabulaires** (E9) : ils demandent un filtre paramétré qu'aucun agrégat n'a (programme l. 107). Les délais par étape s'y calculeront depuis l'historique, qui garde `openedAt` et `at` de chaque étape (section 4).
- **Rapports périodiques** : ils demandent une réaction « produire » pour un `job`, ou une partie `toImplement` (section 2).

**Renvoyé au chantier 8** : les gabarits versionnés pour les demandes en cours (décision 11, qui amende la décision 4 de l'analyse).

**Hors champ de ce document** :

- les réaffectations dans l'historique, qui viendront avec les actions sur plusieurs lignes (chantier 21, analyse l. 167) ;
- l'envoi par courriel, avec ou sans pièce jointe (chantier 17, décision 4 du programme) ;
- le QR code ;
- la signature à certificat ;
- les relances et l'escalade dans l'historique ;
- l'historique des modifications (`behaviors.history`) ;
- le renommage des transitions, circuits et étapes (chantier 8) ;
- un compteur par structure ;
- le thème au-delà des jetons minimaux (rang 11) ;
- `cibles/dotnet-react` ;
- toute modification des fichiers de modèle de `guichet-epreuve`.

## 14. Tests attendus

- **Schémas.** Un cas valide et un cas invalide par forme nouvelle dans `tests/valides/` et `tests/invalides/`, attendus dans `attendus.json` :
  - `documents` ;
  - `sequence` ;
  - `renderOnly` ;
  - `assign` et `produce` ;
  - `name` d'étape ;
  - rubrique `documents` ;
  - constat `document` du schéma des scénarios ;
  - `designSystem.logo` et `font` en URL refusés.
- **Validateur** (mutations de l'exemple de référence et de `epreuve-documents`, une anomalie par cas) :
  - `ressource-introuvable`, `ressource-orpheline`, `ressource-invalide` (XFA, chiffré, champ sans nom, noms en double, SVG, taille, octets de tête) ;
  - `champ-de-gabarit-inconnu`, champ libre, source incompatible ;
  - étape inconnue ou sans nom ; `etape-ambigue` (même nom de circuit dans deux workflows de l'entité) ;
  - registre des spécimens invalide (titulaire non unique) ;
  - `attachTo` qui n'est pas un `file` en lecture seule ;
  - `document-revele-membre`, dont un membre atteint par un chemin ;
  - `document-chemin-cloisonne` (chemin vers une entité cloisonnée dans un document produit par `produce`) ;
  - `specimen-lu-hors-rendu`, un cas par canal : `set`, `default`, attribut calculé, règle, filtre de droits, garde, `when`, `emit` et charge utile, réaction d'abonnement, modèle de notification, colonne et champ d'écran, source `value` d'un document, étape de scénario ;
  - `sequence` sur une clé, obligatoire ou écrite par un rôle ;
  - format invalide ;
  - `assign` d'un attribut sans `sequence` ;
  - `capacite-non-activee`.
- **Vecteurs de conformité**, rejoués par les deux moteurs (et par `dotnet-react` à sa reprise) :
  - `tests/vecteurs/numerotation.json` : rendu et relecture d'un format, période au passage de l'an et du mois dans un fuseau décalé, remplissage par des zéros et dépassement, compteur avancé par une ligne chargée ;
  - `tests/vecteurs/documents.json` : valeurs canoniques depuis un modèle, un enregistrement et un journal ; dernier tour ; transition rejouée ; spécimen absent ; mention « non définitif » ; mise en forme des dates, nombres, énumérations et relations ;
  - `tests/vecteurs/gabarits.json` : inventaire d'un gabarit fictif produit par `scripts/gabarits-d-essai.mjs` et versé dans `tests/vecteurs/fichiers/`, avec un caractère hors WinAnsi.
- **Moteur de référence** :
  - journal écrit dans la transaction et absent après un refus `422` ;
  - noms figés après un changement d'affichage de l'utilisateur ;
  - `closed cancelled` à la suppression ;
  - compteur restauré à l'annulation ;
  - document figé absent si la transition échoue ;
  - spécimen en `404` pour son déposant ;
  - rendu à la demande refusé quand le rôle qui cite le document ne voit pas l'enregistrement, même si un autre rôle le voit ;
  - suite d'un chemin vers une entité cloisonnée vide à la demande.
- **Renommage** : un document renommé, sur le modèle du genre `parametre` : clé, rubrique des rôles, `produce`, `signoffs.json`, constat de scénario et `realizedBy` suivent.
- **`spring-react`** :
  - migration 5 → 6 avec reconstitution, testée sur une base de version 5 ;
  - attributions concurrentes sans doublon ni trou (deux transactions) ;
  - `VecteursDocumentsTest` et `VecteursNumerotationTest` ;
  - refus de démarrer sur une ressource altérée ;
  - police par défaut, sans police du système.
- **Scénarios**, avec les constats `history` et `document` :
  - ajouts à `suivi-achats` et à `gestion-salles` (étape 1) ;
  - environ 15 scénarios dans `epreuve-documents`, dont un tenu à l'écart.
- **Familles de contrôles** `historique`, `documents` et `numerotation`, vérifiées par mutation (`tests/fabrication-documents.test.js`). Moteurs altérés :
  - nom résolu à la lecture ;
  - motif non copié ;
  - dernier tour ignoré ;
  - document produit hors transaction ;
  - spécimen servi à son déposant ;
  - rendu à la demande sans la rubrique ;
  - rendu à la demande permis par la rubrique d'un rôle et la lecture d'un autre ;
  - chemin vers une entité cloisonnée lu sans portée ;
  - compteur non avancé par le chargement ;
  - code de vérification qui ne se résout pas ;
  - numéro consommé par une validation à blanc ;
  - numéro réattribué à une nouvelle soumission.
- **Outillage** :
  - les 24 opérations, chacune avec un cas valide, ses refus et son résumé ;
  - dépôt sous verrou ;
  - publication d'un brouillon qui ajoute, remplace et retire une ressource ;
  - péremption d'une proposition par une ressource changée ;
  - comparateur de ressources ;
  - `projet_fichiers` sans octets et masquage d'une ressource tenue à l'écart ;
  - `approuverDocument` refusé à l'assistant ;
  - réserve « document approuvé sur un autre rendu » après un changement de libellé d'énumération.
- **Navigateur** :
  - panneau « Historique » et menu « Documents » du client (Playwright) ;
  - fiche document du studio dans le job « Studio dans un navigateur » ;
  - logo et police appliqués.
- **Non-régression** : les tests existants restent verts, et le banc du studio aussi.

## 15. Ce que le second document (reprise, chantier 3) reprendra

Ce document tranche, pour le 3 :

- **Ressources** : emplacement `modules/<m>/imports/`, formats CSV et xlsx, dépôt, empreinte, masquage à l'assistant (décision 15, section 9). Le 3 fixe la taille et la borne de décompression.
- **Bibliothèques** : CSV et xlsx faits maison en Node, commons-csv et POI en Java (POI dans la dernière version corrective au début du 3, après consultation des avis), vecteurs `tests/vecteurs/import.json` (décision 16).
- **Noyau** : la reprise est une notion du noyau, avec la capacité `import` (au besoin, `import/1`) (décisions 18 et 19).
- **Approbation** : `signoffs.json` sert aussi à approuver une correspondance d'import, si le 3 le retient.
- **Historique** : une entrée `source: "import"` dit qu'un enregistrement a été repris ; `_audit` n'est jamais falsifié.
- **Numérotation** : les numéros repris sont gardés et les compteurs avancés, par la règle déjà appliquée au chargement du jeu d'essai (section 5).
- **Vocabulaire** : « reprise » ne désigne que le 3 (section 2).

Restent au second document :

- le mode reprise et son bornage à un rôle, visible dans l'audit (programme l. 274) ;
- les contrôles par lot et l'essai à blanc d'un lot ;
- l'état écrit sans transition et le sort des circuits ;
- `upsert/1` (analyse, décision 18) ;
- le volume ;
- la famille `reprise` et sa ligne « Hors du champ ».

## 16. Points douteux

- **Image dans un bouton avec PDFBox.** L'essai a posé une image avec pdf-lib (`setImage`), pas avec PDFBox ; le marquage en lecture seule sans aplatissement n'a été essayé dans aucun des deux. Ce sera vérifié à l'étape 5, avant d'en dépendre ; si l'apparence diffère trop, il faudra aplatir l'image seule.
- **Avis de sécurité Maven** non interrogés (mandataire, à la rédaction comme à la relecture). Ceux qu'on connaît (PDFBox avant 2.0.24, poi-ooxml avant 5.4.0, commons-compress avant 1.26) ne touchent pas les versions retenues. La veille ajoutée à la CI le confirmera. POI 6.0.1 n'a que quatre jours (10 décembre 2026) : sa version sera reprise au début du chantier 3 (décision 16).
- **Premières dépendances d'exécution déclarées comme telles à la racine.** Ajv l'était déjà de fait (importé par `src/schemas.js` et `src/execution/api.js`:13, mais rangé en `devDependencies`) ; il change de rubrique à l'étape 4, et l'audit de la CI ne retire pas les dépendances de développement. Le chargement à la demande tient les bibliothèques PDF hors des projets sans document. Si un jour `@pdfme/pdf-lib` cesse d'être publié, le repli `@cantoo/pdf-lib` impose la police embarquée, déjà exigée.
- **Format produit par un gabarit `.docx`.** Il n'est dit nulle part (section 2). Si le pilote exige un PDF, LibreOffice entre dans l'image (plusieurs centaines de Mo) : c'est au troisième document de le trancher (décision 12), au vu du temps 2.
- **Rendu dans la transaction.** Quand `assign` et `produce` sont sur la même transition, le rendu tient une ligne de compteur verrouillée pendant quelques millisecondes. On le mesurera à l'étape 8 sur `epreuve-documents`. Si un gabarit lourd allonge ce temps, le modèle attribuera le numéro à une transition antérieure (la soumission, comme dans l'exemple de la section 5) : le verrou est alors relâché bien avant la production, et le document porte toujours son numéro. Placer `assign` après `produce` est exclu : le document figé ne porterait plus sa référence (décision 7).
- **Approbation sur le rendu de la référence.** L'aspect réel est celui de PDFBox, que l'analyste ne voit pas. Une capture du PDF de la cible jointe au bon serait possible plus tard.
- **Approbation à la fin d'un scénario.** Le studio doit rejouer un scénario dans la référence pour l'aperçu ; c'est ce que fait déjà la chaîne au rang 1, mais pas encore l'aperçu du studio. Le coût est à mesurer à l'étape 7 sur `epreuve-documents`.
- **`specimen-lu-hors-rendu`** suppose que toutes les citations d'un membre passent par des descripteurs connus. Une citation dans un texte libre (modèle de notification `{{…}}`) est repérée par le genre `modele` existant ; une citation que les descripteurs ignorent échapperait au refus, comme elle échappe aujourd'hui au renommage.
- **Lecture par un ancien approbateur** (constat 10 bis) : l'historique et le document figé l'étendent. Elle reste voulue jusqu'au chantier 23.
- **Conservation de l'historique** sans purge, avec les noms : elle relève du chantier 23 (analyse l. 170) ; le bon le dit (section 10).
- **Reconstitution des circuits** : elle ne sert que si une application est en service avant l'étape 2. Sinon, la migration ne trouve rien à reconstituer.
- **Numéro de version des tables** (6, 7, 8) : il suppose l'ordre de la section 12. Il glissera si les étapes s'intervertissent.
- **Refus d'un PDF à JavaScript ou à actions sans bibliothèque** (étape 3, relecture). La lecture de `src/ressources.js` parcourt le fichier en jetons, décode les noms (`#xx`), lit chaînes, commentaires et flux d'objets, refuse tout type d'action et tout flux qui cache un en-tête d'objet ; elle reste une lecture des octets, pas une interprétation du PDF. À l'étape 4, quand `@pdfme/pdf-lib` entre, elle sera doublée de l'énumération des objets qu'il fait (catalogue, annotations, champs, arbre des noms), et un désaccord entre les deux lectures rendra le gabarit illisible.

## Notes de réalisation

*Étape 1 réalisée le 14 décembre 2026 (historique dans la référence).*

**Ce qui est fait.**

- **`business-lifecycle` 2.3.0** (`examples/catalogue/business-lifecycle/`). Une étape d'approbation peut porter un `name` (même forme qu'un identifiant, `$defs/id`). Le validateur du type rend `etape-en-double` quand deux étapes d'un même circuit ont le même nom. Le noyau (`verifierEtapesAmbigues`, `src/validateur.js`) rend `etape-ambigue` sur `/approvals/<circuit>` quand deux fichiers déclarent le même circuit d'une même entité et que l'un d'eux nomme ses étapes. La résolution garde `name` (`src/resolution.js`).
- **Journal `_history`** (`src/execution/historique.js`). Il est écrit en ajout seul, sous la transaction du magasin, par `creer`, `supprimer` (`src/execution/moteur.js`), `franchir`, `approuver`, `avancer` et `fermerCircuits` (`src/execution/workflow.js`). Il n'est jamais écrit par `charger` (drapeau `chargementEnCours`). Les quatre sortes `created`, `transition`, `step` et `closed` ont les champs de la section 4. Les libellés et les valeurs sont figés à l'acte, et `by` vaut `{ login: null, label: "Système" }` pour le système. Ordres d'écriture :
  - au dernier accord : `step approved`, étapes passées, `transition`, `closed approved` ;
  - au refus : `transition` avec son motif, `step rejected` (pour les seules étapes où l'auteur du refus était attendu), `closed rejected` ;
  - à une autre transition qui sort de l'état du circuit : `transition`, `closed cancelled` ;
  - à la suppression : `closed cancelled`, `closedBy: "deleted"`.

  Une clôture fige le libellé de son circuit (`circuitLabel`), comme une entrée d'étape (décision 1).
- **Route** `GET /api/data/{module}/{Entité}/{id}/_history` (`src/execution/api.js`).
  - Elle suit la même règle de lecture que la fiche (`moteur.visible`, 404 sinon), et rend 404 pour une entité sans cycle de vie.
  - Les valeurs sont filtrées par le niveau de lecture et `hidden` ; une relation vers un enregistrement est rendue `{ id, _display }`, comme dans la fiche, même vers une cible supprimée depuis ; une plusieurs-plusieurs ne garde que ses cibles vivantes et visibles du lecteur.
  - Pagination `{ items, page, size, total }`, 50 par défaut, 200 au plus.
  - L'OpenAPI la décrit (`historique.<n>`, schéma `EntreeHistorique`, paramètre `tailleHistorique`).
  - `POST /api/essai/observer` accepte `history: true`, sans contrôle de droits, y compris pour une instance supprimée.
- **Constat `history`** (`schemas/scenarios.schema.json`, `src/execution/scenarios.js`, `src/validateur-execution.js`).
  - Il prend une liste exacte, ou `{ "last": [...] }` pour un suffixe.
  - `by` s'écrit par persona ou `{ "system": true }`.
  - Il est contrôlé au validateur : persona connu ; pour l'entité observée du module, un cycle de vie (`historique-sans-cycle-de-vie`), ses transitions, ses circuits, le nom d'une étape du circuit cité, les codes de son attribut d'état (`reference-inconnue`) et ses membres dans les valeurs.
  - Le renommage d'un membre et l'index « où est utilisé » lisent ses `values` (`src/references.js`, `src/utilisations.js`).
- **Contrat des cibles.** La propriété `historique: true` est déclarée par la référence ; sans elle, les constats `history` ne sont pas rejoués au rang 3 (`historiqueNonRejoue` du bilan) et le bon porte une réserve (`src/fabrication/chaine.js`). `jouerSur` suit le même contrat, et `npm run scenarios -- … --url … --sans-historique` fait de même à la main.
- **Client web.** Le panneau « Historique » (`clients/web/src/ecrans/Historique.tsx`, sous le panneau d'approbation) lit le journal à l'ouverture et le pagine par 50 ; le joueur des parcours sait constater `history` (`e2e/joueur.ts`).
- **Scénarios.**
  - `suivi-achats` (scénario `refus`) : une étape de lecture a été ajoutée après le second refus. Son historique a neuf entrées : les deux tours du visa avec le motif de chaque refus, et le Contrôle budgétaire passé par le système à la nouvelle soumission.
  - `gestion-salles` : le scénario `historique-d-une-validation` (accord en deux étapes, étape du directeur passée par le système, constat en suffixe puis complet) est nouveau, et `refus-du-chef-de-service` gagne un constat `history`. D'où 23 scénarios au lieu de 22.
- **Spécification** : `metamodele.md`, `schemas.md`, `validateur.md`, `modele-resolu.md`, `execution.md` (« Historique »), `contrat-api.md`, `scenarios.md`, `client-web.md`, `fabrication.md` et `cibles/spring-react.md`.

**Tests.**

- `tests/execution-historique.test.js` (17).
- Mutations `etape-en-double`, `etape-ambigue` et nom mal formé dans `tests/validateur.test.js`.
- Huit mutations du constat dans `tests/validateur-execution.test.js` (persona, transition, valeur, circuit, étape, état, étape nommée citée par son nom, entité sans cycle de vie).
- Contrat `historique` des cibles et réserve du bon : `tests/fabrication.test.js` (cible sans `historique`, chaîne et `jouerSur`).
- Valeurs d'un constat `history` dans « où est utilisé » : `tests/utilisations-mise-a-jour.test.js`.
- Cas de schéma valides (`tests/valides/scenarios/historique.json`, `tests/valides/workflow/etapes-nommees.json`) et invalides (quatre `historique-*` de scénario, `nom-d-etape-mal-forme`).
- Phrases et valeurs du panneau : `clients/web/src/ecrans/Historique.test.ts` (4).
- Signature du DOM de `gestion-salles` régénérée : un scénario de plus dans la vue Besoin, rien d'autre.

**`spring-react`.** La cible ne déclare pas `historique` : ses constats `history` sont laissés au rang 1 et le bon le dit en réserve. Ses modèles embarqués sont régénérés par les lignes `bin/resoudre.js` de `outils/modeles-de-test.sh`, car ils doivent rester identiques octet pour octet à la résolution (le `name` d'étape y passerait). Les OpenAPI par persona d'`EcartsDuContratTest` et `modele-parametres.mjs` ne sont pas régénérés : la route `_history` y entrera à l'étape 2, avec `defar_historique`. Ce gel est écrit dans l'en-tête de `outils/modeles-de-test.sh` (ne le relancer que par ses lignes `bin/resoudre.js`), dans `docs/cibles/spring-react.md` et dans `cibles/spring-react/AVANCEMENT.md`. La comparaison différentielle (`outils/comparer-reference.mjs`) classe l'écart de l'OpenAPI sous une raison `historique` (chemins `…/_history`, schéma `EntreeHistorique`, paramètre `tailleHistorique`), à retirer à l'étape 2 ; l'OpenAPI de la référence moins ces trois éléments égale les documents figés pour les cinq personas.

**Écarts de réalisation.**

- **Lien dans les valeurs de la route.** Une relation est rendue `{ id, _display }`, comme dans la fiche, sans `key`. Seul l'observateur des scénarios rend `{ id, key, _display }`, pour comparer par clé métier.
- **Pagination.** Elle part de la page 1, comme le reste de l'API. L'exemple de la section 4 montre `page: 0`.
- **Panneau.** La section 4 le fait paraître « quand le journal n'est pas vide », ce qu'on ne sait pas sans le lire. Le panneau paraît donc, replié, pour toute entité à cycle de vie dont l'enregistrement existe. Il est lu à l'ouverture et dit « Aucun acte consigné » quand l'enregistrement a été chargé avec ses données.
- **Étapes passées.** Une étape passée à l'ouverture du circuit (`when` faux, `onNoApprover: skip`, auto-approbation interdite) est écrite avec `by` Système et `openedAt` à l'instant du passage. Une étape encore attendue quand le circuit est clos par une autre transition ou une suppression ne reçoit pas d'entrée : seul le `closed cancelled` le dit.
- **`etape-ambigue`** est refusé dès qu'un des circuits homonymes d'une même entité nomme ses étapes, que l'entité ait un document ou non. Plus strict que la décision 3, qui ne le demande que pour l'entité d'un document, il n'aura pas à être étendu à l'étape 4, sauf pour exiger le nom d'une étape citée par un document. Nommer des étapes ne sert qu'à les désigner ; une désignation ambiguë n'a pas lieu d'être admise en attendant qu'un document la cite.
- **Projets d'exemple.** Ils ne nomment aucune étape et gardent `business-lifecycle` `^2.0`. Les nommer obligerait à relever la dépendance, et changerait des attendus de comparaison et de capacités sans rien vérifier de plus que les mutations.
- **Parcours du client.** Le joueur `e2e` compare la sorte et l'issue de chaque entrée dans le panneau, pas tous les champs. Le contenu complet est vérifié par l'exécuteur des scénarios.
- **À l'étape 2.** `spring-react` attend `defar_historique` et la route, la régénération de ses OpenAPI de test, la déclaration `historique: true`, et donc la fin de la réserve.

**Relecture de l'étape 1 (14 décembre 2026).** Quatorze remarques, toutes retenues après vérification (plusieurs se recoupent) :

- **Libellé du circuit d'une clôture.** `cloture` fige `circuitLabel` (décision 1) : une clôture n'a souvent aucune entrée d'étape du même tour (annulation, refus par qui n'était pas attendu, suppression, circuit sans étape décidée). Le tableau de la section 4 et son exemple, `execution.md`, `contrat-api.md` le disent ; l'OpenAPI et le schéma des scénarios l'admettaient déjà. Le panneau lit `circuitLabel` d'abord, les étapes du même tour à défaut (entrée reconstituée). L'ancien écart « `closed` sans `circuitLabel` » est retiré. À l'étape 2, `defar_historique.libelles` portera ce libellé.
- **Noms et libellés figés.** Le test change, après les actes, le nom des personnes (enregistrement de `rh-socle:Agent` lu par `nomDe`), les libellés de la transition, de l'état, du circuit et de l'étape. Il vérifie que la fiche montre le nouveau nom (`_audit`) et que le journal n'a pas changé ; une clôture écrite ensuite prend les libellés du moment. Le moteur altéré « nom résolu à la lecture » est désormais pris.
- **Valeurs filtrées et liens.** Nouveaux cas : un membre au niveau `none` pour le seul demandeur (omis pour lui, gardé pour le directeur) ; un lien `{ id, _display }` sur la route, identique à celui de la fiche, et `{ id, key, _display }` à l'observation ; un lien vers une cible supprimée depuis, servi comme par la fiche (`valeurServie` ne filtre plus `_deleted` pour une relation vers un enregistrement ; le filtre reste pour une plusieurs-plusieurs) ; une plusieurs-plusieurs dont une cible est invisible du lecteur (`epreuve-cloisonnement`, décision 9d).
- **Enregistrement chargé.** Cas sur `suivi-achats` : son jeu d'essai ouvre des circuits dont une étape est passée au chargement ; rien n'est consigné, au démarrage comme par un `given` qui charge une demande soumise sous le seuil.
- **Contrat `historique` des cibles.** Une cible sans `historique` joue les 23 scénarios de `gestion-salles` au rang 3, laisse ses 3 constats `history` et porte exactement la réserve attendue ; la référence n'en porte pas ; `jouerSur` suit le même contrat.
- **Ordre dans le contrat.** `contrat-api.md` donne l'ordre complet d'`execution.md` : création, accord intermédiaire, dernier accord avec étapes passées, refus limité aux étapes où l'auteur était attendu, autre transition, suppression.
- **Validateur du constat.** `circuit`, `step`, `from` et `to` sont contrôlés pour l'entité observée du module (`reference-inconnue`), et un constat sur une entité sans cycle de vie est refusé (`historique-sans-cycle-de-vie`, code nouveau) ; une mutation par cas, `validateur.md` complété.
- **`etape-ambigue`** : la règle est gardée et l'écart réécrit (ci-dessus), ainsi que `validateur.md`.
- **« Où est utilisé »** : un scénario qui ne cite un membre que dans les `values` d'un constat `history` figure dans ses utilisations.
- **`spring-react`** : raison `historique` de la comparaison, gel des OpenAPI et de `parametres/` écrit dans le script, la documentation de la cible et son `AVANCEMENT.md`.
- **Client** : entrée « Historique » dans `clients/web/AVANCEMENT.md`, avec ses comptes et sa limite (panneau non rejoué contre `spring-react` avant l'étape 2).

Les mutants de la relecture (nom résolu à la lecture, filtre `none` retiré, lien brut, garde du chargement retirée, contrat de cible ignoré dans `chaine.js` et `jouer.js`, valeurs `history` oubliées par l'index) et ceux de la correction (clôture sans libellé, filtre `_deleted` remis, plusieurs-plusieurs sans visibilité) échouent désormais chacun à au moins un test.

Vérifié après correction : `npm test` 3509 tests, 3506 réussis, 0 échec, 3 ignorés (CDN et navigateur non exigés) ; les six projets d'exemple valides et leurs scénarios (23, 45, 35, 11, 19 et 126) réussis ; client : Vitest 21 fichiers, 266 tests, Playwright 159 parcours ; job « Studio dans un navigateur » : 392 tests et banc à l'échelle 11 tests ; `spring-react` : `mvn install` (1375 + 2 tests, base comprise) et fabrication des cinq projets de la CI conformes avec réserves (rangs 3 et 4 entiers ; réserve « Historique » de 3 constats pour `gestion-salles`, 1 pour `suivi-achats`).

*Étape 2 réalisée le 14 décembre 2026 (historique dans `spring-react`).*

**Ce qui est fait.**

- **Table `defar_historique`**, version **6** des tables du système (`Schema.VERSION_SYSTEME`), créée pour toute application, jamais purgée, indexée sur `enregistrement`. Colonnes de la section 4, plus `etat_depart`, `etat_arrivee` et `etape_ouverte_le` (voir les écarts).
- **Écriture dans la transaction de l'acte** (`defar.socle.processus.Historique`) : `created` par `Ecriture.creer` après la validation ; `transition` par `MoteurDeWorkflow.franchir`, avant la fermeture des circuits ; `step` par `approuver` (valeurs exigées de la transition du circuit), par l'ouverture et l'avancée (étape passée au nom du système, `openedAt` à l'instant du passage) et par la fermeture ; `closed` par `fermerCircuits`, avec le libellé du circuit figé et `closedBy` (la transition, ou `deleted` au nom de qui supprime, `Ecriture.supprimer`). L'ordre est celui de la référence. Rien n'est écrit pendant un chargement : `Moteur.pendantUnChargement` enveloppe `Chargement.charger` (jeu d'essai, `given`) et l'installation des données de référence. Un acte refusé ou une validation à blanc annule la transaction, journal compris.
- **Route** `GET …/{id}/_history` (`Routeur`, avant `:relation`), règle de la fiche (`Lecture.visible`), valeurs filtrées et liens `{ id, _display }`, ordre des clés de la référence, pagination 50/200 ; `POST /api/essai/observer` avec `history: true`. **OpenAPI** égal à celui de la référence pour les cinq personas (`EcartsDuContratTest`, documents régénérés par `outils/modeles-de-test.sh`, relancé en entier ; `parametres/` aussi).
- **Migration 5 → 6** (`defar.socle.migrations.ReconstitutionDesCircuits`, appelée par `Migration.suivante` quand les tables de la base sont en version 5 ou moins), décision 13 : la table est créée, puis les circuits clos de `defar_approbation` sont reconstitués une fois, après les renommages, en une seule instruction SQL : une entrée `step` par étape décidée ou passée, dans l'ordre des étapes, et une entrée `closed`, `source` « reconstitue », noms lus dans `defar_utilisateur` au moment de la migration (login à défaut ; « Système » pour une étape passée), libellé du circuit, nom d'étape et transition de refus tirés du modèle migré, au même rang ; ni création, ni transition, ni valeur. « À SAVOIR » avec la requête qui compte les entrées reconstituées.
- **Renommages tracés** (ajouté à la relecture) : sur une base qui a déjà la table (version 6), la migration met à jour `entite` de `defar_historique` comme des autres tables `defar_*`, puis, pour chaque entité dont des membres sont renommés, les clés de `valeurs`, en une instruction par entité (`jsonb_each` et `jsonb_object_agg`, deux membres qui échangent leurs noms ne s'écrasent pas), sous la référence nouvelle de l'entité. Sans cela, `Historique.lire`, qui omet la valeur d'un membre inconnu, perdait sans bruit le motif d'un refus dont l'attribut avait été renommé.
- **Contrat de la cible** : `historique: true` (`cibles/spring-react/cible.js`). Les constats `history` sont rejoués au rang 3 ; la réserve « Historique » disparaît des bons. Son texte, pour une cible qui ne déclare pas `historique`, ne parle plus de l'étape 2. La raison `historique` de `outils/comparer-reference.mjs` est retirée, et le gel de `outils/modeles-de-test.sh` levé.
- **Famille de contrôles `historique`** (`src/fabrication/controles/historique.js`, après `transitions` dans le registre) : route servie comme la fiche pour chaque persona et deux enregistrements au plus par état ; chaque transition annoncée jouée une fois, ses valeurs exigées remplies (texte, date, ou premier enregistrement visible de la cible d'une relation) ; après l'acte, une entrée à son nom (la transition, ou sa décision d'étape), nom de l'enregistrement de l'utilisateur, `source` et `at`, valeurs exigées copiées ; valeurs servies limitées aux membres que montre la fiche du lecteur, liens `{ id, _display }` ; ancien approbateur qui lit, que sa décision ait laissé le circuit ouvert ou l'ait clos (dernier accord, refus ; corrigé à la relecture : le contrôle ne se jouait que pour un accord intermédiaire) ; nom figé après un renommage par `PATCH` (une fois par jeu, quand un persona peut écrire l'affichage de l'entité des utilisateurs).
- **Bon** : section « Historique des actes » (`src/fabrication/bon-historique.js`, rendue après « Cloisonnement par structure ») dès qu'une entité a un workflow, avec la ligne fixe : « L'historique garde les noms des personnes au moment de l'acte, sans purge ; sa conservation relève du chantier 23. » Les entités y sont nommées par leur libellé au singulier (un libellé d'entité est un objet `{ singular, plural }` : la première version écrivait « [object Object] », relevé à la reprise sur les bons fabriqués et corrigé).
- **Spécification** : `fabrication.md` (rang 3, famille, section du bon, contrat), `execution.md` et `contrat-api.md` (`source: "reconstitue"`), `cibles/spring-react.md` (« Processus », tables du système, essai), `cibles/spring-react/AVANCEMENT.md`, `clients/web/AVANCEMENT.md`.

**Tests ajoutés.**

- `api.HistoriqueTest` (8, base), `api.HistoriqueDuChargementTest` (1, base, ajouté à la reprise : sur `suivi-achats`, le jeu d'essai ouvre des circuits dont une étape est passée, et un `given` charge une demande soumise sous le seuil dont le contrôle budgétaire est passé ; rien n'est consigné ; le mutant « journal écrit pendant un chargement » survivait à `HistoriqueTest`, dont le jeu d'essai n'ouvre aucun circuit avec une étape passée) et `migrations.MigrationDeLHistoriqueTest` (3, base : base de version 5 avec un circuit approuvé, un rejeté, un annulé et un ouvert ; huit entrées reconstituées exactes ; rien à reconstituer sur une base déjà en version 6 ; ajouté à la relecture, un membre renommé par l'outillage renomme la clé de `valeurs`, et le journal servi par le moteur du modèle nouveau garde le motif sous le nom nouveau) ; attendus de `SchemaSqlTest`, `MigrationTest` et `MigrationDesParametresTest` complétés de la table nouvelle ; `MigrationTest` vérifie aussi, depuis la relecture, que le renommage d'une entité met à jour `entite` dans `defar_historique` (instruction et donnée), et compte l'instruction des clés de l'historique quand deux membres d'une entité sont renommés.
- `tests/fabrication-documents.test.js` (9) : la famille passe sur la référence saine (`gestion-salles`, `suivi-achats`, et `gestion-salles` dont le refus exige aussi la salle et dont le demandeur ne lit pas le commentaire) ; sept moteurs altérés la font échouer : nom résolu à la lecture, motif non copié, acte sans entrée, route sans la règle de la fiche, valeurs sans filtre ni mise en forme, ancien approbateur refusé, approbateur d'un circuit clos qui ne lit plus (ajouté à la relecture) ; section du bon et sa ligne.
- Listes de familles attendues de `tests/fabrication.test.js` et `tests/fabrication-primitives.test.js` complétées.

**Écarts.**

- **Trois colonnes de plus.** `etat_depart`, `etat_arrivee` et `etape_ouverte_le` gardent `from`, `to` et `openedAt`, que la liste de colonnes de la section 4 ne nommait pas mais que l'entrée sert.
- **Valeurs brutes.** `valeurs` garde les identifiants (un identifiant pour une relation vers un, une liste pour une plusieurs-plusieurs) ; le lien `{ id, _display }` se calcule à la lecture, comme la référence. L'ordre des clés de `values` suit `requires` (le `jsonb` ne le garde pas) : celui de la transition franchie pour une entrée `transition`, celui de la transition du circuit pour une entrée `step`, gardée à cette fin dans la colonne `transition` (jamais servie pour une étape), car un nom de circuit ne désigne pas une seule transition. Un membre renommé par l'outillage renomme sa clé à la migration (section 4).
- **Entrées reconstituées.** `closedBy` manque pour un circuit annulé : ni la transition qui l'a clos ni une suppression ne sont gardées dans `defar_approbation`. L'`openedAt` d'une étape sans `openedAt` gardé est déduit (ouverture du circuit en parallèle ; en séquence, la dernière décision d'une étape précédente, à défaut l'ouverture), et l'instant d'une étape passée qui en avait un est celui de la clôture. Les libellés du circuit, le nom des étapes et la transition de refus sont ceux du modèle migré, pas ceux du moment de l'acte. Les étapes déjà décidées d'un circuit encore ouvert n'ont pas d'entrée ; la remarque « À SAVOIR » le dit. Le contrat d'API et l'OpenAPI des deux moteurs admettent `source: "reconstitue"` ; le schéma des scénarios ne l'admet pas, car un scénario ne voit jamais d'entrée reconstituée.
- **Section du bon.** La ligne fixe est portée par une section « Historique des actes » à elle, et non par la section « Documents » de la section 10, qui n'existe pas encore : elle y passera à l'étape 7 (section « Documents » du bon) si cela se justifie.
- **Famille `historique`.** Les attendus « une entrée à son nom » ne portent que sur les transitions annoncées et jouables sans connaître les données (une valeur exigée d'une autre sorte qu'un texte, une date ou une relation laisse la transition de côté). Le contrôle des liens ne se joue que si une transition jouable exige une relation : aucun des cinq projets fabriqués en CI n'en a, il est couvert par le cas altéré de `gestion-salles` dans `tests/fabrication-documents.test.js`. Le contrôle du nom figé demande un persona qui écrit l'affichage de l'entité des utilisateurs : il se joue sur `suivi-achats` et `epreuve-cloisonnement`, pas sur `gestion-salles`, `conges` ni `epreuve-primitives` (le mutant « nom résolu à la lecture » est pris sur `suivi-achats`).
- **Panneau du client.** Il n'est pas rejoué contre `spring-react` par Playwright (les parcours tournent sur la référence) ; la forme servie est vérifiée par `HistoriqueTest`, l'OpenAPI et les constats `history` du rang 3.
- **Comparaison différentielle.** Elle ne demande pas encore `…/_history` (le journal est comparé par les constats `history` du rang 3 et par la famille `historique`) ; elle compare l'OpenAPI, où la route paraît désormais des deux côtés.
- **Mutants Java.** Six moteurs altérés ont été joués contre `HistoriqueTest`, `HistoriqueDuChargementTest`, `MigrationDeLHistoriqueTest` et `MigrationTest` : journal écrit pendant un chargement, lecture sans la règle de la fiche, entrées reconstituées marquées `engine`, et, à la relecture, approbateur d'un circuit clos qui ne lit plus (`Approbations.estApprobateur` limité aux circuits ouverts), clés de `valeurs` non renommées, `defar_historique` oubliée par la mise à jour de `entite` ; chacun fait échouer au moins un test. L'ordre des clés d'une entrée `step` dont le circuit est partagé par deux transitions n'a pas de test : aucun modèle de test n'a de circuit partagé ; le correctif lit la transition gardée dans la ligne au lieu de la chercher par le nom du circuit. L'écriture hors de la transaction de l'acte n'a pas de mutant simple : elle est couverte par le cas « acte refusé et validation à blanc sans écriture ».

Reprise après le redémarrage du conteneur (15 décembre 2026). Le travail de la première session était commité (`afc480a`) ; il a été relu, vérifié de nouveau et complété du libellé des entités dans le bon, de `HistoriqueDuChargementTest` et de la comparaison différentielle.

Vérifié : `npm test` 3518 tests, 3515 réussis, 0 échec, 3 ignorés (CDN et navigateur non exigés) ; les six projets d'exemple valides (0 erreur, 0 avertissement) et leurs scénarios (23, 45, 35, 11, 19 et 126) réussis ; `spring-react` : modèles de test régénérés par `outils/modeles-de-test.sh` sans aucun écart, `mvn install` (1386 + 2 tests, 0 échec, base comprise) ; fabrication des cinq projets de la CI conformes avec réserves (5, 4, 29, 5 et 4 réserves), rangs 0 à 5 réussis, rang 3 entier (23, 45, 35, 11 et 19 scénarios), rang 4 entier (645, 1486, 1102, 177 et 2275 contrôles, dont 52, 74, 54, 12 et 126 de la famille `historique`), plus aucune réserve « Historique » ; comparaison différentielle (`outils/comparer-avec-reference.sh`) sans écart non expliqué sur `gestion-salles` (5533 requêtes), `suivi-achats` (13814) et `conges` (7720) ; migrations de bout en bout (`outils/renommages-bout-en-bout.mjs`, job « migrations » de la CI) réussies, 31 contrôles. Job « Studio dans un navigateur » non rejoué : ni le studio ni le client n'ont changé à cette étape.

Relecture de l'étape 2 (15 décembre 2026), sept remarques, toutes retenues (deux d'entre elles relevaient le même guillemet manquant) :

- **Clés de `valeurs` après un renommage de membre** (importante) : corrigé dans `Migration.Renommage` (une instruction par entité dont des membres sont renommés, après la mise à jour de `entite`, sous la référence nouvelle ; sans l'opérateur `?` du `jsonb`), section 4 complétée ; cas ajouté à `MigrationDeLHistoriqueTest`, qui lit le journal par le moteur du modèle nouveau (`GET …/_history` et l'observation de l'essai rendent `motif`).
- **Contrôle « ancien approbateur »** (important) : il se joue désormais dès qu'une entrée `step` nouvelle est à son nom, y compris quand la décision a franchi la transition (dernier accord, refus). Contrôles « lit encore » sur la référence : 2, 5, 2, 0 et 0 (au lieu de 1, 0, 1, 0, 0). Mutant ajouté (approbateur d'un circuit clos qui ne lit plus) : la famille échoue sur `gestion-salles` (moussa) et `conges` (ibrahima), elle passait sans échec avant la correction (contre-épreuve faite) ; il passe sur `suivi-achats`, où ces approbateurs lisent encore la demande malgré l'altération. `HistoriqueTest` fait décider aussi le dernier accord et vérifie la lecture, circuit clos ; le mutant Java correspondant (`Approbations.estApprobateur` limité aux circuits ouverts) le fait échouer.
- **Ordre des valeurs d'une entrée `step`** : la transition du circuit est gardée dans la colonne `transition` et `ordonner` la lit ; la recherche par le nom du circuit ne sert plus qu'aux lignes sans transition. Sans test propre (voir « Mutants Java »).
- **`entite` de `defar_historique` sans test** : `MigrationTest` vérifie l'instruction et la donnée.
- **Guillemet de la ligne fixe du bon**, **renvois d'étape** (section « Documents » à l'étape 7 ; familles `documents` et `numerotation` aux étapes 5 et 8 dans l'en-tête du test) : corrigés.

Vérifié après la relecture : `npm test` 3519 tests, 3516 réussis, 0 échec, 3 ignorés ; les six projets d'exemple valides (0 erreur, 0 avertissement) et leurs scénarios (23, 45, 35, 11, 19 et 126) réussis ; `spring-react` : `mvn install` (1387 + 2 tests, 0 échec, base comprise) ; fabrication des cinq projets de la CI conformes avec réserves (5, 4, 29, 5 et 4 réserves), rangs 0 à 5 réussis, rang 3 entier (23, 45, 35, 11 et 19 scénarios), rang 4 entier (646, 1491, 1103, 177 et 2275 contrôles, dont 53, 79, 55, 12 et 126 de la famille `historique`), aucune réserve « Historique » ; migrations de bout en bout (`outils/renommages-bout-en-bout.mjs`) réussies, 31 contrôles. Comparaison différentielle et job « Studio dans un navigateur » non rejoués : la première ne demande pas `…/_history`, et ni le studio ni le client n'ont changé.

*Étape 3 réalisée le 15 décembre 2026 (ressources).*

**Ce qui est fait.**

- **Sortes et contrôles** (`src/ressources.js`). Table fermée des cinq sortes de la section 9 (emplacement, formats, taille), `cheminDeRessourceValide` et `sorteDeRessource`, reconnaissance du format par les octets de tête (PDF, PNG, JPEG, TTF, OTF, xlsx, CSV comme texte UTF-8 ; SVG reconnu pour être refusé), contrôle d'une ressource à son emplacement (`controlerRessource`) ou d'octets pour une sorte (`controlerPourSorte`) : taille, format, extension, PDF sans JavaScript ni actions, gabarit ni chiffré ni XFA. Extraction sans octets (format, dimensions d'une image, famille d'une police, lignes d'un CSV, taille) et sa phrase (`decrireExtraction`).
- **Espace, empreintes, transaction.** Table `ressources` de l'espace (`rel → { octets, empreinte, type, format, taille }`), `cheminDeProjetValide` refuse désormais les emplacements de ressources, `clonerEspace` partage les tampons, `ecrireEspace` écrit et supprime les ressources sous le verrou commun, `fichiersRetires` les compte ; `empreintesFichiers` les compte sous `ressource:<sha256>` (péremption, base du brouillon, écart hors étapes, caches de l'aperçu et de la vérification, empreinte de l'espace d'une proposition) ; `tx.lireOctets` et `lireOctets` (`src/ecriture.js`) ; `projet.ressources` lu par le chargeur (`src/projet.js`), `templates/` et `imports/` exclus des annexes JSON.
- **Dépôts** (`src/depots.js`) : `.defar/depots/<empreinte>` écrit sous le verrou par `deposer`, `placerDepot` pour une opération future (la racine du projet, `dossierProjet`, lui est obligatoire), `depotsCitesDans` et `retirerDepotsNonCites` appelé à la publication du brouillon ; route `POST /api/ressources` du studio (multipart, corps borné à 5 Mio plus 64 Kio, la plus grande taille des sortes, 413 au-delà ; taille de la sorte contrôlée ensuite, 422 `depot-refuse` ; 415 ; 422 codés) et commande `npm run deposer -- <projet> <fichier> --comme <sorte> [<nom>] [--module <m>]` (`bin/deposer.js`, `defar-deposer`).
- **Publication du brouillon** (`src/assistant/brouillon.js`) : ressources ajoutées, remplacées et retirées recopiées dans le projet ; dépôts non cités retirés.
- **Comparateur** (`comparerRessources` de `src/comparaison.js`, appelé par `comparer`) : bloc `ressources`, « Dépôt », « Retrait », « Remplacement » depuis l'extraction, empreintes dans `details` ; sorte « Fichier » de l'interface du studio.
- **Validateur** (`src/validateur-ressources.js`) : `ressource-invalide`, `ressource-orpheline` (avertissement, message par sorte) et `ressource-introuvable` ; fichiers d'essai contrôlés dans les lignes `sample` de `data/*.json` et les `data` de `trial.json` (`valeur-invalide` : forme, emplacement, `accept`, `maxSize`, PDF pour une `image`, citation interdite dans `seed`, `given` et les données d'un module du catalogue).
- **Résolution et transport.** `resoudreProjet` rend `{ modele, essai, ressources }` ; une citation devient `{ resource: <empreinte>, name, mediaType }` dans `essai.json` ; `npm run resoudre -- --sortie` et la cible de référence écrivent `ressources/<empreinte>.<extension>` (`ecrireRessourcesDuTransport`, sans les fichiers d'essai avec `--sans-essai`), `lireRessourcesDuTransport` relit et vérifie. Le moteur de référence reçoit la `Map` (`creerMoteur(modele, { essai, ressources })`, passée par la chaîne, le joueur, les scénarios de l'assistant, l'aperçu, le besoin et le démarrage de l'essai) et dépose un fichier d'essai cité dans `_files` sous l'identifiant `identifiantDe("fichier-d-essai:<empreinte>:<nom>")`, une fois par fichier et par nom.
- **`spring-react`.** `cible.js` copie les ressources sous `src/main/resources/defar/ressources/` (fichiers d'essai avec `--essai` seulement) ; `defar.socle.modele.Ressources` vérifie nom et empreinte de chacune au démarrage (bean de `SocleAutoConfiguration`, lecture `classpath*:defar/ressources/*`) et refuse de démarrer sinon ; `JeuDEssai.charger(flux, ressources)` refuse un jeu d'essai qui cite un fichier absent ; `Chargement` dépose le fichier cité dans `defar_fichier` sous l'identifiant de la référence (`Identifiants.deTexte`). Tests : `FichiersDEssaiTest` (4, dont 1 en base).
- **Corrections demandées** : `src/fabrication/chaine.js`:43 (« Migration des données d'une version antérieure de l'application (chantier 8). ») et `docs/fabrication.md`:135, qui confondaient la reprise de données (chantier 3) avec la migration (chantier 8).
- **Spécification** : `metamodele.md` (« Ressources », arborescence), `validateur.md` (« Ressources »), `edition.md` (« Ressources »), `modele-resolu.md` (« Ressources », production), `scenarios.md` (fichiers d'essai), `cibles/spring-react.md`, description de `data.schema.json`.

**Tests.** `tests/ressources.test.js` (31 à la réalisation, 50 après la relecture) : contrôles et extraction par sorte ; espace, empreintes et transaction ; dépôts, commande et route du studio (multipart, SVG refusé en 422, réponse sans octets) ; publication du brouillon (ajout, remplacement, retrait, dépôts) ; comparateur ; codes du validateur et cas des fichiers d'essai ; résolution, transport, relecture altérée refusée, chargement par la référence et identifiant déduit. Fichiers fictifs générés par `tests/ressources-fictives.js`. Côté Java, `FichiersDEssaiTest` épingle l'identifiant calculé par la référence pour la même empreinte et le même nom.

**Écarts.**

- **La commande et la route ne font que déposer.** La conception (section 9) dit que `npm run deposer` « fait de même » qu'une opération typée ; les opérations qui placent un dépôt (`deposerGabarit` et les autres) sont de l'étape 7. La commande écrit donc seulement `.defar/depots/<empreinte>` et dit où la ressource ira ; `placerDepot` est prêt pour ces opérations.
- **Chemin d'un fichier d'essai dans `trial.json`** : depuis la racine du projet (`modules/<m>/data/files/x`), faute de module implicite ; dans `data/*.json`, relatif au module (`data/files/x`), comme le dit la section 9.
- **Citations refusées** (prudence) : `seed` (une donnée de référence irait en production), `given` d'un scénario (la conception ne le prévoit pas, et le transport n'y passerait pas) et les données d'un module du catalogue (un fichier hors du projet n'est pas lu).
- **Forme résolue** `{ resource, name, mediaType }` et identifiant déduit `fichier-d-essai:<empreinte>:<nom>` : la conception ne les fixait pas ; ils rendent le chargement identique sur les deux moteurs (vérifié sur une copie de `gestion-salles` fabriquée sur `spring-react` : même identifiant de fichier servi par les deux, mêmes octets). Un fichier cité plusieurs fois sous le même nom n'est déposé qu'une fois.
- **`essaiSeulement`** marque, dans la `Map`, une ressource que seul le jeu d'essai cite : sans jeu d'essai, elle ne voyage pas.
- **Gabarits, logos et polices** n'ont encore aucun citant : à cette étape ils sont tous `ressource-orpheline` (avertissement). Les contrôles qui lisent l'intérieur d'un gabarit (inventaire, champ sans nom, noms en double) et l'inventaire dans le comparateur viennent avec les documents (étape 4).
- **Assistant** : `projet_fichiers` et le masquage des ressources citées par un seul scénario tenu à l'écart sont laissés à l'étape 7 (opérations des ressources et assistant), où une ressource devient citable par une opération.
- **Péremption par une ressource** : couverte au niveau des empreintes (`empreintesFichiers`, `fichiersChanges`, `empreinteEspace`) ; aucune opération n'écrit encore de ressource, le rejeu d'une proposition qui en remplace une sera testé avec elles (étape 7).
- **Aucun projet d'exemple ne cite de fichier d'essai** : les attendus de comparaison, les modèles de test de `spring-react` et les signatures du DOM restent inchangés. L'aller-retour complet est éprouvé par les tests et par une copie de `gestion-salles` fabriquée à la main.

Vérifié : `npm test` 3550 tests, 3547 réussis, 0 échec, 3 ignorés (CDN et navigateur non exigés) ; les six projets d'exemple valides (0 erreur, 0 avertissement) et leurs scénarios (23, 45, 35, 11, 19 et 126) réussis ; job « Studio dans un navigateur » (route du studio et interface touchées) : 392 tests et banc à l'échelle 11 tests, tous réussis ; `spring-react` : `mvn install` (1391 + 2 tests, 0 échec, 0 ignoré, base comprise) ; fabrication des cinq projets de la CI conformes avec réserves (5, 4, 29, 5 et 4 réserves), rang 3 entier (23, 45, 35, 11 et 19 scénarios), rang 4 entier (646, 1491, 1103, 177 et 2275 contrôles) ; une copie de `gestion-salles` dont une salle cite une photo d'essai, fabriquée sur `spring-react` : conforme avec réserves (5), 23 scénarios sur 23 au rang 3, la ressource vérifiée au démarrage, le fichier servi avec les mêmes octets et le même identifiant que par la référence.

Relecture de l'étape 3 (15 décembre 2026), treize remarques, dont quatre relevées deux fois ; toutes retenues :

- **Refus d'un PDF à JavaScript ou à actions contourné** (importante, relevée deux fois) : noms échappés (`/Open#41ction`, `/Encr#79pt`, `/X#46A`), faux début de flux (« stream » dans une chaîne), flux d'objets codé en `/ASCIIHexDecode`, actions `URI`, `Named`, `ResetForm`… La lecture de `src/ressources.js` est réécrite. Elle parcourt le fichier en jetons (chaînes à parenthèses imbriquées et échappements, chaînes hexadécimales, commentaires, dictionnaires) : un « stream » ne commence un flux que s'il suit la fermeture d'un dictionnaire de premier niveau, borné par sa longueur directe quand « endstream » la suit, sinon par le premier « endstream ». Tout le fichier hors du contenu des flux est lu, chaînes et commentaires compris, avec les noms décodés de leurs `#xx` (`decoderNomsPdf`), ainsi que les flux d'objets décompressés. Un flux d'objets codé autrement que par `/FlateDecode` seul (ni filtre en chaîne ni `/DecodeParms`) rend le PDF illisible. Un flux dont le contenu porte un en-tête d'objet (`5 0 obj`) le rend aussi illisible : un lecteur pourrait l'atteindre par la table des renvois, avec une longueur qui avale des objets. Tout dictionnaire d'action `/S /<type>` des vingt types de la norme est refusé, liens `URI` et `GoTo` compris, puisque la section 9 dit « des actions ». Écart à la correction proposée : les noms longs ne sont pas cherchés dans le contenu des flux de page, où un `/JavaScript` dessiné en texte reste admis (le test existant le garde). La lecture en jetons ôte au faux flux le moyen de cacher un dictionnaire, et l'en-tête d'objet couvre le flux trop long. Essayé sur les vingt PDF fictifs produits par pdf-lib, PDFBox, openhtmltopdf et Chromium pendant la conception : aucun refus. Point douteux ajouté en section 16 : à l'étape 4, la lecture sera doublée par l'énumération de `@pdfme/pdf-lib`.
- **Renvois « étape 9 »** pour le logo et la police (relevée deux fois) : « étape 6 » dans `metamodele.md`, `modele-resolu.md` et `validateur.md`.
- **Corps de la route borné par la plus grande sorte** (relevée deux fois) : la documentation est corrigée, pas le code (`edition.md` et la note ci-dessus). Le corps est borné à 5 Mio plus 64 Kio (413), puis la taille de la sorte est contrôlée (422 `depot-refuse`). Le test de la route a désormais un logo de 600 Kio en 422 et un corps de plus de 5 Mio et 64 Kio en 413. La liste des refus d'`ErreurDepot` est corrigée : `depot-refuse`, `emplacement-non-admis`, `depot-introuvable` ; `module-inconnu` est celui de la route.
- **Nom caché** (relevée deux fois) : le comportement est gardé (ignoré, comme les JSON cachés) ; le commentaire d'en-tête de `src/ressources.js` et `metamodele.md` le disent. Une citation `data/files/.cache.png` donne désormais `valeur-invalide` (« un fichier d'essai porte un nom visible ») au lieu de `ressource-introuvable`.
- **Module non déclaré** : une ressource rangée sous `modules/<m>/` alors que `<m>` n'est pas un module local de `app.json` est `ressource-invalide` ; `trial.json` ne peut pas citer `modules/<m>/data/files/…` (`valeur-invalide`).
- **`placerDepot`** : `dossierProjet` est obligatoire (`ErreurDepot` sinon), et le test de la publication vérifie qu'un dépôt cherché dans la copie de travail du brouillon est introuvable.
- **`outils/modele-parametres.mjs`** passe les ressources au moteur et les écrit sous `ressources/` (aucune aujourd'hui ; ses sorties sont restées identiques aux modèles de test).
- **Règles sans test** : ajoutés `accept` (JPEG pour un attribut qui n'admet que PNG), `maxSize` (`1KB` et un PNG de 2 Kio), citation dans `given`, citation dans les données d'un module du catalogue (copie du catalogue), flux d'objets compressé qui porte `/OpenAction`, fichier d'essai dans une ligne de composition (copie de `suivi-achats`, attribut `devis` de `LigneDemande`, résolu et chargé dans `_files`), même fichier cité par deux salles (un seul dépôt, même identifiant). Seize mutants joués sur une copie du dépôt, dont les sept de la remarque et ceux des corrections (décodage `#xx`, en-tête d'objet, types d'action, garde du faux flux, chaînes non lues, module non déclaré, nom caché, `dossierProjet` par défaut) : tous font échouer `tests/ressources.test.js`. Celui de la garde du faux flux survivait d'abord, d'où le cas « mot-clé stream à l'intérieur d'un dictionnaire ».
- **`execution.md`** : puce « fichier d'essai » dans « Chargement des données » et table `_files` dans le stockage.
- **Refus de démarrer sans test de contexte** : `SocleAutoConfigurationTest.uneRessourceAltereeEmpecheLeDemarrage` démarre un contexte par `ApplicationContextRunner` sur un `URLClassLoader` qui porte `defar/modele.json` et une ressource altérée. Il attend `ErreurModele` « altérée », puis un démarrage avec une ressource vérifiée. Le test a montré que le bean lisait par le chargeur de sa classe, et non par celui du contexte : il lit désormais par `ResourcePatternUtils.getResourcePatternResolver(chargeur)` sur le `ResourceLoader` du contexte (même chargeur dans une application empaquetée). L'ancienne lecture fait échouer le test (contre-épreuve faite).

Vérifié après la relecture : `npm test` 3569 tests, 3566 réussis, 0 échec, 3 ignorés (CDN et navigateur non exigés), dont `tests/ressources.test.js` 50 ; les six projets d'exemple valides (0 erreur, 0 avertissement) et leurs scénarios (23, 45, 35, 11, 19 et 126) réussis ; `spring-react` : `mvn install`, base comprise (1392 + 2 tests, 0 échec, 0 ignoré) ; fabrication des cinq projets de la CI conformes avec réserves (5, 4, 29, 5 et 4 réserves), rangs 0 à 5 réussis, rang 3 entier (23, 45, 35, 11 et 19 scénarios), rang 4 entier (646, 1491, 1103, 177 et 2275 contrôles) ; sorties de `outils/modele-parametres.mjs` identiques aux modèles de test. Job « Studio dans un navigateur » non rejoué : ni le studio ni le client n'ont changé (le test de la route est dans `npm test`).

*Étape 4 réalisée le 15 décembre 2026 (document dans la référence).*

**Ce qui est fait.**

- **Schémas** : `schemas/documents.schema.json` (cinq sources exclusives, `blank`, `specimens`, gabarit sous `templates/`), rubrique `documents` d'un rôle, `renderOnly` d'un attribut `image`, action `produce` de `business-lifecycle` 2.4.0 (avec ses descripteurs de références), constat `document` des scénarios, `documents` dans `activations`, `documents/1` dans les capacités d'exécution, `module:documents.<nom>` dans `realizedBy`. Cas valides et invalides (`tests/valides/documents/`, `tests/invalides/documents/` et les cas des rôles, du domaine, du workflow et des scénarios).
- **Couche PDF** (`src/pdf/`) : `@pdfme/pdf-lib` 6.2.8 et `fontkit` 3.0.0, épinglés ; Ajv, `ajv-formats` et `ajv-i18n` passent dans `dependencies` ; `npm audit --audit-level=high` en CI (job « fabrique »). Inventaire d'un gabarit, remplissage, mention « Document non définitif » sur chaque page, valeurs jointes `valeurs.json`, police DejaVu Sans embarquée en sous-ensemble ; dates et aléa fixés par les valeurs, ce qui rend le rendu de la référence reproductible. Le moteur et le validateur étant synchrones, la bibliothèque tourne dans un travailleur attendu par `Atomics.wait` (`pont.js`).
- **Validateur** (`src/validateur-documents.js`, `validateur.md`, « Documents ») : inventaire (dans `ressource-invalide`), `champ-de-gabarit-inconnu`, `-double`, `-libre` (avertissement), `source-incompatible`, `registre-de-specimens-invalide`, `etape-ambigue` étendu, `document-attache-invalide`, `document-chemin-cloisonne`, `document-revele-membre` (avertissement), `specimen-lu-hors-rendu` (par l'index « où est utilisé »), `capacite-non-activee` ; constat `document` (référence, persona, `resolves`).
- **Référence** (`src/execution/documents.js`) : valeurs canoniques `defar-document-valeurs/1`, rendu à la demande (rôle qui cite le document **et** voit l'enregistrement ; `404`, `403`, `_allowed.documents`), action `produce` dans la transaction (marque `produced`, code de vérification, échec de rendu en `422` sans rien écrire), route de vérification, spécimens jamais servis, refus au démarrage d'un `renderOnly` ou d'un `produce` sans `documents/1`, `documents` des entités dans `/api/meta/app`, OpenAPI, observation `document` de `POST /api/essai/observer`.
- **Capacité** `documents` (noyau, au besoin, requiert `files`) et `documents/1` ; rubrique `documents` du modèle résolu, gabarit voyageant par son empreinte avec son inventaire.
- **Références** (section 9, sauf `assign`) : genres `document`, `cle-document`, `membre-qualifie`, `etape` (index seulement), `transition` étendu aux documents ; `REFERENCES_NOYAU` et l'index « où est utilisé » les lisent.
- **Vecteurs** : `tests/vecteurs/documents.json` (18 cas : textes, NFC, booléens, dates, nombres, instants, énumérations, relations, images, étapes et dernier tour, transitions, signatures, statut et code) et `gabarits.json` (inventaire d'un gabarit fictif), sur un modèle minimal (`tests/vecteurs/modele-documents.js`) que `spring-react` rejouera à l'étape 5.
- **Projet d'épreuve** `examples/epreuve-documents/` (fictif : sortie de matériel d'un magasin), 15 scénarios dont un tenu à l'écart, fabriqué en CI sur la cible `reference`.
- **Client web** : menu « Documents » de la page d'un enregistrement (`clients/web/src/ecrans/Documents.tsx`), test unitaire et essai Playwright `e2e/documents.spec.ts`.
- **Spécification** : `metamodele.md` (« Documents d'un enregistrement »), `schemas.md`, `validateur.md`, `modele-resolu.md`, `execution.md`, `contrat-api.md`, `scenarios.md`, `client-web.md`, et `edition.md` pour les genres de références.

**Tests.** `tests/validateur-documents.test.js` (21, par mutation de `epreuve-documents`), `tests/execution-documents.test.js` (7), `tests/vecteurs-documents.test.js` (21), `tests/references-documents.test.js` (3), `tests/epreuve-documents.test.js` (4), cas de schémas ; mises à jour des tests de capacités, des signatures du DOM du studio (ligne « Documents » de la table des capacités) et des modèles embarqués par `spring-react` (version 2.4.0 de `business-lifecycle` seulement).

**Écarts.**

- **Code de vérification** tiré de l'identifiant du fichier et de l'empreinte des valeurs canoniques sans code, et non de l'empreinte du PDF : le code est écrit dans le PDF, qui ne peut donc pas en dépendre ; l'empreinte du PDF reste dans la marque `produced` et dans la réponse de la vérification.
- **Fichier produit** : nom `<nom>.pdf`, déposant `null` (le système). **Échec de rendu** : `422` de forme `validation`, une erreur `{ path, code: "document" }`, plutôt qu'un code de refus propre.
- **`_allowed.documents`** et `documents` des entités de `/api/meta/app` ne paraissent que sur une entité qui a des documents ; la propriété `documents` du schéma OpenAPI `Permissions`, comme la route de vérification, n'est décrite que si une entité servie a des documents (un modèle sans document garde le document OpenAPI que `spring-react` reproduit) ; un spécimen est décrit par `FichierRenduSeul`, sans identifiant.
- **Constat `document`** : un `by` d'étape ou de transition s'écrit `{ persona }` et se compare au nom servi par `/api/meta/session` ; une signature compare le login.
- **Spécimen** : il se dépose par l'API (`POST /api/files`) ; un écran ne peut pas le lier (`specimen-lu-hors-rendu`), ce qui laisse la décision 8 sans moyen dans le client générique : **point à trancher par Ismaël avant l'étape 7** (voir la relecture ci-dessous). Le schéma d'une contrainte unique exige deux champs : un registre `manyToOne` « couvert par une contrainte unique sur cette seule relation » n'est donc pas exprimable aujourd'hui, seul `oneToOne` sert en pratique.
- **Client** : l'essai de bout en bout ne vérifie pas le nom proposé au téléchargement : Chromium sans écran l'ignore après une requête asynchrone (« download »). À surveiller : un navigateur réel peut faire de même.
- **Renommer un document** : les descripteurs sont en place et testés par `renommerDansEspace` ; l'opération `renommer` de cette sorte est de l'étape 7.
- **CI** : `epreuve-documents` est fabriqué sur `reference` seulement ; `spring-react` ne déclare pas `documents/1` avant l'étape 5.

Vérifié : `npm test` 3648 tests, 3645 réussis, 0 échec, 3 ignorés (CDN et navigateur non exigés) ; `npm audit --audit-level=high` : aucune vulnérabilité ; les six projets d'exemple valides (0 erreur, 0 avertissement) et leurs scénarios (23, 45, 35, 11, 19 et 126) réussis, ainsi que `epreuve-documents` (valide, 15 scénarios sur 15) ; fabrication de `epreuve-documents` sur `reference` : rangs 0 à 5, 15 scénarios aux rangs 1 et 3, 397 contrôles sur 397, conforme avec réserves (3) ; job « Studio dans un navigateur » : 392 tests et banc à l'échelle 11 tests, tous réussis ; client web : `vitest` 269 tests et Playwright 160 essais réussis (dont `documents.spec.ts`) ; `spring-react` : `mvn install`, base comprise (1392 + 2 tests, 0 échec), fabrication des cinq projets de la CI conforme avec réserves (5, 4, 29, 5 et 4), comme à l'étape 3.

**Relecture de l'étape 4 (15 décembre 2026).** Dix-neuf remarques, toutes retenues après vérification ; aucune n'est écartée.

- **Spécimen remplacé, puis relu par son déposant.** La garde ne regardait que l'attache en cours. Dès qu'un fichier devient la valeur d'un attribut `renderOnly` (écriture ou chargement, dans `convertir` de `src/execution/moteur.js`, donc dans la transaction), sa ligne de `_files` reçoit la marque `specimen`, qui ne s'enlève jamais. `lireFichier` teste cette marque avant toute autre règle, et `convertir` refuse (« fichier inconnu », `422` `format`) un fichier marqué pour un attribut ordinaire. `estUnSpecimen` est retiré. **Pour l'étape 5** : la même marque en colonne de `defar_fichier`, posée à l'écriture et au chargement.
- **Chemin qui finit sur une relation vers plusieurs.** `suivreChemin` le refuse désormais (`reference-inconnue`, « mène à plusieurs enregistrements »), au bout comme au milieu ; par prudence, `valeurAuChemin` n'y lit rien.
- **`document-revele-membre` au-delà d'une relation.** Pour un membre atteint par le chemin, l'avertissement suit la règle de `suiteIllisible` : un des rôles tenus avec le rôle (mêmes rôles applicatifs ; pour une entité d'un autre module, les rôles de ce module) doit lire le membre ; sans aucun droit sur l'entité, seuls une relation et l'attribut d'affichage se lisent. Sur l'entité du document, la règle reste celle du rôle lui-même (`none` explicite).
- **Valeurs canoniques mises en forme selon le type.** `formater` prend l'option `selonLeType`, que seul le document passe : un attribut texte qui ressemble à une date ou à un instant reste tel quel, seuls `date` et `datetime` sont mis en forme comme tels. Un vecteur de plus (`tests/vecteurs/documents.json`, 19 vecteurs), que `spring-react` rejouera à l'étape 5.
- **`attachTo`.** `document-attache-invalide` refuse aussi un `accept` sans `application/pdf` et tout `maxSize` : le PDF produit est attaché sans passer par le dépôt, et sa taille n'est pas bornée par le modèle (`validateur.md`, « Documents »).
- **Routes.** Le format est contrôlé avant les droits (`400`, sans rien rendre). Un segment de chemin mal encodé rend `404` (« chemin inconnu ») au routage de `src/execution/api.js`, et non `500`. La route de vérification ne décode plus une seconde fois un code déjà décodé.
- **OpenAPI.** Un attribut `renderOnly` est décrit par `FichierRenduSeul` (`name`, `size`, `contentType`, sans `id`), et `Permissions` reçoit `documents`. Les deux ne paraissent que dans un modèle qui sert un spécimen ou un document, si bien que les documents OpenAPI de `gestion-salles`, que `spring-react` reproduit, ne changent pas.
- **Citations d'un spécimen dans un élément typé.** `chargerProjet` ne versait pas `workflow.json` (ni aucun élément typé) dans `projet.lus`. Un `set`, une garde `when` d'une transition échappaient donc à `specimen-lu-hors-rendu`. C'est corrigé. Les fichiers annexes (`contracts/…`) ne citent pas de membre et restent hors de `lus`.
- **Un cas par canal** dans `tests/validateur-documents.test.js` : `set` et garde `when` d'une transition, attribut calculé (direct et à travers une relation), contrainte, règle nommée, filtre de droits, charge utile d'un événement (celle que porte un `emit`), modèle de notification, réaction d'abonnement, `when` d'un composant d'écran (par sa règle de condition), champ d'un formulaire, en plus de la valeur d'un document, de la colonne et de l'étape de scénario. Un `default` ne lit pas les membres de l'enregistrement : `reference-inconnue` le refuse déjà, ce canal est fermé.
- **`etape-ambigue`** n'est plus répétée sur `documents.json` : une étape citée est nommée, donc le circuit homonyme est déjà refusé sur le cycle de vie (une seule anomalie, testée).
- **Tests ajoutés.**
  - Référence : la suite cloisonnée, vide à la demande pour Moussa et remplie pour Awa (mutation fictive de `epreuve-documents`). Le spécimen 200 entre le dépôt et l'attache, puis 404 pour le déposant et pour le titulaire, même après un remplacement, et jamais la valeur d'un attribut ordinaire. L'OpenAPI.
  - Inventaire d'un gabarit : champ sans nom, noms en double, actions vues par la seule bibliothèque (`tests/ressources.test.js`). Aucun gabarit connu ne cache d'action à la lecture des octets : le cas remplace l'inventaire en cache par celui d'un PDF qui porte une action.
  - Cas valides de schémas : `renderOnly`, constat `document`, catégorie `documents` de `realizedBy` ; un cas invalide : `materiel:documents` sans nom.
  - Les mutants signalés (spécimen lu par son déposant, chemin lu sans portée, avertissement limité à l'entité du document, mise en forme au contenu, éléments typés hors de `lus`) sont tués.
- **Documents.** `validateur.md` ne dit plus qu'un champ « d'une sorte que le remplissage ne sait pas écrire » est refusé : un champ de signature numérique est admis (libre, `champ-de-gabarit-libre` ; lié, `source-incompatible`), et un champ sans `/FT` n'est pas vu par la bibliothèque. `contrat-api.md` et `execution.md` présentent le spécimen par `{ name, size, contentType }`, et l'exemple de valeurs canoniques porte un login (`A001`). `metamodele.md` reçoit la ligne `documents` de la table des capacités. Dans `api.ts`, le commentaire de `historique()` est revenu à sa place.
- **Point à trancher par Ismaël avant l'étape 7 (décision 8).** Le validateur refuse tout `bind` d'écran d'un attribut `renderOnly`. Aucun écran fabriqué ne peut donc déposer un spécimen : seul un appel direct à l'API le fait (`POST /api/files`, puis `POST` ou `PATCH`). « Chacun dépose une fois l'image de sa signature » n'est pas réalisable par le client générique. Deux voies :
  - amender la décision 8 pour admettre le seul `field` d'un attribut `renderOnly` dans un écran `form` de l'entité du registre, en dépôt seul (sans aperçu ni téléchargement, la présentation `{ name, size, contentType }` étant déjà servie), l'interdiction restant pour les colonnes, les expressions et le reste ;
  - ou garder la décision et inscrire au bon une réserve explicite : « les spécimens se déposent hors de l'application ».

  Rien n'est fait d'ici là ; l'écart « Spécimen » ci-dessus y renvoie.

  Vérifié après la relecture : `npm test` (3 677 tests, 3 674 réussis, 3 ignorés, aucun échec) ; les sept projets d'exemple valides sans anomalie, scénarios tous réussis (`gestion-salles` 23, `suivi-achats` 45, `conges` 35, `epreuve-primitives` 11, `epreuve-cloisonnement` 19, `guichet-epreuve` 126, `epreuve-documents` 15) ; fabrication sur `reference` conforme avec réserves pour les six projets fabriqués en CI ; job « Studio dans un navigateur » 392 tests et banc 11 ; client web (typage, vitest 269 tests, Playwright `documents.spec.ts`) ; `spring-react` : modèles de test inchangés, `mvn install` (1 392 et 2 tests, aucun échec), fabrication conforme avec réserves de `gestion-salles`, `suivi-achats`, `conges`, `epreuve-primitives` et `epreuve-cloisonnement`.

*Étape 5 réalisée le 15 décembre 2026 (document dans `spring-react`).*

**Ce qui est fait.**

- **PDFBox** 3.0.8 (licence Apache 2.0, version exacte hors de la gestion de Spring Boot) dans `cibles/spring-react/socle/pom.xml`. `defar.socle.documents.Pdf` porte l'inventaire d'un gabarit (même forme que la référence), le remplissage (texte, cases, boutons radio, listes, image d'un bouton), les champs en lecture seule sans aplatissement (décision 17), la mention en bas de chaque page et les valeurs jointes `valeurs.json`. Le point douteux « Image dans un bouton avec PDFBox » (section 16) est levé pour ce qui se vérifie par programme : l'image est posée et le PDF n'est pas aplati, la référence relit ses valeurs jointes (`valeursJointes` de `src/pdf/pdf.js`, par la famille `documents`), et le PDF relu par PDFBox garde chaque champ en lecture seule avec sa valeur (`VecteursDocumentsTest`). L'apparence n'est pas comparée à celle de la référence : aucun aplatissement de l'image n'a été nécessaire.
- **Police par défaut** : DejaVu Sans, la même que la référence. Le `pom.xml` la copie de `src/pdf/polices/` dans le jar sous `defar/socle/polices/`, avec `LICENCE-DejaVu.txt` (licence des polices Bitstream Vera, ajouts de DejaVu dans le domaine public). Cette licence permet la redistribution, y compris dans un logiciel vendu, si la notice est gardée. Elle interdit de vendre la police seule et de garder « Bitstream » ou « Vera » dans le nom d'une version modifiée. La police n'est pas modifiée ici.
- **Valeurs canoniques** `defar-document-valeurs/1`, calculées par `defar.socle.processus.Documents` pour les sept sources. Le dernier tour d'un circuit est lu dans `defar_approbation`, les entrées dans `defar_historique`, et les signatures dans le registre de spécimens. La mise en forme des textes vient de `defar.socle.moteur.MiseEnForme`, tirée de `Notifications` sans changer leur rendu.
- **Routes et méta** :
  - `…/{id}/_documents/{nom}` : PDF ou `?format=values`, avec `400`, `403` et `404` dans l'ordre de la référence ;
  - `/api/documents/verification/{code}` ;
  - `_allowed.documents`, `documents` d'une entité dans `/api/meta/app` et l'OpenAPI ;
  - observation `document` de `POST /api/essai/observer`.
- **`produce`** s'exécute dans la transaction de la transition (`MoteurDeWorkflow`). Le fichier est déposé au nom du système. Le code vient de `defar.socle.documents.CodeDeVerification`. Un échec de rendu rend `422` sans rien écrire.
- **`defar_fichier`, version 7 des tables du système** : colonnes `produit_document`, `produit_enregistrement`, `produit_sha256`, `produit_code` (avec l'index `ix_defar_fichier_produit_code`) et `specimen`. Une base en version 6 les reçoit par `ALTER TABLE … ADD COLUMN`, sans décision à prendre.
- **Spécimens** : `Ecriture` pose la marque `specimen`, que ce soit à l'écriture ou au chargement du jeu d'essai, qui passe par elle. La marque n'est jamais retirée. `Lecture.lireFichier` la teste avant toute autre règle (`404`). Un spécimen cité par un attribut ordinaire est refusé (`422`, « fichier inconnu »).
- **Chargement** : sans `documents/1`, `ChargeurModele` refuse les documents. Le gabarit d'un document doit être une ressource vérifiée, sinon l'application ne démarre pas. `cible.js` déclare `documents/1`.
- **Vecteurs rejoués** par `VecteursDocumentsTest` (23 tests), **en base** :
  - les 19 vecteurs de `tests/vecteurs/documents.json`, dont `outils/modeles-de-test.sh` écrit les modèles sous `defar/documents/NN.json`. Les lignes, les fichiers, les tours et les entrées d'historique sont insérés en SQL, puis `Documents` fait le calcul ;
  - l'inventaire de `gabarits.json` ;
  - le remplissage du gabarit fictif, relu ;
  - la police et sa licence ;
  - les valeurs de référence du code de vérification.
- **Famille de contrôles `documents`** (`src/fabrication/controles/documents.js`, registre après `historique`). Elle contrôle quatre choses :
  - **droits du rendu à la demande** pour chaque persona sur au plus six enregistrements du jeu d'essai, par entité à documents. Le statut attendu se déduit de la fiche et de `_allowed.documents`. Une persona sans rôle qui cite le document ne l'obtient jamais, et une persona dont tout rôle lecteur le cite l'obtient. Le contrôle couvre aussi la mention « Document non définitif » et le `400` d'un format inconnu ;
  - **chaque scénario qui observe un document** est rejoué sur la cible et sur la référence par un transport qui relève chaque observation. Sont comparés les valeurs du système, le statut et les valeurs de chaque persona, et le PDF de la première persona admise (il doit porter un `valeurs.json` égal à `?format=values`). L'identifiant de l'enregistrement, l'instant et la valeur d'un code ne se comparent pas ;
  - **document figé** : il doit être attaché et définitif, ses octets doivent avoir le SHA-256 de la marque, ses valeurs jointes doivent égaler les valeurs observées, et son code doit se résoudre vers ce document et cette empreinte ;
  - **spécimens** : un PNG fictif est déposé et attaché par une persona qui peut écrire le registre. L'attribut doit être présenté sans identifiant, et chaque persona, déposant et titulaire compris, doit recevoir `404` sur `/api/files/{id}`. Le jeu d'essai est réinitialisé ensuite.

  Sept mutants dans `tests/fabrication-documents.test.js` : production hors de la transaction, spécimen servi à son déposant, rendu sans la rubrique, rubrique d'un rôle avec la lecture d'un autre, chemin cloisonné lu sans portée, dernier tour ignoré (ajouté à la relecture), code qui ne se résout pas. Deux variantes saines de `epreuve-documents` (une persona à deux rôles, des équipements cloisonnés) passent sans échec.
- **Exécuteur de scénarios** : le transport HTTP (`transportHttp` de `src/execution/scenarios.js`) rend un corps binaire en base64 avec son type, comme le transport local.
- **CI** : `epreuve-documents` est fabriqué sur `spring-react` dans le job `spring-react`, en plus de `reference`.
- **Spécification** : `fabrication.md` (famille `documents`), `cibles/spring-react.md` (section « Documents d'un enregistrement », tables du système en version 7), `cibles/spring-react/AVANCEMENT.md`, et les renvois à l'étape 5 de `execution.md` et de `modele-resolu.md`.

**Tests.**
- `VecteursDocumentsTest` (23).
- `MigrationTest.uneBaseEnVersion6RecoitLesColonnesDesDocuments`, et les écarts de la version 7 dans les trois tests de migration.
- `tests/fabrication-documents.test.js` (18, dont la famille, ses deux variantes et ses sept mutants).
- `DocumentsALEssaiTest` (9, ajouté à la relecture : voir ci-dessous).
- Capacités déclarées par `spring-react` dans `tests/fabrication-primitives.test.js`.

**Écarts.**

- **Police embarquée entière**, alors que la référence l'embarque en sous-ensemble. PDFBox régénère l'apparence des champs avec la police lue dans `/DR`, et un sous-ensemble y laisserait des champs sans glyphes. Un PDF de `spring-react` pèse donc environ 435 Ko. Les octets diffèrent de toute façon d'un moteur à l'autre (décision 17 : seules les valeurs canoniques se comparent).
- **Code de vérification propre à chaque cible**, puisqu'il est tiré de l'identifiant du fichier produit. La famille compare sa présence, pas sa valeur, et vérifie qu'il se résout dans la cible.
- **Cas non couverts par l'épreuve elle-même.** `epreuve-documents` n'a ni persona à plusieurs rôles qui ne citent pas tous le document, ni chemin cloisonné. Ces cas ne sont joués que par les variantes et les mutants de `tests/fabrication-documents.test.js`, sur la référence.
- **Effet de bord du contrôle des spécimens.** Le contrôle dépose et attache un PNG fictif sur le premier enregistrement du registre, puis réinitialise le jeu d'essai. Sur la cible `reference`, la famille compte 177 contrôles au lieu de 302 : sans oracle distinct, les comparaisons ne sont pas jouées.
- **Noms des colonnes** de `defar_fichier` : `produit_document`, `produit_enregistrement`, `produit_sha256`, `produit_code` et `specimen`, qui reprennent la marque `produced` et la marque `specimen` de la référence.
- **Décision 8 toujours ouverte** (dépôt d'un spécimen depuis un écran) : **à trancher par Ismaël avant l'étape 7**, comme le dit la relecture de l'étape 4. `spring-react` suit la référence, avec un dépôt par l'API seulement.

Vérifié : `npm test` 3 684 tests, 3 681 réussis, 0 échec, 3 ignorés (CDN et navigateur non exigés) ; les six projets d'exemple valides (0 erreur, 0 avertissement) et leurs scénarios réussis (23, 45, 35, 11, 19 et 126), ainsi que `epreuve-documents` (valide, 15 sur 15). `spring-react` :
- `mvn install`, base comprise : 1 416 et 2 tests, 0 échec, 0 ignoré ;
- fabrication des six projets de la CI conforme avec réserves (5, 4, 29, 5, 4 et 2 réserves), rangs 0 à 5 réussis ;
- rang 3 entier : 23, 45, 35, 11, 19 et 15 scénarios ;
- rang 4 entier : 646, 1 491, 1 103, 177, 2 275 et 740 contrôles, dont 302 de la famille `documents` sur `epreuve-documents`.

Sur `reference`, `epreuve-documents` passe les rangs 0 à 5 : 574 contrôles sur 574, conforme avec réserves (3). Job « Studio dans un navigateur » non rejoué : ni le studio ni le client n'ont changé à cette étape.

**Relecture de l'étape 5 (15 décembre 2026).** Onze remarques, toutes retenues après vérification ; aucune n'est écartée.

- **Conditions d'affichage qui marquaient un spécimen.** `POST /api/screens/…/conditions` évaluait le brouillon dans une transaction ordinaire, validée à la fin : un fichier cité par un attribut `renderOnly` y recevait pour de bon la marque `specimen`. `Lecture.conditions` s'évalue désormais dans `Magasin.essayer` (point de reprise annulé), et le brouillon ignore les attributs `renderOnly` dans les deux moteurs (`brouillon` de `src/execution/moteur.js`). Tests : `DocumentsALEssaiTest.lesConditionsDAffichageNePosentPasLaMarqueSpecimen` et « conditions d'affichage : un brouillon ne pose jamais la marque spécimen » (`tests/execution-documents.test.js`, sur une variante où l'écran du registre porte un `when`).
- **Marque posée sur n'importe quel fichier.** Il suffisait de citer l'identifiant d'un fichier lisible (pièce jointe d'un autre, document figé) dans un attribut `renderOnly` pour le retirer à tous ses lecteurs. Seul un fichier que la personne vient de déposer devient spécimen : `specimenAdmis` (référence) et `Ecriture.specimenAdmis` (`spring-react`) refusent, en `422` « fichier inconnu », un fichier marqué `produced`, un fichier déposé par une autre personne (le système, donc le chargement du jeu d'essai, mis à part ; l'auteur d'un acte au nom d'autrui compte comme la personne) et un fichier déjà porté par un autre attribut d'un enregistrement vivant (`Magasin.fichierPorteAilleurs`). Tests : « seul un fichier que la personne vient de déposer devient un spécimen… » et `seulUnFichierQueLaPersonneVientDeDeposerDevientUnSpecimen` (bon figé, fichier d'une autre persona, photo d'un équipement, spécimen d'un autre titulaire) ; le mutant « garde retirée » est tué dans les deux moteurs.
- **Attribut devenu `renderOnly` par une mise à jour du modèle.** `Migration.specimens` écrit, pour chaque attribut `renderOnly` dont l'attribut précédent était un fichier ordinaire (ou pour tout attribut `renderOnly` si la base est en version 6 ou moins), un `UPDATE "defar_fichier" SET "specimen" = true … AND NOT "specimen"` idempotent, dans une section « Spécimens de signature » du script. `Lecture.lireFichier` ne compte plus un attribut `renderOnly` parmi les porteurs d'un fichier, et la référence fait de même. Test : `MigrationTest.unAttributImageDevenuRenderOnlyMarqueSesFichiersCommeSpecimens`.
- **PDF orphelin d'une validation à blanc.** Avec le stockage sur disque, un dépôt fait dans `Magasin.essayer` (validation à blanc d'une transition qui produit, conditions) écrivait le fichier sur le disque avant l'annulation. Pendant un essai, `deposerFichier` garde le contenu dans la colonne, que l'annulation emporte. Tests : `laValidationABlancDUneTransitionQuiProduitNeLaissePasDeFichier` et `unDepotPendantUnEssaiNeLaissePasDeFichierSurLeDisque`.
- **Blancs du code de vérification.** `CodeDeVerification` utilise la classe de blancs de JavaScript (`Blancs.CLASSE`), comme la normalisation de la référence ; `VecteursDocumentsTest.codeDeVerification` reçoit `"7KQ2 M9XD 4TRE"` et les espaces insécables.
- **Mutant « dernier tour ignoré »** (remarques 6 et 9, la même) : ajouté à `tests/fabrication-documents.test.js` ; l'aperçu qui lit le premier tour d'un circuit fait échouer le contrôle du scénario `dernier-tour-apres-un-refus`. Ligne `documents` de `fabrication.md` complétée.
- **Javadoc de `cheminsParametres`** remise au-dessus de sa méthode dans `OpenApi.java`.
- **Tests Java des routes de documents.** `api.DocumentsALEssaiTest` (9 tests, sur `epreuve-documents` et des variantes fictives) : (a) un rendu qui échoue fait échouer la transition sans rien écrire (ni fichier, ni historique, ni changement d'état) ; (b, c) un spécimen attaché n'est servi à personne, même remplacé, et ne devient pas la valeur d'un attribut ordinaire ; (d) un gabarit absent des ressources empêche le démarrage (vérification tirée dans `Moteur.verifierGabarits`, appelée par la configuration automatique) ; (e) une persona à deux rôles n'obtient le document que par le rôle qui le cite et lui fait lire la demande ; (f) un équipement hors de la portée est vide dans l'aperçu ; plus les cas des remarques 1, 2 et 4. `SocleDeTest` reçoit une retouche du jeu d'essai et ses ressources. L'écart « Pas de test Java dédié aux routes » est retiré ; `AVANCEMENT.md` (« Tests ») est corrigé.
- **Police du système.** Le test installe un `FontMapper` qui échoue à toute demande, puis relit le PDF : chaque police d'apparence de champ est DejaVu Sans embarquée. Ce test a trouvé un vrai défaut : PDFBox chargeait Helvetica du système pour régénérer l'apparence, parce que chaque widget du gabarit fictif garde son `/DA` et son apparence d'origine. `Pdf.ecrire` retire désormais l'un et l'autre de chaque widget après avoir posé l'apparence par défaut. Les polices propres aux pages du gabarit (ses textes fixes) restent les siennes.
- **Documentation.** `scenarios.md` (transport `{ status, corps, type? }` et contenu binaire en base64), `fabrication.md` (capacités de `reference` et `spring-react`), `execution.md` (capacités connues ; spécimens : garde du dépôt, brouillon sans marque, migration), `cibles/spring-react.md` (spécimens, version 7 des tables).

Vérifié après la relecture : `npm test` 3 687 tests, 3 684 réussis, 0 échec, 3 ignorés (CDN et navigateur non exigés), dont `tests/execution-documents.test.js` 12 et `tests/fabrication-documents.test.js` 18 ; les six projets d'exemple et `epreuve-documents` valides (0 erreur, 0 avertissement), scénarios tous réussis (23, 45, 35, 11, 19, 126 et 15) ; `spring-react` : `mvn install`, base comprise, 1 426 et 2 tests, 0 échec, 0 ignoré (dont `DocumentsALEssaiTest` 9, `VecteursDocumentsTest` 23, `MigrationTest` 41) ; fabrication des six projets de la CI conforme avec réserves (5, 4, 29, 5, 4 et 2), rangs 0 à 5 réussis, rang 3 entier (23, 45, 35, 11, 19 et 15 scénarios), rang 4 entier (646, 1 491, 1 103, 177, 2 275 et 740 contrôles). Les mutants « garde des spécimens retirée », « dépôt d'un essai écrit sur le disque » et « conditions hors de l'essai, brouillon qui pose la marque » font chacun échouer `DocumentsALEssaiTest` ; « garde retirée » fait échouer `tests/execution-documents.test.js`. Job « Studio dans un navigateur » non rejoué : ni le studio ni le client n'ont changé.
