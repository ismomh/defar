# Créer un écran et un scénario dans le studio, sans l'assistant

> **Statut :** proposée le 22 décembre 2026, **en attente de la validation d'Ismaël. Aucun code avant elle.** Seule la création d'un écran tout sur une page (disposition A) est déjà validée ([DA-28](decisions/registre.md)).
> **Origine :** seconde moitié de DA-26. Brief [UX-S](design/ux-s/README.md), [maquette UX-S](design/maquettes/UX-S/README.md) rendue le 22 décembre 2026.
> **Périmètre :** le studio et l'outillage. Ni le métamodèle, ni le contrat d'API, ni les cibles ne changent. Ce qui est dit du code a été lu ou essayé sur `gestion-salles` et `guichet-epreuve` le 22 décembre 2026.

## 1. En bref

- La maquette tient : ses deux parcours s'écrivent avec le modèle d'aujourd'hui. Douze points la contredisent et se corrigent dans la réalisation (section 2) ; aucun ne demande de la redessiner en entier.
- **Écrans : aucune opération typée ne manque.** Il manque une fonction qui déduit un écran complet des choix de l'analyste, et la surface.
- **Scénarios : cinq opérations manquent** (modifier, supprimer ; modifier, déplacer, retirer une étape), ainsi qu'un compte rendu détaillé de l'exécuteur.
- Un point de confidentialité est à traiter d'abord : le journal des saisies est joint aux messages envoyés à l'assistant. Sans précaution, écrire un scénario tenu à l'écart lui en donnerait le titre.
- Recommandation sur les quatre points : oui à la vue « Scénarios », oui aux deux composants, oui au nouveau fond de sélection, et ce chantier **tout de suite**, en deux livraisons (section 9).

## 2. Relecture de la maquette

### 2.1 Ce qui contredit le modèle, le validateur ou l'édition directe

