# Mettre à jour une application en service

> **Statut :** rédigée le 22 décembre 2026 et **retenue par délégation** le même jour ([registre](decisions/registre.md), section 3.4 et DA-23). Ismaël peut revenir sur chaque décision (section 11). **Réalisation commencée le même jour** : Ismaël a reporté le pilote après la fin du produit, donc la relecture qui devait la précéder tombe. M4 est réalisée dans `spring-react` ; le reste suit l'ordre de la section 10.
> **Origine :** lot L3 de la [feuille de route](feuille-de-route.md), chantier 8 du [programme](programme-version-utilisable.md). Reprend DA-01 et DA-02, MIG-01 à MIG-04 et UX-02 de la revue, et la décision 4 du second pilote, validée le 8 décembre 2026 : les demandes en cours « finissent sous l'ancienne version ».
> **Vocabulaire :** une **mise à jour** fait passer une application en service, avec ses données, d'une version à la suivante. Une **reprise** ([`conception-reprise.md`](conception-reprise.md)) fait entrer les données d'un ancien outil. Une **migration** est le script SQL qu'une cible en tire.

## 1. Le besoin

L'application du temps 1 tourne. Des demandes attendent un visa. L'analyste ajoute un visa, renomme un état, retire un champ. Trois questions se posent :

1. Que deviennent les données déjà saisies ?
2. Que deviennent les demandes en cours de circuit ?
3. Comment le savoir **avant** de toucher à la production ?

## 2. Ce qui existe, et ce qui manque

`spring-react` compare déjà deux modèles résolus et écrit une migration. Ce qui est sans perte s'applique ; le reste attend sous `-- À DÉCIDER`, et l'application refuse de démarrer d'ici là ([`cibles/spring-react.md`](cibles/spring-react.md), « Migrations »). Cette prudence est gardée. Il manque :

| Sujet | Aujourd'hui | Manque |
|---|---|---|
| Renommages | entité, membre, paramètre, document, reprise dans la base | codes, états, transitions, circuits, étapes, `job`, `service`, événements |
| Trace des renommages | dans `.defar/`, que Git ignore | un fichier du projet (DA-02) |
| Décisions | un développeur édite le SQL | un choix d'analyste, en phrases |
| Version de départ | dernier modèle qui a changé le schéma | celui qui est vraiment en service |
| Circuits ouverts | **rien ne les examine** | voir ci-dessous |
| Avant la production | la sauvegarde est conseillée | une répétition sur une copie |
| Studio et bon | rien (« Hors du champ ») | l'effet sur les données |

### Un défaut à connaître : les circuits ouverts

Une ligne de `defar_approbation` garde ses étapes par leur **rang**, et le moteur lit leur définition au même rang du modèle **courant** (`MoteurDeWorkflow.java`, `definition(a)` et `circuit.etapes().get(i)`). Essai du 22 décembre 2026 sur PostgreSQL, code jetable : `gestion-salles`, réservation de 60 personnes, visa du chef donné, visa du gestionnaire attendu, visa du directeur à venir.

| Changement du modèle | Migration écrite | Après la mise à jour |
|---|---|---|
| Un visa « Sécurité » ajouté après celui du chef | **aucune**, aucune remarque ; l'application démarre | le gestionnaire vise son étape, **puis celle du directeur** ; la réservation est validée sans le directeur ni la sécurité, et le circuit note « Directeur : accord » au nom du gestionnaire |
| Les deux derniers visas retirés | aucune | erreur interne sur la fiche et sur « Mes tâches » de la personne attendue |
| La transition « valider » renommée | aucune | même erreur interne |
| La transition ne part plus de l'état « Soumise » | aucune | la demande est bloquée : la tâche s'affiche, l'accord est refusé |

Le premier cas est le plus grave : un visa faux, sans aucun signe. Aucune application réelle n'est en service, donc aucun dossier n'est touché. Depuis M4, l'application refuse de démarrer dans ces quatre cas ([`cibles/spring-react.md`](cibles/spring-react.md), « Demandes en cours et mise à jour »).

## 3. Résumé des décisions

