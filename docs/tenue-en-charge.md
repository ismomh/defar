# Tenue en charge d'une application fabriquée (`spring-react`)

> **Statut :** réalisé le 22 décembre 2026 (lot L4, chantier 10, DA-31). Cible donnée par Ismaël le même jour : **10 personnes en même temps et 100 000 demandes par an, par application**.

## 1. Résultat

La cible est tenue, à une liste près dans un cas extrême, sur une base qui porte **trois ans** de demandes fictives (près de 300 000 demandes, 1,3 Go) et une machine de 4 processeurs partagée entre la base, l'application (1 Go de mémoire) et le banc.

| Mesure du 22 décembre 2026 | Formulaires (`pilote-formulaires`) | Demandes cloisonnées par structure (`epreuve-cloisonnement`) |
|---|---|---|
| Dix personnes **sans aucune pause** | 26 opérations sur 26 sous les seuils ; la plus lente, la recherche dans une liste de 135 000 demandes : 278 ms (p95) | 25 sur 26 ; au-delà : la liste d'un gestionnaire de site, 722 ms (p95) pour 500 |
| Dix personnes, **1 s de pause** avant chaque appel | non mesuré, plus facile | 25 sur 26 ; la même liste : 612 ms (p95) ; toutes les autres sous 150 ms |
| Débit sans pause | 222 appels et 7,4 demandes créées par seconde | 152 appels et 7 demandes créées par seconde |
| Démarrage sur la base pleine | 5 s | 5,5 s |
| Erreurs | 0 | 0 |

100 000 demandes par an font environ 50 demandes par heure ouvrée. Sans pause, l'application en crée plus de 20 000 à l'heure, en répondant à tout le reste.

**La liste au-dessus du seuil.** Un gestionnaire voit les demandes de son site et celles dont il a été approbateur. Dans la base du banc, deux gestionnaires se partagent toutes les approbations : chacun en a signé 147 000. Compter sa liste demande de réunir les deux ensembles, soit 0,3 s de calcul avant tout le reste. Un premier passage avec pauses l'avait donnée à 422 ms, le suivant à 612 : elle est à la limite, donc comptée comme non tenue. Le cas suppose une personne qui signe près de 200 demandes par jour ouvré ; un gestionnaire ordinaire en est loin. S'il se présente, la piste est un nombre total approché au-delà d'un plafond, ce qui change le contrat.

## 2. Seuils

Fixés **avant la première mesure**, dans `cibles/spring-react/outils/banc-charge/seuils.mjs`, et jamais relevés depuis.

| | 95 % des appels | Tous les appels |
|---|---|---|
| Lecture (liste, fiche, compteur, tâches) | 500 ms | 3 s |
| Écriture (créer, soumettre, valider) | 1 s | 3 s |

Aucune erreur, ni reçue ni au journal ; démarrage en moins de 60 s sur la base pleine.

## 3. Ce que fait le banc

`cibles/spring-react/outils/banc-charge/banc.mjs`, sans dépendance de plus :

1. fabrique l'application **en production** (jetons signés, migrations, annuaire persistant, reprise périodique) ;
2. crée par l'API un annuaire et quelques demandes modèles dans chaque état, puis les recopie en SQL avec leurs circuits, leur historique, leurs notifications et leurs événements, répartis sur les années et entre 3 000 agents. **Toutes les données sont fictives** ;
3. redémarre l'application sur la base pleine et fait travailler dix personnes, avec les appels que fait le client web : agents qui déposent, responsables qui visent, services qui traitent ;
4. compare chaque opération aux seuils et sort en erreur si l'un est dépassé.

```bash
cibles/spring-react/outils/postgres-local.sh demarrer
node cibles/spring-react/outils/banc-charge/banc.mjs --rapport /tmp/charge.json
node cibles/spring-react/outils/banc-charge/banc.mjs --projet epreuve-cloisonnement --pause 1
```

Compter trois à quatre minutes. `--garder-la-base` réutilise la base remplie, `--sans-construire` l'application. Le banc ne tourne pas dans l'intégration continue : ses durées dépendent de la machine. Ce qui n'en dépend pas y est vérifié à chaque modification par `TenueEnChargeTest` : le nombre de requêtes d'une page est le même pour 3 ou 12 lignes, les compteurs et les pages disent la même chose que la liste entière.

## 4. Ce que la première mesure a trouvé, et ce qui a changé

Avant correction, quatre opérations dépassaient le seuil : le compteur des notifications (p95 1 517 ms), le compteur des tâches (1 054), « mes tâches » (1 030) et « mes demandes » (721), avec 158 requêtes SQL par appel. Le banc demandait alors des listes presque vides aux services traitants (le paramètre `screen` imposait le filtre d'un onglet réservé à d'autres rôles) : elles n'ont pas de mesure « avant ». Il refuse maintenant une liste vide là où elle devrait être pleine.

