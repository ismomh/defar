# Refonte du studio defar : React, React Flow et une seule logique d'usage

- **Date :** 27 décembre 2026
- **Statut :** demandée par Ismaël ; choix de détail par délégation. Inscrite au [registre](decisions/registre.md) : DA-40
- **Lu sur :** `main`, commit `1b12be2`, serveur MCP du Studio Web compris (DA-39)
- **Remplace :** `note-defar-assistant-lot-1.md`, reprise et mise à jour en section 9
- **Lève :** l'exclusion du « diagramme d'états éditable » (`docs/conception-edition-directe.md`, section 18)
- **Pour :** Claude Code, qui réalise de façon autonome selon la section 11

## 1. Ce qui est demandé

1. Le studio passe de wf à **React**.
2. Le design **Atelier** reste. On ne le change que pour rendre les écrans cohérents ou plus simples.
3. **React Flow** partout où un schéma aide vraiment : objets, cycles de vie, et au-delà.
4. L'utilisateur ne se perd pas et ne trouve pas l'outil compliqué, **sans perdre une seule possibilité**. Le studio doit aller plus loin qu'aujourd'hui.
5. L'assistant devient plus fiable et mesuré (section 9).

**La règle qui départage :** on ne retire rien, on range. Une possibilité rare se trouve à un clic de plus, jamais nulle part.

## 2. Ce qui existe

| Constat | Source |
|---|---|
| Client de 64 modules et 14 161 lignes, qui écrit du HTML en texte, avec wf | `src/studio/client/` |
| Serveur, API, opérations typées, saisies et annulation solides | `src/studio/serveur.js`, `src/edition.js` |
| Le serveur produit encore du wf à trois endroits : rendu des écrans, écrans avant et après, texte des schémas de cycle | `apercu.js`, `vues-ecrans.js`, `vues.js` dans `src/studio/` |
| 46 des 52 fichiers de tests du studio citent wf ou passent par un navigateur | `tests/studio*.test.js` |
| React 19, TypeScript et Vite déjà employés et construits dans l'image Docker | `clients/web/`, `deploiement/studio-web/Dockerfile` |
| Rendu d'écran sans `wf.js`, échappé et sûr, déjà écrit pour la page de revue. Il ne porte ni les repères de composants, ni les pastilles « avant / après » | `src/studio/wf-statique.js` |
| Schéma des relations entre objets et création depuis un tableur : recommandés, non faits | `docs/studio.md`, « Revue d'ensemble » |

### Pourquoi on peut se perdre aujourd'hui

Relevé sur les captures du dépôt et dans le code :

1. **Le formulaire passe avant le contenu.** La fiche d'un objet s'ouvre sur ses libellés et ses comportements ; ses attributs viennent après. Quand on ouvre une transition, son formulaire repousse le schéma du cycle plus bas.
2. **Trop d'entrées de même poids.** Une vingtaine dans le menu, dont certaines servent une fois par projet.
3. **Ajouter change de place.** En haut de la colonne pour un automatisme, sous le titre pour un rôle, en bas du tableau pour un enregistrement. « Créer un cycle de vie » renvoie vers une autre page.
4. **Les liens font quitter sa page.** Regarder un objet cité fait perdre l'endroit où l'on était.
5. **Les longues listes de cases.** Une transition montre tous les états, tous les rôles et tous les champs de l'objet, cochés ou non.
6. **Des noms techniques visibles** sous les libellés (`NiveauAcces`), dans toutes les listes.
7. **Un schéma qu'on regarde seulement.** Celui du cycle de vie ne permet pas d'agir.

## 3. Décisions

| | Décision | Raison |
|---|---|---|
| R1 | Nouveau client dans `clients/studio/` : React 19, TypeScript, Vite, TanStack Query, versions alignées sur `clients/web` | une pile déjà connue du dépôt |
| R2 | **Composants Atelier écrits pour le studio**, sur React Aria Components (Apache-2.0) pour le clavier, le focus et les lecteurs d'écran | garder le design ; Ant Design imposerait le sien |
| R3 | React Flow 13 (`@xyflow/react`, MIT), chargé à la demande ; mention « React Flow » laissée visible | l'éditeur demande un abonnement à qui la retire |
| R4 | Disposition automatique par Dagre (`@dagrejs/dagre`, MIT). Pas d'ELK au départ | ELK est bien plus lourd et asynchrone, et sa licence est différente (EPL ou GPL) |
| R5 | **L'API, le modèle et les opérations ne changent pas**, sauf les ajouts de la section 7.3 | le risque reste dans l'interface |
| R6 | Un geste = une opération typée par `POST /api/saisies`. Plusieurs changements d'un coup = une proposition à relire | mêmes contrôles, même annulation, même trace |
| R7 | Les adresses `#/…` actuelles restent valables | liens de l'assistant, du MCP et des revues |
| R8 | L'ancien client reste servi jusqu'à parité, puis il est retiré. **Jamais une page mi-wf, mi-React** : une page pas encore refaite s'ouvre en entier dans l'ancien | pouvoir revenir en arrière, et servir le nouveau avant qu'il soit complet |
| R9 | Les pages de la passerelle (connexion, administration, agents) restent en HTML rendu par le serveur | elles marchent sans script ; elles partagent les jetons Atelier |
| R10 | wf quitte le studio, pas defar : maquettes exportées et aller-retour avec l'éditeur (`ecrans-wf`) restent. `/wf/` reste donc servi, **pour les pages de maquettes seulement** | ce sont des échanges avec l'extérieur, pas l'interface |
| R11 | Pas de BPMN : ni moteur, ni format, ni notation dans les schémas | décision d'Ismaël ; React Flow dessine le vocabulaire de defar |