| N° | Décision | Étape |
|---|---|---|
| M1 | Chaque version livrée laisse dans le projet le modèle qu'elle portait : `releases/<version>/` | 1 |
| M2 | Les renommages publiés vivent dans `renames.json`, versionné ; jamais devinés | 1 |
| M3 | Un seul **plan de mise à jour**, calculé par l'outillage, lu par le studio, le bon et les cibles | 1 |
| M4 | Une application refuse de démarrer si un circuit ouvert ne correspond plus à une définition connue | 1 |
| M5 | On renomme aussi les codes, états, transitions, circuits et étapes ; l'identifiant suit, le fait passé reste | 2 |
| M6 | Une décision est un choix dans une liste fermée, pris par l'analyste, jamais du SQL | 3 |
| M7 | Un circuit ouvert finit avec les étapes prévues à son ouverture ; « recommencer » est un choix explicite | 4 |
| M8 | Un état retiré demande où vont ses enregistrements ; le déplacement s'inscrit à l'historique | 3 |
| M9 | Répétition obligatoire sur une copie restaurée de la sauvegarde ; son compte rendu ne donne que des nombres | 5 |
| M10 | Mise à jour avec un arrêt court ; retour arrière par la sauvegarde | 5 |
| M11 | Scénarios de mise à jour, et section « Mise à jour » du bon | 5 |
| M12 | Onglet « Effet sur les données » dans la revue du studio | 6 |
| M13 | Un document garde le gabarit de la version où la demande a été soumise | 7, sur un cas |

## 4. Savoir d'où l'on part

### M1. Une version livrée laisse une archive

```text
renames.json                     renommages publiés
releases/0.1.0/release.json      version, dates, empreintes, « préparée » ou « en service »
releases/0.1.0/model.json        le modèle résolu livré
releases/0.1.0/renames.json      les renommages déjà faits à ce moment
releases/0.2.0/update.json       les décisions pour passer de 0.1.0 à 0.2.0
releases/decisions.json          les réponses données dans le studio, jusqu'à la prochaine préparation
releases/0.2.0/spring-react/     la migration SQL de la cible
```

- **Réalisé le 22 décembre 2026 dans l'outillage** (`src/mise-a-jour/versions.js`, `npm run mettre-a-jour`) : `release.json`, `model.json`, `renames.json`, les refus et la mise en service. `defar_version` et l'étape de toute version dans l'historique : réalisés le même jour dans `spring-react`. `update.json` : réalisé avec M6 dans l'outillage. Reste la migration de la cible.
- L'outillage écrit ces fichiers, personne ne les retouche à la main. Les empreintes le vérifient.
- **Une version « préparée » se refait** autant de fois qu'il le faut ; une seule existe à la fois, la suivante la remplace. **Déclarée « en service », elle ne bouge plus** ; une erreur se corrige par la version suivante.
- Toute version a son étape dans l'historique, même si le schéma ne change pas. Aujourd'hui un changement de circuit seul n'y laisse rien.
- La base garde la version et l'empreinte du modèle qu'elle sert (`defar_version`). L'application refuse une base qui n'est ni à la version attendue, ni à une version antérieure de la même suite (`base-inattendue`). *Écart retenu à la réalisation :* une base en avance dont les tables conviennent encore reste servie, avec un avertissement, comme avant : c'est ce qui permet de revenir à la version précédente sans restaurer. L'empreinte est inscrite, pas encore comparée au démarrage. Un environnement en retard passe toutes les versions dans l'ordre.
- Contrôles ajoutés : le `name` ne change pas (`nom-d-application-change`, DA-01) ; un modèle différent porte une version plus grande (`version-non-augmentee`).
- Poids : 64 Ko pour `gestion-salles`, 1 Mo pour `guichet-epreuve`, le plus gros projet. C'est acceptable dans Git.
- *Écarté :* s'appuyer sur les étiquettes Git. Un projet exporté sans son historique perdrait son point de départ (P-04), et l'analyste n'a pas à connaître Git (P-07).

### M2. `renames.json`

```json
{ "renames": [
  { "kind": "member", "module": "reservations", "entity": "Salle", "from": "capacite", "to": "places" },
  { "kind": "code", "module": "reservations", "enum": "StatutReservation", "from": "SOUMISE", "to": "DEPOSEE" }
] }
```