| Cause | Correction dans le socle |
|---|---|
| Tous les circuits ouverts, et leurs enregistrements un par un, lus pour trouver les tâches d'une personne | La base retient les circuits qui l'attendent (index `ix_defar_approbation_etapes`), puis les enregistrements sont lus ensemble |
| Toutes les notifications d'une personne lues pour les compter ou en montrer vingt | Comptées et paginées en base (`ix_defar_notification_boite`, `ix_defar_notification_non_lues`) |
| Une lecture par lien, par circuit et par tour de circuit pour chaque ligne d'une page (PERF-02) | Lus en une fois pour la page : `Magasin.precharger`, `Moteur.prechargerLesLiens`, `prechargerLesCircuits`. Les droits se jugent ensuite comme avant, ligne par ligne |
| Après cinq exécutions, PostgreSQL gardait un plan général, mauvais pour qui a peu de lignes | `plan_cache_mode = force_custom_plan` sur chaque connexion |
| La base croyait qu'une lecture dispersée coûte quatre fois une lecture suivie, et relisait tout | `random_page_cost = 1.1` sur chaque connexion, le réglage d'un disque sans plateau |
| Pour trouver une page, tout était calculé pour chaque ligne passée | Les identifiants de la page d'abord, depuis le bout de la liste le plus proche ; le reste pour ces lignes seulement (`Requete.sourceDeLaPage`) |
| Une recherche lisait la table deux fois, pour compter puis pour montrer | Un seul passage (`Magasin.chercher`) |

Les tables du système passent en **version 10**. La migration n'ajoute que des index, sans décision à prendre ; sur la base du banc elle a pris moins de 2 s.

Le contrat de l'API ne change pas.

## 5. Export d'un tableau

L'export Excel ou CSV fait par le serveur (`conception-rapports.md`, étape 1) a été essayé sur la même base, avec les corrections de ce document :

| Essai | Résultat |
|---|---|
| Liste entière du service du personnel, 125 998 demandes | refusée en 0,1 s, avec les deux nombres et le conseil d'ajouter une période |
| 19 940 demandes, cinq mois et demi | Excel ou CSV en 0,7 à 1,7 s, fichier de 0,6 Mo (Excel) ou 1,7 Mo (CSV) |
| Trois de ces exports en même temps | 1,2 s |

**La borne de 20 000 lignes est confirmée** : l'application la tient avec 512 Mo de mémoire comme avec 1 Go. À 100 000 demandes par an, elle couvre un peu plus de cinq mois du formulaire le plus demandé (45 000 par an).

## 5 bis. Délais par étape

Le tableau des délais par étape (`conception-rapports.md`, étape 2) lit toutes les décisions des demandes visibles. Essayé le 22 décembre 2026 sur les demandes cloisonnées, 1 s de pause, sans choisir de période, soit 291 000 décisions sur trois ans (`--projet epreuve-cloisonnement --pause 1 --delais`) :

| Qui regarde | Médiane | Le plus lent |
|---|---|---|
| Une structure | 47 ms | 190 ms |
| Une structure et celles du dessous | 367 ms | 612 ms |
| Toutes les structures | 343 ms | 480 ms |

Un cas dépasse donc le seuil de 500 ms des lectures, sur six appels mesurés. Les seuils n'ont pas été relevés, et cette mesure est à part (`--delais`) : un tableau de bord s'ouvre bien moins souvent que ces lecteurs ne le demandent. Un index couvrant a été essayé : il ne gagne que 14 % (320 ms contre 278 pour la requête seule) et pèse 70 Mo, il n'est pas retenu. Sans `--delais`, le parcours habituel tient tous ses seuils avec cette version du socle.

## 5 ter. Journal des modifications

Un objet suivi écrit une ligne de plus à chaque création, modification et suppression (`conception-journal-probant.md`). Mesuré le 22 décembre 2026 sur les demandes cloisonnées et leurs lignes, avec le journal puis sans lui (`--sans-journal`, le même projet dont rien n'est suivi), trois ans de demandes dans les deux cas, soit 588 000 entrées au journal :

| Médiane | Avec le journal | Sans |
|---|---|---|
| Créer une demande, 1 s de pause | 16 ms | 15 ms |
| La modifier, 1 s de pause | 14 ms | 13 ms |
| La soumettre, 1 s de pause | 20 ms | 19 ms |
| Créer une demande, sans aucune pause (deux passages) | 68 ms | 59 et 64 ms |
| Débit sans pause (deux passages) | 186 et 188 appels par seconde | 203 et 196 |
| Taille de la base | 1 433 Mo | 1 117 Mo |

**Une écriture suivie coûte environ 1 ms de plus**, et la pleine charge perd de l'ordre de 6 % de débit, à peine plus que l'écart entre deux passages. Aucun seuil n'est franchi à cause du journal : la seule opération au-dessus, la liste d'un gestionnaire de site, l'est avec ou sans lui. Un premier passage de 45 s, sur une base juste remplie, a donné un seul appel à 710 ms parmi les 13 d'une autre liste (dernière page des demandes d'une structure) ; les cinq passages suivants ne l'ont pas revu. Lire les modifications d'une demande prend 7 ms (28 sans pause), la page des suppressions et des exports 5 ms (22 sans pause), sur un journal qui n'en compte presque aucune.

**Le journal pèse surtout sur le disque** : environ 105 Mo par an pour 100 000 demandes d'une ligne chacune, plus ce que pèsent les corrections. Il n'est jamais purgé : à compter dans la place du serveur et des sauvegardes.

## 6. Ce que la mesure ne dit pas

- Les pièces jointes, les documents PDF et les appels à d'autres systèmes ne sont pas dans les parcours.
- Une seule instance de l'application, sans mandataire HTTPS ni réseau entre la personne et le serveur.
- Un filtre ou un tri sur un attribut calculé se fait en mémoire, avec son plafond de 10 000 lignes : à ce volume il demande un filtre de plus.
- Le coût des conditions d'affichage sur un écran très riche (PERF-04) n'est pas mesuré à part.
- Le serveur réel n'est pas connu : rejouer le banc sur lui avant la première mise en service.