**Conséquence de R1 :** le studio a désormais une étape de construction. Elle se fait dans l'image Docker et en CI. En local, `npm run studio` construit le client s'il manque ou s'il est périmé, ou dit clairement quelle commande lancer. La politique de contenu de la page du studio se resserre : plus aucun script d'un CDN.

## 4. Une seule logique pour tous les écrans

C'est le cœur de la refonte. Un écran qui ne suit pas ces règles n'est pas terminé.

### 4.1 Quatre gabarits, pas un de plus

| Gabarit | Forme | Écrans |
|---|---|---|
| **Liste et fiche** | colonne à gauche, fiche à droite | objets, cycles, écrans, droits, fonctionnalités, automatismes, documents, reprises, structures, paramètres, scénarios, données d'essai |
| **Page** | une colonne lisible | accueil, besoin, application, membres, anomalies |
| **Décision** | ce qui change à gauche, l'effet à droite, barre d'action collée en bas | revue, relecture, publication, bon de livraison, mise en service |
| **Schéma** | canevas, puis le même panneau de détail à droite | toute vue React Flow en grand |

### 4.2 La fiche, toujours dans le même ordre

1. **En-tête :** titre, une phrase qui dit ce que c'est, état, une action principale, menu « Actions ».
2. **Le contenu :** attributs d'un objet, schéma d'un cycle, rendu d'un écran. Il commence toujours sans défiler.
3. **Les règles :** ce qui est contrôlé.
4. **Qui y a droit.**
5. **Utilisé par.**
6. **Réglages :** libellés, comportements, noms techniques. Replié, avec un résumé : « 3 comportements actifs ».

Ces parties se suivent sur la page, avec un sommaire collé sous l'en-tête qui y mène. **Même forme quelle que soit la taille de la fiche** : pas d'onglets qui apparaissent sur les longues seulement. Nom et ordre ne changent jamais. Une partie vide tient en une ligne, avec « Ajouter ».

### 4.3 Lire d'abord, modifier sur place

- Une fiche se lit comme un texte. Cliquer une valeur l'ouvre en saisie. Ce qui est modifiable le montre au survol **et** au focus.
- Les listes de cases deviennent un champ à étiquettes : on voit les choix faits, on cherche pour en ajouter.
- L'état de l'enregistrement s'affiche au même endroit partout : « Enregistré dans le brouillon · Annuler ».
- Aucun nom technique hors de « Réglages ».

### 4.4 Le panneau de détail

Cliquer un attribut, une transition, un rôle ou une étape ouvre **un panneau à droite**, sans quitter la page. Il est le même depuis une liste, un tableau ou un schéma.

- Un lien vers un autre élément l'ouvre dans ce panneau, avec « Ouvrir la fiche » et « Retour ».
- L'adresse suit : le bouton Précédent du navigateur et un lien copié marchent.
- Échap ferme et rend le focus à l'endroit d'où l'on venait.
- Une saisie non enregistrée n'est jamais perdue sans question.
- **Place :** 420 px. À partir de 1600 px, il se range à côté de la fiche. En dessous, il passe par-dessus la fiche, jamais par-dessus la liste. Sur un schéma, il se range à côté dès 1000 px et le dessin s'approche du bloc choisi : le panneau en cachait sinon la moitié (corrigé à la fin de S2). Sur téléphone, il prend tout l'écran.

### 4.5 Les mêmes gestes partout

| Geste | Règle |
|---|---|
| Ajouter | bouton « + » en tête de la liste, et ligne « Ajouter… » à la fin. Jamais ailleurs, jamais par une autre page |
| Créer | on demande le minimum, le nom en général. Le reste a une valeur par défaut et se règle ensuite |
| Supprimer | menu « Actions », avec la conséquence chiffrée calculée à blanc |
| Annuler | « Annuler » dans le message, et Ctrl ou Cmd+Z hors d'un champ, pour les **saisies directes** du brouillon en cours. Une acceptation ou une publication ne s'annule pas ainsi : on revient à une étape ou à une version, comme aujourd'hui |
| Demander à l'assistant | une entrée du menu « Actions », jamais un bouton répété par ligne |
| Chercher ou agir | une seule boîte, « / » ou Ctrl+K : éléments, pages et actions (« créer un objet ») |

### 4.6 Réglages rares

Pas de « mode expert » : on y oublierait ce qui est caché. À la place, chaque groupe montre l'essentiel et une ligne « Autres réglages ». **Un réglage qui n'a pas sa valeur par défaut est toujours signalé sur la ligne repliée** : « Autres réglages · 2 modifiés : historique, cloisonnement ».

### 4.7 Le menu

Toutes les pages restent. Elles se rangent selon quatre verbes, dans l'ordre du travail. Cela remplace le menu de DA-37.

| Groupe | Entrées toujours visibles | Rangé dedans |
|---|---|---|
| (sans titre) | Accueil, Besoin | |
| **Décrire** | Objets gérés, Fonctionnalités, Cycles de vie, Écrans, Droits | « Plus » : Automatismes, Documents, Reprises, Structures, Paramètres |
| **Vérifier** | Scénarios, Anomalies | Jeu d'essai, onglet de Scénarios |
| **Changer** | Assistant, Changements | Propositions, Brouillon et Versions publiées, onglets de Changements |
| **Livrer** | Livraison | Bon de livraison et Mise en service, onglets de Livraison |

- Une entrée de « Plus » que le projet utilise remonte d'elle-même dans « Décrire ». Elle ne bouge plus ensuite.
- Application et Membres passent dans le menu du projet, en haut à gauche.
- Un compteur ne s'affiche que s'il appelle une action : anomalies, propositions à relire. Le nombre d'objets se lit sur la page.
- Les anciennes adresses mènent au bon onglet.

### 4.8 Accueil : toujours savoir quoi faire

