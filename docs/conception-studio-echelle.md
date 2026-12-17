# Conception : studio à l'échelle

Document de conception du 9 décembre 2026, révisé le même jour après relecture. **Validé par Ismaël le 9 décembre 2026 (« carte blanche ») : les quinze décisions de la section 1 sont retenues telles que recommandées, dont la forme 8a des droits (décision 8) et l'absence de rattachement simulé dans « voir en tant que » (décision 12).** Il traite le chantier 14 de la note « seize chantiers », troisième rang de l'ordre validé le 8 décembre 2026 ([`programme-version-utilisable.md`](programme-version-utilisable.md), rang 3 et décision 2 : « Faire le 14 avant le 13 »). Il s'appuie sur [`studio.md`](studio.md) (« Ce qui est fait »), [`assistant.md`](assistant.md), le système de design [defar Atelier](design/systeme-atelier/) et le projet d'épreuve [`examples/guichet-epreuve`](../examples/guichet-epreuve/README.md) ([`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), décision 16 et section 6). Il reprend ce que deux conceptions validées ont renvoyé « après le 14 » : [`conception-parametres.md`](conception-parametres.md) (décision 10) et [`conception-cloisonnement.md`](conception-cloisonnement.md) (section 9 et notes de l'étape 7).

**Proportion.** Le second pilote n'exige pas le 14 pour lui-même (analyse, l. 179) ; il en hérite par le 13, dont les surfaces de saisie « se dessinent sur l'API découpée et sur le projet d'épreuve » (programme, décision 2). Ce chantier n'ajoute donc aucune notion au métamodèle et ne change aucun format de fichier du projet. Il borne ce que le studio et l'assistant lisent, dessinent et calculent, il donne une adresse à chaque élément, et il comble les vues reportées. Le projet d'épreuve ne change pas (`conception-cloisonnement.md`:497).

**Mesures.** Faites le 9 décembre 2026 sur le commit `130d5ef`, hors du dépôt, sur des copies des projets : studio lancé par `demarrerStudio` avec le moteur `simule`, wf 0.11.1 local, catalogue `examples/catalogue`, Chromium (Playwright) en 1360×900 ; jetons estimés à un pour quatre octets. Les numéros de ligne sont ceux du même commit. Les mesures ajoutées à la révision (index du modèle, fiche enrichie, résumé réduit, parcours de l'assistant) ont été faites de même. L'étape 1 fait entrer ces mesures dans le dépôt (décision 1).

**Projets.** Les projets de non-régression sont les cinq projets d'exemple autres que le projet d'épreuve : `gestion-salles`, `suivi-achats`, `conges`, `epreuve-primitives` et `epreuve-cloisonnement`. Les six projets d'exemple, `guichet-epreuve` compris, restent valides, scénarios inchangés.

## 1. Décisions qui reviennent à Ismaël

Chaque décision tient en une recommandation et son effet pour l'analyste ; la raison et ce qui est écarté sont en annexe (section 17), avec les preuves. Les numéros sont ceux de la première version, gardés pour que les relectures s'y retrouvent ; les décisions de produit viennent d'abord, les choix techniques ensuite.

### Décisions de produit

**Décision 1. Des cibles chiffrées.** Le chantier se juge sur des cibles mesurées sur `guichet-epreuve` par un banc rangé dans le dépôt et rejoué en intégration continue ; chaque cible devient bloquante à l'étape où elle peut tenir (section 4), les temps ne bloquant qu'au-delà de trois fois la cible.

*Pour l'analyste* : ce qu'il voit sur un petit projet reste vrai sur un projet de trente formulaires, et la CI le garde.

**Décision 2. Liste et fiche pour tout le groupe « Modèle ».** Chaque vue montre une colonne d'objet groupée par module, qui défile dans son cadre, et la fiche d'un seul élément dans un détail collant ; aucune vue ne dessine plus tous les éléments du projet.

*Pour l'analyste* : il choisit un objet, un cycle ou un rôle et le voit aussitôt, sans faire défiler quarante écrans de hauteur.

**Décision 3. Une adresse par élément, faite de son nom.** Toutes les sortes ont une adresse (section 5), et toute mention d'un élément dans une autre vue devient un lien, anomalies comprises.

*Pour l'analyste* : il peut envoyer le lien d'un objet à un relecteur, et passer d'une anomalie à l'élément qu'elle désigne.

**Décision 4. Une recherche.** Un champ dans la barre du haut cherche sur les noms et libellés de toutes les sortes, membres compris ; chaque colonne d'objet a en plus un filtre ; le système de design gagne un composant « Recherche » composé de wf.

*Pour l'analyste* : la 45e entité est à deux actions, comme la première.

**Décision 6. Un aperçu calculé une fois, une revue exportée sans répétition.** Les aperçus partagent le projet résolu, le moteur et les métamodèles des personas tant que le projet ne change pas ; la page de revue exportée montre chaque écran touché une seule fois, vu par un persona qui le voit, et nomme les autres ; l'analyste peut demander un persona de plus.

*Pour l'analyste* : l'aperçu répond en une fraction de seconde, et le relecteur lit une page de quelques centaines de kilo-octets au lieu de 2,6 Mo.

**Décision 8. Les droits vus par rôle applicatif.** La vue « Droits » s'ouvre sur la matrice des rôles applicatifs (fonctionnalités en lignes, repliées par module, un module déplié à la fois ; rôles applicatifs en colonnes ; chaque case dit l'accès et le rôle de module qui le donne). Choisir un module ouvre sa matrice d'aujourd'hui, rôles de module en lignes, qui garde la colonne « Portée » et reçoit la colonne « Paramètres ». La fiche d'un rôle applicatif liste ses rôles de module, chacun avec sa portée et sa condition de rattachement, sans portée résumée. Le compteur du menu compte les rôles applicatifs, ou les rôles de module si le projet n'en déclare pas.

*Pour l'analyste* : il lit « qui fait quoi » dans les termes du métier (les douze rôles de `guichet-epreuve`), et descend au rôle de module quand il veut le détail.

*Question ouverte* : Ismaël tranche entre cette forme (8a, recommandée) et une forme 8b où la portée et les paramètres deviennent des lignes d'en-tête par rôle applicatif dans la matrice transverse (section 7).

**Décision 9. « Où est utilisé ».** Un index, calculé sur le modèle sans l'exécuter à partir des références que le renommage connaît déjà, étendues aux boutons de transition, aux liens vers un écran et aux fonctionnalités d'un rôle, sert la fiche d'un élément (« Utilisé par »), la revue (écrans touchés indirectement, groupés par cause) et le 13.

*Pour l'analyste* : avant de changer un objet, il voit les écrans, règles et rôles qui s'en servent.

**Décision 10. La revue d'un brouillon entier.** Elle porte sur la différence finale entre le projet et la copie de travail, avec les mêmes vues métier, le même aperçu et la même page exportée que pour une proposition ; les étapes y figurent en lecture, et intégrer reste le geste qui conclut.

*Pour l'analyste* : il relit et fait relire un brouillon de plusieurs propositions comme une seule.

**Décision 11. `when` et rôles visibles dans le rendu.** Un composant ou une étape d'assistant qui porte `roles` ou `when` reçoit une étiquette (« Réservé à : … », « Affiché sous condition : » suivi du libellé de la règle, sa description en info-bulle, en lien vers sa fiche) ; l'aperçu d'un persona dit combien de composants lui sont masqués et pourquoi.

*Pour l'analyste* : deux écrans qui ne diffèrent que par un rôle ou une condition ne se ressemblent plus.

**Décision 12. Paramètres, structures et « voir en tant que ».** Deux entrées sous « Modèle », présentes seulement si le modèle s'en sert : « Paramètres » (une fiche par paramètre) et « Structures » (l'arbre des structures du jeu d'essai). La fiche d'une entité cloisonnée montre le chemin de son cloisonnement. Le sélecteur « Vu par » devient un « voir en tant que » : on cherche une personne du jeu d'essai, on voit sa structure et la portée effective de chacun de ses rôles.

*Pour l'analyste* : il vérifie qu'une personne d'un site ne voit que ce que son site doit voir, sans quitter le studio.

*Question ouverte* : « une personne et sa structure » (`studio.md`:428) peut vouloir dire aussi « simuler un autre rattachement pour cette personne ». Recommandation : non, on ne montre que les rattachements du jeu d'essai ; Ismaël le dit.

**Décision 15. Ce qui reste hors du 14.** La vue du bon de livraison dans le studio (à inscrire au rang 10), le recalcul d'une proposition périmée (au 13), la vue propre à un type d'élément (`editor`) et le diagramme global des relations, remplacé par les relations entrantes et sortantes sur la fiche d'une entité.

*Pour l'analyste* : rien de cela ne lui manque pour le pilote ; le bon se lit toujours dans le dossier de fabrication.

### Choix techniques, sauf objection

**Décision 5. L'API découpée.** `GET /api/modele` est remplacé par un index du modèle et par la fiche d'un élément ; `GET /api/projet` est réduit aux compteurs et à l'état, et ne revalide le projet que si son empreinte a changé ; les anomalies passent sur une route filtrable.

**Décision 7. Le client découpé.** `src/studio/studio.js` devient un ensemble de modules ES chargés tels quels par le navigateur, sans étape de construction (un module par vue, plus le cadre, l'appel à l'API et le flux) ; `interface.js` devient un module importé par les tests et par `revue.js` ; la page se dessine par zone.

**Décision 13. L'assistant lit au grain de l'élément.** Résultats d'outils en JSON compact, `projet_resume` filtrable par module, un outil de lecture d'un élément qui sert la même fiche que le studio, un point de cache sur le dernier résultat d'outil dans le moteur `api` ; le schéma de `proposer` ne change pas.

**Décision 14. Des empreintes par fichier et par élément.** Le 14 les calcule et les sert ; la péremption des propositions reste globale jusqu'au 13, qui la redéfinit avec la sérialisation des écritures.

## 2. Contradictions et corrections

**Entre documents**
- **La vue du bon dans le studio** : `conception-cloisonnement.md`:484 et 505 la placent au 14, `CLAUDE.md` (« À faire », point 3) et `studio.md`:428 ne la citent pas. Tranché par la décision 15.
- **« Matrice rôles × fonctionnalités sur un seul écran »** (`studio.md`:126) : impossible avec 36 fonctionnalités et 34 rôles de module. La décision 8 amende ce parcours (rôles applicatifs, un module déplié à la fois).
- **« Une colonne dans la matrice des droits »** (`conception-parametres.md`:169) : promise pour une matrice dont les rôles sont en lignes. La décision 8 la garde dans la matrice d'un module, qui garde cette forme ; la matrice transverse ne porte ni portée ni paramètres.
- **`docs/assistant.md`:130** dit que le studio « n'a pas encore de panneau de conversation » ; il en a un depuis le 6 décembre (`studio.md`, « Ce qui est fait »).
- **`docs/orientation.md`:172** dit la conception du 4 « écrite » ; elle est validée et réalisée (même fichier, l. 177).
- **`examples/guichet-epreuve/README.md`:39-40** parlent encore d'attendre la décision 12 ; `for` existe et le non-portage est voulu (`conception-cloisonnement.md`:497). La l. 35 (« en attendant la décision 17 ») reste exacte : `rh-socle` 1.5.0 ne porte que `Structure` et `Agent`, sans fonction, poste ni date d'embauche (`analyse-pilote-formulaires.md`:66), et `CLAUDE.md` (point 8) attend encore « une version de `rh-socle` ». Seul le texte des l. 39-40 est à corriger ; les fichiers de modèle ne changent pas.
- **`studio.md`:454** renvoie à des « points ouverts » qui n'existent ni dans `studio.md` ni dans le README du système de design.
- **La « règle commune 6 »** n'est connue que par la citation du programme (l. 34) : la note « seize chantiers » n'est pas dans le dépôt.

**Entre documents et code**
- **Lignes qui ont glissé** dans le programme (l. 33, 213, 226-228, 230, 258) : `studio.js` compte 1 949 lignes (et non 1 803) ; `GET /api/modele` est à `serveur.js`:255-261 et 396 (et non 231-237) ; « Proposer un changement » retrouve l'élément à `serveur.js`:406 (`decrireElement`, et non 372-373, qui servent l'aperçu d'une proposition) ; le menu est à `interface.js`:42-73 (et non 51-64) ; la matrice est rendue par `vueDroits`, `studio.js`:964 (et non 848-872) ; `modele.js`:13 compte 7 sortes (et non 6) ; les outils pèsent 63,7 Ko (et non « environ 41 Ko »), par les capacités, les paramètres, le cloisonnement et les opérations de types ; le renommage couvre aussi les paramètres (`edition.md`:291).
- **`studio.md`:423** : « Les écrans touchés que le persona ne voit pas sont nommés. » C'est vrai (`caches`, `apercu.js`:201), mais incomplet : un écran modifié directement que le persona voit, sans page à lui montrer, est sauté (`pageDeLEcran` rend `null`, `apercu.js`:174-177) et n'est nommé nulle part. Deux cas constatés sur `guichet-epreuve` : deux lignes sur `niveau-acces-detail`, où le persona par défaut ne voit que la liste, marquée « indirect » ; le renommage de `FicheAgent`, où il voit 27 écrans touchés, dont 26 rendus (rejoué en relecture). À corriger à l'étape 6.
- **`studio.md`:413** : « une page redessinée sur événement perd la position de défilement ». La mesure du redessin poussé l'a gardée (`scrollY` 20 000 avant et après, Chromium). Les détails dépliés n'ont pas été mesurés. À revérifier à l'étape 1, et la phrase à corriger selon le résultat.
- **Écarts au socle commun** : les anomalies ne se filtrent ni par gravité ni par fonctionnalité, et leurs lignes ne mènent pas à l'élément (`studio.md`:54 ; `studio.js`:319-325). Les décisions 3 et 5 les comblent.
- **La colonne de détail n'est pas collante** (`studio.css`:275) et le focus va au titre de l'écran choisi sans défilement au-dessus de 900 px (`studio.js`:1318-1320). Pour le 68e écran de la liste, le titre est à -5 112 px : la sélection paraît sans effet. La décision 2 le corrige pour toutes les vues.
- **Tests du navigateur jamais joués en CI** : le job « Studio dans un navigateur » ne lance que `tests/studio.test.js`, `tests/studio-pages.test.js` (`ci.yml`:60) et `tests/studio-cdn.test.js` (l. 67). Les parties navigateur de `studio-modele`, `studio-revue`, `studio-interface`, `primitives-outillage` et `assistant-capacites` demandent `DEFAR_WF` et Chromium ; le job « fabrique » ne les a pas et les saute. L'étape 1 les ajoute au job.

## 3. Ce que garantit le studio à l'échelle

Sur `guichet-epreuve`, et sur tout projet de cette taille :
- **Aucune vue ne dessine tout le modèle.** Une vue du groupe « Modèle » montre une liste et une fiche ; la revue montre en entier les écrans modifiés directement, et replie les écrans touchés indirectement.
- **Aucune navigation ne transfère tout le modèle.** On lit l'index, puis la fiche demandée.
- **Tout élément s'atteint par son adresse**, par la recherche, ou en trois clics au plus sans clavier, sans défiler la page.
- **Les projets de non-régression ne perdent rien** : ils gardent leurs vues et leurs compteurs, à la mise en page près, avec une exception voulue. Le compteur « Droits » passe aux rôles applicatifs (décision 8) : il change pour `suivi-achats` (9 rôles de module, 7 rôles applicatifs) et `epreuve-cloisonnement` (9 et 6), et ne change pas pour `gestion-salles`, `conges` et `epreuve-primitives`, qui ont autant de rôles applicatifs que de rôles de module. Les tests qui changent sont listés à la section 15.
- **Les acquis restent** : 390 px sans défilement horizontal, contrastes AA des jetons dans les deux thèmes, icônes du menu présentes au registre, compteurs égaux aux vues, « Accepter » inactif tant qu'un point attend, page de revue autonome et sans script, aucune fuite des scénarios tenus à l'écart (`studio-pages.test.js`, `studio-interface.test.js`, `studio-revue.test.js`, `edition-cloisonnement.test.js`).
- **Aucun chiffre inventé** (`README.md`:7-13) : compteurs, « et N autres », personas et structures viennent du modèle, du validateur ou du jeu d'essai.

## 4. Chiffres de départ et cibles

Mesures du 9 décembre 2026 (voir l'en-tête). Une cible tient au repère qui la justifie. La dernière colonne dit à partir de quelle étape (section 13) la cible bloque ; avant, le banc consigne la mesure sans bloquer.

| Mesure sur `guichet-epreuve` | Aujourd'hui | Repère | Cible | En CI | Bloque dès |
|---|---|---|---|---|---|
| `GET /api/projet`, appels suivants | 105-155 ms ; 20,7 Ko | `gestion-salles` : 14-21 ms ; validation seule 78-97 ms (guichet), empreinte 3-4 ms ; résumé réduit aux compteurs et à l'état : 4,2 Ko | ≤ 30 ms ; ≤ 5 Ko | taille ; plafond 90 ms | étape 2 |
| Index du modèle | — (429 Ko pour `/api/modele`) | 190 éléments, rôles compris, adresse calculée par le client, empreinte de 12 caractères : 21,5 Ko | ≤ 24 Ko | taille | étape 2 |
| Fiche d'un élément | — | carte d'entité d'aujourd'hui 3,6 Ko ; maquette de la fiche enrichie (relations entrantes, écrans par `entity`, règles, accès) : 6,3 Ko au plus | ≤ 8 Ko, revue sur la fiche servie à la fin de l'étape 2 | taille | étape 2 (cible revue) |
| Droits d'un module | — | plus gros module : 21,3 Ko | ≤ 22 Ko | taille | étape 2 |
| Entrée dans une vue du Modèle, jusqu'à l'état stable | Objets 325, Cycles 487, Droits 224, Écrans 202 ms | `gestion-salles` : 57-72 ms | ≤ 150 ms | plafond 450 ms | étape 4 (Droits : 5) |
| Nœuds DOM d'une vue du Modèle | 5 373 / 4 772 / 3 524 / 1 268 | la vue Écrans d'aujourd'hui : 1 268 | ≤ 1 300 | bloquant | étape 4 ; Droits : étape 5, après la maquette (section 7) |
| Hauteur de la page d'une vue (écrans de 900 px) | Objets 41,7, Cycles 33,6, Droits 22,6, Vue d'ensemble 4,4 | Besoin : 1,3 | ≤ 3, la colonne d'objet défilant dans son cadre | bloquant | étape 4 (Droits : 5) |
| Atteindre la 45e entité, ou le 68e écran | 1 clic et 36 466 px défilés ; 2 clics et 2 défilements | — | 2 actions avec la recherche ; 3 clics sans clavier ; aucun défilement de page | bloquant | étape 4 |
| Aperçu d'un écran, hors cache | 330-406 ms | pages du persona seules : 43-75 ms | ≤ 120 ms | plafond 360 ms | étape 2 |
| Page de revue dans le studio, renommage de `FicheAgent` | 6 392 nœuds ; 20 862 px ; 26 écrans rendus | renommage de `Salle` dans `gestion-salles` : 1 423 nœuds, 4 148 px | ≤ 1 423 nœuds et ≤ 4 148 px avant tout dépli | bloquant | étape 6 |
| Revue exportée, même renommage | 15,2 s ; 2,63 Mo | `gestion-salles` : 303 ms, 59 Ko ; vues métier 51 Ko ; aperçu des 26 écrans pour un persona 51 Ko | ≤ 3 s ; ≤ 400 Ko | taille ; plafond 9 s | étape 6 |
| Revue exportée, deux lignes | 10,5 s ; 131 Ko | un aperçu : 431 ms à froid | ≤ 1 s | plafond 3 s | étape 6 |
| Redessin poussé après une écriture de `domain.json` | 624 ms ; 450 Ko relus | regroupement 120 + 150 ms ; résumé réduit 4,2 Ko + index 21,5 Ko | ≤ 500 ms ; ≤ 30 Ko relus si la fiche ouverte n'est pas touchée | taille ; plafond 1,5 s | étape 4 |
| Contexte d'une demande ciblée de l'assistant (parcours rejoué par code) | 154,1 Ko (118,9 Ko en JSON compact) | même parcours sur `suivi-achats` aujourd'hui : 107,8 Ko | ≤ 108 Ko | taille (par code, sans IA) | étape 8 |
| `projet_resume` | 52,9 Ko | module `acces` seul : 6,3 Ko indenté | ≤ 6,3 Ko filtré par module | taille | étape 8 |

Ce qui tient déjà, et doit tenir : aucun débordement horizontal, diagrammes lisibles un par un, scénarios joués en 1,4 s, Besoin en 210 ms, tas JS stable autour de 10 Mo.

**Signature du DOM.** Le banc de l'étape 1 enregistre, pour chaque vue des cinq projets de non-régression, une signature du DOM (balises, attributs `data-*`, textes visibles), rangée avec le test. L'étape 3, réorganisation pure, doit la retrouver à l'identique ; les étapes suivantes la régénèrent vue par vue, en disant dans le commit ce qui change.

## 5. Navigation et recherche

**Liste et fiche** (décision 2). La colonne d'objet groupe les éléments par module, repliables, avec leur nombre ; elle défile dans son cadre, comme le menu (`studio.css`:153). Le détail est collant sous la barre du haut. Sous 900 px, la colonne et la fiche s'empilent, et choisir un élément amène la fiche en haut, comme le fait aujourd'hui la vue Écrans (`studio.js`:1320). Sans élément choisi, le détail montre le résumé du module (pour « Droits », la matrice des rôles applicatifs).

**Vue d'ensemble.** Les tuiles énumèrent aujourd'hui tous les éléments en une phrase (jusqu'à 1 623 caractères). Elles montrent désormais un compteur, trois noms en liens et « et N autres », sur le modèle de `listeExigences` (`interface.js`).

**Adresses** (décision 3) :

| Sorte | Adresse |
|---|---|
| module | `#/modele/objets/<module>` |
| entité, membre | `#/modele/objets/<module>/<entité>` ; un membre ouvre la fiche à sa ligne (`?membre=<nom>`) |
| cycle de vie, transition | `#/modele/cycles/<module>/<fonctionnalité>/<cycle>` ; `…/<transition>` |
| écran | `#/modele/ecrans/<module>/<fonctionnalité>/<écran>` (inchangée) |
| matrice d'un module, rôle de module | `#/modele/droits/<module>` ; `#/modele/droits/<module>/<rôle>` |
| rôle applicatif | `#/modele/droits/@application/<rôle>` : `@` ne peut pas commencer un nom de module (`module.schema.json`, `kebabName`), si bien qu'un module nommé `application` ne crée aucune ambiguïté |
| paramètre | `#/modele/parametres/<module>/<nom>` |
| structure | `#/modele/structures/<clé>` |
| automatisme | `#/modele/automatismes/<module>/<fonctionnalité>/<nom>` |

L'adresse se calcule à partir de la sorte, du module et du nom : l'index ne la transporte pas (section 6).

**Recherche** (décision 4). Le champ est dans la barre du haut ; un raccourci clavier y mène (« / »). Le serveur cherche dans les noms et libellés et rend au plus 50 résultats, groupés par sorte, chacun avec son module et son adresse. La liste se parcourt aux flèches ; Entrée ouvre l'élément. Le nombre de résultats est annoncé (`aria-live="polite"`), comme le sont déjà les aperçus et le compteur « À trancher » (`studio.js`:493, 531, 915). Le filtre d'une colonne d'objet n'agit que sur cette colonne, dans le navigateur.

**Anomalies.** La vue filtre par gravité, module et fonctionnalité ; chaque ligne mène à l'élément quand le lieu le désigne (`decrireLieu`, `serveur.js`:135). Le regroupement par cause (`studio.md`:182) reste au validateur (`studio.md`:270), hors du 14.

**« Voir en tant que »** (décision 12). Le sélecteur devient une recherche sur les personas, groupés par structure quand le projet en a une. Il garde son nombre d'écrans touchés par persona.

## 6. Découpage de l'API et de `studio.js`

**Routes** (décision 5) :
- `GET /api/projet` : réduit à la cible, au brouillon, au besoin, à l'application, aux capacités, aux vues et opérations des types, aux compteurs par module et à l'état de validation (valide, nombres d'erreurs et d'avertissements) : 4,2 Ko sur `guichet-epreuve`, contre 20,7 Ko aujourd'hui, dont 17,3 Ko de listes par module (`serveur.js`:80-98) que l'index porte désormais. La validation est gardée tant que l'empreinte de l'espace et le catalogue ne changent pas. L'espace reste relu à chaque appel (`outils.js`:552-555 ; 25 ms sur `guichet-epreuve`), ce que la cible de 30 ms admet.
- `GET /api/anomalies?gravite=&module=&fonctionnalite=` : anomalies filtrées, chacune avec son lieu et, s'il désigne un élément, de quoi faire son adresse.
- `GET /api/modele/index` : pour chaque élément, sa sorte, son module, sa fonctionnalité s'il en a une, son nom, son libellé et une empreinte courte (12 caractères) ; les rôles de module et les rôles applicatifs y sont ; l'empreinte de l'espace ; la cible (projet ou brouillon). Pas d'adresse : le client la calcule (section 5). Les compteurs du menu se déduisent de l'index.
- `GET /api/modele/element?sorte=&module=&nom=` (plus `fonctionnalite` et `cycle` selon la sorte) : la fiche, calculée par les fonctions de `vues.js` restreintes à cet élément, avec « Utilisé par » (décision 9) et l'empreinte complète. Seul un écran porte un rendu HTML. Le client replie « Utilisé par » au-delà de dix lignes, par sorte ; la fiche les porte toutes.
- `GET /api/modele/recherche?q=` : décision 4.
- `GET /api/modele/apercu` : inchangée, servie par l'aperçu partagé (décision 6).
- `GET /api/brouillon/vues`, `GET /api/brouillon/apercu`, `POST /api/brouillon/revue` : décision 10.
- `GET /api/modele` est retiré à l'étape 4, quand plus aucune vue ne s'en sert. On ne garde pas deux chemins.

**Flux.** L'événement `projet { type: 'modifie' }` (`flux.js`:117, 160) porte en plus la liste des fichiers changés. La page relit `GET /api/projet` et l'index (≈ 26 Ko), et ne relit la fiche ouverte que si son empreinte a changé. La garde de saisie (`studio.md`:397) reste.

**Aperçu partagé** (décision 6). Par empreinte de l'espace, on garde le projet chargé, sa vérification, le modèle résolu, le moteur réinitialisé et le métamodèle de chaque persona. Un aperçu ne produit plus que les pages de son persona, et seulement celles des écrans touchés, quand `pagesDuPersona` le permet (`src/maquettes/pages.js`, partagé avec les maquettes). Le cache des huit derniers aperçus reste. Le modèle résolu ainsi gardé sert aussi la phrase des expressions (section 9).

**Modules du client** (décision 7) : sous `src/studio/client/`, un module pour l'appel à l'API et le flux, un pour l'état, un pour le cadre (barre, menu, recherche), puis un par vue : vue d'ensemble, anomalies, propositions et revue, saisie, chaque vue du groupe « Modèle », assistant, brouillon, besoin. `interface.js` devient un module ES : les tests l'importent au lieu de le lire par `node:vm` (`tests/studio-interface.test.js`:22-25), et `src/studio/revue.js` l'importe pour la page de revue exportée au lieu de l'exécuter dans un bac à sable (`revue.js`:21-24). Le serveur sert ce dossier par une liste fermée de chemins, comme les trois fichiers d'aujourd'hui (`serveur.js`:532). L'étape 3 est une réorganisation pure, vérifiée par la signature du DOM (section 4) sur les cinq projets de non-régression.

## 7. Vues par module et matrice des droits

**Droits** (décision 8, forme 8a recommandée). La colonne d'objet a un groupe « Application » (les rôles applicatifs), puis un groupe par module (ses rôles de module).
- **Sans élément choisi** : la matrice des rôles applicatifs. Les fonctionnalités sont en lignes, groupées par module (36 lignes sur `guichet-epreuve`, au plus 6 par module) ; les rôles applicatifs en colonnes (12). Un seul module est déplié à la fois, les autres montrent leur nom et leur nombre de fonctionnalités. Une case dit l'accès et le rôle de module qui le donne. La table défile en largeur dans son cadre, atteignable au clavier (`studio.md`:436). Cette matrice ne porte ni portée ni paramètres : ce sont des propriétés d'un rôle de module, et un rôle applicatif en réunit plusieurs (`agent` en inclut 8 sur `guichet-epreuve`).
- **Un module choisi** : sa matrice d'aujourd'hui, rôles de module en lignes et fonctionnalités en colonnes (au plus 6 fonctionnalités, donc 7 colonnes avec celle des noms), avec la colonne « Portée » et le badge de rattachement d'aujourd'hui (`vues-droits.js`:88-128) quand un rôle du module en a, et une colonne « Paramètres » (ceux que le rôle peut modifier, rubrique `settings` de `roles.json`) quand un rôle du module en a. C'est la colonne promise par `conception-parametres.md`:169.
- **Un rôle de module choisi** : sa ligne de la matrice du module, ses accès par entité (filtre, masques, exceptions, `vues-droits.js`:16), ce qui borne les 220 lignes d'accès (rôle × entité) de `guichet-epreuve` à celles d'un rôle, puis les écrans et composants qui lui sont réservés et les circuits où il approuve, absents de la vue aujourd'hui (`studio.md`:413), tirés de l'index.
- **Un rôle applicatif choisi** : sa colonne de la matrice transverse, puis ses rôles de module, chacun avec sa portée et sa condition `for` en phrase. Sur `epreuve-cloisonnement`, `responsable-site` dit : « Responsable du site Nord : réservé à SITE-NORD ; Demandeur du site Nord : réservé à SITE-NORD et en dessous ; Responsable des moyens d'une structure : sa structure et en dessous ». Aucune portée n'est résumée pour le rôle applicatif.

**Forme 8b, écartée sauf avis contraire** : garder la matrice transverse comme seule vue et y ajouter, sous l'en-tête de chaque rôle applicatif, deux lignes « Portée » et « Paramètres » qui énumèrent la valeur de chacun de ses rôles de module. Elle met tout sur une table, mais une case d'en-tête peut alors contenir huit portées, et la matrice d'un module, connue des analystes et des tests d'aujourd'hui, disparaît.

**Nœuds de la matrice transverse.** Dépliée en entier, elle compterait environ 540 cases et, à 3 ou 4 nœuds par case comme la vue Droits d'aujourd'hui sur `gestion-salles` (338 nœuds pour 12 lignes), de 1 600 à 2 200 nœuds : au-delà de la cible. Repliée par module, elle compte au plus 6 lignes dépliées sur 13 colonnes et 7 lignes de module, soit quelques centaines de nœuds. La cible de 1 300 nœuds ne devient bloquante pour « Droits » qu'après une maquette de la matrice faite avant l'étape 5 ; si la maquette la dépasse, « Droits » reçoit une cible à part, motivée et soumise à Ismaël.

**Fiche d'une entité.** Attributs, relations sortantes et entrantes en liens (décision 15), règles qui la visent, cycles de vie, écrans qui l'utilisent (index), rôles qui la lisent ou l'écrivent, et, si elle est cloisonnée, le chemin de son cloisonnement (section 10). Sur `guichet-epreuve`, l'entité la plus citée, `guichet:FicheAgent`, est la cible de 13 relations ; la maquette de la fiche la plus lourde pèse 6,3 Ko sans les chemins de `bind`, d'où la cible de 8 Ko, revue à l'étape 2.

## 8. Revue d'un brouillon entier et écrans touchés indirectement

**Revue d'un brouillon** (décision 10). Depuis la vue « Brouillon », « Relire le brouillon » ouvre une page de la même forme que la revue d'une proposition : les étapes en lecture (numéro, source, demande, nombre de changements), puis les vues métier et « Ce que verra l'utilisateur » calculés sur la différence entre le projet et la copie de travail. « Demander une revue » prépare la page exportée, sous `<projet>/.defar/revues/brouillon-<horodatage>.html`. Les scénarios tenus à l'écart sont masqués, comme dans `masquerProposition`. Les changements faits à la main hors étapes (`horsEtapes`, `studio.md`:413) apparaissent, signalés comme tels.

**Index « où est utilisé »** (décision 9). Il inverse les descripteurs de `REFERENCES_NOYAU` et des types (`references.js`:40, 262), étendus de trois sortes de références que le renommage ignore aujourd'hui :
- l'attribut `transition` d'un bouton (`screen.schema.json`:94), rapporté au workflow de la fonctionnalité de l'écran : 210 composants sur `guichet-epreuve` ;
- l'attribut `screen` d'un bouton, d'un lien ou d'une ligne de tableau (`screen.schema.json`:106) : 101 liens sur `guichet-epreuve` ; sans lui, « Utilisé par » d'un écran serait vide, et le 13 ne pourrait pas confirmer une suppression ;
- les fonctionnalités d'un rôle (`roles.json`, `/roles/*/features/*`).
Ces trois genres nouveaux (`transition`, `ecran`, `fonctionnalite`) n'ont pas de cas dans `renommerDansEspace` (`references.js`:543-641) : le renommage les traverse sans rien écrire. Un test le confirme en comparant les renommages d'avant et d'après l'extension sur les six projets. L'index fait en plus un second saut, sans descripteur nouveau : un écran qui cite une règle (`when`, `filter`) est rapporté aussi aux membres et aux rôles que cite l'expression de cette règle.

**Écrans touchés** (décision 9). La revue range les écrans en deux groupes :
- **modifiés** : l'écran dont le fichier change, rendu en entier, avant et après ;
- **touchés indirectement** : repliés par cause, avec leur nombre (« 24 écrans affichent un objet modifié », « 3 écrans déclenchent une transition modifiée », « 2 écrans sont réservés à un rôle modifié »). Chaque écran se rend à la demande.

Les causes viennent de l'index : entité principale ou imbriquée, relation, chemin de `bind`, colonnes et filtres, composant `transition`, lien vers un écran modifié, rôles d'un composant ou d'un écran, règle citée par `when` ou `filter` (et, par le second saut, les membres de son expression). Un écran indirect qui ne montre pas l'élément touché au persona choisi le dit. L'écran modifié qu'un persona voit mais sans page à lui montrer est nommé, avec les personas qui le voient (section 2).

## 9. `when` et rôles dans le rendu

**Ce qu'est `when` dans un écran.** Ce n'est pas une expression : c'est le nom d'une règle `usage: condition` de `rules.json` (`screen.schema.json`:163-166, `ruleRef` ; `references.js`:112, genre `regle`). Il se pose sur un composant et sur une étape d'assistant (`suivi-achats`, `demande-assistant.json`:24). Les cinq cas des exemples ont tous un libellé : `devisManquant` « Devis à joindre », `devisExige` « Devis exigé », `sansRisqueQuestionnaireAccesSite` « Aucun signe de risque déclaré », `vueDuChefSecurite` « Vue du chef sécurité du site Nord ».

**Rendu « écran »** (décision 11) : le sérialiseur des maquettes (`src/maquettes/html.js`) ajoute à un composant qui porte `roles` une étiquette « Réservé à : Chef sécurité, Administrateur » (libellés des rôles), et à un composant ou une étape qui porte `when` une étiquette « Affiché sous condition : » suivie du libellé de la règle, avec sa description en info-bulle et un lien vers sa fiche. Une règle sans libellé (le libellé est facultatif, `rules.schema.json`:64) est désignée par son nom. L'étiquette suit le composant `Etiquette` du système de design ; elle dit l'état par un mot, jamais par la seule couleur (`README.md`:97-102). Un changement de `roles` ou de `when` porte la pastille du composant, comme les autres changements.

**Aperçu d'un persona** : sous l'écran rendu, une ligne « 3 composants ne sont pas affichés pour ce persona : 2 réservés à un autre rôle, 1 sous condition ». Le décompte vient de la comparaison entre l'écran du modèle et la page servie par le moteur.

**Phrase d'une expression.** Elle ne sert pas à l'étiquette ; elle sert à la fiche d'une règle, à la garde d'une transition et à la condition d'une étape de circuit, que le studio dit aujourd'hui « expression » (`texteCondition`, `src/studio/vues.js`:163-167 ; `studio.md`, limites de « Proposer un changement »). Le studio reprend `lireExpression` des maquettes (`src/maquettes/lecture.js`:30-74), qui dit déjà les comparaisons, `in`, `and`, `or`, `!`, `rule` et `hasRole` avec les libellés des membres et des valeurs d'énumération. Le 14 l'étend de deux points : la forme `setting` (« la valeur du paramètre « … » ») et, à la place de `JSON.stringify` (l. 71), une phrase de repli (« une condition que le studio ne sait pas encore dire »), puisque le JSON n'a pas sa place à l'écran (`studio.md`:19). `texteCondition` appelle `lireExpression`. Comme celle-ci lit le modèle résolu, elle s'appuie sur celui que garde l'aperçu partagé (décision 6) ; sur un modèle qui ne se résout pas, la phrase de repli s'applique.

## 10. Vues reportées au 14 : paramètres et cloisonnement

**Paramètres** (décision 12 ; `conception-parametres.md`:169). L'entrée apparaît si un module déclare un paramètre. La fiche donne le libellé, le type, les bornes, le défaut livré, les rôles qui le modifient (rubrique `settings`) et les expressions qui le lisent (`lecturesDuParametre`, `references.js`:390). Elle ne montre pas de valeur en service : le studio n'a que le modèle. `guichet-epreuve` n'a pas de `settings.json` ; la vue s'éprouve sur `conges` et `epreuve-cloisonnement`. La colonne « Paramètres » est dans la matrice d'un module (section 7).

**Structures** (décision 12). L'entrée apparaît si la capacité `organization` est activée, ou si un rôle porte `for` ou `scope`. L'arbre vient des enregistrements de l'entité de l'organisation dans le jeu d'essai, y compris ceux du catalogue. Chaque nœud dit sa clé, son libellé, son niveau, les personas qui y sont rattachés, et les rôles réservés à ce nœud (`for`, avec ou sans `includeDescendants`). Le titre dit « Structures du jeu d'essai ». Comme wf n'a pas d'arbre, l'arbre se compose de listes imbriquées et repliables (`wf-list`, `wf-accordion`), et le système de design reçoit un composant « Arbre » à l'étape 5.

**Chemin du cloisonnement** : sur la fiche d'une entité cloisonnée, la phrase de `phrases-cloisonnement.js` (« Cloisonnée par la structure du bénéficiaire »), le chemin en liens (entité → relation → entité de l'organisation), les rôles qui la lisent avec leur portée, et, pour l'enfant d'une composition, le parent dont il hérite (`conception-cloisonnement.md`, décision 6).

**« Voir en tant que »** : la personne choisie montre sa structure de rattachement, ses rôles, les rôles écartés par `for` et, pour chaque rôle à portée, son ensemble (« SITE-NORD et en dessous »), calculé par `src/portee.js`. L'aperçu montre ce que le moteur de référence sert à cette personne, enregistrements hors portée exclus, comme aujourd'hui. On ne simule aucun rattachement (question ouverte de la décision 12).

`guichet-epreuve` n'utilise ni `for` ni `scope`. Les tests à l'échelle de ces vues partent d'une variante en mémoire du projet d'épreuve, construite par le test (capacité activée, `for` sur les rôles de la famille Accès), sans toucher l'exemple.

## 11. Assistant et coût du contexte

Constant, quel que soit le projet : 63,7 Ko d'outils, dont 59,2 Ko pour le schéma de `proposer` ; 4,6 Ko de consigne. Ce qui croît : `projet_resume` (7,2 Ko sur `gestion-salles`, 12,4 sur `suivi-achats`, 52,9 sur `guichet-epreuve`), `projet_valider`, `projet_fichiers`, et le fichier lu par `projet_lire`.

**Parcours de référence**, rejoué par code et sans IA sur des copies : « ajouter un champ texte à un formulaire et le placer sur sa fiche », soit le résumé du projet, le domaine du module, l'écran de détail et la fonctionnalité, une proposition de deux lignes (`ajouterAttribut` de type `text`, `ajouterComposant`), valide, puis les scénarios de la fonctionnalité sur la proposition.

| | `guichet-epreuve` (`acces`, `NiveauAcces`) | `suivi-achats` (`achats`, `DemandeAchat`) |
|---|---|---|
| Résumé du projet | 52,9 Ko | 12,4 Ko |
| Domaine du module | 23,3 Ko | 13,7 Ko |
| Écran et fonctionnalité | 6,6 Ko | 10,4 Ko |
| `proposer` et scénarios | 2,2 Ko | 2,3 Ko |
| Contexte final, outils et consigne compris | 154,1 Ko (118,9 Ko en compact) | 107,8 Ko |
| Entrée facturée estimée, six tours | ≈ 0,51 USD | ≈ 0,28 USD |

L'estimation suit les tarifs et `coutUsage` de `moteurs/api.js` (l. 17-24 et 29) : préfixe des outils et de la consigne écrit une fois en cache puis relu, historique non caché à chaque tour, sortie et réflexion non comptées. La cible est de ramener `guichet-epreuve` au niveau de `suivi-achats` d'aujourd'hui (≤ 108 Ko). Le compact seul n'y suffit pas (118,9 Ko) ; le résumé filtré par module et la lecture d'un élément au lieu du domaine entier font le reste.

Changements (décision 13) :
- **Résultats en JSON compact** dans `executerOutil` (`outils-mcp.js`:185), pour MCP comme pour les moteurs en processus.
- **`projet_resume` filtrable** : un paramètre facultatif `module` (ou une liste) ; sans lui, le résumé du projet garde sa forme, en compact.
- **Lecture d'un élément** : un outil qui prend une sorte, un module et un nom, et qui rend la même fiche que `GET /api/modele/element`, en données, sans HTML. `projet_lire` reste pour un fichier entier.
- **Point de cache** sur le dernier résultat d'outil à chaque tour, dans `moteurs/api.js` ; le moteur `claude-code` gère le sien.
- **Consigne** (`moteurs/consigne.js`) : lire le résumé du module visé, puis l'élément, avant un fichier entier.

Le banc de l'étape 1 rejoue ce parcours sur les deux projets et en compte les octets ; la cible est la ligne correspondante de la section 4. Le coût réel d'une conversation se mesurera au pilote.

## 12. Ce que le 14 prépare pour le 13

Le 13 conçoit la sérialisation des écritures avec un serveur MCP lancé à part ; le 14 n'en conçoit rien. Il lui laisse :
1. **une adresse et une fiche par élément** (décisions 3 et 5), sur lesquelles se branchent les formulaires de saisie ;
2. **une empreinte par fichier et par élément** (décision 14), pour détecter qu'une saisie part d'un état dépassé ;
3. **l'index « où est utilisé »** (décision 9), liens vers les écrans et fonctionnalités des rôles compris, pour confirmer une suppression ou un renommage (`studio.md`:102) ;
4. **un client découpé par vue et dessiné par zone** (décision 7), où la garde de saisie (`saisieEnCours`) tient avec des formulaires ;
5. **un aperçu partagé par empreinte** (décision 6), que l'édition directe appellera bien plus souvent ;
6. **la revue d'un brouillon entier** (décision 10), qui relira aussi les saisies directes ;
7. **la file des décisions de la session**, inchangée : elle fait déjà passer une à une acceptations et retours en arrière (`outils.js`:559-560 ; `studio.md`:362), et c'est là que le 13 placera la file des écritures ;
8. **la source « analyste » des étapes** (`studio.md`:353), où s'appuiera le journal des changements de l'analyste (programme, l. 260).

## 13. Ordre de réalisation

Ce chantier vient après l'étape 8 des primitives, les capacités, les paramètres et le cloisonnement, tous faits. Chaque étape finit avec `npm test` vert, le job « Studio dans un navigateur » vert avec les fichiers que l'étape 1 y ajoute, les six projets d'exemple valides et leurs scénarios inchangés, et les cibles de la section 4 qui bloquent dès cette étape tenues. Elle met à jour `studio.md` (« Ce qui est fait ») et la section des mesures.

1. **Banc, mesures et CI**, sans changer le studio : un script de mesure rejouable sur une copie temporaire d'un projet ; `tests/studio-echelle.test.js` (section 15), qui consigne les chiffres d'aujourd'hui sans rien bloquer ; la signature du DOM des vues des cinq projets de non-régression (section 4). Le job « Studio dans un navigateur » (`.github/workflows/ci.yml`:44-69) joue en plus `tests/studio-modele.test.js`, `tests/studio-revue.test.js`, `tests/studio-interface.test.js`, `tests/primitives-outillage.test.js`, `tests/assistant-capacites.test.js` et `tests/studio-echelle.test.js`, avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire`, et joint le fichier des temps au job par une étape `actions/upload-artifact`. Revérification du défilement (section 2).
2. **Serveur** : validation gardée par empreinte, `/api/projet` réduit (les champs retirés restent servis par l'index ; la page actuelle lit l'index pour ses listes), `/api/anomalies`, index « où est utilisé » avec les trois extensions et le second saut (section 8), index du modèle, fiche d'élément avec « Utilisé par », recherche, empreintes par fichier et par élément, aperçu partagé, événement du flux avec les fichiers changés. `/api/modele` reste servi. La cible de la fiche est revue sur la fiche servie.
3. **Découpage du client en modules ES**, réorganisation pure (signature du DOM identique sur les cinq projets de non-régression), puis dessin par zone ; `interface.js` en module, importé par les tests et par `revue.js`.
4. **Groupe « Modèle » en liste et fiche** pour Objets, Cycles, Écrans et Automatismes, adresses, liens entre vues, recherche et filtres, anomalies filtrées et liées, vue d'ensemble bornée ; retrait de `/api/modele`. Composants « Recherche » et « Liste groupée » au système de design. Tests réécrits : vues Objets et Cycles de `studio-modele.test.js`, appels à `/api/modele` de `studio-modele.test.js` et de `primitives-outillage.test.js` (section 15).
5. **Droits** : maquette de la matrice transverse d'abord (nœuds, largeur à 1360 px), puis matrice des rôles applicatifs, matrice d'un module avec « Portée » et « Paramètres », fiches de rôle, compteur du menu ; vues « Paramètres » et « Structures », composant « Arbre » au système de design ; chemin du cloisonnement ; « voir en tant que ». Tests réécrits : vue Droits de `studio-modele.test.js` et compteur « Droits ».
6. **Revue** : écrans touchés indirectement, groupés par cause et repliés ; correction de l'écran modifié non montré ; `when` et `roles` dans le rendu ; `lireExpression` étendue et reprise par `texteCondition` ; revue exportée par écran.
7. **Revue d'un brouillon entier**, dans le studio et exportée.
8. **Assistant** : JSON compact, résumé par module, lecture d'un élément, point de cache, consigne. Elle ne dépend que de l'étape 2, qui sert la fiche et son « Utilisé par », et peut la suivre directement.
9. **Documents** : `studio.md` (« Ce qui est fait », « Limites », « Écarts avec les maquettes », parcours 2 amendé, l. 413 selon l'étape 1, l. 423, l. 427-428, l. 454) et ses captures `docs/captures/studio/14-modele-objets.png` à `17-modele-droits.png`, régénérées par `scripts/capturer-studio.mjs` ; `assistant.md`:130 ; `edition.md` (index, genres nouveaux) ; `orientation.md`:162, 172, 176 et 177 ; `programme-version-utilisable.md` (l. 17 et lignes de la section 2) ; `conception-parametres.md`:29, 169, 380, 394 et 398 ; `conception-cloisonnement.md`:484, 488 et 505 (dont la vue du bon, renvoyée au rang 10) ; README du système de design (Recherche, Liste groupée, Arbre) ; README de `guichet-epreuve`, l. 39-40 seulement ; `CLAUDE.md` (organisation du dépôt et « À faire »).

## 14. Hors champ

- la sérialisation avec un serveur MCP lancé à part, les surfaces de saisie et le recalcul d'une proposition périmée (13) ;
- la vue du bon de livraison (rang 10), la vue propre à un type (`editor`), le diagramme global des relations (décision 15) ;
- le regroupement des anomalies par cause (validateur) ;
- plusieurs analystes, des comptes, un studio hébergé (`studio.md`, question 6) ;
- une liste virtualisée : à 45 entités et 69 écrans, la liste groupée et repliée suffit ;
- le stockage du brouillon par instantanés complets (≈ 1,17 Mo de plus par proposition acceptée sur `guichet-epreuve`, `brouillon.js`:68-129) et les maquettes régénérées en entier (3 407 pages en 4 s) : à revoir si le pilote s'en plaint ;
- le schéma de `proposer` (décision 13) ;
- le renommage des transitions, écrans, fonctionnalités et autres sortes encore non renommables (`edition.md`:291) : l'index les lit, il ne les renomme pas ;
- un rattachement simulé dans « voir en tant que », sauf avis contraire d'Ismaël (décision 12) ;
- toute modification des fichiers de modèle de `guichet-epreuve`.

## 15. Tests attendus

- **Mesures en CI** (`tests/studio-echelle.test.js`, joué par le job « Studio dans un navigateur » avec `DEFAR_NAVIGATEUR=obligatoire`) : `guichet-epreuve` copié dans un dossier temporaire, puisque le studio écrit sous `.defar`. Pour chaque vue : nœuds, hauteur, absence de défilement horizontal à 1360 et à 390 px. Atteindre la 45e entité et le 68e écran par la recherche et par les clics, sans défilement de page. Renommage de `FicheAgent` : nœuds et hauteur de la revue avant dépli, taille et durée de la revue exportée. Redessin poussé. Chaque mesure bloque à partir de l'étape dite à la section 4 ; les temps sont écrits dans le fichier joint au job, et ne bloquent qu'au-delà des plafonds. Signature du DOM des cinq projets de non-régression.
- **Sans navigateur** (`npm test`) : tailles de `/api/projet`, de l'index, de chaque fiche et des droits d'un module sur `guichet-epreuve` ; validation non relancée à empreinte égale, relancée après une écriture ; anomalies filtrées sur une variante mutée qui en produit plusieurs ; recherche (une entité, un attribut, une transition, rien) ; adresses de chaque sorte, dont un rôle applicatif (`@application`) et une adresse d'élément renommé ; empreinte d'un élément inchangée quand un autre fichier change.
- **Index** : pour chaque genre de `REFERENCES_NOYAU`, un cas qui le fait apparaître dans « Utilisé par » ; un cas pour chaque extension (`transition`, `screen`, `features` d'un rôle) et pour le second saut (écran → règle `when` → membre) ; `rh-socle:Agent` cité par ses 33 écrans ; un changement de libellé de transition qui fait remonter les écrans de ses composants ; renommages identiques avant et après l'extension sur les six projets.
- **Revue** : l'écran modifié non montré est nommé (cas de `niveau-acces-detail`, et cas de `FicheAgent` : 27 écrans vus, tous rendus ou nommés) ; écrans indirects groupés par cause ; revue exportée sans script, et une seule fois chaque écran ; un persona ajouté à la demande.
- **Brouillon** : revue de deux propositions acceptées, égale à la différence finale ; scénarios tenus à l'écart masqués ; changement hors étapes signalé ; page exportée autonome.
- **`when` et rôles** : étiquettes dans le rendu, avec le libellé de la règle et son lien ; étiquette sur l'étape `devisExige` de `demande-assistant` ; règle sans libellé désignée par son nom ; pastille sur un changement de `roles` ; décompte des composants masqués pour un persona ; phrase d'une garde de transition par `lireExpression`, forme `setting`, et phrase de repli sans JSON.
- **Droits, paramètres, structures** : matrice des rôles applicatifs de `guichet-epreuve` et de `suivi-achats`, un module déplié à la fois ; matrice d'un module de `gestion-salles` sans colonne « Portée » ni « Paramètres » ; colonne « Paramètres » de `conges` ; fiche du rôle applicatif `responsable-site` d'`epreuve-cloisonnement`, avec la portée ou la condition de chacun de ses trois rôles de module ; vue « Structures » et chemin du cloisonnement sur `epreuve-cloisonnement`, et sur la variante en mémoire de `guichet-epreuve` ; « voir en tant que » qui montre la portée.
- **Assistant** : résultats compacts ; `projet_resume` filtré ; lecture d'un élément identique à la fiche du studio ; octets du parcours de référence sous la cible ; point de cache présent dans la requête du moteur `api` (moteur simulé du test).
- **Non-régression.** Ce qui change, et quand :
  - étape 4 : les assertions des vues Objets et Cycles de `tests/studio-modele.test.js` (aujourd'hui toutes les entités sur une page, l. 277 et 285) passent à la liste et à la fiche ; ses trois appels à `GET /api/modele` et celui de `tests/primitives-outillage.test.js`:476 passent à l'index et à la fiche ;
  - étape 5 : les assertions de la vue Droits de `studio-modele.test.js` (l. 301-304 : trois cartes d'accès, titres « Droits : Réservations », « Rôles et fonctionnalités ») passent à la matrice transverse et à la matrice du module ; le compteur « Droits » de `suivi-achats` et d'`epreuve-cloisonnement` passe aux rôles applicatifs.
  Ce qui reste : les invariants de la section 3, les tests de `studio-pages`, `studio-interface`, `studio-revue`, `edition-cloisonnement` et `assistant-capacites` tels quels, la matrice de `gestion-salles` (même nombre de rôles des deux sortes) et les fonctions de `vues-droits.js`, appelées par la matrice d'un module.

## 16. Points douteux

- **Les temps viennent d'une seule machine.** Les plafonds de CI (trois fois la cible) sont à revoir après une semaine de passages.
- **L'aperçu partagé suppose que les maquettes ne font que lire.** `pagesDuPersona` passe par l'API du moteur ; une écriture partagerait un état d'un aperçu à l'autre. À vérifier à l'étape 2, sinon un moteur réinitialisé par aperçu (15-31 ms de plus).
- **Produire les seules pages des écrans touchés** demande de changer `src/maquettes/pages.js`, partagé avec la commande des maquettes. Sans cela, la cible de 120 ms suppose les 43-75 ms des pages complètes.
- **Matrice transverse** : largeur à 1360 px (12 colonnes après celle des fonctionnalités, libellés longs peut-être sur deux lignes) et nombre de nœuds, à vérifier sur la maquette avant l'étape 5 (section 7).
- **Fiche enrichie** : la cible de 8 Ko repose sur une maquette sans les chemins de `bind` ; elle est revue sur la fiche servie à la fin de l'étape 2.
- **Les extensions de l'index** (`transition`, `screen`, `features`) ne doivent pas changer le renommage. Le test de comparaison sur les six projets le garde ; les comptes de 101 liens `screen` et 210 composants `transition` sont ceux de la relecture et de l'exploration, à refaire par le test.
- **`lireExpression` lit le modèle résolu** : sur un brouillon invalide, gardes et conditions retombent sur la phrase de repli.
- **Coût en dollars** : jetons estimés à un pour quatre octets, tarifs de `moteurs/api.js`:17-24, sortie et réflexion non comptées, parcours de six tours sans tour de correction. Seule une vraie conversation au pilote dira le coût.
- **Composants nouveaux au système de design** (Recherche, Liste groupée, Arbre) : ils se composent de wf ; s'il faut un composant wf, il passe par une version publiée de wf (`docs/propositions-wf.md`), ce qui retarderait l'étape 4 ou 5.

## 17. Annexe : raisons des décisions

**1. Cibles chiffrées.** Aucun test du studio ne charge `guichet-epreuve` ni `suivi-achats` (`tests/studio*.test.js`, `scripts/capturer-studio.mjs`), alors que « la règle commune 6 exige que chaque vue reste lisible sur le projet d'épreuve » (programme, l. 34). Le job « Studio dans un navigateur » joue trois fichiers (`ci.yml`:60 et 67), dont aucun ne charge ces projets, et les parties navigateur des autres tests du studio ne sont jouées nulle part en CI (section 2). Les tailles sont déterministes ; les temps varient d'une machine à l'autre. Une cible qui bloque avant l'étape qui la rend possible bloquerait tout ; une cible qui ne bloque jamais ne garde rien : d'où la colonne « Bloque dès ». Écartés : des temps bloquants au plus près, qui rendraient la CI capricieuse ; des mesures faites à la main une fois, que rien ne garde.

**2. Liste et fiche.** Sur `guichet-epreuve`, « Objets gérés » mesure 37 558 px (41,7 écrans), « Cycles de vie » 30 239 px et « Droits » 20 296 px, avec 5 373, 4 772 et 3 524 nœuds. L'entrée dans ces vues coûte de 224 à 487 ms, contre 57 à 72 ms sur `gestion-salles`. Cela vient du choix « tout en une page » (`vues.js`:344-352, `tout: true` ; `studio.js`:798, 831, 964). La colonne d'objet est déjà au système de design (`README.md`:60-63). Écartés : un sommaire et un repli par module dans la page actuelle, qui gardent tout le DOM et le temps d'entrée ; une page par module, encore longue (le module `finances` compte 33 Ko de domaine).

**3. Adresses.** Seuls les écrans ont une adresse (`studio.js`:91-102) ; « objet X » reste du texte dans Écrans, Cycles et Anomalies. Les éléments sont désignés par leur nom (`studio.md`:287, « Identifiants »). Les sortes sont celles de `decrireElement` (`modele.js`:13), plus le module, le rôle applicatif, le paramètre et la structure. Le 13 aura besoin d'ouvrir un élément pour le modifier. Écartés : un identifiant caché, contraire à `CLAUDE.md` ; une adresse par position, qui change à chaque ajout. Une adresse dont l'élément a été renommé dit « introuvable » et propose la recherche ; elle ne suit pas la trace des renommages.

**4. Recherche.** Aucune recherche ni aucun filtre n'existe (`interface.js`:42-73 ; constat V du programme, l. 226). Pour atteindre la 45e entité, il faut un clic puis 36 466 px de défilement. Le système de design n'a ni recherche, ni filtre, ni liste longue (`README.md`:85-95), et wf 0.11.1 non plus (`src/wf-registre.json`). Le composant « Recherche » se compose de `wf-input` et de `wf-list`. Écartés : une recherche dans le navigateur sur le modèle entier, qui suppose de tout charger (429 Ko) ; un composant wf de recherche, qui demande une version publiée de wf avant tout essai (`studio.md`:441-443).

**5. API découpée.** `/api/modele` rend tout le modèle, dont 109 Ko de HTML d'écrans servis même pour la vue Objets, soit 429 Ko sur `guichet-epreuve` ; il est relu à chaque navigation dans le groupe et à chaque événement du flux (`studio.js`:1417 ; `serveur.js`:255-261). `/api/projet` relance `validerEspace` à chaque appel (`serveur.js`:101) : de 78 à 97 ms à chaud sur `guichet-epreuve`, contre 14 à 16 ms sur `gestion-salles` ; c'est le plancher de toute navigation, Assistant et Propositions compris (122 à 174 ms). Il porte aussi 17,3 Ko de listes par module, en partie le contenu de l'index : réduit aux compteurs et à l'état, il pèse 4,2 Ko. Un index qui transporterait l'adresse et une empreinte SHA-256 complète pèserait 41,5 Ko (relecture) ; sans adresse et avec une empreinte de 12 caractères, 21,5 Ko. La fiche enrichie la plus lourde pèse 6,3 Ko en maquette. Écartés : un paramètre `?vue=`, qui laisse 96 Ko pour les seuls cycles de vie ; une pagination numérique, qui ne dit pas où est un élément ; garder les listes dans `/api/projet` en plus de l'index, qui fait relire deux fois le même contenu à chaque redessin.

**6. Aperçu partagé.** Chaque aperçu recharge, revalide et résout le projet, instancie le moteur, lit `/api/meta/app` pour chacun des 39 personas, puis produit toutes les pages du persona choisi (`apercu.js`:133-177). À chaud sur `guichet-epreuve` : chargement 38-49 ms, vérification 46-55, résolution 6-15, moteur 15-31, métamodèles 113-128, pages 43-75. La revue exportée refait ce calcul pour chaque persona qui voit un écran touché, l'un après l'autre (`serveur.js`:298-301) : 15,2 s et 2,63 Mo pour renommer `guichet:FicheAgent` (39 personas sur 39 voient un écran touché ; rejoué en relecture, 16,4 s et 2,63 Mo), 10,5 s pour deux lignes sur `niveau-acces` (30 personas sur 39). Écartés : garder un aperçu par persona, illisible pour un relecteur (30 à 39 aperçus) ; un nombre fixe de personas, arbitraire.

**7. Client découpé.** `studio.js` compte 1 949 lignes et 144 Ko (1 803 lignes au programme, l. 33), découpées en sections nettes (`studio.js`:102, 221, 337, 615, 756, 991, 1090, 1186, 1298, 1796). La page n'a pas d'étape de construction (`page.js`:1-3), et sa politique de contenu admet `script-src 'self'` (`page.js`:17-31). Aujourd'hui, toute la page est redessinée (`studio.js`:1308) et la signature sérialise tout le modèle (l. 1419). `interface.js` est lu par `node:vm` dans les tests et dans `revue.js`:21-24. Le 13 ajoutera une saisie à chaque vue. Écartés : un outil de construction ; plusieurs scripts classiques qui posent des variables globales et dépendent de leur ordre.

**8. Droits par rôle applicatif.** Les 12 rôles applicatifs de `guichet-epreuve` (`app.json`, `roles.*.includes`) n'apparaissent nulle part dans le studio : `vues-droits.js` ne lit que `modules/<m>/roles.json` (l. 18-19), et le compteur « Droits » compte 34 rôles de module (`interface.js`:32). La matrice d'un module reste petite (au plus 6 fonctionnalités, donc 7 colonnes, sur `guichet-epreuve`) ; ce qui manque, c'est la vue transverse « qui fait quoi ». La portée et le droit sur un paramètre appartiennent à un rôle de module (`vues-droits.js`:105-125, `ligne.portee`, `ligne.reserve`) ; un rôle applicatif en réunit dont les portées diffèrent (`epreuve-cloisonnement` : `responsable-site` inclut deux rôles réservés au site Nord, l'un avec ses antennes, l'autre sans, et un rôle de portée « sa structure et en dessous » ; `administrateur` inclut un rôle sans portée et un rôle de portée « toutes les structures ») : une case « Portée » par rôle applicatif serait mal définie. Dépliée en entier, la matrice transverse dépasserait la cible de nœuds (section 7). Écartés : une seule matrice de 34 rôles de module sur 36 fonctionnalités, qui dépasse l'écran ; garder une carte par module comme seule vue ; une portée résumée par rôle applicatif.

**9. « Où est utilisé ».** Les écrans indirects ne viennent que de l'aperçu, et seulement par l'entité principale de l'écran (`apercu.js`:72-92). Sur `guichet-epreuve`, on compte 68 liens écran-entité par `entity` et 131 avec les `entity` imbriqués, les `relation` et les chemins de `bind` ; `rh-socle:Agent` est cité par 33 écrans, dont aucun par `entity` ; 210 composants `transition` et 101 liens `screen` ne sont dans aucun descripteur ; les fonctionnalités d'un rôle non plus (`references.js`:82-90). Le `when` d'un composant est une règle (`references.js`:112) : les membres qu'elle cite ne remontent à l'écran que par un second saut. `REFERENCES_NOYAU` décrit déjà les références des écrans (`references.js`:105-122), et `CLAUDE.md` exige que toute sorte de référence y soit ajoutée. Écartés : un index propre au studio, qui divergerait du renommage ; l'aperçu exécuté seul, qui demande un modèle valide.

**10. Revue d'un brouillon.** La revue ne porte que sur une proposition (`serveur.js`:213-253, 286-323) ; le brouillon n'a qu'une liste plate de résumés (`brouillon.js`:196-199 ; `studio.js`:1159-1164), 41 changements sur 3 748 px après une seule acceptation mesurée. L'écart est noté (`studio.md`:227, 457). `changementsDuBrouillon` calcule déjà la différence finale. Écartés : mettre bout à bout les revues des propositions, qui montrent des états intermédiaires et répètent les écrans touchés plusieurs fois ; rejouer les instantanés étape par étape ; accepter ligne à ligne dans la revue du brouillon.

**11. `when` et rôles.** La vue « écran » écarte `when`, `roles` et les autres ajouts de la plateforme sans le dire (`vues-ecrans.js`:168 ; `maquettes/ecran.js`:14), alors que la comparaison les décrit (`comparaison.js`:76-80). Un changement de rôle sur un composant donne donc un résumé, mais deux rendus identiques. Sur `guichet-epreuve`, 152 composants portent `roles` (32 écrans) et un seul porte `when` ; sur `suivi-achats`, 8 et 3. Le `when` d'un écran est une règle nommée, qui a son libellé (section 9) : l'étiquette n'a pas besoin de traduire une expression. Pour les expressions (gardes, conditions d'étape, fiche d'une règle), `lireExpression` (`src/maquettes/lecture.js`:30-74) le fait déjà pour les maquettes (`pages.js`:351, 482, 494 ; `ecran.js`:603) ; le studio a de son côté `texteCondition` (`vues.js`:163-167), qui répond « expression ». Écartés : rendre l'écran dans chaque état, qui double les rendus ; écrire la condition brute, contraire à « Jamais de JSON à l'écran » (`studio.md`:19) ; un second traducteur d'expressions propre au studio.

**12. Paramètres, structures, « voir en tant que ».** Ce sont les vues renvoyées au 14 (`studio.md`:427-428 ; `conception-parametres.md`:29, 169 ; `conception-cloisonnement.md`:484, 488, 505). Les structures sont des données du jeu d'essai (`trial.json` de `guichet-epreuve`, l. 342-343), pas du modèle : le studio n'en invente pas. « Vu par » liste 39 personas sans recherche, et chaque changement coûte de 330 à 400 ms. Écartés : un rattachement simulé (« comme s'il était rattaché à… »), qui montre un état qu'aucun persona ni aucun scénario n'a ; une vue « Organisation » toujours présente, vide sur la plupart des projets.

**13. Assistant.** Les résultats sont rendus en JSON indenté (`outils-mcp.js`:185) ; le JSON compact retire 39 % du résumé et 68 % de l'écran du parcours (6,1 Ko contre 2,0 Ko). `projet_resume` pèse 52,9 Ko sur `guichet-epreuve`, contre 6,3 Ko pour le seul module `acces`. Pour ajouter un attribut, l'IA lit tout `acces/domain.json` (23,3 Ko). Seule la consigne porte `cache_control` (`moteurs/api.js`:79), et l'historique repart sans point de cache à chaque tour. Le parcours de référence (section 11) coûte environ 0,51 USD d'entrée sur `guichet-epreuve` et 0,28 USD sur `suivi-achats`. Les trois premiers leviers valent pour tout moteur ; le quatrième, pour le seul moteur `api`. Écarté pour ce chantier : sortir `pourquoi` et `hypothese` des 70 branches du `oneOf` (`outils.js`:134-147), soit 20 Ko de moins sur 63,7 Ko d'outils, mais un changement du contrat de l'outil le plus utilisé, vu par tous les moteurs et les clients MCP.

**14. Empreintes.** `empreinteEspace` hache tout l'espace (`assistant/propositions.js`:13-17), si bien qu'une proposition est périmée dès qu'un fichier change (`outils.js`:683, 725). Avec l'édition directe, toute saisie périmerait toutes les propositions en attente : c'est au 13 d'en décider, puisqu'il conçoit la file des écritures. Une proposition peut dépendre de fichiers qu'elle n'écrit pas (références, validation) ; la péremption par fichier n'est pas sûre sans cette conception. Écarté : changer la péremption dès le 14.

**15. Hors du 14.** La vue du bon est renvoyée au 14 par `conception-cloisonnement.md`:484 et 505, mais pas par `CLAUDE.md` (« À faire », point 3) ; le studio ne reçoit aucune donnée de fabrication (`studio.md`:450). Le recalcul est orphelin (programme, l. 261), comme `editor` (`conception-primitives.md`:626). Avec 91 relations entre les entités des sept modules (94 avec celles de `rh-socle` ; le README de `guichet-epreuve`, l. 29, en annonce 103), un diagramme global serait illisible sans outil de mise en page que wf n'a pas. Écarté : tout prendre au 14, qui retarderait le 13.

## Notes de réalisation

### Étape 1 réalisée (9 décembre 2026) : banc, mesures et CI

**Fait**, sans rien changer au studio :
- **Banc** rejouable sur une copie temporaire d'un projet (sans son `.defar`) : `tests/studio-echelle/banc.js` (fonctions de mesure : API, aperçus, parcours de l'assistant, vues, défilement horizontal, atteindre, revue dans le studio et exportée, redessin poussé, signature du DOM) et `tests/studio-echelle/mesures.js` (une table plate `{ <clé>: valeur }`, `null` pour ce que le studio ne permet pas encore : index, fiche, droits d'un module, recherche, résumé par module). À la main : `node scripts/mesurer-studio.mjs [<exemple ou dossier>] [--sortie mesures.json] [--sans-navigateur]`, `guichet-epreuve` par défaut.
- **Table des cibles** `tests/studio-echelle/cibles.js` : une ligne par mesure de la section 4, avec `bloqueDes` (l'étape à partir de laquelle elle bloque) et `ETAPE`, la dernière étape réalisée (1) ; chaque étape terminée l'avance d'un cran. Un temps ne bloque qu'au-delà de son plafond (trois fois la cible) ; une taille, un nombre de nœuds, une hauteur, au-delà de la cible ; une mesure encore absente (`null`) bloque si elle manque à l'étape de sa cible, si bien que l'étape 2 ne peut se dire finie sans servir l'index, la fiche et les droits d'un module. Les acquis de la section 3 que le banc mesure (aucun défilement horizontal à 1360 et à 390 px sur les douze vues, aucune erreur de la page) bloquent dès l'étape 1.
- **`tests/studio-echelle.test.js`** (6 tests) : table des cibles et son mécanisme ; mesures sans navigateur (toujours, `npm test` compris) ; mesures dans Chromium ; redessin poussé revérifié ; signature du DOM des cinq projets de non-régression ; présence de wf et de Playwright quand `DEFAR_NAVIGATEUR=obligatoire`. `DEFAR_MESURES=<fichier>` écrit toutes les mesures et leurs verdicts.
- **Signature du DOM** : `tests/studio-echelle/signatures/<projet>.txt`, douze vues par projet (vue d'ensemble, besoin, anomalies, objets, cycles, écrans, droits, automatismes, assistant, propositions, brouillon, saisie), une ligne par élément (balise, attributs `data-*` triés, texte propre visible ; port, jeton et dates normalisés ; 432 Ko pour les cinq projets). Elle est identique d'un passage à l'autre. `DEFAR_SIGNATURES=regenerer` la réécrit.
- **CI** : le job « Studio dans un navigateur » joue en plus `studio-modele`, `studio-revue`, `studio-interface`, `primitives-outillage` et `assistant-capacites` avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire`, puis `studio-echelle` seul dans une étape à lui, et joint le fichier des mesures par `actions/upload-artifact` (artefact `mesures-studio-echelle`, même en cas d'échec).
- **Défilement revérifié** (section 2, `studio.md`:413) : la page redessinée sur événement **garde sa position de défilement** (20 000 px avant et après, vue « Objets gérés » de `guichet-epreuve`, écriture de `acces/domain.json`) et **perd un détail déplié** (vue « Automatismes » de `conges`, écriture du job `classement.json`). Le test garde la position ; il consigne le détail sans l'exiger, que le dessin par zone (étape 3) pourra garder. La phrase de `studio.md`:413 se corrige à l'étape 9 : « garde la position de défilement mais perd les détails dépliés ».
- Les cinq fichiers ajoutés au job passaient déjà avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` (264 tests, aucun ignoré) : aucune cause à corriger.

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé ; « conception » : mesures de l'en-tête (commit `130d5ef`) ; « banc » : trois passages du banc sur le commit `e723482` plus l'étape 1 (studio inchangé), le troisième dans le job rejoué en local, en même temps que les autres fichiers de test (d'où les temps les plus hauts).

| Mesure | Conception | Banc | Cible (bloque dès) |
|---|---|---|---|
| `GET /api/projet`, appels suivants | 105-155 ms ; 20,7 Ko | 95-138 ms ; 20 692 octets | ≤ 30 ms ; ≤ 5 Ko (2) |
| `GET /api/modele` | 429 Ko | 429 226 octets | retiré (4) |
| Index, fiche, droits d'un module | — | non servis (`null`) | ≤ 24, 8, 22 Ko (2) |
| Aperçu d'un écran, hors cache (médiane de 4) | 330-406 ms | 287-486 ms | ≤ 120 ms (2) |
| Entrée : Objets, Cycles, Écrans, Droits | 325, 487, 202, 224 ms | 257-373, 387-509, 139-183, 194-342 ms | ≤ 150 ms (4 ; Droits 5) |
| Nœuds : Objets, Cycles, Écrans, Droits | 5 373 / 4 772 / 1 268 / 3 524 | 5 373 / 4 772 / 1 268 / 3 524 | ≤ 1 300 (4 ; Droits 5) |
| Hauteur en écrans : Objets, Cycles, Droits, Vue d'ensemble, Écrans, Besoin | 41,7 / 33,6 / 22,6 / 4,4 / — / 1,3 | 41,7 / 33,6 / 22,6 / 4,4-4,5 / 6,8 / 1,3 | ≤ 3 (4 ; Droits 5) |
| 45e entité ; 68e écran | 1 clic et 36 466 px ; 2 clics et 2 défilements (titre à -5 112 px) | 1 clic et 36 466 px ; 2 clics, 5 101 px pour amener la ligne, titre à -5 112 px | aucun défilement, 3 clics, 2 actions par la recherche (4) |
| Revue du renommage de `FicheAgent` dans le studio | 6 392 nœuds ; 20 862 px ; 26 écrans rendus | 6 389 nœuds ; 18 236 px ; 26 écrans rendus | ≤ 1 423 nœuds, ≤ 4 148 px (6) |
| Revue exportée, même renommage | 15,2 s ; 2,63 Mo | 14,5-15,3 s ; 2 634 352 octets | ≤ 3 s ; ≤ 400 Ko (6) |
| Revue exportée, deux lignes | 10,5 s ; 131 Ko | 10,1-10,5 s ; 130 753 octets | ≤ 1 s (6) |
| Redessin poussé (`acces/domain.json`) | 624 ms ; 450 Ko relus | 535-596 ms ; 450 299 octets relus | ≤ 500 ms ; ≤ 30 Ko (4) |
| Contexte du parcours de l'assistant | 154,1 Ko (118,9 compact) | 154 210 octets (118 951 compact) | ≤ 108 Ko (8) |
| `projet_resume` ; filtré par module | 52,9 Ko ; — | 52 887 octets ; non offert (`null`) | ≤ 6,3 Ko filtré (8) |
| Défilement horizontal à 1360 et à 390 px, douze vues ; erreurs de la page | aucun | 0 px partout ; 0 erreur | bloquant (1) |

**Écarts de réalisation**
1. **Ko de 1 000 octets.** Les tailles de la conception sont en Ko de 1 000 octets (20,7 Ko pour 20 692 octets, 154,1 Ko pour 154 210) ; la table des cibles suit cette unité.
2. **Temps d'entrée dans une vue** : mesuré du changement d'adresse à la dernière mutation du DOM hors des aperçus, une fois la page stable (aucun appel en vol, aucune mutation depuis 400 ms). L'aperçu de l'écran choisi, mesuré à part (aperçu hors cache), n'y entre pas : d'où 139-183 ms pour « Écrans » contre 202 ms.
3. **Hauteur de la revue du renommage** : 18 236 px, contre 20 862 px dans la conception, pour les mêmes 26 écrans rendus et presque les mêmes nœuds (6 389 contre 6 392) ; mesurée sur l'onglet ouvert d'office, avant tout dépli. L'écart vient sans doute d'un état de page différent lors de la mesure manuelle ; la cible (4 148 px) ne change pas.
4. **Atteindre** se mesure aujourd'hui en clics et en pixels de défilement de page ; les actions par la recherche valent `null` jusqu'à l'étape 4, où leur absence bloquerait. Le test de l'étape 4 réécrira la mesure sur la liste groupée.
5. **Les temps ne se jugent que dans le job du navigateur**, où le banc tourne seul dans son étape (`temps: true`) ; dans `npm test`, joué en parallèle des autres fichiers, ils sont consignés sans bloquer (le troisième passage montre l'effet de la charge : `GET /api/projet` à 138 ms, aperçu à 486 ms). Les tailles, nœuds et hauteurs, déterministes, bloquent partout. C'est la lecture la plus fidèle de la décision 1 (« des temps bloquants au plus près rendraient la CI capricieuse »).
6. **La signature du DOM bloque dès l'étape 1**, alors que l'étape 1 « ne bloque rien » : ce n'est pas une cible chiffrée mais une garde, sans laquelle l'étape 3 n'aurait rien à retrouver « à l'identique ». Une étape qui change le DOM d'une vue la régénère (`DEFAR_SIGNATURES=regenerer`) et dit dans son commit ce qui change.
7. **Propositions du banc** : le renommage est `guichet:FicheAgent` → `DossierAgent` ; les « deux lignes sur `niveau-acces` », que la conception ne détaille pas, sont celles du parcours de l'assistant (`ajouterAttribut` `motifLibre` de type `text` sur `NiveauAcces`, `ajouterComposant` d'un champ dans le premier onglet de `niveau-acces-detail`). Chaque revue exportée est mesurée à froid, sur une proposition neuve.
8. **Fiche et droits d'un module** n'ont pas de chiffre d'aujourd'hui (routes absentes) : la carte d'entité de 3,6 Ko et le plus gros module de 21,3 Ko ne sont pas remesurés ; la fiche servie le sera à l'étape 2, qui revoit sa cible.
9. **`studio-interface.test.js`** : le test « copie locale de wf » ne s'abandonne plus en silence sous `DEFAR_NAVIGATEUR=obligatoire` (wf absent : échec). Le test des empreintes du registre garde son saut, visible, pour un clone sans l'étiquette de la version.

**Reste pour l'étape 2** : servir `/api/projet` réduit (validation gardée par empreinte), `/api/anomalies`, l'index du modèle, la fiche d'un élément avec « Utilisé par », la recherche, les empreintes par fichier et par élément, l'aperçu partagé et les fichiers changés dans le flux ; brancher dans `tests/studio-echelle/mesures.js` les mesures de l'index (déjà lu s'il répond), de la fiche la plus lourde et des droits du plus gros module, puis avancer `ETAPE` à 2. La signature du DOM doit rester identique (la page lit l'index pour ses listes).

### Étape 2 réalisée (9 décembre 2026) : serveur

Section 6, décisions 5, 6, 9 et 14. La page ne change pas : la signature du DOM des cinq projets de non-régression est identique.

- **`GET /api/projet` réduit** aux compteurs et à l'état : `cible`, `brouillon`, `besoin`, `app`, `empreinte`, `compteurs` (par module : entités, fonctionnalités, cycles, écrans, rôles, automatismes, paramètres), `capacites`, `differees`, `porteesSansEffet`, `vues`, `operationsTypes`, `validation: { valide, erreurs, avertissements }`. L'**analyse** (validation, relevé, capacités, éléments de l'index, anomalies avec leur lieu et l'élément visé) est gardée par l'empreinte de l'espace et celle du catalogue (chemins, tailles et dates des fichiers) ; `GET /api/projet`, `/api/anomalies`, l'index, la recherche et `/api/brouillon` la partagent (`serveur.js`, `etatCourant`).
- **`GET /api/anomalies?gravite=&module=&fonctionnalite=`** : `{ total, erreurs, avertissements, filtres, anomalies }` ; `gravite=avertissement` retient tout ce qui n'est pas une erreur ; la fonctionnalité exige le module (400). Chaque anomalie porte `lieu` et, quand elle vise un élément du modèle, `element` (membre et transition compris, `elementVise` de `src/utilisations.js`). La page ne la lit que sur la vue « Anomalies ».
- **Index « où est utilisé »** (`src/utilisations.js`, `indexDesUtilisations`) : il parcourt les descripteurs de `REFERENCES_NOYAU` et des types d'éléments avec les mêmes aides que le renommage (`outilsDesReferences`, extraites de `renommerDansEspace`), plus trois descripteurs (`/roles/*/features/*` genre `fonctionnalite`, `/content/**/transition` et `/content/**/screen` des écrans) que le renommage ignore (cas sans effet dans son aiguillage), puis le second saut écran → règle (`when`, `filter`) → membre, rôle, paramètre ou entité, avec la règle passée (`via`). Il ne note ni les définitions, ni les règles de la plateforme, ni les scénarios tenus à l'écart ; un chemin ne note que les membres traversés. `pour(element, { membres })` rend une ligne par élément qui cite, avec ses causes, cinq lieux au plus et `via`.
- **Index du modèle** `GET /api/modele/index` (`src/studio/index-modele.js`) : `{ cible, brouillon, empreinte, modules: [{ nom, label, enumerations?, entites, roles, parametres?, fonctionnalites: [{ nom, label, cycles?, automatismes?, ecrans }] }], rolesApplicatifs }` ; chaque élément porte son nom, son libellé, une empreinte de 12 caractères, et ce que lit la vue d'ensemble (états d'un cycle, type d'un automatisme, fonctionnalités d'un rôle). `elementsDeLIndex` le remet à plat ; la page reconstruit ses listes d'avant par `modulesDuModele` (`interface.js`) et ne relit l'index que si l'empreinte du résumé a changé.
- **Fiche d'un élément** `GET /api/modele/element` (`src/studio/fiches.js`) pour douze sortes (`module`, `fonctionnalite`, `entite`, `cycle`, `transition`, `ecran`, `role`, `roleApplicatif`, `droits`, `automatisme`, `parametre`, `regle`), calculée par les fonctions de vues restreintes à l'élément (option `filtre` de `fichesEntites`, `diagrammesWorkflows`, `automatismes`, `rendusEcrans` et `vuesDroits`) ; elle porte son adresse, l'empreinte complète de son contenu et « Utilisé par » en entier (`{ sorte, module, fonctionnalite?, nom, label, causes, via? }`). Fiche d'une entité : attributs et relations (avec la cible de chacune, `{ module, entite }`), règles, relations entrantes groupées par entité, cycles de vie, accès des rôles, chemin de cloisonnement brut ; une entité du catalogue a une fiche en lecture (`catalogue: true`). Seul un écran porte `html`. 404 pour un élément absent, 400 pour une requête illisible.
- **Recherche** `GET /api/modele/recherche?q=` : noms et libellés sans accents ni casse, éléments de l'index plus membres, transitions et règles ; rang exact, puis début de mot, puis sous-chaîne ; 50 résultats au plus, groupés par sorte dans l'ordre de `SORTES_RECHERCHE`, chacun avec son adresse.
- **Adresses** (`src/studio/adresses.js`, module ES sans dépendance) : `adresseDe` et `elementDeLAdresse` selon la section 5, `@application` pour les rôles applicatifs. **Empreintes** (`src/empreintes.js`) : par fichier (`empreintesFichiers`, `fichiersChanges`) et par élément (`contenuElement`, `empreinteElement`).
- **Aperçu partagé** (`apercu.js`, `contexteDExecution`) : par empreinte de l'espace, dossier et catalogue, le projet chargé, sa vérification, le modèle résolu, le moteur réinitialisé, le méta-modèle de chaque persona (calculé une fois) et les pages des trois derniers personas montrés ; trois états gardés. **Lecture seule vérifiée** : après les pages de chaque persona des six projets, les tables non vides du magasin, la séquence, le compteur et l'horloge du moteur sont inchangés (les seules différences vues étaient des tables créées vides à la lecture) ; d'où un seul moteur par état, sans réinitialisation par aperçu.
- **Flux** : `projet { type: 'modifie', cible, fichiers }`, chemins des fichiers ajoutés, retirés ou changés, sans contenu.
- `GET /api/modele` reste servi (la page s'en sert encore pour les vues du groupe « Modèle »).
- **Tests** : `tests/studio-fiches.test.js` (nouveau, 20 cas) : genres lus par l'index, définitions et règles de la plateforme écartées, les trois extensions, second saut par `when` et par `filter`, `rh-socle:Agent` cité par 33 écrans, 210 boutons de transition et 157 liens vers un écran sur `guichet-epreuve`, holdouts jamais lus, renommages identiques avec et sans les trois descripteurs (entités, deux membres par entité, rôles, règles, paramètres des six projets), élément d'un lieu ; index (aller-retour sur les six projets, nombres de `guichet-epreuve`), recherche (une entité, un attribut, une transition, rien), adresses de chaque sorte et adresse d'un élément renommé, empreintes ; fiches (requête contrôlée, contenu, fiche de chaque élément des six projets) ; aperçu partagé (moteur intact, même contexte à empreinte égale) ; tailles servies et validation gardée sur `guichet-epreuve`, anomalies filtrées sur une variante mutée de `suivi-achats`. Réécrits : `studio.test.js`, `studio-interface.test.js`, `studio-conversation.test.js`, `studio-modele.test.js` et `primitives-outillage.test.js` (les listes par module se lisent dans l'index, les compteurs dans `/api/projet`), `studio-flux.test.js` (`fichiers`), `studio-echelle.test.js` (`ETAPE` vaut 2, index, fiche et droits mesurés). Banc : `mesurerFiches` (`banc.js`) demande la fiche de chaque élément de l'index et des entités du catalogue que visent les relations du projet, et les droits de chaque module.
- **Sortie** : `npm test` 3 188 tests, 3 185 réussis, 3 ignorés (comme avant) ; job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : 285 tests sur 285, puis `studio-echelle` seul, 6 sur 6 (signature du DOM identique) ; `npm run valider` et `npm run scenarios` sur les six projets : valides, 22, 45, 35, 11, 126 et 19 scénarios réussis. Une comparaison faite une fois hors du dépôt, ancien code (worktree du commit `c6edfb7`) contre nouveau, donne les mêmes fichiers pour 999 renommages des six projets.

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé ; « avant » : étape 1 ; « après » : banc seul dans son étape, rejoué en local.

| Mesure | Avant | Après | Cible (bloque dès) |
|---|---|---|---|
| `GET /api/projet`, taille ; appels suivants (médiane) | 20 692 octets ; 95-138 ms | 4 305 octets ; 18-20 ms (premier appel 357 ms) | ≤ 5 Ko ; ≤ 30 ms (2) |
| Index du modèle | non servi | 23 119 octets | ≤ 24 Ko (2) |
| Fiche la plus lourde | non servie | 19 923 octets (`rh-socle:Agent`) ; 12,6 Ko pour la plus lourde de l'index (`guichet:FicheAgent`) | ≤ 22 Ko, revue (2) |
| Droits du plus gros module | non servis | 21 396 octets (`finances`) | ≤ 22 Ko (2) |
| Aperçu d'un écran, hors cache (médiane de 4 ; le plus long) | 287-486 ms | 22-23 ms ; 360 ms pour le premier, qui construit le contexte | ≤ 120 ms (2) |
| `GET /api/modele` | 429 226 octets | 429 226 octets | retiré (4) |
| Entrée : Objets, Cycles, Écrans, Droits | 257-373, 387-509, 139-183, 194-342 ms | 170, 333, 92, 125 ms | ≤ 150 ms (4 ; Droits 5) |
| Redessin poussé | 535-596 ms ; 450 299 octets relus | 593 ms ; 457 031 octets relus (résumé, index et `/api/modele`) | ≤ 500 ms ; ≤ 30 Ko (4) |
| Index « où est utilisé » de `guichet-epreuve` | — | 81 ms, 1 044 éléments cités ; 157 liens vers un écran (33 couples écran → écran distincts), 210 boutons de transition | — |

**Écarts de réalisation**
1. **Tests réécrits dès l'étape 2.** La section 15 laisse `studio-interface` tel quel et ne réécrit les appels de `studio-modele` et de `primitives-outillage` qu'à l'étape 4 ; or réduire `/api/projet` (décision 5, étape 2) retire les listes que lisaient cinq tests (`studio.test.js`, `studio-interface.test.js`, `studio-conversation.test.js`, `studio-modele.test.js`, `primitives-outillage.test.js`) et le flux porte désormais `fichiers` (`studio-flux.test.js`). Ils lisent l'index ou les compteurs ; leurs appels à `GET /api/modele` restent pour l'étape 4.
2. **Index du modèle groupé par module et par fonctionnalité.** Une liste plate (`{ sorte, module, fonctionnalite, nom, label, empreinte }`) pesait 39 Ko ; rangée par module puis par fonctionnalité, sans empreinte pour les modules et les fonctionnalités (simples conteneurs ; leur fiche porte l'empreinte complète), sans nombre d'attributs ni de relations, et les fonctionnalités d'un rôle données par leur rang, elle pèse 23,1 Ko, sous la cible de 24 Ko. `elementsDeLIndex` rend la liste plate ; le client l'utilisera à l'étape 4.
3. **Pas d'adresse pour une règle ni pour une fonctionnalité** : la section 5 ne leur donne pas de vue où s'ouvrir ; `adresseDe` rend `null` (de même pour un écran d'un module du catalogue). Leur fiche existe.
4. **Cible de la fiche revue à 22 Ko** (8 Ko sur maquette). La fiche servie porte « Utilisé par » en entier (section 6) : `rh-socle:Agent`, que visent 33 entités et 33 écrans, compte 88 lignes et pèse 19,9 Ko ; `guichet:FicheAgent`, 67 lignes, 12,6 Ko. Les relations entrantes y sont groupées par entité (9,4 Ko → 6,3 Ko pour `Agent`), une entité qui ne cite que par une relation n'est pas redite dans « Utilisé par », et les lignes ne portent pas d'adresse (le client la calcule, comme pour l'index). La cible retenue est celle des droits d'un module (22 Ko), soit 10 % de marge. Le banc mesure aussi les entités du catalogue que visent les relations du projet, joignables depuis « Utilisé par ».
5. **Liens vers un écran : 157 et non 101.** L'index compte chaque attribut `screen` (124 lignes de tableau et 33 boutons), soit 33 couples écran → écran distincts ; le chiffre de la conception comptait sans doute autrement. Rien ne change pour la revue, qui groupe par écran.
6. **« Utilisé par » lit aussi les scénarios** (sauf ceux tenus à l'écart), le jeu d'essai, le besoin et les dépendances des modules (`module.json`), puisque ce sont des références de `REFERENCES_NOYAU` ; le client les rangera après les éléments du modèle (l'ordre des sortes est fixé côté serveur). Le menu de `app.json` n'est pas indexé (pas de descripteur).
7. **Le second saut va jusqu'à l'entité de la règle** (son `entity` et les chemins de son expression), pas seulement aux membres : un écran qui filtre par une règle est ainsi rapporté à l'entité filtrée, comme la section 8 le fait pour les écrans « par `entity` ». Clé d'une règle citée : `regle|module||nom` (une règle se désigne par son nom dans le module).
8. **Aperçu partagé sans « pages des seuls écrans touchés »** : les pages d'un persona restent produites en entier (`pages.js` inchangé), mais une seule fois par contexte, pour les trois derniers personas montrés ; avec le moteur et les méta-modèles partagés, l'aperçu hors cache passe de 287-486 ms à 22-23 ms (le premier, qui construit le contexte, 360 ms, sous le plafond). La revue exportée (étape 6) en profitera ; la production restreinte aux écrans touchés reste possible si elle ne tient pas sa cible.
9. **Empreinte du catalogue** pour garder l'analyse : chemins, tailles et dates de modification des fichiers du dossier du catalogue, relus à chaque appel (le catalogue n'est pas dans l'espace). Un catalogue modifié sans changer ni taille ni date ne relancerait pas la validation ; c'est le compromis retenu pour ne pas relire tout le catalogue à chaque appel.
10. **`exemple()` de la page** (« Proposer un changement » sans élément) prend la première entité du premier module de l'index, comme avant la première du résumé.

**Reste pour l'étape 3** : découper le client (`studio.js`) en modules ES, réorganisation pure à signature du DOM identique sur les cinq projets de non-régression, `interface.js` en module importé par les tests et par `revue.js`, et `adresses.js` chargé tel quel ; puis le dessin par zone, qui pourra ne relire que ce que l'événement `projet` dit changé (`fichiers`, empreinte de l'index et de la fiche ouverte) et garder les détails dépliés. `GET /api/modele` reste servi jusqu'à l'étape 4, qui branche la liste, la fiche, la recherche et les anomalies filtrées sur les routes de l'étape 2.

### Étape 3 réalisée (9 décembre 2026) : client

Section 6, décision 7. Le client est découpé en modules ES, puis dessiné par zone. La signature du DOM des cinq projets de non-régression reste identique après le découpage, puis après le dessin par zone.

- **Découpage, réorganisation pure.** `src/studio/studio.js` (1 956 lignes, 145 Ko) est retiré. Il devient 23 modules ES sous `src/studio/client/` (2 185 lignes avec leurs en-têtes et leurs `import`), que le navigateur charge tels quels, sans construction :
  - `api.js` : jeton et appel à l'API ;
  - `flux.js` : flux poussé, repli par interrogation, garde de saisie, horloge de la conversation ;
  - `etat.js` : état et adresse courante ;
  - `commun.js` : échappement, petits gabarits, liste et fenêtre d'aperçu ;
  - `cadre.js` : fil d'Ariane, barre, menu, gabarit, zones, noms des repères ;
  - `dessin.js` : table des vues, chargement, dessin ;
  - `actions.js` : boutons `data-action` ;
  - `studio.js` : point d'entrée, écoute des événements de la page, premier chargement ;
  - une vue par module : `vue-accueil`, `vue-anomalies`, `vue-propositions`, `vue-revue` (avec la sélection, les vues métier lues et l'aperçu), `vues-metier`, `vue-saisie`, `vue-assistant`, `vue-brouillon`, `vue-besoin`, et pour le groupe « Modèle » `modele` (commun), `vue-objets`, `vue-cycles`, `vue-ecrans`, `vue-droits`, `vue-automatismes`.

  Le découpage a été fait par programme, hors du dépôt, avec acorn :
  - chaque fonction a gardé son texte ;
  - les gabarits et les chaînes sont identiques à l'octet près à ceux de l'ancien fichier ;
  - chaque nom importé existe dans le module qui l'exporte ;
  - un contrôle des noms non définis (eslint `no-undef`) ne relève rien.
- **`interface.js` en module ES.** Les fonctions ne sont plus attachées à `globalThis.defarStudio` par une fonction immédiate : elles sont exportées par un bloc `export { … }` en fin de fichier. `revue.js` l'importe (`import * as S`) au lieu de l'exécuter dans un bac à sable `node:vm`. `tests/studio-interface.test.js`, `tests/primitives-outillage.test.js` et `tests/assistant-capacites.test.js` l'importent aussi, à la place de `node:vm`. La page de revue exportée reste autonome et sans script.
- **`adresses.js` chargé tel quel** par la page. `etat.js` lit l'adresse d'un écran par `elementDeLAdresse`, avec le même contrôle des caractères qu'avant. `vue-ecrans.js` fait le lien d'un écran par `adresseDe`. Les adresses produites sont les mêmes qu'avant.
- **Page et serveur.** La page charge `wf.js` en premier, comme avant. Elle annonce ensuite chaque module par `<link rel="modulepreload">` (`/interface.js`, `/adresses.js`, `/client/<module>.js`), puis `<script type="module" src="/client/studio.js">`. La politique de contenu (`script-src 'self'`, plus le CDN de wf) ne change pas. Le serveur sert ces fichiers par deux listes fermées de `page.js` :
  - `FICHIERS_RACINE` : `studio.css`, `interface.js`, `adresses.js` ;
  - `MODULES_CLIENT` : les 23 modules, servis sous `/client/<nom>.js` seulement si le nom figure dans la liste.

  `/studio.js` n'est plus servi (404).
- **Dessin par zone** (`dessin.js`) :
  - Le premier dessin pose tout le gabarit. Ensuite, la barre du haut, le menu et le contenu sont comparés au texte du dernier dessin, et seuls les conteneurs dont le texte a changé sont remplacés : `header.wf-layout-header`, `aside.wf-layout-sidebar` et `main.wf-layout-main`, que wf-layout a rendus.
  - Un événement du flux qui ne touche pas la vue ne remplace donc ni le contenu ni ses détails dépliés, ni sa position, ni le focus. Une proposition reçue sur « Objets gérés » ne remplace que le menu, dont le compteur change.
  - Quand le contenu est redessiné sur la même adresse, les `<details>` que l'analyste a dépliés ou repliés depuis le dernier dessin sont remis dans le même état. Un détail est reconnu par l'élément porteur le plus proche (premier attribut `data-*`), le texte de son résumé et son rang. La position de la colonne des lignes de la revue (`.studio-revue-corps`) est gardée aussi.
  - Une vue qui met à jour une partie de son contenu sur place appelle `contenuPerime()`, pour que le dessin suivant remplace ce contenu même si son texte n'a pas changé. C'est le cas de l'aperçu d'un écran ou d'une proposition, des vues métier lues après une sélection, de la conversation et de son horloge, du mode de l'assistant, du dépli d'une exigence et du choix d'un persona.
- **Vues du groupe « Modèle » sans relecture inutile.** La page ne relit `GET /api/modele` que si l'empreinte de l'espace, la cible ou le brouillon ont changé. Un événement qui ne touche pas le modèle (proposition, conversation) relit alors seulement `/api/projet`, `/api/propositions` et `/api/conversation`.
- **Tests :**
  - `tests/studio-echelle.test.js` :
    - le test du redessin poussé exige désormais que le détail déplié le reste (`detailsOuvertApres`) ;
    - un nouveau test « dessin par zone », sur `gestion-salles`, vue « Objets gérés » : une proposition arrive ; le contenu et la barre restent les mêmes nœuds, seul le menu est remplacé, avec un compteur à 1 ; ni `/api/modele` ni `/api/modele/index` ne sont relus ; la page n'a aucune erreur ;
    - `ETAPE` vaut 3. Aucune cible ne bloque dès l'étape 3.
  - `tests/studio-interface.test.js` : le test de la page devient « client en modules ES servis par une liste fermée ». Il vérifie :
    - la balise du module ;
    - `wf.js` chargé avant le client ;
    - une annonce `modulepreload` par module ;
    - chaque fichier servi avec un type JavaScript ;
    - que `interface.js` est un module ;
    - un 404 pour `/studio.js`, `/client/inconnu.js`, `/client/../serveur.js`, `/serveur.js` et `/client/studio.css` ;
    - que le dossier du client contient exactement `MODULES_CLIENT`.

    Le test des icônes lit tous les modules du client.
- **Sortie :**
  - `npm test` : 3 189 tests, 3 186 réussis, 3 ignorés, soit un test de plus qu'à l'étape 2.
  - Job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : 285 tests sur 285, puis `studio-echelle` seul, 7 sur 7 (signature du DOM identique).
  - `npm run valider` et `npm run scenarios` sur les six projets : valides, avec 22, 45, 35, 11, 126 et 19 scénarios réussis.
  - `studio-cdn` : le test du CDN simulé passe (fichier conforme chargé, fichier altéré refusé).

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé :
- « avant » : banc de l'étape 2 (et de l'étape 1 pour les revues exportées, que l'étape 2 n'a pas remesurées) ;
- « après » : deux passages du banc seul, rejoué en local.

| Mesure | Avant | Après | Cible (bloque dès) |
|---|---|---|---|
| Entrée : Objets, Cycles, Écrans, Droits | 170, 333, 92, 125 ms | 202-236, 264-315, 48-53, 63-65 ms | ≤ 150 ms (4 ; Droits 5) |
| Nœuds : Objets, Cycles, Écrans, Droits | 5 373 / 4 772 / 1 268 / 3 524 | 5 397 / 4 796 / 1 292 / 3 548 | ≤ 1 300 (4 ; Droits 5) |
| Hauteur en écrans : Objets, Cycles, Droits, Écrans | 41,7 / 33,6 / 22,6 / 6,8 | 41,7 / 33,6 / 22,6 / 6,8 | ≤ 3 (4 ; Droits 5) |
| Redessin poussé (`acces/domain.json`) | 593 ms ; 457 031 octets relus | 591-621 ms ; 457 031 octets relus | ≤ 500 ms ; ≤ 30 Ko (4) |
| Redessin poussé : défilement ; détail déplié | 20 000 → 20 000 px ; perdu | 20 000 → 20 000 px ; gardé | — |
| Événement qui ne touche pas la vue (proposition reçue, « Objets gérés ») | page entière redessinée ; `/api/modele` relu | menu seul remplacé ; ni `/api/modele` ni l'index relus | — |
| Revue exportée, renommage de `FicheAgent` ; deux lignes | 14,5-15,3 s ; 10,1-10,5 s | 6,8-6,9 s ; 3,5-3,6 s | ≤ 3 s ; ≤ 1 s (6) |
| `GET /api/projet` ; index ; fiche la plus lourde ; droits du plus gros module ; aperçu hors cache | 4 305 octets, 18-20 ms ; 23 119 ; 19 923 ; 21 396 ; 22-23 ms | 4 305 octets, 20 ms ; 23 119 ; 19 923 ; 21 396 ; 23 ms | ≤ 5 Ko, ≤ 30 ms ; ≤ 24 ; ≤ 22 ; ≤ 22 Ko ; ≤ 120 ms (2) |
| Défilement horizontal à 1360 et à 390 px ; erreurs de la page | aucun ; 0 | aucun ; 0 | bloquant (1) |

**Écarts de réalisation**
1. **Deux modules pour l'API et le flux.** La section 6 prévoit « un module pour l'appel à l'API et le flux ». L'appel (`api.js`, 20 lignes) est importé par presque toutes les vues, alors que le flux (`flux.js`) dépend du dessin. Les réunir aurait fait dépendre chaque vue du dessin. Trois modules s'ajoutent aussi à la liste de la section 6, qui n'en parle pas :
   - `commun.js` (petits gabarits partagés) ;
   - `dessin.js` (chargement et dessin) ;
   - `actions.js` (boutons).

   Les vues métier d'une proposition (`vues-metier.js`) sont séparées de la revue (`vue-revue.js`), qui garde la sélection et l'aperçu. La recherche du cadre vient à l'étape 4.
2. **Le point d'entrée garde le nom `studio.js`**, sous `src/studio/client/`. L'ancien `src/studio/studio.js` est retiré, et son adresse `/studio.js` aussi.
3. **Une annonce `modulepreload` par module.** Sans annonce, le navigateur découvre les modules par vagues d'`import`, ce qui allonge le premier chargement. Les 25 balises `<link>` de l'en-tête comptent dans les nœuds mesurés (`document.querySelectorAll('*')`), d'où 24 nœuds de plus sur chaque vue : 25 annonces et un script, contre deux scripts avant. La signature du DOM ne lit que le corps de la page et ne change pas.
4. **Relecture décidée par l'empreinte, pas encore par `fichiers`.** Le dessin par zone ne relit `GET /api/modele` que si l'empreinte de l'espace a changé. Un événement qui change le modèle relit encore tout le document (457 Ko au redessin poussé). Décider fichier par fichier, ou par l'empreinte de la fiche ouverte, suppose la liste et la fiche de l'étape 4. La cible du redessin (≤ 30 Ko, ≤ 500 ms) bloque à l'étape 4, comme prévu.
5. **Détails dépliés gardés au redessin** sur la même adresse. Le relevé de l'étape 1 le laissait à « l'étape 3 pourra ». Le test l'exige désormais. La phrase de `studio.md`:413 ne devra donc plus dire qu'ils sont perdus à l'étape 9 (voir la note de l'étape 1).
6. **Temps d'entrée.** Ils varient d'un passage à l'autre, comme aux étapes 1 et 2. « Objets gérés » mesure 202-236 ms contre 170 à l'étape 2, pour le même contenu. La page qui entre dans une vue la dessine entièrement, comme avant ; Écrans et Droits gagnent, sans doute parce qu'un redessin qui suit l'entrée ne remplace plus la barre ni le menu (la mesure court jusqu'à la dernière mutation hors des aperçus). La cible (≤ 150 ms) bloque à l'étape 4, avec la liste et la fiche.
7. **Revues exportées plus rapides** (6,8 s et 3,5 s, contre 14,5 s et 10,1 s à l'étape 1). Le gain vient de l'aperçu partagé de l'étape 2, pas du découpage : l'étape 2 n'avait pas remesuré ces revues. Les cibles (3 s et 1 s) bloquent à l'étape 6.
8. **CDN réel non joué en local.** Le mandataire de la session refuse jsdelivr (`net::ERR_TUNNEL_CONNECTION_FAILED`). Le test du CDN réel ne s'est donc joué qu'en intégration continue. En local, le test du CDN simulé (étiquette de wf, puis fichier altéré) passe. Les modules du client viennent toujours du studio, en mode CDN comme en mode copie locale.
9. **Rien n'a été corrigé au passage.** La constante `VERDICTS` de `vue-besoin.js`, déjà inutilisée dans l'ancien fichier, est gardée telle quelle : l'étape devait rester une réorganisation pure.

**Reste pour l'étape 4** :
- le groupe « Modèle » en liste et fiche : Objets, Cycles, Écrans et Automatismes, en vues `vue-*.js` lisant l'index et `GET /api/modele/element` ;
- les adresses par élément (`adresseDe` et `elementDeLAdresse` sont déjà chargés), les liens entre vues ;
- la recherche dans le cadre (`cadre.js`) et les filtres ;
- les anomalies filtrées et liées ;
- la vue d'ensemble bornée ;
- le retrait de `GET /api/modele` ;
- la relecture décidée par les `fichiers` du flux et l'empreinte de la fiche ouverte, qui tiendra la cible du redessin ;
- la réécriture des appels à `GET /api/modele` de `studio-modele` et de `primitives-outillage`, et de la mesure « atteindre » sur la liste groupée ;
- `ETAPE` à 4, et la signature du DOM régénérée pour les vues qui changent.

### Étapes 1 à 3 : corrections après relecture (9 décembre 2026)

La relecture des étapes 1 à 3 a relevé dix-sept remarques. Chacune est corrigée, avec un test rouge avant et vert après pour les défauts de code, ou écartée avec sa preuve ci-dessous. Les lignes des notes précédentes ne changent pas, sauf les intertitres des étapes 2 et 3, passés au même niveau que celui de l'étape 1.

**Fait** :

- **Boutons de transition rattachés à leur cycle** (`src/utilisations.js`) : le cycle d'un bouton se cherche dans tout le module, pas seulement dans la fonctionnalité de l'écran ; on préfère le cycle de la fonctionnalité de l'écran, puis celui qui porte sur l'entité de l'écran, puis le seul candidat. Boutons rattachés : `gestion-salles` 6 sur 6 (4 avant), `suivi-achats` 12 sur 12 (9), `conges` 6 sur 6 (2), `epreuve-primitives` 2 sur 2 (1), `guichet-epreuve` 210 sur 210, `epreuve-cloisonnement` 8 sur 8.
- **Fiche d'une règle** : « Utilisé par » ne dépend plus de la fonctionnalité de l'adresse ; la fiche est la même avec ou sans elle.
- **Empreinte de la fiche** : `empreinte` porte sur ce que la fiche montre (libellés, relations entrantes, accès, « où est utilisé ») et sert d'`ETag` (réponse 304 sur `If-None-Match`) ; `empreinteElement` garde l'empreinte du seul contenu de l'élément.
- **Modèles abîmés** : un attribut, une entité, un rôle, un rôle applicatif, un paramètre ou un écran à `null`, une cible de relation qui n'est pas un texte, une fonctionnalité sans `feature.json` ou un module sans `module.json` n'empêchent plus d'ouvrir les autres éléments ; chaque élément listé par l'index s'ouvre (fiche marquée `incomplet` quand son fichier principal manque). `resumerProjet` (`src/assistant/outils.js`), `cibleDe` (`src/references.js`), `separer` (`src/lieux.js`) et la fiche d'entité de `src/studio/vues.js` tolèrent ces valeurs : `/api/projet` ne répond plus 500.
- **Entités du catalogue** : celles qu'une relation locale vise se trouvent par la recherche, avec leur adresse.
- **Aperçu après une écriture** : la vérification du projet est partagée entre l'analyse et l'aperçu (`src/studio/verification.js`, par empreinte de l'espace et du catalogue), et la description d'un persona n'est calculée que pour celui qui est choisi ; la visibilité des écrans pour les autres vient des fonctionnalités de leur session. Le contexte de l'aperçu change aussi quand le catalogue ou une partie à implémenter change (`empreinteDossier` et `empreinteImplementations`, `src/empreintes.js`).
- **Banc** : les clics d'« atteindre » sont joués pour de vrai dans Chromium (menu, puis ligne) et valent `null` quand l'élément n'est pas atteint ; les nœuds se comptent sous `body` ; nouvelles mesures : premier aperçu, `/api/projet` et aperçu après une écriture, scénarios joués, tas de la page.
- **Signature du DOM** : chaque ligne garde aussi `href`, `class`, `role`, les `aria-*` et `disabled` ; s'y ajoutent les états chargés (écran choisi, propositions en attente, revue, brouillon ouvert) et un sixième projet, `gestion-salles` muté pour montrer des anomalies.
- **`docs/studio.md`** : la phrase sur les détails dépliés est corrigée (gardés depuis l'étape 3) et la relecture y est résumée.

**Tests** (`tests/studio-fiches.test.js`, `tests/studio-echelle.test.js`) : huit tests sur les cas relevés (boutons de transition des six projets, libellé de transition changé, fiche d'une règle, empreinte de la fiche, mutations, `ETag` et 304, entité du catalogue cherchable, contexte de l'aperçu) ; un test des clics d'« atteindre » ; la table des cibles reçoit les nouvelles ; la signature couvre les six projets et les états chargés, sans erreur de page.

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé ; « avant » : relevés de la relecture et des notes précédentes ; « après » : le banc seul, puis sans navigateur entre parenthèses.

| Mesure | Avant | Après | Cible (plafond) |
|---|---|---|---|
| Premier aperçu après une écriture | 236 à 354 ms | 110 ms (80) ; 145 ms sans `/api/projet` avant | 120 ms (360) |
| `/api/projet` après une écriture | 124 à 129 ms | 135 ms (99) | 150 ms (450), motivée |
| Aperçu, état déjà chargé (médiane) | — | 22 ms | 120 ms |
| Scénarios joués (126) | non mesuré | 1 407 ms (1 205) | 1 400 ms (4 200) |
| Besoin | non mesuré | 85 ms | 210 ms (630) |
| Tas de la page | non mesuré | 3,1 Mo | 10 Mo |
| Fiche la plus lourde | 19 923 o | 20 037 o (`rh-socle:Agent`) | — |
| Droits | 21 396 o | 21 482 o | — |
| Nœuds Écrans | 1 268 (avec `head`) | 1 257 (sous `body`) | — |
| Atteindre : clics entité, écran | 1 et 2 (comptés) | 1 et 2 (joués) | — |

Aucune cible bloquante à l'étape 3 n'est dépassée.

**Écarts de réalisation** :

- L'empreinte de la fiche se dédouble (`empreinte` et `empreinteElement`), là où la section 6 n'en prévoyait qu'une : la relecture de la fiche ouverte doit suivre ce qu'elle montre, pas seulement l'élément.
- Les nœuds se comptent sous `body` : les 11 nœuds de `head` comptaient avant l'étape 3 (1 268 → 1 257 sur « Écrans »), sans que la page change.
- La cible de 120 ms de l'aperçu porte sur un état déjà chargé ; l'aperçu après une écriture a sa propre cible (120 ms, bloquante dès l'étape 2). `/api/projet` après une écriture reçoit une cible motivée de 150 ms, absente de la conception : **à soumettre à Ismaël**.
- Plutôt que ne produire que les pages touchées (`pages.js` inchangé), l'aperçu partage la vérification et ne décrit que le persona choisi ; le gain suffit à tenir la cible.
- Le format de la signature s'enrichit et des états s'ajoutent : la nouvelle signature a d'abord été produite par le code d'avant le découpage (commit `c6edfb7`, arbre de travail temporaire) et par le code actuel, octet pour octet identiques, puis régénérée (931 Ko pour six projets, 432 Ko avant).
- La phrase de la note de l'étape 1 sur le détail déplié perdu est dépassée par l'étape 3 (détails gardés).
- Les entités du catalogue sont cherchables avec une adresse ; la liste « Objets gérés » devra les montrer à l'étape 4, et les structures être cherchables à l'étape 5.
- Le test du libellé de transition changé ne vérifie pour l'instant que le rattachement des écrans ; sa partie sur la revue va à l'étape 6.
- `GET /api/modele` répond encore 500 pour une entité ou un rôle à `null` : la route se retire à l'étape 4, la correction n'y est pas faite.
- Les scénarios joués (1 205 à 1 407 ms) tournent autour de la cible de 1 400 ms, sous le plafond de 4 200 ms ; le tas mesuré est celui de la page (3,1 Mo), pas celui du processus serveur, que l'acquis ne vise pas.

### Étape 4 réalisée (9 décembre 2026) : groupe « Modèle » en liste et fiche

Décisions 2, 3 et 4, sections 5 et 6. Les vues « Objets gérés », « Cycles de vie », « Écrans » et « Automatismes » passent en liste et fiche ; « Droits » reçoit sa colonne et ses fiches, sa matrice transverse restant à l'étape 5. `GET /api/modele` est retiré.

- **Colonne d'objet** (`colonneObjets` de `src/studio/client/modele.js`, composant « Liste groupée ») :
  - un `wf-accordion` par module, titré par son libellé, avec son nombre ; le groupe de l'élément ouvert, ou le seul groupe, est ouvert d'office ; le studio se souvient des groupes que l'analyste ouvre ou ferme (`etat.groupesOuverts`) ;
  - des sous-titres par fonctionnalité pour les écrans, les cycles et les automatismes ;
  - chaque ligne est un lien vers l'adresse de l'élément (`a[data-ligne-objet]`), la ligne ouverte porte `aria-current="page"` ;
  - « Objets gérés » ajoute un groupe par module du catalogue pour les entités qu'une relation du projet vise (`rh-socle (catalogue)`), en lecture ; l'index les porte à part (`entitesCatalogue`, `entitesDuCatalogue` de `src/studio/index-modele.js`), hors des compteurs et de l'aller-retour des éléments ;
  - un filtre par colonne (`wf-input` de recherche) qui agit dans le navigateur, sans accents ni casse, cache les lignes, sous-titres et groupes sans correspondance, ouvre ceux qui en ont et annonce le nombre trouvé (`aria-live`).
- **Fiche dans un détail collant.** La colonne et le détail sont collés sous la barre du haut et défilent chacun dans leur cadre ; la page ne défile plus. Sous 900 px, ils s'empilent (colonne de 55 % de la hauteur au plus) et choisir une ligne amène la fiche. Les fiches sont lues par `GET /api/modele/element` avant le dessin, relues par leur `ETag` (304 si elles n'ont pas changé ; `appelerFiche` d'`api.js`), et soixante sont gardées en mémoire. Sans élément choisi, le détail montre le **résumé du module** (ses comptes, chacun lien vers sa vue, et la liste de ses éléments).
  - Entité (`vue-objets.js`) : attributs (la ligne d'un membre visé par `?membre=` est sélectionnée), relations liées à leur cible, « Ce qui la valide », relations entrantes, cycle de vie, accès par rôle, cloisonnement et « Utilisé par » (groupé par sorte, replié au-delà de dix lignes) ; une entité du catalogue a sa fiche en lecture, sans bouton « Proposer ».
  - Cycle de vie (`vue-cycles.js`) : diagramme, légende et transitions ; l'adresse d'une transition ouvre son cycle avec sa ligne sélectionnée.
  - Écran (`vue-ecrans.js`) : l'aperçu « Ce que verra l'utilisateur », avec son persona, et « Utilisé par ».
  - Automatisme (`vue-automatismes.js`) : la phrase et le détail technique ; le résumé du module dit aussi les réactions aux événements (la fiche de module les porte désormais, `automatismesDuModule` de `src/studio/fiches.js`).
  - Paramètre (`vue-parametres.js`, nouveau) : libellé, type, bornes, défaut, rôles qui le modifient, « Utilisé par ».
  - Droits (`vue-droits.js`) : la colonne a un groupe « Application » (les rôles applicatifs) puis un groupe par module ; un rôle de module, un rôle applicatif (avec ses rôles inclus liés) ou la matrice d'un module s'ouvrent dans le détail.
- **Adresses** de toutes les sortes (`src/studio/adresses.js`), rôles applicatifs sous `@application` ; une adresse de module dit sa vue (`#/modele/<vue>/<module>`). Le fil d'Ariane nomme l'élément ouvert. Une adresse qui ne désigne plus rien (élément renommé ou retiré) montre « Élément introuvable » et renvoie à la recherche.
- **Liens entre vues** : toute mention d'un élément dans une fiche est un lien (relations, cycle d'une entité, accès, « Utilisé par », rôles inclus, résumé du module), comme les lignes des anomalies et les cellules de « Qui fait quoi ».
- **Recherche** (`recherche.js`, nouveau ; composant « Recherche ») : un `wf-input` de recherche dans la barre du haut (`aria-keyshortcuts="/"`, `aria-controls`, `aria-expanded`), la touche « / » y mène ; les résultats de `GET /api/modele/recherche` (attente de 120 ms après la dernière frappe) s'ouvrent dans un panneau groupé par sorte, attaché au corps de la page hors des zones dessinées, avec leur nombre annoncé ; les flèches les parcourent, Entrée ouvre le plus proche (libellé ou nom exact, sinon le premier), Échap ferme, un clic au dehors aussi ; ouvrir un résultat vide le champ et met le focus sur le titre de la fiche.
- **Anomalies filtrées et liées** (`vue-anomalies.js`) : trois sélecteurs (gravité, module, fonctionnalité) écrits dans l'adresse (`#/anomalies?gravite=erreur&module=…`), lus par `GET /api/anomalies` ; le nombre affiché, « Retirer les filtres » ; chaque ligne mène à l'élément visé quand son lieu le désigne.
- **Vue d'ensemble bornée** (`vue-accueil.js`) : chaque tuile (objets, cycles, droits) nomme trois éléments, liés, puis « et N autres » ; « Qui fait quoi » est replié par module quand il y en a plusieurs (le premier ouvert).
- **Dessin** (`dessin.js`) : la table des fiches par vue (`fichesDeLaRoute`) ; la signature du contenu tient compte des empreintes des fiches, des anomalies et de l'index ; la position de la colonne est gardée d'un élément à l'autre de la même vue et au redessin, celle du détail sur la même adresse ; la ligne active est amenée dans sa colonne.
- **Retrait de `GET /api/modele`** (route et `vuesDuModele` de `serveur.js`) : 404.
- **Système de design** : composants `Recherche` et `ListeGroupee` (`docs/design/systeme-atelier/components/`, README et page de démonstration), lignes du tableau « Composants » du README.
- **Client** : 26 modules (`recherche`, `vue-parametres`, `vue-structures` s'ajoutent à `MODULES_CLIENT`) ; `etat.modele` disparaît au profit de `etat.fiches`, `etat.filtres`, `etat.groupesOuverts`, `etat.recherche` et `etat.anomalies`.
- **Tests** :
  - `tests/studio-modele.test.js` : test de l'API réécrit (`/api/modele` en 404, index et fiches avant et après un brouillon) ; test du navigateur réécrit pour la liste et la fiche (colonne, groupe du module ouvert, groupe du catalogue replié, résumé du module, fiche et focus, hiérarchie des titres, membre sélectionné, cycle et transition, écran et aperçu, droits, adresse introuvable) ; nouveau test « recherche dans la barre du haut, anomalies filtrées et liées, vue d'ensemble bornée ».
  - `tests/primitives-outillage.test.js` : test de l'API (phrase de la fiche d'un automatisme, automatismes et réactions de la fiche de module, `/api/modele` en 404) et test du navigateur (lignes de la colonne, résumé du module, détail technique) réécrits.
  - `tests/studio-fiches.test.js` : le test des entités du catalogue vérifie aussi `entitesCatalogue` de l'index.
  - `tests/studio-echelle.test.js` : `ETAPE` vaut 4 et le test vérifie quelles cibles sont actives ; `api.modele.status` vaut 404 ; « atteindre » sur `guichet-epreuve` : aucun défilement de page, trois clics au plus, deux actions par la recherche ; sur `gestion-salles`, deux clics et deux actions ; le redessin poussé se mesure sur `#/modele/objets/acces` et garde la position de la colonne (600 px) ; le détail déplié d'une fiche d'automatisme de `conges` est gardé ; le test « dessin par zone » ouvre la fiche de `Reservation` et vérifie que ni la fiche ni l'index ne sont relus.
  - `tests/studio-echelle/banc.js` : « atteindre » rejoue les gestes sur la liste groupée (menu, groupe s'il est replié, ligne) et par la recherche (saisie du libellé, clic sur le résultat de la bonne sorte), chacun vérifié par l'adresse atteinte ; le redessin mesure aussi la position de la colonne. Signatures du DOM régénérées (six fichiers).
  - `studio-pages`, `studio-interface`, `studio-revue`, `edition-cloisonnement` et `assistant-capacites` sont inchangés et passent.
- **Sortie** :
  - `npm test` : 3 199 tests, 3 196 réussis, 3 ignorés, aucun échec.
  - Job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : `studio`, `studio-pages`, `studio-modele`, `studio-revue`, `studio-interface`, `primitives-outillage` et `assistant-capacites`, 286 tests sur 286 ; puis `studio-echelle` seul avec `DEFAR_MESURES`, 8 sur 8.
  - `npm run valider` et `npm run scenarios` sur les six projets : valides, avec 22, 45, 35, 11, 126 et 19 scénarios réussis.

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé ; « avant » : banc de la relecture des étapes 1 à 3 ; « après » : trois passages du banc seul.

| Mesure | Avant | Après | Cible (bloque dès) |
|---|---|---|---|
| Entrée : Objets, Cycles, Écrans | 208, 298, 43 ms | 123-144, 32-35, 34-49 ms | ≤ 150 ms (4) |
| Nœuds : Objets, Cycles, Écrans | 5 362 / 4 761 / 1 257 | 427 / 343 / 421 | ≤ 1 300 (4) |
| Hauteur en écrans : Objets, Cycles, Écrans, Vue d'ensemble | 41,7 / 33,6 / 6,8 / 4,4 | 1 / 1 / 1 / 2 | ≤ 3 (4) |
| Atteindre la 45e entité : clics ; défilement ; recherche | 1 ; 36 466 px ; — | 3 ; 0 px ; 2 actions | ≤ 3 ; 0 ; 2 (4) |
| Atteindre le 68e écran : clics ; défilement ; recherche | 2 ; 5 101 px ; — | 3 ; 0 px ; 2 actions | ≤ 3 ; 0 ; 2 (4) |
| Redessin poussé (`acces/domain.json`) : durée ; octets relus | 551 ms ; 457 031 | 502-535 ms ; 27 791-27 924 | ≤ 500 ms (plafond 1 500) ; ≤ 30 Ko (4) |
| Redessin poussé : position ; détail déplié | page 20 000 → 20 000 px ; gardé | colonne 600 → 600 px ; gardé | — |
| Droits : entrée ; nœuds ; hauteur | 73 ms ; 3 513 ; 22,6 écrans | 193-244 ms ; 3 743 ; 1 écran | ≤ 150 ms ; ≤ 1 300 ; ≤ 3 (5) |
| `GET /api/modele` ; index | 429 Ko ; 23 119 octets | 404 ; 23 252 octets | — ; ≤ 24 000 (2) |
| Tas de la page ; erreurs ; défilement horizontal à 1360 et 390 px | 3,1 Mo ; 0 ; aucun | 2,6 Mo ; 0 ; aucun | ≤ 10 Mo ; 0 ; 0 (1) |

Toutes les cibles qui bloquent dès l'étape 4 tiennent ; le redessin poussé dépasse sa cible de quelques dizaines de millisecondes, sous son plafond (voir l'écart 9).

**Écarts de réalisation**
1. **Droits, entre deux étapes.** La colonne et les fiches de rôle, de rôle applicatif et de matrice sont faites ; sans élément choisi, le détail garde toutes les matrices des modules, comme avant, d'où 3 743 nœuds et une entrée de 193 à 244 ms (contre 73 ms : la colonne s'ajoute à toutes les matrices). La matrice transverse des rôles applicatifs, qui doit remplacer ce détail, vient à l'étape 5, où ces cibles bloquent.
2. **Paramètres sans entrée au menu, Structures en attente.** La fiche d'un paramètre est faite et s'atteint par son adresse, la recherche et les liens ; l'entrée du menu, la colonne des paramètres et la vue « Structures » (ici une page d'attente qui renvoie à la recherche) sont de l'étape 5, qui les nomme.
3. **Pas de « Proposer » sur un paramètre, un rôle applicatif ni une entité du catalogue.** Le serveur n'accepte une proposition ciblée que pour les sortes `entite`, `cycle`, `transition`, `ecran`, `role`, `droits` et `automatisme` (`SORTES` de `src/studio/modele.js`) ; un bouton sur une autre sorte serait refusé à l'envoi. Une entité du catalogue est en lecture.
4. **Entités du catalogue dans la colonne : un champ de plus à l'index.** La note de relecture des étapes 1 à 3 demandait que « Objets gérés » les montre à cette étape. L'index les porte sous `entitesCatalogue`, à part des éléments du projet, présent seulement quand une relation vise le catalogue (133 octets de plus sur `guichet-epreuve`) ; ni les compteurs du menu ni la mesure « atteindre » (rang dans les entités du projet) ne les comptent. Un module du catalogue a un résumé tiré de l'index (`#/modele/objets/rh-socle`), sans fiche serveur.
5. **La fiche de module dit aussi ses automatismes et ses réactions**, pour le résumé de la vue « Automatismes », que la section 6 ne listait pas.
6. **« Atteindre » redéfini sur la liste groupée.** Les clics comptent le menu, le groupe s'il est replié et la ligne (amener la ligne dans la colonne n'est pas un geste de l'analyste et n'est pas compté) ; le défilement est celui de la page ; « par la recherche » compte deux actions, saisir le libellé et cliquer le résultat de la bonne sorte (un écran et une entité peuvent porter le même libellé). Le redessin poussé se mesure sur `#/modele/objets/acces` et vérifie la position de la colonne, la page ne défilant plus.
7. **Panneau de la recherche fait de liens, pas de `wf-list`.** La section 17 (raison 4) compose la recherche de `wf-input` et de `wf-list`. `wf-list` lit le dernier `@` d'une ligne comme séparateur de lien, y compris dans un attribut : une adresse de rôle applicatif (`@application`) y serait coupée ; il ne porte pas non plus les attributs que demandent le parcours au clavier et l'annonce (`data-resultat`, `aria-describedby`). Le panneau reprend donc les liens et les titres de groupe en HTML, au style du système ; aucun composant wf n'est ajouté ni modifié. Il est attaché au corps de la page, hors des zones dessinées, pour qu'un redessin poussé ne l'efface pas.
8. **Fiches lues avant le premier dessin** d'une adresse, pour que la fiche paraisse en une fois (la signature du contenu inclut leurs empreintes) ; un état « en chargement » n'apparaît que si une fiche manque encore.
9. **Redessin poussé : 502 à 535 ms pour une cible de 500.** Les octets relus tombent à 27,9 Ko (au lieu de 457 Ko) : seuls `/api/projet`, l'index et les propositions sont relus, la fiche ouverte non touchée répondant 304. Le reste du temps tient à la revalidation du projet après l'écriture et au premier `GET /api/projet` qui la suit (112 ms) ; le temps reste sous son plafond (1 500 ms), qui seul bloque. Le gagner suppose de ne pas attendre l'analyse pour redessiner, ce qui n'est pas de cette étape.
10. **Vue d'ensemble : plus de nœuds, moins de hauteur.** Les noms liés des tuiles et les groupes repliables de « Qui fait quoi » portent la vue à 685 nœuds (479 avant) pour 2 écrans de haut (4,4 avant) ; aucune cible ne porte sur ses nœuds.

**Reste pour l'étape 5** :
- la maquette, puis la matrice transverse des rôles applicatifs à la place du détail par défaut de « Droits », la matrice d'un module avec « Portée » et « Paramètres », le compteur du menu, et les cibles de « Droits » (≤ 150 ms, ≤ 1 300 nœuds) ;
- l'entrée « Paramètres » du menu et sa colonne, la vue « Structures » (composant « Arbre », structures cherchables), le chemin du cloisonnement sur la fiche d'une entité, « voir en tant que » ;
- la réécriture de la vue Droits de `studio-modele.test.js` et du compteur « Droits » ;
- la proposition ciblée sur un paramètre ou un rôle applicatif, si la conception de l'étape 5 l'ouvre.


### Étape 5 réalisée (9 décembre 2026) : droits par rôle applicatif, paramètres, structures

Décisions 8 (forme 8a) et 12, sections 7 et 10. « Droits » s'ouvre sur la matrice des rôles applicatifs ; « Paramètres » et « Structures » entrent au menu quand le modèle s'en sert ; la fiche d'une entité cloisonnée montre son chemin ; « Vu par » devient « voir en tant que ».

- **Maquette d'abord** (section 7, « Nœuds de la matrice transverse ») : le balisage prévu, posé dans le détail de la vue « Droits » du studio réel sur `guichet-epreuve` (Chromium 1360 × 900), avant toute réalisation. Page de départ (fiche du rôle applicatif `agent`) : 385 nœuds. Le plus gros module déplié (`guichet`, 6 fonctionnalités) : 518 nœuds pour la page, dont 164 pour la matrice ; tout déplié : 1 112 et 758 ; tout replié : 426. Le cadre du détail fait 664 px de large (détail de 744 px), la table 886 à 969 px : elle défile en largeur dans son cadre, la page non ; colonnes de 54 à 108 px, libellés sur plusieurs lignes ; 719 px de haut avec un module déplié. La cible de 1 300 nœuds tient pour « Droits » même tout déplié (l'estimation de la section 7 disait 1 600 à 2 200) : aucune cible à part n'a été demandée.
- **Matrice des rôles applicatifs** (fiche `droitsApplication`, `#/modele/droits` ; `matriceDesRolesApplicatifs` de `src/studio/vues-droits.js`) : `{ colonnes, modules: [{ module, label, catalogue?, roles, fonctionnalites: [{ nom, label, cases: [[rangs des rôles de module]] }] }], sansRoleApplicatif }`. Les modules locaux dans l'ordre de `app.json`, puis les modules du catalogue dont un rôle applicatif réunit des rôles (« Socle RH (catalogue) »). Côté page (`vue-droits.js`) : un bouton par module (`data-action="deplier-matrice"`, `aria-expanded`, chevron), un seul module déplié à la fois (le premier d'office, puis celui que l'analyste choisit, gardé dans l'état de la page ; le focus reste sur son bouton), sa `wf-table` (fonctionnalité, puis une colonne par rôle applicatif ; case « Oui : <rôles de module> » ou « — »), la première colonne collée à gauche pendant le défilement, et un lien vers la matrice du module. Les rôles de module qu'aucun rôle applicatif ne réunit sont nommés sous la matrice. Empreinte de la fiche : les rôles de `app.json` (`contenuElement` de `src/empreintes.js`).
- **Matrice d'un module** : la colonne « Portée » et le badge « réservé à … » restent ; la colonne **« Paramètres »** (`ligne.parametres`, avant et après, avec sa marque) vient quand un rôle du module, avant ou après, a une rubrique `settings`, dans la fiche du module, dans les vues métier d'une proposition (`vues-metier.js`) et dans la revue exportée (`revue.js`). Chaque rôle y est un lien vers sa fiche ; un lien ramène à la matrice des rôles applicatifs.
- **Fiches de rôle.** Rôle applicatif : ses rôles de module, chacun avec sa condition de rattachement et sa portée, et une phrase qui les dit tous (`phrase` de chaque rôle, « Responsable du site Nord : réservé à SITE-NORD ; Demandeur du site Nord : réservé à SITE-NORD et en dessous ; Responsable des moyens d'une structure : sa structure et en dessous »), sans portée résumée ; puis sa colonne de la matrice, par module (fonctionnalité et rôle de module qui l'ouvre, `colonneDuRoleApplicatif` de `fiches.js`). Rôle de module : condition et portée en définitions, accès complets aux objets (accès, opérations, données visibles, attributs masqués, exceptions, tirés des lignes de `vuesDroits`).
- **Compteur du menu** (`comptesModele` d'`interface.js`) : les rôles applicatifs de l'index, ou les rôles de module si le projet n'en déclare aucun (`suivi-achats` 9 → 7, `epreuve-cloisonnement` 9 → 6, `gestion-salles` 3, `guichet-epreuve` 34 → 12) ; la tuile « Rôles » de la vue d'ensemble suit la même règle.
- **Paramètres** : entrée au menu (icône `settings`) dès qu'un module déclare un paramètre, avec leur nombre ; la vue de l'étape 4 ne change pas.
- **Structures** : entrée au menu (icône `building`, sans compteur) quand `vues.structures` de `GET /api/projet` est vrai (`modeleAvecStructures` de `src/studio/structures.js` : capacité `organization` activée, ou un rôle porteur de `for` ou de `scope`). `GET /api/modele/structures` (ETag : empreinte de l'espace et du catalogue, 304) sert l'arbre que le moteur de référence charge du jeu d'essai (`arbreDesStructures`, calculé une fois par contexte d'exécution partagé) : chaque structure avec sa clé, son libellé, son niveau, son parent, sa profondeur, ses structures rattachées, ses personas, les rôles qui lui sont réservés et ceux réservés à un parent « et en dessous », plus les clés de `for` absentes du jeu d'essai et les personas sans rattachement, puis « voir en tant que » de chaque persona ; `{ indisponible }` sans organisation, sans persona ou avec un modèle en erreur. La colonne d'objet est le composant **« Arbre »** (une Liste groupée par racine, chaque ligne en retrait selon sa profondeur, `--profondeur`, avec « sous <parent> » en clair) ; la fiche d'une structure (`#/modele/structures/<clé>`) dit son niveau, son parent, ses structures rattachées, ses rôles réservés et ses personas, avec « voir en tant que » ; sans structure choisie, le résumé (entité de l'organisation, clés inconnues, personas sans rattachement, « voir en tant que » sur tous les personas). Les structures sont **cherchables** (groupe « Structures » de la recherche, avant les fonctionnalités : clé, libellé, niveau).
- **Chemin du cloisonnement** (`cloisonnementDe` de `fiches.js`) : `{ phrase, chemin, etapes: [{ module, entite, label, membre, membreLabel }], organisation, herite?, roles: [{ role, label, acces, portee, parLeParent? }] }`. La fiche de l'entité le montre en phrase, puis pas à pas (« Ligne de matériel › Demande de matériel › Agent › Structure », chaque entité en lien, la relation suivie en clair), puis la portée de chaque rôle qui y accède ; une ligne cloisonnée d'office (enfant d'une composition) prend les rôles de son parent, marqués « par son parent ».
- **« Voir en tant que »** (`personneDuJeuDEssai` de `structures.js`, panneau `client/personne.js`, nouveau module du client) : la personne choisie, sa structure de rattachement (lien), ses rôles groupés par rôle applicatif, chacun avec sa condition (remplie, ou « écarté » si `for` l'écarte) et, pour un rôle à portée, les structures qu'elle couvre pour elle (`ensembleDuRole` du moteur : clés et libellés, six montrées puis « et N autres », ou « toutes les structures »). Il est servi avec l'aperçu d'un écran du modèle et l'aperçu d'une proposition (`personne`, seulement quand le projet a une organisation), et dans la vue « Structures ». Le sélecteur « Vu par » nomme la structure de chaque persona, les range dans l'ordre de l'arbre (le persona montré d'office ne change pas) et reçoit, au-delà de six personas, un champ « Chercher une personne » qui masque les options sans correspondance (nombre annoncé). Aucun rattachement n'est simulé.
- **Système de design** : composant `Arbre` (README et page de démonstration), ligne du tableau « Composants ».
- **Client** : 27 modules (`personne` s'ajoute à `MODULES_CLIENT`) ; `etat.matriceDepliee`, `etat.structures` et `etat.personneChoisie` ; la page lit `GET /api/modele/structures` sur la vue « Structures » seulement, relu quand l'empreinte change.
- **Tests** :
  - `tests/studio-droits.test.js` (nouveau, ajouté au job « Studio dans un navigateur ») : matrice des rôles applicatifs de `guichet-epreuve` et de `suivi-achats` ; matrice d'un module de `gestion-salles` sans « Portée » ni « Paramètres », colonne « Paramètres » de `conges`, les deux sur `epreuve-cloisonnement` ; fiche du rôle applicatif `responsable-site` ; chemin du cloisonnement (relation, chemin, ligne d'office) ; compteur « Droits » de trois projets ; arbre, rôles réservés et hérités, « voir en tant que » de Léa, Paul (rôle écarté) et Nora (toutes les structures) ; variante en mémoire de `guichet-epreuve` (copie faite par le test : organisation activée, `rh-socle` ^1.5, `acces:securite` réservé au Site Nord et en dessous) ; route des structures (ETag, 304, indisponible sans organisation), recherche des structures, personne de l'aperçu ; dans Chromium : un module déplié à la fois au clavier sur `guichet-epreuve` (focus gardé, cadre défilant nommé, ≤ 1 300 nœuds), `suivi-achats` et la fiche de `chef-service`, entrée « Paramètres » et colonne de `conges`, vue « Structures », fiche de structure, « voir en tant que », chemin et recherche sur `epreuve-cloisonnement`, et la variante organisée de `guichet-epreuve`.
  - `tests/studio-modele.test.js` : la partie Droits du parcours est réécrite (matrice des rôles applicatifs, un module déplié, en-têtes, titres, lien vers la matrice du module et ses trois cartes d'accès sans « Portée » ni « Paramètres ») ; la matrice du module rejoint les adresses vérifiées au téléphone.
  - `tests/studio-interface.test.js` : `comptesModele` compte aussi les paramètres ; nouveau test du compteur « Droits » par rôles applicatifs et des entrées « Paramètres » et « Structures ».
  - `tests/studio-echelle.test.js` : `ETAPE` vaut 5 et le test vérifie que les cibles de « Droits » sont actives à l'étape 5 et ne l'étaient pas à l'étape 4. Signatures du DOM régénérées (six fichiers).
  - `studio-pages`, `studio-revue`, `edition-cloisonnement` et `assistant-capacites` sont inchangés et passent.
- **Sortie** :
  - `npm test` : 3 215 tests, 3 212 réussis, 3 ignorés, aucun échec.
  - Job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : `studio`, `studio-pages`, `studio-modele`, `studio-revue`, `studio-interface`, `studio-droits`, `primitives-outillage` et `assistant-capacites`, 302 tests sur 302 ; puis `studio-echelle` seul avec `DEFAR_MESURES`, 8 sur 8, trois fois.
  - `npm run valider` et `npm run scenarios` sur les six projets : valides, avec 22, 45, 35, 11, 126 et 19 scénarios réussis.

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé ; « avant » : banc de l'étape 4 ; « après » : trois passages du banc seul.

| Mesure | Avant (étape 4) | Après | Cible (bloque dès) |
|---|---|---|---|
| Droits : entrée | 193-244 ms | 72-81 ms | ≤ 150 ms, plafond 450 (5) |
| Droits : nœuds du corps | 3 743 | 506 | ≤ 1 300 (5) |
| Droits : hauteur | 1 écran | 1 écran | ≤ 3 (5) |
| Droits : défilement horizontal à 1360 et 390 px | aucun | aucun | 0 (1) |
| Compteur « Droits » du menu | 34 rôles de module | 12 rôles applicatifs | — |
| Entrée : Objets, Cycles, Écrans | 123-144, 32-35, 34-49 ms | 127-134, 30-39, 35-44 ms | ≤ 150 ms (4) |
| Nœuds : Objets, Cycles, Écrans ; vue d'ensemble | 427 / 343 / 421 ; 685 | 427 / 343 / 421 ; 685 | ≤ 1 300 (4) ; — |
| Index ; fiche la plus lourde ; droits d'un module | 23 252 ; 20 037 ; 21 482 octets | 23 252 ; 20 037 ; 21 482 octets | ≤ 24 000 ; ≤ 22 000 ; ≤ 22 000 (2) |
| Matrice des rôles applicatifs (fiche `droitsApplication`) | — | 7 764 octets | — |
| Redessin poussé : durée ; octets relus | 502-535 ms ; 27 791-27 924 | 577-626 ms ; 27 924 | ≤ 500 ms (plafond 1 500) ; ≤ 30 Ko (4) |
| Tas de la page ; erreurs | 2,6 Mo ; 0 | 2,5 Mo ; 0 | ≤ 10 Mo ; 0 (1) |

Toutes les cibles qui bloquent dès l'étape 5 tiennent, celles de « Droits » comprises ; le redessin poussé reste au-delà de sa cible, sous son plafond (écart 12). Les cibles de la revue (étape 6) restent consignées sans bloquer.

**Écarts de réalisation**
1. **Une table par module déplié, et non une table à un `tbody` par module.** La maquette posait une seule table, chaque module dans son `tbody` avec une ligne d'en-tête. La réalisation garde `wf-table` (une par module, seul le module déplié en a une) et des boutons `aria-expanded` pour les modules ; les colonnes ne s'alignent pas d'un module à l'autre, sans gêne puisqu'un seul est ouvert. Les en-têtes de colonne sont du texte (`wf-table` n'y porte pas de lien) : les rôles applicatifs s'ouvrent depuis la colonne d'objet. Le défilement en largeur et son nom viennent du cadre de `wf-table` (`nommerReperes` de `cadre.js`), comme les autres tableaux du studio. Aucun composant wf n'est ajouté ni modifié.
2. **Modules du catalogue dans la matrice.** Un rôle applicatif qui réunit des rôles d'un module du catalogue (`rh-socle:lecteur`) ouvre ses fonctionnalités : le module figure après les modules locaux, marqué « (catalogue) », en lecture, sans matrice de module.
3. **Projet sans rôle applicatif** : « Droits » s'ouvre sur la matrice de son premier module (aucun des six projets n'est dans ce cas ; tous déclarent des rôles applicatifs).
4. **Le module déplié n'est pas dans l'adresse.** Il est gardé dans l'état de la page le temps de la session ; l'adresse `#/modele/droits` reste celle de la matrice.
5. **`vues.structures` n'est servi que s'il est vrai**, pour que la réponse de `GET /api/projet` d'un projet sans organisation ne change pas (`assistant-capacites` compare `vues` en entier et reste inchangé).
6. **« Voir en tant que » : une recherche posée sur le sélecteur.** La section 10 dit « une recherche sur les personas, groupés par structure ». `wf-select` n'a ni recherche ni groupes d'options : un champ de recherche (au-delà de six personas) masque les options sans correspondance, et le groupement se lit dans l'ordre de l'arbre et le libellé (« Zoé Masson, … · Site Sud »). Le sélecteur garde ses attributs (`data-persona`, `data-persona-modele`) : `studio-pages` passe sans changement.
7. **Deux racines sur la variante organisée de `guichet-epreuve`.** Les structures d'essai de `rh-socle` (racine « DG ») restent chargées à côté de celles du guichet (racine « DGE »), comme le dit `trial.json` ; l'arbre les montre en deux groupes, sans rien inventer.
8. **« Arbre » sans composant d'arbre.** wf 0.11 n'a pas de `wf-tree` ; l'arbre est une Liste groupée dont les lignes portent leur profondeur (retrait de 14 px par niveau, trait vertical), la profondeur étant répétée en clair dans le détail de la ligne.
9. **La colonne « Paramètres » est aussi dans la revue** (vues métier d'une proposition, revue exportée), puisque la matrice du module y est la même ; elle n'y paraît que si un rôle du module a une rubrique `settings`.
10. **Rôle à `null` dans `roles.json`** : la matrice d'un module ne tombe plus (`a?.label`) ; la fiche d'un rôle, qui lit désormais les lignes de `vuesDroits`, l'exigeait (mutation `roleNull` de `studio-fiches.test.js`).
11. **Pas de proposition ciblée sur un paramètre ou un rôle applicatif.** L'étape 4 la renvoyait ici « si la conception de l'étape 5 l'ouvre » ; elle ne l'ouvre pas (`SORTES` de `src/studio/modele.js` inchangé).
12. **Redessin poussé : 577 à 626 ms pour une cible de 500** (502 à 535 ms à l'étape 4), sous son plafond de 1 500 ms, qui seul bloque. Les octets relus ne changent pas (27,9 Ko) ; l'écart tient à la revalidation et au premier `GET /api/projet` qui suit l'écriture, que le calcul de `vues.structures` (une lecture des rôles de chaque module) allonge un peu, et au bruit de la machine (les scénarios joués varient de 1 443 à 1 652 ms sur les mêmes passages). Ne pas attendre l'analyse pour redessiner reste hors de cette étape.
13. **Signatures du DOM** : les six fichiers sont régénérés (matrice des rôles applicatifs dans « Droits », entrées « Paramètres » et « Structures » du menu là où le modèle s'en sert, structure des personas de « Vu par » sur `epreuve-cloisonnement`, compteur « Droits »).

**Reste pour l'étape 6** (revue) :
- écrans touchés indirectement, groupés par cause et repliés ; correction de l'écran modifié non montré ; `when` et `roles` dans le rendu ; `lireExpression` étendue et reprise par `texteCondition` ; revue exportée par écran ;
- les cibles de la revue qui bloquent dès l'étape 6, aujourd'hui dépassées : revue du renommage de `FicheAgent` dans le studio (6 397 nœuds et 18 282 px pour 1 423 et 4 148), revue exportée (2,6 Mo pour 400 Ko, 6,2 à 6,8 s pour un plafond de 9 000 ms), revue exportée de deux lignes (3,3 à 3,7 s pour un plafond de 3 000 ms).

### Étape 5 : corrections après relecture (9 décembre 2026)

Quinze remarques, toutes traitées : douze corrigées dans le code, avec un cas de `tests/studio-navigation.test.js` (nouveau fichier, joué par le job « Studio dans un navigateur ») rouge sur le code d'avant la correction et vert après ; deux portent sur le banc (R2, R4) et une sur cette note (R5). Seize cas, dont quinze rouges sur l'état d'avant ; le seizième (R11, rangement de « fiche agent ») est une garde, déjà vraie avant : c'est le cas navigateur de R11 qui est rouge avant.

- **R1, titre sous l'en-tête entre 721 et 900 px** : choisir une ligne amène la fiche sous l'en-tête collant (`amenerEnHaut` de `client/commun.js`, qui mesure la hauteur de l'en-tête quand il est collant ; utilisé par `dessin.js` et `vue-ecrans.js`).
- **R2, Paramètres et Structures hors du banc** : les deux vues entrent dans `VUES` (hauteur, débordements à 1360 et à 390 px, signatures du DOM) ; leurs hauteurs bloquent dès l'étape 5, leurs débordements dès l'étape 1, comme les autres. Elles restent hors de la cible des nœuds du groupe « Modèle » (157 et 147 nœuds).
- **R3 et R12, comptes de « Objets gérés »** : première voie de R3. L'en-tête ne compte que les entités du projet et dit le reste à part (« 45 objets gérés · 2 du catalogue en lecture »). Un test compare l'en-tête, le menu et les lignes locales de la colonne.
- **R4, « par la recherche » toujours à 2** : le banc exige que le résultat soit visible dans le panneau et dans la fenêtre au moment du clic. Sinon, le défilement compte pour une action de plus. La mesure reste à 2 sur les deux éléments.
- **R5, fourchette d'« Objets gérés »** : voir le tableau ci-dessous et l'écart 7.
- **R6, « Utilisé par » d'une transition et d'un cycle** :
  - une adresse de transition lit aussi la fiche de la transition (« Transition « Soumettre » : utilisée par ») ;
  - la fiche d'un cycle agrège les écrans de ses transitions (« par bouton de transition « Soumettre », « Annuler », … » ; `pour(element, { transitions: true })` de `src/utilisations.js`).
- **R7, sortes cachées par les attributs** : six résultats au plus par sorte, dans un ordre fixe (`SORTES_RECHERCHE` : objets, écrans, cycles, transitions, rôles applicatifs, rôles, règles, automatismes, paramètres, structures, fonctionnalités, modules, puis attributs et relations), dans la limite globale de 50.
  - Chaque groupe porte son total (`{ sorte, libelle, nombre, montres }`).
  - « et N autres : les voir » relance la recherche restreinte à la sorte (`GET /api/modele/recherche?q=…&sorte=…`, 400 pour une sorte inconnue). « Chercher dans toutes les sortes » revient en arrière.
  - Sur `guichet-epreuve`, « demande » montre maintenant objets, écrans, cycles, rôles, règles, fonctionnalités et attributs. Avant, il ne montrait que 14 objets et 36 attributs.
- **R8, fichier JSON illisible** :
  - Le serveur ouvre l'espace en tolérance (`ouvrirEspace(…, { tolerant: true })` : les fichiers illisibles vont sous `espace.illisibles`, le validateur les lit et rend `json-illisible`). Le message est en français, avec la ligne et la colonne (`messageJsonIllisible`).
  - La fiche d'un élément d'un fichier illisible répond 409 et nomme le fichier. La page l'affiche (« Fiche momentanément illisible », lien vers les anomalies).
  - `afficherErreur` remet à zéro la signature du dernier dessin : un événement suivant redessine toujours.
  - Les empreintes de l'espace et des fichiers comptent le texte des illisibles. La veille du flux ouvre aussi en tolérance.
- **R9, focus perdu au redessin poussé** : avant de remplacer une zone, le dessin note l'élément focalisé par une clé stable (titre de fiche, `href`, `data-action`, texte et rang d'un résumé, champ par le `data-*` de son hôte), puis lui rend le focus sans défilement, ou à défaut au titre de la fiche ; pour le contenu, seulement sur la même adresse.
- **R10, règles sans adresse** :
  - Une fonctionnalité et une règle ont une adresse (`#/modele/regles/<module>/<fonctionnalite>[/<règle>]`) et une vue, « Fonctionnalités et règles » (`client/vue-regles.js`, sans entrée au menu).
  - La fiche d'une règle dit sa fonctionnalité et son objet. Celle d'une fonctionnalité liste ses règles et ses écrans.
  - Toute règle citée devient un lien : « Utilisé par », recherche, « Données visibles » d'un rôle (`filtreRegle`).
  - « (sans vue propre) » disparaît.
- **R11, Entrée et premier résultat affiché** : Entrée ouvre le premier résultat affiché. Le rang tient d'abord au libellé exact, puis au nom exact, au début, puis à l'inclusion. Le groupe qui porte un libellé exact passe en tête.
- **R13, clé technique d'une structure** :
  - « réservé à « Site Nord » et en dessous », avec la clé en info-bulle du badge (`libellesDesStructures` de `src/phrases-cloisonnement.js` : libellés lus dans les données de l'organisation, du catalogue et du projet, et dans `trial.json`).
  - « rattachement : … » pour une personne. Les structures couvertes se disent « portée : sa structure, soit Site Nord ».
- **R14, jargon** :
  - Vue Structures sans organigramme : « Aucun module ne déclare l'organigramme : la vue Structures est vide. », dans une alerte titrée, la colonne disant « Aucune structure ».
  - Sous-titres de Droits sans `app.json` ni `roles.json`.
  - Élément disparu : 404 rendu par le client (« Cet élément n'existe pas dans le modèle actuel »).
  - Cycle situé par sa fonctionnalité dans la recherche.
  - « réalisée par cet élément » et « vérifie cet élément » au lieu de « par dépendance ».
- **R15, matrice au téléphone** : sous 600 px, la première colonne est bornée à 34 % de la largeur, avec césure, et les colonnes de rôle ont 128 px au moins.

Mesures sur `guichet-epreuve`, banc seul dans son étape comme dans le job (avant : une passe sur le code d'avant les corrections ; après : trois passes) :

| Mesure | Avant | Après | Cible (bloque dès l'étape) |
|---|---|---|---|
| Entrée : Objets, Cycles, Écrans, Droits | 131, 36, 50, 69 ms | 119-132, 33-35, 37-38, 65-79 ms | ≤ 150 ms (4 ; Droits 5) |
| Entrée : Paramètres, Structures | non mesurées | 28-43, 74-103 ms | — |
| Nœuds : Objets, Cycles, Écrans, Droits | 427 / 343 / 421 / 506 | identiques | ≤ 1 300 (4 ; 5) |
| Nœuds : Paramètres, Structures | non mesurées | 157 / 147 | — |
| Hauteur ; défilement horizontal à 1360 et à 390 px, Paramètres et Structures | non mesurés | 1 écran ; aucun | ≤ 3 (5) ; 0 (1) |
| Atteindre par la recherche (45e entité, 68e écran) | 2 et 2 actions (constante) | 2 et 2 actions, résultat visible sans défilement | ≤ 2 (4) |
| `GET /api/projet` ; premier après une écriture | 13 ; 106 ms | 16-18 ; 107-130 ms | ≤ 30 (2) ; ≤ 150 ms (2) |
| Aperçu ; premier après une écriture | 16 ; 98 ms | 15-23 ; 87-125 ms | ≤ 120 ms (2) |
| Redessin poussé : durée ; octets relus | 555 ms ; 27 924 | 529-615 ms ; 27 924 | ≤ 500 ms, plafond 1 500 ; ≤ 30 Ko (4) |
| Scénarios joués depuis le studio | 1 556 ms | 1 314-1 778 ms | ≤ 1 400 ms, plafond 4 200 (1) |
| Tas de la page ; erreurs | 2,5 Mo ; 0 | 2,6 Mo ; 0 | ≤ 10 Mo ; 0 (1) |

Rien ne bloque. Le redessin poussé et les scénarios joués restent au-delà de leur cible, sous leur plafond (écart 12 de l'étape 5).

**Écarts de réalisation**
1. **R1 en JavaScript, pas en `scroll-margin-top`.** Entre 721 et 900 px, la barre du haut peut passer sur deux lignes : sa hauteur n'est pas celle du jeton `--atelier-size-header`. `amenerEnHaut` la mesure au moment du clic.
2. **Une vue que la section 5 ne nomme pas** : « Fonctionnalités et règles » (`#/modele/regles`). Elle n'a pas d'entrée au menu : on y vient par les liens, la recherche et l'adresse. Les décisions 2 et 11 voulaient une règle « en lien vers sa fiche », et une fiche sans adresse ne le permettait pas. Le compteur et l'entrée de menu, s'il en faut, sont à soumettre à Ismaël.
3. **Recherche : quota par sorte, et ordre des sortes changé.** Les attributs et relations passent en dernier. La réponse porte `groupes: [{ sorte, libelle, nombre, montres }]` au lieu de la liste des sortes. Les champs homonymes ne sont pas regroupés (seconde voie de R7, non prise).
4. **Un état passager lu par une page.** En écrivant le test de R8, une course est apparue (une fois sur cinq environ) : une page qui lit le projet entre deux écritures rapprochées (fichier tronqué puis réécrit) garde l'état illisible, et la veille, qui n'a vu que l'état d'avant et celui d'après, identiques, ne pousse rien. Deux corrections dans `src/studio/flux.js` :
   - la veille pose sa surveillance avant de lire son état de référence, puis fait une comparaison de rattrapage ;
   - toute lecture du serveur passe par `etatCourant`, qui signale à la veille l'empreinte lue (`veille.vu`). Quand cet état cesse, un événement `projet` part, avec les fichiers changés, même si la référence de la veille n'a pas bougé. La référence reste celle de la veille, et les autres pages sont prévenues comme avant.

   Un cas déterministe le garde (`R8 : un état passager lu par une page…`).
5. **Erreur de chargement dans la console.** Une fiche en 409, comme une fiche en 404, fait écrire au navigateur « Failed to load resource » dans sa console. Le studio n'y ajoute rien. Le banc ne casse aucun fichier, et `page.erreurs` reste à 0.
6. **R13 : « tout le niveau Site » non retenu.** La phrase de portée garde la formulation de `docs/conception-cloisonnement.md` (« Tout son niveau « Site » »), que reprennent la matrice, la comparaison et le bon. Seuls les guillemets imbriqués du panneau de la personne disparaissent (« portée : tout son niveau « Site », soit … »).
7. **R5 : « Objets gérés » à surveiller.** Fourchette des passes de l'étape 5, de sa relecture et des corrections : 119 à 159 ms pour une cible de 150 (plafond de 450). C'est la seule vue du groupe proche de sa cible ; avec le redessin poussé, elle est à regarder quand la section 16 conduira à resserrer les plafonds.
8. **Signatures du DOM** : les six fichiers sont régénérés. Ils gagnent les vues « Paramètres » et « Structures » (une vue absente du menu répond à son adresse), et changent par les comptes d'« Objets gérés », les sous-titres de Droits, les libellés des structures, le panneau de la personne, les liens des règles et le « Utilisé par » des cycles.

**Reste pour l'étape 6** (revue) : en plus de ce que disait la note de l'étape 5, les étiquettes `when` peuvent maintenant mener à la fiche de leur règle (adresse de R10, décision 11). Le regroupement des champs homonymes dans la recherche reste ouvert.

### Étape 6 réalisée (9 décembre 2026) : revue

Décisions 6, 9 et 11, sections 8 et 9. La revue range les écrans touchés en écrans modifiés et écrans touchés indirectement, repliés par cause ; l'écran modifié qu'un persona voit sans page à lui montrer est nommé ; `when` et `roles` sont étiquetés dans le rendu ; la phrase d'une expression ne retombe plus sur du JSON ; la revue exportée montre chaque écran une fois.

- **Phrase d'une expression** (section 9) : `lireExpression` (`src/maquettes/lecture.js`) dit la forme `setting` (« la valeur du paramètre « … » »), qualifie la règle citée par `rule` et ses paramètres, et remplace `JSON.stringify` par la phrase de repli `REPLI_EXPRESSION` (« une condition que le studio ne sait pas encore dire »). `texteCondition` et `texteApprobateur` de `src/studio/vues.js` l'appellent sur le modèle résolu de l'aperçu partagé (`modeleResolu` d'`apercu.js`) : garde d'une transition, condition d'une étape de circuit, approbateurs ; sans modèle résolu, la phrase de repli. `detailTransition`, `diagrammesWorkflows` et `vuesMetier` reçoivent les modèles ; `vuesDe` du serveur devient asynchrone, et la fiche d'un cycle, d'une transition ou d'une règle reçoit le modèle. La fiche d'une règle porte `phrase`, que la vue « Fonctionnalités et règles » montre sous « Ce qu'elle vérifie » (`data-phrase-regle`) ; la vue « Cycles de vie » dit la condition d'une transition.
- **Étiquettes `when` et `roles`** (décision 11, `src/studio/etiquettes.js`) : `lecteurEtiquettes(lire)` donne, pour un nœud d'écran, ses étiquettes (« Réservé à : Chef sécurité, Administrateur », libellés des rôles ; « Affiché sous condition : » et le libellé de la règle, son nom à défaut, la description en info-bulle) et ses conditions (rôles et règle citée, pour la légende). Le sérialiseur des maquettes (`etiqueter` de `src/maquettes/html.js`) pose l'étiquette (`defar-etiquette`) en tête du contenu d'un onglet, d'une étape, d'une colonne ou d'un état, et enveloppe tout autre composant (`defar-conditionne`) ; `wf-statique.js` et `studio.css` savent les dessiner, dans le style du composant `Etiquette` du système de design (mot en `ink-secondary`, sans fond ; ligne ajoutée à son README). Deux chemins les posent : les vues de la revue (`vues-ecrans.js`, option `etiquettes` de `traduireNoeud`, rendus avec leurs `conditions`), et l'aperçu d'un persona (`src/maquettes/ecran.js` et `pages.js`, même option : chaque page a sa `legende` et ses `masques`). Les rendus du studio sont inertes : les liens vers la fiche d'un rôle ou d'une règle sont dans une **légende** sous l'écran (`legendeConditions` de `client/modele.js`), dans les vues métier, l'aperçu d'un écran du groupe « Modèle » et la revue.
- **Composants masqués pour un persona** : `masques: { roles, condition }` de chaque écran rendu. `roles` compte les composants du contenu résolu de l'écran réservés à des rôles que le persona n'a pas (`reservesAAutrui`, sans compter leurs enfants) ; `condition`, les composants dont le `when` est faux à l'aperçu (le composant est retiré, sa règle est dite dans la légende, « fausse ici : composant masqué »). La ligne « 3 composants ne sont pas affichés pour ce persona : 2 réservés à un autre rôle, 1 sous condition » vient de `phraseMasques` d'`interface.js`.
- **Écrans touchés** (décision 9, `src/studio/touches.js`) : `ecransTouchesParCause(avant, apres, { changements, index })` part des changements de la comparaison, les rapporte à l'élément qu'ils touchent (`elementVise` de `src/utilisations.js`, plus l'entité d'un membre modifié), puis aux écrans qui les citent dans l'index « où est utilisé » d'avant et d'après. Un écran dont le fichier change est direct ; un autre est indirect, avec ses causes (`champ`, `objet`, `transition`, `condition` — règle citée, ou second saut —, `role`, `lien`, `autre`), une par élément, la mieux rangée ; il se range dans le groupe de sa première cause. Calculé sur les fichiers, sans exécuter le modèle (181 à 281 ms sur le renommage de `FicheAgent`, 141 ms sur deux lignes). Sur ce renommage : 4 écrans modifiés, 13 « affichent un champ modifié », 13 « affichent un objet modifié ».
- **Aperçu « Ce que verra l'utilisateur »** (`apercuUtilisateur`, nouvelle forme) : `{ personas, persona, personne?, ecrans, nonMontres, indirects, touches, vus, caches, horloge, avertissements }`. `ecrans` : les écrans modifiés que le persona voit, rendus avec `conditions` et `masques` ; `nonMontres` : ceux qu'il voit sans page (raison, autres personas qui le voient) ; `indirects` : un groupe par cause (`texte`, « 13 écrans affichent un champ modifié »), chaque écran avec ses causes, son rendu ou sa raison, et `neMontrePas` quand les composants qui portent l'élément touché sont tous réservés à des rôles qu'il n'a pas. L'aperçu d'un écran du groupe « Modèle » (`apercuEcran`) passe par le même calcul. Côté page (`vue-revue.js`) : bilan (« X voit N écrans touchés sur M : … rendus, … nommés sans page à montrer ; les écrans touchés indirectement se rendent quand on les déplie »), écrans modifiés, écrans nommés, puis un `details` par groupe et un `details` par écran, dont le rendu n'est inséré qu'au dépli ; groupes et écrans dépliés sont gardés dans `etat.indirectsOuverts`, et un recalcul (sélection, persona) les rouvre. L'onglet « Modèle » de la revue est dessiné à son ouverture.
- **Revue exportée par écran** (`revueParEcran` d'`apercu.js`, `sectionApercu` de `revue.js`) : les personas sont choisis pour couvrir les écrans touchés au plus court (le plus d'écrans non encore couverts d'abord) ; chaque écran est rendu une fois, « tel que le voit X (rôles) », « Le voient aussi : … » ; puis les écrans sans page, les indirects par cause (`details.r-groupe`, chaque écran avec ses causes), les écrans qu'aucun persona ne voit, les personas sans écran touché. `POST /api/propositions/:id/revue` accepte `{ personas: [...] }` (dix identifiants au plus, 400 sinon) : leurs écrans paraissent en plus, sous « Vu aussi par … ». La revue d'une proposition offre une case « Montrer aussi ce que voit … dans la page de revue » sous « Vu par » (`etat.personasRevue`).
- **Client** : pas de module nouveau (27) ; `etat.indirectsOuverts` et `etat.personasRevue`, remis à zéro à chaque proposition ; `noterDepli`, `redessinerApercu` et `remplirOngletModele` de `vue-revue.js`.
- **Tests** :
  - `tests/studio-revue-ecrans.test.js` (nouveau, 15 tests, sans navigateur : joué par `npm test`) : `lireExpression` (`setting`, `rule` qualifiée, repli) et `texteCondition`, phrase de la fiche d'une règle ; étiquettes (étape `devisExige`, rôles avec description, règle sans libellé, pastille d'un changement de `roles`, `etiqueter`, composants masqués d'un persona, `reservesAAutrui`) ; écrans touchés du renommage de `FicheAgent` (4 directs, 26 indirects, causes) ; aperçu de ce renommage : les 27 écrans vus par le persona sont tous rendus ou nommés, `niveau-acces-detail` nommé ; revue par écran (chaque écran une fois, moins de 400 Ko, un persona en plus) ; `listeBornee`.
  - `tests/studio-revue.test.js` réécrit pour la nouvelle forme de l'aperçu (chaque écran une fois, persona en plus, 400 sur une demande illisible, page lue à « Écrans modifiés ») ; `tests/studio-interface.test.js` (aide `rendus`, indirects, compte `vus`) ; `tests/studio-pages.test.js` (écran indirect replié, rendu après dépli du groupe puis de l'écran) ; `tests/studio.test.js` (onglet « Modèle » ouvert avant d'y chercher l'écran) ; `tests/studio-modele.test.js` (`refDeLEcran` au lieu d'`ecransTouches`, phrase de repli pour la condition de `vuesEtat` sans modèle).
  - `tests/studio-echelle.test.js` : `ETAPE` vaut 6 ; le test vérifie que les cibles de la revue sont actives à l'étape 6 et ne l'étaient pas à l'étape 5. Signatures du DOM régénérées (six fichiers).
- **Sortie** :
  - `npm test` : 3 246 tests, 3 243 réussis, 3 ignorés, aucun échec.
  - Job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : `studio`, `studio-pages`, `studio-modele`, `studio-revue`, `studio-interface`, `studio-droits`, `studio-navigation`, `primitives-outillage` et `assistant-capacites`, 318 tests sur 318 ; puis `studio-echelle` seul avec `DEFAR_MESURES`, 8 sur 8.
  - `npm run valider` et `npm run scenarios` sur les six projets : valides, avec 22, 45, 35, 11, 126 et 19 scénarios réussis.

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé ; « avant » : banc de l'étape 5 ; « après » : deux passages du banc (script seul, puis `studio-echelle` avec `DEFAR_MESURES`).

| Mesure | Avant (étape 5) | Après | Cible (bloque dès) |
|---|---|---|---|
| Revue du renommage de `FicheAgent` dans le studio : nœuds | 6 397 | 531 | ≤ 1 423 (6) |
| Même revue : hauteur | 18 282 px | 1 703 px | ≤ 4 148 px (6) |
| Revue exportée du renommage : durée | 6,2 à 6,8 s | 737-795 ms | ≤ 3 000 ms, plafond 9 000 (6) |
| Revue exportée du renommage : taille | 2,6 Mo | 162 150 octets | ≤ 400 Ko (6) |
| Revue exportée de deux lignes : durée | 3,3 à 3,7 s | 594-777 ms | ≤ 1 000 ms, plafond 3 000 (6) |
| Entrée : Objets, Cycles, Écrans, Droits | 127-134, 30-39, 35-44, 72-81 ms | 121-142, 33, 39, 80 ms | ≤ 150 ms (4, 5) |
| Aperçu ; premier après une écriture | 15-23 ; 87-125 ms | 17-18 ; 103 ms | ≤ 120 ms (2) |
| Redessin poussé : durée ; octets relus | 529-615 ms ; 27 924 | 531-575 ms ; 27 924 | ≤ 500 ms, plafond 1 500 ; ≤ 30 Ko (4) |
| Scénarios joués depuis le studio | 1 314-1 778 ms | 1 491-1 725 ms | ≤ 1 400 ms, plafond 4 200 (1) |
| Contexte d'une demande ciblée de l'assistant | 154 210 octets | 154 210 octets | ≤ 108 000 (8) |
| Tas de la page ; erreurs | 2,6 Mo ; 0 | 2,6 Mo ; 0 | ≤ 10 Mo ; 0 (1) |

Rien ne bloque. Le redessin poussé et les scénarios joués restent au-delà de leur cible, sous leur plafond.

**Écarts de réalisation**
1. **Les rendus des écrans indirects voyagent avec l'aperçu.** La section 8 dit « Chaque écran se rend à la demande » : le serveur calcule tous les rendus avec l'aperçu (59 Ko de JSON sur le renommage de `FicheAgent`, 939 ms à froid), et la page ne les insère qu'au dépli. Pas de route par écran : un seul appel, et le dépli est immédiat. Si un brouillon entier (étape 7) touche bien plus d'écrans, une route par écran sera à reprendre.
2. **Décompte « réservés à un autre rôle »** : la section 9 le tire de la comparaison entre l'écran du modèle et la page servie ; il est compté sur le contenu résolu de l'écran, avec les rôles de module du persona (`reservesAAutrui`), ce que fait le filtre du méta-modèle. Les filtres de mesure et de calendrier ne sont pas comptés. Le décompte « sous condition » vient, lui, du rendu de la page.
3. **« Ne montre pas l'élément touché »** se juge sur les rôles des composants du chemin, dans le fichier de l'écran, pas sur la page servie : un composant masqué par un `when` faux n'est pas compté.
4. **Raison d'un écran sans page** : deux phrases seulement (formulaire ou assistant sans enregistrement ouvrable ni droit de créer ; sinon, aucune page produite par les maquettes pour ce persona), pas une raison par cas.
5. **Liens dans une légende, pas sur l'étiquette.** Les rendus sont inertes (`fenetreInerte`) : l'étiquette garde le libellé et l'info-bulle, le lien vers la fiche du rôle ou de la règle est dans la légende sous l'écran. La classe est `studio-conditions` (`studio-legende` était prise).
6. **Étiquettes aussi hors de la revue** : l'aperçu d'un écran du groupe « Modèle » et les vues métier reçoivent étiquettes, légende et décompte, comme la revue.
7. **Objet d'un champ modifié** : un membre modifié touche aussi son entité ; un écran qui montre l'entité sans le membre est rangé sous « affichent un objet modifié ». La section 8 range « entité principale ou imbriquée » parmi les causes : c'est cette lecture.
8. **Onglet « Modèle » de la revue dessiné à son ouverture** : la cible de 1 423 nœuds compte la revue « avant dépli », et les vues métier dessinées d'office en faisaient l'essentiel. Le test du parcours ouvre l'onglet avant d'y chercher un écran.
9. **Choix des personas de la revue exportée** : la section ne dit pas lequel montre un écran vu de plusieurs ; on prend la couverture la plus courte, en commençant par le persona qui voit le plus d'écrans non couverts, les autres nommés sous « Le voient aussi ».
10. **`vuesEtat(espace, { modele })`** : le modèle résolu est facultatif ; sans lui, une condition se dit par la phrase de repli (attendu de `studio-modele.test.js` changé en ce sens). Le serveur le passe toujours.
11. **Signatures du DOM** : les six fichiers sont régénérés (bilan, groupes repliés, onglet « Modèle » paresseux, étiquettes et légendes des écrans, phrases de condition).

**Reste pour l'étape 7** (revue d'un brouillon entier, dans le studio et exportée) : reprendre `ecransTouchesParCause`, `apercuUtilisateur` et `revueParEcran` sur la différence entre le projet et la copie de travail, avec les étapes en lecture, les changements hors étapes signalés et les scénarios tenus à l'écart masqués ; mesurer la taille de l'aperçu sur un brouillon qui touche beaucoup d'écrans, et passer au besoin à un rendu par écran (écart 1). Le regroupement des champs homonymes dans la recherche reste ouvert.

### Étape 7 réalisée (9 décembre 2026) : revue d'un brouillon entier

Décision 10, sections 8 et 15. Depuis la page « Brouillon », « Relire le brouillon » ouvre la relecture du brouillon entier, de la forme de la revue d'une proposition ; « Demander une revue » écrit la page exportée ; publier reste le geste qui conclut.

- **Serveur** :
  - `src/studio/revue-brouillon.js` (nouveau), `relectureDuBrouillon(dossier, { fiche, projet, copie, catalogue, masquer })` : `brouillon` (identifiant, nom, ouverture, étape courante, propositions, revues demandées), `etapes` (toutes, avec numéro, proposition, origine, demande, statut, nombre de changements), `changements` (différence finale `comparer(projet, copie)`, chaque changement venu de hors des étapes marqué `horsEtapes`), `horsEtapes` (`{ etape, changements }`, ou `null`) et `controle` (validité de la copie, anomalies introduites et corrigées par rapport au projet, tirées des deux `verificationPartagee`, cache partagé avec l'analyse). Avec `masquer` (page exportée), changements, hors étapes, anomalies et nombre de changements de chaque étape passent par `masquerProposition`.
  - `src/assistant/brouillon.js` : `ecartHorsEtapes` (changements de la copie depuis l'instantané de l'étape courante ; `revenirAEtape` s'en sert désormais pour sa trace), `etatsDeLEtape` (instantanés d'avant et d'après une étape), `noterRevueBrouillon` (rubrique `revues` de la fiche).
  - `src/studio/serveur.js` : `GET /api/brouillon/relecture`, `GET /api/brouillon/vues` (vues métier de la différence finale, trois états gardés), `GET /api/brouillon/apercu?persona=` (huit gardés), `POST /api/brouillon/revue` (corps `{ personas }`, dix au plus) ; 409 sans brouillon ouvert. `GET /api/brouillon` porte `horsEtapes` (résumés). `ecrireRevue` est partagé avec la revue d'une proposition (écriture exclusive, horodatage suivant si le nom est pris).
  - `src/studio/revue.js` : `pageDeRevueBrouillon` et `nomFichierRevueBrouillon` ; `sectionApercu` et `sectionVues` prennent leur sujet (« la proposition », « le brouillon »). Même politique de sécurité, aucun script, aucun composant wf laissé tel quel.
- **Client** : `vue-relecture.js` (nouveau ; 29 modules dans `MODULES_CLIENT`), route `#/brouillon/revue` (page « Relecture du brouillon », fil d'Ariane Brouillon › Relecture, entrée « Brouillon » du menu active). À gauche : contrôle, revue demandée et son téléchargement, étapes en lecture (`ol[data-etapes-lecture]`), alerte des changements hors étapes (`[data-hors-etapes]`), différence finale (badge « hors des étapes »), pied « Revenir au brouillon » et « Publier dans le projet » (désactivé s'il y a des erreurs ; retour à la page « Brouillon », qui dit ce qui a été écrit). À droite : `colonneDetail({ relecture: true })` de `vue-revue.js`, mêmes onglets, persona, écrans indirects par cause et case « Montrer aussi ce que voit … dans la page de revue ». « Demander une revue » de la barre devient `revue-brouillon-demander` sur cette page. La page « Brouillon » gagne le bouton « Relire le brouillon » et l'alerte des changements hors étapes.
- **Tests** :
  - `tests/studio-revue-brouillon.test.js` (nouveau, 6 tests ; les cinq premiers sans navigateur, joués par `npm test`) : la relecture de deux propositions acceptées est `comparer(projet, copie)`, étapes en lecture, vues et aperçu (persona) de la différence finale, rien d'écrit avant la publication, 409 après ; changement fait à la main signalé dans `GET /api/brouillon`, marqué dans la relecture et dit dans la page exportée ; page exportée autonome (nom `brouillon-…html`, politique, aucune balise active ni adresse externe, notée dans la fiche, téléchargée par `/api/revues/`, une seconde demande n'écrase pas la première, 400 sur les personas) ; 409 des quatre routes sans brouillon ; scénarios tenus à l'écart (renommage qui les met à jour et écriture directe dans l'un d'eux) : visibles dans la relecture du studio et dans `relectureDuBrouillon` sans masquage, absents de la page exportée (identifiants, libellés, étapes, pointeurs). Le sixième, dans Chromium : alerte de la page « Brouillon », relecture (étapes, hors étapes, menu, fil d'Ariane, aperçu, onglet « Modèle »), téléchargement de la revue, 390 px sans défilement horizontal, publication depuis la relecture, page vide après, aucune erreur de la page. Ajouté au job « Studio dans un navigateur » (`.github/workflows/ci.yml`).
  - Banc : `ETAPE` vaut 7 ; le test vérifie qu'aucune cible ne bloque dès l'étape 7 et que les cibles actives sont celles de l'étape 6. `mesurerRevueBrouillon` (`banc.js`, appelée par `mesures.js` après les revues exportées) accepte les propositions du banc dans un brouillon, mesure la relecture, les vues, l'aperçu et la page exportée, puis abandonne le brouillon ; mesures `brouillon.*` consignées, sans cible. Les signatures du DOM gagnent l'état « relecture-brouillon » et sont régénérées (six fichiers : bouton « Relire le brouillon » de la page « Brouillon », nouvel état).
- **Sortie** :
  - `npm test` : 3 252 tests, 3 249 réussis, 3 ignorés, aucun échec.
  - Job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : les neuf fichiers du job et `studio-revue-brouillon`, 324 tests sur 324 ; puis `studio-echelle` seul avec `DEFAR_MESURES`, 8 sur 8, aucune cible bloquante.
  - `npm run valider` et `npm run scenarios` sur les six projets : valides, avec 22, 45, 35, 11, 126 et 19 scénarios réussis.

**Mesures**, sur `guichet-epreuve`, Chromium 1360 × 900, wf 0.11.1, moteur simulé ; « avant » : banc de l'étape 6 ; « après » : `studio-echelle` seul avec `DEFAR_MESURES`. Le brouillon mesuré : deux étapes (renommage de `FicheAgent`, deux lignes), 43 changements, 30 écrans touchés.

| Mesure | Avant (étape 6) | Après | Cible (bloque dès) |
|---|---|---|---|
| Relecture du brouillon : `GET /api/brouillon/relecture` | (n'existait pas) | 176 ms ; 14 055 octets | aucune |
| Vues métier du brouillon | (n'existait pas) | 92 ms ; 57 517 octets | aucune |
| Aperçu du brouillon (30 écrans touchés) | (n'existait pas) | 242 ms ; 61 470 octets | aucune |
| Revue exportée du brouillon | (n'existait pas) | 473 ms ; 174 154 octets | aucune (celle d'une proposition : ≤ 3 000 ms, ≤ 400 Ko) |
| Relecture dans le studio, avant dépli (essai à part, une retouche hors étapes en plus, 44 changements) | (n'existait pas) | 873 nœuds ; 5 040 px ; 735 ms | aucune (revue d'une proposition : ≤ 1 423 nœuds, ≤ 4 148 px) |
| Revue du renommage dans le studio : nœuds ; hauteur | 531 ; 1 703 px | 531 ; 1 703 px | ≤ 1 423 ; ≤ 4 148 px (6) |
| Revue exportée du renommage : durée ; taille | 737 ms ; 162 150 | 752 ms ; 162 150 | ≤ 3 000 ms ; ≤ 400 Ko (6) |
| Revue exportée de deux lignes : durée | 777 ms | 640 ms | ≤ 1 000 ms, plafond 3 000 (6) |
| Entrée : Objets, Écrans, Droits, Brouillon | 121, 39, 80, 32 ms | 158, 36, 69, 34 ms | ≤ 150 ms, plafond 450 (4, 5) |
| Aperçu d'un écran | 17 ms | 27 ms | ≤ 120 ms (2) |
| Redessin poussé : durée ; octets relus | 531 ms ; 27 924 | 564 ms ; 27 924 | ≤ 500 ms, plafond 1 500 ; ≤ 30 Ko (4) |
| Scénarios joués depuis le studio | 1 725 ms | 1 299 ms | ≤ 1 400 ms, plafond 4 200 (1) |
| Contexte d'une demande ciblée de l'assistant | 154 210 octets | 154 210 octets | ≤ 108 000 (8) |
| Tas de la page ; erreurs | 2,6 Mo ; 0 | 2,6 Mo ; 0 | ≤ 10 Mo ; 0 (1) |

Rien ne bloque. L'entrée dans « Objets » (158 ms) et le redessin poussé (564 ms) sont au-delà de leur cible, sous leur plafond ; l'étape 7 ne touche ni l'une ni l'autre, et l'écart est du même ordre que d'un passage à l'autre aux étapes précédentes.

**Écarts de réalisation**
1. **Scénarios tenus à l'écart visibles dans le studio, masqués dans la page exportée.** La section 8 dit « Les scénarios tenus à l'écart sont masqués, comme dans `masquerProposition` » ; dans le studio, `masquerProposition` ne sert qu'à la page exportée, et l'analyste voit tout, sur la page « Brouillon » comme dans la revue d'une proposition. La relecture fait de même : masquage dans la page exportée seulement. C'est la lecture la plus fidèle à « comme dans `masquerProposition` » ; un test prouve que, sans masquage, la relecture montrerait le scénario.
2. **Route en plus** : `GET /api/brouillon/relecture` (étapes, différence finale, hors étapes, contrôle), que la section 6 ne liste pas ; les trois routes prévues sont là.
3. **`horsEtapes` dans `GET /api/brouillon`** : la page « Brouillon » signale elle-même un changement fait hors des étapes, pas seulement la relecture.
4. **Différence finale sans journal** : la comparaison porte sur les deux dossiers, sans la trace des opérations ; un renommage y paraît par ses effets dans chaque fichier (comme `changementsDuBrouillon`), pas par une ligne « renommage ». Les étapes, elles, disent les demandes.
5. **« Hors des étapes » rapproché par fichier et chemin** : un changement de la différence finale est marqué quand un changement hors étapes porte sur le même fichier et le même chemin. Une retouche qui annule un changement d'une étape ne paraît pas dans la différence finale ; elle reste dite dans l'alerte.
6. **Rubrique `revues` dans la fiche du brouillon** (`.defar/brouillon/brouillon.json`, trace et non fichier du projet), à l'image de la revue notée sur une proposition. Pas de retours de relecteur pour un brouillon : la section 8 n'en parle pas, et ils se saisissent sur les propositions.
7. **Étapes annulées** par un retour en arrière : comptées à part dans la relecture et la page exportée, pas listées.
8. **Nombre de changements des étapes dans la page exportée** : recalculé masqué sur les instantanés de chaque étape, pour qu'un compte ne trahisse pas une ligne masquée ; une étape sans instantané dit « changements non détaillés ».
9. **Pas de route par écran pour l'aperçu** (écart 1 de l'étape 6) : sur un brouillon de 30 écrans touchés, l'aperçu pèse 61 Ko et se calcule en 242 ms ; la route par écran reste à reprendre si un brouillon bien plus gros le demande.
10. **Relecture dans le studio sans cible** : 873 nœuds et 5 040 px avant dépli sur 44 changements, au-delà des cibles de la revue d'une proposition (1 423 nœuds, 4 148 px) pour la hauteur ; la section 4 ne fixe rien pour le brouillon, et la liste des changements n'est pas repliée. À reprendre avec l'édition directe (13) si les brouillons du pilote sont plus longs.
11. **Adresse et nom de page** : `#/brouillon/revue`, page « Relecture du brouillon » ; le menu garde « Brouillon » actif.
12. **Feuille de style** : une règle (`.studio-etapes-lecture`) ; le reste vient de la revue.
13. **Signatures du DOM** régénérées (six fichiers), avec l'état « relecture-brouillon ».

**Reste pour l'étape 8** (l'assistant lit au grain de l'élément, décision 12, section 11) : JSON compact des réponses des outils, résumé du projet filtré par module, lecture d'un élément par son adresse, point de cache de la consigne et des outils, consigne revue ; la cible `assistant.contexte.octets` (154 210 octets mesurés, ≤ 108 000) bloque dès l'étape 8, avec `assistant.resumeModule.octets`. Restent ouverts : le regroupement des champs homonymes dans la recherche, une cible pour la relecture d'un brouillon si le pilote en montre de longs.

### Étape 8 réalisée (9 décembre 2026) : assistant

Décision 13, section 11. L'assistant lit au grain de l'élément : résumé du module visé, puis la fiche de l'élément (la même que celle du studio), un fichier entier seulement quand il le faut ; résultats en JSON compact ; point de cache mobile dans le moteur `api`. Le schéma de `proposer` ne change pas.

- **Outils** (`src/assistant/outils-mcp.js`, `outils.js`) :
  - `executerOutil` rend `JSON.stringify(resultat)` sans indentation, pour le serveur MCP comme pour les moteurs en processus.
  - `projet_resume` prend un paramètre facultatif `module` (un nom ou une liste d'au moins un nom). Sans lui, le résumé garde sa forme. Avec lui, `filtrerResume` rend `app`, les seuls modules voulus (sous la forme du résumé entier), `autresModules` (les noms des autres), les capacités abrégées (`capacitesAbregees` : capacité, niveau, activée, contrainte) et `differees` s'il y en a. Un module inconnu est refusé, avec la liste des modules du projet.
  - Nouvel outil `element_lire`, servi dans les deux modes (Proposer et Discuter) : `sorte` (énumération `SORTES_FICHE` du studio), `module`, `nom`, `fonctionnalite`, `cycle`, ou `adresse` (celle du studio). Il rend `ficheElement` de `src/studio/fiches.js`, sans `html` : la fiche de `GET /api/modele/element`, « Utilisé par » compris. `src/assistant/elements.js` (nouveau) lit l'entrée (`elementDeLEntree`), garde l'index des utilisations tant que `empreinteEspace` ne change pas, et charge le modèle résolu de l'aperçu partagé pour les cycles, transitions et règles. Erreurs : sorte inconnue, élément introuvable (avec le fichier illisible s'il y en a un), adresse illisible, structure (« donnée du jeu d'essai, sans fiche : lisez trial.json par projet_lire »).
  - `INSTRUCTIONS` et `INSTRUCTIONS_DISCUTER` du serveur MCP disent l'ordre de lecture.
- **Consigne** (`src/assistant/moteurs/consigne.js`) : l'étape 1 de `CONSIGNE_SYSTEME` et de `CONSIGNE_DISCUTER` devient « résumé du module visé (`projet_resume` avec `module`), puis `element_lire`, puis `projet_lire` pour un fichier entier ». `abregerResultat` résume `element_lire` (« fiche entite « … » ») dans le fil du studio.
- **Point de cache** (`src/assistant/moteurs/api.js`) : `messagesAvecPointDeCache(messages)` pose `cache_control: { type: 'ephemeral' }` sur le dernier bloc `tool_result` du dernier message, sur une copie (l'historique gardé n'en porte pas). Avec celui de la consigne, deux points par requête, sous la limite de quatre ; le préfixe relu au tour suivant est l'historique entier du tour précédent.
- **Tests** :
  - `tests/assistant-grain.test.js` (nouveau, 10 tests, joués par `npm test`) : sorties compactes de plusieurs outils ; résumé filtré sur `guichet-epreuve` (égal au module du résumé entier, `autresModules`, capacités abrégées, taille sous la cible, liste de modules, module inconnu, schéma) ; `element_lire` égal à la fiche du studio sans `html` pour chaque élément de l'index, les droits de chaque module, `droitsApplication` et les transitions de chaque cycle, sur `gestion-salles`, `conges` et `epreuve-cloisonnement`, par sorte et nom comme par adresse ; sortes et messages d'erreur ; scénarios tenus à l'écart jamais nommés ; mode Discuter et ordre de lecture dans les deux consignes ; `messagesAvecPointDeCache` ; moteur `api` contre un faux serveur HTTP sur trois tours (point de la consigne, au plus quatre points, 0, 1 et 1 point dans les messages, sur le dernier résultat, préfixe stable une fois les points retirés, résultats compacts, résumé filtré).
  - Réécrits : listes d'outils de `tests/assistant.test.js` et `tests/studio-conversation.test.js` (`element_lire` après `projet_lire` ; dix outils servis en mode Discuter).
  - Banc : `ETAPE` vaut 8 ; le test vérifie que les deux cibles de l'assistant sont actives à 8 et pas à 7, et que les cibles actives de l'étape 7 sont celles de l'étape 6. Le parcours (`PARCOURS` de `banc.js`) suit la nouvelle consigne : résumé du module, fiche de l'entité, écran et fonctionnalité lus en entier par `projet_lire`, proposition et scénarios ; `mesurerAssistant` rejoue aussi, pour comparaison, le parcours d'avant (résumé entier et fichiers entiers), en compact et en indenté. Mesures nouvelles : `assistant.contexteFichiers.octets`, `assistant.contexteFichiersIndente.octets`, `assistant.etape.*.octets` ; `assistant.contexteCompact.octets` disparaît. Le test sans navigateur vérifie : contexte au grain < fichiers entiers en compact < fichiers entiers en indenté, résumé du module < quart du résumé entier.
- **Sortie** :
  - `npm test` : 3 262 tests, 3 259 réussis, 3 ignorés, aucun échec.
  - Job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : les dix fichiers du job, 324 tests sur 324 ; puis `studio-echelle` seul avec `DEFAR_MESURES`, 8 sur 8, aucune cible bloquante ; signatures du DOM inchangées.
  - `npm run valider` et `npm run scenarios` sur les six projets : valides, avec 22, 45, 35, 11, 126 et 19 scénarios réussis.

**Mesures**, rejouées par code et sans IA sur des copies (« avant » : banc de l'étape 7 et parcours d'avant rejoué aujourd'hui ; « après » : `studio-echelle` seul avec `DEFAR_MESURES`). Octets UTF-8 ; un Ko vaut 1 000 octets.

| Mesure (`guichet-epreuve`, module `acces`, entité `NiveauAcces`) | Avant (étape 7) | Après | Cible (bloque dès) |
|---|---|---|---|
| Contexte du parcours de référence, outils et consigne compris | 154 210 (indenté, fichiers entiers) | 88 774 | ≤ 108 000 (8) |
| Même parcours qu'avant, fichiers entiers, en compact | 120 927 | (inchangé, comparaison) | aucune |
| Résumé du module `acces` | (n'existait pas ; résumé entier : 52 889 indenté) | 5 105 | ≤ 6 300 (8) |
| Résumé du projet entier | 52 889 (indenté) | 32 311 | aucune |
| Lecture de l'entité : `domain.json` entier ; fiche `NiveauAcces` | 23 381 (indenté) | 8 433 (fiche, entrée comprise) | aucune |
| Écran de détail ; fonctionnalité | 6 159 ; 614 (indentés) | 2 040 ; 540 | aucune |
| `proposer` ; `scenarios_jouer` | 2,2 Ko (indentés) | 1 721 ; 522 | aucune |
| Outils ; consigne et demande | 63,7 Ko ; 4,6 Ko (consigne seule) | 65 269 ; 5 126 | aucune |

| Mesure (`suivi-achats`, module `achats`, entité `DemandeAchat`) | Avant | Après |
|---|---|---|
| Contexte du parcours de référence | 109 929 (indenté) ; 92 403 (compact, fichiers entiers) | 100 536 |
| Résumé du module `achats` ; résumé entier | 12 442 (entier, indenté) | 4 124 ; 7 915 |
| Lecture de l'entité : `domain.json` ; fiche `DemandeAchat` | 13 761 (indenté) ; 7 490 (compact) | 19 397 (fiche) |

Coût d'entrée estimé du parcours, à titre indicatif (`claude-opus-5-5`, 4 USD par million de jetons d'entrée, quatre octets par jeton, sept appels, un par résultat d'outil ; outils et consigne écrits en cache au premier appel puis relus) : `guichet-epreuve` ≈ 0,60 USD avant (indenté, sans point de cache sur l'historique), 0,41 en compact seul, 0,22 au grain de l'élément, **0,16** avec le point de cache mobile ; `suivi-achats` ≈ 0,32 avant, 0,27 au grain, **0,18** avec le point de cache. La section 11 donnait 0,51 et 0,28 USD par un décompte en six tours ; les rapports comptent plus que les valeurs, et le coût réel se mesurera au pilote.

Le reste du banc (navigateur, Chromium 1360 × 900) ne change pas : rien ne bloque. L'entrée dans « Objets » (124 ms) tient sa cible ; le redessin poussé (560 ms) et les scénarios joués depuis le studio (1 472 ms) restent au-delà de leur cible, sous leur plafond, comme aux étapes précédentes ; l'étape 8 ne touche ni l'un ni l'autre.

**Écarts de réalisation**
1. **Fiche plus lourde que le fichier sur `suivi-achats`.** La fiche de `DemandeAchat` (19 397 octets) pèse plus que `achats/domain.json` en compact (7 490) : son « Utilisé par » porte 80 lignes, dont 33 scénarios, 20 règles et 7 écrans. Le parcours de `suivi-achats` passe ainsi de 92 403 octets (fichiers entiers, compact) à 100 536 au grain de l'élément, sous la cible fixée pour `guichet-epreuve`, mais au-dessus du seul passage au compact. La décision 13 veut la même fiche que le studio ; elle est gardée telle quelle. Un « Utilisé par » abrégé pour l'assistant (comptes par sorte, liste à la demande) est à reprendre si le pilote le montre coûteux.
2. **`element_lire` accepte aussi une adresse** du studio, en plus de sorte, module et nom : l'IA et l'analyste se citent les mêmes adresses. `#/modele/droits` donne `droitsApplication` ; l'adresse d'un membre mène à son entité ; une structure est refusée (donnée du jeu d'essai, sans fiche). `src/studio/adresses.js` n'est pas modifié.
3. **Résumé filtré : capacités abrégées et `autresModules`.** La section 11 ne dit que « paramètre `module` » ; les capacités entières (descriptions comprises, 2 984 octets contre 610 abrégées) auraient porté le résumé du module `acces` à 7 479 octets, au-delà de sa cible (6 300), et sans les noms des autres modules l'IA ne saurait pas où chercher une référence inter-modules. Sans `module`, le résumé est inchangé, en compact.
4. **Parcours du banc redéfini** : « résumé du module et fiche de l'entité » à la place de « résumé du projet et `domain.json` » ; l'écran et la fonctionnalité restent lus en fichiers entiers par `projet_lire`, comme la consigne le dit pour un fichier qu'on va modifier en entier. Le parcours d'avant est rejoué à côté pour la comparaison.
5. **Outils : 65 269 octets** (63,7 Ko à la conception) : `element_lire` et le paramètre `module` en sont la cause ; le schéma de `proposer` ne change pas. La valeur « avant » indentée est recalculée aujourd'hui, donc avec la liste d'outils plus longue (156 186 octets contre 154 210 à l'étape 7).
6. **`CONSIGNE_DISCUTER` revue aussi**, en plus de la consigne du mode Proposer, et `element_lire` servi en mode Discuter (lecture seule).
7. **`src/assistant/elements.js` dépend de modules du studio** (`fiches.js`, `adresses.js`, `modele.js` ; `apercu.js` chargé à la demande pour les cycles, transitions et règles), pour que la fiche soit la même par construction ; aucune dépendance inverse.
8. **Point de cache mobile seulement dans le moteur `api`** ; le moteur `claude-code` gère le sien, le moteur `simule` n'en a pas besoin.

**Reste pour l'étape 9** (documents) : `docs/studio.md` (« Limites », « Écarts », parcours 2, et les captures), `docs/assistant.md` (« pas encore de panneau de conversation »), `docs/edition.md`, `docs/orientation.md`, `docs/programme-version-utilisable.md`, `docs/conception-parametres.md` et `docs/conception-cloisonnement.md` (vues du studio faites), README du système de design, README de `guichet-epreuve` (l. 39-40), `docs/maquettes.md` (option `etiquettes`), et CLAUDE.md par les remplacements proposés. Restent ouverts : le regroupement des champs homonymes dans la recherche, une cible pour la relecture d'un brouillon si le pilote en montre de longs, un « Utilisé par » abrégé pour l'assistant (écart 1).

### Étape 9 réalisée (9 décembre 2026) : documents

Section 13, étape 9. Les documents disent ce qui est en place ; aucun code du studio ne change à cette étape, hors du script des captures et de `ETAPE`.

- **`docs/studio.md`** :
  - nouvelle sous-section « Studio à l'échelle (chantier 14) » dans « Ce qui est fait » : liste et fiche, fiches, adresses, recherche, anomalies et vue d'ensemble, droits par rôle applicatif, paramètres, structures et « voir en tant que », revue, relecture d'un brouillon entier, mise à jour sans tout relire, assistant au grain, banc et CI ; tableau des mesures avant, après et cible ; limites du chantier ; les quatre captures ;
  - parcours 2 amendé (« *Amendé le 9 décembre 2026* », décision 8 : matrice des rôles applicatifs, puis matrice d'un module) ; parcours 6 : la revue d'un brouillon entier est faite ;
  - lignes citées par la conception au commit `130d5ef` (l. 413, 423, 427-428, 454) : la page redessinée garde position, détails et focus ; les écrans touchés indirectement sont dans « Ce que verra l'utilisateur » ; `when` et `roles` sont étiquetés ; l'écran vu sans page est nommé ;
  - groupe « Modèle » réécrit en liste et fiche, API du groupe réécrite (`GET /api/modele` retiré, index, fiche, recherche, structures), « Paramètres » et « Cloisonnement » : vues faites au chantier 14, vue du bon au rang 10 ; « Proposer un changement », vue d'ensemble, « Demander une revue » (par écran, personas en plus), téléphone et événement `projet` mis à jour ;
  - « Écarts avec les maquettes » : lignes Champs et Barre du haut revues ; lignes nouvelles Recherche (liens, pas de `wf-list`), Arbre (pas de `wf-tree`), « Voir en tant que » (champ à côté du `wf-select`) et Droits (une `wf-table` par module déplié) ;
  - captures `docs/captures/studio/14` à `17` régénérées sur `guichet-epreuve` par `scripts/capturer-studio.mjs` (objets, cycle et transition, écran rendu avec étiquette, matrice des rôles applicatifs dépliée sur `acces`).
- **`scripts/capturer-studio.mjs`** : captures 14 à 17 prises sur une copie de `guichet-epreuve`, par l'adresse de l'élément, après la fin du chargement de la fiche ou de l'aperçu ; option `--seules 14,15,16,17` qui ne garde dans le dossier de sortie que les captures nommées (les autres vont au dossier temporaire). Le script entier a tourné sans erreur vers un dossier à part (18 s) ; seules 14 à 17 sont remplacées dans le dépôt.
- **`docs/assistant.md`** : la limite « pas encore de panneau de conversation » devient le panneau du studio (fait le 6 décembre) ; la sérialisation des écritures avec un serveur MCP lancé à part reste au chantier 13.
- **`docs/edition.md`** : les trois genres lus par l'index seulement (`transition`, `ecran`, `fonctionnalite`) dans la table de `REFERENCES_NOYAU`, avec la garantie d'un renommage inchangé sur les six projets ; section nouvelle « Où est utilisé » (index, éléments cités et qui citent, second saut écran → règle → membre, holdouts jamais lus, usages, chiffres de `guichet-epreuve`, empreintes).
- **`docs/maquettes.md`** : option `etiquettes` de `pagesDuPersona` (aperçu du studio) et expressions dites en français (`setting`, appel de règle, phrase de repli).
- **`docs/orientation.md`** (l. 162, 172, 176 et 177, et la feuille de route) et **`docs/programme-version-utilisable.md`** (l. 17 et section 2) : chantier 14 fait ; vues des paramètres et du cloisonnement faites au 14 ; vue du bon inscrite au rang 10 (décision 15).
- **`docs/conception-parametres.md`** (l. 29, 169, 380, 394, 398) et **`docs/conception-cloisonnement.md`** (l. 484, 488, 505) : une note « fait au chantier 14 » à chaque ligne, la vue du bon renvoyée au rang 10.
- **README du système de design** : groupe « Modèle » en liste groupée et détail collant, empilement sous 900 px puis sous 600 px (première colonne d'une matrice bornée), icônes des entrées Automatismes, Paramètres et Structures, recherche en `wf-input` de type `search`.
- **README de `guichet-epreuve`**, l. 39-40 seulement : le projet n'est volontairement converti ni au cloisonnement ni à `for` ; renvoi à `examples/epreuve-cloisonnement`.
- **CLAUDE.md** : non modifié ; les remplacements proposés (ligne de décision, lignes de `espace.js`, `docs/studio.md` et `guichet-epreuve` de l'organisation du dépôt, « Fait », points 3, 5, 6 et 10 de « À faire ») sont écrits à part et vérifiés par un script sur une copie (22 remplacements appliqués, chaque ancien texte trouvé une seule fois).
- **Tests** : `ETAPE` vaut 9 (`tests/studio-echelle/cibles.js`) ; `tests/studio-echelle.test.js` vérifie qu'aucune cible ne bloque dès les étapes 7 ou 9, qu'aucune cible ne reste à venir et que les cibles actives de l'étape 9 sont celles de l'étape 8.
- **Sortie** :
  - `npm test` : 3 262 tests, 3 259 réussis, 3 ignorés, aucun échec.
  - Job « Studio dans un navigateur » rejoué en local avec `DEFAR_WF` et `DEFAR_NAVIGATEUR=obligatoire` : les dix fichiers du job, 324 tests sur 324 ; puis `studio-echelle` seul avec `DEFAR_MESURES`, 8 sur 8, aucune cible bloquante (le redessin poussé, 603 ms, et les scénarios joués, 1 423 ms, au-delà de leur cible et sous leur plafond) ; signatures du DOM inchangées.
  - `npm run valider` et `npm run scenarios` sur les six projets (catalogue `examples/catalogue`) : valides, sans avertissement, avec 22, 45, 35, 11, 126 et 19 scénarios réussis.

**Écarts de réalisation**
1. **Seules les captures 14 à 17 sont régénérées.** Elles montrent désormais `guichet-epreuve` (elles montraient `gestion-salles`) ; les autres (dont 2, 6, 12, 21 et 22) gardent leur état antérieur, bien que le script entier tourne : les remplacer toutes aurait changé des figures que cette étape ne demande pas. L'option `--seules` est ajoutée pour cela.
2. **La puce « Studio à l'échelle » de `docs/studio.md`** (30 Ko de récit par étape) devient une sous-section thématique, plus courte ; le détail par étape reste dans ces notes, auxquelles elle renvoie.
3. **Lignes d'écarts ajoutées** à `docs/studio.md` pour la recherche, l'arbre, « voir en tant que » et les droits ; l'empilement sous 900 px est consigné dans le README du système de design plutôt que comme un écart.
4. **« (voir les points ouverts) »** de la ligne Champs devient « le contraste du contour des champs reste à trancher dans le système de design » : la section visée n'existe plus.
5. **README de `guichet-epreuve`** : la l. 21 dit encore « En attendant la condition de rattachement (chantier 4, décision 12) », que le cloisonnement a rendue fausse ; elle n'est pas modifiée, la tâche ne permettant que les l. 39-40. `conception-cloisonnement.md`:497 dit que ce README renvoie à `epreuve-cloisonnement` : c'est vrai depuis cette étape.
6. **Notes en italique plutôt que lignes réécrites** dans `programme-version-utilisable.md`, `conception-parametres.md` et `conception-cloisonnement.md` : ces documents sont des décisions datées ; la note dit ce qui est fait sans réécrire ce qui fut décidé.
7. **Vue du bon au rang 10** inscrite aussi dans `orientation.md`, `programme-version-utilisable.md` et la proposition pour CLAUDE.md (points 5, 6 et 10, ligne de décision), au-delà des lignes nommées par la section 13, pour qu'aucun document ne la laisse au 14.
8. **`docs/edition.md` reçoit une section** (« Où est utilisé ») et non seulement l'index des genres : l'index est une bibliothèque partagée par le studio et l'assistant, et sa description manquait.
9. **`docs/maquettes.md`** n'était pas dans la liste de la section 13 ; l'option `etiquettes` y est décrite parce qu'elle change `pagesDuPersona`.

### Réalisée le 9 décembre 2026 (étapes 1 à 9)

Le chantier 14 est réalisé, en neuf étapes et deux relectures, sur la conception validée le 9 décembre 2026 (quinze décisions, forme 8a des droits, aucun rattachement simulé). Les quinze décisions sont en place : banc et cibles rejoués en CI (1) ; liste et fiche (2) ; une adresse par élément faite de son nom (3) ; recherche (4) ; API découpée, `GET /api/modele` retiré (5) ; client en modules ES dessiné par zone (6) ; aperçu partagé (7) ; droits par rôle applicatif, un module déplié à la fois, « Portée » et « Paramètres » dans la matrice d'un module (8) ; « où est utilisé » tiré de `REFERENCES_NOYAU` et écrans touchés par cause (9) ; revue d'un brouillon entier (10) ; `when` et rôles étiquetés dans le rendu (11) ; vues « Paramètres » et « Structures », « voir en tant que » sur les rattachements du jeu d'essai (12) ; l'assistant lit au grain de l'élément (13) ; empreintes servies, péremption globale gardée jusqu'au 13 (14) ; vue du bon au rang 10 et recalcul des propositions périmées au 13 (15).

| Mesure sur `guichet-epreuve` (Chromium 1360 × 900) | Avant (conception, `130d5ef`) | Après (étape 9) | Cible (bloque dès) |
|---|---|---|---|
| `GET /api/projet` : taille ; appels suivants | 20,7 Ko ; 105-155 ms | 4 305 octets ; 19 ms | ≤ 5 000 ; ≤ 30 ms (2) |
| `GET /api/projet`, premier appel après une écriture | — | 126 ms | ≤ 150 ms, à confirmer (2) |
| Ce que lit une navigation dans « Modèle » | `GET /api/modele`, 429 Ko | index 23 252 octets, puis la fiche (20 037 au plus) | ≤ 24 000 ; ≤ 22 000 (2) |
| Droits du plus gros module (`finances`) | — | 21 482 octets | ≤ 22 000 (2) |
| Vues Objets / Cycles / Écrans / Droits : nœuds | 5 373 / 4 772 / — / 3 524 | 427 / 343 / 421 / 506 | ≤ 1 300 (4 ; 5) |
| Mêmes vues : hauteur, en écrans de 900 px | 41,7 / 33,6 / — / 22,6 | 1 / 1 / 1 / 1 | ≤ 3 (4 ; 5) |
| Entrée dans Objets / Cycles / Écrans / Droits | — | 138 / 41 / 44 / 83 ms | ≤ 150 ms (4 ; 5) |
| Atteindre la 45e entité ; le 68e écran | 1 clic et 36 466 px ; 2 clics et 2 défilements | 3 clics sans clavier, 2 actions par la recherche, aucun défilement (les deux) | idem (4) |
| Aperçu d'un écran, hors cache ; premier après une écriture | 330-406 ms | 23 ms ; 114 ms | ≤ 120 ms (2) |
| Revue du renommage de `FicheAgent` dans le studio | 6 392 nœuds ; 20 862 px | 531 nœuds ; 1 703 px | ≤ 1 423 ; ≤ 4 148 px (6) |
| Même revue, page exportée ; revue de deux lignes | 15,2 s et 2,63 Mo ; 3,3-3,7 s | 687 ms et 162 150 octets ; 673 ms | ≤ 3 s et ≤ 400 000 ; ≤ 1 s (6) |
| Redessin poussé après une écriture : durée ; octets relus | 624 ms ; 450 Ko | 603 ms ; 27 924 octets | ≤ 500 ms (plafond 1 500) ; ≤ 30 000 (4) |
| Scénarios joués depuis le studio | 1,4 s | 1 423 ms | ≤ 1 400 ms (plafond 4 200) (1) |
| Contexte du parcours de référence de l'assistant ; résumé du module `acces` | 154 210 octets ; — | 88 774 ; 5 105 octets | ≤ 108 000 ; ≤ 6 300 (8) |
| Défilement horizontal à 1360 et 390 px (14 vues) ; erreurs de la page | aucun ; 0 | aucun ; 0 | bloquant (1) |
| Tas JavaScript après le tour des vues | — | 2,6 Mo | ≤ 10 Mo (1) |

**Points douteux de la section 16**
- *Temps d'une seule machine* : toujours vrai ; les plafonds (trois fois la cible) sont à revoir après une semaine de passages en CI.
- *Aperçu partagé en lecture seule* : vérifié à l'étape 2 sur les pages de chaque persona des six projets ; aucun moteur réinitialisé par aperçu.
- *Pages des seuls écrans touchés* : non fait, `src/maquettes/pages.js` produit toujours les pages complètes ; l'aperçu partagé (une fois par contexte, trois personas gardés) suffit à tenir la cible de 120 ms.
- *Matrice transverse* : maquette posée avant l'étape 5 ; une `wf-table` par module déplié, 506 nœuds, aucun défilement horizontal à 1360 ni à 390 px.
- *Fiche enrichie* : cible revue à 22 Ko à l'étape 2 (« Utilisé par » en entier) ; la plus lourde de `guichet-epreuve` (`rh-socle:Agent`) pèse 19,9 Ko.
- *Extensions de l'index* : renommages identiques avec et sans les trois genres sur les six projets (test de `studio-fiches`) ; comptes refaits par le test : 210 boutons de transition et 157 liens vers un écran.
- *`lireExpression` sur un brouillon invalide* : retombe sur la phrase de repli, comme prévu.
- *Coût en dollars* : estimé à l'étape 8 (0,16 USD le parcours de référence avec le point de cache) ; seule une conversation au pilote dira le coût.
- *Composants nouveaux* : Recherche, Liste groupée et Arbre se composent de wf 0.11.1 ; aucun composant wf n'a été demandé.

**Ce qui reste**
- Au chantier 13 (édition directe) : sérialisation des écritures avec un serveur MCP lancé à part, surfaces de saisie, recalcul d'une proposition périmée (péremption par empreinte d'élément, déjà servie), « Proposer un changement » pour les paramètres, les rôles applicatifs et les entités du catalogue.
- Au rang 10 : la vue du bon de livraison dans le studio.
- Ouverts : redessin poussé et scénarios joués depuis le studio au-delà de leur cible (sous leur plafond) ; regroupement des champs homonymes dans la recherche ; une cible pour la relecture d'un brouillon si le pilote en montre de longs ; un « Utilisé par » abrégé pour l'assistant ; le menu de `app.json` hors de l'index « où est utilisé » ; le diagramme global des relations.
- À soumettre à Ismaël : la cible de 150 ms de `GET /api/projet` au premier appel après une écriture (la section 4 ne donne que 30 ms, pour les appels suivants) ; une entrée de menu pour la vue « Fonctionnalités et règles », aujourd'hui atteinte par les adresses, la recherche et les liens seulement.

### Étape 9 : corrections après relecture (9 décembre 2026)

Dix-sept remarques, toutes traitées, aucune écartée : onze corrigées dans le code (R1 à R11), chacune avec un cas de `tests/studio-relecture-9.test.js` (nouveau fichier, 18 cas, dont deux dans un navigateur ; ajouté au job « Studio dans un navigateur »), rouge sur l'état d'avant les corrections et vert après ; six portent sur les documents (R12 à R17). Les 18 cas ont été joués sur une copie de l'arbre d'avant les corrections : 18 échecs, chacun sur l'assertion visée (par exemple R2 : `lea` au lieu de `hugo` ; R3 : « une condition que le studio ne sait pas encore dire > 0 » au lieu de « nombre de Voyageurs > 0 » ; R8 : « Utilisé par » vide).

- **R1, un renommage dit comme un retrait et un ajout.** La relecture d'un brouillon, la page « Brouillon », la page exportée et l'onglet « Modèle » comparent maintenant avec le **journal des renommages** : `journalDesRenommages` (`src/studio/revue-brouillon.js`) relit dans le registre les opérations `renommer` des étapes actives (par leurs `indices`) et les rejoue sur une copie du projet ; `comparer(…, { journal })` en fait une ligne « Renommage » chacune, ses lieux dessous. `vuesMetier(avant, apres, { journal })` donne une seule fiche par entité renommée, `nature: 'renommage'`, `ancien`, marquée « Renommé » (client et page exportée, titre au libellé, sous-titre « renommée : guichet:FicheAgent → guichet:DossierAgent ») ; sans journal, `entitesRenommees` reconnaît une entité retirée et une entité ajoutée au même contenu, nom mis à part.
- **R2, persona par défaut.** Le premier persona pour qui un écran modifié **se rend** (`peutAvoirUnePage` : création permise, ou au moins un enregistrement lisible, gardé par contexte), sinon le premier qui voit un écran modifié ; `voientLEcran` rend `{ rendus, autres }`, ceux pour qui l'écran se rend d'abord ; `phraseVoientAussi` (`src/studio/interface.js`) dit « Pour le voir rendu : … » puis « Le voient aussi, sans page à montrer : … », dans le studio et dans la page exportée. Sur `deuxLignes`, le défaut passe de `directeur-general` (écran nommé sans page) à `chef-logistique` (écran rendu) ; l'alerte « Clôture » d'`epreuve-cloisonnement`, réservée au chef sécurité du site Nord, s'ouvre sur Hugo Perrin. `revueParEcran` essaie en second les personas qui peuvent avoir une page pour les écrans restants.
- **R3, phrases hybrides.** `lireExpression` (`src/maquettes/lecture.js`) lit `reduce` (comptage « nombre de Voyageurs », somme « somme de Quantité des Lignes », plus petite et plus grande valeur), `map`, `missing` (« Devis est vide »), `daysBetween`, `hoursBetween`, la négation d'une valeur (« est vide »), la double négation (« est renseigné »), la négation d'une condition (« non (…) »), l'arithmétique, `if`, `min`, `max` et `<` à trois termes ; les variables d'un `reduce` ne sont jamais dites seules. Une sous-expression illisible lève une exception attrapée au sommet : la phrase de repli vaut pour **toute** l'expression. Sur les 92 règles `expr` des six projets, aucune phrase n'est hybride ni de repli.
- **R4, valeur et en-tête d'une colonne de chemin.** `valeurDuChemin` (`src/maquettes/ecran.js`, exportée) laisse vide le champ d'un enregistrement lié illisible (il rendait son `_display`) ; `libellesColonnes(ctx, colonnes)` dit « Agent › Matricule » sauf quand le dernier membre est l'affichage de l'objet lié (« Salle » pour `salle.nom`), la règle de `vues-ecrans.js`.
- **R5, rôles techniques dans la page exportée** : les personas portent `rolesLibelles` (libellés des rôles applicatifs), que `libelleRoles` de `src/studio/revue.js` écrit.
- **R6, composants masqués nommés.** `composantsReserves` (`src/studio/etiquettes.js`) rend `[{ composant, roles }]` (« Onglet « À traiter » », « Bouton « Clore » ») ; l'aperçu en fait des conditions `{ sorte: 'roles', composant, roles, masque, texte }` de la légende, rôles en liens, et `masques.roles` en est le nombre.
- **R7, pied collant transparent** : `.studio-pied` prend le fond `var(--atelier-bg)` et une ombre portée vers le haut.
- **R8, écran d'entrée « utilisé par » personne** : les descripteurs de `feature.json` gagnent `ref('/menu/*/screen', 'ecran')` dans `REFERENCES_NOYAU`, lu par l'index et laissé de côté par le renommage (genre `ecran`) ; « Utilisé par » dit « entrée de menu ». Sur `guichet-epreuve`, 36 citations de plus (157 liens et 36 entrées de menu).
- **R9, persona hors de l'adresse.** `?persona=` est lu (`personaDeLAdresse`) et écrit par `history.replaceState` (`ecrirePersonaDansLAdresse`, sans entrée d'historique), et retiré de la route ; la recherche de persona cache l'option montrée qui ne correspond pas, désigne la première visible et le dit (« Entrée pour choisir … ») ; Entrée la choisit ; le champ vidé rend l'option d'avant.
- **R10, jargon** : horloge « 04/01/2027 08:00 » (`horlogeEnClair`) ; fil d'Ariane d'un attribut par son libellé (`libelleMembre` de `client/cadre.js`, lu dans la fiche de l'entité) et libellé par défaut d'un membre sans libellé (`libelleParDefaut`, comme le modèle résolu) dans les fiches ; en-tête de fiche d'entité en clair (module par son libellé, « chaque fiche se nomme par « Intitulé » », `affichageLabel`), noms techniques repliés sous « Noms techniques » ; libellés lus aussi dans le catalogue par les vues et par la comparaison (« plusieurs vers une → Agent ») ; un élément qui n'existe plus après garde son libellé d'avant dans les résumés (`libellesAvecRepli`) ; filtre de droits par le libellé de sa règle, à défaut par la description du filtre (« filtrées par la règle « Ma fiche » », « filtre : « Ma fiche » → « … » ») ; conversation datée, libellé du moteur, « suite de la conversation précédente » (l'identifiant reste dans `data-conversation`) ; listes de valeurs de l'index par leur libellé.
- **R11, deux ordres de modules** : la matrice des rôles applicatifs suit l'ordre de l'index (`modulesDe(espace)`, celui de la colonne d'objet et du menu), puis les modules du catalogue ; sur `guichet-epreuve`, le module déplié d'office devient `acces` (c'était `guichet`).
- **R12, API de `docs/studio.md`** : les quatre routes du brouillon et leur 409, le corps `personas` des deux routes `POST …/revue`, la forme de l'aperçu (`nonMontres` avec `rendus` et `autres`, `indirects`, `vus`, `personne?`, `conditions`, `masques`) et celle de `revueParEcran`, à la place de « est inchangé ».
- **R13, `docs/studio.md`** : menu (Paramètres, Structures ; compteur de Droits sur les rôles applicatifs) et `vues` (`{ cycles, automatismes, structures? }`).
- **R14, `docs/maquettes.md`** : « ne changent pas » ne vaut que pour l'option `etiquettes` ; les expressions des maquettes sont dites en phrases ; phrase de repli des maquettes qui ne nomme pas le studio (`REPLI_MAQUETTES`, « une condition qui ne se dit pas encore en phrase », défaut de `lireExpression`) ; le studio passe la sienne (`REPLI_EXPRESSION`).
- **R15, `docs/edition.md`** : un descripteur d'un genre connu paraît de lui-même dans « Utilisé par », un genre nouveau demande son cas dans `src/utilisations.js` comme dans `src/references.js` ; même précision dans la proposition pour CLAUDE.md.
- **R16, proposition pour CLAUDE.md**, remplacement de l'étape 5 : vue « Structures » et « voir en tant que » à `src/studio/structures.js`, chemin du cloisonnement à `src/studio/fiches.js`. Le script de vérification applique toujours les 22 remplacements, chaque ancien texte trouvé une fois.
- **R17, écart 5 de l'étape 9** : voir la correction ci-dessous.

**Correction de l'écart 5 de l'étape 9.** Il est inexact. La l. 21 du README de `guichet-epreuve` n'est pas fausse : elle est seulement datée (« En attendant la condition de rattachement… ») et la phrase suivante, sur la même ligne, la corrige (« La condition `for` existe depuis le 9 décembre 2026 … ; ce projet ne la reprend pas encore … : l'écriture par `for` est montrée par `examples/epreuve-cloisonnement` »). Et le renvoi à `epreuve-cloisonnement` existait déjà avant l'étape 9 (même ligne au commit `c6edfb7`) : `conception-cloisonnement.md`:497 disait vrai avant cette étape.

**Tests réécrits** (comportement voulu par les remarques) : `studio-revue-brouillon` (la différence finale se compare avec le journal ; une ligne « Renommage », ni retrait ni ajout) ; `studio-revue-ecrans` (repli par défaut des maquettes, repli du studio passé par `repli` ; `deuxLignes` s'ouvre sur `chef-logistique`, le directeur général choisi à la main voit l'écran nommé avec `rendus` d'abord) ; `studio-revue` (raison en début de phrase) ; `studio-droits` (ordre de l'index ; `acces` déplié d'office, 5 lignes) ; `studio-fiches` (157 liens et 36 entrées de menu) ; `studio-modele` et `edition-operations` (« Agent » au lieu de « rh-socle:Agent ») ; `studio-pages` (conversation repérée par `data-conversation`, datée). Signatures du DOM régénérées (index, en-têtes de fiche, ordre de la matrice, libellés).

**Sortie**
- `npm test` : 3 280 tests, 3 277 réussis, 3 ignorés, aucun échec.
- Job « Studio dans un navigateur » en local (`DEFAR_WF`, `DEFAR_NAVIGATEUR=obligatoire`) : les onze fichiers du job, `studio-relecture-9` compris, 342 tests sur 342 ; `studio-echelle` seul avec `DEFAR_MESURES` : 8 sur 8, aucune cible bloquante.
- `npm run valider` puis `npm run scenarios` sur les six projets (catalogue `examples/catalogue`) : valides, sans avertissement ; 22, 45, 35, 11, 126 et 19 scénarios réussis.

| Mesure (banc seul, `guichet-epreuve`) | Avant les corrections | Après | Cible (bloque dès) |
|---|---|---|---|
| Index du modèle | 23 252 octets | 23 498 | ≤ 24 000 (2) |
| Fiche la plus lourde ; droits de `finances` | 20 037 ; 21 482 octets | identiques | ≤ 22 000 (2) |
| Aperçu ; premier après une écriture | 18 ; 122 ms | 22 ; 103 ms | ≤ 120 ms (2) |
| Entrée : Objets, Cycles, Écrans, Droits | 162, 38, 36, 77 ms | 152, 39, 36, 74 ms | ≤ 150 ms (4 ; 5) |
| Nœuds : Objets, Cycles, Écrans, Droits | 427 / 343 / 421 / 506 | 427 / 343 / 421 / 492 | ≤ 1 300 (4 ; 5) |
| Revue du renommage : nœuds ; hauteur | 531 ; 1 703 px | identiques | ≤ 1 423 ; ≤ 4 148 px (6) |
| Page exportée du renommage ; revue de deux lignes | 647 ms, 162 150 octets ; 776 ms | 806 ms, 159 981 octets ; 592 ms | ≤ 3 s, ≤ 400 000 ; ≤ 1 s (6) |
| Relecture du brouillon : changements ; octets | 43 ; 14 055 | 3 ; 7 828 | — |
| Redessin poussé : durée ; octets relus | 582 ms ; 27 924 | 607 ms ; 28 170 | ≤ 500 ms (plafond 1 500) ; ≤ 30 000 (4) |
| Scénarios joués depuis le studio | 1 921 ms | 1 506 ms | ≤ 1 400 ms (plafond 4 200) (1) |
| Contexte de l'assistant | 88 774 octets | 88 785 | ≤ 108 000 (8) |
| Défilement horizontal ; erreurs ; tas | aucun ; 0 ; 2,6 Mo | aucun ; 0 ; 2,6 Mo | bloquant ; 0 ; ≤ 10 Mo (1) |

Au-delà de la cible, sous le plafond : l'entrée dans « Objets gérés » (152 ms), le redessin poussé et les scénarios joués, comme avant (l'aperçu après écriture, 122 ms avant, repasse sous sa cible). Un seul passage de chaque côté : ces temps varient d'une passe à l'autre de l'ordre de ce qui les sépare.

**Écarts de réalisation**
1. **R4 : règle de l'en-tête changée, pas seulement complétée.** « Agent › Matricule » vient de ce que la colonne ne montre pas l'affichage de l'objet lié, et non de ce que deux colonnes partagent leur premier libellé : c'est la règle des vues d'écran du studio, et elle vaut aussi pour les maquettes de `bin/maquettes.js`.
2. **R3 : `missing` lu comme une condition** (« X est vide », « X ou Y est vide »), son seul usage dans le modèle, et non comme la liste des champs manquants ; il entre dans les conditions, ce qui rend « non (X est vide) » sous une négation.
3. **R10 : libellés du catalogue dans la comparaison.** `libellesAvecRepli` lit aussi le catalogue : des résumés changent hors du studio (« Données propres du jeu d'essai : 1 ligne ajoutée pour « Agent » », relation vers une entité du catalogue). Un filtre de droits sur une règle de la plateforme sans libellé (`currentUser`) se dit par la description du filtre, à défaut reste « filtre ajouté ».
4. **R10 : libellé par défaut des membres** (`libelleParDefaut`, « salle » → « Salle ») dans les fiches d'entité, du projet et du catalogue, comme le modèle résolu ; le nom technique reste à côté quand il diffère.
5. **R11 : l'ordre retenu est celui de l'index**, alphabétique par fichiers, et non celui de `app.json` : c'est celui de la colonne d'objet et du menu, que la remarque désignait. Le module déplié d'office change sur `guichet-epreuve` ; la capture 17 montrait déjà `acces` déplié.
6. **R2 : seconde passe de `revueParEcran`** sur les personas qui peuvent avoir une page ; le choix du persona par défaut exécute au plus une lecture de données par persona et par écran de formulaire, gardée dans le contexte partagé.
7. **R9 : persona écrit par `history.replaceState`**, pas par un changement d'adresse : choisir un persona n'ajoute pas d'entrée à l'historique ni ne recharge la vue ; l'adresse recopiée rouvre le même persona.
8. **Identifiant de conversation** retiré du texte (R10) mais gardé dans `data-conversation`, pour les tests et pour qui inspecte la page.

**Reste** : ce que disait la note « Réalisée le 9 décembre 2026 (étapes 1 à 9) » ; s'y ajoute qu'un renommage de membre, de rôle ou de règle se dit en une ligne dans les résumés, mais que seule l'entité a une fiche « Renommée » dans les vues métier.