| | Dans la maquette | Ce qu'il en est | Ce que je propose |
|---|---|---|---|
| **R1** | Le formulaire créé n'a que les boutons du cycle de vie ; celui de « Dépense » n'a aucun bouton | Personne ne pourrait enregistrer un brouillon. Le validateur ne le signale pas | « Enregistrer » d'office dans tout formulaire de saisie, « Supprimer » proposé. Avertissement du studio s'il n'y a ni « Enregistrer » ni bouton du cycle |
| **R2** | L'assistant de saisie peut n'avoir qu'une étape, et n'a pas de bouton final | Deux erreurs du validateur (`assistant-structure` : de 2 à 10 étapes ; `assistant-sans-fin`) | Deux étapes au départ, « Abandonner » et « Enregistrer » d'office ; la création attend tant qu'une étape est vide |
| **R3** | Une colonne de liste a un libellé, « Visible pour » et une condition | Une colonne n'est qu'un chemin dans une liste (`bind`) : elle n'a ni libellé, ni rôle, ni condition. Le libellé vient de l'objet, la visibilité des droits sur le champ | Pour une colonne : ordre, filtre, retirer, plus deux liens, « Changer le libellé dans l'objet » et « Qui voit ce champ » |
| **R4** | Dans un module sans objet, le tableau de bord reste possible | Un indicateur compte des enregistrements : sans objet, l'écran serait vide. C'est aussi une erreur de mon brief | Aucune forme possible, un seul bouton : « Ajouter un objet » |
| **R5** | « Le nom technique se corrige ensuite sur la fiche de l'écran » | Le renommage tracé ne connaît ni les écrans ni les scénarios | Il se corrige **avant** la création, dans le détail replié ; ensuite, il se lit seulement |
| **R6** | Un titre déjà pris bloque la création | Le modèle n'impose que l'identifiant, unique dans le **module**, pas dans la fonctionnalité | Garder le refus dans une même fonctionnalité ; ailleurs, le titre passe et l'identifiant reçoit un suffixe |
| **R7** | « avis envoyé à Moussa » est vrai s'il figure parmi les destinataires, et chaque avis constaté a sa case | Le scénario compare l'ensemble **exact** des avis (`notified`), comme celui des décideurs (`awaiting`). Cocher un avis sur deux rendrait le scénario rouge | Une seule attente, en bloc : « avis envoyés à Awa et Mariama, et à personne d'autre » |
| **R8** | Quatre raisons de refus | Le moteur en connaît une vingtaine. Selon ses droits, Fatou reçoit « ne peut pas déclencher » (`transition-forbidden`) ou « ne voit pas cet enregistrement » (`not-found`) | La liste propose les raisons possibles pour l'action choisie, et les règles nommées de l'objet (section 6.3) |
| **R9** | Un scénario vide existe dans la liste | Le schéma demande au moins une étape | Le titre et la première étape s'enregistrent ensemble ; avant, l'amorce reste dans la page, qui le dit |
| **R10** | L'enregistrement s'appelle « la demande » | Le nom doit être de la forme `la-demande` | Le nom se saisit en clair et se range sous cette forme ; il se relit « la demande » (les accents sont perdus) |
| **R11** | « En cours, étape 2 sur 3 », rythmé par une minuterie | Un scénario de `guichet-epreuve` se joue en 130 à 190 ms, d'un bloc ; les 126 en 1,4 s | « En cours » sans compteur, puis le résultat. Un compteur serait inventé |
| **R12** | « Ouvrir l'éditeur » sur un composant protégé | Le studio ne lance pas l'éditeur de wireframes (conception de l'édition directe, section 7) | Garder la commande d'export et d'import, comme aujourd'hui |

### 2.2 Ce qui manque

- **Écrans.** La recherche dans une liste (texte cherché). Dans un tableau de bord : le choix entre un chiffre et un graphique, et la règle qui restreint les données, demandés par le brief. Pour un calendrier : ce qui s'affiche sur chaque élément, sa couleur, l'écran ouvert. Les droits **sur l'objet** : « Donner l'accès » ouvre la fonctionnalité, mais une personne sans droit sur l'objet verrait un écran vide.
- **« Liste et fiche ».** Depuis L5-1, une liste dont la ligne ouvre un formulaire du même objet affiche déjà la fiche à côté. Cette forme ne sert donc plus qu'au traitement à la chaîne avec une fiche réduite. La vignette doit le dire, sinon l'analyste la choisira pour une mauvaise raison.
- **Scénarios.** La situation de départ (date, données ajoutées, paramètres, réponses simulées), que des scénarios existants portent ; les valeurs attendues autres que le total ; le rattachement aux parties à développer (`covers`), sans lequel le validateur avertit et le rang 5 de la fabrication manque de preuve.
- **Périmé.** Une seule empreinte couvre aujourd'hui tous les scénarios : modifier l'un rendrait tous les autres « à rejouer » (section 7.3).
- **Rendu.** L'image de gauche est le schéma de l'écran, pas l'application. Un mot doit le dire, avec « Essayer l'application » à côté.

### 2.3 Ce qui est juste et que je garde

La disposition A ; l'objet avant la forme ; les formes impossibles visibles avec leur raison ; les obligatoires oubliés signalés sans bloquer (le validateur ne le fait que pour l'assistant de saisie) ; le déplacement au clavier ; rien de coché d'office parmi les constats ; aucune correction de l'attente en un geste après un rouge ; la suppression d'une étape citée plus bas annoncée ; la lecture seule pendant que l'assistant prépare des changements.

## 3. Opérations typées

### 3.1 Écrans : tout existe

| Geste | Opérations existantes |
|---|---|
| Créer un écran, avec celui qui va avec et son entrée de menu | `ajouterEcran` (une ou deux fois), `ajouterEntreeMenu`, `ajouterGroupeMenu` |
| Données visibles par une règle nouvelle | `ajouterRegle`, puis l'écran |
| Donner l'accès | `accorderFonctionnalite` ; les droits sur l'objet restent dans la matrice |
| Ajouter une section, un onglet, un tableau, un bouton, un champ | `ajouterComposant` |
| Déplacer, régler, retirer | `deplacerComposant`, `modifierComposant`, `retirerComposant` |

Une création est **une seule saisie** : une opération et sa suite, tout ou rien, annulée d'un geste. Vérifié : gardée par la fiche de la fonctionnalité, elle admet déjà toutes ces opérations.

### 3.2 Scénarios : cinq opérations nouvelles

`ajouterScenario` et `ajouterEtape` existent. S'ajoutent à la liste fermée :