- Une ligne s'ajoute quand le renommage atteint le projet : publication d'un brouillon, ou acceptation directe. Un brouillon abandonné n'y laisse rien. Chaque version livrée archive la trace telle qu'elle était : une mise à jour ne rejoue que les lignes ajoutées depuis. *Écarté à la réalisation :* un champ `after` sur chaque ligne, faux dès qu'un brouillon ouvert avant une livraison est publié après elle.
- **Une seule source.** Les renommages faits avant ce fichier restent lus dans `.defar/propositions/`, avant lui ; les nouveaux ne sont que dans le fichier. `--renommages` disparaîtra avec le plan (M3).
- **Jamais deviné.** Si un champ disparaît et qu'un champ de même type apparaît, le plan pose la question : « « Places » remplace-t-il « Capacité » ? ». Un oui ajoute la ligne.
- **Deux branches Git.** Le fichier peut entrer en conflit. Le plan juge la suite et pose la question quand elle est ambiguë. *Écarté à la réalisation :* un refus du validateur (`renommage-incoherent`). Deux départs du même nom, un cycle ou une arrivée supprimée depuis sont légitimes quand un nom est réutilisé.
- Un module du catalogue porte son propre `renames.json`, à côté de son `module.json`. Réalisé le 22 décembre 2026 : ses lignes suivent celles du projet dans la trace que chaque version livrée archive, et une application qui monte de plusieurs versions d'un coup les rejoue toutes. Sans ce fichier, renommer un champ de `rh-socle` ferait perdre ce champ à toutes les applications. L'auteur du module l'écrit lui-même, puisque l'opération `renommer` ne touche pas au catalogue. Dans chaque projet, les écrans ou règles qui citent l'ancien nom restent à corriger ; le validateur les montre.

### M3. Un plan, calculé une fois

**Calcul réalisé le 22 décembre 2026** (`src/mise-a-jour/plan.js`) et affiché par `--preparer`. Un changement que le plan ne reconnaît pas demande une décision (`changement-non-reconnu`), jamais le silence. Reste le second contrôle : la cible ne compare pas encore sa migration au plan.

`npm run mettre-a-jour -- <projet> --preparer` compare la dernière version en service au modèle courant et rend `defar-mise-a-jour/1`. Chaque ligne nomme un élément du modèle, une phrase, un effet :

| Effet | Exemple |
|---|---|
| `none` | un écran modifié |
| `automatic` | champ facultatif ajouté, renommage tracé, code ajouté |
| `decision` | état retiré, champ devenu obligatoire, circuit modifié |
| `loss` | champ supprimé avec ses valeurs, après une décision qui le demande |

- Le plan est écrit en JavaScript, sans rien savoir de SQL ni de PostgreSQL (P-03). La cible traduit chaque ligne. `Migration.java` garde sa comparaison des schémas **comme second contrôle** : un écart qu'aucune ligne du plan n'explique arrête la fabrication.
- Le plan couvre ce que le schéma ne montre pas : circuits, transitions, paramètres, documents, minuteurs, services.
- Un changement venu du catalogue porte sa provenance : « `rh-socle` 1.6.0 → 1.7.0 » (MIG-04).

### M4. Refuser plutôt que mal faire

**Réalisée le 22 décembre 2026** (`CircuitsAuDemarrage`). Au démarrage, tout circuit ouvert doit retrouver sa définition : transition, circuit, nombre d'étapes, libellés, dans l'ordre, et un état d'où la transition part encore. Sinon l'application ne démarre pas et donne le nombre de circuits par définition manquante. C'est la garde qui ferme le défaut de la section 2, avant même que M7 sache faire mieux. Elle ne voit pas un changement d'approbateur ou de condition à libellés égaux : le plan (M3) le voit, et en fait une décision.

## 5. Décider

### M5. Renommer ce qui ne se renommait pas

| Sorte | Ce qui suit dans la base |
|---|---|
| Code d'énumération, état | la colonne et sa contrainte, les valeurs d'un paramètre, les états de l'historique |
| Transition, circuit, étape nommée | `defar_approbation`, `defar_historique` |
| Fonctionnalité | l'identifiant du workflow et celui des minuteurs, qui contiennent son nom |
| `job`, `service`, événement (étape 7) | `defar_minuteur`, `defar_appel`, `defar_evenement` ; l'exploitant renomme aussi les variables du service, le plan les cite |

**L'identifiant suit, le fait reste.** Un journal en ajout seul garde sa personne, sa date, son issue et ses **libellés d'alors**. Seuls changent les noms techniques qui servent à relire : sans cela, un document ne retrouverait plus le visa d'une étape renommée. C'est déjà la règle des membres renommés. Un changement de **libellé** seul n'est pas un renommage et ne touche pas la base.

Un code retiré puis rajouté, ou deux codes fusionnés, n'est pas un renommage : c'est une décision (M6).

### M6. Des choix, pas du SQL

