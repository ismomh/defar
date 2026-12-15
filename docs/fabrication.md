# Chaîne de fabrication

La chaîne mène un projet du modèle à l'application vérifiée, puis écrit le **bon de livraison**. C'est un programme ordinaire : aucune IA n'y décide de rien. Personne ne relit le code produit ; on relit le modèle, les scénarios et le bon. Le principe est posé dans [`orientation.md`](orientation.md) ; ce document décrit ce qui est construit.

```
npm run fabriquer -- <projet> [--catalogue <dossier>] [--cible reference|spring-react|dotnet-react]
                              [--sortie <dossier>] [--jusqu-a <rang>] [--json]
```

La commande rend `1` quand le verdict est « non conforme », `0` sinon. Avec `--sortie`, l'application est assemblée dans `<sortie>/application` et le bon est écrit dans `<sortie>/bon-de-livraison.json` et `<sortie>/bon-de-livraison.md`.

## Les rangs de vérification

Chaque rang est un contrôle. Un rang qui échoue se lit sur le bon ; un rang qui n'a pas été exécuté compte comme **non vérifié**, et le bon le dit.

| Rang | Contrôle | Ce qu'il établit |
|---|---|---|
| 0 | Modèle valide | Les schémas et le validateur global n'ont aucune erreur (une notion différée bloquante, `notion-differee`, en serait une ; la table n'en compte plus aucune depuis que `behaviors.dataScope` est exécuté, chantier 4). Les avertissements deviennent des réserves ; le relevé des capacités passe au bon (`capacites`, `differees`). |
| 1 | Scénarios sur l'exécution de référence | Le modèle dit bien ce que l'analyste attend : tous les scénarios passent sur le moteur de référence. Une partie à implémenter sans implémentation de référence est un échec. |
| 2 | Assemblage, construction, démarrage | La cible exécute toutes les capacités que requiert le modèle (sinon rien n'est assemblé) ; elle produit une application qui démarre en mode essai, et qui refuse d'y démarrer avec l'adresse d'un service. |
| 3 | Scénarios rejoués par l'API | Les mêmes scénarios, en boîte noire, sur l'application réelle. |
| 4 | Contrôles dérivés du modèle | Ce que le modèle implique sans qu'un analyste l'écrive (voir plus bas). |
| 5 | Parties à implémenter | Chaque partie est présente, et vérifiée par des scénarios dont au moins un tenu à l'écart. |

Les rangs 0, 1 et 2 arrêtent la chaîne quand ils échouent : sans modèle valide, sans attendu clair ou sans application, la suite n'a pas de sens. Une fois l'application démarrée, les rangs 3, 4 et 5 sont tous joués, pour que le bon dise tout ce qui ne va pas en une seule passe.

**Capacités.** Un modèle résolu en `defar-modele/2` liste les capacités qu'il requiert (`timers/1`, `services/1`, `systemTransitions/1`, `element:…` ; [`modele-resolu.md`](modele-resolu.md)). Le rang 2 les compare, **avant d'assembler**, à celles que la cible déclare (`capacites`) : une capacité absente fait échouer le rang (« la cible dotnet-react ne sait pas exécuter services/1, systemTransitions/1, timers/1 : capacités requises par le modèle (defar-modele/2) ; rien n'est assemblé »), donc le bon est « non conforme ». Une cible qui ne déclare rien n'exécute que `defar-modele/1`. Un modèle `/1` ne requiert rien : rien ne change pour lui.

**Historique des actes.** Les constats `history` des scénarios ([`scenarios.md`](scenarios.md)) lisent le journal des actes du cycle de vie (`GET …/{id}/_history`, [`execution.md`](execution.md), « Historique »). Le rang 1 les vérifie toujours, sur la référence. Le rang 3 ne les rejoue que sur une cible qui déclare `historique: true` (`reference` et `spring-react`, depuis l'étape 2 du chantier 18, `docs/conception-documents.md`) ; sur une autre, ils sont laissés de côté, comptés (`historiqueNonRejoue` du bilan) et le bon porte une réserve : « Historique : N constat(s) history des scénarios non rejoué(s) sur la cible « … », qui ne déclare pas servir l'historique des actes du cycle de vie (contrat `historique` des cibles) ; ils sont vérifiés par la référence au rang 1. » C'est le cas de `dotnet-react`, en pause. Au rang 4, la famille `historique` vérifie le journal en boîte noire (ci-dessous).

**Refus de démarrer avec une adresse de service.** À l'essai, aucun appel sortant ne part ([`execution.md`](execution.md), « Simulateur »). Pour un modèle qui déclare des services, le rang 2 démarre d'abord l'application en mode essai par **chacune** des voies de configuration que déclare la cible (`voiesDeConfiguration`), deux fois, avec une configuration de production **complète et factice** : les secrets obligatoires seuls (`…__JETON`, `…__CLE`, identifiants : `valeur-factice`), avec lesquels elle doit démarrer (elle est arrêtée aussitôt) ; puis les mêmes avec une adresse factice (`DEFAR_SERVICE__…__URL=https://service-factice.invalid`), qu'elle doit refuser **en nommant la variable de l'adresse**. Ainsi le refus ne peut avoir d'autre cause : ni un port occupé, ni le contrôle de complétude de la production (un jeton obligatoire quand l'adresse est donnée), qui ferait aussi nommer l'adresse sans prouver la règle de l'essai. Une application qui démarre, ou une cible à services sans voie déclarée, fait échouer le rang. Les voies vérifiées sont dans `details.refusAvecAdresse` du rang 2.

Le rang 6 d'`orientation.md` (parcours de l'interface dans un navigateur) n'appartient pas à la chaîne d'une application : l'interface est générique, elle se vérifie une fois pour toutes par ses propres tests (`clients/web`). Le bon le rappelle dans « Hors du champ ».

## Contrôles dérivés du modèle

`src/fabrication/controles.js` déduit du seul modèle résolu des vérifications en boîte noire, jouées par l'API en mode essai avec les personas du jeu d'essai. Elles ne remplacent pas les scénarios : elles ratissent ce que personne n'écrit à la main, refus compris.

Les contrôles sont rangés par famille, un module par famille dans `src/fabrication/controles/` (`anonyme.js`, `droits.js`, `cloisonnement.js`, `portee.js`, `transitions.js`, `validation.js`, `agregats.js`, `calendriers.js`, `assistants.js`, `minuteurs.js`, `appels.js`, `reference.js`). Chacun exporte une fonction `async (contexte) => void`. Le contexte est construit une fois par `creerContexte` (`controles/contexte.js`) et porte ce qui dépend du transport et de l'essai en cours : le modèle, le jeu d'essai, les personas (avec leurs rôles de module : `inclus`, ceux de leurs rôles applicatifs, et `module`, ceux qui **valent** pour eux, les rôles réservés à une structure à laquelle ils ne sont pas rattachés retirés, calculés sur le jeu d'essai par `controles/rattachements.js` ; toutes les familles raisonnent sur `module`), l'organigramme du jeu d'essai (`organigramme`, `null` sans organisation), les entités, `appel` (le transport de l'application) et `reference` (celui de l'exécution de référence, `null` sans oracle), tous deux enveloppés pour ne jamais lever (une application injoignable répond `{ status: 0 }`), `noter(description, ok, detail)`, `reinitialiser({ services })` (jeu d'essai de l'application, avec des simulations de services facultatives), `reinitialiserReference()` et `lister(persona, entité[, transport])` (chez l'application par défaut, chez la référence si on lui passe `reference`). `creerContexte` tient aussi le tableau `controles` des contrôles notés et un `noter(famille, …)` à quatre arguments : `jouerControles` les garde pour le bilan et passe à chaque famille un `noter` à trois arguments, déjà lié au nom de sa ligne du registre ; une famille ne lit ni n'écrit `controles`. Les aides pures s'importent de `contexte.js` : `dire` (une réponse en clair), `cheminDe`, droits d'un persona sur une entité, niveau maximal sur un membre, atteinte par composition, parcours d'un arbre d'écran (`parcourirEcran(contenu, { retenu, elaguer })`, sur lequel reposent les composants agrégés ou nommés et les nœuds de la famille `portee`), requête d'agrégat, réponse sans identifiants, premier écart ; celles d'une seule famille restent dans son module. `src/fabrication/controles.js` reste le point d'entrée (`jouerControles`, `rapportControles`, `FAMILLES`) : il tient le registre ordonné des familles `FAMILLES_JOUEES` (nom, titre du compte rendu, fonction), dont l'ordre est celui du jeu et du rapport, et dont `FAMILLES` est dérivé.

**Ajouter une famille** : un fichier dans `src/fabrication/controles/` qui exporte sa fonction, puis une ligne au registre `FAMILLES_JOUEES` de `controles.js`, à sa place dans l'ordre, et une ligne au tableau ci-dessous. Le nom de la famille ne s'écrit que dans le registre : la famille note par `noter(description, ok, detail)`, et ses contrôles sont rangés et rapportés sous ce nom. Une famille qui ne concerne que certains modèles décide elle-même de ne rien jouer (`minuteurs` sans minuteur, `appels` sans réaction `callService`, `reference` sans oracle). Elle ne suppose rien de l'état laissé par la précédente, que le filtre `familles` peut retirer : elle commence par réinitialiser le jeu d'essai, ou réinitialise avant chaque élément qu'elle exerce (`minuteurs`, `transitions`, `appels`), et après toute écriture réussie ; `jouerControles` fait une dernière réinitialisation à la fin. Une famille qui a besoin d'un autre état initial (des valeurs de paramètres, par exemple) étend `reinitialiser` dans `contexte.js`, par une clé nommée de plus, sans rien envoyer quand elle n'est pas donnée. Chacun de ses contrôles se vérifie par mutation dans `tests/fabrication*.test.js` : un modèle ou un moteur altéré, joué avec `familles: ['<nom>']`, doit faire échouer le contrôle attendu, et le modèle intact le passer.

| Famille | Ce qui est vérifié |
|---|---|
| `anonyme` | Rien n'est servi sans authentification (`401`), sauf `/api/meta/public`. |
| `droits` | Pour chaque persona et chaque entité : présence dans les métadonnées, liste servie ou refusée (`403`), chaque attribut présent ou absent et annoncé en lecture ou en écriture, attribut de niveau `none` jamais servi, valeurs par défaut et création accordées ou refusées. |
| `cloisonnement` | Ce qu'une liste ne montre pas à un persona lui est refusé en accès direct : lecture, modification, transition, suppression (`404`, ou `403` sans aucun droit sur l'entité). |
| `portee` | Pour un modèle qui a des rôles réservés à une structure (`for`, [`conception-cloisonnement.md`](conception-cloisonnement.md), section 10). Les attendus se calculent sur le jeu d'essai (`controles/rattachements.js` : rattachement de chaque persona par sa fiche, structure par sa clé, descendants par `parent`), jamais en interrogeant un moteur. Pour chaque persona : `moduleRoles` de `/api/meta/session` exactement les rôles qui valent pour lui ; fonctionnalités de `/api/meta/app` ; nœuds `roles` des écrans servis ; conditions `hasRole` (`POST …/conditions`) ; API déclarées de type liste (`200` ou `403`) ; `editable` des paramètres dont l'écriture revient à un rôle réservé. Pour chaque transition d'un rôle réservé : annoncée ou retirée dans `_allowed.transitions`, refusée (`403`) à qui le rôle ne vaut pas. Pour chaque circuit dont l'approbateur est un rôle réservé (désigné par `{ role }` ou par une règle `roleMembers`) : approbateurs attendus (`POST /api/essai/observer`, `awaiting`) exactement les porteurs pour qui le rôle vaut, l'auteur écarté ; un approbateur muté hors de la structure après l'ouverture du circuit (par un persona qui écrit les rattachements) ne décide plus (tâche retirée, `canDecide` faux, décision refusée en `403`) ; si l'étape s'escalade vers un rôle réservé (`timeout`, `escalateTo`), l'horloge d'essai avancée du délai (`POST /api/essai/horloge`), les attendus s'y ajoutent exactement les porteurs pour qui il vaut. Pour chaque notification d'une transition (`onComplete`, `notify.to.role`) adressée à un rôle réservé : destinataires (`GET /api/essai/notifications`) exactement ses porteurs pour qui il vaut. Écriture de l'organisation : son propre rattachement refusé (`403`), ni par la relation, ni en changeant l'identifiant de connexion de sa fiche, ni en donnant le sien à une autre fiche ; pour chaque persona qui écrit les structures, renommer la structure de son rattachement, renommer une structure que désigne un rôle réservé qu'il porte, déplacer une structure dont son rattachement dépend, refusés (`403`) ; un rattachement changé par un rôle transverse vaut dès la requête suivante ; une boucle dans `parent` refusée (`422`, `cycle`). **Sur `dataScope`** (étape 6, `controles/portee-donnees.js`), pour un modèle qui a des entités cloisonnées : la structure de chaque ligne du jeu d'essai se lit le long du chemin `behaviors.dataScope` (relations par clé ou `{ ref }`), la portée de chaque rôle de chaque persona est l'ensemble des vecteurs (`ensembleDePortee` de `src/portee.js`), sur l'organigramme du jeu d'essai ; un enregistrement servi est rapporté à sa ligne par sa clé métier, sinon par son affichage. Pour chaque persona et chaque entité cloisonnée qu'il lit (un enfant de composition suit sa racine) : la liste montre **exactement** les lignes de sa portée si aucun de ses rôles n'a de filtre, sinon au plus celles de la portée de tous ses rôles et au moins celles de ses rôles sans filtre ; une forme par contrôle (`structure` exclut une ligne d'une structure fille, `descendants` voit la fille et pas la sœur, `{ level }` voit la cousine du même niveau et pas l'autre structure du niveau) ; la recherche `q` ne sort pas une ligne hors portée et sort une ligne sûre ; un filtre sur l'attribut d'affichage ne sort pas la ligne hors portée ; le tri ne change pas les lignes ; la fiche hors portée `404`, une fiche sûre `200` ; l'agrégat `measure=count` compte ce qu'attend la liste. Relations plusieurs-plusieurs vers une entité cloisonnée (9d) : la fiche et `GET /{id}/{relation}` ne servent que les cibles visibles ; un filtre `in` sur la relation, un filtre et un tri sur `relation.0.<affichage>`, un agrégat filtré par `in` sont refusés (`400`, un filtre ne suit que les relations vers un enregistrement). Écritures : `/defaults` donne à la relation directe la structure de rattachement, créer hors de la portée `403` et dans sa structure `201`, déplacer par le premier segment du chemin `403`, une transition dont le `set` sortirait l'enregistrement de la portée `403` et une qui l'y garde `200`. Relation écrite vers une cible hors portée (9a) : la modification, la validation à blanc, celle d'une transition qui attend la relation (`requires`) et celle de l'étape d'un assistant qui la lie répondent comme pour un identifiant inexistant (même statut, même corps) et refusent ; la validation à blanc d'un enregistrement caché désigné par son `id` (avec et sans `?transition=`) répond `404`, comme un identifiant inexistant, même corps. Chemins au-delà d'une relation vers une entité cloisonnée (9b) : `fields` omet la suite, filtre, tri et colonne d'agrégat `403`, une règle de filtre du client qui lit au-delà `400`. Désignations sur une entité cloisonnée (9c) : approbateurs, escalade et `notify` sont exactement les porteurs dont la portée couvre l'enregistrement ; de même la notification d'un abonnement à la création d'une entité cloisonnée par une relation directe, adressée à un rôle à portée (`{ role }` ou `roleMembers`, directement ou par une règle), l'enregistrement étant créé dans la structure du persona qui crée. Un jeu d'essai trop pauvre pour distinguer les formes est refusé dès le rang 0 par l'erreur `jeu-essai-insuffisant` du validateur ([`validateur.md`](validateur.md)). |
| `transitions` | Les transitions annoncées partent de l'état courant ; celles qui ne sont pas annoncées sont refusées (`403` ou `409`), avec le motif annoncé dans `_allowed.unavailable` ; une transition réservée au système (`system: true`) n'y est jamais annoncée et se refuse à tous, `409` hors de son état de départ, `403` sinon ; l'état ne se change pas sans transition. |
| `historique` | Pour chaque entité qui a un workflow ([`conception-documents.md`](conception-documents.md), section 10 ; `controles/historique.js`). Le journal de l'enregistrement s'observe sans droits (`POST /api/essai/observer`, `history: true`). **Lecture** : pour chaque persona et deux enregistrements au plus de chaque état (pris parmi ceux que voient les personas), `GET …/{id}/_history` répond comme la fiche, même statut (`404` hors de portée ou d'un filtre, `403` sans aucun droit sur l'entité), page 1 à `200`. **Actes** : chaque transition annoncée à un persona (`_allowed.transitions`) est jouée une fois, sur un enregistrement qu'il voit, ses valeurs exigées remplies par le contrôle (un texte, une date, ou pour une relation le premier enregistrement de la cible que voit le persona ; une autre sorte de valeur exigée laisse la transition de côté), puis le jeu d'essai est réinitialisé. Après l'acte : une entrée nouvelle à son nom (`by.login`), la transition elle-même ou, pour une transition de circuit, sa décision d'étape (`approved`, `rejected`) ; ce nom est celui de son enregistrement dans l'entité des utilisateurs du jeu d'essai (son affichage), à défaut le libellé du persona ; `source` vaut `engine` et `at` est daté ; les valeurs exigées sont copiées dans l'entrée (motif) ; pour chaque persona qui lit l'enregistrement, les valeurs servies ne citent que des membres que sa fiche montre (un membre à `none` en est absent) et un enregistrement lié y est un lien `{ id, _display }`, sans les membres de la cible ; qui a décidé une étape lit encore la fiche et l'historique (ancien approbateur), que sa décision ait laissé le circuit ouvert ou l'ait clos (dernier accord, refus par la transition de refus). **Nom figé** : une fois par jeu, quand un persona peut écrire l'attribut d'affichage de l'entité des utilisateurs, la personne qui vient d'agir est renommée (`PATCH`) et son entrée garde le nom du moment de l'acte. Vérifiée par mutation (`tests/fabrication-documents.test.js` : nom résolu à la lecture, motif non copié, acte sans entrée, route sans la règle de la fiche, valeurs sans filtre ni mise en forme, ancien approbateur refusé, approbateur d'un circuit clos qui ne lit plus). |
| `validation` | Chaque contrainte d'attribut prise seule (longueur, bornes, formats, énumération) est refusée avec le bon code ; une création vide réclame tous les membres obligatoires, sauf la relation directe d'un cloisonnement (`dataScope` d'un seul segment), que la création renseigne d'office avec la structure de l'utilisateur. |
| `agregats` | Pour chaque composant agrégé et chaque persona : présent ou retiré dans `/api/meta/app` selon la règle « lisible partout » recalculée du modèle (et `roles`) ; servi, il se calcule (`GET …/aggregate`) ; avec `count`, la somme des comptes est le `total` de la liste de même filtre ; sans aucun accès à une entité, son agrégat est refusé (`403`). |
| `calendriers` | Pour chaque composant `calendar` et chaque persona : présent ou retiré dans `/api/meta/app` selon la règle recalculée du modèle (rôle sur l'entité, premier membre de `from` et de `to` lisible par tous ses rôles, `lane` lisible) ; servi, la liste de la période de sa vue autour du jour de l'horloge (`requeteCalendrier` de `src/calendrier.js`) répond, et retient exactement les enregistrements de la règle `filter` seule qui touchent la période (jours calculés par `joursDElement`, dans le fuseau de l'application), triés par début. C'est la vérification en base de la traduction des bornes d'instant sans décalage. |
| `assistants` | Pour chaque écran `wizard` et chaque persona : écran hors de ses fonctionnalités, `POST /api/screens/…/validate` refusé (`403`) ; sinon (droit de création), étapes `0` et `N + 1` refusées (`400`) ; corps vide, chaque étape `n` ne rend que des erreurs d'étape `≤ n` (`step: null` seulement à la dernière), toutes parmi celles de la validation à blanc de la création ; à la dernière étape, exactement celles-ci ; pour chaque étape `k ≥ 2`, une valeur mal formée (`"?"`) d'un membre que `k` lie pour la première fois (nombre, date, heure ou composition, modifiable par le persona) n'est pas jugée à l'étape `k − 1` et l'est à l'étape `k`. |
| `minuteurs` | Pour chaque minuteur (`timers`), après réinitialisation : rien n'est exécuté (`runs` 0, aucun événement du minuteur émis) et la dernière échéance traitée (`last` de `GET /api/essai/minuteurs`) est la dernière échéance passée ; `next` est la prochaine échéance calculée par la bibliothèque des vecteurs (`prochaineEcheance`, `tests/vecteurs/minuteurs.json`). Horloge figée une seconde avant `next` : `runs` inchangé ; une seconde après : `runs + 1` ; même instant à nouveau : inchangé (une exécution par échéance) ; trois échéances plus loin : `runs + 1` (échéances manquées fusionnées), `last` porté à l'échéance due, et le même instant à nouveau : inchangé (les échéances fusionnées ne sont pas rattrapées une par passage). On mesure `runs`, pas les événements, que d'autres minuteurs ou les échéances d'approbation peuvent émettre. |
| `appels` | Pour chaque réaction `callService` : l'événement écouté est provoqué par `POST /api/essai/evenement`, sa charge utile tirée d'un enregistrement du jeu d'essai (`POST /api/essai/observer` sur les chemins `from`). Avec la simulation `[503, <réponse retenue>]` : une tentative aussitôt (`attempt` 1, `503`, `retrying`), clé `<identifiant de l'événement>:<identifiant de l'abonnement>`, requête de la méthode de l'opération et corps conforme à son schéma ; rien 59 s après ; à 1 min exactement, la seconde tentative, même clé, `succeeded` ; plus rien ensuite ; l'événement `onSuccess` émis une seule fois. Avec un `503` répété : chaque reprise part après son délai de la table (1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h), pas une seconde plus tôt, toujours la même clé ; la tentative `retries + 1` est `failed` ; plus rien ensuite ; `onFailure` émis une seule fois, sa charge utile faite des valeurs de `with` de même nom (évaluées sur la charge provoquée par l'évaluateur de référence ; contrôle omis si elles ne s'évaluent pas hors de l'application). Pour chaque transition qui émet un événement écouté par un `callService` : refusée à chaque persona sans droit (transition système comprise), validation à blanc (`…/validate`) par un persona qui a le droit, et dans les deux cas aucune tentative. Le droit est déduit du modèle (un rôle de la transition, sinon le droit de modifier l'entité), sauf pour une transition à circuit d'approbation : il appartient alors aux approbateurs attendus de l'enregistrement, lus par `POST /api/essai/observer` (`awaiting`), que le modèle seul ne calcule pas (règles d'approbateur). |
| `parametres-applicatifs` | Pour un modèle qui déclare des paramètres applicatifs ([`conception-parametres.md`](conception-parametres.md), section 11). Matrice persona × paramètre : sans authentification, `GET /api/settings` est refusé (`401`) ; chaque persona lit tous les paramètres, dans l'ordre du modèle, chacun tel que le modèle le déclare (libellé, type, bornes, unité), au défaut livré, en version 0, `editable` selon la rubrique `settings` de ses rôles de module ; `/api/meta/app` lui annonce exactement ceux qu'il peut modifier ; sans droit `write`, ni `PUT`, ni `DELETE` (`403`), ni journal (`403`) ; avec, un journal vide. Par un persona qui peut le modifier : refus à borne − 1 et à borne + 1 (la veille et le lendemain pour une date bornée ; `422`, `range`), sur un mauvais type, un nombre non entier pour un entier et un code inconnu pour une énumération (`422`, `format`), valeur et version inchangées après ces refus, bornes comprises acceptées ; puis une valeur autre que le défaut (version 1), relue par chaque persona, consignée au journal (auteur, avant, après) ; la même valeur ne change rien (version 1, rien de plus au journal) ; une version périmée est refusée en `PUT` comme en `DELETE` (`409`, `conflict`) ; le retour au défaut (version 2) est consigné, le plus récent d'abord. Avec un oracle seulement (comme `reference`) : chaque paramètre lu, de proche en proche à travers les règles appelées, par un `when` d'affichage, la garde d'une transition ou le filtre d'une liste d'écran est posé à ses extrêmes par la réinitialisation (`min` puis `max` ; faux puis vrai ; premier puis dernier code ; une date sans borne, le défaut à un an de part et d'autre), sur l'application et sur l'oracle, et l'on compare pour chaque persona les conditions d'affichage de l'écran (brouillon vide et dix enregistrements au plus), la liste de l'entité du circuit avec ses actions permises, la liste filtrée par la règle de l'écran. |
| `reference` | L'application répond comme l'exécution de référence sur le même modèle et le même jeu d'essai : métadonnées (telles quelles, ordre compris), liste de chaque entité pour chaque persona (mêmes enregistrements, mêmes valeurs, mêmes actions permises), agrégats servis à chaque persona (mêmes colonnes, mêmes rangées dans le même ordre), tâches. Pour un modèle qui déclare des services, chaque scénario est rejoué sur l'application et sur l'oracle, et leurs tentatives d'appel (`GET /api/essai/appels`) sont comparées : service, opération, corps, issue (ensemble avec répétitions, sans ordre). |

Les familles `minuteurs` et `appels` (`controles/minuteurs.js`, `controles/appels.js`) ne se jouent que pour un modèle qui a des minuteurs ou des réactions `callService` ; la famille `parametres-applicatifs` (`controles/parametres.js`) que pour un modèle qui déclare des paramètres, et sa partie « effet » qu'avec un oracle. Elle pose les valeurs par la clé nommée `settings` de `reinitialiser` (et de `reinitialiserReference`), qui n'est envoyée que si elle est donnée. Elles réécrivent la table des délais et la forme de la clé ; elles prennent seulement aux bibliothèques figées par les vecteurs le calcul des échéances et le contrôle d'une valeur par le sous-ensemble de JSON Schema (`conformeAuSchema`). La comparaison des tentatives d'appel de chaque scénario avec l'oracle appartient à la famille `reference` (`controles/reference.js`).

Les familles autres que `reference` n'utilisent pas le moteur de référence : l'attendu est recalculé du modèle par des règles simples, écrites une seconde fois. Un écart est soit un défaut de la cible, soit un défaut de ces règles ; il mérite d'être regardé dans les deux cas. La famille `reference` fait le contraire, et ne se joue que sur une vraie cible : elle prend l'exécution de référence comme oracle. Elle seule voit, par exemple, un filtre de rôle oublié partout (la liste et l'accès direct restent cohérents entre eux, mais montrent trop). Les identifiants techniques ne sont pas comparés : deux applications n'attribuent pas les mêmes.

Ces contrôles sont eux-mêmes vérifiés par mutation (`tests/fabrication.test.js`, `tests/fabrication-primitives.test.js`, `tests/fabrication-parametres.test.js`, `tests/fabrication-portee.test.js`) : on fait exécuter au moteur un modèle altéré (un droit de création en trop, un attribut ouvert, une transition élargie, une contrainte oubliée, un droit `write` sur un paramètre retiré ou accordé à tort, une borne de paramètre élargie…), ou un moteur altéré (minuteur dont la dernière échéance n'avance pas, donc exécuté deux fois ; minuteur exécuté à l'initialisation ; appel mis en file avant que la transition soit jugée ; clé d'idempotence qui change d'une tentative à l'autre ; délai de reprise faux, dès la première reprise ou à la troisième ; appel réussi repris ; corps différent de l'oracle ; journal des paramètres non écrit ; version d'un paramètre qui n'avance pas ; opérateur `setting` qui lit le défaut au lieu de la valeur ; valeurs de réinitialisation ignorées ; `for` appliqué à la session mais pas aux approbateurs, ou l'inverse, ou pas à la décision d'un approbateur désigné par rôle ; `includeDescendants` ignoré ou forcé ; rôles figés à la première requête ; garde de l'écriture de l'organisation neutralisée, ou aveugle au changement d'identifiant de connexion, ou au déplacement et au renommage d'une structure ; boucle de `parent` acceptée ; portée oubliée dans la seule liste, la seule fiche, le seul agrégat, la seule création, la seule modification ou la seule transition ; relation directe sans défaut ; cible d'une relation écrite jugée sur sa seule existence ; suite d'un chemin lue au-delà d'une entité cloisonnée ; désignation sans l'enregistrement de référence ; fiche qui sert toutes les cibles d'une relation plusieurs-plusieurs ; filtre ou tri du client évalué à travers une relation vers plusieurs ; validation à blanc qui traite un identifiant inexistant comme une création ; destinataires `roleMembers` d'un abonnement sans l'enregistrement de l'événement ; une forme de portée prise pour une autre : `structure` pour `descendants`, `descendants` pour `structure` ou `all`, `{ level }` pour `descendants` ou `all`, `all` pour `structure`), et les contrôles du vrai modèle doivent relever la faute.

Sur l'exemple `gestion-salles` : 552 contrôles pour 5 personas et 5 entités (496 au début du chiffrage, avant les familles ajoutées depuis). Sur l'application d'épreuve des primitives (`examples/epreuve-primitives`), sur la cible `reference` : 145 contrôles, dont 20 pour ses deux minuteurs et 18 pour son appel sortant. Sur le projet d'épreuve du cloisonnement (`examples/epreuve-cloisonnement`, fictif) : 593 contrôles sur la cible `reference` à l'étape 3, dont 69 de la famille `portee` ; 1656 depuis son extension de l'étape 4 (formulaire offert sur chaque site, entités cloisonnées, portées), dont 89 de la famille `portee`, qui ne contrôlait encore que `for`. Depuis l'étape 5, `spring-react` exécute `dataScope/1` : l'épreuve y est fabriquée en intégration continue. Depuis l'étape 6 (contrôles de `dataScope`, persona `vera`, seconde correspondante des moyens, et deux relations vers des équipements dans les données) : 2007 contrôles sur la cible `reference`, dont 296 de la famille `portee` ; 2125 sur `spring-react`, avec les 118 de la famille `reference`. Après la relecture de l'étape 6 (filtres et tris à travers une relation vers plusieurs, validation à blanc d'un enregistrement caché) : 2031 sur `reference`, dont 320 de la famille `portee` ; 2149 sur `spring-react`.

## Bon de livraison

Format `defar-bon/1`. Le fichier JSON fait foi ; le Markdown en est la forme lisible, avec un cadre de signatures.

```json
{
  "format": "defar-bon/1",
  "date": "2026-12-04T17:10:00.000Z",
  "fabrique": { "nom": "defar", "version": "0.1.0" },
  "application": { "name": "gestion-salles", "label": "Gestion des salles", "version": "0.1.0" },
  "modele": { "format": "defar-modele/1", "empreinte": "<sha256 du modèle résolu>", "entites": 5, "ecrans": 8, "regles": 9, "workflows": 1, "scenarios": 20, "partiesAImplementer": 5 },
  // en defar-modele/2 seulement : "capacites": ["services/1", "timers/1"], "minuteurs": 2, "services": 1 ; et cible.capacites
  "cible": { "nom": "reference", "description": "…" },
  "capacites": [
    { "capacite": "files", "label": "Fichiers", "level": "default", "origine": "noyau", "activee": true, "source": "niveau", "verifiee": true,
      "execution": [], "usages": [{ "fichier": "modules/reservations/domain.json", "chemin": "/entities/Salle/attributes/photo" }],
      "exploitation": ["Les fichiers et images déposés sont conservés par l'application avec ses données : …"] }
  ],
  "differees": [
    { "notion": "events.delivery.retries", "label": "Nouvelles tentatives d'une réaction", "fichier": "modules/reservations/events.json",
      "chemin": "/events/ReservationValidee/delivery/retries", "consequence": "une réaction en échec n'est jamais reprise : …" }
  ],
  "rangs": [
    { "rang": 0, "titre": "Modèle valide", "statut": "réussi", "resume": "aucune erreur, 0 avertissement(s)", "duree": 85 }
  ],
  "ilots": [
    {
      "element": "reservations:rules.pasDeChevauchement", "usage": "validation", "description": "…",
      "fichiers": [{ "fichier": "modules/reservations/implementations/reference/rules.pasDeChevauchement.js", "empreinte": "<sha256>" }],
      "provenance": { "auteur": "agent de code", "date": "…", "essais": 1, "empreinte": "<sha256>", "relecture": null },
      "scenarios": [{ "id": "reservations:double-reservation-refusee", "ok": true }],
      "scenariosEcartes": [{ "id": "reservations:creneaux-qui-se-suivent", "ok": true }],
      "verdict": "vérifiée"
    }
  ],
  "exigences": [
    {
      "id": "E5", "texte": "Le solde de congé annuel de l'agent ne peut pas devenir négatif.",
      "elements": ["conges:rules.soldeSuffisant", "conges:entities.SoldeConge"],
      "scenarios": [{ "id": "conges:solde-insuffisant", "ok": true }, { "id": "conges:tenir-les-soldes", "ok": true }],
      "verdict": "couverte"
    }
  ],
  "hypotheses": [
    {
      "id": "H6", "texte": "La DRH peut refuser une demande à toute étape.", "origine": "assistant", "statut": "à confirmer",
      "exigences": ["E6"], "scenarios": [{ "id": "conges:refus-motive", "ok": true }]
    }
  ],
  "reserves": ["…"],
  "horsChamp": ["…"],
  "verdict": "conforme avec réserves"
}
```

- `statut` d'un rang : `réussi`, `échoué` ou `non exécuté`. Un rang échoué porte `echecs` (une ligne par échec) ; le rang 4 porte le décompte par famille dans `details.familles`.
- `verdict` d'une partie à implémenter : `vérifiée`, `fournie par la plateforme`, `sans scénario tenu à l'écart`, `sans scénario`, `échouée`, `absente`.
- `exigences` et `hypotheses` n'existent que pour un projet qui décrit son besoin (`requirements.json`, voir [`metamodele.md`](metamodele.md)). `verdict` d'une exigence : `couverte` (au moins un scénario qui la vérifie réussit sur la cible, aucun n'échoue), `en échec`, `non couverte`. Un seul scénario rouge suffit à mettre l'exigence `en échec`, même à côté de scénarios verts. Ce calcul (`couvertureExigence`, `src/tracabilite.js`) est aussi celui de la page « Besoin » du studio. Le résultat d'un scénario est celui du rang 3 ; si l'application n'a pas joué les scénarios, celui du rang 1, et `tracabilite.rang` vaut alors 1 (3 sinon), ce que le Markdown et les réserves disent ; `ok: null` s'il n'a pas été joué. `statut` d'une hypothèse : `à confirmer`, `confirmée` ou `rejetée` (avec `motif` s'il a été donné) ; `origine` : `assistant` ou `analyste`. Une hypothèse à confirmer est une réserve ; une hypothèse rejetée n'en est une que si elle reste reliée au modèle ou à des scénarios (`realizedBy`, `verifiedBy`).
- `capacites` et `differees` : le relevé du validateur (`verifierProjet`, voir [`validateur.md`](validateur.md), « Capacités »), repris au rang 0 dès que le manifeste est lisible et conforme à son schéma, même si le modèle est invalide (un manifeste refusé par son schéma, par exemple une clé inconnue sous `activations`, ne donne ni relevé ni section) ; c'est la section « Capacités du projet » (voir plus bas).
- `primitives` n'existe que pour un modèle `defar-modele/2` : c'est la section « Services et traitements planifiés » (voir plus bas).
- `parametres` n'existe que pour un modèle qui déclare des paramètres applicatifs : c'est la section « Paramètres applicatifs » (voir plus bas).
- `verdict` du bon : **non conforme** (un rang a échoué), **incomplet** (des rangs n'ont pas été exécutés), **conforme avec réserves**, **conforme**.

Les **réserves** sont ce qui n'empêche pas de livrer mais doit être su de qui signe : avertissements du validateur, notion acceptée par le modèle sans effet dans l'application de référence (une par notion et par lieu, voir « Capacités du projet »), fonctionnalité sans scénario, exigence du besoin qu'aucun scénario vert ne vérifie ou dont un scénario échoue, hypothèse du cadrage non confirmée (avec le scénario qui la tient, ou « aucun scénario ne la tient »), partie à implémenter sans scénario (ou sans scénario tenu à l'écart), implémentation modifiée depuis ce que dit sa provenance, paramètre applicatif lu par une validation ou dont la valeur livrée est recopiée dans un texte (voir « Paramètres applicatifs »), cible « reference » (aucune application de production n'a été fabriquée). Un module du catalogue se vérifie à sa publication, par ses propres scénarios : le bon le rappelle en une ligne par module, sans le revérifier.

Le Markdown présente le besoin en deux sections, avant les réserves : « Exigences du besoin » (chaque exigence, les éléments qui la réalisent, ses scénarios ✔/✘, « couverte par N scénario(s) vert(s) » ou « non couverte ») et « Hypothèses à confirmer » (chaque hypothèse, qui l'a prise, les exigences qu'elle précise, son statut et le scénario qui la tient). Des scénarios verts ne prouvent que ce qu'ils testent : la section des exigences dit ce que le besoin demandait et si un scénario le montre, phrase par phrase.

« Hors du champ » liste ce que la chaîne ne vérifie pas du tout (performances, infrastructure, envoi réel des courriels, reprise de données…). Cette liste est fixe et figure sur chaque bon : un contrôle absent ne doit jamais passer pour un contrôle réussi. Le rang 0 y ajoute ce que porte le manifeste sans que rien ne l'exécute : `designSystem` au-delà de `primaryColor` (le client générique n'applique que la couleur principale ; chantier 16) et `delivery` (non recopiée dans le modèle résolu ; chantier 10), ainsi qu'une ligne par capacité du noyau désactivée, qui garde ses routes dans l'application fabriquée (décision 9 de [`conception-capacites.md`](conception-capacites.md)). Un modèle à primitives y ajoute ce qui ne vaut que pour elles : le comportement du vrai service appelé (seuls son contrat et des réponses simulées sont vérifiés) ; la ponctualité des minuteurs avec l'horloge réelle ; le fonctionnement à plusieurs instances (une exécution par échéance, un seul envoi sous bail : non vérifié par la chaîne, qui joue une seule application ; il relève des tests du socle de la cible) ; la livraison bornée en production (ordre par enregistrement au lieu de l'ordre total : non vérifiée, la chaîne ne joue que le mode essai, où tout est livré avant la réponse). Un modèle qui déclare des paramètres applicatifs y ajoute quatre lignes (voir « Paramètres applicatifs »).

### Capacités du projet

Le rang 0 reprend le relevé du validateur (`src/fabrication/bon-capacites.js` ; [`conception-capacites.md`](conception-capacites.md), section 10), que le Markdown rend dans une section « Capacités du projet », après les parties à implémenter et avant « Services et traitements planifiés », qui ne change pas :

- un tableau, une ligne par capacité du relevé (utilisée, ou dont l'activation est écrite) : libellé et nom, niveau (`par défaut`, `au besoin`), origine (noyau ou catalogue), état (« activée par son niveau », « par activations d'app.json », « par modules.catalog d'app.json » ; « **désactivée** … — interdite dans le modèle ; l'application garde ses routes » ; « déclarée, non vérifiée » sans le catalogue), usages (leur nombre et les trois premiers lieux), capacités d'exécution du descripteur, chacune dite « requise par le modèle » ou « non requise » ;
- les phrases `exploitation` des capacités **utilisées** : celles du bloc `activation` du module du catalogue (`planification`, `integrations`), ou de `CAPACITES_DU_NOYAU` (`files` : ce que l'application stocke ; `externalApi` : ce qu'elle expose ; `settings` : valeurs gardées en base et journalisées, lisibles par tous ; `organization` : organigramme et rattachement écrits par les seuls rôles transverses, effet dès la requête suivante d'un changement de rattachement) ;
- pour une capacité du noyau désactivée, les routes que l'application garde (`ROUTES_GARDEES` : `/api/notifications` et la page des notifications, `POST /api/files`, `…/aggregate`, `/api/external/…`) : désactiver est un interdit de conception, rien n'est retiré de l'application (décision 9) ; la même phrase va à « Hors du champ ». La capacité `settings` n'en garde aucune (ses routes et la page `/parametres` n'existent que si le modèle déclare un paramètre, ce que la désactivation interdit) : son état dit « rien n'en reste dans l'application », sans ligne « Hors du champ » ; de même `organization`, qui n'ouvre aucune route ;
- le nombre de notions acceptées sans effet, chacune étant une **réserve** : « Notion sans effet dans l'application de référence : « Nouvelles tentatives d'une réaction » (events.delivery.retries) — modules/reservations/events.json /events/ReservationValidee/delivery/retries : une réaction en échec n'est jamais reprise : … ». La phrase après le lieu est la `consequence` de l'entrée de `NOTIONS_DIFFEREES` (`src/capacites.js`). Une notion bloquante n'y figurerait pas : elle serait une erreur, qui fait échouer le rang 0 (aucune depuis que `behaviors.dataScope` est exécuté, chantier 4).

Rang 2 : rien de nouveau, la cible se fie à `capabilities` du modèle résolu. Les contrôles dérivés et les scénarios n'ont pas de famille nouvelle.

### Services et traitements planifiés

Pour un modèle `defar-modele/2`, le bon porte `primitives` (`src/fabrication/bon-primitives.js`), que le Markdown rend dans une section avant les exigences, et le tableau d'en-tête gagne une ligne « Format du modèle » avec les capacités requises :

```json
"primitives": {
  "capacites": ["services/1", "systemTransitions/1", "timers/1"],
  "services": [{
    "id": "fournitures:fournisseur", "label": "Service de commande du fournisseur",
    "contrat": "modules/fournitures/contracts/fournisseur.openapi.json", "empreinte": "sha256:…",
    "authentification": "bearer", "delai": "PT10S", "reprises": 5,
    "operations": [{ "operation": "passerCommande", "methode": "POST", "chemin": "/commandes",
                     "abonnements": [{ "id": "fournitures:passer-commande", "evenement": "fournitures:DemandeCommandee",
                                       "onSuccess": "fournitures:CommandeConfirmee", "onFailure": "fournitures:CommandeEchouee" }] }],
    "variables": [{ "nom": "DEFAR_SERVICE__FOURNITURES__FOURNISSEUR__URL", "pour": "adresse de base", "obligatoire": true }, …]
  }],
  "minuteurs": [{ "id": "fournitures:demander-fournitures/classement", "label": "Classer les brouillons périmés", "emet": "fournitures:DemandePerimee",
                  "pourChaque": { "entity": "…", "filter": "…" },
                  "phrase": "Chaque jour à 02:00 (heure de Europe/Paris), pour chaque enregistrement « Demande de fournitures » retenu par la règle « … », l'événement « Demande périmée » est émis ; il déclenche : Classer sans suite une demande périmée." }]
}
```

Les variables sont celles de la section 8.7 de [`conception-primitives.md`](conception-primitives.md), selon l'authentification du service (`__URL` toujours, `__JETON`, `__UTILISATEUR` et `__MOT_DE_PASSE`, `__CLE`, `__CLIENT_ID`, `__CLIENT_SECRET`, `__JETON_URL`, `__PORTEE`, `__METHODE`, `__HTTP_ADMIS`), chacune obligatoire ou facultative en production. Les phrases sont **celles du studio** (section 9.4 de la conception, relecture de l'étape 8) : la chaîne lit le projet source (`phrasesDuProjet`, `src/phrases-primitives.js`) et reprend, pour chaque minuteur et chaque service, le résumé de son type (`resumer`), qui recompose les réactions des abonnements, et, pour chaque service, la phrase de chaque abonnement qui l'appelle (« Quand « Demande validée » survient : déclarer l'absence au SIRH ; si l'appel réussit : … ; si « SIRH de la direction » refuse ou reste indisponible environ cinq heures : … »), avant le tableau des opérations. À défaut (type sans résumé), la phrase d'un minuteur est recomposée du modèle résolu (périodicité, enregistrements retenus, événement, libellés des abonnements qui l'écoutent).

**Réserves propres aux primitives** : garantie « au moins une fois » (Idempotency-Key, un service qui l'ignore peut recevoir un doublon) ; appels en échec conservés (corps figé, données personnelles possibles, jamais rejoués automatiquement) ; changement de périodicité d'un minuteur entre deux versions (une échéance peut être sautée, jamais doublée) ; identité tirée du nom de fichier (renommer un minuteur perd son état, renommer un service change les variables) ; appel sans `onFailure` ; opération qu'aucun constat `called` ne cite ; appel tiré d'un événement `orderedByEntity` (ordre non garanti) ; capacité `element:…` (extension de socle, hors de la vérification par le modèle). Une opération sans simulation est déjà une réserve, par l'avertissement `appel-non-simule` du validateur. Pour tout modèle, `/1` compris, un événement qui déclare `delivery.retries` (supérieur à 0) ou `delivery.deadLetter: true` donne une réserve par option, au titre des notions différées (« Capacités du projet ») : aucune réaction n'est reprise ni mise en file d'erreurs (section 16 de la conception). Elle remplace la réserve « options d'événement sans effet » de l'étape 5, qui citait l'événement et non le lieu.

### Paramètres applicatifs

Pour un modèle qui déclare des paramètres applicatifs (rubrique `settings`, [`conception-parametres.md`](conception-parametres.md), section 11), le bon porte `parametres` (`src/fabrication/bon-parametres.js`), que le Markdown rend après « Services et traitements planifiés » : un tableau d'un paramètre par ligne, sous une phrase qui dit les valeurs lisibles par tout utilisateur connecté.

```json
"parametres": {
  "parametres": [{
    "id": "conges:seuilValidationDrh", "label": "Jours ouvrés au-delà desquels la DRH valide", "type": "integer",
    "min": 1, "max": 60, "unit": "jours ouvrés", "defaut": 10, "modifiablePar": ["conges:drh"],
    "valeursJouees": [9], "lu": true, "exerce": true,
    "recopies": [{ "lieu": "moduleRoles › conges:drh › description", "texte": "Valide les demandes de plus de 10 jours ouvrés, …" }]
  }]
}
```

`defaut` est le défaut livré ; `modifiablePar`, les rôles de module dont la rubrique `settings` accorde `write` ; `valeursJouees`, les valeurs que posent les scénarios (`settings` d'un scénario, étapes `setting` qui n'attendent pas de refus), sans doublon ; `lu` et `exerce` reprennent le relevé du validateur (`releve.parametresApplicatifs`, `null` sans relevé) ; `recopies`, les textes du modèle résolu qui écrivent la valeur livrée d'un paramètre numérique suivie de son unité (« 10 jours ouvrés »), hors de la définition du paramètre. Un paramètre sans unité n'est pas cherché : un nombre seul se trouve partout.

**Réserves** : un paramètre lu par une validation (règle `validation`, de proche en proche à travers les règles appelées, ou contrainte d'entité) donne « l'abaisser peut bloquer l'écriture d'enregistrements existants » (décision 6 : changer un paramètre ne fait réévaluer aucun contrôle, mais la validation est jugée à la prochaine écriture d'un enregistrement dont un membre qu'elle cite change, et à toute écriture si elle appelle une règle) ; un texte qui recopie la valeur livrée (trois lieux cités au plus) deviendra faux sans signal si la valeur change. **Hors du champ**, quatre lignes : les valeurs que ni un scénario ni un contrôle dérivé ne pose ; l'effet d'une valeur changée sur une étape d'un circuit, une validation, un abonnement ou un minuteur, vérifié par les seuls scénarios ; les comparaisons d'un paramètre à une valeur de nature différente à travers une règle ou un calcul, non détectées ; les textes qui recopient une valeur.

Un modèle qui ne déclare que des paramètres est un `defar-modele/2` (capacité `settings/1`) : la section « Services et traitements planifiés » y figure aussi, avec la seule capacité requise et ni service ni minuteur.

### Cloisonnement par structure

Pour un modèle qui porte une organisation (rubrique `organization`, [`conception-cloisonnement.md`](conception-cloisonnement.md), décision 5, sections 6, 10 et 13), le bon porte `cloisonnement` (`src/fabrication/bon-cloisonnement.js`), que le Markdown rend après « Paramètres applicatifs » : l'organisation, un tableau des entités cloisonnées avec leur chemin vers la structure, un tableau des rôles qui ont une portée ou sont réservés à une structure, les canaux vérifiés par la famille `portee` et les capacités d'exécution requises.

```json
"cloisonnement": {
  "organisation": { "entite": "rh-socle:Structure", "parent": "parent", "niveau": "niveau", "personnes": "rh-socle:Agent", "rattachement": "structure" },
  "entites": [{ "entite": "acces:DemandeMateriel", "chemin": "demandeur.structure" }],
  "roles": [
    { "role": "acces:responsable-materiel", "label": "Responsable des moyens d'une structure", "portee": "descendants", "reserveA": null },
    { "role": "acces:responsable-nord", "label": "Responsable du site Nord", "portee": null, "reserveA": { "structure": "SITE-NORD", "descendants": false } }
  ],
  "canaux": ["listes, recherche, filtre et tri, …", "…"],
  "administrateurs": ["rh-socle:administrateur"],
  "capacites": ["dataScope/1", "organization/1"]
}
```

**Réserve** : l'administration de l'organisation est une fonction de confiance (décision 5) ; elle nomme les rôles de module qui écrivent les structures ou le rattachement des personnes, et leurs rôles applicatifs ; la fabrique ne vérifie que la garde (ni son propre rattachement, ni la structure dont il dépend, ni une boucle), pas l'usage qui en est fait. **Hors du champ**, onze lignes : les canaux restés ouverts de la section 6 (`_display` d'un lien et calculs ; unicité et refus `409 in-use` ; parties à implémenter, API `custom` et règles de filtre `toImplement` ; conditions `when` ; lecture d'un ancien approbateur et noms de `_audit` et `_approval` ; notifications adressées par une expression ou une règle), les canaux qui suivent la fiche et la liste sans contrôle dérivé propre (pièces jointes, calendrier, export ; transition qui n'attend pas la relation), et le hors champ de la section 13 (affectations explicites, rattachements multiples, second axe ; groupes du fournisseur d'identité, paramètre par structure ; personnes et structures non cloisonnées ; données sensibles et table de fermeture). Un modèle sans organisation n'a ni la section, ni la réserve, ni ces lignes.

### Historique des actes

Pour un modèle dont une entité a un cycle de vie (un workflow), le bon porte `historique` (`src/fabrication/bon-historique.js`), que le Markdown rend après « Cloisonnement par structure » : les entités dont les actes sont consignés, ce qui vérifie le journal (constats `history` aux rangs 1 et 3, famille `historique` au rang 4), et la ligne fixe ([`conception-documents.md`](conception-documents.md), section 10) :

```json
"historique": {
  "entites": [{ "entite": "reservations:Reservation", "libelle": "Réservation" }],
  "lignes": ["L'historique garde les noms des personnes au moment de l'acte, sans purge ; sa conservation relève du chantier 23."]
}
```

## Cibles

Une cible sait assembler l'application d'un projet, la construire et la démarrer en mode essai. La chaîne n'en connaît que ce contrat (`src/fabrication/cibles.js`) :

```js
export default {
  nom: 'spring-react',
  description: '…',
  ilots: { dossier: 'spring-react', extensions: ['java'] },   // <module>/implementations/<dossier>/
  contratIlot(usage) { /* texte remis à qui écrit une partie à implémenter de cet usage */ },
  fichierIlot({ element, usage }) { /* nom du fichier attendu (facultatif) */ },
  ilotsIntegres: ['business-lifecycle:rules.awaitingDecision'], // parties fournies par le socle (facultatif)
  capacites: ['timers/1', 'services/1', 'systemTransitions/1'],  // capacités de defar-modele/2 exécutées (facultatif : aucune)
  voiesDeConfiguration: ['environnement'],     // où l'application lit DEFAR_SERVICE__… (obligatoire avec services/1)
  historique: true,                             // sert GET …/{id}/_history (facultatif : constats history non rejoués au rang 3)
  async verifierIlot({ fichier, element, usage }) { return { ok, sortie }; }, // construire un îlot seul (facultatif)
  async assembler({ dossierProjet, catalogue, sortie, essai }) { return { dossier, migration }; }, // migration : facultatif
  async construire({ dossier }) { return { artefact }; },
  async demarrer({ dossier, dossierProjet, catalogue, port, essai, configuration }) { return { url, arreter }; },
};
```

- `capacites` : ce que la cible exécute au-delà de `defar-modele/1`. `reference` déclare `services/1`, `systemTransitions/1` et `timers/1` (le moteur de référence, contre le simulateur) ; `spring-react` déclare les mêmes depuis l'étape 6 des primitives (8 décembre 2026) ; `dotnet-react`, en pause, n'en déclare aucune, si bien qu'une application à primitives y serait refusée au rang 2.
- `historique` : la cible sert l'historique des actes du cycle de vie (`GET /api/data/{module}/{entité}/{id}/_history` et `history: true` de `POST /api/essai/observer`). `reference` et `spring-react` le déclarent (étape 2 du chantier 18 pour `spring-react`) ; sans lui, les constats `history` ne sont pas rejoués au rang 3, et le bon le dit en réserve.
- `voiesDeConfiguration` et `configuration` : la chaîne passe `configuration: { <voie>: { VARIABLE: valeur } }` à `demarrer` pour vérifier le refus de démarrer à l'essai avec l'adresse d'un service ; `demarrer` lève quand l'application refuse. `reference` lit l'environnement du processus (`environnement`), complété par `configuration.environnement`.

- `reference` est fournie par la fabrique : c'est le moteur de référence servi en HTTP, sans rien à construire. Elle vérifie le modèle et son aperçu, pas une application de production.
- `assembler` peut rendre `migration: { fichier, aDecider }`, la migration de la base de production écrite pour cette version et ses décisions en attente (`-- À DÉCIDER :`, une ligne par décision ; `spring-react` les relève dans tout l'historique des migrations, préfixées par le fichier) : chacune devient une **réserve** du bon, car l'application livrée ne passera pas cette migration telle quelle. Règle commune aux cibles qui migrent une base : une migration qui porte encore une marque `-- À DÉCIDER :` (reconnue en forme Unicode NFC comme NFD, et avec tous les blancs Unicode de `\s` en JavaScript, espace insécable comprise : `/^\s*--\s*À\s+DÉCIDER\s*:/m` ; ce que la fabrication signale, l'application le refuse) n'est **jamais appliquée** ; l'application refuse de démarrer en nommant la migration et ses décisions, plutôt que de passer une migration sans effet (`spring-react` : callback Flyway `DecisionsEnAttente`, `docs/cibles/spring-react.md`, « Décider »).
- `verifierIlot` construit un fichier d'implémentation seul, vite (`spring-react` : `javac` contre le socle, quelques secondes) : c'est le premier contrôle de l'atelier, et la commande donnée à l'agent.
- Une cible se désigne par son nom (`cibles/<nom>/cible.js`) ou par le chemin de son module (`--cible ./ma-cible.mjs`, pour une cible en cours d'écriture ou la cible d'essai des tests).
- Les autres cibles vivent dans `cibles/<nom>/cible.js`. Ajouter une cible (une autre pile, une application mobile) ne change ni le métamodèle ni la chaîne : elle doit servir le [contrat d'API](contrat-api.md), mode essai compris, et passer les mêmes rangs.

## Implémenter : l'atelier des parties à implémenter

Une règle, une réaction ou une API que le modèle ne sait pas exprimer est décrite en langage naturel (`toImplement`) et s'écrit à la main, dans un fichier par partie. C'est le seul code propre à une application. L'atelier le fait écrire par un agent de code, sans le croire sur parole :

```
npm run implementer -- <projet> [--catalogue <dossier>] [--cible <nom>] [--element <référence>]…
                                --agent "<commande>" [--essais 2] [--delai 900] [--atelier <dossier>] [--json]
```

Les parties sont d'abord **ordonnées selon leurs dépendances** : une partie dont la description (ou les paramètres, le message) cite le nom d'une autre partie à écrire passe après elle (`joursPris`, « somme des jours ouvrés (joursOuvres) », après `joursOuvres`). Sans dépendance citée, l'ordre du modèle est gardé ; un cycle aussi.

Pour chaque partie sans implémentation sur la cible :

1. **Copie de travail.** Le projet et le catalogue sont copiés dans un atelier, **sans les scénarios tenus à l'écart** (`"holdout": true`) ni leur nom dans `requirements.json`. Une `CONSIGNE.md` y est écrite : la description de l'analyste, le contrat de la cible, l'entité ou l'événement concerné, les scénarios visibles qui couvrent la partie et les commandes pour vérifier son travail **sur la cible visée** : `npm run scenarios -- projet --cible <nom> [--seulement <id>]` (l'application est assemblée avec le fichier, construite, démarrée et jouée par son API) et, si la cible sait le faire, `--ilot <fichier>` pour construire le fichier seul. Pour une autre cible que `reference`, la consigne rappelle que le moteur de référence (sans `--cible`) n'exécute pas le fichier écrit.
2. **Agent.** La commande `--agent` est lancée dans l'atelier ; elle reçoit la consigne sur son entrée standard, et les variables `DEFAR_ELEMENT`, `DEFAR_FICHIER` (le fichier à écrire) et `DEFAR_CONSIGNE`. N'importe quel outil convient : le moteur est remplaçable.
3. **Contrôles de l'atelier.** Rien d'autre que le fichier demandé n'a changé (toute autre modification est annulée et fait rejeter l'essai) ; le fichier existe ; il se construit seul sur la cible (`verifierIlot`, quand la cible le fournit) ; les scénarios visibles passent sur la cible — ceux qui couvrent la partie, et tous ceux qui réussissaient avant. Un scénario qui échouait déjà pour une autre raison (une autre partie reste à écrire) n'est pas imputé à l'agent, et la consigne le lui dit. En cas d'échec, l'agent est relancé avec le compte rendu (sortie de la construction, scénarios en échec), dans la limite de `--essais`.
4. **Entrée dans le projet.** Le fichier est copié dans le vrai projet, et sa provenance consignée dans `provenance.json` à côté de lui : auteur, commande, date, nombre d'essais et **toutes les tentatives** (tour, essai, date, issue, motif d'un refus), tours abandonnés compris, empreinte.

Une partie peut dépendre d'une autre sans que sa description le dise : une partie `abandonnée` est reprise après le tour, tant qu'au moins une autre partie y a été écrite.

5. **Scénarios tenus à l'écart, en fin d'atelier.** Une fois tous les tours faits, ils sont joués sur le vrai projet, pour toutes les parties écrites à la fois, hors de la vue de l'agent. Une partie n'est donc pas jugée sur un état où une autre manquait encore (un scénario tenu à l'écart de `soldeSuffisant` lit `joursPris`). Un échec donne le statut `à revoir` ; rien n'en est dit à l'agent, pour qu'ils gardent leur valeur.

Statuts : `écrite`, `à revoir` (les scénarios tenus à l'écart échouent : la chaîne refusera l'application), `abandonnée` (aucun essai n'a passé les contrôles de l'atelier ; rien n'entre dans le projet).

Exemple avec Claude Code en agent :

```
npm run implementer -- examples/gestion-salles --catalogue examples/catalogue \
  --agent "claude -p --permission-mode acceptEdits --allowedTools 'Read,Write,Edit,Glob,Grep,Bash(node:*)'"
```

Sur `spring-react`, l'agent doit pouvoir lancer `node` (les commandes de la consigne passent par `bin/scenarios.js`, qui appelle `javac` et Maven) : `--cible spring-react` et `Bash(node:*)` suffisent. De même sur `dotnet-react` (`bin/scenarios.js` appelle `dotnet build` pour `--ilot`, `dotnet publish` pour les scénarios) : `--cible dotnet-react` et `Bash(node:*)`.

### Ce que l'isolement garantit, et ce qu'il ne garantit pas

L'isolement est **logique** : l'agent travaille sur une copie d'où les scénarios tenus à l'écart sont absents, et ce qu'il modifie hors de son fichier est détecté. Ce n'est pas un bac à sable : une commande d'agent qui irait lire le dépôt d'origine sur le disque le pourrait. Pour une garantie forte, lancer la commande d'agent dans un conteneur qui ne monte que l'atelier (elle n'a besoin de rien d'autre).

### Provenance et relecture

`provenance.json` (dans `<module>/implementations/<cible>/`) dit qui a écrit chaque partie :

```json
{
  "reservations:rules.pasDeChevauchement": {
    "auteur": "agent de code", "commande": "claude", "date": "2026-12-04T17:29:16.164Z",
    "essais": 2, "empreinte": "<sha256 du fichier écrit>",
    "tentatives": [
      { "tour": 1, "essai": 1, "date": "…", "issue": "refusé", "motif": "1 scénario(s) visible(s) en échec" },
      { "tour": 2, "essai": 1, "date": "…", "issue": "accepté" }
    ],
    "relecture": { "par": "Prénom Nom", "date": "2026-12-05" }
  }
}
```

Une implémentation écrite à la main s'y consigne de la même façon (`auteur`, `date`). `relecture` se renseigne à la main quand quelqu'un a relu le fichier ; le bon l'affiche. Si le fichier ne correspond plus à l'empreinte consignée, le bon porte une réserve : une retouche sans trace doit se voir.

Qu'une partie écrite par un agent doive être relue par un humain n'est pas décidé par l'outil : la règle proposée est de relire celles dont le bon dit `sans scénario tenu à l'écart`, et de s'en remettre aux scénarios pour les autres.

## Écrire de bons scénarios pour les parties à implémenter

- Un scénario déclare ce qu'il vérifie dans `covers` (`rules.pasDeChevauchement`, `subscriptions.liberer-salles-agent-parti`…). C'est ce lien que lit le rang 5.
- Pour chaque partie, garder au moins un scénario **visible** (il sert d'exemple à qui implémente) et au moins un scénario **tenu à l'écart** qui exerce un cas que le premier ne montre pas (une limite, une exception citée dans la description).
- La description en langage naturel est la spécification : tout cas vérifié par un scénario tenu à l'écart doit s'y lire. Un scénario tenu à l'écart ne doit pas piéger, il doit vérifier ce qui est écrit.

## Limites connues

- `covers` ne désigne que des éléments du module du scénario : un projet ne peut pas déclarer qu'il vérifie une partie d'un module du catalogue.
- Les contrôles dérivés n'exercent pas encore les contraintes entre attributs (`after`, `requiredIf`…), ni les formes de texte (`pattern`), ni les bornes de dates : elles restent à la charge des scénarios, et le bon le dit dans « Hors du champ ».
- La famille `reference` compare l'état initial du jeu d'essai, pas ce qui suit une écriture : les écritures sont l'affaire des scénarios (rang 3).
- Deux paires d'aides des contrôles dérivés se ressemblent depuis avant le découpage par famille, laissées telles quelles pour que le découpage reste une réorganisation pure : `composantsAgreges` et `composantsNommes` (`controles/contexte.js`) faisaient le même parcours d'un arbre d'écran, au prédicat près (fusionnés depuis en `parcourirEcran`, relecture de l'étape 3 du cloisonnement, empreintes des contrôles identiques sur les six projets) ; `suiteIllisible` (`controles/agregats.js`) et la boucle `lane` de `calendrierRetire` (`controles/calendriers.js`) suivent toutes deux une chaîne de relations, l'une par « toutes », l'autre par « une ». À fusionner (un parcours d'écran commun, une marche de chemin paramétrée), avec une preuve par empreinte des contrôles, avant que la famille `portee` du cloisonnement n'ajoute un troisième parcours de chemin.
