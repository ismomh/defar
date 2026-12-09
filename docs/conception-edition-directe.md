# Conception : édition directe par l'analyste

Document de conception du 9 décembre 2026, révisé le même jour après relecture. **Statut : retenue par délégation le 9 décembre 2026 (« carte blanche » du porteur), à revoir par Ismaël** : les seize décisions sont retenues telles que recommandées, et la réalisation suit l'ordre de la section 17. Elle traite le chantier 13 de la note « seize chantiers », que l'ordre validé le 8 décembre 2026 place juste après le 14 ([`programme-version-utilisable.md`](programme-version-utilisable.md), rang 3 et décision 2 : « Faire le 14 avant le 13 »). Elle se dessine sur ce que le 14 a préparé pour elle ([`conception-studio-echelle.md`](conception-studio-echelle.md), section 12, décision 14 et note « Réalisée le 9 décembre 2026 (étapes 1 à 9) »). Elle s'appuie sur [`studio.md`](studio.md) (principes, parcours 2 « Modéliser », 4 « Corriger » et 5 « Faire évoluer », « Ce qui est fait »), [`edition.md`](edition.md), [`assistant.md`](assistant.md), le système de design [defar Atelier](design/systeme-atelier/) et le rapport `reports/Parcours analyste fabrique applicative.md`.