**Réalisé le 22 décembre 2026 dans l'outillage** (`src/mise-a-jour/decisions.js`, `npm run mettre-a-jour -- <projet> --plan`, puis `--decider`) : chaque question du plan porte ses choix ; la réponse est contrôlée, puis enregistrée dans `update.json`. Précisions prises en réalisant :

- Une réponse vaut pour la question posée. Une nouvelle préparation la garde si la question n'a pas changé et si la valeur retenue convient encore ; sinon la question revient.
- `declarerEnService` refuse une version à laquelle il manque une réponse (`decisions-manquantes`).
- Une valeur fixe est contrôlée comme une saisie. Elle n'est offerte ni pour un champ unique, ni pour une relation. La valeur calculée est différée, jusqu'à un cas.
- Un changement que l'outil ne sait pas traduire offre un seul choix, le confier à un développeur ; un changement de droits ou de document se confirme.
- L'assistant n'a aucun outil pour décider : rien à lui refuser pour l'instant.
- **Dans `spring-react`** (`defar.socle.migrations.Decisions`), les réponses deviennent les instructions de la migration, refaite tant que la version n'est pas en service. Une question sans réponse y reste « À DÉCIDER » : la base ne perd rien parce que le plan aurait oublié une ligne.

| Changement | Choix offerts (le premier est proposé) |
|---|---|
| Champ retiré | **garder ses valeurs en base** · supprimer |
| Entité retirée | **garder la table** · supprimer |
| Champ devenu obligatoire, ou ajouté obligatoire | **laisser vide** (exigé à la prochaine modification) · une valeur fixe · une valeur calculée depuis l'enregistrement |
| Code retiré | *aucun choix proposé* : remplacer par un autre code · vider, si le champ est facultatif |
| État retiré | *aucun choix proposé* : déplacer vers un état (M8) |
| Type changé | convertir, si la conversion est dans la table fermée (entier vers décimal, tout vers texte, texte vers date ou nombre) |
| Champ devenu unique | *pas de choix* : les doublons se corrigent dans l'application en service, avant la mise à jour |
| Entité nouvellement cloisonnée | *aucun choix proposé* : structure lue par un chemin (`demandeur.structure`) · une structure nommée · laisser sans structure, vue des seuls rôles `all` |
| Circuit modifié | **finir comme prévu** · recommencer (M7) |
| Suppression logique retirée | *aucun choix proposé* : supprimer pour de bon · rendre visibles |

- **Sans réponse, pas de livraison.** Un choix proposé reste à confirmer. Une perte n'est jamais proposée et demande une confirmation à part.
- **L'analyste seul décide** (P-05). L'assistant peut expliquer et proposer ; `deciderMiseAJour` lui répond `reserve-a-l-analyste`, comme l'approbation d'un document. `update.json` garde l'auteur et la date.
- Une valeur calculée est une expression JSON Logic du sous-ensemble traduisible en base. Une valeur qui ne se convertit pas arrête la mise à jour entière ; la répétition l'aura comptée avant.
- **Échappatoire :** cible d'une relation, langue de l'application, conversion hors table. Un développeur écrit le SQL dans `releases/<version>/<cible>/`, et le bon le porte en réserve.
- *Écarté :* demander à l'analyste de trancher enregistrement par enregistrement. Une décision vaut pour tous ceux qu'elle touche ; les exceptions se corrigent avant, dans l'application.

## 6. Les demandes en cours

### M7. Un circuit finit comme il a commencé

**Réalisé le 22 décembre 2026 dans l'outillage et `spring-react`** (`src/mise-a-jour/circuits.js`). Trois précisions à la réalisation :

- la ligne du circuit ne retient une version que si l'analyste l'y laisse finir ; vide, elle suit la version servie. Les définitions gardées se recalculent depuis les archives, de version en version, et suivent les renommages ;
- les champs qu'une action exige sont ceux de la nouvelle version, puisque c'est son écran qui les demande ;
- « finir comme prévu » demande aussi que l'action et l'action de refus existent encore : sans elles, aucun écran ne permettrait de viser. Un circuit gardé que la version suivante bloque à son tour pose sa propre question.

Limites : renommer un rôle ou une règle ne laisse pas de trace ; un circuit qui les cite est donc vu comme changé, et ne peut pas finir comme prévu. Une définition gardée n'est pas encore retirée quand plus aucune demande ne la suit : il faut le compte de la répétition (M9).

*Ce qu'on voit.* Lundi, l'analyste ajoute le visa « Sécurité ». Les 12 demandes déjà soumises passent par le chef, le gestionnaire et le directeur, comme prévu à leur soumission. La treizième, soumise mardi, passe aussi par la sécurité.

