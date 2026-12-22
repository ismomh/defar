# Programme vers une version utilisable : constats et ordre proposé

Ce document répond aux deux premiers temps de la note du 8 décembre 2026, « Vers une première version utilisable : seize chantiers » : il vérifie ses constats dans le code et propose l'ordre des chantiers.
**Validé par Ismaël le 8 décembre 2026 : l'ordre ci-dessous et les six décisions, telles que recommandées.** Les conceptions s'écrivent une à une dans cet ordre, chacune validée avant tout code ; la correction de l'export CSV (décision 5) est faite tout de suite.

Les numéros de ligne sont ceux du 8 décembre 2026. Plusieurs fichiers (`src/validateur.js`, `src/edition.js`, `docs/conception-primitives.md`) sont en cours de modification par le chantier des primitives, et leurs lignes peuvent bouger.

## Ordre validé

| # | Quoi | Quand | Ce qui avance en même temps |
|---|---|---|---|
| 0 | **Clore le chantier 7** : le constat est fait ci-dessous, et ses trous passent au chantier 8 | maintenant (ce document) | — |
| 1 | **Chantier 1, primitives** : étapes 3 à 8 de la section 19 | fait (8 décembre 2026) | conceptions de 15, 5 et 4 (des documents seulement) ; projet d'épreuve du 14 (des données seulement) |
| 2 | **Chantier 15, capacités** | fait (8 décembre 2026 : conception validée, étapes 1 à 7 réalisées, [`conception-capacites.md`](conception-capacites.md)) | — |
| 3 | **Chantier 14, studio à l'échelle**, puis **chantier 13, édition directe** | après l'étape 8 ; le 14 est fait (conception validée et étapes 1 à 9 réalisées le 9 décembre 2026, [`conception-studio-echelle.md`](conception-studio-echelle.md)) ; le 13 aussi (conception retenue par délégation le 9 décembre 2026, à revoir par Ismaël, étapes 1 à 9 réalisées le 14 décembre 2026, [`conception-edition-directe.md`](conception-edition-directe.md)) | 5 et 4, avec un coût de fusion sur l'outillage |
| 4 | **Préalable technique** : découper `src/fabrication/controles.js` en un module par famille | fait (8 décembre 2026, `src/fabrication/controles/`) | — |
| 5 | **Chantier 5, paramètres** | fait (conception validée le 8 décembre 2026, étapes 1 à 6 réalisées les 8 et 9 décembre 2026, [`conception-parametres.md`](conception-parametres.md) ; vue du studio faite au 14, le 9 décembre 2026) | — |
| 6 | **Chantier 4, cloisonnement**, avec la condition de rattachement d'un rôle (`for`) et le site comme niveau de la hiérarchie (second pilote, décisions 6 et 12) | fait (conception validée le 9 décembre 2026, étapes 1 à 8 réalisées le 9 décembre 2026, [`conception-cloisonnement.md`](conception-cloisonnement.md) ; les étapes 1 à 3, organisation et `for`, ne dépendaient pas du 5, les étapes 4 à 6, `dataScope`, l'ont suivi, décision 13) | — |
| 7 | **Chantier 18, historique des circuits clos**, puis **chantiers 2 et 3, rapports et reprise**, conçus ensemble et réalisés dans cet ordre, avec le **chantier 19, référence séquentielle** ; le 2 est amendé et commence par le document d'un enregistrement et le PDF à champs ; les **jetons minimaux du 16** (couleurs, logo, police) sont conçus avec le 2 | après le 4 ; conçu le 14 décembre 2026 en deux documents retenus par délégation, à revoir par Ismaël ([`conception-documents.md`](conception-documents.md) pour le 18, le 2 amendé, les jetons du 16 et le 19 ; [`conception-reprise.md`](conception-reprise.md) pour le 3) ; le premier est réalisé (étapes 1 à 9, les 14 et 15 décembre 2026 : historique, ressources, document d'un enregistrement, jetons, outillage et approbation, référence séquentielle, dans la référence et `spring-react`) ; la reprise (3) est réalisée du 15 au 17 décembre 2026 (étapes 1 à 6, [`conception-reprise.md`](conception-reprise.md), validée avec amendements par Ismaël le 15 décembre 2026 ; première version en CSV seul) ; puis un **troisième document, `conception-rapports.md`**, conçu après la réalisation du 3 (décision 12 de `conception-documents.md`), reprendra le reste du 2 : export Excel, synthèses (E9), rapports périodiques, mise en forme standard, lignes répétées et gabarit `.docx`, dont il tranchera le format produit | le temps 2 du pilote peut commencer depuis l'étape 7 des documents |
| 8 | **Second essai pilote (guichet de formulaires)**, en deux temps : temps 1 (F1, F2, et F3 sur un seul site) dès le 13 réalisé et la version de `rh-socle` livrée ; F3 sur plusieurs sites après le 4 ; temps 2 (documents et signatures) après le 2. Conception du **chantier 22, interfaces d'entités**, pendant le pilote | temps 1 avance une partie du rang | — |
| 9 | **Chantier 8, migration des données**, avec les trous du 7 | avant la première mise à jour d'une application en service | — |
| 10 | **Chantiers 9 et 10**, plus ce qui reste de l'ancienne priorité 3 de `CLAUDE.md` (HTTPS derrière un mandataire, Compose éprouvé avec Docker), et la vue du bon de livraison dans le studio (décision 15 de [`conception-studio-echelle.md`](conception-studio-echelle.md)) | avant la première mise en production réelle | — |
| 11 | **Chantier 16** : le reste du thème (tous les jetons, maquettes et aperçu, mode sombre) | avant de montrer une application à ses utilisateurs | — |
| 12 | **Chantiers 6, 11 et 12**, selon ce que le pilote aura montré ; **chantiers 20** (délégation et intérim), **21** (actions sur plusieurs lignes) et **23** (étude des données sensibles, avant d'ouvrir des familles sensibles) ; réalisation du **22** avant d'étendre le guichet au-delà de trois formulaires | — | — |
| — | Plus tard : reprise de `dotnet-react`, puis client mobile Expo | — | — |

### Ce qui change par rapport à la section 2 de la note

- **Chantier 7 : on le clôt maintenant au lieu de le traiter en 9.** La réponse est documentaire (voir les constats) : les renommages d'entités et de membres sont tracés et appliqués.
  Ce qui manque rejoint le chantier 8 : codes d'énumération, états, transitions, `job` et `service`, et une trace versionnée.
- **Chantier 15 : la conception tout de suite, la réalisation seulement après l'étape 8 des primitives.** Cette étape modifie les mêmes fichiers : `src/validateur.js`, `src/references.js`, `src/assistant/outils.js` et le studio.
  La conception doit aussi trancher trois choses : le double sens de `capabilities`, le classement des notions du noyau, et un mécanisme de signalement du différé, qui n'existe pas aujourd'hui.
- **Le 14 passe avant le 13 (la note met le 13 d'abord).** Le projet d'épreuve et le découpage de `GET /api/modele` et de `studio.js` (1 803 lignes) doivent précéder les surfaces de saisie. *Le 9 décembre 2026, `studio.js` comptait 1 949 lignes ; le chantier 14 l'a découpé en modules ES (`src/studio/client/`) et a remplacé `GET /api/modele` par l'index et la fiche d'un élément ([`conception-studio-echelle.md`](conception-studio-echelle.md), section 2).*
  La règle commune 6 exige d'ailleurs que chaque vue reste lisible sur le projet d'épreuve.
- **Les chantiers 13 et 14 ne sont pas entièrement parallèles au lot A.** Ils modifient `src/edition.js`, `src/assistant/*`, `src/comparaison.js` et `src/studio/*`, comme l'étape 8 des primitives et chaque chantier du lot A (règle commune 3).
  Seuls le projet d'épreuve et les mesures peuvent commencer tout de suite.
- **Les chantiers 5 et 4 se réalisent après l'étape 6 des primitives, l'un après l'autre.** Tous deux modifient `Schema.java` (nouvelle version des tables du système), `TraducteurFiltres.java` et `moteur.js`.
  Le 5 reste en premier parce qu'il est plus petit, et qu'il ne dépend du 4 que si l'on choisit une valeur par structure.
- **Préalable ajouté : découper `controles.js`.** Les chantiers 5, 4, 2, 3 et 9 ajoutent chacun une famille de contrôles à un fichier monolithique de 673 lignes (`FAMILLES`, l. 649).
  Les conflits sont sûrs si on ne découpe pas d'abord, et le découpage est un petit travail.
- **Les chantiers 2 et 3 se conçoivent ensemble.** Ils partagent quatre décisions : la bibliothèque xlsx (Java et Node), des fichiers non JSON dans le projet (`src/espace.js` ne lit que du `.json`), le choix entre capacité du noyau et type sans traducteur, et l'approbation humaine au bon.
  L'écriture par clé métier (`upsert/1`, annoncée par les primitives) sert aussi au chantier 3.
- **Les jetons minimaux du 16 se conçoivent avec le 2.** La mise en forme standard d'un rapport a besoin du logo, des couleurs et de la police, or le logo n'est ni lu par le client ni transporté jusqu'au socle.
  Sans cela, le chantier 2 inventerait sa propre charte, qu'il faudrait reprendre ensuite.
- **Les anciennes priorités de `CLAUDE.md` trouvent leur place.** Les écarts de `spring-react` et l'intégration continue Keycloak et migrations sont faits (commit `fedd166`) ; HTTPS et Compose vont avec les chantiers 9 et 10.
  Les points du studio vont au 14 (revue d'un brouillon entier, écrans touchés indirectement, `when` et rôles dans le rendu) et au 13 (sérialisation avec un serveur MCP lancé à part, préalable à l'édition directe).

### Ajouts du second pilote (validés le 8 décembre 2026)

L'analyse du second pilote ([`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md)) est validée : ses décisions 2 à 18 sont retenues. Elles n'inversent aucun rang ; elles ajoutent ceci au tableau ci-dessus.

- **Six chantiers nouveaux** : 18, historique des circuits clos (rang 7, avant le 2 ; le seul que le pilote exige) ; 19, référence séquentielle (rang 7, avec le 2) ; 20, délégation et intérim (rang 12) ; 21, actions sur plusieurs lignes (rang 12) ; 22, interfaces d'entités (conception au rang 8, réalisation avant d'étendre au-delà de trois formulaires) ; 23, étude des données sensibles (rang 12). Le 17 (envoi des courriels) reste celui de la décision 4.
- **Chantier 2 amendé** : PDF à champs obligatoire ; `.odt` converti une fois en `.docx` ; emplacements d'image liés à une étape du circuit ; rendu à la demande marqué « non définitif » ; document produit et attaché à la clôture, avec empreinte et code de vérification ; spécimen de signature déposé par un service qui tient un registre et lu par le seul rendu ; ligne du bon « l'image n'est pas une preuve ». Ordre interne : le document d'un enregistrement et le PDF à champs d'abord, puis l'export Excel et les synthèses.
- **Chantier 4** : un seul axe, le site étant un niveau de la hiérarchie des structures, avec une portée « même site » ; condition de rattachement `for` sur un rôle de `roles.json` pour réserver une fonctionnalité à un site ; les affectations explicites « tel rôle sur telle structure » sont laissées à sa conception.
- **Chantier 14** : le projet d'épreuve compte 30 formulaires fictifs en option A, soit environ 45 entités et 7 modules ; il se construit dès maintenant.
- **Avant le temps 1** : une version de `rh-socle` (fonction, poste, date d'embauche, prise de service, niveau « site » sur `Structure`, filtre « structure désignée = la mienne »), tenue à la main pendant le pilote.
- **Primitives** : `upsert/1` et l'émission par élément d'une réponse, en addendum, conçus avec le 3, réalisés après l'étape 8 si la tenue à la main ne suffit pas.
- **Correction à une frontière d'étape** : un approbateur sans rôle sur l'entité télécharge les pièces jointes de l'enregistrement qu'il approuve, dans les deux moteurs.
- **Demandes en cours** quand un formulaire change : elles finissent sous l'ancienne version (gabarits versionnés au 2, décision de reprise au 8).

## Décisions qui reviennent à Ismaël

Décision du 8 décembre 2026 : les six recommandations sont retenues.

1. **Choisir dès maintenant le besoin du second pilote.** Recommandation : oui, et s'en servir de base au projet d'épreuve du 14.
   Raison : on sait alors quels chantiers du lot A le pilote exige vraiment, et on évite de construire un grand modèle artificiel.
2. **Faire le 14 avant le 13.** Recommandation : oui.
   Raison : les surfaces de saisie se dessinent sur l'API découpée et sur le projet d'épreuve, sinon il faudra les refaire.
3. **Concevoir les chantiers 2 et 3 ensemble, avec les jetons minimaux du 16.** Recommandation : deux documents écrits l'un après l'autre ; le premier tranche les décisions communes.
   Raison : la bibliothèque xlsx, les fichiers non JSON et l'approbation au bon ne se décident qu'une fois.
4. **Envoi réel des courriels, absent des seize chantiers.** Recommandation : l'inscrire comme petit chantier appuyé sur la file des appels des primitives, après l'étape 6, et ne le réaliser que si le pilote ou le point 6 du chantier 2 le demande.
   Raison : aucune cible n'envoie de courriel aujourd'hui, et deux chantiers (2 et 16) le supposent.
5. **Corriger tout de suite l'injection de formule dans l'export CSV** (`clients/web/src/rendu/Tableau.tsx`:59-61), hors programme. Recommandation : oui.
   Raison : c'est un petit défaut de sécurité, sans dépendance, et il touche un fichier qu'aucun chantier en cours ne modifie.
6. **Clore le chantier 7.** Recommandation : oui, et ses trous rejoignent le 8.
   Raison : ce qu'il annonce est fait et testé ; ce qui manque est de la migration de données.

## Constats vérifiés

Verdicts : **V** vrai, **F** faux, **PF** partiellement faux, **?** invérifiable.

### 1. Tâches planifiées et appels sortants

| Constat | Verdict | Preuve |
|---|---|---|
| Conception validée le 8 décembre, valeurs de la section 18 retenues | V | `docs/conception-primitives.md`:3, 654 |
| Réalisation en huit étapes (section 19) | V | étapes 1 et 2 réalisées, 3 à 8 restantes (section 19) |
| Le document pèse plus de 100 Ko, quatorze points | V | 104 440 octets dans l'arbre de travail aujourd'hui (98 807 à `b21f4f4`) ; quatorze points (section 18) |
| Un rapport périodique sera un `job` qui déclenche sa production | PF | un job n'émet qu'un événement (`job.schema.json`:13, 35) ; aucune réaction ne produit de rapport ; il faut un effet nouveau ou une réaction `toImplement` |
| Une reprise de gros volume réutilise le traitement en arrière-plan | PF | il n'y a pas de file générique, seulement `defar_minuteur` et `defar_appel` (`conception-primitives.md`, étape 6) ; seule la technique du socle se réutilise |
| Une périodicité peut lire un paramètre | ? | impossible en l'état : la périodicité est littérale et son empreinte est calculée à la résolution (`primitives.schema.json` `$defs/schedule` ; `resolution.js`:347). Il faudrait une forme `timers/2`, à trancher au chantier 5 |
| Le chantier 12 compte exécutions et échecs | V | les tables prévues le permettent (étape 6) ; rien n'est écrit dans le socle |
| (§ 3) Les types reçoivent traducteur, version, opérations, migrations | V, avec une réserve | `schemas/module.schema.json`:142-153 ; la sortie du traducteur est fermée (timers, services, subscriptions) : `report` et `import` seraient des types sans traducteur (réserve au bon) ou une capacité du noyau |

### 2. Rapports

| Constat | Verdict | Preuve |
|---|---|---|
| `print` appelle `window.print()` | V | `clients/web/src/rendu/Bouton.tsx`:202 |
| Export CSV de 5 000 lignes au plus, pas d'Excel | V | `Tableau.tsx`:26, 211-225 ; l'export est fait par le client, sans route serveur ni scénario |
| L'export CSV neutralise une valeur qui commence par `=` | **F** | `Tableau.tsx`:59-61 : seuls `" ; \n \r` sont protégés, donc l'injection de formule est possible. Corrigé le 8 décembre 2026 (décision 5) : `neutraliserFormule` |
| Les agrégats appliquent les droits | V | `docs/execution.md`:111-123 ; au plus 2 regroupements, 8 mesures, 500 groupes |
| Les notifications remplacent `{{chemin}}` | V | `docs/execution.md`:323-324 ; pas de répétition |
| `file` et dépôt existent ; pas de pièce jointe | V | `domain.schema.json`:141-145 ; `notifications.schema.json`:20-50 ; aucun courriel n'est envoyé nulle part |
| `designSystem` (thème, couleur, logo) | V | `app.schema.json`:37-45 ; logo jamais lu ni transporté (`App.tsx`:44-45) |
| Le socle n'a aucune bibliothèque PDF ou bureautique | V | `socle/pom.xml`:20-68 ; aucune dépendance d'exécution côté Node |
| Le contenu d'un rapport n'introduit aucune notion de calcul | PF | il n'existe pas de type `month` ; le `filter` d'un agrégat n'a pas de paramètre (`metamodele.md`:280) ; l'exemple ne colle pas à `conges` (pas de `JourConge` ; c'est `joursOuvres` et `structure`) |
| Le gabarit vit dans `templates/`, compris dans l'empreinte | PF | l'espace d'édition et les annexes ne lisent que du JSON (`src/espace.js`:23, 32-36) ; l'empreinte est faisable par un sha256 inscrit au modèle résolu (précédent : `fingerprint`, `resolution.js`:347) |
| Approbation visuelle enregistrée au bon | F | n'existe pas ; le précédent le plus proche est le statut d'hypothèse (`bon.js`:90-101) |

### 3. Reprise de données

| Constat | Verdict | Preuve |
|---|---|---|
| `charger` ne fait aucun contrôle ; l'état du workflow est libre | V | `execution.md`:59 ; `moteur.js`:1338-1405 ; nuance : les circuits en attente s'ouvrent après le chargement (l. 1398) |
| Résolution par clé métier en deux passes, mise à jour si la clé existe | PF | les deux passes, oui ; la mise à jour ne vaut que pour une ligne déjà chargée par `charger` (`moteur.js`:1341-1344, 1393) ; `spring-react` ne met jamais à jour ; `["agent","annee"]` n'est pas une clé métier (`domain.schema.json`:107-110) |
| Données de référence installées au démarrage sur `spring-react` | V | `docs/cibles/spring-react.md`:462-470 ; installées une seule fois, jamais réécrites |
| L'import de tableur du studio propose des entités | V | `docs/studio.md`:99 ; il n'est pas construit (l. 87) |
| Aucun import utilisateur dans l'API ni le client | V | `contrat-api.md` ; `screen.schema.json`:95-97 ; `scenarios.schema.json`:104-121 |
| La reprise de données figure dans « Hors du champ » | PF | `chaine.js`:35 parle de la reprise d'une version antérieure de l'application (chantier 8) ; c'est `fabrication.md`:105 qui l'abrège |
| Réutiliser la famille `validation` | V | `controles.js`:654 ; elle ne couvre ni l'unicité ni les règles nommées |
| Contrôle à blanc dans le vocabulaire existant | V | `contrat-api.md`:195, 216 ; il porte sur un seul enregistrement, pas sur un lot |

Réalisé du 15 au 17 décembre 2026 ([`conception-reprise.md`](conception-reprise.md)) : la reprise de données est un bloc du noyau (`imports.json`), jugée par lot contrôlé à blanc puis appliqué tout ou rien, dans la référence et `spring-react`, sans passer par `charger` ; la mise à jour d'un enregistrement existant est bornée à ceux qu'une reprise a écrits ; elle sort de « Hors du champ » par sa propre section du bon, la ligne de la migration entre versions (chantier 8) restant à part ; la famille `reprise` s'ajoute à `validation`, qui reste inchangée ; le contrôle à blanc d'un lot entier est une route à lui (`POST /api/imports/{module}/{nom}/check`). Le traitement en arrière-plan n'est pas conçu : un lot est traité dans la requête et borné (10 Mio, 10 000 lignes). L'état écrit sans transition est borné à un rôle, à une fenêtre et visible dans l'historique (source `import`).

### 4. Cloisonnement par structure

| Constat | Verdict | Preuve |
|---|---|---|
| `dataScope` existe dans le schéma | V | `domain.schema.json`:445-448 ; il accepte tout membre, attribut texte compris |
| `dataScope` est différé et le validateur le signale | **F** | `validateur.js`:431-433 ne contrôle que la référence ; aucun code « différé » n'existe |
| Aucun moteur ne l'exécute | V | le modèle résolu le recopie (`resolution.js`:184), puis `Meta.java`:164-165 le retire en silence : une entité « cloisonnée » est servie sans cloisonnement |
| Le cloisonnement repose sur les filtres de rôle | V | `execution.md`:72-84 ; la clé est `filter` (`roleFilter` n'est qu'un genre du modèle résolu) |
| La plateforme ne fournit que `currentUser` et `roleMembers` | V | `src/regles.js`:1-20 ; `rh-socle/module.json`:16-19 |
| Rôles tirés du jeton et annuaire persistant | V | `spring-react.md`:504-529 ; la structure d'un utilisateur vient de sa fiche (`auth.user`) |

### 5. Paramètres applicatifs

| Constat | Verdict | Preuve |
|---|---|---|
| Différés, sans forme dans le métamodèle | V | aucune occurrence dans `schemas/` ni `src/` ; aucun signalement émis |
| Seuils en dur dans les expressions | V | `gestion-salles/.../reserver-salle/workflow.json`:69 ; `conges/.../saisir-demandes/workflow.json`:105-111 |
| Listes de référence modifiables en service | V | `metamodele.md`:143 ; mais leur écran n'est pas « généré » : il est déclaré à la main |
| Configuration technique par variables d'environnement | V | `spring-react.md`:493-529 |

### 6. Composant d'écran personnalisé

| Constat | Verdict | Preuve |
|---|---|---|
| Repli discret pour un composant inconnu ; `placeholder` | V | `clients/web/src/rendu/Rendu.tsx`:20-51 ; `statiques.tsx`:493-501 |
| Aucun usage `toImplement` ne porte sur l'interface | V | `execution.md`:363-370 ; `src/fabrication/cibles.js`:29-44 |
| Le client est construit une fois et copié | V | `cibles/spring-react/cible.js`:29, 387-388 |
| Il existe un processus pour proposer un composant à wf | PF | il y a une pratique de fait (deux fois), mais aucun processus écrit (`docs/propositions-wf.md`:1-7) |

### 7. Renommages tracés (clos)

| Constat | Verdict | Preuve |
|---|---|---|
| Migrations avec renommages tracés | V | `Correspondance.java`:57-118 ; `renommages.js`:24-41 ; `MigrationTest.java`:513 |
| Q1 : ce qui est tracé et appliqué | PF | en base : entité et membre seulement (`renommages.js`:17) ; rôle et règle dans l'outillage seulement ; codes, états, transitions, modules, écrans, `job`, `service` ne sont pas renommables (`edition.js`:313) |
| Q2 : la trace survit-elle | PF | oui pour l'assistant, les brouillons publiés et les chaînes A→B→C ; la fusion de brouillons est sans objet (un seul à la fois) ; **trou** : la trace vit sous `.defar/`, ignoré par git (`.gitignore`:11), et une modification à la main n'en laisse pas |
| Q3 : un renommage de code ou d'état met-il à jour la base | F (non) | « À DÉCIDER » avec un UPDATE à écrire (`Migration.java`:420-436) ; `defar_approbation` garde les noms en texte (`Schema.java`:228-231) |

### 8. Migration des données

| Constat | Verdict | Preuve |
|---|---|---|
| Appliqué, « À DÉCIDER », « À SAVOIR » | V | `Migration.java`:27-38 |
| Attribut rendu obligatoire : base inchangée | V | `Migration.java`:124-157 ; la valeur n'est exigée que si l'attribut change (`execution.md`:188) |
| Décisions en attente listées dans `fabrication.json` | V | `cible.js`:136-142, 206 ; réserves au bon (`chaine.js`:165-172) |
| Refus de démarrer avec une décision en attente | V | plus large que le constat : `DecisionsEnAttente.java`:7-11 refuse toute migration marquée |
| `comparer(avant, apres, { journal })` | V | `src/comparaison.js`:985-988 |

### 9. Contrôles dérivés plus larges

Réalisé le 22 décembre 2026 ([`fabrication.md`](fabrication.md), familles `validation`, `voies`, `fichiers` et `personnel` ; [`matrice-acces.md`](matrice-acces.md)) : formes de texte, bornes de dates, décimales, passé, doublons, contraintes entre attributs et règles exprimées, à la création et à la modification ; chaque famille nouvelle est vérifiée par mutation. Restent aux scénarios les contraintes qui lisent un calcul, un enregistrement lié ou une règle à implémenter. Le constat ci-dessous date d'avant.

| Constat | Verdict | Preuve |
|---|---|---|
| `validation` exerce chaque contrainte d'attribut | PF | `pattern`, `unique`, `notInPast`, bornes de dates, `precision`/`scale`, `accept`/`maxSize` ne sont pas exercés (`controles.js`:415-455) |
| Contraintes entre attributs, `pattern`, bornes de dates non exercées | V | `fabrication.md`:200 ; liste incomplète (`unique`, `expr`, règles nommées) |
| `reference` compare l'état initial | V | `controles.js`:590-635 ; hors chaîne, `comparer-reference.mjs` compare aussi les écritures sur `gestion-salles` |
| Chaque famille est vérifiée par mutation du modèle | PF | `anonyme` n'a aucune mutation (`fabrication.test.js`:241) ; trois familles sont vérifiées par un transport altéré |

### 10. Rang de charge

Réalisé le 22 décembre 2026 ([`tenue-en-charge.md`](tenue-en-charge.md)) : 10 personnes en même temps et 100 000 demandes par an tenues sur trois ans de données fictives ; `/api/tasks` et les notifications ne lisent plus que ce qui concerne la personne. Le constat ci-dessous date d'avant.

| Constat | Verdict | Preuve |
|---|---|---|
| Performances dans « Hors du champ » | V | `chaine.js`:31 |
| Replis en mémoire avec un plafond | V | 10 000 candidats (`Lecture.java`:56), dans trois cas ; non documenté : `/api/tasks` sans plafond (`MoteurDeWorkflow.java`:345-353) |
| Export CSV de 5 000 lignes | V | `Tableau.tsx`:26 |
| Index déduits du modèle | V | `Schema.java`:130-201 ; il manque les index sur l'état, sur les filtres et les tris, et les index composites |

### 11. Documents dérivés

| Constat | Verdict | Preuve |
|---|---|---|
| Libellés et messages de validation dans le modèle | PF | les messages par défaut ne sont pas dans le modèle ni garantis mot pour mot (`execution.md`:203) |
| Scénarios par persona ; `requirements.json` | PF | le `as` est porté par chaque étape, et plusieurs personas agissent dans un scénario (`scenarios.md`:56-69) |
| Bon structuré | V | `defar-bon/1` en JSON ; il ne garde ni le détail des scénarios réussis ni chaque contrôle passé |
| `comparer` en termes métier | V | il compare des sources et demande le journal des renommages |
| Captures produites par des parcours de navigateur | PF | seul le studio a un script rejouable (`scripts/capturer-studio.mjs`) ; l'horloge du jeu d'essai fige le serveur à l'essai (`scenarios.md`:27) |

### 12. Retour de la production

| Constat | Verdict | Preuve |
|---|---|---|
| Santé, métriques, journaux JSON | V | `application.properties`:40-49 du gabarit |
| `_failures` et écritures auditées | PF | « audit » ne désigne que les tampons du dernier auteur ; il n'y a pas de journal des écritures, et `history` est sans effet (`execution.md`:51-53) |
| Parcours « Faire évoluer » et « Corriger » maquettés | V | `docs/studio.md`:192-199 ; `docs/maquettes/studio/` |
| Aucune mesure rattachée au modèle | V | ni `MeterRegistry` ni `@Timed` ; l'ouverture d'un écran est invisible du serveur |

### 13. Édition directe

| Constat | Verdict | Preuve |
|---|---|---|
| Modèle en lecture, bouton « Proposer un changement » | V | `src/studio/serveur.js`:372-373 ; six sortes seulement (`modele.js`:13). *Au 9 décembre 2026 : `decrireElement`, `serveur.js`:406, et sept sortes ; le chantier 14 donne une adresse et une fiche à toutes les sortes, que le 13 reprendra. Fait au chantier 13 (14 décembre 2026) : les fiches ont leurs surfaces de saisie, et « Proposer un changement » vaut aussi pour les paramètres, rôles applicatifs, fonctionnalités, règles, modules et entités du catalogue* |
| Seule saisie sans IA : « Saisir une proposition » | PF | la page Besoin écrit aussi (confirmer ou rejeter, motif) : `serveur.js`:453-458. *Fait au chantier 13 : `POST /api/saisies` et les surfaces des fiches ; « Saisir une proposition » (du JSON) quitte le menu* |
| Parcours 2 absent de l'ordre de réalisation | V | `docs/studio.md`:493-498 ; le parcours 4 aussi. *Le chantier 13 réalise les surfaces du parcours 2 et la validation à la saisie du parcours 4 (`studio.md`, parcours amendés le 14 décembre 2026)* |
| Liste des opérations typées | PF | il manque `modifierEntite`, `modifierRelation`, les suppressions d'état ou de transition, le retrait de rôle et les valeurs d'énumération (`src/edition.js`). *Fait en partie au chantier 13 : 29 opérations de plus, liste fermée (`conception-edition-directe.md`, section 8) ; le retrait d'un état ou d'une valeur de liste reste hors de la liste fermée (chantier 8)* |
| Exigences : seulement confirmer et rejeter | V | `src/edition.js`:669-689. *Fait au chantier 13 : `ajouterExigence`, `modifierExigence`, `lierExigence`, `delierExigence`, `ajouterHypothese`, saisis dans la page Besoin* |
| Hypothèse confirmée = proposition « analyste » acceptée | V | `serveur.js`:319-320 ; elle va dans le projet s'il n'y a pas de brouillon. *Gardé par le chantier 13 (décision 1), sans plus périmer les propositions du modèle* |
| Cas de péremption | V | empreinte changée (`outils.js`:405, 556-559) ; rien ne recalcule une proposition périmée. *Fait au chantier 13 : péremption par fichiers écrits avec rejeu, « Recalculer sur l'état actuel » sans IA sous le même numéro, acceptation sur la seule version relue* |

### 14. Studio à l'échelle

| Constat | Verdict | Preuve |
|---|---|---|
| Taille des applications | V | gestion-salles 1 module, 3 entités, 7 écrans, 7 règles, 4 transitions ; suivi-achats 2 modules, 10 entités, 15 écrans, 27 règles, 7 transitions ; conges 1 module, 3 entités, 11 écrans, 13 règles, 4 transitions |
| Trois groupes, pas de recherche | V | `src/studio/interface.js`:51-64. *Au 9 décembre 2026 : l. 42-73 ; recherche dans la barre du haut et filtre par colonne faits au chantier 14* |
| `GET /api/modele` rend tout | V | `serveur.js`:231-237, avec le rendu HTML de chaque écran. *Au 9 décembre 2026 : l. 255-261 et 396, 429 Ko sur `guichet-epreuve` ; retiré au chantier 14 au profit de l'index du modèle et de la fiche d'un élément* |
| Matrice des droits sur un seul écran | V | une page, une matrice par module (`studio.js`:848-872), en lecture seule. *Au 9 décembre 2026 : `vueDroits`, `studio.js`:964 ; le chantier 14 la remplace par la matrice des rôles applicatifs, un module déplié à la fois, et la matrice d'un module* |
| Des dizaines d'opérations dans une proposition | PF | au plus 17 ; ce sont des `ajouter` de fichiers entiers (`pilote-conges.md`:41-54) |
| Ce que charge l'assistant, coût sur suivi-achats | ? | environ 41 Ko d'outils par conversation, `projet_lire` fichier par fichier ; coût sur suivi-achats jamais mesuré. *Mesuré au chantier 14 : 63,7 Ko d'outils (65,3 Ko avec `element_lire`) ; parcours de référence de 110 Ko sur `suivi-achats` et 154 Ko sur `guichet-epreuve`, ramené à 101 et 89 Ko par la lecture au grain de l'élément* |

### 15. Capacités activables

| Constat | Verdict | Preuve |
|---|---|---|
| Activation module par module, par `uses`, sans notion de projet | PF | c'est `dependsOn` qui active ; `uses` ne donne qu'un avertissement (`validateur.js`:689) ; `modules.catalog` autorise déjà des modules (`validateur.js`:215) |
| `defar-modele/2` et `capabilities` (utilisé, pas permis) | V | `conception-primitives.md`, section 5.2 ; pas encore dans le code |
| Le validateur signale une notion différée | **F** | aucun code de ce genre ; même `option-sans-effet` n'est pas émis |
| Catalogue déclaré dans `app.json` | V | `app.schema.json`:56-68 |

### 16. Thème

| Constat | Verdict | Preuve |
|---|---|---|
| `designSystem` : theme, primaryColor, secondaryColor, logo | V | `app.schema.json`:37-46 |
| `/api/meta/public` le sert | V | `src/execution/meta.js`:8-20 ; `Meta.java`:61-63 |
| Ce que le client applique | V | `primaryColor` seulement (`App.tsx`:44-47, 101-112) ; `theme` et `logo` jamais lus |
| Atelier, `tokens.json`, thème wf | V | `docs/design/systeme-atelier/tokens.json` ; contrôle de contraste dans `tests/studio-interface.test.js`:321-350 |
| Maquettes et aperçu suivent-ils `designSystem` ? | V (réponse : non) | maquettes en `sketch` ou `clean` (`src/maquettes/index.js`:75-79) ; aperçu en `atelier` |
| Rien ne définit un thème nommé | V | `theme` est une simple chaîne, lue par personne |

## Affirmations de la note à corriger

- **« Le validateur signale aujourd'hui l'usage d'une notion différée »** (règle commune 7 ; chantiers 4, 5 et 15). C'est faux : aucun signalement n'existe. Il n'y a donc rien à retirer, et c'est au chantier 15 de créer le mécanisme s'il est voulu. *Créé par le chantier 15 (8 décembre 2026) : table fermée du différé, erreur `notion-differee` pour `dataScope`, relevé et réserves pour les notions sans effet.*
- **`dataScope` est « différé »** : il est pire que différé. Il est accepté, recopié au modèle résolu, puis retiré en silence par `spring-react` (`Meta.java`:164-165), et le bon ne dit rien. *Refusé par le validateur depuis le chantier 15 (8 décembre 2026, `notion-differee`), puis exécuté par la référence et `spring-react` depuis le chantier 4 (9 décembre 2026, capacité d'exécution `dataScope/1`, section « Cloisonnement par structure » du bon).*
- **« Rien ne garantit qu'un agrégat respecte le cloisonnement »** (chantier 4) : la famille `agregats` vérifie déjà la cohérence avec les listes, filtres de rôle compris (`controles.js`:459).
- **La reprise de données « sort de Hors du champ »** (chantier 3) : la ligne existante vise la migration entre versions (chantier 8). La reprise depuis un ancien outil demande une ligne à elle.
- **« Les références sont déjà connues, puisque le renommage les suit »** (chantier 14) : ce n'est vrai que pour les entités, membres, rôles et règles (`docs/edition.md`:166). *Les paramètres applicatifs s'y sont ajoutés (chantier 5) ; le chantier 14 lit en plus les boutons de transition, les liens vers un écran et les fonctionnalités d'un rôle dans l'index « où est utilisé », sans les renommer (`docs/edition.md`, « Où est utilisé »).*
- **« C'est le manque noté dans `docs/edition.md`:170 »** (chantier 13) : cette ligne parle d'autre chose et elle est dépassée (`outils.js`:217, 354).
- **« À chaque tour, l'assistant lit l'état courant du brouillon »** (chantier 13) : c'est déjà le cas. Ce qui manque, c'est le journal des changements de l'analyste et une garde contre une saisie pendant une conversation.
- **« Proposition périmée et recalculée »** : le recalcul n'existe pas, et la note ne dit pas qui le ferait.
- **« wf est déjà une bibliothèque de Web Components »** (chantier 6) : c'est vrai de wf, mais le client web n'utilise pas wf (React et Ant Design).
- **« Notifications par courriel : texte »** (chantier 16) et **pièce jointe** (chantier 2, point 6) : aucun courriel n'est envoyé, ni par la référence (`execution.md`:328) ni par `spring-react`.
- **« Livrer avec des décisions en attente : aujourd'hui possible »** (chantier 8) : le bon passe « avec réserves », `--strict` refuse de construire, et la production refuse de démarrer.
- **« Export de liste », capacité activée par défaut** (chantier 15) : c'est un CSV fait par le client, absent du modèle et de l'API. Le validateur ne peut pas en faire une capacité.
- **Exemples JSON** des chantiers 2 et 3 : ils ne collent pas à `conges` (pas de `JourConge` ; `joursOuvres` et non `nombreJours` ; `structure` et non `service` ; `droits` et non `jours`).

## Contradictions avec `CLAUDE.md` ou un document existant

- **Règles à source** (`CLAUDE.md`, décision sur les règles ; `src/regles.js`:1-4). Le chantier 4 ferait calculer la hiérarchie par le noyau, alors que les règles qui s'appuient sur une source viennent du catalogue (`rh-socle`, `source: sirh`). C'est un changement de principe.
- **Accès par `roles.json` seulement.** `editableBy` (chantier 5) met des rôles dans un élément, et l'écran d'administration « sans rien déclarer » échappe à l'accès par fonctionnalité.
- **Préfixe et exports.** Un paramètre de module (chantier 5) et un thème du catalogue désigné par un nom nu (chantier 16) doivent suivre `module:nom` et `exports`. Or le catalogue ne contient que des modules.
- **Métadonnées en JSON.** Les gabarits binaires (chantier 2) et les fichiers d'import d'essai (chantier 3) sortent de ce cadre, et l'espace, l'assistant et les brouillons ne savent pas les porter. *Amendé par la décision 15 de [`conception-documents.md`](conception-documents.md) et réalisé à son étape 3 (15 décembre 2026) : des ressources non JSON, opaques, à emplacements fermés (`templates/`, `assets/`, `data/files/`, `imports/`), que l'espace, les empreintes, les brouillons, l'assistant (décrites par leur extraction, jamais par leurs octets) et le transport du modèle résolu portent.*
- **L'état ne change que par une transition.** Le mode reprise (chantier 3) le contourne : il faut le borner à un rôle et le rendre visible dans l'audit.
- **Écrans « au format wf tel quel ».** Le composant `custom` (chantier 6) amende cette décision. De plus, un fichier « par cible serveur » ne convient pas à un composant client.
- **Interface « vérifiée une fois pour toutes »** (`docs/fabrication.md`:27 ; `chaine.js`:33). Le chantier 6 casse cette prémisse.
- **Numérotation des rangs.** `orientation.md` donne le rang 6 au bon de livraison, `fabrication.md`:27 appelle « rang 6 » les parcours de navigateur, et `CLAUDE.md` dit « rangs 0 à 5 ». Le « rang 6 » du chantier 10 demande de trancher.
- **Double sens de `capabilities`** : le vocabulaire de modules dans `app.json` (chantier 15) n'est pas celui des capacités versionnées du modèle résolu (`timers/1`).
- **Granularité « une capacité par module du catalogue »** (chantier 15). Elle fait doublon avec `modules.catalog` et ne couvre pas les notions du noyau (notifications, agrégats, paramètres, `dataScope`).
- **Le modèle résolu décrit un état, pas un historique** (`docs/modele-resolu.md`:25). Les décisions de migration (chantier 8) doivent voyager à côté, comme la trace des renommages.
- **La trace des renommages n'est pas versionnée** (`.gitignore`:11). Elle décide pourtant d'un `RENAME` en production, ce qui est contraire au principe de relecture du modèle.
- **`docs/edition.md`:88** annonce « la trace rejouée à l'intégration d'un autre brouillon » : ce mécanisme est absent, il n'y a qu'un brouillon à la fois.
- **`docs/metamodele.md`:143** dit que les listes de référence sont « générées avec leur écran d'administration » : c'est faux, l'écran est déclaré à la main.
- **Priorités de `CLAUDE.md`.** L'ancienne priorité 3 est en partie faite (`fedd166`), et la priorité 4 n'était reprise par aucun chantier. Elles sont replacées ci-dessus.