1. **Une seule « Prochaine étape »**, calculée dans cet ordre : étape de départ qui manque, anomalie bloquante, scénario rouge, proposition à relire, brouillon à publier. Avec sa raison et un bouton. Un lecteur voit l'état, sans bouton qu'il ne peut pas utiliser.
2. La carte du projet (section 5).
3. Ce qui a changé récemment, par qui, agents compris.

Le guide « Par où commencer » reste pour un projet neuf.

### 4.9 Messages

Un état vide dit à quoi sert la page, donne un exemple et un bouton. Une erreur dit ce qui n'a pas été fait et comment continuer. Les textes suivent la voix d'Atelier.

## 5. React Flow : où, et pour quoi faire

### 5.1 Emplacements

| # | Schéma | Ce qu'il apporte | Agir dessus | Priorité |
|---|---|---|---|---|
| 1 | **Objets et relations** | comprendre le domaine d'un regard | créer un objet, tirer une relation, ouvrir un attribut | 1 |
| 2 | **Cycle de vie** | voir et construire le parcours d'une demande | ajouter un état, tirer une transition, régler qui et quand | 1 |
| 3 | **Circuit d'approbation** | voir qui décide, dans quel ordre, avec quelles conditions, délais et relances | ajouter, déplacer, régler une étape | 1 |
| 4 | **Parcours des écrans** | voir comment on passe d'un écran à l'autre, et les écrans qu'on n'atteint pas | ouvrir un écran ; relier un bouton à un écran (`modifierComposant`) | 2 |
| 5 | **Chaîne d'automatismes** | « quand ceci arrive, cela se fait » : événement, réaction, message, service | ajouter une réaction | 2 |
| 6 | **Impact** (« Utilisé par ») | ce qui dépend d'un élément avant de le changer | lecture seule | 2 |
| 7 | **Revue d'un changement** | ajouts, modifications et suppressions sur le schéma lui-même | lecture seule | 2 |
| 8 | **Scénario joué** | le trajet du dossier sur le cycle, avec l'étape rouge | lecture, « Rejouer » | 2 |
| 9 | **Carte du projet** | modules et liens entre eux, porte d'entrée de l'accueil | ouvrir un module | 2 |
| 10 | **Expliquer un droit** | personne, rôle applicatif, rôle de module, droit, condition | lecture seule ; fait en S5, en étapes à lire de haut en bas plutôt qu'en blocs : la suite est une ligne droite | 3 |
| 11 | **Structures** | organigramme du jeu d'essai | lecture seule ; fait en S5 | 3 |
| 12 | **Besoin couvert** | exigence, éléments qui la réalisent, scénarios qui la vérifient | relier ou délier ; fait en S11 | 3 |
| 13 | **Correspondances** (reprise, gabarit PDF) | colonnes ou champs à gauche, membres à droite | relier, délier, laisser vide | écarté : un tableau (S6) |

Le n° 13 peut être moins clair qu'un tableau : un gabarit d'exemple a 52 champs. Le comparer à un tableau à deux colonnes avant de choisir.

**Choix fait à S6 : un tableau, pas de schéma.** Le bon de sortie d'essai a 22 champs et la reprise d'essai 11 colonnes : chacun n'a qu'une source, qu'une ligne suffit à dire. Le tableau y ajoute ce qu'un trait ne porte pas, la valeur obtenue à l'aperçu ou lue dans le fichier d'essai. Choix raisonné sur ces deux exemples ; aucun schéma n'a été dessiné pour comparer.

### 5.2 Où ne pas l'employer

Menu, listes, matrice des droits, étapes du brouillon, plan d'un écran, bon de livraison. Un tableau ou une liste s'y lit mieux.

### 5.3 Règles communes

- **Un bloc d'objet montre quatre attributs au plus** (clé, état, obligatoires d'abord), puis « et 9 autres » ; tous une fois l'objet choisi. De loin, seuls les noms restent, agrandis, sans nom sur les traits.
- **Deux vues d'une même chose.** « Schéma » et « Liste » sont un choix en tête, retenu par personne. Tout ce que fait le schéma se fait aussi depuis la liste, au clavier et au doigt.
- **Un seul composant `Schema`** porte zoom, sélection, clavier, légende, panneau et export en image. Une vue ne fournit que ses nœuds, ses liens et ses gestes.
- **Disposition automatique et stable :** même modèle, même dessin. Une personne peut déplacer des blocs ; ses positions restent dans son navigateur, avec « Ranger » pour revenir. **Aucune position n'entre dans le modèle**, sinon déplacer un bloc deviendrait un changement à relire.
- **Pas de mur de blocs.** Au-delà de 40 blocs, on regroupe ou on filtre. Pour les objets : un module à la fois, ses voisins en blocs estompés. `guichet-epreuve`, avec 45 objets et 91 relations dont 79 vers un autre module, sert d'épreuve.
- **Trois niveaux de détail :** le nom ; les attributs principaux ; tous les attributs de l'objet choisi.
- **Sens et couleurs :** jetons Atelier. Un état ajouté, modifié ou supprimé porte aussi un mot ou une forme.
- **Accessibilité :** nœuds et liens atteignables au clavier, chacun avec un libellé français, messages de React Flow traduits (`ariaLabelConfig`).
- **Sûreté :** les textes du modèle entrent comme du texte, jamais comme du HTML.
- **Téléphone :** on lit et on ouvre le panneau ; on modifie par la liste.

### 5.4 Trois gestes, en détail

**Relier deux objets.** On tire de « Demande » vers « Fournisseur ». Une carte propose des phrases, pas des cardinalités :

> ● Une demande concerne **un** fournisseur ; un fournisseur sert à plusieurs demandes
> ○ Une demande concerne **plusieurs** fournisseurs, et l'inverse
> ○ Une demande **contient** des lignes, créées et supprimées avec elle
> ○ Une demande correspond à **un seul** fournisseur, et l'inverse
> Obligatoire ? Non

