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