| Opération | Effet | Refus |
|---|---|---|
| `modifierScenario` | titre, description, éléments couverts, tenu à l'écart ; jamais l'identifiant ni les étapes | scénario introuvable ; pour l'assistant, `holdout` |
| `supprimerScenario` | retire le scénario ; s'il était le dernier, retire le fichier, qui ne peut pas être vide | scénario introuvable |
| `modifierEtape` | remplace l'étape à sa position ; si elle renomme son enregistrement, les étapes suivantes suivent | `position-perimee` |
| `deplacerEtape` | change son rang | `position-perimee` ; `etape-dependante` si elle passerait avant celle qui crée son enregistrement |
| `retirerEtape` | retire l'étape | `position-perimee` ; `derniere-etape` : « supprimez le scénario » |

- Une étape se désigne par sa position **et** l'étape attendue, comme une étape de circuit : deux fenêtres ne s'écrasent pas.
- Dupliquer est un `ajouterScenario` composé par la page. La copie d'un scénario tenu à l'écart l'est aussi.
- Supprimer annonce qui cite le scénario : une exigence, une hypothèse, l'approbation d'un document. Les liens d'exigence se retirent dans la même saisie ; le reste devient une anomalie, dite avant de confirmer.
- L'assistant les reçoit aussi, avec les gardes de la section 8. Une attente qu'il modifie ou retire est **signalée** dans la revue : il pourrait sinon faire passer un scénario au vert en changeant ce qu'on attendait.

## 4. Créer un écran et celui qui va avec

**Une fonction pure**, dans l'outillage (`src/gabarits-ecran.js`), reçoit le modèle et les choix, et rend les opérations, l'écran et les remarques. Elle ne connaît ni la page ni l'IA. Le résultat est un `ajouterEcran` ordinaire : un écran créé ainsi ne se distingue pas d'un autre. J'ai vérifié que les six formes ci-dessous passent le validateur sans anomalie.

| Forme | Contenu créé |
|---|---|
| Liste | titre et bouton « Nouveau… » ; tableau : colonnes, tri, filtres, recherche, règle, écran ouvert |
| Formulaire | titre et état ; une **carte** par section, champs sur deux colonnes ; lignes répétées en tableau ; boutons |
| Liste et fiche | deux colonnes : tableau à sélection, carte de la fiche avec ses boutons |
| Tableau de bord | un chiffre ou un graphique par phrase, chacun avec un identifiant pour qu'un scénario puisse le citer |
| Assistant de saisie | de 2 à 10 étapes nommées, boutons de fin |
| Calendrier | début, fin, ligne, libellé, écran ouvert ; début et fin du même type |

wf n'a pas de composant « section » : c'est une carte avec un titre.

**Choix de départ**, tous modifiables : champs dans l'ordre de l'objet, obligatoires d'abord ; quatre à six colonnes ; l'attribut d'état en filtre ; boutons du cycle à la suite d'« Enregistrer ». Un spécimen de signature n'est proposé qu'au dépôt, un champ calculé ou numéroté qu'en lecture. Un objet qui n'existe que comme ligne d'un autre (« Dépense ») n'est pas proposé en premier : il se saisit dans son parent, et la page le dit.

**L'écran associé** est toujours créé avant celui qui l'ouvre, dans la même saisie. S'il existe déjà un formulaire de l'objet, la liste propose de l'ouvrir plutôt que d'en créer un second.

**Rendu à côté.** Une route `POST /api/ecrans/preparer` applique les choix en mémoire, sans rien écrire, et rend l'aperçu pour la personne choisie avec les remarques. « Créer » envoie ensuite les opérations à `POST /api/saisies`, avec l'empreinte de la fonctionnalité : si elle a changé, la page le dit et reprépare. Mesuré : 170 à 220 ms pour un aperçu après changement sur `guichet-epreuve`, d'où un léger délai après la frappe et une cible de **400 ms**.

## 5. Organiser par blocs

