# Conception : modèles d'écran `calendar` et `wizard`

Document de conception du 6 décembre 2026, à valider avant tout code. Il traite le point 6 de la feuille de route (`CLAUDE.md`, « À faire ») : le schéma des écrans accepte déjà `"template": "wizard"` et `"template": "calendar"`, mais rien ne les exécute. Il n'y a ni exemple, ni composant wf de calendrier, et le client web les dessine comme des écrans ordinaires (`docs/client-web.md`, limites ; `clients/web/AVANCEMENT.md`, « Reste à faire »).

Deux conceptions indépendantes ont été écrites : **A** part de l'analyste, **B** de l'exécution et du contrat. Ce document les juge point par point (section 3) puis fixe la conception retenue. Le porteur a délégué les choix : chaque question est tranchée, avec sa raison (section 15). Chaque affirmation sur l'existant a été vérifiée dans le code (section 2) ; les erreurs relevées dans A et B sont signalées.

Rien n'est codé ici. Démarche et forme reprises de [`conception-agregats.md`](conception-agregats.md).

## 1. Résumé des décisions

| Sujet | Décision |
|---|---|
| Principe | Pas de nouveau fichier ni de nouveau bloc du modèle. Le calendrier est un **composant** `calendar` (nouveau composant wf `wf-calendar`) ; l'assistant est un composant **`wizard`** dont les enfants sont des **`step`** (nouveaux `wf-wizard` et `wf-step`), sur le modèle de `tabs`/`tab`. Le modèle d'écran (`template`) dit quel est le composant principal. |
| Calendrier : attributs | Quatre ajouts de la plateforme : `from` (obligatoire), `to`, `lane`, `color`, tous des chemins. Le reste est déjà connu : `entity`, `filter`, `filters`, `bind` (texte de l'élément), `screen`, `when`, `roles`, `id`, et les attributs wf `view` (`month`, `week`, `list`), `label`, `empty`. |
| Calendrier : lecture | **Aucun nouvel appel.** Le calendrier lit la liste filtrée existante (`GET /api/data/…?size=200&sort=<from>&fields=…&filter=…`), avec un filtre de fenêtre écrit dans le sous-ensemble traduisible. Les bornes d'un instant sont écrites **en heure locale, sans décalage** : le serveur les lit déjà dans le fuseau de l'application. |
| Calendrier : fenêtre | Mois civil, ou semaine du lundi au dimanche. Fin d'une `date` incluse, fin d'une `datetime` exclue. Au plus 200 éléments par fenêtre, avec un bandeau au-delà. |
| Calendrier : droits | Les éléments sont ceux de la liste : le calendrier n'élargit rien. Le composant est **retiré** de `/api/meta/app` si `from` ou `to` n'est pas **lisible partout** (règle des agrégats : le niveau d'un membre se juge par enregistrement, sinon des éléments arriveraient sans date), ou si `lane` n'est lisible par aucun rôle. `bind` et `color` se lisent enregistrement par enregistrement. |
| Calendrier : lignes et couleurs | `lane` donne une ligne par valeur (planning). Les lignes sont les valeurs présentes dans les éléments chargés, rangées comme les groupes d'un agrégat, « Non renseigné » en dernier. `color` : une énumération, couleur = rang de la valeur dans sa déclaration. |
| Assistant : structure | Modèle `wizard` ⇔ exactement un `wizard`, de 2 à 10 `step`. `when` est permis sur une étape, `roles` y est interdit : les numéros d'étape sont les mêmes pour tous. Les boutons qui écrivent (`save`, `transition`) sont dans le slot `actions` du `wizard`. |
| Assistant : saisie | Un seul enregistrement en mémoire ; rien n'est écrit avant un bouton de fin. Un membre déjà lié à une étape précédente s'affiche **en lecture** dans les suivantes (récapitulatif sans attribut à apprendre). |
| Assistant : « Suivant » | Nouvel appel **`POST /api/screens/{module}/{écran}/validate?step=n`** : validation à blanc, puis seules les erreurs **jugeables** à l'étape n (tous les membres qu'elles citent sont saisis aux étapes 1 à n) ; chaque erreur porte son étape `step`. |
| Assistant : fin | **Création suivie d'une transition dans la même transaction** : `POST /api/data/…?transition=t` et `POST …/validate?transition=t`. `GET …/defaults` sert `_allowed`. Les formulaires de création en profitent aussi. |
| Correction de l'existant | `POST /api/screens/…/conditions` tient compte des **compositions** reçues (aujourd'hui ignorées : une étape « à partir de 1 000 000 F CFA » ne s'afficherait jamais en création). L'écran choisi pour ouvrir un enregistrement range `wizard` après le formulaire, côté serveur **et** côté client (aujourd'hui en désaccord). |
| wf | Version 0.10.0 : `wf-calendar` (HTML, tableaux sémantiques, lisible figé, couleurs `--wf-chart-*`), `wf-wizard` et `wf-step` (navigation cliquable, slot `actions`). `wf-stepper` reste un indicateur. |
| Client web | Calendrier en HTML et CSS faits maison, commandes Ant Design, vue Liste forcée sous 576 px. Assistant sur `useFormulaire`, en-tête `Steps` d'Ant Design, étape dans l'adresse. Chargés à la demande (`React.lazy`) : première pierre du découpage du paquet. |

## 2. Point de départ (vérifié dans le code)

| Constat | Où | Conséquence |
|---|---|---|
| `template` accepte `wizard` et `calendar` | `schemas/screen.schema.json` | rien à ajouter à l'énumération |
| Les ajouts de la plateforme valent **sur tout composant** : `ATTRIBUTS_PLATEFORME` est consulté pour chaque nœud, et le schéma les type par la liste d'exclusion de `patternProperties` | `src/validateur.js` (l. 22 et 1115), `schemas/screen.schema.json` (`attributes`) | un nouvel ajout ne doit pas porter le nom d'un attribut wf : `start` est pris par `wf-specs`. `from`, `to`, `lane`, `color`, `period` ne sont pris par aucun des 43 composants de wf 0.9.0 |
| `dependentRequired` : `group` et `limit` exigent `measure` ; cas invalide `group-sans-measure.json` | schéma, `tests/invalides/attendus.json` | réutiliser `group` pour les lignes d'un calendrier obligerait à défaire ce contrôle (proposition A) |
| `bind` en liste réservé à `wf-table` et `wf-list` | `src/validateur.js`, `COMPOSANTS_A_COLONNES` | ajouter `wf-calendar` |
| Validateur des agrégats appelé par **`src/validateur.js`** (`verifierAgregat`), avec la vérification « lisible partout » (`verifierLisibilite`, `agregat-illisible`) | `src/validateur-agregats.js` | A le dit appelé par `validateur-execution.js` : inexact. Le nouveau validateur suit le même branchement et réutilise `verifierLisibilite` |
| `REFERENCES_NOYAU.screen` : `bind`, `search`, `filters` en sorte `chemin` (`~composant`), `group`/`measure` en `colonne` ; aucune sorte `transition` | `src/references.js` | ajouter `from`, `to`, `lane`, `color` en `chemin`. B propose une sorte `transition` pour les scénarios : elle n'existe pas, et les transitions ne se renomment pas aujourd'hui |
| wf 0.9.0 : 43 composants, ni calendrier, ni assistant ; `wf-stepper` (`steps`, `current`, `vertical`) dessine des étiquettes ; `wf-tabs` lit ses enfants `wf-tab` dans `setup` | `src/wf-registre.json`, `/home/user/wf/lib/wf.js` | `wf-calendar`, `wf-wizard`, `wf-step` sont libres |
| `stepper` sert d'**indicateur d'état** du workflow (`steps` = états) dans les fiches de demande de `conges` et de `suivi-achats` | `examples/*/…/demande-detail.json` | faire de `stepper` un conteneur (proposition A) mélangerait deux sens du même composant |
| Liste : `size` au plus 200 ; `fields` accepte les chemins ; filtre de l'appelant combiné par ET ; filtre sur un attribut illisible `403` | `docs/contrat-api.md` (« Paramètres d'une liste ») | le calendrier peut lire par la liste |
| **Niveau d'un membre jugé par enregistrement** : « le plus haut des niveaux donnés par les rôles qui le voient » ; un membre `none` est absent | `docs/execution.md` (« Droits et cloisonnement ») | avec la règle des listes (un rôle suffit pour filtrer), un enregistrement vu par un seul rôle qui ne lit pas `debut` passerait le filtre de fenêtre **sans** `debut` : impossible à placer. D'où « lisible partout » pour `from`/`to` (B a raison, A non) |
| Un littéral d'instant **sans décalage** est lu dans le fuseau de l'application ; le socle Java lit les instants par `Temps.lireInstant(valeur, fuseau)` | `docs/expressions.md` (« Nature d'une chaîne ») ; `cibles/spring-react/…/expressions/Temps.java` | les bornes de fenêtre peuvent s'écrire `2027-01-04T00:00` ; les vecteurs de filtres n'ont que des littéraux à décalage : il faut en ajouter |
| `POST /api/screens/{m}/{e}/conditions` **ignore les compositions** reçues, côté moteur et côté client | `src/execution/moteur.js` (`conditions`, `m.composition` écarté) ; `clients/web/src/ecrans/PageEcran.tsx` (`corpsDesConditions`) | un `when` qui lit `total` (somme des lignes) vaut 0 pendant une création : l'étape « Devis » des deux propositions ne s'afficherait jamais. **Ni A ni B ne l'ont vu** |
| `GET …/defaults` ne rend que les valeurs des membres, sans `_allowed` | `src/execution/moteur.js` (`defauts`) | un bouton de transition ne peut pas s'afficher en création |
| Une transition ne part que d'un enregistrement existant ; le formulaire enregistre, puis valide à blanc, puis déclenche (deux transactions) | `docs/contrat-api.md` (« Workflow ») ; `clients/web/src/ecrans/formulaire.ts` (`declencher`) | « Soumettre » dès la création demande un appel nouveau |
| Moment des contrôles : à une écriture ultérieure, un contrôle n'est évalué que si un membre qu'il **cite** a changé ; les calculés sont remplacés par ce qu'ils lisent (`dependances`), une règle appelée ou un calcul à implémenter valent « tout » | `docs/execution.md` (« Validation ») ; `moteur.js` (`dependances`, `valider`) ; `Validation.java` (`dependances`) | les membres cités par chaque contrôle sont **déjà calculés** dans les deux cibles : la validation par étape de B s'appuie dessus |
| Écran d'un enregistrement (tâche, notification) : serveur `form`/`detail` 0, `masterDetail` 1, `list` 3, **tout le reste 2** ; client `form` 0, **`wizard` 0**, `masterDetail` 1, `list` 3, reste 2 | `src/execution/workflow.js` (`ecranDe`) ; `MoteurDeWorkflow.java` (`rang`) ; `clients/web/src/modele/modele.ts` (`ecransDeLEntite`) | désaccord serveur/client, et un enregistrement existant pourrait s'ouvrir dans un assistant ou un calendrier |
| `_display` est servi quelle que soit la lisibilité de l'attribut d'affichage | `docs/execution.md` (« Lecture ») | fuite antérieure, que le calendrier montre davantage (section 9) |
| Maquettes : page « nouveau » et enregistrements représentatifs seulement pour `template: form` | `src/maquettes/pages.js` | à étendre au modèle `wizard` |
| Jeu d'essai : horloge `2027-01-04T08:00`, fuseau `Africa/Dakar` (UTC+0) dans les trois applications | `examples/*/trial.json`, `app.json` | les vecteurs doivent prendre des fuseaux décalés et à heure d'été |
| Tous les personas de `suivi-achats` ont le rôle `achats:demandeur` (rôles applicatifs `agent` et `chef-service`) | `examples/suivi-achats/app.json` | A attend un refus pour `moussa` sur l'assistant : faux, il est demandeur |
| `ibrahima` (gestion-salles) a les rôles `agent` **et** `directeur` : il a donc `reservation-detail` | `examples/gestion-salles/trial.json`, `roles.json` | A dit que le directeur n'a pas cet écran : vrai du rôle seul, pas du persona |

## 3. Jugement des deux conceptions

Critères : simplicité pour l'analyste (ce qu'il apprend, ce qui peut le surprendre), indépendance de la stack, sûreté des droits, vérifiabilité (scénarios, vecteurs, oracle), coût (surtout pour la seconde cible, écrite depuis la spécification).

| Point | A | B | Retenu et pourquoi |
|---|---|---|---|
| Composant calendrier | `calendar` | `calendar` | identique |
| Attributs de période | `period: [début, fin]` (liste de 1 ou 2) | `from`, `to` (deux chemins) | **B**. Deux valeurs scalaires se lisent mieux (« de `dateDebut` à `dateFin` »), se renomment et s'éditent dans wf sans cas de liste ; elles ne heurtent aucun attribut wf. |
| Lignes du planning | réutilise `group` | `lane` | **B**. Réutiliser `group` défait `dependentRequired` (`group` → `measure`), mélange deux sens dans le validateur et le client (`estAgrege`), et ferait lire « regroupement » là où il y a des lignes. Un attribut de plus vaut mieux qu'un sens de plus. |
| Couleur | `color`, énumération | `color`, énumération, booléen, relation | **A**. Seule l'énumération donne une couleur stable d'une page et d'une période à l'autre (rang dans la déclaration), et une légende connue sans données. |
| Lecture | liste filtrée existante | nouvel appel `GET …/calendar` | **A**. B invoque trois raisons. (1) Droits plus stricts : obtenus sans appel nouveau, en retirant le composant de `/api/meta/app` (ci-dessous). (2) Sémantique en un seul endroit : la fenêtre est un calcul de dates pur, spécifié une fois et figé par des vecteurs ; le chevauchement s'écrit dans le sous-ensemble traduisible, que chaque cible exécute déjà. (3) Bornes et lignes servies : la borne de 200 d'une liste suffit, et les lignes viennent des éléments. En face, B coûte un appel nouveau, avec son SQL, son OpenAPI et ses contrôles d'erreur, dans **trois** cibles. |
| Droits du calendrier | règle des listes (un rôle suffit) | `from`/`to` lisibles partout | **B pour la règle, A pour le transport**. Le niveau d'un membre se juge par enregistrement (section 2) : avec la règle des listes, des éléments arriveraient sans date. La règle se vérifie en un seul endroit, le retrait du composant dans `/api/meta/app`, comme pour les agrégats. |
| Lignes vides (toutes les salles) | non | oui : liste des cibles, au plus 200 | **A**. Pour un demandeur qui ne voit que ses réservations, des lignes vides diraient « libre » à tort. C'est le cas du planning de B, placé dans `reserver-salle`. Sans une notion de disponibilité, des lignes vides mentent. |
| Vues | mois, semaine, liste ; planning dès que `group` est présent | mois, semaine, jour, liste, `timeline` | **A** (adapté à `lane`). La présence de `lane` change la grille en planning ; pas de vue jour ni de grille horaire (les heures sont écrites dans les éléments). Moins de valeurs, moins de géométrie à reproduire dans wf, le client et les maquettes. |
| Fenêtre | mois civil, semaine ISO | mois sur 6 semaines | **A**. Une seule règle partout : « janvier » veut dire janvier dans le client, les maquettes et les scénarios. Les jours voisins de la grille mensuelle sont grisés et vides. |
| Bornes d'un instant | converties en UTC par le client | calculées par le serveur | **Ni l'un ni l'autre** : écrites en heure locale sans décalage, que le serveur lit dans le fuseau de l'application (règle existante). Le client n'a aucun calcul de fuseau à faire pour la fenêtre, et le changement d'heure est traité côté serveur, là où il l'est déjà. |
| Borne de nombre | 200, bandeau | 500, `truncated` | **A** : c'est la borne d'une liste, sans changement de contrat. |
| Création depuis une case | hors champ | `operation: create` | **A**. Il faudrait passer des valeurs initiales dans l'adresse d'un formulaire, ce qui n'existe pas. Un bouton « Nouvelle réservation » dans l'en-tête suffit. |
| Composants de l'assistant | `stepper` devient conteneur de `step` | nouveaux `wizard` et `step` | **B**. `stepper` reste un indicateur d'état (utilisé ainsi dans deux exemples). Un composant dédié n'a qu'un sens, et `wizard`/`step` se lisent comme `tabs`/`tab`. |
| Boutons de fin | écrits dans la dernière étape | slot `actions` de l'assistant | **B**. L'emplacement est fixé, contrôlable par le validateur, et indépendant des `when` d'étape. A doit interdire `when` sur la dernière étape. |
| `roles` sur une étape | permis | interdit | **B** : numérotation identique pour tous, condition d'un appel par numéro d'étape et des scénarios. |
| Validation par étape | dans le client : erreurs dont le premier membre est lié aux étapes déjà vues ; erreurs sans chemin à la fin | serveur : `…/validate?step=n`, étape de chaque erreur par les membres cités | **B**. A ne sait pas où ranger une règle (`plafondCategorie`, chemin vide) et la repousse à la fin, d'où un retour en arrière sans savoir vers quelle étape. B s'appuie sur les membres cités, que les deux cibles calculent déjà, et se vérifie par scénario. Le coût, un appel par cible, est petit. |
| Récapitulatif | avertissement si un membre est modifiable dans deux étapes ; `disabled` à écrire | un membre déjà lié s'affiche en lecture plus loin, avec « Modifier » | **B** : rien à apprendre, et le récapitulatif est juste par construction. |
| Création + transition | `POST …?transition` | `POST`, `PATCH …?transition` | **A** (création seule). L'assistant crée ; un enregistrement existant s'ouvre dans un formulaire, qui sait déjà enregistrer puis déclencher. `PATCH ?transition` changerait le formulaire et la surface de la seconde cible sans besoin établi. |
| Attributs exigés à la création | pris dans le corps | transmis comme `values` | **A** : tout le corps passe par la création et ses contrôles, puis la transition vérifie que les attributs exigés sont renseignés. Plus simple, et aucun cas réel n'exige à la création un attribut non modifiable. |
| `_allowed` de `/defaults` | transitions permises, gardes non évaluées | idem, sans les transitions à approbation | **B** : une transition à approbation ne peut pas partir d'un enregistrement qui n'existe pas (son circuit n'est pas ouvert). |
| Formulaires de création | « Soumettre » dès la création | non dit | **A** : une seule règle pour les boutons de transition, formulaire comme assistant. |
| Rang des écrans | non traité | `form` 0, `masterDetail` 1, `wizard` 2, `list` 3, `calendar` 4 | **B**, avec `dashboard` aussi au rang 4, aligné serveur et client. |
| wf | `wf-calendar` ; `wf-stepper` conteneur, `wf-step` | `wf-calendar` ; `wf-wizard`, `wf-step` | **B pour la structure**, **A pour le calendrier** (vues réduites, `series` comme `wf-chart`, `today` pour un rendu déterministe). |
| Client | HTML maison, `Steps`, vue Liste sous 576 px | idem, plus de vues | A et B convergent ; vues de A. |
| Scénarios du calendrier | `{ screen, component, date, view }` | `{ screen, component, period }` ou forme libre | **B, forme écran seule** : la fenêtre est écrite en clair (`2027-01-04/2027-01-10`), et l'exécuteur n'a pas à refaire le calcul des vues. Constat `lanes` de A. |
| Erreurs relevées | `moussa` refusé sur l'assistant (il est demandeur) ; directeur sans `reservation-detail` (`ibrahima` l'a) ; validateur branché sur `validateur-execution.js` ; `ecranDeFiche` n'existe pas (c'est `ecransDeLEntite`) | `[objet:required]` seul à l'étape 1 suppose une saisie de `categorie` et `dateBesoin` ; sorte de référence `transition` inexistante ; lignes vides trompeuses pour un demandeur | corrigées ici ; les deux ont manqué les compositions des conditions |