**Ce qui est gardé** de la version d'ouverture : les étapes, leurs approbateurs, conditions et délais, les personnes écartées, la transition que le circuit franchit et ses effets, la transition de refus. **Ce qui suit la nouvelle version :** les écrans, les champs, les droits, le contenu des règles citées par leur nom et la valeur des paramètres. Le plan le dit quand une règle citée par un circuit ouvert a changé.

*Comment.* La ligne du circuit garde la version qui l'a ouvert. Le modèle résolu embarque, sous `formerCircuits`, les définitions des versions encore utiles, avec leurs noms mis à jour par `renames.json`. Capacité d'exécution `formerCircuits/1`, demandée seulement s'il y en a. Une ancienne définition s'enlève quand plus aucun circuit ouvert ne la demande : la répétition le compte.

**Quand ce n'est plus possible.** Si l'ancien circuit cite un rôle, un champ, une règle ou un état qui n'existe plus, « finir comme prévu » n'est pas offert, et le plan dit pourquoi.

**Recommencer**, sur décision, pour un visa imposé sans attendre. Le circuit ouvert est clos (`cancelled`, `closedBy: "update"`), un nouveau tour s'ouvre selon la nouvelle version, avec le même auteur. Les visas donnés restent à l'historique mais ne comptent plus. Le plan annonce combien de personnes devront viser de nouveau.

| Option écartée | Raison |
|---|---|
| Fondre l'ancien circuit dans le nouveau, en gardant les visas déjà donnés | il faut décider que deux étapes se valent ; c'est ce que fait par accident le défaut de la section 2 |
| Garder toute l'ancienne version de l'application à côté | deux jeux d'écrans, de champs et de droits sur une même base, pour quelques semaines de demandes |
| Attendre qu'aucun circuit ne soit ouvert | possible sur une petite application, jamais garanti ; l'exploitant peut toujours le choisir |

### M8. Un état retiré

**Réalisé le 22 décembre 2026 dans `spring-react`** (`defar.socle.migrations.EtatsDeplaces`, puis `defar.socle.processus.EtatsDeplacesAuDemarrage`). La migration change l'état, écrit l'entrée `migrated` et clôt le circuit ouvert. Le circuit que demande le nouvel état s'ouvre au premier démarrage, parce que ses approbateurs se calculent dans l'application ; redémarrer ne le rouvre pas. Un circuit dont toutes les étapes sont sans objet franchit sa transition à ce moment-là, comme à toute entrée dans l'état. Un enregistrement supprimé change d'état sans entrée.

*Ce qu'on voit.* « 37 demandes sont à l'état « Suspendue », que cette version retire. Où vont-elles ? » L'analyste répond « Annulée ».

- L'état est écrit **sans franchir de transition** : ni notification, ni événement, ni document, ni appel sortant. C'est la règle de la reprise.
- L'historique reçoit une entrée `migrated`, avec les deux états et leurs libellés, au nom de « Mise à jour 0.2.0 ». Ajout additif au contrat.
- Un circuit resté ouvert sur l'enregistrement est clos (`closedBy: "update"`). Si le nouvel état en ouvre un, il s'ouvre selon la nouvelle version. Son auteur est celui du dernier circuit, à défaut le créateur : sinon une personne pourrait approuver sa propre demande.
- Le plan avertit si un état non final n'a plus aucune sortie, ou si un enregistrement y resterait bloqué.

### Le reste de ce qui est en vol

| Élément | Sort |
|---|---|
| Événement non livré | livré à la nouvelle version ; sans abonné, il est clos, et la répétition le compte |
| Appel sortant en attente | envoyé tel quel ; `failed` si le service n'existe plus (déjà le cas) |
| Minuteur modifié | une échéance passée pendant l'arrêt est sautée, sans exécution (déjà le cas) ; le plan le dit |
| Brouillon saisi par un utilisateur | c'est un enregistrement comme un autre |
| Lot de reprise contrôlé, non appliqué | périmé : son empreinte de modèle ne correspond plus (déjà le cas) |

### M13. Le gabarit d'un document

La décision 4 du pilote veut que « le document reste vrai ». Une demande soumise sous l'ancien formulaire devrait donc sortir sur l'ancien gabarit. Le mécanisme de M7 s'y prête : l'ancienne définition et sa ressource voyagent sous `formerDocuments`. Il ne se réalise que sur un cas du temps 2. **D'ici là**, un gabarit ou une correspondance modifiés alors que des circuits ouverts mènent à sa production donnent une décision : accepter le nouveau gabarit pour ces demandes, ou attendre leur clôture. Un document déjà figé ne change jamais.