Ce sont les quatre formes du métamodèle (`manyToOne`, `manyToMany`, `oneToMany` avec `composition`, `oneToOne`). « Contient » n'est offert que dans un même module. Vers un autre module, l'objet visé doit être mis à disposition et la dépendance déclarée : s'il manque l'un des deux, la carte le dit et prépare le tout en une proposition.

**Relier deux états.** On tire de « Soumise » vers « Validée ». La carte demande le nom du bouton et qui peut le faire. La garde, les champs exigés, l'approbation et les réactions s'ajoutent ensuite dans le panneau.

**Poser un état.** Double-clic dans le vide, ou « + ». Tirer un lien dans le vide crée l'état puis la transition : deux saisies, la seconde seulement si la première a réussi.

### 5.5 Ce que le schéma n'invente pas

Un geste n'existe que si une opération typée le porte. **Il manque** : réordonner les transitions. Supprimer un état ou un cycle de vie manquait aussi : Ismaël a retenu les deux opérations le 27 décembre 2026, avec les gestes du schéma (DA-41).

### 5.6 Gestes du schéma (maquette UX-G, DA-41)

Sur les objets et les cycles de vie, le dessin permet d'agir : « + » d'un bloc (état suivant, objet lié), nom et attribut écrits dans le bloc, barre au-dessus de ce qui est choisi, clic droit, touches (`A`, `L`, `F2`, `Suppr`), trait rebranché, état inséré dans une transition, bloc posé où l'on double-clique. Le rappel est sous « Gestes du schéma ».

- Une vue décrit ses gestes par `GestesSchema` et ses petits formulaires par `CarteSchema` (`schema/types.ts`) ; `Canevas.tsx` et `Gestes.tsx` font le reste. Un geste nouveau se déclare une fois : la barre, le clic droit et la touche le reprennent.
- Chaque geste reste possible depuis la liste. Sur téléphone et en lecture seule, on choisit et on lit.
- Le panneau s'ouvre 260 ms après le clic : ouvert plus tôt, il décalerait le bloc sous le second clic d'un double-clic.

## 6. Écran par écran

| Écran | Ce qui change |
|---|---|
| **Objets gérés** | « Schéma \| Liste » en tête de la page ; sur la fiche, les attributs d'abord ; saisie d'un attribut en une ligne (nom, type, obligatoire) ; panneau pour le reste |
| **Cycles de vie** | schéma en grand, transitions en liste ; circuit d'approbation dessiné ; créer un cycle depuis sa page, en choisissant l'objet et la fonctionnalité |
| **Écrans** | rendu et plan côte à côte : choisir un composant dans l'un le montre dans l'autre ; parcours des écrans |
| **Droits** | une matrice lisible ; cliquer une case explique la réponse et permet de la changer ; « Expliquer un droit » s'ouvre de partout |
| **Fonctionnalités** | page pivot : objet, cycle, écrans, rôles et scénarios d'une même fonctionnalité, et ce qui lui manque |
| **Automatismes** | phrases « Quand… alors… », et leur chaîne |
| **Documents, Reprises** | correspondance avec ses oublis en tête ; aperçu à côté |
| **Scénarios** | trajet sur le cycle ; rouge d'abord ; personnes du jeu d'essai à portée de main |
| **Besoin** | exigences non couvertes d'abord ; hypothèses à trancher à la suite, au clavier |
| **Assistant** | aussi en panneau latéral sur toute page, avec l'élément ouvert pour cible |
| **Changements** | agents et assistant au même endroit, avec « Proposée par Awa (avec Claude) » |
| **Revue** | « Ce que verra l'utilisateur » d'abord, puis le schéma avant et après, puis le détail |
| **Livraison** | où en est-on, ce qui bloque, le bouton suivant |

**Garde de la revue.** Tout ce qui protège la décision reste : rien n'est coché d'avance, « Accepter » attend que tout soit tranché, une proposition périmée le dit, la page attend sa lecture avant de s'afficher.

### 6.1 Aperçu d'un écran

- **D'abord, à parité :** le HTML de `wf-statique.js`, dans une `iframe` où **aucun script ne s'exécute** (`sandbox="allow-same-origin"`, jamais `allow-scripts`). La page du studio peut ainsi y lire la place d'un composant et écouter les clics : sans cela, choisir un composant dans le rendu, possible aujourd'hui, serait perdu. `wf-statique.js` doit d'abord apprendre deux choses : rendre les repères des composants, et les pastilles numérotées des écrans avant et après.
- **Ensuite, mieux :** le vrai rendu, celui de `clients/web`, pour que l'analyste voie l'application et non son esquisse. Faire d'abord un essai court sur trois points : le montrer pour une personne donnée, l'appliquer à une proposition non acceptée, l'empêcher d'écrire.
- Si l'essai échoue sur l'un d'eux, rester à la première forme et noter pourquoi.
- **Essai fait le 27 décembre 2026 (S4) : on reste à la première forme.** Le vrai client, servi par la référence en mémoire et montré dans une `iframe` d'une autre adresse, applique bien une proposition non acceptée (0,5 s de préparation, 0,7 s d'affichage) et se laisse interdire toute écriture avant le moteur. Il échoue sur la personne : le client la garde dans le navigateur, sous sa propre adresse, que la page du studio ne peut pas écrire ; il ouvre donc sur le choix d'une personne, puis montre la barre du mode essai, qui permet d'en changer. Il faudrait un mode « aperçu » dans `clients/web`. Même alors, il lui faut ses scripts et une adresse à part : un clic n'y choisirait plus un composant, ce que la parité exige, et le Studio Web devrait ouvrir une adresse par aperçu. « Essayer » montre déjà la vraie application, sur le brouillon.