- **Le plan** à droite montre les blocs de l'analyste : section, onglet, étape, tableau, boutons, champ. Les rangées et les colonnes de mise en page n'y sont pas montrées ; un champ déplacé prend la place de son nouveau voisin, dans le même conteneur que lui.
- **Le rendu devient cliquable.** Le serveur pose sur chaque composant rendu le repère de son nœud dans le modèle. Le rendu reste inerte : un clic choisit, il ne navigue pas. Un composant que la personne choisie ne voit pas reste dans le plan, avec la raison.
- **Ajouter un onglet** à un écran qui n'en a pas crée le groupe d'onglets et son premier onglet. Retirer le dernier retire le groupe.
- **« Visible pour »** accepte plusieurs rôles, comme aujourd'hui. Une étape d'assistant de saisie n'en accepte pas.
- **« Affiché »** : le modèle demande une règle nommée. « Quand l'état est Refusée » réutilise la règle qui le dit déjà, sinon la crée dans la même saisie, sous ce libellé.
- **Bouton du cycle de vie** : déjà réservé à qui peut agir, dans l'état voulu. La condition n'y est pas proposée.
- **Protégé** : tout composant hors de cette liste reste affiché, se déplace avec son bloc, et garde son contenu.

Chaque geste est une opération existante, avec le composant attendu. Si l'écran a changé entre-temps, la saisie est refusée et la fiche relue.

## 6. Écrire un scénario

### 6.1 Page et adresse

Vue « Scénarios » du groupe « Modèle », fiche à l'adresse `#/modele/scenarios/<module>/<fonctionnalité>/<scénario>`, présente dans la recherche. En tête : titre, exigences vérifiées, règles couvertes, état du dernier passage, « Jouer », « Tenu à l'écart ». Une situation de départ existante se lit en phrases, sans se modifier dans cette version ; elle est toujours conservée.

### 6.2 Gestes

| Saisis dans cette version | Lus en phrase, supprimables, non modifiables |
|---|---|
| déclencher une action, créer, consulter une liste ou une fiche, modifier, laisser passer du temps, supprimer | indicateur, calendrier, étape d'un assistant de saisie, paramètre, reprise de données, événement ; et les constats d'historique, de document et d'appel sortant |

Les gestes de gauche couvrent le pilote. Les valeurs se saisissent par des champs du bon type, déduits de l'objet ; une relation se choisit par sa clé métier. La phrase est calculée : un libellé écrit à la main sur une étape existante est montré et gardé.

### 6.3 Ce qu'on attend

Ordre de la maquette, fondé sur l'usage réel des projets d'exemple : valeurs (877 constats), refus (294), décisions attendues (246), nombre d'éléments (212), avis (205), ce qui est permis ou non (195). Deux règles :

- **Ensembles exacts** (R7) : décideurs et avis se saisissent en liste, avec « et personne d'autre ». Une liste vide se dit « personne ».
- **Raison d'un refus**, en clair, selon l'action :

| Phrase | Code du moteur |
|---|---|
| ne peut pas déclencher cette action | `transition-forbidden` |
| n'a pas ce droit | `forbidden` |
| ne voit pas cet enregistrement | `not-found` |
| l'état ne le permet pas | `transition-not-available`, `not-editable` |
| un champ obligatoire est vide | `required`, `requiredIf` |
| la règle « … » n'est pas respectée | le nom de la règle |
| quelle que soit la raison | `true` |

Une raison hors de cette table se lit telle que le moteur la dit, et se garde.

### 6.4 Amorces

Trois titres à remplir pour une fonctionnalité sans scénario. Aucune étape ni attente n'est supposée.

## 7. Jouer dans le studio

### 7.1 Ce qui existe, ce qui manque

`POST /api/scenarios/jouer` joue déjà un scénario ou tous, tenus à l'écart compris, sur le moteur de référence et sur le brouillon s'il y en a un. Mais l'exécuteur ne rend, pour une étape en échec, que des **phrases** ; il ne dit pas ce qui a été vérifié ailleurs, ni ce qu'il a constaté.

Il reçoit une option de détail, sans effet quand elle est absente : la chaîne de fabrication, les cibles et l'assistant gardent leurs résultats. Avec elle, chaque étape rend ses attentes une à une (attendu, obtenu, vérifié), le refus structuré, et les **constats** : champs changés par l'étape, décideurs, avis, actions permises. Un seul juge : le détail et le verdict viennent du même calcul.

### 7.2 Constater n'est pas approuver