## 7. Passer en production

### M9. Répéter sur une copie

**Réalisé le 22 décembre 2026** (`src/mise-a-jour/repetition.js`, `defar.socle.processus.Repetition`, `exploitation/repeter.sh`). Trois précisions :

- La commande est un script livré avec l'application, `exploitation/repeter.sh <sauvegarde> <livraison>`, et non `mettre-a-jour --repeter` : l'exploitant n'a ni le dépôt defar ni les outils PostgreSQL.
- C'est la nouvelle version elle-même qui migre, compte et relit, sous le profil `repetition`, puis s'arrête. La fabrication lui joint ce qu'il y a à compter (`defar/repetition.json`).
- Un état sans sortie est rapporté sans faire échouer : il l'était déjà avant, ou l'analyste l'a accepté.

Le compte rendu se dépose dans le studio ou par `mettre-a-jour --repetition <fichier>`. Sa forme est fermée : un texte de plus le fait refuser. Il attend dans `releases/rehearsal.json`, puis suit la version à sa mise en service, qu'il conditionne ; `--sans-repetition "<motif>"` s'en passe, et le motif reste avec la version.


`npm run mettre-a-jour -- <projet> --repeter <sauvegarde>`, chez l'exploitant :

1. crée une base neuve et y restaure la sauvegarde. La commande prend un **fichier**, pas une adresse : elle ne peut pas viser la production, et elle éprouve la sauvegarde au passage ;
2. applique la mise à jour et mesure sa durée ;
3. démarre la nouvelle version sur la copie, **sans envoi** : ni livraison, ni minuteur, ni appel sortant, ni notification ;
4. contrôle, puis supprime la copie.

| Contrôle | Attendu |
|---|---|
| Enregistrements par entité, avant et après | égaux, sauf perte décidée |
| Circuits ouverts | tous rattachés à une définition ; avant = après + recommencés + clos par déplacement |
| « Mes tâches » et la fiche de chaque dossier en cours | se lisent sans erreur |
| État non final | au moins une sortie |
| Décisions | nombre d'enregistrements touchés par chacune ; aucun reste |

Le compte rendu, `defar-repetition/1`, porte l'empreinte du plan, des nombres et des durées, **jamais une valeur**. Il peut revenir à l'analyste ; la sauvegarde, elle, reste chez l'exploitant et ne va jamais à une IA ([`usage-ia.md`](usage-ia.md), niveau 3). Refaire le plan périme le compte rendu.

**Obligatoire** dès qu'une version en service a des données. L'exploitant peut livrer sans, avec un motif, et le bon le porte en réserve.

### M10. Un arrêt court

**Réalisé le 22 décembre 2026** par `exploitation/installer-version.sh` ([`livraison.md`](livraison.md), lot L4), qui sauvegarde, met en service et sait revenir. La répétition donne la durée ; le bon dit ce que coûte un retour.


Arrêter, sauvegarder, mettre à jour, vérifier, rouvrir. La répétition donne la durée à annoncer. La migration reste une seule transaction : un échec laisse la base intacte et l'ancienne version redémarre. Une fois la nouvelle version ouverte, revenir en arrière veut dire restaurer la sauvegarde et **perdre les saisies faites depuis** : c'est écrit au bon, pas présenté comme automatique (P-18).

*Écarté :* la mise à jour sans arrêt, avec deux versions sur la même base. Aucune application interne visée ne la demande.

### M11. Preuves et bon

**Réalisé le 22 décembre 2026** : section du bon (`src/fabrication/bon-mise-a-jour.js`) et scénarios de mise à jour (`src/mise-a-jour/scenarios.js`, [`scenarios.md`](scenarios.md)). Deux écarts avec ce qui suit :

- Les scénarios vivent dans `releases/scenarios.json`, pas à côté des autres. Ils ne valent que pour une mise à jour et leurs premières étapes portent les noms de la version en service, qu'un renommage du projet ne doit pas réécrire ; ils suivent la version à sa mise en service.
- La version de départ se rejoue avec le jeu d'essai archivé avec elle (`releases/<version>/trial.json`), mais avec les parties à implémenter du projet courant : l'archive ne les garde pas.