## 4. Calendrier : ce que l'analyste écrit

### 4.1 Les attributs

| Attribut | Valeur | Rôle |
|---|---|---|
| `from` (obligatoire) | chemin : attribut **direct** `date` ou `datetime`, stocké ou calculé | Début de l'élément |
| `to` | attribut direct du même type que `from` | Fin : incluse pour une date, exclue pour une date-heure. Absent ou vide : un jour (date) ou un instant (date-heure) |
| `lane` | chemin, comme un regroupement d'agrégat sans date (texte non multiligne, e-mail, énumération, booléen, entier, relation vers un enregistrement, `reference`, à travers des relations vers un) | Une ligne par valeur : le calendrier devient un planning |
| `color` | chemin vers une énumération (à travers des relations vers un) | Couleur de l'élément, légende |
| `bind` | chemin ou liste de 1 à 3 chemins | Texte de l'élément (valeurs jointes par « · », vides omises) ; absent : `_display` |
| `entity`, `filter`, `filters` | comme pour un tableau | Entité (obligatoire dans un tableau de bord), règle `filter`, filtres proposés au-dessus |
| `screen` | écran du module | Ouvert par un clic sur un élément |
| `view` (wf) | `month` (défaut), `week`, `list` | Vue initiale |
| `label`, `empty` (wf) | texte | Titre et nom accessible ; message si la fenêtre est vide |