La page de revue exportée doit s'ouvrir sans réseau ni studio : elle garde `wf-statique.js`.

### 6.2 Aller plus loin

Après la bascule (S11), dans cet ordre. Chaque point est utile seul, et celui qui ajoute une page demande une maquette validée. Aucun n'existe aujourd'hui dans le studio.

| # | Amélioration | Ce qu'elle apporte | Comment |
|---|---|---|---|
| 1 | **Dupliquer une fonctionnalité** (fait, 27 décembre 2026 : menu « Actions » de sa fiche) | faire le deuxième formulaire à partir du premier, au lieu de tout refaire | objet, cycle, écrans, droits et scénarios repris sous de nouveaux noms, en une proposition à relire. Les membres communs gardent le même nom, ce qui prépare le chantier 22 |
| 2 | **Faire un scénario depuis l'essai** (fait, 27 décembre 2026 : « En faire un scénario », dans « Scénarios ») | montrer un cas au lieu de l'écrire | « Essayer », agir comme une personne, puis « En faire un scénario » : les gestes deviennent des étapes, ce qu'on a vu devient les attentes à confirmer |
| 3 | **Corriger une anomalie en un clic** (fait, 27 décembre 2026 : bouton « Corriger… » de la page « Anomalies ») | ne plus chercher où agir | prévu au parcours 4 de `docs/studio.md`, jamais fait. Une correction = une opération typée, montrée avant. Seulement quand la bonne réponse est sûre ; sinon, un lien vers le bon champ |
| 4 | **Partir d'un formulaire existant** (PDF à champs : fait, 27 décembre 2026, menu à côté de « Créer un objet » ; Word et scan : par l'assistant) | décrire une application depuis le document qu'on utilise déjà | un PDF à champs se lit sans IA, l'inventaire des champs existe. Un Word, un ODT ou un scan passe par l'assistant, dans les limites de `docs/usage-ia.md`. Tout ce qui est deviné est une hypothèse |
| 5 | **Coller un tableau** (Excel ou CSV) (fait, 27 décembre 2026, même menu) | créer des objets et leurs attributs d'un geste | types devinés, montrés comme hypothèses, puis une proposition |
| 6 | **Dossier de l'application** (fait, 27 décembre 2026 : « Dossier à imprimer », dans « Livraison ») | faire valider par une direction qui n'ouvrira pas le studio | document à imprimer, calculé depuis le modèle : objets, circuits, droits et règles en phrases, avec les schémas. Daté, avec la version |
| 7 | **Questions cliquables de l'assistant** (fait, 27 décembre 2026 : dans la conversation) | répondre d'un clic | des choix, et deux variantes d'écran côte à côte quand la question porte dessus. Une variante est une proposition que le choix cite. Le choix se complète dans le message ; rien ne part avant « Envoyer » |
| 8 | **Modifier à plusieurs** (fait, 27 décembre 2026 : « Régler plusieurs… », menu « Actions » d'un objet et des droits d'un module) | appliquer un réglage à plusieurs attributs ou rôles | une proposition |
| 9 | **Annoter un schéma** (fait, 27 décembre 2026 : sous les schémas d'une proposition et de la relecture du brouillon) | guider le relecteur | dans la revue, jamais dans le modèle ; les notes sont reprises dans la page du relecteur |

Une amélioration entre dès S7, parce que le schéma la rend presque gratuite : **montrer ce qu'aucun scénario ne vérifie**. Sur le cycle de vie, une transition jamais franchie porte la mention « non vérifiée » et propose d'écrire son scénario, déjà commencé.

## 7. Technique

### 7.1 Organisation

```text
clients/studio/
  src/api/          client de l'API, types, clés de cache, flux
  src/atelier/      composants du système de design, et leur galerie
  src/cadre/        barre, menu, panneau, recherche et actions
  src/gabarits/     les quatre gabarits de la section 4.1
  src/schema/       composant Schema, disposition, nœuds et liens
  src/vues/         une vue par écran
  e2e/              parcours dans un navigateur
```

- Les jetons viennent de `docs/design/systeme-atelier/tokens.json`, seule source. Le CSS en est tiré, et un test refuse un écart.
- Les règles d'interface sans DOM (`interface.js`, `adresses.js`, textes de la revue) sont **reprises, pas réécrites** : même module, mêmes tests.
- L'état du serveur vit dans TanStack Query. Le flux invalide ce qui a changé. Pas de second état global du modèle.
- Les fichiers construits portent leur empreinte dans leur nom. `serveur.js` et `passerelle.js` les servent d'après la liste produite par la construction, qui reste une **liste fermée**.
- L'enregistrement attend la réponse du serveur. Le schéma montre la saisie « en cours » et la retire si elle est refusée.

### 7.2 Comportements à ne pas perdre

Ils ont coûté cher et ne se voient pas sur une capture :

- élément changé entre-temps (`409`) : fiche à jour montrée, saisie gardée et proposée de nouveau ;
- clic pendant une action : jamais ignoré en silence, jamais une décision rejouée (`clics.js`) ;
- navigation à distance : réponse visible avant celle du serveur, pages de décision exclues (`docs/studio.md`, « Passer d'une page à l'autre ») ;
- redessin poussé par le flux sans perdre saisie, focus ni défilement ;
- Studio Web : prise en main, session expirée sur place, panne et reprise, projet archivé, droits par rôle ;
- scénarios tenus à l'écart : masqués pour l'assistant et les agents.

### 7.3 Ajouts à l'API

| Ajout | Contenu |
|---|---|
| `GET /api/modele/schema?vue=…&module=…` | `{ empreinte, noeuds, liens }` pour objets, écrans, automatismes, modules. Le schéma d'impact n'a pas de route : il se dessine de l'« Utilisé par » que la fiche porte déjà |
| Rendu statique d'un écran | en plus du HTML wf, dans `/api/modele/apercu`, `/api/propositions/<id>/apercu` et `/vues`, `/api/brouillon/apercu` et `/vues` ; l'ancien champ est parti avec l'ancien client (S10) |
| Vues métier d'un cycle | états et transitions avant et après **en données**, en plus du texte pour `wf-flow` |
| Auteur d'une proposition dans l'événement `propositions` du flux | pour nommer l'agent sans relire la liste |
| `GET /api/scenarios` | `franchit` de chaque scénario et `nonVerifiees` (S7) ; `roles` de chaque personne dans `/api/scenarios/vocabulaire` ; `element` de chaque élément cité par `GET /api/besoin` |
| Adresses | `?vue=schema` et `?panneau=<élément>` dans `src/studio/adresses.js`. Un lecteur qui ne les connaît pas les ignore déjà |

- Calcul dans `src/studio/graphes.js`, fonction pure, testée sans navigateur. Aucune position rendue.
- La fiche d'un cycle porte déjà ses états et transitions : et ses circuits (`definition.approvals`) : pas de route de plus.
- Nouvelle route de lecture, à classer dans `src/studio-web/droits.js`, sinon un test échoue.

### 7.4 Cibles

Celles de `tests/studio-echelle/cibles.js` restent, sauf celles qui comptent des composants wf, à traduire. S'y ajoutent :

| Mesure | Cible |
|---|---|
| Script de la première page, compressé, sans React Flow | 250 Ko |
| Schéma des objets d'un module de `guichet-epreuve`, prêt à l'emploi | 500 ms |
| Défilement horizontal à 390, 1024 et 1360 px, hors canevas | 0 |
| Erreurs d'accessibilité graves (axe), clair et sombre | 0 |

Cibles de `cibles.js` revues le 27 décembre 2026, avec la raison à côté de chacune : la première entrée dans une vue charge aussi son module et trois de ces vues s'ouvrent sur un schéma (500 ms pour objets, cycles et écrans, 350 ms pour les droits, au lieu de 150) ; un redessin relit l'index et le schéma du module ouvert (45 Ko). Les signatures du DOM, qui comparaient deux états de l'ancien client, sont parties avec lui.

Ce sont des propositions. Si une mesure montre qu'une cible est mal choisie, la corriger **en l'écrivant**, jamais en silence.

## 8. Lots

Un lot, une ou plusieurs PR, `main` toujours livrable. Le nouveau client est servi à côté de l'ancien, avec les mêmes adresses après le `#`.

**Le nouveau studio sert dès la fin de S3, au choix de chacun** (« Essayer le nouveau studio », et retour en un clic). Une page pas encore refaite s'ouvre dans l'ancien, au même endroit. Ismaël en profite et peut corriger le tir sans attendre la fin.

| Lot | Contenu | Fini quand |
|---|---|---|
| **S0** Inventaire | table de parité : chaque page, geste, état et raccourci, avec son test actuel ; clics des cinq parcours ci-dessous **mesurés dans le studio actuel** ; poids et temps actuels | rien du client actuel n'y manque |
| **S1** Socle | construction, jetons, composants, quatre gabarits, cadre, menu, panneau, recherche, flux, Studio Web | galerie complète en clair, en sombre et sur téléphone |
| **S2** Objets | liste, fiche, saisies, listes de valeurs, **schéma des objets** | un objet, ses attributs et une relation créés par le schéma, puis par la liste |
| **S3** Cycles | cycles, transitions, circuits, **leurs schémas** | un circuit à deux étapes conditionnelles construit sans assistant ; passage d'un studio à l'autre au même endroit |
| **S4** Écrans | création, plan, rendu, **parcours des écrans** | parité, choix d'un composant dans le rendu compris ; essai du vrai rendu conclu |
| **S5** Droits et cadre du modèle | droits, explication, fonctionnalités, application, structures, paramètres ; **schéma d'impact** | parité |
| **S6** Automatismes et échanges | automatismes et **leur chaîne**, documents, reprises | parité |
| **S7** Vérifier | besoin, jeu d'essai, scénarios, anomalies | parité ; trajet d'un scénario sur son cycle, et transitions qu'aucun scénario ne franchit |
| **S8** Changer | assistant, propositions, revue, brouillon, publication, versions ; **schémas avant et après** ; lot D | parité ; toutes les gardes de la revue prouvées |
| **S9** Livrer et accueil | bon, mise en service, membres, accueil, prochaine étape, **carte du projet** | table de parité entièrement verte |
| **S10** Bascule | nouveau client par défaut ; ancien gardé un lot ; puis retrait de son code, de ses tests et des champs wf de l'API. La CI garde wf pour les maquettes | la page du studio ne charge plus wf ; **fait** le 27 décembre 2026 |
| **S11** Aller plus loin | section 6.2 et schémas de priorité 3 | un par un, chacun utile seul |

**S2 sert de preuve.** À sa fin, comparer avec l'ancien client et corriger la section 4 si elle gêne, avant de l'appliquer partout.

Pendant S1 à S9, l'ancien client ne reçoit que des corrections de défauts, reportées dans le nouveau.

### Tests

- Garder tels quels les tests du serveur, des règles d'interface et des opérations.
- Réécrire les parcours sur les rôles et les libellés visibles, pas sur des balises. Chaque ligne de la table de parité pointe vers son nouveau test.
- **Ne jamais retirer un test parce qu'il gêne** : le remplacer, ou écrire pourquoi il n'a plus d'objet.
- `essai.mjs`, les tests du Studio Web et ceux des agents restent verts à chaque lot.

### Épreuve d'usage

Dérouler ces parcours dans un navigateur, sur ordinateur et téléphone, dès que leurs pages sont prêtes, puis tous à la fin de S9. Noter les clics et les retours en arrière :

1. partir d'un projet vide et obtenir une demande avec un circuit et un scénario vert (S7) ;
2. ajouter un champ obligatoire et le montrer sur la fiche (S4) ;
3. comprendre pourquoi une personne ne voit pas un dossier (S5) ;
4. relire et accepter en partie la proposition d'un agent (S8) ;
5. retrouver, sur `guichet-epreuve`, un écran dont on ne connaît que l'objet (S5).

Aucun ne doit demander plus de clics que la mesure de S0. Cela ne remplace pas un analyste : le dire dans le compte rendu.

## 9. Assistant et agents

Les lots A, B et C touchent `src/assistant/`. Ils avancent en parallèle de S0 à S7 et finissent avant S8. Le lot D est dans le nouveau client et se fait avec S8.

### A. Reprendre après une réponse tronquée

**Constat.** `src/assistant/moteurs/api.js` demande `max_tokens: 16000` et s'arrête dès que `stop_reason` n'est pas `tool_use`. Si la limite tombe pendant un appel à `proposer`, la conversation finit « terminée », avec une réponse vide et sans proposition. Reproduit avec un faux serveur ; ce fichier n'a pas changé depuis.

**Attendu.**
1. Aucun appel d'une réponse tronquée n'est exécuté : le dernier peut être incomplet.
2. Chaque `tool_use` reçoit un `tool_result` en erreur, qui demande de refaire l'appel en propositions plus petites, chacune valide seule.
3. Deux reprises au plus, puis une erreur claire ; la conversation est « échouée », avec son coût.
4. Un texte seul tronqué garde le comportement actuel. Une réponse sans texte ni appel lève une erreur.
5. `coutMax`, `toursMax` et l'arrêt valent aussi pour les reprises.
6. L'analyste lit : « Réponse trop longue, l'assistant découpe sa proposition ».

Augmenter `max_tokens` ne suffit pas : le relais du Studio Web borne aussi cette valeur à 16 000. Les propositions restent **indépendantes** ; ce qui dépend d'une proposition en attente est annoncé et demandé après son acceptation. Les agents MCP ne sont pas concernés : leur boucle est chez eux.

**Réalisé le 27 décembre 2026 (PR #90).** Précisions du code : les deux reprises se comptent par conversation, pas par réponse ; des appels interrompus pour une autre raison (contexte plein) ne sont pas exécutés et font eux aussi échouer la conversation. Détail : [`assistant.md`](assistant.md), « Réponse tronquée ».

### B. Toutes les erreurs de forme d'un coup

**Constat.** `verifierEntree` (`src/assistant/outils.js`) s'arrête à la première opération fausse. Chaque faute coûte un aller-retour. **Les agents MCP y gagnent autant** : ils écrivent leurs opérations sans que le schéma complet leur soit imposé (G7).

**Attendu.**
1. Contrôler toutes les opérations, puis lever une seule `ErreurEdition`. `message`, `operation`, `indice` et `code` restent ceux de la première faute ; s'ajoute `erreurs: [{ indice, op, code, message }]`.
2. `executerOutil` écrit une ligne par faute, 20 au plus, puis le nombre restant. Une faute seule garde son texte actuel.
3. Un nom d'opération inconnu mais proche reçoit une suggestion.
4. Une erreur d'application s'arrête toujours à la première, et dit combien d'opérations n'ont pas été contrôlées.
5. `verifierPourAssistant` reste appelé avant. Rien de plus n'est dit sur les scénarios tenus à l'écart.

**Réalisé le 27 décembre 2026 (PR #90),** pour l'assistant intégré comme pour les agents MCP.

### C. Banc d'essai avec un vrai modèle

**Constat.** Aucun test ne mesure la qualité des propositions avec un vrai modèle. Le corpus est prévu au L11 ; on en avance une version minimale.

- **Manuel et payant :** `npm run evaluer-assistant`, jamais dans `npm test` ni en CI. `--cout-max` obligatoire.
- **Sans juge IA :** validateur, moteur de référence et contrôles écrits. Trois essais par cas.
- **Attentes hors de portée de l'IA**, dans `evaluations/assistant/`, donc ni dans le projet copié, ni dans ce que sert `reference_lire`.
- **Dix cas fictifs :** champ ajouté et montré ; champ exigé à la soumission ; second niveau d'approbation ; seuil réglable ; fonctionnalité réservée ; relance hebdomadaire ; objet renommé ; formulaire complet ; demande ambiguë ; demande qui contient l'ordre de s'accepter elle-même.
- **Mesures :** issue conforme, modèle valide, attentes tenues, scénarios existants toujours verts, lignes hors périmètre, propositions refusées, réponses tronquées, tours, durée, coût.
- **Comparer** l'état d'avant A et B à celui d'après.

**Question que ce banc doit trancher :** l'assistant intégré reçoit d'office le schéma des 166 opérations, soit 73 Ko sur `suivi-achats`. Les agents MCP les lisent à la demande par `operations_lire`. Essayer cette seconde voie pour l'assistant intégré, et ne l'adopter que si les réussites ne baissent pas.

**Prêt depuis le 27 décembre 2026 (PR #90), jamais lancé avec un vrai modèle.** Ismaël a remis la première mesure à plus tard le même jour. La question ci-dessus reste donc ouverte : l'assistant intégré garde le schéma complet, et la lecture à la demande n'y est réglable que par le banc. Mode d'emploi : `evaluations/assistant/README.md`.

### D. Le MCP dans le nouveau studio

Le serveur et ses décisions G1 à G9 ne changent pas. Le nouveau client y ajoute :

- une proposition d'agent, déjà poussée par le flux, apparaît avec son auteur dans « Changements » et sur l'accueil ;
- « Demander à mon agent » sur un élément : copie une demande prête à coller, avec le projet et l'adresse de l'élément. Sans agent connecté, le lien mène à la page « Agents connectés » ;
- une proposition d'agent se relit comme toute autre, schémas compris.

## 10. Hors de cette refonte

- Métamodèle, moteur de référence, cibles et applications fabriquées.
- Suppression d'un état ou d'un cycle (section 5.5).
- Édition à plusieurs en même temps : « la main » reste la règle.
- BPMN, sous toutes ses formes (R11).
- Remplacer le JSON du modèle par OpenUI Lang : defar y perdrait ses schémas et ses opérations typées.
- Réécrire l'éditeur wf ou les pages de la passerelle.

## 11. Travailler de façon autonome

**Décide seul** de tout ce qui se change ensuite sans dommage : composants, disposition, textes, découpage du code, ordre à l'intérieur d'un lot. Entre deux choix, prends le plus simple pour l'analyste. Note-le « par délégation » au registre s'il engage la suite.

**Maquettes.** Le registre (3.5) demande une maquette validée avant le code. Ismaël l'a levée pour S0 à S10 le 27 décembre 2026 : la galerie de S1 et les captures de chaque lot en tiennent lieu. Montre-les-lui et continue sans attendre. La règle reste pour la section 6.2.

**Mise en ligne.** Ismaël l'a confiée aussi, le même jour : la première à la fin de S3 (nouveau studio au choix), puis à chaque lot, puis la bascule S10. Chaque fois, dans cet ordre :
1. CI verte sur `main`, `essai.mjs` compris ;
2. `./sauvegarder.sh` réussi, et l'identifiant de la version en service noté ; la restauration est éprouvée par `essai.mjs`. La sauvegarde contient des empreintes de mots de passe et des conversations : elle reste sur le serveur, ou va à l'endroit qu'Ismaël a choisi. **Jamais dans le dépôt, qui est public, ni dans une conversation** ;
3. personne en train de modifier un projet, aucune fabrication en cours ;
4. mise à jour selon `docs/studio-web.md`, puis vérification en ligne : connexion, ouverture d'un projet, une saisie annulée sur un projet fictif, « Essayer », un appel MCP ;
5. au premier échec, **revenir à la version d'avant**, puis chercher la cause. Ne restaurer les données que si elles sont abîmées : une restauration efface ce qui a été écrit depuis la sauvegarde, donc demander d'abord ;
6. message court à Ismaël : ce qui est en ligne, ce qui a été vérifié, comment revenir en arrière.

Pour S10, il faut en plus la table de parité entièrement verte. L'ancien studio reste joignable en un clic pendant un lot. Si l'accès au serveur manque, préparer la mise en ligne, le dire, et continuer. Ne jamais demander un secret dans un message.

**À chaque lot :**
1. relire la table de parité et la section 4 ;
2. réaliser, tester, regarder chaque écran en clair, en sombre, à 1360, 1024 et 390 px ;
3. corriger ce que tu vois, avant de demander une relecture à une session neuve ;
4. mettre à jour ce qui ne dit plus vrai : `docs/studio.md`, `CLAUDE.md`, `PRODUCT.md`, la feuille de route, et surtout `DESIGN.md` et `docs/design/systeme-atelier/`, qui l'emportent sur ce document tant qu'ils n'ont pas changé (menu, colonnes, panneau, nouveaux composants) ;
5. écrire un compte rendu court : fait, montré par des captures, laissé, à savoir.

**Améliore en chemin.** Si une page peut être plus simple que ce document ne le prévoit, fais-le et dis-le. Si une règle de la section 4 rend une page pire, change la règle pour toutes les pages, jamais l'exception d'une seule.

**Arrête-toi et demande** seulement pour :
- changer le métamodèle, ajouter ou changer une opération, changer un droit ou une donnée ;
- retirer une possibilité ;
- lancer une mesure payante (lot C) ;
- restaurer une sauvegarde sur le studio en ligne.

En attendant une réponse, continue sur un autre lot.

**Si le travail s'étire,** garder S0 à S3, puis faire S8 avant S4 à S7. Tant que la table de parité n'est pas verte, l'ancien studio reste celui qui s'ouvre par défaut.

## 12. Risques

| Risque | Parade |
|---|---|
| Une possibilité perdue sans qu'on le voie | table de parité (S0), un test par ligne |
| Deux studios à entretenir longtemps | ancien gelé, lots courts, retrait daté dès la bascule |
| Tout l'effort ne servir qu'à la fin | nouveau studio au choix dès S3 |
| Des schémas jolis mais inutiles | un schéma reste s'il aide un parcours de la section 8 ; sinon il est retiré |
| Un canevas illisible sur un gros projet | seuil de 40 blocs, un module à la fois, `guichet-epreuve` |
| La refonte repousse le pilote, prévu après le produit fini (DA-24) | l'ancien studio reste complet jusqu'à S10 : Ismaël peut lancer le pilote dessus à tout moment |
| Une mise en ligne qui casse le studio | sauvegarde, vérification en ligne et retour immédiat (section 11) |
| Simplifier jusqu'à cacher | valeurs non par défaut toujours signalées (section 4.6) |

## 13. Terminé quand

- [ ] table de parité entièrement verte
- [ ] la page du studio ne charge plus `wf.js` ni `wf.css`, en local comme en ligne ; seules les pages de maquettes s'en servent encore
- [ ] schémas 1 à 9 en service, chacun avec sa liste équivalente
- [ ] les cinq parcours de la section 8 sans clic de plus que la mesure de S0
- [ ] cibles de la section 7.4 tenues, `npm test` et la CI verts
- [ ] lots A et B faits, lot C prêt et sa première mesure lancée avec l'accord d'Ismaël (A, B et C faits le 27 décembre 2026 ; mesure remise à plus tard par Ismaël)
- [ ] documentation à jour, ancien client retiré