- **Scénario de mise à jour**, à côté des autres : des étapes jouées sur la version en service, puis `"update": true`, puis des étapes et des constats sur la nouvelle. La chaîne le joue sur la vraie cible, base comprise. Il est obligatoire pour chaque circuit modifié ou état retiré, sinon réserve.
- La référence n'a pas de migration, et n'en aura pas : son modèle ne change jamais en service. Elle exécute `formerCircuits` pour rester l'oracle des étapes d'après.
- **Section « Mise à jour » du bon :** version de départ, renommages, décisions avec leur auteur, pertes, scénarios joués, répétition faite ou non. La ligne « Migration des données » quitte « Hors du champ » ; y restent les volumes et la qualité des données réelles.

## 8. Dans le studio

### M12. « Effet sur les données »

Un onglet de la revue d'un brouillon et de la préparation d'une version : un résumé (« 3 changements automatiques, 1 décision à prendre, aucune perte »), puis les lignes du plan par entité, avec leur choix guidé. Les nombres viennent du dernier compte rendu de répétition ; sans lui, l'onglet le dit et n'invente rien.

**Réalisé le 22 décembre 2026**, selon la maquette UX-D validée ([`design/maquettes/UX-D/`](design/maquettes/UX-D/README.md)) : `src/studio/mise-a-jour.js`, `client/effet-donnees.js`, `client/vue-versions.js`.

- L'onglet « Effet sur les données » paraît dans la relecture d'un brouillon dès qu'une version est en service. La page « Versions livrées » suit la préparation : ce qui change, les décisions, le numéro et la préparation. Sans brouillon ouvert, on décide depuis `#/livrees/effet`.
- Une réponse donnée dans le studio est gardée dans `releases/decisions.json`, avant toute préparation ; la préparation la range dans `update.json` et retire ce fichier. Une réponse changée ensuite fait dire que la version est à préparer de nouveau.
- Le studio refuse de préparer tant qu'une question attend. La commande, elle, prépare et liste les questions ; la mise en service reste refusée dans les deux cas.
- Dans le Studio Web, un concepteur décide et un responsable prépare ; la décision porte le nom de la personne connectée. L'assistant n'a aucun outil pour décider.
- Restent, avec la répétition (M9) : le nombre d'enregistrements touchés et le dépôt du compte rendu. D'ici là, l'écran dit que ces nombres sont inconnus.

**Une décision en attente bloque la version, pas le brouillon.** L'analyste publie son travail en plusieurs brouillons et tranche une fois, à la préparation. Le brief UX-D ([`consolidation/F-plan-ux-ui.md`](consolidation/F-plan-ux-ui.md), section 6) est corrigé en ce sens. Sa maquette est validée par Ismaël avant tout code d'écran.

## 9. Ce que le pilote peut remettre en cause

Le pilote est reporté après la fin du produit : ces points s'éprouvent d'ici là sur des données fictives, et se relisent avec le pilote. Les plus fragiles d'abord :

| Décision | Ce qui la ferait changer |
|---|---|
| M7, finir comme prévu | l'analyste ou la structure qui valide s'attend à ce qu'un nouveau visa vaille tout de suite pour tous : « recommencer » deviendrait le choix proposé |
| M7, les règles suivent la nouvelle version | un seuil changé pendant qu'une demande attend choque ses utilisateurs : il faudrait figer aussi le contenu des règles |
| M13, gabarit différé | le temps 2 change un gabarit avec des demandes en cours : l'étape 7 passe avant l'étape 6 |
| M6, liste des choix | un changement fréquent n'y est pas, ou l'analyste ne comprend pas la question sans aide |
| M5, sortes renommables | l'analyste renomme surtout des écrans ou des fonctionnalités, pas des états |
| Plan par entité | le chantier 22 (membres communs à plusieurs formulaires) demande une décision pour dix formulaires à la fois |
| M9, répétition obligatoire | l'exploitant n'a pas la place d'une seconde base sur son serveur, ou répéter lui coûte plus qu'il n'y gagne sur une petite mise à jour |

**Ce que le pilote ne dira pas**, étant fictif (DA-22) : l'état de vraies données (doublons, champs vides), les volumes, la durée d'un arrêt. Ces points passent au L4.

**Ce qu'on lui demandera :** à la fin du temps 1, garder le projet tel que livré et une sauvegarde de sa base, avec au moins une demande à chaque étape de chaque circuit. Le passage au temps 2 devient le premier cas réel de ce chantier.

## 10. Étapes de réalisation