Interdits sur un calendrier : `group`, `measure`, `limit`, `sort` (l'ordre est celui de `from`), `search`, `relation`, `operation`. Les attributs propres à la maquette (`date`, `today`, `lanes`, `series`) sont ignorés à l'exécution (avertissement).

### 4.2 `gestion-salles` : planning des salles

Placé dans `valider-reservation`, où le gestionnaire et le directeur lisent **toutes** les réservations. Pour un demandeur, qui ne voit que les siennes, un planning ne montrerait pas l'occupation des salles (section 9).

Règle ajoutée à `features/valider-reservation/rules.json` :

```json
"reservationsPlanifiees": {
  "label": "Réservations soumises ou validées",
  "usage": "filter",
  "entity": "Reservation",
  "expr": { "in": [{ "var": "statut" }, ["SOUMISE", "VALIDEE"]] }
}
```

Entrée de menu dans `feature.json` : `{ "id": "planning-salles", "label": "Planning des salles", "icon": "calendar", "category": "Réservations", "screen": "planning-salles" }`, et `reservations:planning-salles` dans le groupe « Réservations » du menu de `app.json`.

`features/valider-reservation/screens/planning-salles.json` :

```json
{
  "$schema": "https://fabrique.local/schemas/screen/v1.json",
  "id": "planning-salles",
  "title": "Planning des salles",
  "template": "calendar",
  "entity": "Reservation",
  "content": [
    { "heading": { "title": "Planning des salles", "subtitle": "Réservations soumises ou validées, salle par salle" } },
    { "calendar": {
        "id": "planning",
        "label": "Planning des salles",
        "from": "debut",
        "to": "fin",
        "lane": "salle",
        "color": "statut",
        "filter": "reservationsPlanifiees",
        "filters": ["salle", "statut"],
        "screen": "reservation-detail",
        "view": "week",
        "empty": "Aucune réservation sur la période"
    } }
  ]
}
```

Sans `bind`, un élément montre son `_display` (l'objet), précédé de l'heure : « 09:00 Comité de direction ».

| Persona | Semaine du 4 au 10 janvier 2027 |
|---|---|
| `fatou` (gestionnaire), `ibrahima` (directeur) | 2 éléments : `point-projet` (Baobab, mardi 10:00–11:00, Soumise), `comite-direction` (Teranga, mercredi 09:00–12:00, Validée). Exclus : `atelier-budget` (brouillon), `formation-securite` (rejetée). Lignes : Baobab, Teranga |
| `awa`, `moussa`, `mariama` | pas d'accès à `valider-reservation` : écran absent |

Semaine du 11 au 17 janvier : aucun élément, aucune ligne, message `empty`.

### 4.3 `conges` : calendrier des absences

Placé dans `tableau-de-bord` (chefs de service et DRH). Le cloisonnement par service vient des filtres de rôle (`demandesDeMonService`) : il n'y a rien à écrire.

Règle ajoutée à `features/tableau-de-bord/rules.json` (les absences prévues, pour voir les chevauchements avant de valider) :

```json
"absencesPrevues": {
  "label": "Absences soumises ou validées",
  "usage": "filter",
  "entity": "DemandeConge",
  "expr": { "in": [{ "var": "statut" }, ["SOUMISE", "VALIDEE"]] }
}
```

Entrée de menu `{ "id": "calendrier-absences", "label": "Calendrier des absences", "icon": "calendar", "category": "Pilotage", "screen": "calendrier-absences" }`, ajoutée au groupe « Pilotage » de `app.json`.

`features/tableau-de-bord/screens/calendrier-absences.json` :

```json
{
  "$schema": "https://fabrique.local/schemas/screen/v1.json",
  "id": "calendrier-absences",
  "title": "Calendrier des absences",
  "template": "calendar",
  "entity": "DemandeConge",
  "content": [
    { "heading": { "title": "Calendrier des absences", "subtitle": "Demandes soumises et validées, agent par agent" } },
    { "calendar": {
        "id": "absences",
        "label": "Calendrier des absences",
        "from": "dateDebut",
        "to": "dateFin",
        "lane": "agent",
        "color": "statut",
        "bind": "type",
        "filter": "absencesPrevues",
        "filters": ["agent.structure", "type"],
        "screen": "demande-fiche",
        "view": "month",
        "empty": "Aucune absence sur la période"
    } }
  ]
}
```

La couleur suit le statut (soumise ou validée : ce qui compte pour un chef qui valide), le texte donne le type. Une ligne par agent rend le nom inutile dans l'élément.

| Persona | Janvier 2027 (`2027-01-01/2027-01-31`) | Lignes, dans l'ordre |
|---|---|---|
| `khady` (DRH) | `fetes-fatou` (du 28 décembre au 5 janvier, déborde avant), `maladie-mariama`, `conge-moussa` (déborde sur février), `formation-awa`. Exclus : `brouillon-fatou`, `refusee-awa`, `conge-fevrier` | Awa Diop, Fatou Ndiaye, Mariama Ba, Moussa Fall |
| `moussa` (études) | `conge-moussa`, `formation-awa` | Awa Diop, Moussa Fall |
| `fatou` (logistique) | `fetes-fatou`, `maladie-mariama` | Fatou Ndiaye, Mariama Ba |
| `awa`, `mariama` | pas d'accès à `tableau-de-bord` : écran absent | |

Février pour `khady` : `conge-moussa` et `conge-fevrier` ; lignes Awa Diop, Moussa Fall.

### 4.4 Sémantique d'affichage (garantie)

Spécifiée dans `docs/metamodele.md` et `docs/client-web.md`, figée par les vecteurs `tests/vecteurs/calendrier.json`, et reproduite par `wf-calendar`, le client, les maquettes et l'exécuteur de scénarios (lignes).

1. **Jours d'un élément** (dans le fuseau de l'application) :
   - date : du début à la fin, compris ; fin vide ou antérieure au début → le seul jour du début ;
   - date-heure : du jour local du début au jour local de `fin − 1 ms` (09:00–00:00 ne touche pas le lendemain) ; fin vide ou pas après le début → un instant, sur le jour du début.
2. **Ordre dans un jour et empilement** : début croissant, fin décroissante (les plus longs d'abord), texte à la française, identifiant. Dans un planning, les chevauchements d'une même ligne s'empilent en sous-rangées, rangées gloutonnement dans cet ordre.
3. **Lignes** : les valeurs de `lane` présentes dans les éléments chargés, rangées comme les groupes d'un agrégat (`docs/contrat-api.md`, « Agrégat », point 4 : relation par `_display` à la française puis identifiant, énumération dans l'ordre de déclaration, booléen `false` puis `true`, textes à la française, nombres dans l'ordre naturel). La ligne « Non renseigné » (valeur vide **ou** illisible pour cet enregistrement) vient en dernier.
4. **Couleurs** : rang de la valeur dans la déclaration de l'énumération, modulo 6 (`--wf-chart-1` à `--wf-chart-6`, hachures au-delà de six valeurs) ; valeur vide ou illisible : neutre. La légende ne montre que les valeurs présentes, dans l'ordre de déclaration.
5. **Texte** : valeurs de `bind` mises en forme comme partout (énumération par son libellé, relation par son `_display`, date courte), jointes par « · » ; sans `bind`, `_display`. Une date-heure ajoute l'heure de début sur son premier jour (« 09:00 »), une marque de continuation (‹, ›) sur les jours où elle commence avant ou finit après.

## 5. Assistant : ce que l'analyste écrit

### 5.1 Composants et règles

- **`wizard`** : seul composant principal d'un écran `wizard`, et seulement là. Attributs wf : `label`, `previous`, `next` (libellés des boutons, par défaut « Précédent » et « Suivant »). Contenu : de 2 à 10 `step`, rien d'autre. Slot `actions` : les boutons de fin.
- **`step`** : enfant direct d'un `wizard`. `label` obligatoire, `description` facultative, `when` permis (règle `condition` de l'entité de l'écran : étape sautée si elle est fausse), `roles` interdit.
- **Boutons du slot `actions`** : ceux qui écrivent (`operation: save`, `transition`) n'apparaissent qu'à la **dernière étape visible**, à la place de « Suivant » ; les autres (`operation: cancel`, bouton de navigation `screen`) à chaque étape. Ailleurs dans l'écran, aucun bouton n'écrit.
- **Étape d'un membre** : la première étape qui le lie (premier segment d'un `bind`, `relation` d'un tableau). Lié à nouveau dans une étape suivante, il s'y affiche **en lecture**, avec un lien « Modifier » qui ramène à son étape.
- **Rien n'est écrit avant un bouton de fin** : pas de brouillon implicite, rien dans le navigateur. Un `save` crée un vrai enregistrement dans l'état initial du workflow (tous les obligatoires sont exigés), puis l'écran du bouton (`screen`) s'ouvre, sinon le formulaire de l'enregistrement.
- **Ouvert sur un enregistrement existant**, un assistant est un formulaire découpé : navigation libre entre étapes, `save` modifie, une transition enregistre puis déclenche comme dans un formulaire. Un enregistrement existant ne s'ouvre dans un assistant que si l'utilisateur n'a pas de formulaire de l'entité (section 8.6).

### 5.2 `suivi-achats` : nouvelle demande d'achat

Règle ajoutée à `features/demander-achat/rules.json` ; elle réutilise `montantAuMoins`, qui existe déjà :

```json
"devisExige": {
  "label": "Devis exigé",
  "usage": "condition",
  "entity": "DemandeAchat",
  "rule": "montantAuMoins",
  "with": { "seuil": 1000000 }
}
```

`devisManquant` ne convient pas pour un `when` d'étape : l'étape disparaîtrait dès le devis joint.

`features/demander-achat/screens/demande-assistant.json` :

```json
{
  "$schema": "https://fabrique.local/schemas/screen/v1.json",
  "id": "demande-assistant",
  "title": "Nouvelle demande d'achat",
  "template": "wizard",
  "entity": "DemandeAchat",
  "content": [
    { "breadcrumb": { "items": ["Achats", "Mes demandes", "Nouvelle demande"] } },
    { "heading": { "title": "Nouvelle demande d'achat", "subtitle": "Le besoin, les lignes chiffrées, puis l'envoi" } },
    { "wizard": {
        "label": "Nouvelle demande d'achat",
        "content": [
          { "step": { "label": "Besoin", "description": "Ce que vous voulez acheter, et pour quand", "content": [
              { "field": { "bind": "objet" } },
              { "field": { "bind": "categorie" } },
              { "row": { "content": [
                  { "field": { "bind": "dateBesoin" } },
                  { "radio": { "label": "Urgence", "bind": "urgence", "inline": true } } ] } },
              { "field": { "bind": "justification", "hint": "Obligatoire pour une demande urgente", "rows": 4 } } ] } },
          { "step": { "label": "Lignes", "description": "Une ligne par article, avec son prix", "content": [
              { "table": { "relation": "lignes", "bind": ["designation", "quantite", "unite", "prixUnitaire", "remise", "montant"],
                           "empty": "Ajoutez au moins une ligne" } },
              { "row": { "align": "end", "content": [ { "field": { "bind": "total" } } ] } } ] } },
          { "step": { "label": "Devis", "description": "À partir de 1 000 000 F CFA", "when": "devisExige", "content": [
              { "note": { "label": "Pourquoi", "content": "Une demande d'au moins 1 000 000 F CFA est accompagnée du devis du fournisseur pressenti." } },
              { "field": { "bind": "devis" } } ] } },
          { "step": { "label": "Récapitulatif", "content": [
              { "columns": { "cols": 2, "content": [
                  { "field": { "bind": "objet" } }, { "field": { "bind": "categorie" } },
                  { "field": { "bind": "dateBesoin" } }, { "field": { "bind": "joursOuvresAvantBesoin" } },
                  { "field": { "bind": "urgence" } }, { "field": { "bind": "total" } } ] } },
              { "alert": { "variant": "warning", "title": "Devis à joindre", "content": "Joignez le devis avant de soumettre.", "when": "devisManquant" } },
              { "note": { "label": "Circuit", "content": "Chef de service, contrôle budgétaire à partir de 500 000 F CFA, puis référent de la catégorie ou directeur à partir de 2 000 000 F CFA." } } ] } }
        ],
        "slots": { "actions": [
          { "button": { "ghost": true, "content": "Abandonner", "operation": "cancel" } },
          { "button": { "content": "Enregistrer en brouillon", "operation": "save" } },
          { "button": { "primary": true, "content": "Soumettre la demande", "transition": "soumettre" } }
        ] }
    } }
  ]
}
```

Dans `demande-list`, le bouton « Nouvelle demande » passe de `"screen": "demande-detail"` à `"screen": "demande-assistant"`. Les rangées ouvrent toujours `demande-detail`, dont le `stepper` (états du workflow) reste un indicateur.

### 5.3 Étapes des membres et des erreurs

| Étape | Membres saisis |
|---|---|
| 1 Besoin | `objet`, `categorie`, `dateBesoin`, `urgence`, `justification` |
| 2 Lignes | `lignes` (`total`, calculé, est remplacé par `lignes`) |
| 3 Devis (si `devisExige`) | `devis` |
| 4 Récapitulatif | aucun : `objet`… sont en lecture (déjà liés), `joursOuvresAvantBesoin` est calculé |

| Erreur | Membres cités | Étape |
|---|---|---|
| `objet` obligatoire | `objet` | 1 |
| `justification` `requiredIf` (`when` sur `urgence`) | `justification`, `urgence` | 1 |
| `plafondCategorie` (`categorie.plafond`, `total`) | `categorie`, `lignes` | 2 |
| `lignes.2.quantite` `greaterThan` | `lignes` | 2 |
| `lignesSansDoublon` (à implémenter) | inconnus | `null` : rendue à la dernière étape |
| garde `soumissible` de « Soumettre la demande » | (transition) | refus `409` de `…/validate?transition=soumettre` |

## 6. Schéma, validateur, renommage

### 6.1 Schéma `screen`

- `attributes.properties` : `from`, `to`, `lane`, `color`, chacun un `bindPath`, décrits « Ajout de la plateforme (calendrier) : … » ; ajoutés à la liste d'exclusion de `patternProperties`.
- `attributes.dependentRequired` : `to`, `lane`, `color` exigent `from` (en plus de `group` et `limit` → `measure`, inchangés).
- `attributes.allOf` : `{ "not": { "required": ["from", "measure"] }, "message": "un composant est soit un calendrier (from), soit un agrégat (measure), pas les deux" }`.
- `component.allOf` : `{ "if": { "required": ["calendar"] }, "then": { "properties": { "calendar": { "type": "object", "allOf": [{ "required": ["from"], "message": "un calendrier place ses éléments par from (début), et to (fin) facultatif" }] } } } }`, sur le modèle de `field`.
- Rien pour `wizard` et `step`, composants génériques (le validateur les contrôle).

Exemples : valides dans `tests/valides/screen/` (`calendrier-planning.json` avec `lane` et `color`, `calendrier-simple.json` avec `from` seul, `assistant.json` à quatre étapes dont une conditionnelle) ; invalides dans `tests/invalides/screen/` avec `attendus.json` : `calendar` sans `from` (`required`), `to` sans `from` (`dependentRequired`), `from` avec `measure` (`not`), `lane` en liste (`type`), `color: "Statut"` (`pattern`).

### 6.2 Validateur

Nouveau `src/validateur-ecrans-modeles.js`, appelé par `src/validateur.js` comme `validateur-agregats.js`. `from`, `to`, `lane`, `color` entrent dans `ATTRIBUTS_PLATEFORME` ; `wf-calendar` dans `COMPOSANTS_A_COLONNES`.

| Code | Niveau | Vérifie |
|---|---|---|
| `calendrier-absent` | erreur | Un écran `calendar` contient exactement un composant `calendar`. |
| `calendrier-composant` | erreur | `calendar` seulement dans un écran `calendar` ou `dashboard` ; `from`, `to`, `lane`, `color` seulement sur `calendar` ; sur un calendrier, `group`, `measure`, `limit`, `sort`, `search`, `relation`, `operation` refusés ; `bind` de 1 à 3 chemins. |
| `calendrier-sans-entite` | erreur | Ni `entity`, ni entité de l'écran. |
| `periode-invalide` | erreur | `from` et `to` : attributs **directs** (pas de chemin), stockés ou calculés, de type `date` ou `datetime` ; `to` du même type que `from` et distinct. |
| `couloir-invalide` | erreur | `lane` : mêmes chemins et types qu'un regroupement d'agrégat (`problemeRegroupement`), sans granularité, ni date ni date-heure. |
| `couleur-invalide` | erreur | `color` : chemin vers une énumération. |
| `vue-invalide` | erreur | `view` hors de `month`, `week`, `list`. |
| `reference-inconnue`, `chemin-vers-plusieurs` (existants) | erreur | Membres inconnus, relation vers plusieurs dans `from`, `to`, `lane`, `color`. |
| `calendrier-illisible` | avertissement | Pour un rôle applicatif qui a l'écran, `from` ou `to` n'est pas lisible partout, ou `lane` n'est lisible par aucun de ses rôles : le composant lui sera retiré (réutilise `verifierLisibilite`). |
| `valeur-ignoree` (étendu) | avertissement | `date`, `today`, `lanes`, `series` sur un calendrier, `current` sur un assistant : attributs de maquette, ignorés à l'exécution. |
| `assistant-structure` | erreur | Écran `wizard` ⇔ exactement un `wizard` ; enfants d'un `wizard` : de 2 à 10 `step`, rien d'autre ; `step` toujours enfant direct d'un `wizard`, avec un `label` ; une étape a un contenu. |
| `assistant-etape-roles` | erreur | `roles` sur un `step`. |
| `champ-hors-etape` | erreur | Dans un écran `wizard`, un composant qui porte `bind` ou un tableau à `relation` se trouve hors des étapes : il serait affiché à chaque étape et fausserait la validation par étape. |
| `assistant-action-mal-placee` | erreur | Dans un écran `wizard`, un bouton `save`, `delete` ou `transition` ailleurs que dans le slot `actions` ; `delete` interdit dans ce slot. |
| `assistant-sans-fin` | erreur | Le slot `actions` n'a aucun bouton `save` ni `transition`. |
| `assistant-membre-absent` | avertissement | Un membre obligatoire, modifiable à la création et sans valeur par défaut, n'est lié dans aucune étape sans `when` : la création par cet assistant pourrait échouer. |
| `assistant-transition-initiale` | avertissement | Bouton de transition du slot `actions` dont l'état de départ ne contient pas l'état initial, ou qui passe par une approbation : il ne servira pas à la création. |
| `composant-introuvable` (étendu) | erreur | Une action `calendar` d'un scénario désigne un écran et un composant `calendar` existants. |
| `etape-inconnue` | erreur | Une action `validate` d'un scénario désigne un écran `wizard` et un numéro d'étape de 1 à N. |

Contrôles existants qui s'appliquent tels quels : `filter` règle `filter` de l'entité, `filters` chemins existants, `when` règle `condition` de l'entité de l'écran (sur une étape comme ailleurs), `screen` écran du module, `id-composant-en-double`, `regle-jamais-appliquee` (le `when` d'une étape applique `devisExige`), `role-sans-acces`.

Tests par mutations, une anomalie par mutation : `from` sur `objet` ; `from` date-heure et `to` date ; `color: "salle"` ; `lane: "participants.x"` ; `calendar` dans un formulaire ; `sort` sur un calendrier ; deux calendriers dans l'écran ; `step` dans un `tabs` ; `roles` sur une étape ; `objet` lié hors des étapes ; bouton `save` hors du slot ; slot sans bouton de fin ; `categorie` retirée des étapes (avertissement) ; transition `viser` dans le slot (avertissement).

### 6.3 Renommage

`REFERENCES_NOYAU.screen` gagne `ref('/content/**/from', 'chemin', { entite: '~composant' })`, et de même pour `to`, `lane` et `color`. Les constats `lanes` des scénarios sont des clés métier, pas des chemins : rien à ajouter côté scénarios. Tests : renommer `dateDebut`, `agent` ou `statut` met à jour `from`, `lane`, `color`, et le projet reste valide.

## 7. Modèle résolu et métadonnées servies

- **Modèle résolu** (`docs/modele-resolu.md`) : le contenu est recopié ; `entity`, `filter`, `when`, `screen`, `roles` sont qualifiés comme aujourd'hui, sur `calendar` et `step` comme ailleurs. `from`, `to`, `lane`, `color`, `view` restent relatifs à l'entité du composant. Rien n'est précalculé (étapes des membres, membres cités) : `docs/execution.md` le spécifie. Les modèles embarqués de `spring-react` se régénèrent par `node bin/resoudre.js examples/<app> --catalogue examples/catalogue > cibles/spring-react/applications/<app>/src/main/resources/defar/modele.json`.
- **`/api/meta/app`** : nouvelle règle de retrait, dans `meta.js`, `Meta.java` et la cible .NET. Un `calendar` est retiré si l'utilisateur n'a aucun rôle sur son entité, si le premier membre de `from` ou de `to` n'est pas **lisible partout** (niveau autre que `none` pour chacun des rôles de l'utilisateur qui donnent accès à l'entité : `premierIllisible` des agrégats), ou si `lane` n'est pas lisible selon la règle des listes (premier membre par au moins un rôle, au-delà « Chemins à travers les relations »). Un `step` n'est jamais retiré ; ses composants à `roles` le sont comme ailleurs.
- **Conditions** : le `when` d'une étape est collecté par `POST /api/screens/…/conditions` comme tout `when` de l'écran.

## 8. Contrat d'API

Tout ce qui suit va dans `docs/contrat-api.md` et `docs/execution.md`, pour que la seconde cible l'écrive depuis la spécification seule.

### 8.1 Calendrier : la liste suffit

**Fenêtre** `D1/D2` (premier et dernier jour, compris) : vue `month` → du 1er au dernier jour du mois civil qui contient la date affichée ; `week` → du lundi au dimanche de sa semaine ; `list` → la fenêtre de la dernière vue mois ou semaine. Date affichée par défaut : aujourd'hui, à l'horloge de l'application (`GET /api/essai/horloge` à l'essai).

**Requête** :

```
GET /api/data/{module}/{Entité}?size=200&sort=<from>&fields=<from>,<to>,<lane>,<color>,<bind…>&filter=<F>
```

`F` = `{"and": [ {"rule": "<filtre qualifié du composant>"}, <filtres choisis dans filters>, <fenêtre> ]}` (on omet ce qui manque). Fenêtre, avec `T1` = `D1T00:00` et `T2` = `(D2 + 1 jour)T00:00`, **écrits sans décalage** :

| Période | Prédicat |
|---|---|
| `from` et `to` en `date` | `{"<=": [{"var": from}, D2]}` et `{">=": [{"var": to}, D1]}` |
| `from` et `to` en `datetime` | `{"<": [{"var": from}, T2]}` et `{">": [{"var": to}, T1]}` |
| `to` non obligatoire | la condition sur `to` devient `{"or": [ <condition sur to>, {"and": [ {"==": [{"var": to}, null]}, <from ≥ D1, resp. T1> ]} ]}` |
| `from` seul, `date` | `{"<=": [D1, {"var": from}, D2]}` |
| `from` seul, `datetime` | `{">=": [{"var": from}, T1]}` et `{"<": [{"var": from}, T2]}` |

La branche `null` n'existe que si `to` n'est pas obligatoire : le filtre est déterministe, ce qui permet des vecteurs exacts. Exemple, `conges`, janvier 2027 :

```
GET /api/data/conges/DemandeConge?size=200&sort=dateDebut&fields=dateDebut,dateFin,agent,statut,type
  &filter={"and":[{"rule":"conges:absencesPrevues"},{"<=":[{"var":"dateDebut"},"2027-01-31"]},{">=":[{"var":"dateFin"},"2027-01-01"]}]}
```

**Littéraux sans décalage** : la règle existe (`docs/expressions.md`, « Nature d'une chaîne » : sans décalage, un instant est lu dans le fuseau de l'application). Ce qui manque, ce sont des vecteurs : `tests/vecteurs/filtres.json` reçoit des comparaisons d'une colonne `datetime` à `"2027-03-28T00:00"` et `"2027-03-29T00:00"` en `Europe/Paris` (passage à l'heure d'été le 28 mars 2027 : jour de 23 heures), et en `Pacific/Auckland` autour du 4 avril 2027 (jour de 25 heures). La conversion se fait donc côté serveur, borne par borne, là où les cibles lisent déjà les instants.

**Borne** : 200, le maximum d'une liste, sans pagination. Si `total > 200`, l'interface dit « 200 éléments affichés sur N : choisissez la semaine ou filtrez » et dessine les 200 premiers par début. Ordre : `from` croissant, puis ordre de création (tri stable d'une liste).

**Vecteurs** `tests/vecteurs/calendrier.json` (joués par l'exécuteur de scénarios, Vitest et les maquettes) : fenêtres (mois et semaines à cheval sur deux années, semaine ISO), filtres attendus pour chaque forme de période, jours d'un élément (date-heure finissant à minuit, en `Europe/Paris` le 28 mars et en `Pacific/Auckland`), ordre des lignes (accents, énumération, valeur vide).

### 8.2 Conditions d'affichage avec les compositions

`POST /api/screens/{module}/{écran}/conditions` : le corps peut porter les **compositions** (lignes en cours de saisie). Elles remplacent, pour l'évaluation, les lignes de l'enregistrement, comme pour `…/validate` (« jugé avec ses lignes telles qu'elles ont été reçues »), et les attributs calculés sont évalués sur elles. Sans cela, `devisExige` vaut faux pendant toute une création. Le client envoie désormais les compositions dans ce corps.

### 8.3 Validation d'une étape

`POST /api/screens/{module}/{écran}/validate?step={n}`

- **Corps** : celui de `…/validate` (valeurs en cours de saisie, compositions comprises ; `id` et `_version` pour un enregistrement existant).
- **Effet** : joue la création (ou la modification) à blanc exactement comme `POST /api/data/…/validate`, puis filtre les erreurs. Rien n'est enregistré, aucun événement.
- **Réponse** : `200 { "errors": [ { "path", "code", "message", "rule"?, "step" } ] }`. Jamais de `422` (comme `…/validate`).
- **Membres d'une étape** : le premier segment de chaque `bind` (chaîne ou liste) de son contenu **servi à l'utilisateur** (après retrait des composants à `roles`), et la `relation` de chaque tableau. Un membre lié à plusieurs étapes appartient à la première.
- **Membres cités par une erreur** (notion de « Moment », `docs/execution.md`) : erreur d'un membre (y compris `lignes.2.quantite`) → ce membre ; contrainte → `field`, `than`, `fields`, variables de `expr` et de `when` ; règle `expr` → ses variables ; un attribut calculé est remplacé par les membres qu'il lit, de proche en proche ; les noms qui ne sont pas des membres de l'entité (variables de `map`, `reduce`) sont ignorés ; une règle `call` ou `toImplement`, un calcul à implémenter, un opérateur `rule` rendent les membres cités **inconnus**.
- **`step` d'une erreur** : la plus grande étape parmi les membres cités qui sont liés ; `null` si aucun ne l'est ou si les membres cités sont inconnus.
- **Erreurs rendues** : celles dont `step ≤ n`, plus, si n = N (dernière étape), celles dont `step` est `null`. À n = N, l'appel rend donc toutes les erreurs de `…/validate`. Une étape masquée par son `when` compte comme passée : le serveur juge les données, pas l'affichage.
- **Contrôles, dans l'ordre** : écran inconnu (`404`) ; pas d'accès à la fonctionnalité (`403`) ; écran qui n'est pas un assistant, `step` absent, illisible ou hors de 1..N (`400`) ; corps qui n'est pas un objet (`400`) ; puis ceux de `…/validate` (droit de créer ou de modifier, visibilité, état modifiable, verrou).

### 8.4 Création suivie d'une transition

`POST /api/data/{module}/{Entité}?transition={t}` crée puis déclenche `t` **dans une seule transaction**. `POST /api/data/{module}/{Entité}/validate?transition={t}` joue le tout, puis annule.

Contrôles, dans l'ordre :

0. Entité inconnue (`404`), corps qui n'est pas un objet (`400`), `transition` qui ne nomme aucune transition des workflows de l'entité (`400`).
1. Contrôles 1 à 6 de la création (« Ordre des contrôles en écriture »), valeurs par défaut comprises. Les attributs exigés par la transition (`requires`) sont pris dans le corps et écrits par la création.
2. Transition sur l'enregistrement créé : état de départ contenant l'état initial (`409`, `transition-not-available`) ; permission (`403`, `transition-forbidden`, aussi pour une transition à approbation, dont le circuit ne peut pas être ouvert) ; garde `when` (`409`, avec la règle dans `errors`) ; attributs exigés renseignés (`422`) ; validation dans le nouvel état (`422`).
3. Effets : `set`, ouverture des circuits d'approbation de l'état atteint, notifications, `emit`.

Au moindre refus, **rien n'est créé**. Réponse `201` : l'enregistrement après la transition, ou `{ "id" }` s'il n'est plus visible pour l'appelant. Événements, livrés après validation de la transaction : celui du cycle de vie de création, puis ceux de la transition.

La version à blanc rend dans `errors` ce qui serait refusé en `422` ; les autres refus (`400`, `403`, `409`) restent des refus, comme pour la validation à blanc d'une transition. Elle n'émet ni événement ni notification.

Pas de `PATCH …?transition` : un enregistrement existant se modifie puis se transitionne comme aujourd'hui.

### 8.5 `_allowed` de `GET …/defaults`

La réponse de `/defaults` porte `_allowed` : `{ "create": true, "transitions": [...], "unavailable": {...} }`, pour un enregistrement neuf à l'état initial. `transitions` : celles dont l'état de départ contient l'état initial, sans approbation, que les rôles de l'utilisateur permettent. Les gardes ne sont **pas** évaluées : elles le seront sur la saisie, par `…/validate?transition`. `unavailable`, pour chacune des autres transitions des workflows de l'entité, dans leur ordre : `state` ou `forbidden` seulement. Pour une entité sans workflow : `transitions: []`, `unavailable: {}`.

### 8.6 Écran d'un enregistrement

Pour ouvrir un enregistrement (tâche, notification, rangée sans `screen`), parmi les écrans de l'entité auxquels l'utilisateur a accès, on prend le premier selon le rang : `form` et `detail` 0, `masterDetail` 1, `wizard` 2, `list` 3, tous les autres (`dashboard`, `calendar`) 4 ; à rang égal, l'ordre du modèle. Même règle dans `workflow.js` (`ecranDe`), `MoteurDeWorkflow.java` (`rang`) et le client (`ecransDeLEntite`), écrite dans `docs/execution.md` et `docs/client-web.md`.

### 8.7 OpenAPI

`/api/openapi.json` ajoute : paramètre `transition` (énumération des transitions de l'entité) sur la création et sa validation ; `_allowed` (`Permissions`) dans la réponse de `…/defaults` ; `POST /api/screens/{module}/{écran}/validate` pour chaque écran `wizard` servi à l'utilisateur (paramètre `step`, réponse avec `step` dans chaque erreur). Rien pour le calendrier : il appelle la liste.

## 9. Droits et fuites possibles

**Calendrier**

- **Enregistrements** : exactement ceux de la liste (filtres de rôle, visibilité d'approbateur). Le calendrier n'élargit rien ; un client modifié ne peut rien gagner, le filtre se combinant par ET.
- **Attributs qui placent un élément** : `from` et `to` lisibles partout, sinon le composant est retiré. Sans cette règle, avec la règle des listes, un enregistrement vu par un seul rôle qui ne lit pas `debut` passerait le filtre de fenêtre sans `debut` servi : impossible à placer, et sa présence dans la fenêtre dirait une partie de sa date. C'est la fuite résiduelle des listes (`total` d'une liste filtrée), que le calendrier n'aggrave pas puisqu'il ne se sert pas pour ces rôles.
- **`lane`, `color`, `bind`** : lus enregistrement par enregistrement, comme les colonnes d'un tableau. Illisible : ligne « Non renseigné », couleur neutre, texte `_display`. On apprend seulement « vide ou illisible ».
- **Lignes** : viennent des éléments chargés, sous la forme déjà servie (`{ id, _display }` d'une relation). Elles n'énumèrent rien de plus.
- **`_display`** : servi quelle que soit la lisibilité de l'attribut d'affichage (`docs/execution.md`). Dans un planning, il montre l'objet de chaque réservation visible. Fuite antérieure, commune aux listes et aux relations : traitée à part (question 9).
- **Occupation pour les demandeurs** (« la salle est prise, sans dire par qui ») : **non couverte, et refusée explicitement**. Les droits fixent le niveau d'un attribut par rôle et par entité ; donner aux demandeurs un second rôle qui voit toutes les réservations sans leur objet leur ferait lire, à travers `_display`, l'objet de toutes. Il faudrait une notion de disponibilité (question 1).

**Assistant**

- `…/validate?step` exige l'accès à la fonctionnalité **et** les droits de `…/validate`. Le filtrage par étape rend moins d'erreurs, jamais plus ; ce que `…/validate` révèle déjà (unicité, règle qui voit tout) n'augmente pas. `step` ne révèle que des membres liés dans l'écran servi.
- La création avec transition applique tous les contrôles d'une transition et ne crée rien en cas de refus : pas de brouillon orphelin qui contournerait une garde.
- `_allowed` de `/defaults` ne révèle que les permissions de l'utilisateur, déjà déductibles des workflows servis par `/api/meta/app` et de ses rôles. Les gardes n'étant pas évaluées, aucune donnée lue par une garde ne fuit.
- Les conditions avec compositions exposent ce que les `when` exposent déjà, sur des lignes que l'utilisateur est en train de saisir.
- Les valeurs d'une étape masquée sont envoyées, comme celles d'un composant masqué par `when` ; le serveur valide tout.

## 10. Composants wf (`ismomh/wf` 0.10.0)

### 10.1 `wf-calendar`

```js
WF.define('wf-calendar', {
  description: 'Calendrier : éléments placés sur des jours. Contenu : une ligne par élément, « début | fin | libellé [| ligne] [| série] » '
    + '(AAAA-MM-JJ, ou AAAA-MM-JJTHH:MM en heure locale ; fin vide = un jour ou un instant ; Libellé@lien ; * devant = élément sélectionné ; \\| dans un libellé). '
    + 'La cellule « ligne » existe si lanes est donné, « série » si series est donné. Sans contenu : éléments fictifs.',
  attrs: {
    view: 'month (défaut), week, list',
    date: 'Un jour de la période affichée (AAAA-MM-JJ) ; défaut : jour du premier élément',
    today: 'Jour marqué « aujourd\'hui » (AAAA-MM-JJ) ; aucun par défaut (rendu déterministe)',
    lanes: 'Lignes du planning, dans l\'ordre : Baobab|Teranga ; une rangée par ligne, les jours en colonnes',
    series: 'Séries de couleur, dans l\'ordre (couleur = rang) : Brouillon|Soumise|Validée',
    label: 'Titre du calendrier (aussi son nom accessible)',
    empty: 'Message si aucun élément dans la période',
  },
});
```

```html
<wf-calendar view="week" date="2027-01-04" today="2027-01-04" label="Planning des salles"
             lanes="Baobab|Teranga" series="Brouillon|Soumise|Validée|Rejetée|Annulée">
  2027-01-05T10:00 | 2027-01-05T11:00 | Point projet SI@#point-projet | Baobab | Soumise
  2027-01-06T09:00 | 2027-01-06T12:00 | Comité de direction | Teranga | Validée
</wf-calendar>
```

Règles de dessin (sans dépendance, light DOM, lisible figé, variables du thème seulement) :

- **Barre d'outils dessinée** (‹, Aujourd'hui, ›, Mois / Semaine / Liste, la vue active marquée), décorative comme la pagination de `wf-table`, au-dessus du titre de période (« janvier 2027 », « semaine du 4 au 10 janvier 2027 »).
- **Mois** : `<table>` avec `<caption>`, en-têtes `<th scope="col"><abbr title="lundi">lun.</abbr>`, du lundi au dimanche ; jours hors du mois grisés et vides ; au plus trois éléments par jour, puis « + n autres » ; un élément de plusieurs jours apparaît dans chacun, avec ‹ et ›.
- **Planning** (`lanes`), en mois ou en semaine : une rangée par ligne (`<th scope="row">`), les jours en colonnes ; un élément `date` est une barre en `<td colspan>`, coupée à la période ; les chevauchements s'empilent en sous-rangées (règle 4.4) ; un élément `datetime` est une puce « 09:00 Comité » dans chaque jour qu'il touche.
- **Liste** : `<ol>` des jours non vides, `<h3>` « mercredi 6 janvier », puis les éléments (la ligne en préfixe).
- **Couleurs** : `--wf-chart-1` à `--wf-chart-6` dans l'ordre de `series` ; bordure gauche de 3 px et fond teinté ; texte dans la couleur du thème ; hachures au-delà de six séries ; thème `sketch` en gris et hachures ; légende des seules séries présentes.
- **Accessibilité** : nom complet de chaque élément (« Comité de direction, Teranga, mercredi 6 janvier 2027, 09:00 à 12:00, Validée ») ; `aria-current="date"` sur `today` ; élément `*` en `.is-selected`.
- **Petit écran** : défilement horizontal **dans** le cadre (`overflow-x: auto` sur la `figure`), jamais de la page.
- **Mode vérification** : date illisible ou barre hors de la période → `.wf-broken` ; tout libellé passe par `WF.esc()`.

### 10.2 `wf-wizard` et `wf-step`

```js
WF.define('wf-wizard', {
  description: 'Assistant : parcours guidé en étapes (enfants wf-step) ; une étape visible à la fois, Précédent / Suivant, boutons de fin dans le slot actions.',
  attrs: { current: 'Étape affichée (à partir de 1)', label: 'Titre et nom accessible', previous: 'Libellé de Précédent', next: 'Libellé de Suivant',
           expanded: 'Toutes les étapes l\'une sous l\'autre (relecture, impression)' },
  slots: { actions: 'Boutons de fin, montrés à la dernière étape à la place de Suivant' },
});
WF.define('wf-step', {
  description: 'Étape d\'un wf-wizard.',
  attrs: { label: 'Nom de l\'étape', description: 'Ce qu\'on y fait', optional: 'Étape conditionnelle (marquée « si nécessaire »)' },
});
```

```html
<wf-wizard current="2" label="Nouvelle demande d'achat">
  <wf-step label="Besoin">…</wf-step>
  <wf-step label="Lignes" description="Une ligne par article"><wf-table columns="Désignation|Quantité|Prix"></wf-table></wf-step>
  <wf-step label="Devis" optional>…</wf-step>
  <wf-step label="Récapitulatif">…</wf-step>
  <wf-button slot="actions" ghost>Abandonner</wf-button>
  <wf-button slot="actions">Enregistrer en brouillon</wf-button>
  <wf-button slot="actions" primary>Soumettre la demande</wf-button>
</wf-wizard>
```

Rendu : un indicateur d'étapes (le dessin de `wf-stepper`, étapes avant `current` marquées faites), le panneau de l'étape courante, un pied « Précédent / Suivant » ; à la dernière étape, les boutons `actions` remplacent « Suivant ». Navigation cliquable dans wf (`setup`, comme `wf-tabs`), sans données. Rendu figé : en-tête et étape `current`. Accessibilité : `<ol aria-label="Étapes">`, `aria-current="step"`, corps en `role="group"` nommé par l'étape. `wf-stepper` ne change pas.

Vérifications dans wf, comme pour `wf-chart` : `npm test` ; `npm run check` sans erreur ni `.wf-broken` ; captures `sketch` et `clean` à 1280 et 390 px regardées ; `wf-reference.md` et `wf-app.schema.json` régénérés ; exemples dans `catalog.html` et `examples/json/` ; `examples/json/plateforme/defar.extensions.json` (`from`, `to`, `lane`, `color` sur `calendar`, `when` sur `step`) ; version 0.10.0. Côté defar : `node scripts/importer-wf.mjs <wf-app.schema.json> 0.10.0` (46 composants).

## 11. Client web (`clients/web`)

**Calendrier** : `rendu/Calendrier.tsx`, logique pure dans `modele/calendrier.ts` (fenêtre, filtre et `fields`, jours d'un élément, empilement, ordre des lignes, rang des couleurs, identiques à `wf-calendar` et aux vecteurs).

- Requête par `Api.lister` (TanStack Query, clé par utilisateur, invalidée après écriture comme les listes).
- HTML et CSS maison, même structure de tableau que wf. Ant Design pour les commandes : `Button` ‹ › « Aujourd'hui », `Segmented` Mois / Semaine / Liste, `DatePicker` (`picker="month"`/`"week"`) pour sauter, et la rangée de `filters` partagée avec `Tableau.tsx`. Le `Calendar` d'Ant Design est écarté (cellules de mois seulement, pas de planning, en-tête imposé) ; pas de FullCalendar (vue par ressources payante) ; ni SVG ni bibliothèque.
- Date du jour : horloge de l'application (essai) ou maintenant, dans le fuseau de l'application. Vue et date dans l'adresse (`?vue=semaine&date=2027-01-04`), seulement pour le calendrier principal d'un écran `calendar`.
- Clic sur un élément : `screen` s'il est servi à l'utilisateur, sinon le premier écran de l'entité (`ecransDeLEntite`), sinon pas de lien. Infobulle native avec le nom complet.
- Bandeau au-delà de 200 ; `empty` s'il n'y a rien.
- Accessibilité : titre de période en `<h2 aria-live="polite">`, boutons nommés (« Semaine précédente »), éléments en `<a>` atteignables au clavier avec un nom complet, `aria-current="date"`, couleur jamais seule (texte, légende).
- **Sous 576 px** : vue Liste forcée, fenêtre gardée, barre d'outils repliée ; aucun défilement horizontal de la page (`scrollWidth ≤ 390`, vérifié par Playwright).

**Assistant** : `rendu/Assistant.tsx` et `ecrans/assistant.ts`, par-dessus `useFormulaire` ; `wizard` branché dans `rendu/index.ts` (`stepper` reste `s.Etapes`).

- Étape dans l'adresse (`?etape=2`, une entrée d'historique par étape) ; `useGarde` protège la saisie.
- Étapes visibles : `when` vrai (`useConditions`, désormais avec les compositions) et contenu non vide. Une étape masquée est grisée « non nécessaire » dans l'en-tête et sautée ; la numérotation affichée reste celle du modèle.
- « Suivant » : `…/validate?step=n`. Erreurs : retour à la plus petite étape en erreur, focus sur le premier champ en erreur ; sinon étape visible suivante, focus sur son titre `h2`, `document.title` « Étape 2 sur 4 — Lignes ». « Précédent » sans validation.
- En-tête `Steps` d'Ant Design (`aria-current="step"`) : retour libre ; en avant seulement jusqu'à la dernière étape validée (création) ; libre en modification.
- Membre déjà lié à une étape précédente : en lecture, avec « Modifier ».
- Fin `save` : `validate?step=N`, puis `POST` (ou `PATCH`) ; erreur rangée à une étape → retour à cette étape ; erreur sans étape ou d'une étape masquée → alerte de tête.
- Fin transition : `validate?step=N`, puis `POST …/validate?transition=t` (un `409` de garde s'affiche en alerte avec son message), puis `POST …?transition=t`, puis l'écran du bouton, sinon le formulaire de l'enregistrement.
- Sous 576 px : en-tête compact « Étape 2 sur 4 : Lignes » avec une `Progress` fine, pied collé en bas, boutons en pleine largeur, tableau des lignes défilant dans sa carte.

**Bouton de transition en création** (formulaire comme assistant) : affiché si `defaults._allowed.transitions` le contient ; le clic appelle `…/validate` puis `…/validate?transition`, puis `POST …?transition`.

**Paquet** : `Calendrier` et `Assistant` en `React.lazy`, première pierre du découpage par page.

## 12. Maquettes, éditeur de wf, studio

- **Maquettes** (`src/maquettes/ecran.js`, `pages.js`) :
  - `calendar` devient un `wf-calendar` rempli au nom du persona par la même liste filtrée que le client (module commun `src/calendrier.js`), sur la fenêtre qui contient l'horloge du jeu d'essai, dans la vue déclarée ; `today` = date de l'horloge ; `lanes` des éléments ; `series` = toutes les valeurs de l'énumération (couleurs stables) ; éléments `Libellé@<page de l'enregistrement>`. Annotation `wf-specs` : « Calendrier : absences soumises ou validées, de la date de début à la date de fin, une ligne par agent, couleur selon le statut ; périmètre du persona ; 200 éléments au plus par période ». Composant retiré pour un persona : absent et annoté.
  - `wizard` devient un `wf-wizard current="1"` : page `--nouveau.html` par persona (comme un formulaire), et une page par enregistrement représentatif en modification. Annotations : membres de chaque étape (« Suivant vérifie : objet, catégorie, date du besoin, urgence, justification »), « Étape conditionnelle : Devis exigé », étape de chaque contrôle (5.3), boutons de fin selon `defaults._allowed`.
- **Éditeur de wf** (`src/ecrans-wf.js`, `src/wf-extensions.json`) : export sans transformation ; `from`, `to`, `lane`, `color` dans le vocabulaire d'extension (sur `"*"`) et dans le lookup (libellés tirés du domaine) ; `wizard`, `step`, `calendar` sont des composants natifs de wf. Un calendrier montre des éléments fictifs à la conception. Aller-retour sans perte sur les trois nouveaux écrans ; `validateApp` et `generateApp` de wf sans avertissement. `current` et `date`, écrits par l'éditeur, sont tolérés (`valeur-ignoree`).
- **Studio et résumés** (`src/comparaison.js`, `src/studio/vues-ecrans.js`) : « Calendrier « Planning des salles » : réservations soumises ou validées, de début à fin, une ligne par salle, couleur selon le statut » ; « Assistant « Nouvelle demande d'achat » : 4 étapes (Besoin, Lignes, Devis si devis exigé, Récapitulatif), se termine par Enregistrer en brouillon ou Soumettre la demande ». Les opérations `ajouterEcran` et `ajouterComposant` suffisent.

## 13. Scénarios et contrôles dérivés

**Actions et constats nouveaux** (`schemas/scenarios.schema.json`, `src/execution/scenarios.js`, `docs/scenarios.md`) :

| Action | Appel | Constats |
|---|---|---|
| `calendar: { screen, component, period: "AAAA-MM-JJ/AAAA-MM-JJ" }` | `GET /api/meta/app` (composant absent : refus `forbidden`), puis la liste avec le filtre de 8.1 | `count` (total), `contains`, `excludes`, `lanes` (valeurs des lignes, dans l'ordre : clé métier, `{ ref }`, code ou `null`) |
| `validate: { screen, step }`, avec `with` (et `on` en modification) | `POST /api/screens/…/validate?step=n` | `errors` : ensemble exact de `{ path, code }` ou `{ rule }`, `step` facultatif ; `[]` = rien |
| `create` avec `transition` | `POST …?transition=t` | constats d'une création |

**Scénarios ajoutés** (attentes calculées sur les données d'essai) :

| Application | Scénario | Contenu |
|---|---|---|
| gestion-salles | `planning-salles` | `fatou`, `2027-01-04/2027-01-10` : `count` 2, contient `point-projet`, `comite-direction`, exclut `atelier-budget`, `formation-securite`, `lanes` `["Baobab", "Teranga"]` ; `ibrahima`, même semaine : `count` 2 ; `fatou`, `2027-01-11/2027-01-17` : `count` 0, `lanes` `[]` ; `awa` : refus `forbidden` |
| gestion-salles | `planning-bornes` (**tenu à l'écart**) | `given` (statut SOUMISE) : du dimanche 3 à 22:00 au lundi 4 à 00:00 (exclue : fin exclue), du dimanche 3 à 23:00 au lundi 4 à 01:00 (incluse), du dimanche 10 à 23:00 au lundi 11 à 02:00 (incluse), du lundi 11 de 00:00 à 01:00 (exclue) ; fenêtre `2027-01-04/2027-01-10` |
| conges | `calendrier-absences` | `khady`, janvier : `count` 4, contient `fetes-fatou`, `maladie-mariama`, `conge-moussa`, `formation-awa`, exclut `brouillon-fatou`, `refusee-awa`, `conge-fevrier`, `lanes` `["A001", "A003", "A005", "A002"]` ; `moussa` : `count` 2, `lanes` `["A001", "A002"]` ; `fatou` : `count` 2, `lanes` `["A003", "A005"]` ; `khady`, février : contient `conge-moussa`, `conge-fevrier` ; `awa` : refus `forbidden` |
| conges | `calendrier-fin-incluse` (**tenu à l'écart**) | `given` (VALIDEE) : du 21 au 31 décembre 2026, exclue de janvier ; du 31 janvier au 2 février 2027, incluse en janvier et en février ; d'un jour le 29 janvier, dans `2027-01-25/2027-01-29`, pas dans `2027-01-30/2027-01-31` ; semaine `2027-01-04/2027-01-10` : contient `fetes-fatou` (finit le 5) et `maladie-mariama`, exclut `formation-awa` |
| suivi-achats | `assistant-etapes` | `awa`, `demande-assistant` : étape 1 avec `categorie` MOB et `dateBesoin` 2027-02-01 → `[{ path: objet, code: required }]` ; étape 1 avec `urgence` URGENTE sans justification → `[{ path: justification, code: requiredIf }]` ; catégorie FOUR (plafond 3 000 000) et une ligne 4 × 1 000 000 : étape 1 → `[]`, étape 2 → `[{ rule: plafondCategorie }]` |
| suivi-achats | `assistant-soumission` | `awa` crée « Chaises de réunion » (MOB, besoin le 1er février, 12 × 25 000) avec `transition: soumettre` : `statut` SOUMISE, `dateSoumission` 2027-01-04, `total` 300 000, `awaiting` `["moussa"]` (contrôle budgétaire sauté sous 500 000), `notified` `[{ to: moussa, template: approval-requested }]`, `emitted` `[]`, `can` `["annuler"]`, `cannot` `["update", "soumettre"]` ; « Tables de réunion » sans ligne avec `transition` : refus `soumissible` ; `list` avec `search` « Tables de réunion » : `count` 0 (rien de créé) ; même création sans `transition` : BROUILLON, `cannot` `["soumettre"]` |
| suivi-achats | `assistant-limites` (**tenu à l'écart**) | création avec `transition: soumettre` d'une demande urgente sans justification : refus `requiredIf` ; besoin le 7 janvier (3 jours ouvrés), non urgente : refus `soumissible` ; `transition: viser` : refus `transition-not-available` ; `list` : rien de créé dans les trois cas |
| suivi-achats | `assistant-doublon-a-la-fin` (**tenu à l'écart**) | deux lignes « Ramette A4 » et « ramette  a4 » : étape 2 → `[]` ; étape 4 → `[{ rule: lignesSansDoublon }]` |

Totaux attendus : gestion-salles 22 (20 + 2), conges 26 (24 + 2), suivi-achats 45 (41 + 4).

**Autres tests** : `tests/execution-ecrans-modeles.test.js` (création avec transition : atomicité, événements, ordre des refus ; `_allowed` de `/defaults` ; conditions avec compositions ; `validate?step` : étape de chaque erreur, membres inconnus, étape masquée, contrôles `400`/`403`/`404` ; retrait du calendrier dans `/api/meta/app`) ; vecteurs `calendrier.json` et nouveaux vecteurs de `filtres.json`.

**Contrôles dérivés** (`src/fabrication/controles.js`, rang 4) : famille `calendriers` (pour chaque calendrier et chaque persona, présence dans `/api/meta/app` selon la règle de 7 ; s'il est servi, la liste fenêtrée sur le mois de l'horloge répond `200` et chaque élément porte `from`) ; famille `assistants` (pour chaque étape n, aucune erreur rendue n'a `step > n` ; `validate?transition` ne laisse rien : même `total` de liste, aucun événement).

**Joueur Playwright** (`e2e/joueur.ts`) : l'action `calendar` est jouée à l'écran (lignes et éléments lus par `data-enregistrement`), `create` avec `transition` à travers l'assistant quand l'entité en a un.

## 14. Plan de réalisation

Chaque tâche finit par ses tests verts et un commit local en français (aucun fichier sous `cibles/dotnet-react/`, fichiers ajoutés un par un). La spécification de chaque comportement est écrite dans la tâche qui le code, pour que la cible .NET le rattrape depuis `docs/` seule.

| # | Tâche | Fichiers principaux | Contrôle de sortie |
|---|---|---|---|
| 0 | **wf 0.10.0** : `wf-calendar`, `wf-wizard`, `wf-step` (dépôt wf, branche `claude/wf-calendrier-assistant`, PR par `gh api` REST) | `lib/wf.js`, `lib/wf.css`, `test/`, `catalog.html`, `wf-reference.md`, `wf-app.schema.json`, `examples/json/plateforme/defar.extensions.json`, `package.json` | wf : `npm test` vert, `npm run check` sans erreur ni `.wf-broken`, captures regardées à 1280 et 390 px dans les deux thèmes ; defar : `node scripts/importer-wf.mjs … 0.10.0`, registre à 46 composants, `npm test` vert |
| 1 | **Métamodèle, validateur, renommage** | `schemas/screen.schema.json`, `src/validateur.js`, `src/validateur-ecrans-modeles.js` (nouveau), `src/references.js`, `src/wf-extensions.json`, `tests/valides/screen/`, `tests/invalides/screen/` + `attendus.json`, `tests/validateur-ecrans-modeles.test.js` (mutations), `tests/edition.test.js` ; `docs/metamodele.md` (« Calendrier », « Assistant »), `docs/schemas.md`, `docs/validateur.md` | `npm test` vert ; une mutation par code de 6.2 produisant exactement son anomalie ; `npm run valider` sans erreur sur les trois exemples |
| 2 | **Contrat et référence** : conditions avec compositions, `validate?step`, création avec transition, `_allowed` de `/defaults`, retrait du calendrier, rangs d'écran, OpenAPI, module `src/calendrier.js`, actions de scénario | `src/execution/{moteur,api,meta,openapi,workflow,scenarios}.js`, `src/calendrier.js`, `schemas/scenarios.schema.json`, `tests/vecteurs/calendrier.json`, `tests/vecteurs/filtres.json`, `tests/execution-ecrans-modeles.test.js` ; `docs/contrat-api.md`, `docs/execution.md`, `docs/scenarios.md`, `docs/expressions.md` (vecteurs sans décalage) | `npm test` vert ; vecteurs joués par la référence ; chaque refus de 8.3 et 8.4 testé |
| 3 | **Exemples, maquettes, éditeur wf, contrôles** | les trois écrans, règles, menus (`feature.json` et `app.json`), `demande-list`, les scénarios de 13, `examples/conges/requirements.json` (besoin tracé du calendrier) ; `src/maquettes/{ecran,pages}.js`, `src/ecrans-wf.js`, `src/comparaison.js`, `src/studio/vues-ecrans.js`, `src/fabrication/controles.js` ; modèles embarqués de `spring-react` régénérés ; `docs/maquettes.md`, `docs/ecrans-wf.md`, `docs/fabrication.md` | `npm test` vert ; `npm run valider` sans erreur ; `npm run scenarios` sur la référence : 22/22, 26/26, 45/45 ; `npm run maquettes` sans avertissement ; aller-retour wf sans perte |
| 4 | **Socle `spring-react`** : conditions avec compositions, `validate?step` (membres cités par erreur, sur `Validation.dependances`), création avec transition en une transaction, `_allowed` de `/defaults`, retrait du calendrier, rangs, OpenAPI, vecteurs | `api/Routeur.java`, `api/Meta.java`, `api/OpenApi.java`, `moteur/{Ecriture,Validation,Processus}.java`, `processus/MoteurDeWorkflow.java`, tests ; `cibles/spring-react/AVANCEMENT.md`, `docs/cibles/spring-react.md` | `DEFAR_TEST_JDBC_URL=… mvn -q -f cibles/spring-react/pom.xml clean verify` vert (PostgreSQL local) ; scénarios des trois applications par HTTP sur l'application fabriquée, mêmes totaux que la référence ; comparaison à l'oracle (famille `reference`) ; bons de livraison refaits |
| 5 | **Client web** | `src/api/{types,api}.ts`, `src/modele/calendrier.ts`, `src/rendu/Calendrier.tsx`, `src/rendu/Assistant.tsx`, `src/ecrans/assistant.ts`, `src/rendu/Bouton.tsx`, `src/ecrans/PageEcran.tsx` (conditions), `src/modele/modele.ts` (rangs), `src/rendu/index.ts`, Vitest (vecteurs `calendrier.json`), Playwright (planning de gestion-salles, calendrier de conges, assistant de suivi-achats, 390 px), `e2e/joueur.ts` ; `docs/client-web.md`, `AVANCEMENT.md`, captures | `npm run build` sans erreur, Vitest et Playwright verts (console sans erreur, pas de débordement à 390 px), scénarios rejoués à l'écran pour les nouvelles actions |
| 6 | **Clôture** : relecture croisée de `docs/` (une cible écrite depuis la spécification seule doit y trouver chaque règle de 4.4, 7 et 8), `CLAUDE.md` (« Fait », « À faire » point 6), `docs/orientation.md` ; mention « mis en œuvre » en tête de ce document, avec les écarts | docs | `npm test` vert ; liste des écarts entre ce document et le code |

La cible .NET (`cibles/dotnet-react/`, à laquelle ce chantier ne touche pas) rattrapera ces ajouts depuis `docs/contrat-api.md`, `docs/execution.md`, `docs/metamodele.md`, `docs/scenarios.md` et les vecteurs.

## 15. Questions ouvertes et choix faits

1. **Disponibilité (« la salle est-elle libre ? »)**. Non couverte. Choix : ne pas élargir les droits du calendrier ; le planning va aux rôles qui voient tout. Un mode « occupation » (période et ligne seulement, sans `id` ni `_display`, ouvert par un rôle déclaré pour cela) demanderait une notion nouvelle des droits : chantier à part, s'il est demandé.
2. **Lignes vides** (toutes les salles, même libres). Choix : non. Pour qui ne voit qu'une partie des enregistrements, une ligne vide dirait « libre » à tort ; pour qui voit tout, le besoin réel est la disponibilité (point 1).
3. **Création depuis une case et glisser-déposer**. Choix : hors champ. La création demanderait de passer des valeurs initiales dans l'adresse d'un formulaire ; le glisser-déposer, un `PATCH` avec `_version` précédé d'une validation à blanc. Un bouton dans l'en-tête suffit.
4. **Vue jour avec grille horaire**. Choix : hors champ ; les heures sont écrites dans les éléments. La géométrie d'une grille horaire est la partie la plus coûteuse à reproduire dans wf, le client et les maquettes.
5. **Premier jour de la semaine**. Choix : le lundi (ISO 8601), pour toutes les applications ; à lire dans `app.locale` le jour où une application ne sera pas francophone.
6. **Borne de 200 sans pagination**. Choix : la garder. C'est la borne d'une liste, une fenêtre de plus de 200 éléments est illisible, et les `filters` réduisent. À revoir si un vrai planning la dépasse régulièrement.
7. **`color` limité aux énumérations**. Choix : oui ; le booléen viendra si un écran le demande. `from` et `to` limités aux attributs directs : un chemin à travers une relation ferait dépendre la période d'un autre enregistrement et compliquerait le filtre.
8. **Désigner une étape par son numéro** (API, scénarios). Choix : le numéro. Il est stable pour tous les utilisateurs (pas de `roles` sur une étape) et les étapes masquées comptent. Insérer une étape renumérote les scénarios `validate` de l'écran : c'est au studio de le faire (opération d'édition), pas à l'analyste.
9. **`_display` servi quand l'attribut d'affichage est illisible**. Choix : hors de ce chantier. La fuite concerne toutes les listes et relations ; la corriger change le comportement de toutes les cibles. À traiter avec l'alignement des listes sur « lisible partout » (conception des agrégats, question 2).
10. **Enregistrement intermédiaire de l'assistant**. Choix : refusé. Un brouillon créé à chaque étape ferait tomber les obligatoires des étapes suivantes et déclencherait audit et événements. Un brouillon local (`sessionStorage`) est refusé aussi : postes partagés, données personnelles, plusieurs onglets.
11. **`PATCH …?transition`**. Choix : non (8.4). Le formulaire garde son enchaînement « enregistrer, valider à blanc, déclencher ».
12. **Transition en création pour les formulaires**. Choix : oui, dans le même chantier. C'est un changement visible (« Soumettre » apparaît dès la création de `demande-detail` et `reservation-detail`), voulu pour qu'un bouton de transition suive une seule règle.
13. **Fusionner `validate?step=N` et `validate?transition`**. Choix : non. Deux appels simples valent mieux qu'un appel composé pour la seconde cible ; le second n'a lieu que si le premier ne rend rien.
14. **Libellés du client** (jours, mois, « Non renseigné », « Étape 2 sur 4 »). En français, comme les autres messages ; même limite que les libellés d'agrégats.

## 16. Hors champ

- Vue jour, grille horaire, récurrence, calques (jours fériés sur le planning des absences).
- Calendrier sur les lignes d'une composition, ou sur une relation de l'enregistrement d'un formulaire.
- Assistant qui crée plusieurs enregistrements, ou des enregistrements de plusieurs entités.
- Étapes à embranchements (autre que sauter une étape par `when`).
- Assistant dans une API déclarée (`feature.json`, rubrique `api`).