- Les constats d'une étape verte sont proposés, décochés. Ce que l'analyste coche devient une attente, par `modifierEtape`.
- Un constat déjà attendu n'est pas reproposé. Les avis et les décideurs forment chacun une case.
- Après un échec, trois suites : corriger l'étape, corriger l'attente (qui ouvre le formulaire), ouvrir l'élément en cause. Jamais « prendre le résultat obtenu ».
- « Compléter l'étape 1 » n'apparaît que si le moteur a nommé un champ vide et si une étape antérieure a créé cet enregistrement. Sinon, rien n'est deviné.

### 7.3 Résultat périmé

Chaque résultat est gardé avec l'empreinte du modèle, du jeu d'essai et de **son** scénario. Modifier un scénario ne périme que lui ; modifier le modèle les périme tous, et « Tout rejouer » les reprend. Le dernier passage reste en mémoire du studio : après un redémarrage, tout redevient « non joué ». Il n'est jamais écrit dans le projet, car seul le bon de livraison fait preuve. La phrase « avant la modification de … » vient du journal des saisies ; sans lui, elle dit seulement que le modèle a changé.

Un modèle avec erreurs ne se joue pas, comme aujourd'hui. Une panne n'est pas un résultat : l'ancien n'est pas effacé.

## 8. Scénarios tenus à l'écart de l'assistant

Déjà garanti : ils sont masqués à la lecture, dans les anomalies, les propositions et la revue ; l'assistant ne peut ni en créer, ni les compléter, ni les relier. Trois ajouts sont nécessaires :

1. **Journal des saisies.** Il est joint au message de l'analyste et aux réponses du serveur d'outils. Une saisie sur un scénario tenu à l'écart doit y devenir « saisie sur un scénario tenu à l'écart », sans titre ni numéro. À faire **avant** la première surface. Le masque vaut aussi pour les saisies faites avant que la marque soit posée, et pour celles d'avant son retrait.
2. **Nouvelles portes.** Fiche, recherche et « Utilisé par » servent aussi à l'assistant : un scénario tenu à l'écart y est inconnu, du même refus qu'un nom qui n'existe pas. Les cinq opérations répondent de même.
3. **Marquer après coup ne rattrape rien.** Un scénario que l'assistant a pu lire ne vaut plus contrôle indépendant. La case peut donc se cocher **dès la création** ; sur un scénario existant, la page dit : « L'assistant a pu lire ce scénario avant. Pour un vrai contrôle, écrivez un cas nouveau. »

Retirer la marque demande une confirmation : ce que l'assistant aura lu ne se retire plus. L'assistant ne peut ni la poser ni la retirer.

## 9. Mes recommandations sur tes quatre points

**1. Les scénarios, vue du groupe « Modèle » : oui.** Un scénario a une fonctionnalité, une adresse et une fiche, comme un écran. Dans la page Besoin, un tableau ne laisse pas de place pour l'écrire, et un scénario sans exigence y serait mal rangé. Besoin garde la traçabilité, le verdict et le lien, et renvoie à la fiche ; elle n'a plus son onglet « Scénarios », pour qu'il n'y ait qu'un endroit. Coût : une entrée de plus dans un groupe déjà long.

**2. Les deux composants : oui, avec une limite chacun.**
- *Rendu sélectionnable* : nécessaire, l'arbre et l'aperçu n'ont aujourd'hui aucun lien. Le plan reste la voie principale au clavier ; le rendu est un raccourci à la souris, sinon un lecteur d'écran lirait deux fois l'écran.
- *Étape de scénario* : nécessaire, rien dans Atelier n'associe une phrase, ses attentes et leur résultat. Elle reste un composant des scénarios, pas une liste d'étapes générale.

**3. Fond `surface-control` pour la ligne choisie : oui.** J'ai recalculé les contrastes :

| Texte | Sur `surface-active` | Sur `surface-control` |
|---|---|---|
| Vert, clair / sombre | **4,21** / 5,25 | 4,53 / 5,92 |
| Rouge, clair / sombre | 5,11 / **4,06** | 5,50 / 4,58 |
| Texte secondaire, clair / sombre | **3,97** / **4,41** | **4,27** / 4,97 |

Vert et rouge passent le seuil de 4,5, de peu. Le texte secondaire n'y arrive pas en clair : il doit rester en `ink-tertiary` sur ce fond, comme aujourd'hui. Le changement vaut pour toutes les listes du studio ; l'entrée du menu principal garde `surface-active`. La différence de fond étant faible, la ligne choisie garde aussi sa graisse, et le survol passe à `surface-muted` pour ne pas se confondre avec elle.