1. **Voir et refuser** (M1 à M4) : archive, `renames.json`, plan, garde des circuits ouverts. Utile seule : elle supprime le visa faux. M4 est faite. M2 aussi, le 22 décembre 2026 : l'opération `renommer` écrit elle-même la ligne, qui suit le brouillon. M1 l'est dans l'outillage (section 4). M3 se calcule et s'affiche. La part de M1 dans la base l'est aussi. Les renommages d'un module du catalogue aussi (M2). Reste le second contrôle de M3 par la cible.
2. **Renommer** (M5), une sorte à la fois : codes et états, transitions, circuits et étapes, fonctionnalités. Codes et états faits le 22 décembre 2026, dans l'outillage et dans `spring-react` ; un événement ou un appel en attente garde l'ancien code dans son contenu, la migration le signale. Le renommage d'une reprise de données, que la cible savait suivre mais que la trace ne transmettait pas, part désormais avec les autres. Transitions, circuits et étapes nommées faits le même jour, des deux côtés : une demande en cours finit sous les nouveaux noms. Fonctionnalités faites le même jour, des deux côtés. `job`, `service` et événements viennent à l'étape 7.
3. **Décider** (M6, M8) : `update.json`, traduction par `spring-react`, entrée `migrated`. Fait le 22 décembre 2026.
4. **Finir comme prévu** (M7), dans `spring-react`. Fait le 22 décembre 2026. Le moteur de référence n'a pas de version précédente : il ne connaît pas les circuits gardés.
5. **Répéter et prouver** (M9 à M11). Fait le 22 décembre 2026.
6. **Studio** (M12), après la maquette UX-D. Fait le 22 décembre 2026 ; le compte rendu de répétition s'y dépose et donne les nombres.
7. **Sur un cas :** gabarits (M13), renommage de `job`, `service` et événements.

**Risque levé à l'étape 4 :** la forme résolue d'un ancien circuit suit les renommages sans sa source (`src/mise-a-jour/noms.js`).

### Preuves attendues

- Vecteurs `tests/vecteurs/mise-a-jour.json` : deux modèles et une trace donnent un plan. Un cas par ligne de M6, un par sorte de M5, une chaîne A → B → C, un nom réutilisé, deux noms échangés.
- Les quatre cas de la section 2 en tests permanents, sur PostgreSQL. Les deux premiers donnent une demande qui finit avec ses trois visas ; un mutant qui relit le modèle courant doit échouer.
- Un projet cloné, sans `.defar/`, migre ses renommages sans décision (critère de MIG-01).
- Une coupure au milieu de la migration, puis un redémarrage : base intacte, seconde tentative réussie. **Fait** (`MigrationTest`).
- `rh-socle` monté d'une version sur deux projets (MIG-04). **Fait**, avec le point suivant (`cibles/spring-react/outils/mise-a-jour-bout-en-bout.mjs`).
- `epreuve-documents` et `pilote-formulaires` en deux versions, avec leurs scénarios de mise à jour, en CI. **Fait** : une demande en cours finit, et le bon de sortie se produit après la mise à jour.

## 11. Grille EXT-02, principes et points à revoir

| Question | Réponse |
|---|---|
| Un mécanisme existant suffit-il ? | En partie : renommage tracé, comparaison des schémas, refus de démarrer sont gardés. Rien ne traite les circuits ouverts ni ne garde la version en service. |
| Besoin récurrent ? | Oui : toute application, à chaque version. |
| Compris sans code ? | Oui : « où vont ces 37 demandes ? ». À vérifier au pilote. |
| Portable et testable ? | Le plan est commun à toutes les cibles, avec ses vecteurs ; la traduction appartient à chacune. |
| Migrations, sécurité, petites applications ? | Rien à activer. Sans version livrée, aucun fichier ni aucune question. Les droits ne changent pas. |
| Principes | P-18 d'abord ; P-03, P-04 (tout voyage avec le projet), P-05, P-07, P-14 (répétition isolée), P-16, P-17. **Aucun principe n'est modifié.** |

Ce qu'Ismaël peut vouloir revoir :

1. **Finir comme prévu, par défaut** (M7). C'est sa décision du 8 décembre, précisée : le circuit et ses effets sont gardés, pas les écrans ni les champs.
2. **Arrêt court accepté** (M10). Une mise à jour sans arrêt serait un autre chantier.
3. **Répétition obligatoire** (M9). Elle demande un geste de plus à l'exploitant à chaque version.
4. **Le modèle livré est archivé dans le projet** (M1), jusqu'à 1 Mo par version.