**Proportion.** Le temps 1 du second pilote (F1, F2, et F3 sur un seul site) commence « dès le 13 réalisé et la version de `rh-socle` livrée » ([`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md):55 ; programme, rang 8). Ce chantier ne change donc ni le métamodèle ni le format des fichiers du projet. Il donne à l'analyste des formulaires sur les fiches du 14, qui écrivent par les opérations typées de l'assistant. Il rend sûres les écritures concurrentes et remplace la péremption globale par une péremption qui suit les fichiers écrits. La décision 1 du second pilote (dépôt privé, analyste, structure qui valide) n'est pas abordée ici.

**Mesures.** Faites le 9 décembre 2026 sur le commit `74f2763`, hors du dépôt, sur des copies de `gestion-salles` et de `guichet-epreuve`. Le studio était lancé avec le moteur `simule` et wf 0.11.1 local, sur une machine à 4 cœurs (Node 22, Chromium sans affichage, 1360×900). Chaque mesure a été jouée deux fois. La révision ajoute deux mesures sans HTTP sur `guichet-epreuve`, après échauffement : l'index « où est utilisé » (`indexDesUtilisations`) coûte 66 à 72 ms, et le modèle résolu d'un état nouveau 23 à 30 ms une fois cet état validé par `verificationPartagee`. Les numéros de ligne sont ceux du même commit. L'étape 1 fait entrer ces mesures dans le banc du 14 (`tests/studio-echelle/`).

**Projets.** Les six projets d'exemple restent valides et leurs scénarios ne changent pas. Aucun fichier de modèle de `guichet-epreuve` ne change : ses copies servent aux mesures et aux tests.

## 1. Décisions qui reviennent à Ismaël

### Décisions de produit

1. **Une saisie directe s'écrit toujours dans le brouillon. S'il n'y en a pas, la première saisie en ouvre un, nommé d'après l'élément modifié. Elle ne va jamais directement dans le projet. Seules exceptions : les décisions sur une hypothèse (page Besoin), qui gardent leur règle actuelle. L'acceptation d'une proposition directement dans le projet reste offerte quand aucun brouillon n'est ouvert.**
   Raison : c'est le parcours 5 : « À la première modification, le studio ouvre un brouillon […]. L'application publiée n'est pas touchée » (`studio.md`:198). Le principe 5 dit aussi que l'enregistrement n'est jamais bloqué et que la publication l'est par les erreurs (`studio.md`:22). Une saisie peut donc laisser une erreur passagère, sans qu'aucune revue l'ait montrée avant l'écriture, et elle ne doit pas la laisser dans la version publiée. Pendant qu'un brouillon est ouvert, tout écrit déjà dans sa copie : propositions, acceptations, hypothèses (`outils.js`:579, `courant`). L'essai et les maquettes visent eux aussi le brouillon (`serveur.js`:238-240). Ouvrir un brouillon coûte 75 à 110 ms sur `guichet-epreuve`. Les décisions sur une hypothèse vont aujourd'hui dans le projet s'il n'y a pas de brouillon (`serveur.js`:613-623). On les y laisse : `requirements.json` n'est pas exécuté (`serveur.js`:50-53), et la décision 8 leur ôte leur effet de bord, qui était de périmer toutes les propositions. L'acceptation directe dans le projet (« Accepter », à côté de « Accepter dans un brouillon », `client/actions.js`:137-140 ; `outils.js`:745-780) n'a pas la raison d'une saisie : la revue a montré, avant le clic, les anomalies que la sélection introduit (`vue-revue.js`:113), et l'analyste décide en les voyant.
   Écartés : écrire une saisie dans le projet, qui publierait chaque saisie sans relecture et y laisserait les erreurs ; demander à l'analyste où écrire à chaque saisie ; faire passer aussi les hypothèses par le brouillon, ce qui changerait un comportement validé sans gain ; faire passer toute acceptation par un brouillon, qui changerait aussi un comportement validé (à reprendre si le pilote montre des erreurs publiées par acceptation directe).

2. **Les saisies consécutives forment une seule étape du brouillon, « Saisies directes », de source « analyste ». L'étape est complétée à chaque saisie et close dès qu'une autre écriture survient : proposition acceptée, hypothèse décidée, retour à une étape, demande de revue, écriture venue d'un autre processus. Chaque saisie reste une ligne d'un journal du brouillon.**
   Raison : chaque étape est un instantané complet de la copie (`brouillon.js`:101-123, `copierProjet`), soit 1,17 Mo et 264 fichiers sur `guichet-epreuve` (mesure `du -sb`). Le patron d'un formulaire du pilote compte « environ 12 membres, 9 transitions, 4 règles, 2 écrans et des droits recopiés » (`analyse-pilote-formulaires.md`:108), soit des dizaines de saisies. Avec une étape par saisie, cela ferait des dizaines de mégaoctets par formulaire et une frise illisible. Compléter l'étape en cours coûte 39 à 42 ms (mesure de `enregistrerEtape`). Le journal sert à trois choses : annuler (décision 7), relire (relecture d'un brouillon, `revue-brouillon.js`) et informer l'assistant (décisions 9 et 13). La source « analyste » existe déjà (`interface.js`:126).
   Écartés : une étape par saisie ; des étapes stockées en différences, un changement de format du brouillon qui n'est pas nécessaire au pilote (hors champ, section 18) ; ranger les saisies comme propositions acceptées dans le registre, qui encombrerait « Propositions » de centaines d'entrées.

3. **Les surfaces de saisie sont des formulaires posés sur les fiches du 14. Chaque champ simple s'enregistre à sa sortie ; une saisie composée (ajouter un attribut, une transition, une étape d'approbation) s'enregistre par un bouton. Les surfaces créent aussi ce qui a déjà son opération : une entité, une énumération depuis l'attribut qui l'utilise, une règle nommée (de bibliothèque avec ses paramètres, ou « à développer »), une fonctionnalité, un cycle de vie, un circuit d'approbation par sa première étape. Jamais de JSON. Le système de design reçoit les composants Champ, Formulaire de fiche, Menu d'actions et Confirmation, composés de wf 0.11.1, avec un contour de champ à 3:1 au moins. « Saisir une proposition », qui demande du JSON, quitte le menu à la dernière étape.**
   Raison : les fiches ont une adresse et une empreinte d'élément, « sur lesquelles se branchent les formulaires de saisie » (`conception-studio-echelle.md`:258). Le parcours 2 veut « une vue par bloc, chacune avec sa propre surface de saisie » (`studio.md`:89), et « les listes de référence et les énumérations sont créées depuis l'attribut qui les utilise » (`studio.md`:100). Les créations ont déjà leur opération (`ajouterEntite`, `ajouterEnumeration`, `ajouterRegle`, `ajouterFonctionnalite`, `ajouterWorkflow`, `ajouterEtapeApprobation` avec `nouveauCircuit` ; `edition.js`, `NOMS_OPERATIONS`), et la décision 4 a besoin de créer une règle nommée pour choisir une condition. Le parcours 4 prévoit des « contrôles locaux à la sortie d'un champ » (`studio.md`:157). La garde `saisieEnCours` empêche déjà de redessiner sous un champ qui a le focus (`client/flux.js`:25-32 ; `client/dessin.js`:283). Le système n'a aucun composant de formulaire (`design/systeme-atelier/README.md`:86-99, où « Saisie » ne désigne que la zone de l'assistant). Le contour `control-border` vaut 1,51:1 sur le fond clair et 1,86:1 sur le fond sombre (`tokens.json`:19, calcul), sous le 3:1 du critère WCAG 1.4.11 ; `studio.md`:455 laisse ce point « à trancher ». « Saisir une proposition » montre du JSON (`vue-saisie.js`:7-17 ; `studio.md`:320), contre le principe 2 (`studio.md`:19).
   Écartés : un mode « édition » global de la fiche, qui ajoute un état à quitter ; laisser les créations à l'assistant, qui réduirait Modéliser à des retouches et obligerait à une conversation pour créer la règle d'une condition ; garder « Saisir une proposition » dans le menu ; un composant de formulaire demandé à wf, qui suppose une version publiée de wf avant tout essai (déjà écarté au 14, `conception-studio-echelle.md`:329).

4. **Pas de formules dans ce chantier. Une condition se saisit par une phrase guidée, « <membre> est (ou n'est pas) <valeur> », ou en choisissant une règle nommée, qu'on peut créer sur place (décision 3). Pour une règle de bibliothèque, les paramètres deviennent des champs. Tout le reste passe par l'assistant ou attend la réponse à la question 2 de `studio.md`.**
   Raison : la syntaxe des formules est une question ouverte (`studio.md`:279), et aucun traducteur vers JSON Logic n'existe ; seule la lecture existe (`lireExpression`, `src/maquettes/lecture.js`). Sur `guichet-epreuve`, les 36 contraintes `requiredIf` sont toutes de la forme `{"==" | "!=": [{"var": m}, valeur]}` (35 et 1). Sur les 210 transitions, les 6 qui ont une condition (`when`) citent une règle nommée, comme le seul `when` des 35 étapes d'approbation. 90 des 148 règles appellent une règle de bibliothèque (`currentUser`, `rh-socle:managerOf`, `business-lifecycle:awaitingDecision`) avec des paramètres littéraux ou un membre. Restent 8 contraintes `expr` et 58 règles en expression (inventaire de `guichet-epreuve`).
   Écartés : une syntaxe proche d'Excel, qui demande un analyseur et une relecture ; écrire l'expression brute, contraire au principe 2.

5. **Écrans : le studio fait les retouches d'un composant par les opérations typées existantes, sur la fiche de l'écran. On peut y changer un libellé, les rôles, une condition (choix d'une règle), déplacer vers le haut ou le bas, retirer, ou ajouter un champ lié à un attribut. La mise en page (onglets, colonnes, blocs nouveaux) reste dans l'éditeur de wf, en ligne de commande. Son import passe désormais par l'écriture commune : verrou, brouillon ouvert d'office comme pour une saisie, étape de source « éditeur de wireframes ». Il refuse toujours une erreur introduite.**
   Raison : `ajouterComposant`, `modifierComposant`, `deplacerComposant` et `retirerComposant` existent (`edition.js`, `NOMS_OPERATIONS`). L'éditeur de wf ne crée, ne supprime ni ne déplace d'écran (`ecrans-wf.md`:86), et le studio n'y est pas branché. Aujourd'hui, l'import écrit dans le projet par `ecrireEspace` en ignorant un brouillon ouvert (`ecrans-wf.js`:300, 328). La publication du brouillon est alors refusée, « le projet a changé » (`brouillon.js`:246-248). Le refus des erreurs ne tient plus à ce que personne ne les verrait : dans un brouillon, le studio les montre et la publication les arrête. Il tient à leur origine. Une erreur d'import naît de la mise en page (un champ lié à un attribut inconnu au fond d'un onglet), que le studio ne modifie pas. La refuser à l'import renvoie l'analyste vers le seul outil qui la corrige, pendant que sa session de wf est encore ouverte.
   Écartés : intégrer l'éditeur de wf dans le studio, qui suppose de servir wf en édition et une seconde politique de contenu ; un éditeur de mise en page propre au studio, qui referait wf ; un import qui écrit dans le projet quand aucun brouillon n'est ouvert, qui publierait la mise en page sans relecture.

6. **Une suppression est confirmée à part. La confirmation chiffre ce qui cite l'élément (« Utilisé par 4 écrans et 2 règles ») et dit les anomalies qu'aucune surface ne saura corriger (« 2 personas du jeu d'essai devront être corrigés par l'assistant »). Un renommage montre d'abord les éléments touchés et ne vaut que pour les sortes déjà renommables. Les références restantes ne bloquent pas : elles deviennent des anomalies. Seuls font exception les refus déjà en place et ceux de la liste fermée (section 8).**
   Raison : « Toute suppression est isolée et confirmée à part » (`studio.md`:206). Le studio montre « auparavant la liste des éléments touchés » (`studio.md`:102). L'index « où est utilisé » sert à cela (`edition.md`:261 ; `conception-studio-echelle.md`:260) ; il coûte 66 à 72 ms sur `guichet-epreuve`. `supprimerEntite` ne vérifie aucune référence et laisse les références orphelines en anomalies introduites (`edition.js`:442-445), conformément au principe 5. Certaines anomalies tombent hors des surfaces : supprimer un rôle applicatif rend `role-applicatif-inconnu`, une erreur, chaque persona qui le porte (`validateur-execution.js`:458-463), et le jeu d'essai n'a pas de surface (section 18). La confirmation fait donc la saisie à blanc (une validation, 70 à 93 ms) et nomme ces anomalies, pour que l'analyste sache que la publication attendra l'assistant. Le renommage ne couvre que les entités, les membres, les rôles, les règles et les paramètres (`edition.md`:310).
   Écartés : refuser toute suppression d'un élément cité, ce qui bloquerait l'enregistrement ; supprimer en cascade, qui fait des changements silencieux ; refuser la suppression d'un rôle applicatif tant qu'un persona le porte, qui bloquerait l'analyste sur une donnée qu'il ne peut pas saisir.

7. **Annuler et refaire s'appliquent saisie par saisie, dans l'étape « Saisies directes » en cours seulement. Annuler restaure les fichiers que la saisie a touchés, si aucun n'a changé depuis. Au-delà, on revient à une étape.**
   Raison : les opérations ne sont pas toutes inversibles : `supprimerEntite` ou une fusion de `modifierAttribut` perdent l'état d'avant. Restaurer le contenu d'avant des seuls fichiers touchés (un `domain.json` de 23 Ko sur `guichet-epreuve`) est exact et ne coûte qu'une écriture (22 ms mesurées pour un fichier). « Revenir à une étape » existe déjà et rend le même service à plus gros grain (`outils.js`:644 ; `brouillon.js`).
   Écartés : des opérations inverses, qu'il faudrait écrire et tester pour chaque opération ; annuler sans limite à travers les étapes et les propositions, qui recouvre le retour à une étape.

8. **Une proposition préparée avant vos saisies reste acceptable si elle produit toujours les mêmes changements, sur l'état que vous avez sous les yeux. Sinon, le studio vous montre ce qui a changé et vous propose de la recalculer, sans IA et sous le même numéro.**
   Mécanique : une proposition en attente est périmée si un fichier qu'elle écrit a changé depuis sa préparation, ou si ses opérations, rejouées sur l'état courant, échouent ou donnent d'autres résumés ligne à ligne. Le studio la rejoue de lui-même à l'ouverture de la revue et à l'acceptation. Il la recalcule à la demande (« Recalculer sur l'état actuel ») sous le même identifiant et montre les lignes changées. L'acceptation n'écrit que sur l'état où la revue a été calculée (section 12) ; sinon rien n'est écrit, la revue est redessinée avec ce qui a changé et un second clic est demandé. Le statut « périmée » est toujours calculé et n'est plus écrit au registre.
   Raison : aujourd'hui la péremption est globale. Toute écriture périme toutes les propositions en attente (`propositions.js`:13-21 ; `outils.js`:589), y compris une hypothèse confirmée : mesuré sur `guichet-epreuve`, une proposition en attente passe « périmée ». Avec l'édition directe, chaque saisie le ferait. La plupart des opérations désignent les éléments par leur nom, et leur rejeu est mécanique. Celles qui désignent par position (composants, `position` de `ajouterTransition` et de `ajouterEtapeApprobation`) peuvent viser autre chose après une saisie concurrente : la décision 14 ci-dessous leur fait porter le contenu attendu, et leur rejeu échoue (`position-perimee`) au lieu de viser à côté. Un rejeu peut aussi annuler en silence une modification concurrente de la même propriété : seule la comparaison des résumés ligne à ligne le révèle (essai : la ligne « libellé « Nom de la salle » ajouté » devient « libellé : « Désignation » → « Nom de la salle » »). Des résumés identiques peuvent enfin cacher une anomalie nouvelle ou un signalement de plus : c'est pourquoi l'acceptation se juge sur l'état de la revue, pas sur les seuls résumés. La décision 14 du 14 renvoie ce choix ici (`conception-studio-echelle.md`:349). Rejouer coûte ce que coûte `preparerProposition`, 163 à 280 ms sur `guichet-epreuve`. Écrire « périmée » au registre lors d'une tentative d'acceptation (`outils.js`:756-758) rend le statut incohérent : une proposition jamais tentée redevient « en attente » si l'état revient, une proposition tentée ne le redevient jamais.
   Écartés : garder la péremption globale ; une péremption par fichier sans rejeu, qui ignore les dépendances par références et par validation (`conception-studio-echelle.md`:349) ; une péremption par empreinte d'élément, suggérée par le 14 (`conception-studio-echelle.md`:1035), parce qu'une opération touche souvent plusieurs éléments (un renommage met à jour toutes les références) et que l'élément ne dit pas mieux que le fichier si le rejeu donnera les mêmes changements ; elle aurait seulement évité qu'une saisie sur une entité affiche « périmée » dans la liste pour une proposition qui touche une autre entité du même `domain.json`, ce que l'ouverture de la revue corrige par le rejeu ; un recalcul confié à l'IA, qui demande une conversation et peut changer les opérations ; une nouvelle proposition qui « remplace pX », qui perd les demandes de revue et les retours.

9. **Pendant une conversation de l'assistant en mode Proposer, les surfaces de saisie passent en lecture, avec un bandeau « L'assistant prépare des changements : vos saisies reprendront à la fin » et le bouton « Arrêter ». En mode Discuter, la saisie reste permise. Au tour suivant, l'assistant reçoit le journal des saisies faites depuis sa dernière conversation, joint au message de l'analyste.**
   Raison : le programme relève qu'il manque « le journal des changements de l'analyste et une garde contre une saisie pendant une conversation » (`programme-version-utilisable.md`:260). Le retour à une étape a déjà cette garde (`serveur.js`:727-738). En mode Discuter, l'assistant n'écrit rien (`assistant.md`:35). Le message de l'analyste dit déjà qu'un brouillon est ouvert (`moteurs/consigne.js`:56-67). Y joindre le journal vaut pour tous les moteurs, sans outil que l'IA doive penser à appeler. Une acceptation pendant une conversation reste permise (`studio.md`:413) : c'est une décision sur ce que l'assistant propose.
   Écartés : laisser saisir pendant une conversation Proposer, ce qui ferait arriver les propositions de l'assistant déjà périmées ; un outil `journal_lire`, que l'IA peut oublier ; arrêter d'office la conversation à la première saisie.

10. **« Proposer un changement » s'étend aux paramètres, aux rôles applicatifs, aux fonctionnalités, aux règles, aux modules et aux entités du catalogue. Une entité du catalogue n'a pas de surface de saisie. Son bouton joint à la demande ce qui reste possible : des éléments locaux qui la citent (relation, entité associée). Aucun point d'extension ne s'applique aujourd'hui à une entité.**
    Raison : ce sont les manques notés (`studio.md`:527 ; `conception-studio-echelle.md`:1035). `decrireElement` n'accepte que 7 sortes (`studio/modele.js`:13), alors que les fiches en servent 13 (`fiches.js`:20). Un module du catalogue ne se personnalise que par ses points d'extension (`CLAUDE.md`). La résolution n'applique que `hide` (`resolution.js`:113-115), et seulement aux fonctionnalités et aux écrans (`resolution.js`:239, 282, 310, 323) ; une autre personnalisation est relevée sans effet (`capacites.js`:184-191), et le point `entities.Agent.attributes: add` de `rh-socle` n'est pas exécutable (`analyse-pilote-formulaires.md`:77). La mention de `hide` est donc réservée au texte joint pour une fonctionnalité ou un écran du catalogue. La structure reste sans bouton : c'est une donnée du jeu d'essai (`conception-studio-echelle.md`, annexe, raison 12).
    Écartés : une surface de saisie sur une entité du catalogue ; un bouton sur une structure ; annoncer `hide` pour une entité, qui promettrait à l'IA un geste sans effet.

11. **Exigences et hypothèses : de nouvelles opérations typées pour ajouter et modifier une exigence, la lier à un élément ou à un scénario, et ajouter une hypothèse. Elles se saisissent dans la page Besoin. L'assistant les reçoit aussi, avec les gardes actuelles : aucune décision, aucun lien vers un scénario tenu à l'écart.**
    Raison : seules `confirmerHypothese` et `rejeterHypothese` sont typées (`edition.js`:1063-1079 ; programme, section 13, « Exigences : seulement confirmer et rejeter », V). L'assistant rédige le besoin par opérations génériques, que `scenarios.js` contrôle (`src/assistant/scenarios.js`:255-300). Sans opération typée, l'analyste ne relie pas un élément saisi à l'exigence qu'il réalise. Les scénarios tenus à l'écart restent visibles de l'analyste seul (`studio.md`:345).
    Écartés : laisser le besoin aux génériques ; une saisie de `realizedBy` sur chaque fiche, qui multiplie les surfaces (on lie depuis l'exigence).

12. **Une saisie est enregistrée en moins d'un tiers de seconde, brouillon déjà ouvert, sur le plus gros projet d'épreuve. Les autres cibles de la section 4 sont mesurées sur `guichet-epreuve` par le banc du 14 et bloquent chacune à partir de l'étape du 13 qui les rend possibles. Un temps ne bloque qu'au-delà de trois fois sa cible.**
    Raison : c'est la règle du 14 (`conception-studio-echelle.md`, décision 1 ; `tests/studio-echelle/cibles.js`). Aujourd'hui, une modification sans IA passe par une proposition puis son acceptation : 413 à 550 ms dans le projet, 688 à 901 ms dans un brouillon. La cible de 300 ms est la somme de ses composantes, sans marge cachée : passe unique (ouvrir, appliquer, valider, comparer, écrire) 110 à 120 ms, dont 70 de validation ; étape complétée 39 à 42 ms ; index « où est utilisé » de la fiche renvoyée 66 à 72 ms ; modèle résolu 23 à 30 ms pour une fiche de cycle, de transition ou de règle (`serveur.js`:365) ; soit 212 à 264 ms avant HTTP. Le banc du 14 en est déjà à son étape 9 (`cibles.js`:15) : les cibles du 13 portent `chantier: 13` et se jugent contre un compteur à part, `ETAPE_13` (section 17).
    Écartés : une cible de 200 ms, que ses propres composantes dépassent ; un index « où est utilisé » tenu à jour par module, parce qu'une référence traverse les modules (à reprendre si la cible n'est pas tenue à l'étape 5) ; une fiche renvoyée sans « Utilisé par » recalculé, qui montrerait un compte faux juste après l'ajout d'un champ ; des cibles fixées à la main sans banc, que rien ne garde.

13. **Le serveur MCP lancé à part garde l'outil `accepter`, comme aujourd'hui. Mais il n'accepte que sur l'état où il a montré les résumés : si le projet ou le brouillon a changé depuis, il rejoue la proposition, n'écrit rien et rend les nouveaux résumés, qu'il faut accepter par un second appel. Ses réponses à `proposer` et `accepter` portent les saisies directes de l'analyste faites depuis son appel précédent.**
    Raison : le principe 3 (« L'IA propose, l'analyste décide ») n'est garanti par le code que dans le studio. Le serveur lancé à part sert `accepter` par défaut (`bin/assistant-mcp.js`:30-33), et seule la consigne demande à l'IA de n'appliquer que ce que l'analyste accepte (`outils-mcp.js`:12). C'est un usage validé : l'analyste lit les résumés dans son client MCP. L'édition directe y ajoute un risque : une IA qui accepte, dans le brouillon où l'analyste saisit, une proposition rejouée sur des saisies qu'elle ne connaît pas. Les deux gardes le lèvent sans casser `npm run assistant` : ce qui est écrit est ce qui a été montré dans le client, et l'IA sait ce que l'analyste a changé.
    Écartés : ne servir `accepter` qu'avec une option explicite (`--avec-decision`), qui changerait l'usage validé du serveur lancé à part (à reprendre si le pilote l'utilise) ; refuser toute acceptation dans un brouillon qui contient des saisies directes, qui bloquerait l'usage ordinaire ; laisser le comportement sans garde.

### Choix techniques, sauf objection

14. **Opérations : une liste fermée de 29 opérations typées s'ajoute (section 8), avec leurs refus codés. Une surface n'envoie que des opérations typées : jamais `ajouter`, `remplacer`, `supprimer` ni `migrerElements`. Un élément désigné par sa position (contrainte, étape d'approbation, composant d'écran) porte aussi le contenu attendu à cette position. Si ce contenu a changé, l'opération est refusée (`position-perimee`).**
    Raison : `NOMS_OPERATIONS` en compte 65, dont 3 génériques (`edition.js`:1222). La modification et la suppression manquent pour la plupart des sortes (programme, section 13, « Liste des opérations typées », PF ; `edition.md`:312). Les composants se désignent par un pointeur positionnel (`/content/1/card/content/0`), fragile au rejeu et aux saisies concurrentes. Les étapes d'approbation n'ont pas d'identifiant (`business-lifecycle/schemas/workflow.schema.json`, `$defs/step`). La section 8 énumère aussi ce qui reste hors de la liste, sorte par sorte, pour qu'elle soit réellement fermée.
    Écartés : ouvrir les génériques aux surfaces, ce qui revient au JSON ; un identifiant caché par composant, contraire à `CLAUDE.md` (« sans identifiant caché »).

15. **Toute écriture du projet ou du brouillon se fait sous un verrou exclusif entre processus (`.defar/ecriture.verrou`), créé d'un seul geste avec son contenu, réputé abandonné seulement quand son processus n'existe plus, et repris par renommage. À l'intérieur du verrou : on relit, on contrôle l'état attendu, on applique, on valide, on écrit tous les fichiers en temporaires, puis un journal d'intention, et seulement ensuite les renommages. Un écrivain arrêté en cours de route est terminé par le suivant. Le registre des propositions, la fiche du brouillon et le journal des saisies passent sous le même verrou et dans la même intention. Tous les écrivains le prennent : le studio, le serveur MCP lancé à part, l'import de wf et l'atelier des parties à implémenter.**
    Raison : la seule sérialisation est la file d'une session, interne à un processus (`outils.js`:593-597). Un serveur MCP lancé à part sert `accepter` par défaut (`bin/assistant-mcp.js`:33). Un essai à deux sessions dans un même processus (deux files, `Promise.allSettled`) a perdu une acceptation sans trace : les deux propositions étaient marquées « acceptée », mais le second écrivain a réécrit `domain.json` dans son état de départ. Deux processus n'ont pas plus de protection, puisque chaque session a sa file. `ecrireEspace` réécrit par `writeFileSync`, sans renommage, et supprime tout fichier absent de son espace (`espace.js`:124-143). Un essai déterministe l'a vu supprimer une fonctionnalité créée entre-temps par l'autre écrivain. `registre.mettreAJour` lit puis réécrit sans protection (`propositions.js`:57-63). `ouvrirBrouillon` calcule sa base après la copie (`brouillon.js`:73, 81). Beaucoup d'écritures touchent plusieurs fichiers (renommage, `supprimerEntite`, acceptation de plusieurs lignes, publication) : un renommage par fichier ne les rend pas atomiques ensemble, et une publication interrompue laisse aujourd'hui un projet à moitié écrit, que `brouillon.js`:246-248 refuse ensuite de compléter. L'atelier écrit `provenance.json` dans le projet (`implementer.js`:345-351), un fichier JSON de l'espace. Prendre et rendre le verrou coûte 0,1 ms (mesure). La plus longue section mesurée, une acceptation dans un brouillon, dure 482 à 618 ms.
    Écartés : un écrivain unique, où le serveur MCP déléguerait au studio, alors qu'il doit marcher sans studio (`npm run assistant`) ; un simple contrôle d'empreinte dans `ecrireEspace` sans verrou, qui laisse une fenêtre et ne protège ni le registre ni la fiche du brouillon ; un verrou retiré à l'âge, qui ôterait le verrou à un processus suspendu en pleine écriture ; le « verrou doux par élément » du rapport, qui sert à plusieurs analystes (hors champ, `studio.md`:413, « un seul analyste à la fois »).

16. **Une route de saisie, `POST /api/saisies`, porte l'opération typée, l'élément et son `empreinteElement` lue sur la fiche, qui joue le rôle d'un If-Match. La réponse porte la fiche à jour, les compteurs, les anomalies introduites et corrigées, et l'identifiant de l'écriture. La page qui écrit se redessine depuis cette réponse. Elle ignore les événements du flux portant son identifiant, et ne relit l'index que pour le module touché.**
    Raison : chaque fiche porte déjà `empreinteElement` (`fiches.js`:143-156), « qui servira au 13 à savoir qu'une saisie part d'un état dépassé » (`fiches.js`:150). Une page qui accepte relit aujourd'hui 80,5 Ko : l'index deux fois (47 Ko), `/api/projet` trois fois (12,9 Ko), `/api/propositions` trois fois. Il s'écoule 357 à 379 ms entre le clic et le message, dont 255 à 264 ms de réponse (mesures). Le double rechargement vient de l'action, qui recharge après son envoi (`client/actions.js`), et des événements du flux qui arrivent pendant ce temps (`client/flux.js`:35-43). La fiche renvoyée calcule son « Utilisé par » sur l'état nouveau (`ficheCourante`, `serveur.js`:358-366) : c'est l'index compté dans la décision 12, que la lecture suivante de la même fiche retrouve en cache (`serveur.js`:319).
    Écarté : faire passer chaque saisie par une proposition puis son acceptation, deux allers-retours et deux validations (`edition.js`:1257-1271).

## 2. Contradictions et corrections

**Entre documents**
- **Numéros des parcours.** La commande de ce chantier parle du « parcours 2 « Faire évoluer » ». Dans `studio.md`, le parcours 2 est « Modéliser » (l. 89 : « Une vue par bloc, chacune avec sa propre surface de saisie ») et « Faire évoluer » est le parcours 5 (l. 192). Le constat du programme « Parcours 2 absent de l'ordre de réalisation ; le parcours 4 aussi » (l. 215) vise Modéliser et Corriger. Ce chantier réalise les surfaces de Modéliser, retouches et créations qui ont déjà leur opération (décision 3), et la seconde voie de l'étape 2 de Faire évoluer (« ou modifie directement une vue », l. 199). De Corriger, il ne prend que la validation à la saisie (section 9).
- **`orientation.md`:164.** La ligne « 13. Studio à l'échelle » est un rang du tableau de la feuille de route, pas le chantier 13.
- **La note « seize chantiers » n'est pas dans le dépôt** (déjà relevé par `conception-studio-echelle.md`:85). Le chantier 13 n'est connu que par les constats du programme (section 13) et par les affirmations corrigées (l. 259-261).
- **Écrans : studio ou éditeur de wf.** `studio.md`:106-107 fait ajuster l'écran « dans l'éditeur de wireframes » depuis le studio. `ecrans-wf.md`:86 et le code (rien dans `src/studio/`) en font une ligne de commande à part. Tranché par la décision 5.
- **`conception-capacites.md`:293** : « Le studio n'offre pas de palette d'opérations : une opération se saisit en JSON ». Cette phrase devient fausse avec les surfaces. Le filtre qu'elle impose reste : les opérations d'un type ne sont offertes que si sa capacité est déclarée.
- **Validation à la saisie.** `studio.md`:158 met la validation globale « en arrière-plan, après chaque modification enregistrée ». Elle tient ici dans la réponse de la saisie (70 à 93 ms sur `guichet-epreuve`), toujours sans fenêtre. La phrase sera amendée.
- **Deux chemins d'écriture, deux règles d'erreur.** L'acceptation écrit même si la sélection introduit des erreurs (`outils.js`:775-780 ; `vue-revue.js`:113, « le projet a des erreurs après acceptation »), conformément au principe 5. Seule une anomalie de capacité née d'une sélection partielle la fait refuser (`liens-capacites.js`:166-185). L'import de wf, lui, refuse toute erreur introduite (`ecrans-wf.js`:325-327 ; `ecrans-wf.md`:70). Ce chantier garde les deux règles, pour la raison donnée par la décision 5 (l'erreur d'import naît d'une mise en page que seul wf corrige), et le dit dans `ecrans-wf.md`.
- **Garde pendant une conversation.** Le programme demande une garde contre une saisie pendant une conversation (l. 260), et `studio.md`:413 permet une acceptation pendant une conversation. La décision 9 tient les deux.
- **`edition.md`:312** (« restent génériques ») ne cite ni `modifierEntite`, ni `modifierRelation`, ni les retraits d'état, de transition et de rôle, que le programme relève (section 13, PF). La liste sera refaite avec la section 8, qui énumère aussi ce qui reste générique.
- **Péremption par élément.** `conception-studio-echelle.md`:1035 suggère une « péremption par empreinte d'élément, déjà servie ». La décision 8 la considère et l'écarte, avec sa raison.

**Entre documents et code**
- **Lignes qui ont glissé.** Dans le programme (section 13) : « Proposer un changement » est à `serveur.js`:696 (`decrireElement`), et non 372-373 ni 406 (annotation du 9 décembre, l. 213) ; la décision sur une hypothèse est à `serveur.js`:613-623 et non 453-458 ni 319-320 ; la péremption est à `outils.js`:589 et 756-758 et non 405 et 556-559 ; `confirmerHypothese` et `rejeterHypothese` sont à `edition.js`:1063-1079 et non 669-689. Dans `conception-studio-echelle.md` : la file des décisions est à `outils.js`:593-597 et non 559-560 (l. 264) ; la péremption est à `outils.js`:589 et 756-758 et non 683 et 725 (l. 349).
- **Statut « périmée »** : calculé à la lecture (`outils.js`:589), mais écrit pour toujours lors d'une tentative d'acceptation (l. 756-758). Le commentaire du retour à une étape suppose le calcul (l. 636-641). Corrigé par la décision 8.
- **Deux empreintes pour le besoin.** Les résultats des scénarios survivent à une décision sur une hypothèse (`empreinteDuJeu`, `serveur.js`:50-53), mais toutes les propositions en attente en sont périmées (`empreinteEspace` couvre `requirements.json`). La mesure le confirme sur `guichet-epreuve`. Levé par la décision 8.
- **Écritures non sûres** : `ecrireEspace` écrit sans renommage et supprime les fichiers absents (`espace.js`:124-143). `ouvrirBrouillon` calcule `base` après la copie (`brouillon.js`:73, 81) : une écriture intercalée serait écrasée à la publication. `registre.lister` n'attrape pas une lecture coupée (`propositions.js`:32-35, 41). Une publication interrompue laisse un projet à moitié écrit (`brouillon.js`:251-259) et la suivante est refusée (l. 246-248). `assistant.md`:152 et `studio.md`:413 reconnaissent la course entre processus. Levé par la décision 15.
- **L'atelier et le brouillon.** `npm run implementer` écrit `provenance.json` dans le projet même quand un brouillon est ouvert (`implementer.js`:345-351). La publication du brouillon est alors refusée (`brouillon.js`:246-248), et, si elle passait, elle réécrirait la copie plus ancienne de ce fichier. Levé par la décision 15 et la section 11.
- **`edition.md`:35** attribue `definition` à `supprimerRelation`, qui ne prend que `module`, `entite` et `relation` (`edition.js`:466).
- **Contour des champs** : `studio.md`:455 dit le contraste « à trancher ». Le calcul donne 1,51:1 en clair et 1,86:1 en sombre, sous 3:1. Tranché par la décision 3.

## 3. Ce que garantit l'édition directe

- **Les mêmes changements par les deux voies.** Une saisie est une opération typée, celle que l'assistant proposerait. Elle passe par `appliquerOperations`, le validateur et `comparer`. Son résumé est celui d'une ligne de proposition (`studio.md`:199 et principe 4).
- **Jamais de JSON.** Les formulaires parlent le vocabulaire des vues. Les messages de refus sont ceux des opérations ; les anomalies sont dites par leur lieu (`lieux.js`).
- **L'enregistrement n'est jamais bloqué par une anomalie ; la publication l'est par les erreurs.** Seuls refusent : une opération invalide (paramètre manquant, élément introuvable, refus codé), un élément changé depuis l'ouverture de la fiche (409), une conversation Proposer en cours.
- **Aucune écriture perdue ni laissée à moitié par l'outillage.** Deux écrivains de l'outillage (studio, serveur MCP lancé à part, import de wf, atelier), dans un ou deux processus, ne partent jamais du même état pour écrire chacun le sien : le second voit l'écriture du premier, ou il est refusé. Une écriture interrompue est terminée par l'écrivain suivant (journal d'intention, section 11). Réserves : un projet ouvert depuis deux machines sur un disque partagé, et les écritures hors outillage (un développeur, Git), qui ne prennent pas le verrou ; elles sont signalées par `horsEtapes` et par le refus de publication.
- **Aucune saisie silencieuse pour l'assistant.** Ce que l'analyste a changé lui est dit au tour suivant, et au serveur MCP lancé à part dans ses réponses (décision 13).
- **Ce qui est accepté est ce qui a été montré.** Une acceptation n'écrit que sur l'état où sa revue a été calculée. Une proposition n'est déclarée périmée que pour une raison montrée : le fichier ou la ligne en cause.

Ce qu'elle ne fait pas : plusieurs analystes en même temps, des comptes, un studio hébergé (`studio.md`, question 6) ; un éditeur de formules ; un éditeur de mise en page d'écran ; la saisie sur un module du catalogue ; le renommage des sortes qui ne se renomment pas encore (transitions, écrans, fonctionnalités, événements…) ; le retrait d'un état ou d'une valeur d'énumération et la migration des données en service quand un code change (chantier 8).

## 4. Chiffres de départ et cibles

Mesures du 9 décembre 2026 (voir l'en-tête). Une cible bloque à partir de l'étape du chantier 13 indiquée (section 17), jugée contre le compteur `ETAPE_13`. Avant, le banc consigne la mesure sans bloquer. Comme au 14, un temps ne bloque qu'au-delà de son plafond, fixé à trois fois la cible.

| Mesure sur `guichet-epreuve` | Aujourd'hui | Repère | Cible | Plafond | Bloque dès (13) |
|---|---|---|---|---|---|
| Saisie enregistrée, brouillon déjà ouvert (envoi → réponse avec la fiche à jour) | par proposition puis acceptation : 206-283 + 482-618 ms | passe unique 110-120 ms ; étape complétée 39-42 ms ; index de la fiche 66-72 ms ; modèle résolu 23-30 ms (cycle, transition, règle) ; total 212-264 ms avant HTTP | ≤ 300 ms | 900 ms | étape 5 |
| Première saisie, sans brouillon (en ouvre un) | par proposition puis acceptation dans le projet : 217-280 + 196-270 ms | ouverture d'un brouillon 75-110 ms, en plus de la ligne précédente | ≤ 420 ms | 1 260 ms | étape 5 |
| Page qui saisit : clic → fiche redessinée | 357-379 ms jusqu'au message (acceptation) | réponse de la saisie, puis redessin sans relecture | ≤ 400 ms | 1 200 ms | étape 6 |
| Octets relus par la page qui saisit | 80,5 Ko | fiche de `ZoneDemandee` 2,1 Ko ; la plus lourde (`rh-socle:Agent`) 19,9 Ko | ≤ 30 Ko | bloquant | étape 6 |
| Autre page ouverte sur une fiche non touchée | redessin poussé du banc du 14 : 530-620 ms (`studio.md`:527) | cible du 14 | inchangée : 500 ms, plafond 1 500 ; 30 000 octets | — | déjà en place (14) |
| Annuler la dernière saisie | — | une écriture de fichier 22 ms ; validation 70-93 ms ; étape 39-42 ms ; index 66-72 ms | ≤ 300 ms | 900 ms | étape 5 |
| Liste des propositions avec la péremption par fichiers | `propositions()` de la session, 5 propositions en attente : 10,6 ms | empreintes par fichier 2,8 à 4,8 ms | ≤ 25 ms | 75 ms | étape 3 |
| Recalcul d'une proposition d'une ligne | — | `preparerProposition` 163-280 ms | ≤ 400 ms | 1 200 ms | étape 3 |
| Relecture d'un brouillon de 150 changements, avant dépli | relecture du 14 : 873 nœuds, 5 040 px pour 44 changements, liste non repliée (`conception-studio-echelle.md`:878, 901) | trois formulaires de 45 à 60 changements chacun (estimation tirée du patron, `analyse-pilote-formulaires.md`:108) | cibles de la revue d'une proposition : ≤ 1 423 nœuds, ≤ 4 148 px | bloquant | étape 6 |
| Écriture concurrente | mesuré avec deux sessions d'un même processus : une acceptation perdue | — | deux processus : aucune perte ; le second refusé ou rejoué | bloquant | étape 2 |
| Écrivain tué au milieu d'une écriture de plusieurs fichiers | publication : projet à moitié écrit, brouillon bloqué | — | état final complet ou inchangé, registre et brouillon cohérents | bloquant | étape 2 |

Sur `gestion-salles`, la passe unique mesure 16 ms et l'étape complétée 4,5 ms. La première saisie d'une session, à froid, n'est pas encore mesurée : une première proposition coûte 816 à 1 158 ms à froid, et l'étape 1 fixera sa cible sur la saisie servie (section 20).

## 5. Principe : une saisie, une opération, le validateur, une étape

Une saisie suit ce chemin, dans la file des décisions de la session et sous le verrou de la décision 15 :
1. Le client construit l'opération typée à partir du formulaire, avec ses noms. L'analyste ne la voit pas : il ne voit que des champs.
2. Le serveur relit l'état courant. Il vérifie que l'élément a la même `empreinteElement` que la fiche ouverte (sinon 409 : la fiche à jour est renvoyée et la saisie n'est pas faite), puis contrôle l'opération (`verifierEntree`, le même schéma que pour l'assistant).
3. S'il n'y a pas de brouillon, il en ouvre un (décision 1). La base est calculée avant la copie.
4. Il applique l'opération sur une copie et valide une seule fois. L'état d'avant est celui déjà vérifié par empreinte (`etatCourant`), ce qui donne les anomalies introduites et corrigées sans seconde validation. Il calcule le résumé par `comparer`.
5. Il écrit les fichiers changés, l'étape « Saisies directes » complétée et la ligne du journal, par temporaires, intention et renommages (section 11). La ligne contient : date, élément, opération, résumés, et pour chaque fichier touché son contenu d'avant et l'empreinte d'après.
6. Il répond avec la fiche à jour, les compteurs et les anomalies, et la veille pousse les différences aux autres pages.

Le journal vit sous `.defar/brouillon/`, avec la fiche du brouillon. Il est archivé avec elle à la publication ou à l'abandon. Le retour à une étape marque « annulées » les saisies des étapes annulées. La relecture d'un brouillon les lit comme une étape ordinaire : ses changements sont dans la différence finale (`conception-studio-echelle.md`, décision 10), repliés par module puis par élément (cible de la section 4).

## 6. Surfaces de saisie par sorte

Les fiches sont celles du 14 (`fiches.js`:20), plus une sorte `enumeration` ajoutée à l'étape 6 : `SORTES_FICHE` n'en a pas, alors que `contenuElement` sait déjà en calculer l'empreinte (`empreintes.js`:42). Sa fiche s'ouvre depuis l'attribut qui l'utilise et par la recherche ; elle porte l'`empreinteElement` qui garde ses saisies. Les opérations marquées « + » sont nouvelles (section 8).

| Fiche | Saisies | Opérations |
|---|---|---|
| Module (vue Objets) | créer une entité | `ajouterEntite` |
| Entité locale | libellé, description, attribut d'affichage, liste de référence, comportements (audit, suppression logique, verrou optimiste, historique) ; ajouter un attribut ou une relation ; supprimer l'entité | `modifierEntite` +, `ajouterAttribut`, `ajouterRelation`, `supprimerEntite` |
| Attribut (dans la fiche de son entité) | libellé, type, obligatoire, lecture seule, défaut, liste ; créer la liste depuis l'attribut ; renommer ; supprimer | `modifierAttribut`, `ajouterEnumeration`, `renommer`, `supprimerAttribut` |
| Relation | libellé, obligatoire, composition, lecture seule ; renommer ; supprimer | `modifierRelation` +, `renommer`, `supprimerRelation` |
| Contraintes (fiche d'entité) | contraintes prédéfinies (après, avant, supérieur à, inférieur à, entre, unique) ; obligatoire sous condition par phrase guidée ; une contrainte en expression se lit et se retire, mais se modifie par l'assistant | `ajouterContrainte` +, `modifierContrainte` +, `retirerContrainte` + |
| Énumération (fiche `enumeration`) | libellé de la liste et des valeurs ; ajouter une valeur ; supprimer la liste non utilisée | `modifierEnumeration` +, `modifierValeurEnumeration` +, `ajouterValeurEnumeration`, `supprimerEnumeration` + |
| Fonctionnalité | créer (depuis le module) ; libellé, description | `ajouterFonctionnalite`, `modifierFonctionnalite` + |
| Cycle de vie | créer (depuis la fonctionnalité, sur un attribut de type liste) ; libellé, état initial ; état : libellé, final, modifiable ; ajouter un état ; transition : libellé, de, vers, rôles, champs exigés, condition (règle) ; ajouter ou supprimer une transition | `ajouterWorkflow`, `modifierCycle` +, `modifierEtat` +, `ajouterEtat`, `modifierTransition`, `ajouterTransition`, `supprimerTransition` + |
| Circuit d'approbation | créer par sa première étape ; mode, quorum, refus, sans approbateur, auto-approbation ; étape : libellé, approbateur (rôle ou règle), condition (règle), délai, relance ou escalade ; ajouter, retirer, déplacer une étape ; supprimer le circuit qu'aucune transition ne cite | `ajouterEtapeApprobation` (avec `nouveauCircuit`), `modifierCircuit` +, `modifierEtapeApprobation` +, `retirerEtapeApprobation` +, `deplacerEtapeApprobation` +, `supprimerCircuit` + |
| Droits d'un module (matrice) | cocher une case ; portée ; condition de rattachement ; droit sur un paramètre | `accorderFonctionnalite`, `retirerFonctionnalite`, `definirPortee`, `conditionnerRole`, `accorderParametre`, `retirerParametre` |
| Droits sur une entité | accès, exceptions par attribut, filtre (règle nommée), création, modification, suppression | `modifierDroits`, `retirerDroits` |
| Rôle de module | libellé, description ; ajouter ; supprimer | `modifierRole` +, `ajouterRole`, `supprimerRole` + |
| Rôle applicatif | libellé ; inclure ou retirer un rôle de module ; ajouter ; supprimer | `modifierRoleApplication` +, `ajouterRoleApplication`, `supprimerRoleApplication` + |
| Paramètre | libellé, défaut, bornes, description ; ajouter ; supprimer | `modifierParametre`, `ajouterParametre`, `supprimerParametre` |
| Règle | créer (de bibliothèque avec ses paramètres, ou « à développer » avec son texte), y compris depuis un champ de condition ; libellé, description, message ; paramètres d'une règle de bibliothèque ; texte d'une règle à développer ; supprimer | `ajouterRegle`, `modifierRegle`, `supprimerRegle` + |
| Écran | titre, description ; composants (section 7) ; supprimer | `modifierEcran`, opérations de composant, `supprimerEcran` + |
| Module | version d'un module du catalogue (vaut pour tout le projet) | `modifierVersionCatalogue` + |
| Automatisme | opérations du type, si sa capacité est déclarée (`job.modifierPlanification`…) | opérations des types |
| Entité du catalogue, structure | aucune saisie (décision 10) | — |

Chaque surface montre ses champs avec le libellé métier, des listes pour les références (membres, rôles, règles, états) et une **recherche dans la liste** au-delà de vingt choix, parce que `wf-select` n'a ni recherche ni groupes (`studio.md`:463). Les composants Recherche et Liste groupée du 14 s'y prêtent. La fiche d'un membre reste celle de son entité.

## 7. Écrans et éditeur de wf

Sur la fiche d'un écran, chaque composant rendu reçoit un menu d'actions : modifier le libellé, les rôles, la condition (règle) ; monter ou descendre parmi ses voisins ; retirer. Sous un conteneur, on peut aussi ajouter un champ lié à un attribut de l'entité de l'écran, y compris à travers une relation (`salle.nom`, `studio.md`:108). Chaque action est une opération de composant existante, qui porte le pointeur et le composant attendu (décision 14).

Le reste passe par l'éditeur de wf : onglets, colonnes, blocs nouveaux, gabarits. L'import (`npm run ecrans-wf -- --importer`) ouvre une session et passe par l'écriture commune. Il prend le verrou, ouvre le brouillon s'il n'y en a pas (décision 5), y écrit, enregistre une étape de source « éditeur de wireframes », et refuse toujours une erreur introduite. La fiche de l'écran indique la commande d'export et d'import. Le studio ne lance pas l'éditeur.

## 8. Opérations typées à ajouter (liste fermée)

Toutes s'appliquent aux modules locaux ou au projet (`app.json`, `requirements.json`), jamais à un module du catalogue, tout ou rien, et ont leur résumé dans `comparaison.js`. Les retraits entrent dans `SUPPRESSIONS` (`outils.js`:287). Chacune a son schéma d'outil (`PARAMETRES` et `OBLIGATOIRES`, `outils.js`:33-131), son périmètre (`cibleDe`, `dansPerimetre`, l. 206-283) et sa ligne dans `edition.md`. L'assistant les reçoit aussi, sauf mention.

| Opération | Effet | Refus (code ou message) |
|---|---|---|
| `modifierEntite` | fusion des seules propriétés `label`, `description`, `display`, `referenceList`, `behaviors.audit`, `behaviors.softDelete`, `behaviors.optimisticLock`, `behaviors.history` ; `null` retire | entité introuvable ; `propriete-reservee` pour toute autre propriété, avec le geste qui convient : `behaviors.dataScope` par `cloisonnerEntite` et `decloisonnerEntite` (refus `capacite-non-activee` compris), `key` par l'assistant (la clé métier change l'identité des données), attributs, relations et contraintes par leurs opérations |
| `modifierRelation` | fusion, comme `modifierAttribut` | relation introuvable |
| `ajouterContrainte` | ajoute une contrainte | contrainte invalide pour le schéma |
| `modifierContrainte`, `retirerContrainte` | par position, avec la contrainte attendue | `position-perimee` |
| `modifierEnumeration` | libellé de la liste | liste introuvable |
| `modifierValeurEnumeration` | libellé d'une valeur ; le code ne change pas | valeur introuvable |
| `supprimerEnumeration` | retire la liste | `enumeration-utilisee` tant qu'un attribut ou un cycle de vie s'en sert |
| `modifierCycle` | libellé ; état initial | cycle introuvable ; état initial qui n'est pas un code de l'énumération d'état |
| `modifierEtat` | libellé, final, modifiable | état introuvable |
| `supprimerTransition` | retire la transition ; les boutons qui la citent deviennent des anomalies | transition introuvable |
| `modifierCircuit` | mode, quorum, refus, sans approbateur, délégation, auto-approbation | circuit introuvable |
| `modifierEtapeApprobation`, `retirerEtapeApprobation`, `deplacerEtapeApprobation` | par position, avec le libellé attendu | `position-perimee` ; `derniere-etape` : « retirez le circuit de la transition qui le cite, puis supprimez le circuit » |
| `supprimerCircuit` | retire le circuit de `approvals` | circuit introuvable ; `circuit-utilise` tant qu'une transition le cite (`approval`) |
| `modifierRole` | libellé, description | rôle introuvable |
| `supprimerRole` | retire le rôle de `roles.json` ; les références deviennent des anomalies | rôle introuvable |
| `modifierRoleApplication` | libellé ; inclure ou retirer un rôle de module | rôle de module inconnu |
| `supprimerRoleApplication` | retire le rôle applicatif ; les personas qui le portent deviennent des erreurs `role-applicatif-inconnu`, que la confirmation annonce (décision 6) | rôle introuvable |
| `modifierFonctionnalite` | libellé, description | fonctionnalité introuvable |
| `supprimerEcran` | retire le fichier de l'écran | écran introuvable |
| `supprimerRegle` | retire la règle | règle introuvable |
| `modifierVersionCatalogue` | contrainte de version d'un module du catalogue, écrite partout où elle figure : `modules.catalog[].version` de `app.json` et le `dependsOn` de chaque module local qui en dépend | module absent du manifeste ; `version-obligatoire` (contrainte vide) ; `version-non-satisfaite` si la contrainte n'admet aucune version du catalogue disponible. Ces deux codes ne servent aujourd'hui qu'à l'activation d'une capacité (`edition.js`:293-294) ; ils s'étendent ici aux modules de contenu, et le validateur garde `version-incompatible` (`validateur.js`:151-160) |
| `ajouterExigence`, `modifierExigence` | texte et note d'une exigence | identifiant pris ou introuvable |
| `lierExigence`, `delierExigence` | `realizedBy` (élément) ou `verifiedBy` (scénario) d'une exigence | référence inconnue ; pour l'assistant, scénario tenu à l'écart |
| `ajouterHypothese` | hypothèse « à confirmer », origine de qui la saisit | identifiant pris |

Il y en a 29. Les opérations de composant existantes prennent en plus le composant attendu, facultatif pour l'assistant et toujours envoyé par une surface. Les opérations de capacités, de cloisonnement et de paramètres ne changent pas.

Restent hors de la liste, donc génériques ou par l'assistant, sorte par sorte (vérifié contre `NOMS_OPERATIONS`) :
- **domaine** : retirer une valeur d'énumération ou un état de cycle de vie, qui retire un code d'énumération (les codes vont au chantier 8, `programme-version-utilisable.md`:30 : lignes du jeu d'essai, scénarios, `final`, `editableStates` et conditions qui les portent) ; changer la clé métier `key` ;
- **cycles et circuits** : supprimer un cycle de vie ; réordonner les transitions ;
- **fonctionnalités et menus** : supprimer une fonctionnalité ; modifier, supprimer ou réordonner une entrée ou un groupe de menu ;
- **modules et projet** : supprimer un module ; retirer une dépendance ou un export (`exporter` ne fait qu'ajouter) ; modifier le libellé d'un module ou de l'application ;
- **besoin** : supprimer une exigence ; modifier l'énoncé `statement` ; modifier ou supprimer une hypothèse ; lier une hypothèse (`realizedBy`, `verifiedBy`, `requirements` du schéma) ;
- **éléments typés** : supprimer un `job` ou un `service` (seules les opérations apportées par leur type sont offertes) ;
- **événements et intégration** : modifier ou supprimer un événement, un abonnement, une notification, une API ou une simulation ;
- **jeu d'essai et scénarios** : supprimer un persona (`modifierPersona` existe) ; modifier ou supprimer un scénario ou une ligne de données ;
- réordonner les valeurs d'une énumération.

## 9. Validation à la saisie et retour d'anomalie

- **Avant l'envoi** : les contrôles locaux tirés du schéma de l'opération. Champ obligatoire ; forme d'un nom selon les motifs du schéma de sa sorte (`typeName` `^[A-Z][A-Za-z0-9]*$` pour une entité ou une énumération, `memberName` `^[a-z][A-Za-z0-9]*$` pour un membre, `domain.schema.json` ; camelCase d'une règle, `edition.js`:929 ; `id` en kebab d'une transition ou d'un circuit, `workflow.schema.json`) ; bornes d'un nombre. Le message s'affiche sous le champ, et rien n'est envoyé.
- **Refus de l'opération** (`ErreurEdition`, 400) : le message, sous le champ, dans les mots de l'opération. Rien n'est écrit.
- **Anomalies introduites** : la saisie est écrite (principe 5). Une anomalie dont le lieu est l'élément de la fiche s'affiche sous le champ en cause. Les autres sont annoncées dans une ligne de la fiche (« 2 points d'attention ailleurs »), avec un lien vers leur élément, et par `aria-live`. Les compteurs du menu se mettent à jour par la réponse.
- **Anomalies corrigées** : annoncées de même (« L'anomalie … est corrigée »).
- **Publication** : inchangée, bloquée par les erreurs (`brouillon.js`:242-255).

## 10. Annuler et refaire

L'étape « Saisies directes » en cours a un bouton « Annuler la dernière saisie », avec le résumé de cette saisie, et un bouton « Refaire ». Le raccourci Ctrl ou Cmd+Z ne vaut qu'hors d'un champ. Annuler réécrit, sous le verrou, le contenu d'avant des fichiers touchés, si chacun a encore l'empreinte d'après. Sinon le refus dit : « « Demande » a changé depuis cette saisie : revenez plutôt à une étape ». L'état est ensuite revalidé, l'étape complétée, et la ligne du journal est marquée « annulée ». Refaire réécrit le contenu d'après, sous la même condition. Toute nouvelle saisie vide la pile de refaire. Quand l'étape se clôt (décision 2), annuler et refaire ne valent plus pour ses saisies.

## 11. Sérialisation des écritures

**Écrivains.** Le studio écrit les saisies, les acceptations, les refus, les hypothèses, le brouillon, les revues, et la base d'une proposition rejouée (section 12). Le serveur MCP lancé à part écrit par `proposer`, `accepter` et `refuser`. Les moteurs du studio n'ont que `proposer` et `refuser` (`outils-mcp.js` ; `moteurs/claude-code.js`:96). L'import de wf écrit des écrans. L'atelier (`npm run implementer`) écrit les fichiers des parties à implémenter et `provenance.json`. Tous passent par une fonction commune d'écriture sous verrou, dans `src/espace.js` ou à côté. Les fichiers de `implementations/` n'entrent ni dans la base d'un brouillon ni dans sa publication : la publication n'en écrit ni n'en supprime aucun, si bien qu'un passage de l'atelier pendant un brouillon ouvert ne bloque plus la publication et n'est pas écrasé par elle. Les écritures hors outillage (un développeur, Git) ne prennent pas le verrou : elles restent hors garantie, signalées par `horsEtapes` et par le refus de publication (`brouillon.js`:246-248).

**Verrou.** Le verrou est le fichier `<projet>/.defar/ecriture.verrou` ; l'espace ignore les dossiers cachés (`espace.js`:31-34). Il contient un jeton aléatoire, le numéro du processus, le nom de la machine, la date et l'écrivain. Le verrou est celui du projet, même quand l'écriture vise la copie du brouillon.
- **Prise.** L'écrivain écrit son contenu dans un fichier temporaire propre, puis le lie à `ecriture.verrou` par `link`, qui échoue si le verrou existe. Le verrou naît donc d'un seul geste avec son contenu : on ne lit jamais un verrou vide. S'il est pris, l'écrivain réessaie toutes les 20 ms. Au bout de 5 s, il répond : « une autre écriture est en cours (assistant lancé à part) : réessayez ».
- **Battement de cœur.** Le détenteur met à jour la date du fichier toutes les secondes pendant sa section.
- **Abandon.** Un verrou n'est réputé abandonné que si son processus n'existe plus sur la même machine (`process.kill(pid, 0)` rend `ESRCH`). L'âge ne sert qu'au doute sur un numéro de processus réutilisé : un verrou dont le processus existe mais dont le battement s'est tu depuis 10 minutes est aussi réputé abandonné. Un processus simplement suspendu ne perd donc pas son verrou en quelques secondes.
- **Reprise.** Le repreneur renomme le verrou abandonné vers un nom propre à lui (`ecriture.verrou.repris.<jeton>`). Le renommage est atomique : un seul repreneur réussit. Il relit le fichier renommé : si le jeton n'est pas celui qu'il a jugé abandonné (un verrou neuf pris entre-temps), il le remet en place par `link`. Puis il traite le journal d'intention laissé (ci-dessous) et prend le verrou par la voie ordinaire.
- **Détention vérifiée.** Juste avant ses renommages, l'écrivain relit le verrou et vérifie qu'il porte encore son jeton. Sinon il abandonne sans rien renommer et répond que l'écriture n'a pas été faite.

**Journal d'intention.** Une écriture touche souvent plusieurs fichiers. Sous le verrou, l'écrivain :
1. écrit chaque fichier nouveau en temporaire caché à côté de sa destination (`.<nom>.defar-tmp-<jeton>`, même dossier donc même disque ; l'espace ignore les fichiers cachés), synchronisé sur le disque, y compris le registre, la fiche du brouillon et le journal des saisies ;
2. écrit `.defar/ecriture.intention`, par temporaire et renommage : la liste des renommages, des suppressions et l'empreinte attendue de chaque destination ;
3. vérifie qu'il détient le verrou, fait les renommages et les suppressions dans l'ordre, puis supprime l'intention et rend le verrou.

L'écrivain qui reprend un verrou abandonné et trouve une intention la termine : l'intention n'existe qu'une fois tous les temporaires complets, et chaque pas se rejoue sans dommage (un temporaire présent est renommé ; absent, la destination doit déjà avoir l'empreinte attendue ; une suppression déjà faite est sautée). Sans intention, il supprime les temporaires orphelins : rien n'avait commencé. L'état final est donc complet ou inchangé, registre et brouillon compris.

**Section critique.** On relit sur le disque, puis on contrôle l'état attendu :
- pour une saisie, l'empreinte de l'élément ;
- pour une acceptation, l'état sur lequel la revue a été calculée (section 12) ;
- pour une publication, la base du brouillon ;
- pour annuler, les empreintes d'après.

Viennent ensuite l'application, la validation et l'écriture par le journal d'intention. `ecrireEspace` ne supprime plus ce qu'il ne connaît pas ; la règle des suppressions dépend du chemin :
- **saisie, acceptation, annulation, import de wf** : seuls les fichiers que les opérations retirent ;
- **publication** : les fichiers présents dans l'instantané de l'étape 0 du brouillon (celui dont l'empreinte est la base) et absents de la copie, hors `implementations/`. La base, contrôlée sous le verrou, garantit qu'aucun fichier n'a été créé ou changé dans le projet depuis l'ouverture : un fichier créé entre-temps hors brouillon fait refuser la publication et n'est jamais supprimé.

`deciderHypothese` fait proposer et accepter dans une seule section (`serveur.js`:613-623). La file des décisions d'une session reste en place ; le verrou s'y ajoute entre processus.

**Lecteurs.** Ils ne prennent pas le verrou. Pendant la suite de renommages, un lecteur peut voir certains fichiers déjà nouveaux et d'autres encore anciens : la veille du flux, qui tolère un fichier illisible et rattrape les états passagers (`flux.js`:183-188, 238-242), suffit. Le registre ignore une proposition illisible au lieu de faire échouer la liste.

## 12. Péremption et recalcul

**Ce que la proposition enregistre en plus.** L'empreinte, à sa préparation, de chaque fichier qu'elle écrit : `fichiersChanges` entre l'état de départ et l'état d'après (`empreintes.js`:13-26). L'empreinte globale de l'état de départ (sa base) reste enregistrée ; elle sert aussi de version relue pour un appel sans revue.

**Statut, toujours calculé.**
- « en attente » : aucun fichier écrit n'a changé depuis la préparation (ou depuis le dernier rejeu identique).
- « périmée » : un fichier écrit a changé, ou le dernier rejeu a échoué ou donné d'autres résumés. La revue dit pourquoi : « « Demande de titres de transport » a changé depuis cette proposition (votre saisie de 10 h 12) », ou « la ligne 3 ne s'applique plus : … ». Dans la liste, une proposition périmée par un seul changement de fichier peut redevenir « en attente » à l'ouverture de sa revue, si son rejeu est identique.
- « acceptée », « refusée » : écrits par la décision, comme aujourd'hui. « Périmée » n'est plus jamais écrit au registre.

**Registres existants.** Un « périmée » déjà écrit au registre (`outils.js`:756-758) se lit comme « en attente », puis se recalcule. Une proposition sans empreintes par fichier n'a pas de statut par fichier : elle passe par le rejeu dès que sa base diffère de l'état courant, et la liste la dit « à revoir » jusque-là.

**Rejeu.** Si la base diffère de l'état courant, le studio rejoue les opérations (`preparerProposition`) à l'ouverture de la revue et compare les résumés ligne à ligne. S'ils sont identiques, la proposition reste en attente : sa base et ses empreintes par fichier sont mises à jour (une écriture sous verrou), avec une mention « mise à jour sur l'état actuel, lignes inchangées ». Sinon elle est périmée, avec les lignes en cause.

**Version relue.** La revue que voit l'analyste comprend les résumés, les signalements (« hors périmètre », « ajouté par hypothèse », « suppression »), les anomalies introduites et corrigées (`preparerProposition`, `outils.js`:319-338) et les écrans touchés par cause. Tout cela est calculé sur un état ; l'empreinte globale de cet état est la version relue, que le client envoie avec l'acceptation. Sous le verrou, si l'état courant n'a plus cette empreinte, rien n'est écrit : la proposition est rejouée, la revue est redessinée en marquant ce qui a changé (une ligne, un signalement, une anomalie, un écran) et l'analyste accepte par un second clic. Si l'empreinte est la même, les opérations s'appliquent sur l'état même de la revue : ce qui est écrit est exactement ce qui a été montré. La garantie « ce qui est écrit est ce qui a été relu » (`outils.js`:771-774) devient donc « les changements écrits sont ceux que vous avez relus, avec leurs anomalies ». Sans version relue (appel de l'API sans corps, serveur MCP lancé à part), la version relue est la base enregistrée : le serveur MCP rend alors les nouveaux résumés et demande un second appel (décision 13).

**Recalcul.** Une proposition périmée a un bouton « Recalculer sur l'état actuel ». Il ne lance pas d'IA et coûte un rejeu.
- Si une ligne échoue, elle est nommée, avec son message, et l'analyste peut « Demander à l'assistant de la refaire ». Cela ouvre une conversation Proposer qui reprend la demande et la raison.
- Sinon, la proposition repasse « en attente » sous le même identifiant. Les lignes dont le résumé change sont marquées « changée depuis votre relecture » (avant → après), et un historique `recalculs` est gardé.

Les demandes de revue et les retours restent, notés « sur une version antérieure » ; les vues sont recalculées, puisqu'elles le sont déjà sur l'état courant (`serveur.js`:244-262).

**Ce qui reste sûr.** Une proposition qui dépend d'un fichier qu'elle n'écrit pas (une entité supprimée qu'un écran ajouté référence) passe par le rejeu et la validation : elle échoue, ou elle montre l'anomalie introduite, que la version relue oblige l'analyste à voir avant d'écrire. La péremption par fichier ne sert qu'à décider sans rejeu qu'une proposition est sûrement à revoir.

## 13. Conversation : garde et journal

**Garde.** Tant que `conversations.enCours()` est vrai (`conversation.js`:58) et que le mode est Proposer, `POST /api/saisies` répond 409 et les surfaces passent en lecture, avec le bandeau de la décision 9. La garde est revérifiée dans la file des décisions, comme pour le retour à une étape (`serveur.js`:727-738). Les acceptations et refus restent permis.

**Journal.** Au démarrage d'une conversation, le studio joint au message de l'analyste (`messageAnalyste`, `moteurs/consigne.js`:56) les résumés des saisies faites depuis la fin de la conversation précédente, ou depuis l'ouverture du brouillon : « Depuis votre dernière conversation, l'analyste a modifié directement : … ». La liste s'arrête à 30 lignes, suivies de « et N autres : lisez le brouillon ». Les saisies annulées n'y figurent pas. Le serveur MCP lancé à part reçoit les mêmes lignes dans ses réponses à `proposer` et `accepter`, depuis son appel précédent ; sa session retient la dernière ligne du journal qu'elle a transmise (décision 13).

## 14. « Proposer un changement » étendu

`decrireElement` (`studio/modele.js`:13) accepte en plus `parametre`, `roleApplicatif`, `fonctionnalite`, `regle` et `module`, avec leur texte joint à la demande. Il accepte aussi une entité du catalogue (`entite` d'un module du catalogue), et le texte dit alors : « élément du module du catalogue « rh-socle » (version …) : il ne se modifie pas, et aucun point d'extension ne s'applique à une entité ; seuls des éléments locaux qui la citent (relation, entité associée) sont possibles ». Pour une fonctionnalité ou un écran d'un module du catalogue, le texte nomme le seul point d'extension appliqué, `hide`. Les boutons absents (`vue-parametres.js`:53, `vue-droits.js`:99 et 169, `vue-regles.js`:65 et 79, `vue-objets.js`:102) sont ajoutés. La matrice transverse garde un bouton par rôle applicatif.

## 15. Exigences et hypothèses

La page Besoin reçoit les saisies des opérations de la section 8 : ajouter une exigence, modifier son texte ou sa note, lier ou délier un élément (choisi par la recherche du 14) ou un scénario (tenus à l'écart compris, pour l'analyste seul), ajouter une hypothèse. Ces saisies vont dans le brouillon (décision 1) ; confirmer et rejeter gardent leur règle. Une saisie de l'analyste n'est jamais « ajoutée par hypothèse ». La garde de `scenarios.js` s'étend aux nouvelles opérations pour l'assistant : il ne lie pas un scénario tenu à l'écart et ne décide pas d'une hypothèse.

## 16. Ce que le pilote temps 1 attend

F1, F2 et F3 se font dans une seule application, en option A, avec un patron commun (`analyse-pilote-formulaires.md`:175). Leurs analogues fictifs de `guichet-epreuve` (`SituationFamille`, `DemandeTitresTransport`, `NiveauAcces`) donnent la mesure des saisies : de 11 à 14 attributs, une composition, des `requiredIf`, 7 transitions chacun, un circuit approuvé par règle, des droits par entité avec filtre, deux écrans par formulaire, de 58 à 65 composants en tout. Ce qui sera fait sans IA dans le temps 1 :
- les créations d'entités, de listes, de règles de bibliothèque et de circuits ;
- les retouches d'attributs, de relations, de contraintes simples, de transitions (rôles, champs exigés) et d'étapes (approbateur, ordre) ;
- les cases de la matrice et les droits ;
- les libellés et l'ordre des champs dans les écrans ;
- les paramètres ;
- la montée de version de `rh-socle` (`modifierVersionCatalogue`, qui écrit `app.json` et les sept `dependsOn`) ;
- les liens entre exigences et éléments.

Recopier le patron d'un formulaire au suivant reste à l'assistant : un patron commun déclaré une fois et contrôlé par le validateur, c'est l'interface d'entités du chantier 22 (`analyse-pilote-formulaires.md`:119-124). Le pilote mesure « le temps du troisième formulaire comparé au premier » et la dérive du patron (l. 190). Le journal du brouillon donne le nombre de saisies directes par formulaire, à côté des propositions ; c'est une donnée de plus pour cette mesure.

## 17. Ordre de réalisation

Le chantier vient après le 14, qui est fait. Le banc du 14 garde son compteur (`ETAPE = 9`, `cibles.js`:15). Les cibles du 13 entrent dans le même fichier avec `chantier: 13` et se jugent contre un compteur à part, `ETAPE_13`, qui vaut 0 avant la fin de l'étape 1 ; `evaluerCibles` (l. 81-91) prend pour chaque cible l'étape de son chantier. Ainsi une cible du 13 marquée « étape 5 » ne bloque pas dès son ajout. Chaque étape finit avec :
- `npm test` vert, et le job « Studio dans un navigateur » vert ;
- les six projets d'exemple valides, scénarios inchangés ;
- les cibles du 13 qui bloquent dès cette étape tenues, et `ETAPE_13` avancé dans `tests/studio-echelle/cibles.js` ;
- les signatures du DOM régénérées pour les vues changées ;
- `studio.md` (« Ce qui est fait ») mis à jour.

1. **Banc** : `ETAPE_13` et le champ `chantier` dans `cibles.js` ; mesures de la section 4 ajoutées au banc. Elles consignent sans bloquer ; elles sont jouées par le chemin d'aujourd'hui, une proposition puis son acceptation. On y ajoute la mesure de la première saisie à froid.
2. **Écriture commune** : verrou (prise par `link`, battement de cœur, abandon au processus disparu, reprise par renommage, détention vérifiée), journal d'intention, contrôle de l'état attendu, règle des suppressions par chemin (section 11) ; registre, fiche du brouillon, journal et revues sous verrou ; base du brouillon calculée avant la copie ; `implementations/` hors base et hors publication, atelier sous verrou ; `deciderHypothese` en une section ; import de wf par une session, dans le brouillon. Les essais à deux processus deviennent des tests (section 19), dont la publication d'un brouillon qui supprime un écran. `tests/edition.test.js`:50, qui vérifie les `supprimes` d'`ecrireEspace`, suit la nouvelle règle.
3. **Péremption et recalcul** : empreintes des fichiers écrits enregistrées ; statut calculé seulement ; lecture des registres existants ; rejeu à l'ouverture, version relue à l'acceptation ; bouton « Recalculer » et lignes changées dans la revue ; MCP et studio identiques. Tests à réécrire, avec leur nouvelle attente :
   - `tests/studio.test.js`:120-126 (« refuser… périmée ») : après l'acceptation de p3, p2 (même `domain.json`) reste « périmée » dans la liste ; son acceptation sans corps n'écrit rien et répond qu'elle a été rejouée sur l'état actuel (le message `/a changé/` devient « rejouée : relisez ») ; p2 repasse « en attente », et une seconde acceptation rend 200 ;
   - `tests/studio.test.js`:130-137 (« deux acceptations simultanées ») : toujours [200, 400], avec le nouveau message ; la seconde, rejouée, est acceptée à l'appel suivant ; rien n'est écrasé ;
   - `tests/brouillon.test.js`:98, 116-117 et 136 (retour à une étape) : une proposition reste « périmée » quand un fichier qu'elle écrit diffère de son empreinte de préparation, ce qui est le cas d'une proposition préparée sur l'état annulé et qui écrit le même fichier ; une proposition dont les fichiers écrits ont retrouvé leur empreinte de préparation redevient « en attente » ; chaque assertion est revérifiée contre cette règle ;
   - `tests/studio-flux.test.js`:189 : l'événement « perimee » reste émis quand le statut calculé change, ici parce que p2, préparée sur le brouillon, écrit un fichier qui diffère sur le projet après l'abandon.
4. **Opérations** : les 29 de la section 8 et la désignation gardée des opérations de composant, avec résumés, schémas d'outils, périmètres, `SUPPRESSIONS`, gardes de `scenarios.js` et `edition.md`.
5. **Saisie côté serveur** : `POST /api/saisies`, brouillon ouvert d'office, étape « Saisies directes », journal, annuler et refaire, confirmation à blanc d'une suppression, garde pendant une conversation, journal joint au message de l'assistant et aux réponses du serveur MCP lancé à part. Ajout de `tests/studio-saisie.test.js` à la liste du job « Studio dans un navigateur » (`.github/workflows/ci.yml`:61-64), avec `DEFAR_NAVIGATEUR=obligatoire`, comme l'avait fait l'étape 1 du 14 : sans cet ajout, ses parties navigateur seraient sautées et la CI resterait verte sans les jouer.
6. **Système de design et objets** : composants Champ, Formulaire de fiche, Menu d'actions, Confirmation, et jeton du contour à 3:1 ; redessin depuis la réponse et index relu par module ; sorte de fiche `enumeration` ; surfaces des modules, entités, attributs, relations, contraintes et énumérations, créations comprises ; relecture d'un brouillon repliée par module puis par élément.
7. **Cycles, circuits, droits, paramètres** : surfaces des sections 6 (lignes correspondantes), créations comprises ; cases de la matrice d'un module.
8. **Écrans, règles, fonctionnalités, besoin** : menu d'actions des composants ; règles par phrase guidée et paramètres de bibliothèque, création d'une règle depuis un champ de condition ; page Besoin ; « Proposer un changement » étendu.
9. **Documents** : `studio.md` (parcours 2, 4 et 5 amendés, l. 126, 158, 320, 413, 455, « Ce qui est fait », « Limites ») ; `edition.md` (opérations, l. 35, l. 265, l. 312) ; `assistant.md`:152 et l'outil `accepter` du serveur lancé à part ; `ecrans-wf.md` ; `conception-capacites.md`:293 ; README du système de design ; `programme-version-utilisable.md` (rang 3, section 13) ; `orientation.md` ; `CLAUDE.md` (organisation du dépôt et « À faire ») ; « Saisir une proposition » retirée du menu.

## 18. Hors champ

- plusieurs analystes, des comptes, un studio hébergé ; le verrou doux par élément du rapport ; un projet ouvert depuis deux machines ;
- un éditeur de formules (question 2 de `studio.md`) et le diagramme d'états éditable (question 3) ;
- l'édition de la mise en page d'un écran dans le studio, la création d'écran par gabarit ;
- les correctifs rapides, le regroupement des anomalies par cause et les points d'attention écartés (parcours 4) ;
- le renommage des transitions, écrans, fonctionnalités, événements, énumérations, personas et rôles applicatifs ;
- retirer ou renommer un code d'énumération, donc aussi supprimer un état de cycle de vie, et ce que cela fait aux données en service (chantier 8) ;
- les opérations énumérées hors de la liste fermée (section 8) ;
- les étapes du brouillon stockées en différences, et les maquettes régénérées en entier (`conception-studio-echelle.md`:288) ;
- la vue propre à un type (`editor`), les saisies sur les scénarios et les jeux de données ;
- toute modification des fichiers de modèle de `guichet-epreuve`, et `cibles/dotnet-react`.

## 19. Tests attendus

- **Concurrence** (`tests/ecriture-concurrente.test.js`, deux processus Node sur une copie de `gestion-salles`) :
  - deux acceptations simultanées : la seconde voit l'écriture de la première, ou elle est refusée ; jamais deux « acceptée » avec une écriture perdue ;
  - un fichier créé par l'autre processus n'est jamais supprimé ;
  - un refus du serveur MCP pendant une acceptation du studio donne un statut final cohérent avec ce qu'a reçu chacun ;
  - verrou abandonné (processus tué) repris, et état laissé sur le disque vérifié ;
  - deux repreneurs simultanés d'un même verrou abandonné : un seul détient le verrou, et un verrou neuf pris entre-temps n'est jamais retiré ;
  - verrou lu pendant sa création : jamais vide ;
  - écrivain qui a perdu son verrou : aucun renommage fait ;
  - processus tué entre deux renommages d'une acceptation, puis d'une publication : l'écrivain suivant termine l'intention, l'état final est complet ou inchangé, registre et brouillon cohérents, et la publication peut être reprise ;
  - brouillon qui supprime un écran : publication sans le fichier ; un fichier créé entre-temps hors brouillon fait refuser la publication et n'est jamais supprimé ;
  - passage de l'atelier pendant un brouillon ouvert : `provenance.json` gardé, publication possible ;
  - délai de 5 s dépassé : message attendu ;
  - écriture par renommage : aucun lecteur ne lit de fichier tronqué.
- **Péremption** (`tests/propositions-peremption.test.js`) :
  - une saisie sur un autre module laisse une proposition en attente ;
  - une saisie sur le même fichier la périme ;
  - une hypothèse confirmée ne périme aucune proposition du modèle ;
  - le rejeu identique met la base à jour ;
  - le cas de l'essai de rejeu (libellé changé des deux côtés) est périmé, avec la ligne nommée ;
  - un rejeu qui échoue nomme la ligne ;
  - recalcul sous le même identifiant, revue gardée et notée ;
  - « périmée » jamais écrit au registre ;
  - acceptation refusée si la version relue diffère ;
  - mêmes résumés, une erreur introduite de plus : acceptation refusée, revue redessinée avec l'anomalie marquée, second clic accepté ;
  - registre de l'ancien format (« périmée » écrit, pas d'empreintes par fichier) : lu « en attente » puis recalculé ;
  - serveur MCP lancé à part : acceptation après une saisie rejouée et refusée, nouveaux résumés et lignes du journal rendus, second appel accepté.
- **Opérations** (`tests/edition-operations.test.js` et un fichier par famille au besoin) : pour chacune des 29, un cas valide, chaque refus codé, le résumé attendu, l'application tout ou rien. `position-perimee` est testé sur une contrainte, une étape et un composant. `propriete-reservee` est testé sur `behaviors.dataScope` et `key`. `modifierVersionCatalogue` écrit `app.json` et chaque `dependsOn`. Les retraits sont signalés « suppression ». Gardes de l'assistant : scénario tenu à l'écart, décision d'hypothèse.
- **Saisie** (`tests/studio-saisie.test.js`, parties serveur et navigateur, dans la liste du job) :
  - brouillon ouvert à la première saisie et nommé d'après l'élément ;
  - étape complétée puis close par une acceptation ;
  - journal et retour à une étape ;
  - 409 sur empreinte d'élément dépassée ;
  - 409 pendant une conversation Proposer ; permis en Discuter ;
  - annuler et refaire, refus après un changement ;
  - anomalie introduite écrite et rendue avec son lieu ;
  - confirmation de suppression d'un rôle applicatif porté par un persona : l'anomalie hors des surfaces est annoncée ;
  - journal joint au message du moteur `simule` ;
  - import de wf dans le brouillon ouvert d'office, avec son étape, erreur introduite toujours refusée.
- **Navigateur** (job « Studio dans un navigateur », `tests/studio-saisie.test.js` et `tests/studio-interface.test.js`) :
  - une saisie par sorte de la section 6 sur `guichet-epreuve`, créations comprises ;
  - focus gardé et redessin reporté sous un champ ;
  - aucun défilement horizontal à 1360 et 390 px pour les fiches en saisie ;
  - contraste du contour des champs à 3:1 au moins dans les deux thèmes (`studio-interface.test.js`) ;
  - libellés et `aria-label` des menus d'actions ;
  - confirmation de suppression chiffrée ;
  - banc de la section 4, dont la relecture d'un brouillon de 150 changements.
- **Non-régression** : les tests du studio, du brouillon, de la relecture, de `ecrans-wf` et de l'assistant restent verts, à l'exception de ceux que l'étape 3 réécrit (péremption, liste ci-dessus) et de `tests/edition.test.js`:50 (étape 2) ; la signature du DOM des cinq projets de non-régression ne change que pour les vues changées.

## 20. Points douteux

- **Première saisie à froid.** Non mesurée sur le chemin nouveau. Une première proposition coûte 816 à 1 158 ms à froid, et un premier modèle résolu 519 à 635 ms ; il faudra peut-être préchauffer la validation au démarrage du studio. Mesuré à l'étape 1.
- **Cible de la saisie.** 300 ms laissent 36 à 88 ms à HTTP et au journal d'intention sur `guichet-epreuve`. Si l'étape 5 ne tient pas la cible, le levier est l'index « où est utilisé » (66 à 72 ms), à tenir à jour par module ; il est écarté pour l'instant (décision 12).
- **Autre page sur une fiche touchée.** La mesure relit l'index entier (23,5 Ko), soit 33,2 Ko et 588 à 635 ms. Le banc du 14 ne mesure que la fiche non touchée. Relire l'index par module (décision 16) devrait ramener ce cas sous 30 000 octets ; à confirmer.
- **Résumés identiques, sens changé, dans la liste.** La version relue protège l'acceptation. Mais une proposition remise « en attente » par un rejeu identique peut avoir changé de sens ailleurs (le type d'un attribut qu'un champ ajouté affiche) : seuls la revalidation et l'aperçu recalculé de la revue le montrent, pas la liste.
- **Fenêtre résiduelle du verrou.** La détention est vérifiée juste avant les renommages, pas pendant : un repreneur qui jugerait abandonné, dans cet intervalle, un verrou dont le battement s'est tu depuis 10 minutes pourrait encore écrire en même temps. Le cas suppose un processus figé dix minutes puis repris au pire moment.
- **Verrou sur un disque partagé.** Le verrou repose sur le numéro de processus et le nom de la machine : il ne vaut que sur une même machine. Le studio est local (`127.0.0.1`), mais un projet sur un partage réseau ouvert par deux machines n'est pas couvert.
- **Brouillon ouvert d'office.** L'analyste qui ne fait qu'une retouche doit publier pour qu'elle atteigne le projet. Si le pilote s'en plaint, une « publication rapide » d'un brouillon d'une seule étape sans erreur est à étudier.
- **Exception des hypothèses et acceptation directe.** Elles vont encore dans le projet sans brouillon. Si le pilote trouve cette double règle confuse, on les fera passer par le brouillon.
- **Longueur d'un brouillon du temps 1.** Les 150 changements de la cible de relecture sont une estimation tirée du patron, pas une mesure ; le journal du pilote la corrigera.
- **Portée de la liste fermée.** Elle suit le pilote fictif. Le pilote réel peut demander une opération de plus (réordonner les transitions, retirer une valeur d'énumération) ; on l'ajoutera alors à la liste avec son refus.