**4. Rang : tout de suite.** Ta question était « avant ou après le temps 1 ». Le pilote étant reporté après le produit fini (DA-24), elle devient « avant ou après le reste du produit ». Je recommande :
- **après** la première moitié (DA-26), **avant** les automatismes et la numérotation du L5 ;
- **en parallèle** de L3, L4 et L5-2, qui touchent d'autres fichiers ;
- **avant** d'ouvrir le Studio Web (L7) à un analyste : c'est la condition W10 de sa conception. Les premiers travaux du L7 peuvent avancer en même temps, sauf l'ajout de l'auteur au journal des saisies, à fusionner avant ou après l'étape 1, pas pendant ;
- **en deux livraisons**, les écrans d'abord : sans écran, une application ne s'ouvre pas ; sans scénario, elle s'ouvre mais n'est pas prouvée.

## 10. Étapes et tests

Chaque étape est une PR, avec les tests du studio dans un navigateur. Les projets d'exemple et leurs scénarios ne changent pas.

| | Contenu | Preuves |
|---|---|---|
| **1. Préalables** | journal des saisies masqué ; fond de la ligne choisie | un scénario tenu à l'écart créé, modifié, annulé, démarqué : ni titre ni contenu dans ce que reçoit l'assistant ; contrastes des deux thèmes calculés |
| **2. Gabarits d'écran** | fonction pure, route de préparation | six formes sur les objets de tous les projets d'exemple : aucune anomalie nouvelle ; R1 à R6 ; objet sans date, sans cycle, à 40 champs, ligne d'un parent |
| **3. Créer un écran** | page de la disposition A | parcours de la maquette, du premier clic au rendu ; une annulation retire les deux écrans et le menu ; fonctionnalité changée entre-temps ; écran créé par le studio ouvert dans l'application |
| **4. Organiser** | plan, rendu cliquable, blocs | souris **et** clavier ; champ déplacé d'une section à l'autre ; composant protégé intact ; `position-perimee` ; aller-retour avec l'éditeur wf |
| | ***Première livraison*** | |
| **5. Opérations de scénario** | les cinq, comparaison, gardes de l'assistant | chaque refus codé ; attente modifiée signalée ; contexte de l'assistant sous 108 Ko |
| **6. Compte rendu détaillé** | option de l'exécuteur, empreinte par scénario | même verdict avec et sans détail sur **tous** les scénarios d'exemple ; ensembles exacts ; surcoût mesuré |
| **7. Lire et jouer** | vue, fiche en phrases, passage ; onglet retiré de Besoin | tous les scénarios d'exemple se lisent sans JSON ; vert, rouge, périmé, panne ; 15 étapes |
| **8. Écrire** | formulaires d'étape et d'attente, constats, amorces, dupliquer | scénario de la maquette écrit, joué, rouge puis corrigé ; geste rare conservé à l'octet près |
| **9. Clôture** | documentation, captures, banc | d'un projet vide à une application avec un écran et un scénario vert, **sans assistant ni JSON** |

**Cibles sur `guichet-epreuve` :** saisie 300 ms (inchangée) ; aperçu en création 400 ms ; un scénario joué avec détail 400 ms ; tous sous le plafond actuel. Tout parcours est rejoué au clavier, en clair et en sombre, à 1440, 1024 et 390 px. La maquette n'ayant pas été essayée dans un navigateur, son glisser-déposer reste à éprouver à l'étape 4 : s'il déçoit, le menu et le clavier suffisent.

## 11. Hors du champ

Mise en page au pixel ; renommer un écran ou un scénario ; saisir les gestes rares et la situation de départ ; réordonner les groupes du menu ; jouer contre une application fabriquée depuis le studio ; garder l'historique des passages.

## 12. Ce que tu valides

1. Les corrections R1 à R12 à la maquette, sans nouvelle maquette.
2. Les cinq opérations, et leur ouverture à l'assistant avec signalement des attentes modifiées. L'autre choix, les réserver à l'analyste, est plus strict, mais l'assistant ne pourrait plus corriger un scénario qu'il a mal écrit autrement qu'en en ajoutant un.
3. Les gestes rares et la situation de départ en lecture seule dans cette première version.
4. Les quatre recommandations de la section 9.
