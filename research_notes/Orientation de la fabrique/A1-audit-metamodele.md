# Audit A1 — Métamodèle de defar : complétude et générabilité

Audit du 4 décembre 2026, sur le dépôt `/home/user/defar` au commit `d316be3`. Aucun fichier du dépôt n'a été modifié. Les scripts d'essai et leurs sorties sont dans `/tmp/claude-0/-home-user-defar/f937b193-026b-5fb9-bc25-b8ee659945ea/scratchpad/audits/essais-A1`.

Les preuves sont citées sous la forme `fichier:ligne` (chemins relatifs à la racine du dépôt) ou `essai En.xx` (annexe A).

## 0. En bref

Le métamodèle est aujourd'hui un bon **langage de spécification** : neuf schémas stricts, un validateur de références qui tient ses promesses (311 tests verts, exemple de référence sans anomalie), une modularité claire. Ce n'est pas encore une **entrée de générateur**. Deux raisons.

1. **Il manque des notions sans lesquelles l'exemple de référence lui-même ne peut pas devenir une application qui fonctionne.** Personne ne renseigne le demandeur d'une réservation, l'utilisateur connecté n'existe pas dans le modèle, on ne sait pas quel écran ouvre « Nouvelle réservation », l'écran « Réservations à valider » ne peut pas dire « à valider », le chef de service désigné comme approbateur n'a aucun écran pour approuver et ne voit même pas la réservation, les deux notifications citent des modèles qui n'existent nulle part, le rôle `directeur` n'est attribuable à personne (section 2).
2. **Ce qui est modélisé laisse sa sémantique au générateur.** Sur 123 variantes de l'exemple soumises au validateur, 89 passent sans aucune anomalie alors qu'elles obligent un générateur à choisir seul (annexe A). Les expressions héritent sans le dire de la sémantique de JavaScript : avec l'implémentation de référence de JSON Logic, `capaciteMax` est vraie quand le nombre de participants est vide, et `hoursBetween` rend 2 ou 3 heures selon le fuseau du serveur (essai E3).

Rien de cela ne remet en cause les décisions de `CLAUDE.md`. Les propositions de cet audit restent dans leur cadre : JSON et JSON Schema, un fichier par bloc, désignation par le nom, règles nommées, types d'éléments fournis par des modules, indépendance de la pile. Deux décisions demandent un amendement explicite : la liste des ajouts de la plateforme aux écrans (à étendre) et « JSON Logic standard » (à restreindre à un profil typé dont la sémantique est écrite).

L'effort prioritaire n'est pas d'ajouter des notions, mais d'**écrire la sémantique d'exécution** de celles qui existent et de la rendre **vérifiable par des scénarios**. C'est aussi la condition d'une fabrique sans relecture de code : le modèle, les scénarios et les contrôles deviennent les seuls objets relus par un humain.

## 1. Périmètre et méthode

**Lu en entier** : `CLAUDE.md`, `docs/metamodele.md`, `docs/schemas.md`, `docs/validateur.md`, `docs/types-elements.md`, `docs/edition.md`, `docs/studio.md`, `docs/propositions-wf.md`, les neuf schémas de `schemas/`, `examples/gestion-salles`, `examples/catalogue` (dont le schéma et le validateur du type `workflow`), `src/validateur.js`, `src/operateurs.js`, `src/regles.js`, `src/projet.js`, `src/types.js`, `src/schemas.js`, `src/references.js`, `src/wf-registre.json`, et les cas de `tests/valides`.

**Trois méthodes.**

1. *Générateur à la main* : dérouler l'exemple de référence comme le ferait un générateur, écran par écran, et noter chaque endroit où il faut inventer (section 2).
2. *Mutations* : 123 variantes de l'exemple passées au validateur du dépôt (importé en lecture seule). Une variante acceptée sans anomalie alors que son sens n'est pas défini est une imprécision ; une variante refusée par le schéma alors que le besoin est courant est un manque (annexe A).
3. *Évaluation* : les expressions de l'exemple évaluées avec `json-logic-js` 2.0.5 (implémentation de référence de JSON Logic) et les opérateurs de `src/operateurs.js`, sous trois fuseaux horaires (essai E3).

**Échelle de gravité**, pour un premier générateur d'application : *décisif* = le bloque ou le fausse ; *important* = le générateur peut avancer en fixant une convention, qui doit être écrite avant un second générateur ou une seconde application ; *secondaire* = peut attendre un besoin réel.

**Limites** : voir la section 7. En particulier, ni le dépôt `ismomh/wf` ni le moteur BusinessLifecycle existant n'ont été examinés ; seuls leurs extraits présents dans defar l'ont été.

## 2. Épreuve préalable : générer `gestion-salles` à la main

Scénario : un agent réserve une salle, son chef de service valide, le directeur valide au-delà de 50 participants. Voici ce qu'un générateur rencontre, dans l'ordre.

| # | Étape | Ce que dit le modèle | Ce que le générateur doit inventer |
|---|---|---|---|
| 1 | Connexion | `auth: { provider: keycloak }` (`examples/gestion-salles/app.json:26`), rôles applicatifs `agent` et `gestionnaire-salles` (`app.json:18-21`) | Le lien entre un compte de l'annuaire et un rôle applicatif ; le lien entre un compte et un `rh-socle:Agent`. Le schéma refuse toute correspondance (essai E2.57) et `auth.params` est un objet libre (`schemas/app.schema.json:93`, essai E2.58). |
| 2 | Menu | Groupe « Réservations » qui reprend tout le module, groupe « Administration » qui reprend `reservations:types-salle` (`app.json:23-24`) ; l'entrée `types-salle` propose la catégorie « Administration » (`features/gerer-salles/feature.json:8`) | Si `types-salle` apparaît une ou deux fois, dans quel ordre, et ce que vaut `category` face à `group`. |
| 3 | Liste « Mes réservations » | Tableau paginé de cinq colonnes (`screens/reservation-list.json:24-34`) ; filtre du rôle : `currentUser` sur `demandeur` (`roles.json:16-20`) | Le tri par défaut, la taille de page, la recherche. Et surtout la liste sera **vide** : voir l'étape 5. |
| 4 | « Nouvelle réservation » | `operation: create` (`reservation-list.json:17`) | L'écran ouvert. Rien ne relie la liste à `reservation-detail`. Pour `Salle`, il n'existe aucun formulaire : `salle-list.json:13-17` porte le même bouton et le dossier `gerer-salles/screens` ne contient que deux listes. Comment rouvrir une réservation existante depuis la liste n'est pas dit non plus. |
| 5 | Saisie et enregistrement | Champs `objet`, `salle`, `debut`, `fin`, `participants` (`reservation-detail.json:22-58`) | **Qui renseigne `demandeur` ?** Aucun écran, aucune API (`features/reserver-salle/feature.json:15`), aucune valeur par défaut ne l'écrit, et une relation n'a pas de propriété `default` (`schemas/domain.schema.json:317-335`). Or le filtre (`roles.json:18`), l'approbateur (`rules.json:23`), la notification (`workflow.json:35`) et une colonne (`reservation-validation.json:23`) le lisent. |
| 6 | « Soumettre » | Transition réservée au rôle `demandeur`, condition `capaciteMax` (`workflow.json:13-24`) | Si le formulaire est enregistré avant la transition ; ce que voit l'utilisateur quand la condition est fausse (une règle `condition` n'a pas de message, `schemas/rules.schema.json:72`). Avec `participants` vide, `capaciteMax` est vraie en JSON Logic (essai E3.1a). |
| 7 | Circuit d'approbation | `valider` porte `approval: circuit-validation`, sans rôle (`workflow.json:25-30`) ; étape 1 : règle `chefDuDemandeur` ; étape 2 : rôle `directeur` si plus de 50 participants (`workflow.json:62-85`) | Quand le circuit démarre et qui le démarre ; où l'approbateur agit ; comment il refuse (le circuit n'a pas d'issue de refus, essai E2.26 ; `rejeter` est réservé au `gestionnaire`, `workflow.json:50-52`). |
| 8 | Le chef de service approuve | — | **Il ne peut pas.** En tant qu'agent, il n'a que la fonctionnalité `reserver-salle` (`roles.json:7-9`) et son filtre ne lui montre que ses propres réservations (`roles.json:16-20`). L'écran de validation appartient à une fonctionnalité ouverte aux seuls `gestionnaire` et `directeur` (`roles.json:29-33`, `48-50`). |
| 9 | « Valider » | Bouton réservé au `gestionnaire` dans le formulaire (`reservation-detail.json:81-89`) | Ce que fait ce clic : le gestionnaire n'est approbateur d'aucune étape. La description du rôle dit pourtant « Valide les réservations » (`roles.json:28`). Trois réponses différentes à « qui valide ? » cohabitent dans l'exemple. |
| 10 | Le directeur approuve | Rôle `directeur` déclaré (`roles.json:45-55`) | **Personne ne peut l'avoir** : il n'est ni exporté (`module.json:12`) ni inclus dans un rôle applicatif (`app.json:18-21`), et l'inclure sans l'exporter est refusé (essai E2.33). Une réservation de plus de 50 participants reste « Soumise » pour toujours. Le validateur ne le voit pas (0 anomalie sur l'exemple). |
| 11 | « Réservations à valider » | Gabarit `masterDetail`, tableau sélectionnable et carte de détail (`reservation-validation.json:14-84`) | Que la liste ne montre que les réservations soumises, et seulement celles qui attendent l'utilisateur : aucun filtre d'écran n'existe (essai E2.04). `docs/studio.md:145` suppose pourtant que le directeur « ne voit que les réservations de plus de 50 participants à approuver ». Que la carte affiche la ligne sélectionnée n'est écrit nulle part. |
| 12 | Notifications | `template: reservation-validee` (`workflow.json:37`), `template: preparer-salle` (`features/gerer-salles/subscriptions.json:9`) | L'objet, le corps, le canal, l'adresse du destinataire. Aucun fichier ne définit ces modèles ; un modèle inexistant passe (essai E2.34) ; canal et objet sont refusés (essai E2.35). Le rôle `rh-socle:lecteur` interdit d'ailleurs de lire `Agent.email` (`examples/catalogue/rh-socle/roles.json:7`). |
| 13 | API externe « Réservations validées » | `operation: list` sur `Reservation`, visibilité `external` (`features/valider-reservation/feature.json:11-19`) | Le filtre « validées » : une API n'a ni filtre, ni tri, ni pagination (essai E2.42). L'API expose donc toutes les réservations au prestataire. Les droits d'un client technique « restent à modéliser » (`docs/metamodele.md:364`). |
| 14 | Données | Liste de référence `TypeSalle` sans valeur (`domain.json:15-23`) | Les types de salle, les salles d'essai, les agents. Aucune donnée initiale ou d'exemple n'est modélisable. |

**Conclusion.** Huit étapes sur quatorze demandent une invention qui change le comportement de l'application (5, 7, 8, 9, 10, 11, 12, 13). L'exemple « doit toujours rester valide » (`CLAUDE.md`), et il l'est au sens du validateur ; il n'est pas pour autant exécutable. Je recommande d'ajouter à cette exigence : l'exemple de référence doit passer ses scénarios d'acceptation (section 3.1).

## 3. Question 1 — Complétude

### 3.0 Synthèse

| # | Sujet | État actuel | Gravité (1er générateur) |
|---|---|---|---|
| 1 | Scénarios d'acceptation, données d'exemple | Absents ; format « à construire » (`docs/studio.md:147`) | **Décisif** (pas d'oracle) |
| 2 | Libellés et langues | Chaînes simples, libellé d'attribut facultatif, aucune langue déclarée | Important (libellés par défaut), secondaire (langues) |
| 3 | Recherche, filtres, tri, pagination | `paged` seulement | **Décisif** |
| 4 | Navigation entre écrans | Rien | **Décisif** |
| 5 | Tableaux de bord, indicateurs | Valeurs fixes | Important |
| 6 | Rapports, exports, impressions | `operation: export / print` sans définition | Important (export de liste), secondaire (rapports) |
| 7 | Pièces jointes | Un fichier par attribut | Secondaire |
| 8 | Numérotation automatique | Rien | Important |
| 9 | Valeurs par défaut | Constantes, non contrôlées ; rien pour les relations ni le dynamique | **Décisif** (utilisateur courant, date du jour) |
| 10 | Attributs calculés, agrégats | `computed` sans sémantique de stockage ; agrégats par `reduce` non vérifiés | Important |
| 11 | Unicité composée | Rien | Important |
| 12 | Historique, audit | Booléens ; attributs d'audit non adressables | Important |
| 13 | Notifications | Identifiant de modèle sans définition | **Décisif** |
| 14 | Tâches planifiées | Type candidat | Secondaire |
| 15 | Paramètres applicatifs | Type candidat ; seuils en dur | Secondaire |
| 16 | Données initiales et de référence | Rien ; listes de référence sans valeurs ni clé | **Décisif** avec le sujet 1 |
| 17 | Intégrations sortantes | `source` = libellé ; `callApi` interne | Secondaire au départ, important ensuite |
| 18 | Délégation, absence | `delegation: true` | Important |
| 19 | Multi-structures | `dataScope` = nom d'un membre | Important (à refuser tant que non défini) |
| 20 | Archivage | Suppression logique seulement | Secondaire |
| + | Utilisateur et identité | Aucune notion dans le noyau | **Décisif** (section 4.1) |
| + | Déroulement des approbations | Structure sans sémantique | **Décisif** (section 4.3) |
| + | Évolution d'une application déployée | Journal des renommages non conservé | Important (section 3.21) |
| + | Écrans sur l'entité d'une dépendance | Refusés par les schémas | Secondaire (section 3.22) |

### 3.1 Scénarios d'acceptation et données d'exemple

**État.** Aucun des neuf schémas ne décrit un scénario ni une donnée. `docs/studio.md:140-143` prévoit des données d'exemple « générées » et des « cas d'essai (données, rôle, actions, résultat attendu) », et classe leur format dans « à construire » (`docs/studio.md:147`).

**Pourquoi c'est décisif.** L'objectif est de dériver l'application *et ses tests* du modèle, avec le moins d'intervention humaine possible sur le code. Sans scénario, rien ne distingue une application générée correcte d'une application générée plausible : chaque imprécision de la section 4 est tranchée en silence par le générateur. Les scénarios sont aussi le seul moyen de vérifier une règle `toImplement` écrite par un développeur ou par un agent.

**Proposition minimale.**

- Fichier du noyau `features/<fonctionnalité>/scenarios.json`, validé par un schéma `scenarios`. Vocabulaire fermé, pas de texte libre exécutable :

```json
{
  "$schema": "https://fabrique.local/schemas/scenarios/v1.json",
  "scenarios": [
    {
      "id": "capacite-depassee",
      "label": "Une réservation au-delà de la capacité ne peut pas être soumise",
      "given": { "data": ["salles-exemple"], "as": "awa", "at": "2027-01-10T08:00" },
      "when": [
        { "create": "Reservation", "set": { "objet": "Séminaire", "salle": "A1", "debut": "2027-01-12T09:00", "fin": "2027-01-12T11:00", "participants": 15 } },
        { "transition": "soumettre" }
      ],
      "then": [
        { "refused": { "rule": "capaciteMax" } },
        { "state": "BROUILLON" }
      ]
    }
  ]
}
```

- Actions : `create`, `update`, `delete`, `transition`, `approve`, `reject`, `callApi`, `emit`, `wait` (durée ISO 8601, pour les délais), changement d'acteur (`as`).
- Vérifications : `state`, `value`, `refused` (par nom de règle, de contrainte ou de droit), `sees` / `doesNotSee` (instances visibles d'un acteur), `can` / `cannot` (transition, opération), `notified` (modèle, destinataire), `emitted` (événement).
- Acteurs déclarés une fois par projet (`scenarios/actors.json`) : nom, rôles applicatifs, instance de l'entité principale (section 4.1).
- Le même fichier est joué par l'interpréteur de l'aperçu (`docs/studio.md:139`) et contre l'application générée (par ses API). Un écart entre les deux est une anomalie du générateur, trouvée sans relecture de code.
- Contrôles du validateur : références (toutes à ajouter à `REFERENCES_NOYAU`), et un avertissement `a-developper-sans-scenario` pour toute règle `toImplement` qu'aucun scénario n'exerce.
- L'analyste ne lit pas ce JSON : le studio le présente en phrases (« Étant donné… quand… alors… »), calculées comme les résumés de `src/comparaison.js`.

Les données sont traitées en 3.16.

### 3.2 Libellés et langues

**État.** Tous les libellés sont des chaînes dans une seule langue (`schemas/domain.schema.json:50-58`, `:81`, `:144` ; `schemas/feature.schema.json:34` ; `schemas/screen.schema.json:10`). Le libellé d'un attribut est facultatif : dans l'exemple, six des sept attributs de `Reservation` n'en ont pas (`domain.json:44-53`) ; un générateur afficherait « debut » ou « Debut ». Les textes des écrans sont en ligne (`reservation-list.json:16`). Le manifeste ne déclare aucune langue (essai E2.53).

**Gravité.** Important pour les libellés par défaut : la qualité visible de l'application en dépend dès le premier jour. Secondaire pour le multilingue.

**Proposition minimale.**

- Règle de dérivation écrite (camelCase → mots, majuscule initiale) et avertissement `libelle-manquant` sur tout attribut ou relation sans `label` : l'assistant propose alors « Début ».
- Messages par défaut des contraintes prédéfinies (`message` y est facultatif, `schemas/domain.schema.json:352`) : gabarits fixés par la plateforme, par langue.
- Multilingue, plus tard, sans toucher aux schémas existants : le modèle porte la langue par défaut ; des fichiers `i18n/<langue>.json` par module traduisent par chemin d'élément (`entities.Salle.attributes.nom.label`, `rules.pasDeChevauchement.message`). `app.json` déclare `locale: { default, others }`. Les clés sont des chemins d'éléments, donc couvertes par le genre `cle-element` du renommage.

### 3.3 Recherche, filtres, tri, pagination

**État.** `wf-table` n'a que `columns`, `rows`, `selectable`, `paged`, `total`, `empty` (`src/wf-registre.json`, composant `wf-table`). `sortable`, `sort`, `filter`, `search`, `page-size` ne produisent qu'un avertissement « attribut inconnu » (essai E2.03), que rien ne bloque (`docs/validateur.md:9`). Aucun filtre propre à un écran (essai E2.04). Une API `list` n'a ni filtre, ni tri, ni pagination (essai E2.42).

**Gravité.** Décisif. Tri par défaut et taille de page changent le comportement visible ; « Réservations à valider » et « Réservations validées » sont inexprimables (section 2, étapes 11 et 13).

**Proposition minimale.** Des ajouts de la plateforme sur `table` et `list`, dans la lignée de `bind`. Les valeurs restent des chaînes ou des listes de chaînes, comme l'exige le format wf (`schemas/screen.schema.json:114-122`) ; les conditions passent donc par des **règles nommées**, ce qui respecte la décision sur les règles :

```json
{ "table": {
    "bind": ["objet", "salle.nom", "debut", "demandeur.nomComplet"],
    "filter": "aValider",
    "sort": ["-debut"],
    "search": ["objet", "salle.nom"],
    "filters": ["salle", "debut"],
    "page-size": 20,
    "screen": "reservation-detail"
} }
```

- `filter` : nom d'une règle d'usage `filter` ou `condition` portant sur l'entité ; elle se combine par ET au filtre du rôle.
- `sort` : chemins, préfixe `-` pour décroissant. `search` : chemins couverts par la recherche plein texte. `filters` : chemins proposés comme filtres à l'utilisateur. `page-size` : entier.
- Valeurs par défaut écrites dans la spec : tri sur l'attribut `display`, 20 lignes, pas de recherche.
- Mêmes propriétés `filter` et `sort` sur une API `list`, pagination normalisée (section 4.8).
- « À valider par moi » : une règle `filter` fournie par `business-lifecycle` (section 4.3).
- Chaque attribut est ajouté à `REFERENCES_NOYAU` (genres `regle` et `chemin`).

### 3.4 Navigation entre écrans

**État.** Aucun attribut de la plateforme ne désigne un écran cible. `operation: create` ne dit pas quel formulaire s'ouvre, y compris quand il n'en existe aucun (`salle-list.json:13-17`, essai E2.07) ou quand il en existe deux (essai E2.08). Le clic sur une ligne n'est pas décrit. Les attributs `href` et `opens` de wf ne sont pas vérifiés (essai E2.06). Une entrée de menu peut ouvrir un formulaire sans dire sur quelle instance (`examples/catalogue/rh-socle/features/agent-carriere/feature.json:5`).

**Gravité.** Décisif.

**Proposition minimale.**

- Attribut de la plateforme `screen` (identifiant d'écran du module) sur `button`, `table`, `list`, `dropdown` : écran ouvert par le bouton, ou par l'activation d'une ligne.
- Règle par défaut, écrite et vérifiée : sans `screen`, la cible est l'unique écran de gabarit `form` de la même entité dans le module ; s'il n'y en a aucun, le générateur produit un formulaire par défaut depuis le domaine (et le dit dans son rapport) ; s'il y en a plusieurs, erreur `ecran-cible-ambigu`.
- Une entrée de menu ne peut viser un `form` qu'avec un mode explicite (`"mode": "create"`), sinon erreur.
- Nouveau genre de référence `ecran` dans `REFERENCES_NOYAU` : `menu/*/screen` et les `transition` des boutons n'y figurent pas aujourd'hui (`src/references.js:64-72`), ce que `docs/edition.md:100` reconnaît.

### 3.5 Tableaux de bord et indicateurs

**État.** Un tableau de bord sans entité ne peut rien lier (essai E2.15) ; `kpi.value` est une constante (`tests/valides/screen/tableau-de-bord-sans-entite.json:8-9`, essai E2.16). wf n'a pas de composant graphique.

**Gravité.** Important : absent de `gestion-salles`, attendu dans presque toute application de gestion.

**Proposition minimale.** Un bloc `features/<f>/indicators.json` : nom → `{ entity, aggregate: count | sum | avg | min | max, of, filter (règle nommée), groupBy }`, et un attribut de la plateforme `indicator` sur `kpi`, `progress` et un futur composant graphique. Les droits et filtres du rôle s'appliquent à l'indicateur comme à une liste. Côté wf : un composant `chart`.

### 3.6 Rapports, exports, impressions

**État.** `operation` accepte `export` et `print` (`schemas/screen.schema.json:92`) sans format, ni colonnes, ni modèle (essai E2.09) ; l'exemple s'en sert (`salle-list.json:20-25`). Les rapports sont un « type candidat » (`docs/metamodele.md:78`).

**Gravité.** Important pour l'export d'une liste, secondaire pour les rapports mis en page.

**Proposition minimale.** Écrire la sémantique par défaut : `export` = fichier tableur des colonnes liées du tableau, avec le filtre et le tri courants, toutes pages, dans la limite des droits du rôle ; `print` = version imprimable de l'écran courant. Les rapports mis en page deviennent un type d'élément `report` fourni par un module du catalogue (requête, format, modèle de document, paramètres), selon le mécanisme existant.

### 3.7 Pièces jointes

**État.** Les types `file` et `image` portent `accept` et `maxSize` (`schemas/domain.schema.json:257-276`), pour un seul fichier par attribut. Pas de pièces jointes multiples, pas d'accès aux métadonnées (nom, taille, auteur).

**Gravité.** Secondaire : une entité « pièce jointe » en composition couvre le besoin.

**Proposition minimale.** Option `"multiple": true` (avec `maxCount`) sur `file` et `image`. Les métadonnées et le stockage restent l'affaire du générateur.

### 3.8 Numérotation automatique

**État.** Rien. Une valeur par défaut ne peut pas être une expression (essai E1.06).

**Gravité.** Important : numéro de demande, référence de dossier.

**Proposition minimale.** Option d'attribut `text` ou `integer` : `"sequence": { "format": "RES-{yyyy}-{n:5}", "resetEvery": "year" }`, qui implique lecture seule et unicité. La spec fixe que la numérotation peut avoir des trous (une numérotation sans trou est un besoin à déclarer à part).

### 3.9 Valeurs par défaut

**État.** `default` est une constante du type de l'attribut. Elle n'est pas confrontée aux bornes (essai E1.02), n'a pas de format pour les dates (essai E1.04), et pour un attribut `reference` c'est une chaîne sans clé désignée (essai E1.05, `schemas/domain.schema.json:292`). Pas de valeur dynamique (essai E1.06). Les relations n'ont pas de `default` (`schemas/domain.schema.json:317-335`).

**Gravité.** Décisif : « le demandeur est l'utilisateur connecté » est la première chose que l'exemple attend (section 2, étape 5).

**Proposition minimale.**

```json
"demandeur": { "kind": "manyToOne", "target": "rh-socle:Agent", "required": true, "readOnly": true,
               "default": { "expr": { "currentUser": [] } } },
"dateDemande": { "type": "date", "default": { "expr": { "today": [] } } }
```

- `default` accepte une constante ou `{ "expr": … }`, sur les attributs et sur les relations `manyToOne`.
- Le validateur vérifie la constante contre le type, les bornes, l'énumération, et la clé métier de la liste de référence (3.16).
- La valeur par défaut est posée à la création, par l'écran comme par l'API.

### 3.10 Attributs calculés et agrégats

**État.** `computed` = description + `expr` ou `toImplement` (`schemas/domain.schema.json:301-315`). Non dit : stocké ou recalculé, triable et filtrable ou non. Acceptés sans anomalie : un calculé obligatoire, unique et avec défaut (essai E1.07), un calculé dont l'expression rend un booléen pour un type `date` (essai E1.08), un calculé qui dépend de lui-même (essais E1.09, E1.10). Un agrégat sur une relation s'écrit avec `reduce`, dont les variables ne sont pas vérifiées (`docs/validateur.md:100`, essai E1.11) et dont le résultat devient `null` dès qu'une valeur manque (essai E3.8a).

**Gravité.** Important.

**Proposition minimale.**

- Sémantique écrite : un calculé est en lecture seule, non stocké, recalculé à la lecture ; `"stored": true` le persiste et le recalcule à chaque enregistrement de l'instance.
- Schéma : `computed` exclut `required`, `default`, `unique`. Validateur : cycles entre calculés, type du résultat.
- Opérateurs d'agrégat dans la bibliothèque fermée : `count`, `sum`, `avg`, `min`, `max` sur une relation à plusieurs, avec un attribut et un filtre facultatif (`{ "sum": [{ "var": "lignes" }, "montant"] }`). Ils se traduisent en SQL ; le validateur vérifie l'attribut sur l'entité cible.

### 3.11 Unicité composée

**État.** `unique` par attribut seulement (`schemas/domain.schema.json:148`) ; accepté sur un booléen ou une image (essai E1.12). Pas d'unicité sur plusieurs membres ni sur une relation (essais E1.13, E1.14). La portée avec la suppression logique, activée par défaut, n'est pas dite.

**Gravité.** Important.

**Proposition minimale.** Une contrainte prédéfinie de plus, dans l'esprit des « contraintes prédéfinies paramétrées » : `{ "rule": "unique", "fields": ["salle", "debut"], "message": "…" }`, où `fields` accepte attributs et relations `manyToOne`. Sémantique écrite pour les deux formes : parmi les instances non supprimées, valeurs vides non comparées, texte insensible à la casse sauf option.

### 3.12 Historique et audit

**État.** `audit`, `softDelete`, `optimisticLock`, `history` sont des booléens (`schemas/domain.schema.json:403-417`). Les quatre informations d'audit (`docs/metamodele.md:146`) n'ont pas de nom : on ne peut ni les afficher ni filtrer dessus (essai E2.01). `history: true` passe sans dire ce qui est conservé ni où on le consulte (essai E1.28). Aucune trace des transitions ni des décisions d'approbation (qui, quand, avec quel commentaire).

**Gravité.** Important : le journal des décisions est attendu de toute application à circuit d'approbation.

**Proposition minimale.**

- Membres réservés, adressables en lecture dans `bind`, `sort`, `filter` et les expressions quand `audit` est actif : `createdBy`, `createdAt`, `updatedBy`, `updatedAt`. Le validateur les résout et refuse qu'un attribut porte ces noms (aujourd'hui acceptés, essai E1.20).
- `history` : chaque modification d'attribut est tracée (auteur, date, attribut, avant, après) ; un composant de la plateforme `history` l'affiche dans un formulaire.
- Journal du workflow fourni par `business-lifecycle` : transitions et décisions, affichables par un composant du même module.

### 3.13 Notifications

**État.** `notify: { to, template }` dans le workflow (`examples/catalogue/business-lifecycle/schemas/workflow.schema.json:87-101`) et les abonnements (`schemas/subscriptions.schema.json:41-54`). `template` est un identifiant que rien ne définit (`docs/validateur.md:107`, essai E2.34). Canal, objet et corps sont refusés (essai E2.35). Le destinataire peut être une expression qui rend n'importe quoi (essai E2.36) ; l'attribut qui porte l'adresse n'est pas désigné.

**Gravité.** Décisif : l'exemple cite deux modèles sans contenu.

**Proposition minimale.** Un fichier du noyau `notifications.json` à la racine du module. Le même argument que pour les événements s'applique (`docs/metamodele.md:519`) : les notifications sont citées par des fichiers du noyau.

```json
{
  "$schema": "https://fabrique.local/schemas/notifications/v1.json",
  "notifications": {
    "reservation-validee": {
      "label": "Réservation validée",
      "entity": "Reservation",
      "channels": ["email", "inApp"],
      "subject": "Votre réservation « {{objet}} » est validée",
      "body": "La salle {{salle.nom}} est réservée du {{debut}} au {{fin}}.",
      "screen": "reservation-detail"
    }
  }
}
```

- Les `{{chemin}}` sont vérifiés comme des `bind` (pour un abonnement : contre la charge utile).
- Destinataires : un rôle, une règle d'usage `approver` (à renommer « personnes » si elle sert aux deux), ou un chemin vers l'entité principale ; l'adresse vient de la déclaration d'identité (section 4.1).
- Les canaux disponibles et leur configuration (serveur de messagerie) sont dans le manifeste, hors modèle métier.
- Le validateur vérifie `template` ; genre de référence `notification` dans `REFERENCES_NOYAU` et dans les `references` du type `workflow`.

### 3.14 Tâches planifiées

**État.** Type candidat (`docs/metamodele.md:76`). Les relances d'approbation (`timeout`) supposent un ordonnanceur qui n'est décrit nulle part. `docs/metamodele.md:504` cite l'émission d'un événement « par un traitement planifié », qui n'existe pas.

**Gravité.** Secondaire pour le premier générateur, à condition que le moteur de workflow porte ses propres minuteries.

**Proposition minimale.** Type d'élément `job` fourni par un module du catalogue : planification (expression cron ou intervalle ISO 8601), entité et filtre (règle nommée), action (`transition`, `set`, `notify`, `emit`, `toImplement`). Rien dans le noyau.

### 3.15 Paramètres applicatifs

**État.** Type candidat (`docs/metamodele.md:81`). Les seuils sont en dur dans les expressions : 50 participants (`workflow.json:76-83`), 20 participants (`features/gerer-salles/subscriptions.json:8`).

**Gravité.** Secondaire au départ : changer un seuil demande aujourd'hui une régénération, ce qui est acceptable si la fabrique régénère vite.

**Proposition minimale.** `settings.json` à la racine du module : nom → `{ type, default, label, editableBy }`, et un opérateur `{ "setting": "seuilDirecteur" }` dans la bibliothèque fermée. L'écran d'administration est généré.

### 3.16 Données initiales et de référence

**État.** Aucune donnée n'est modélisable. La liste de référence `TypeSalle` n'a pas de valeurs (`domain.json:15-23`). L'exemple du studio propose pourtant une « nouvelle liste de référence *Motif de rejet* avec trois valeurs » (`docs/studio.md:214`) et une règle « si le motif est *autre* » (`docs/studio.md:218`) : ni les valeurs ni la règle ne sont représentables, puisqu'une liste de référence n'a pas de clé stable. Comparer un attribut `reference` à une chaîne passe sans qu'on sache à quoi la chaîne est comparée (essai E1.36).

**Gravité.** Décisif avec le sujet 1 : sans données, pas de scénario, pas de maquette réaliste, pas d'application utilisable au premier démarrage.

**Proposition minimale.**

- **Clé métier** déclarée sur l'entité : `"key": "code"` (un ou plusieurs attributs, uniques). Elle sert aux valeurs par défaut, aux comparaisons dans les expressions, aux jeux de données, aux imports, aux API et aux événements (sections 4.8 et 4.9). Cela ne crée pas de nomenclature dans le noyau : c'est une propriété d'entité.
- **Jeux de données** dans `modules/<module>/data/<nom>.json`, validés par un schéma `data` et contre le domaine :

```json
{
  "$schema": "https://fabrique.local/schemas/data/v1.json",
  "entity": "TypeSalle",
  "kind": "seed",
  "rows": [
    { "code": "REUNION", "libelle": "Salle de réunion" },
    { "code": "FORMATION", "libelle": "Salle de formation" }
  ]
}
```

- `kind` : `seed` (chargé en production à l'installation, mis à jour par clé), `sample` (aperçu, maquettes, scénarios ; jamais en production).
- Une relation se renseigne par la clé de la cible (`"salle": "A1"`).
- Une ligne `seed` citée par une règle est protégée contre la suppression par les utilisateurs.

### 3.17 Intégrations sortantes

**État.** `callApi` ne vise qu'une API du module et ne passe aucun argument (`schemas/subscriptions.schema.json:69-72`, essai E2.50). La `source` d'une règle est un libellé libre (`schemas/rules.schema.json:52`, `docs/metamodele.md:579`). Un événement `external` n'a pas de transport (`docs/schemas.md:110`).

**Gravité.** Secondaire tant que `rh-socle` porte ses données ; important dès qu'il faut lire le SIRH ou l'annuaire.

**Proposition minimale.** Les sources sont déclarées dans le manifeste (`sources` : nom → nature, description) et la `source` d'une règle doit en citer une. Les appels sortants sont un type d'élément `integration` fourni par un module du catalogue (opérations typées comme les API `custom`, implémentation `toImplement` ou contrat importé). Les adresses et secrets restent hors modèle.

### 3.18 Délégation et absence

**État.** `delegation` est un booléen (`workflow.schema.json:144`) ; toute précision est refusée (essai E2.27). Rien sur l'absence ni sur le cas où une règle ne trouve aucun approbateur.

**Gravité.** Important : sans cela un circuit se bloque au premier congé.

**Proposition minimale.** `business-lifecycle` fournit l'entité des délégations (délégant, délégué, période, périmètre) et sa fonctionnalité « Mes délégations » ; `delegation: true` signifie alors « le délégué actif peut décider à la place de l'approbateur ». Ajouter `onNoApprover: skip | escalate | block` sur le circuit.

### 3.19 Organisation multi-structures

**État.** `dataScope` nomme un membre (`schemas/domain.schema.json:411-414`) ; un attribut texte est accepté (essai E1.27). Non dit : la structure de l'utilisateur, la prise en compte de la hiérarchie (`examples/catalogue/rh-socle/domain.json:12`), la combinaison avec les filtres des rôles, l'attribution d'un rôle pour une structure donnée.

**Gravité.** Important. Un cloisonnement mal généré est une fuite de données.

**Proposition minimale.** Tant que la sémantique n'est pas écrite, le validateur signale `dataScope` comme non pris en charge. Sémantique à écrire ensuite : `dataScope` vise une relation `manyToOne` vers l'entité désignée comme structure dans la déclaration d'identité ; un utilisateur voit les instances de sa structure et de ses descendantes ; la condition se combine par ET avec tout le reste.

### 3.20 Archivage

**État.** Suppression logique seulement. Pas de durée de conservation, de purge ni d'anonymisation.

**Gravité.** Secondaire.

**Proposition minimale.** Plus tard : comportement `retention: { after, when, action: archive | purge | anonymize }`, exécuté par une tâche planifiée générée.

### 3.21 Hors liste : évolution d'une application déployée

**État.** Le renommage est une opération tracée, mais la trace reste en mémoire : `appliquerOperations` renvoie un `journal` (`src/edition.js:167-182`) et `ecrireEspace` n'écrit que les documents (`src/espace.js:81-98`). `docs/metamodele.md:37` précise qu'un renommage fait à la main « est vu comme une suppression suivie d'un ajout ».

**Conséquence.** Un générateur qui régénère une application en production ne peut pas distinguer « renommer `capacite` » de « supprimer `capacite`, ajouter `capaciteMax` » : la migration de base perdrait les données. Le parcours « Faire évoluer » est pourtant celui que `docs/studio.md:194` désigne comme le plus risqué.

**Gravité.** Important : sans objet pour une première génération, bloquant dès la deuxième version d'une application déployée.

**Proposition minimale.** Conserver dans le projet le journal des opérations de structure par version (renommage d'entité ou de membre, changement de type, retrait d'une valeur d'énumération avec sa valeur de remplacement). Le générateur en tire les migrations de base ; `src/comparaison.js` signale les changements cassants entre deux versions publiées.

### 3.22 Hors liste : écrans et règles sur l'entité d'une dépendance

**État.** `entity` est locale partout : écran (`schemas/screen.schema.json:16`, essai E4.08), règle (`schemas/rules.schema.json:37`, essai E4.09), API, événement. Un module peut traverser une relation vers `rh-socle:Agent`, mais ne peut pas lister les agents. Le niveau `write` d'un export d'entité (`schemas/module.schema.json:107`) n'a donc aucun usage.

**Gravité.** Secondaire. À signaler dans la documentation, ou retirer `write` tant qu'il ne sert pas.

## 4. Question 2 — Générabilité

Chaque sous-section liste ce qu'un générateur doit décider seul aujourd'hui. Quand deux générateurs, ou un générateur et l'aperçu interprété, décideraient différemment, l'application n'est plus dérivée du modèle.

### 4.1 Identité et utilisateur — décisif

- Le noyau n'a aucune notion d'utilisateur. La règle `currentUser` de la plateforme attend pourtant un champ qui « désigne un agent » (`src/regles.js:10-14`), alors que `Agent` appartient à `rh-socle`. `docs/schemas.md:54` l'écrit : ces règles « supposent une source "utilisateur courant" à définir ».
- `currentUser` accepte un attribut texte quelconque (essai E2.37 ; limite reconnue par `docs/validateur.md:108`).
- Aucun opérateur ne désigne l'utilisateur connecté dans une expression (essai E4.06) : « les réservations de mon service » ne s'écrit que par une règle `toImplement`.
- Un approbateur « personne nommée » est une chaîne libre (`workflow.schema.json:125`, essai E2.28).
- `Agent` n'a aucun attribut qui le relie à un compte (`examples/catalogue/rh-socle/domain.json:16-27`).

**Proposition.** Une déclaration d'identité dans le manifeste, indépendante de la pile :

```json
"auth": {
  "provider": "keycloak",
  "principal": { "entity": "rh-socle:Agent", "match": { "claim": "preferred_username", "attribute": "matricule" }, "address": "email" },
  "roles": { "source": "provider", "claim": "roles" }
}
```

- `principal` : l'entité qui représente la personne connectée, l'attribut rapproché de l'information fournie par l'annuaire, l'attribut qui porte l'adresse des notifications.
- Opérateur `currentUser` (sans argument) dans la bibliothèque fermée : rend l'instance principale. La règle `currentUser` reste comme raccourci.
- `roles.source` : les rôles applicatifs viennent de l'annuaire (`provider`) ou sont attribués dans l'application (`application`). La correspondance entre groupes de l'annuaire et rôles applicatifs dépend de l'environnement : le générateur produit un fichier de configuration externe, un paramètre par rôle applicatif. La convention est écrite, pas le contenu.
- Schéma de `auth.params` par fournisseur, à la place de l'objet libre.
- Cela reste conforme à « la plateforme ne fournit que les règles sans source » : l'identité vient de l'authentification, pas d'une source métier.

### 4.2 Écrans — décisif

**Sémantique d'exécution absente.**

- `template` est décrit comme le « modèle d'écran de départ » (`schemas/screen.schema.json:13`) et n'impose rien : un gabarit `wizard` sur un contenu de liste passe (essai E2.18), un maître-détail vide aussi (essai E5.08). Le générateur ne sait pas si le gabarit a un effet.
- Source des données d'un tableau, lien entre la ligne sélectionnée et la carte de détail, instance courante d'un formulaire : implicites. Un bouton de transition et un champ de saisie sont acceptés dans une liste, sans instance (essai E5.03).
- `operation` : six valeurs sans définition (`schemas/screen.schema.json:92`). `save` sur une liste, `delete` sans sélection passent (essai E2.09).
- `field` : « le composant de saisie, le libellé et le caractère obligatoire se déduisent du domaine » (`docs/metamodele.md:232`), mais la table de correspondance type → composant n'existe pas. Un `field` lié à une relation à plusieurs, à un calculé ou à un chemin traversant une relation passe (essai E2.10) : éditable ou non ?
- Collection liée : un tableau lié à une relation à plusieurs, avec des `columns` de wf, passe sans sens défini (essai E2.11). Le formulaire « commande et ses lignes », cas canonique de la composition (`docs/metamodele.md:133`), n'est pas exprimable.
- Affichage conditionnel : seul `roles` existe. Pas de condition sur l'état ou sur une valeur (essai E2.20).
- Gabarit `calendar` : aucun composant calendrier dans wf (essai E2.17), aucune désignation des attributs de début et de fin.

**Mélange maquette et écran.**

- Les 42 composants du registre sont tous permis, y compris les annotations (`placeholder`, `note`, `marker`, `flow`, `device` : essai E2.12) et l'habillage de l'application (`nav`, `sidebar`, `breadcrumb`, `toolbar` : essai E5.05). Le catalogue en contient un (`examples/catalogue/rh-socle/features/agent-carriere/screens/agent-carriere.json:19-23`).
- Les données fictives de wf cohabitent avec `bind` : `options`, `value`, `rows`, `total` (essai E2.13).
- Toute chaîne est du HTML libre, `<script>` compris (`schemas/screen.schema.json:33`, `:42` ; essai E2.14).
- Un attribut inconnu n'est qu'un avertissement (`src/validateur.js:1061-1071`) et un composant de projet n'est pas vérifié (`src/validateur.js:1050-1052`) : deux portes par lesquelles du sens non défini entre dans le modèle.

**Proposition.**

1. Un **contrat d'exécution par gabarit**, écrit dans la spec et vérifié :
   - `list` : contexte = collection de l'entité (filtre du rôle ET filtre de l'écran) ; l'activation d'une ligne et `create` ouvrent l'écran cible (3.4) ; `delete` porte sur la sélection ; `export` sur la collection.
   - `form` : contexte = une instance, nouvelle ou existante ; `save`, `cancel`, `delete` définis ; un bouton de transition enregistre puis déclenche ; il n'est visible que si la transition est possible pour l'utilisateur (état, rôle ou approbateur, condition), ce que le moteur calcule.
   - `masterDetail` : collection et instance courante = ligne sélectionnée ; tout composant lié hors du tableau se rapporte à elle.
   - `dashboard` : pas d'instance ; composants liés à des indicateurs (3.5).
   - `wizard` : formulaire découpé en étapes. `calendar` : composant de la plateforme avec `start`, `end`, `title`.
2. Un **profil générable de wf** : chaque composant classé (structure, donnée, action, contenu fixe, annotation, habillage). Les annotations sont ignorées par les générateurs ; l'habillage est refusé dans un écran ; les attributs de données fictives sont ignorés dès qu'un `bind` est présent ; le HTML est restreint à une liste de balises de mise en forme. La classification peut voyager avec wf (annotation dans `wf-app.schema.json`, reprise par `scripts/importer-wf.mjs`).
3. La **table de correspondance** type du domaine → composant abstrait (texte, zone de texte, liste déroulante, sélecteur de date, téléversement…), commune au rendu wf de repli (`docs/propositions-wf.md:58`) et aux générateurs. Sans elle, la maquette et l'application divergent.
4. Les ajouts de la plateforme passent de cinq à une douzaine : `screen`, `filter`, `sort`, `search`, `filters`, `page-size` (3.3, 3.4), `of` (collection d'une relation à plusieurs pour un tableau dans un formulaire, les `bind` étant alors relatifs à l'entité cible), `visible-when` et `enabled-when` (nom d'une règle `condition`), `indicator`. **C'est un amendement à la décision « field, bind, transition, operation, roles »** : à faire trancher, et à porter dans la proposition 3 de `docs/propositions-wf.md`.
5. Un attribut inconnu de wf **et** de la plateforme devient une erreur sur un écran destiné à la génération.

### 4.3 Workflow et approbations — décisif

Le schéma décrit la structure d'un circuit ; il ne dit pas comment il se déroule.

- **Démarrage.** `approval` est le « circuit à franchir avant d'arriver dans l'état cible » (`workflow.schema.json:70`). Démarre-t-il à l'entrée dans l'état de départ, ou quand quelqu'un déclenche la transition ? `docs/metamodele.md:324` parle de circuits « sur certains états », le schéma les attache aux transitions.
- **Qui déclenche.** Une transition sans rôle ni circuit passe (essai E2.23) ; une transition avec rôles et circuit aussi (essai E2.24).
- **Refus.** Un circuit n'a pas d'issue de refus (essai E2.26). Dans l'exemple, refuser appartient au gestionnaire, pas aux approbateurs.
- **Accès de l'approbateur.** Être approbateur ne donne ni l'accès à un écran ni la visibilité de l'instance (section 2, étape 8). Aucune boîte « mes approbations ».
- **Étapes.** Un circuit séquentiel avec `quorum: any`, ou dont toutes les étapes sont conditionnelles, passe (essai E2.25). Que se passe-t-il si aucune étape ne s'applique, ou si une règle ne trouve personne ?
- **Délais.** `remind` : quel message, répété ou non ? `escalate` : remplace ou ajoute ?
- **Paramètres.** Un approbateur par règle n'accepte que `of` (`workflow.schema.json:126-134`). La règle `roleMembers` de la plateforme exige `role` : elle est donc inutilisable directement (essais E2.21, E2.22), alors que `docs/metamodele.md:287` annonce « partout la même forme ».
- **Verrouillage.** Rien ne dit dans quels états l'instance est modifiable (essai E2.29). Dans l'exemple, le demandeur a le droit d'écriture (`roles.json:12`) : après la soumission, il peut porter `participants` au-delà de la capacité, puisque `capaciteMax` n'est qu'une condition de transition.
- **Contournement.** L'attribut d'état peut être rendu modifiable (essai E4.13), lié à un champ de saisie (essai E4.14) ou écrit par une action `set` (essai E2.30).
- **Double source.** « Commentaire obligatoire en cas de rejet » est écrit deux fois : contrainte `requiredIf` (`domain.json:61`) et `requires` (`workflow.json:53-55`).
- **Atomicité.** Transition, `set`, `emit`, `notify` : une seule transaction ? L'*outbox* est une possibilité (`docs/metamodele.md:515`), pas une règle.

**Proposition.** Une spécification normative du type `workflow`, dans `business-lifecycle`, et ces ajouts à son schéma :

```json
{ "id": "valider", "from": "SOUMISE", "to": "VALIDEE", "approval": "circuit-validation", "onReject": "rejeter" }
```

```json
"editableStates": ["BROUILLON"],
"approvals": { "circuit-validation": {
  "mode": "sequential", "onNoApprover": "escalate",
  "steps": [
    { "label": "Chef de service", "approver": { "rule": "chefDuDemandeur" }, "timeout": "P2D", "onTimeout": "remind" },
    { "label": "Directeur", "approver": { "rule": "roleMembers", "role": "directeur" }, "when": { ">": [{ "var": "participants" }, 50] } }
  ]
} }
```

Règles à écrire :

1. Le circuit s'ouvre à l'entrée dans l'état de départ de la transition qui le porte, sauf si celle-ci déclare des `roles` : il s'ouvre alors à la demande d'un de ces rôles.
2. Chaque approbateur de l'étape courante décide : approuver ou refuser. Le refus déclenche la transition `onReject`, avec ses `requires`. Un bouton lié à la transition du circuit est l'action « approuver » ; il n'est visible que des approbateurs de l'étape courante.
3. Être approbateur de l'étape courante donne la lecture de l'instance, quels que soient les filtres de ses rôles, et l'accès à l'écran « Mes approbations » fourni par `business-lifecycle`, avec la règle de filtre correspondante (3.3).
4. Séquentiel : ordre de la liste, étapes dont `when` est faux sautées ; sans aucune étape applicable, la transition passe. Parallèle : toutes les étapes applicables ensemble, `quorum` entre étapes. Pour un rôle à plusieurs membres, une décision suffit.
5. `remind` : notification du module aux approbateurs, une fois par délai écoulé. `escalate` : `escalateTo` s'ajoute aux approbateurs.
6. `editableStates` : hors de ces états, l'instance n'est modifiable que par les `requires` et les actions des transitions. Défaut : l'état initial.
7. L'attribut d'état est en lecture seule d'office ; un `set` sur lui ou un champ de saisie lié à lui est une erreur.
8. Transition, `set` et enregistrement des événements dans une seule transaction ; `notify` et la livraison des événements après validation.
9. Les paramètres d'un approbateur suivent la forme commune des appels de règle (`patternProperties`, comme le filtre de `schemas/roles.schema.json:93-97`).
10. Journal des décisions (3.12), délégation (3.18).

### 4.4 Expressions — décisif

« Interprétables sur toutes les stacks » (`docs/metamodele.md:157`) n'est vrai que si la sémantique est écrite. Aujourd'hui elle est celle de JavaScript, par héritage.

| Constat | Preuve | Conséquence pour un générateur Java ou SQL |
|---|---|---|
| Une valeur vide se compare comme zéro | E3.1a : `capaciteMax` vraie sans participants ; E3.1b : fausse sans salle | Doit-il reproduire la conversion de JavaScript, lever une erreur, rendre faux ? |
| Égalité lâche | E3.3b : `0 == ""`, `null == absent` ; E3.3c : `"1" == 1` | Aucun équivalent direct |
| Décimaux | E3.4a : `"10.00" > "9.50"` est faux ; E3.4b : `0.1 + 0.2 ≠ 0.3` | Un montant doit être un décimal exact |
| Dates comparées comme des chaînes | E3.5a, E3.5b, E3.5d ; soustraction de dates = `null` (E3.5c) | Faux dès que deux écritures ISO diffèrent |
| Fuseau | `hoursBetween` : 2 h à Paris, 3 h en UTC la nuit du changement d'heure (E3.6a) ; écart de 6 h entre fuseaux quand une date porte `Z` et l'autre non (E3.6b) ; `today` « dans le fuseau du serveur » (`src/operateurs.js:43`), `now` en UTC (`src/operateurs.js:50`) : deux jours différents au même instant (E3.6e) | Le résultat dépend de la machine |
| Valeur vide dans un opérateur de la plateforme | `hoursBetween(null, …)` = 498 993 heures (E3.6c) | Ni erreur ni vide |
| Vérité propre à JSON Logic | Liste vide fausse, `"0"` vraie, `and` rend sa dernière valeur (E3.7) | Une condition peut rendre du texte |
| Aucun typage | Contrainte qui rend un texte (E1.34), `after` entre un entier et une date (E1.24), bornes inversées (E1.03), `between` sur une date avec des nombres (E1.25) | Pas de signature à générer |
| Arité des opérateurs standard non contrôlée | `{ "==": [1] }`, `{ "if": [] }` (E1.30) ; seuls les opérateurs de la plateforme le sont (`src/operateurs.js:98-104`) | — |
| Variables non suivies | `missing` (E1.31), variables des opérateurs de liste (E1.11) | Ni vérifiées ni renommées |
| Opérateur `log` permis | `src/operateurs.js:12`, essai E1.32 | Effet de bord de débogage |
| Forme d'une relation dans une expression | `salle == "Salle A"` : vrai ou faux selon ce que le générateur met dans `salle` (E3.9) ; `type.code` refusé pour un attribut `reference` (E1.35) | — |

Le type `datetime` lui-même est ambigu : « fuseau facultatif » (`docs/schemas.md:26`), traduction indicative `LocalDateTime` (`docs/metamodele.md:121`). Instant ou heure locale ?

**Proposition.** Garder la syntaxe JSON Logic et en faire un **profil typé strict**, ce qui amende « JSON Logic standard » :

1. Types des valeurs : ceux du domaine, plus instance d'entité et liste.
2. Aucune conversion implicite : comparer un texte à un nombre est une erreur du validateur. `and`, `or`, `!`, `if` n'acceptent que des booléens.
3. Valeur vide : une opération arithmétique sur une valeur vide rend vide ; une comparaison avec une valeur vide rend faux ; `isEmpty` et `isSet` remplacent `missing`. Une contrainte dont un opérande est vide est réputée respectée (c'est `required` qui exige la présence).
4. Décimaux exacts ; arrondi à l'échelle de l'attribut, demi supérieur.
5. `date`, `datetime`, `time` comparés selon leur type. `datetime` est une heure locale dans le fuseau de l'application, déclaré dans le manifeste (`"timezone": "Africa/Dakar"`) ; `today` et `now` sont évalués dans ce fuseau.
6. Retrait de `log`, `===`, `!==`. Arité contrôlée pour tous les opérateurs.
7. **Inférence de types dans le validateur** : type de chaque variable depuis le domaine, type du résultat confronté à l'usage (booléen pour une contrainte, une condition, un filtre ; type de l'attribut pour un calculé). Elle élimine la plupart des cas du tableau.
8. **Vecteurs de conformité** : un fichier `tests/conformite/expressions.json` (expression, données, résultat attendu) que doivent passer l'interpréteur de référence et la traduction de chaque générateur. C'est la forme vérifiable de « chaque générateur fournit sa traduction de chaque opérateur » (`docs/metamodele.md:169`).
9. Un **sous-ensemble requêtable** pour les filtres (4.5).

### 4.5 Règles — important

- **Pas de signature.** Un paramètre n'a que `description`, `required`, `field` (`schemas/rules.schema.json:38-51`) : pas de type. Une règle n'a pas de type de retour. `managerOf(of)` rend-il un agent, plusieurs, un compte ? Le squelette régénéré et le contrôle de signature promis par `docs/studio.md:251-252` ne sont pas dérivables. Acceptés : une règle `approver` qui rend un texte (essai E4.02), un calcul sans type comparé à un entier (essai E4.03), un paramètre de valeur quelconque (essai E4.12).
- **Filtres non traduisibles.** Un filtre de rôle peut contenir `reduce`, `substr` et l'appel d'une règle `toImplement` (essai E4.04), ou être lui-même `toImplement` (essai E4.05, `tests/valides/roles/filtres.json:9`). Un filtre de sécurité doit devenir une condition de requête, sinon la pagination et les comptages sont faux.
- **Sens d'une validation.** Nulle part il n'est écrit que `expr` vraie signifie « valide ».
- **Validation d'office avec paramètre obligatoire** : acceptée, alors que personne ne peut fournir le paramètre (essai E4.01).
- **Moment d'application.** « À chaque création ou modification » (`docs/metamodele.md:285`) : aussi lors d'une transition, d'un `set`, d'un abonnement `create` ? Le cas piège est dans l'exemple : `notInPast` sur `debut` (`domain.json:45`). Réévaluée à chaque enregistrement, elle interdit de valider une réservation après son début.
- **Message d'une condition** : `docs/studio.md:145` attend « le message de la condition » sur un bouton inactif ; une règle `condition` n'en a pas (`schemas/rules.schema.json:72`).
- **Règle non implémentée.** Que fait l'application quand une règle `toImplement` n'a pas encore de code ?

**Proposition.**

```json
"managerOf": {
  "usage": "approver",
  "params": { "of": { "type": "Agent", "required": true } },
  "returns": { "type": "Agent", "many": false },
  "source": "sirh", "toImplement": true,
  "description": "Responsable de la structure de l'agent ; si l'agent est lui-même responsable, celui de la structure parente."
}
```

- `params.<nom>.type` : type du domaine ou entité. `returns` pour `computation` et `approver` ; booléen d'office pour `validation`, `condition`, `filter`.
- Sous-ensemble requêtable : comparaisons, `and`, `or`, `!`, `in`, chemins à travers des relations à un, `some`, `all`, `none` sur des relations à plusieurs, `currentUser`, `today`, `now`, paramètres. Le validateur refuse le reste dans un filtre. Un filtre `toImplement` s'implémente comme une condition de requête : contrat à écrire par générateur.
- Écrire : `expr` vraie = valide ; une contrainte ou une validation n'est réévaluée que si l'un des membres qu'elle cite change, ou à la création (règle simple, qui règle `notInPast`).
- `message` facultatif sur une règle `condition`. Une validation appliquée d'office ne déclare pas de paramètre obligatoire.
- Une règle `toImplement` sans implémentation échoue de façon explicite, jamais en silence ; ses scénarios (3.1) la font donc échouer tant qu'elle n'est pas écrite.

### 4.6 Sécurité — décisif

- **`write`** = « consultation et modification » (`schemas/roles.schema.json:21`). Créer ? Supprimer ? Les schémas refusent toute distinction (essais E2.38, E2.39).
- **Cumul des rôles.** Dans l'exemple, `demandeur` filtre les réservations et `gestionnaire` non (`roles.json:11-21`, `35-40`). Un gestionnaire est aussi un agent. S'il a les deux rôles, voit-il tout (union) ou seulement les siennes (intersection) ? Les deux lectures existent selon les plateformes ; avec une traduction naïve « un rôle du module = un rôle de filtrage de la pile », le résultat dépend de la pile.
- **Entité non listée** dans un rôle : aucun accès, sans doute, mais ce n'est pas écrit. Un rôle sans aucun droit sur l'entité des écrans de sa fonctionnalité passe (essai E2.40) ; un bouton « Enregistrer » pour un rôle en lecture seule aussi (essai E5.06) ; un champ que tous les rôles ont en `none` aussi (essai E5.07).
- **Module sans `roles.json`** : valide, sans dire qui accède à quoi (essai E5.09).
- **Entités d'un autre module.** Les droits viennent des rôles de ce module, composés dans le manifeste (`docs/schemas.md:53`). Le rôle applicatif `agent` n'inclut aucun rôle de `rh-socle` (`app.json:20`) : que voit-il de son propre nom ? Une expression peut lire `demandeur.email` (essai E4.10), que `rh-socle:lecteur` interdit (`examples/catalogue/rh-socle/roles.json:7`).
- **Rôle inatteignable** : `directeur` (section 2, étape 10).
- **Rôles applicatifs.** La spec annonce « désactiver, restreindre, étendre » (`docs/metamodele.md:366-369`) ; le schéma ne connaît que `includes` (`schemas/app.schema.json:125-140`, essai E2.56).
- **Clients d'API externes** : non modélisés (`docs/metamodele.md:364`).

**Proposition.** Écrire dans la spec, puis vérifier :

1. Refus par défaut : une entité absente d'un rôle n'est pas accessible ; une fonctionnalité que rien n'accorde non plus.
2. Les droits de plusieurs rôles s'additionnent. Une instance est visible si au moins un rôle de l'utilisateur la lui montre : (accès du rôle A ET filtre de A) OU (accès du rôle B ET filtre de B). C'est la lecture naturelle d'une matrice pour l'analyste ; chaque générateur la compile, quelle que soit la logique native de sa pile.
3. `dataScope`, quand il sera défini, se combine par ET avec le tout.
4. Forme longue des droits : `"create": false`, `"delete": false` pour restreindre `write`, qui vaut par défaut créer, modifier et supprimer.
5. Un composant lié à un attribut sans droit de lecture est masqué ; en lecture seule sans droit d'écriture. Une API ne rend ni n'accepte un attribut hors droits.
6. Lire une relation vers une entité exportée donne la lecture de son attribut d'affichage, rien de plus.
7. Avertissements : `role-inatteignable` (rôle de module cité par un workflow, un écran ou une notification, mais inclus dans aucun rôle applicatif), `droit-insuffisant` (bouton ou champ sans droit pour aucun rôle de la fonctionnalité), `module-sans-roles`.
8. Clients techniques : `apiClients` dans le manifeste, composés de rôles de modules comme les rôles applicatifs. D'ici là, le premier générateur refuse `visibility: external`.

### 4.7 Domaine et persistance — important

Un premier générateur peut fixer ces conventions seul. Elles doivent être écrites avant que l'aperçu interprété ou un second générateur n'en choisisse d'autres.

| Sujet | Ce qui n'est pas dit | Preuve | Convention proposée |
|---|---|---|---|
| Identifiant technique | « L'affaire du générateur » (`docs/schemas.md:107`), mais des attributs `id`, `version`, `createdBy`, `deleted` sont acceptés | E1.20 | Noms réservés, refusés par le validateur |
| `oneToMany` sans inverse | Où est la clé étrangère ? | E1.15 | Erreur : un `oneToMany` déclare son `inverse` |
| Cardinalités des inverses | `manyToOne` des deux côtés accepté ; seuls cible et nom sont vérifiés (`src/validateur.js:360-374`) | E1.16 | Erreur `inverse-incoherente` étendue |
| `manyToMany` | Côté propriétaire | E1.18 | Le côté qui déclare ; l'inverse est en lecture |
| Composition | Acceptée côté enfant, et sur toute cardinalité | E1.17 | Schéma : seulement `oneToMany` et `oneToOne`, côté parent |
| `required` sur `oneToMany` | Sens | E1.19 | Refusé (un minimum s'exprime par une contrainte) |
| Suppression d'une instance référencée | Refus, cascade, mise à vide ? | — | Refus par défaut hors composition ; option `onDelete: setNull` |
| `unique` et suppression logique | Portée ; valeurs vides ; casse | E1.12 | Voir 3.11 |
| `text` sans `maxLength` | Longueur en base | `schemas/domain.schema.json:156-165` | 255 ; texte long si `multiline` |
| `decimal`, `amount` | Précision et échelle par défaut ; montant sans devise | `:176-200` | Devise par défaut dans le manifeste ; échelle selon la devise (aucune décimale pour XOF) |
| Valeurs par défaut | Non contrôlées | E1.02 à E1.05 | Voir 3.9 |
| Bornes | `min` > `max` accepté | E1.03 | Erreur |
| `display` | Facultatif ; peut viser une relation ou une image | E1.21 à E1.23, E1.29 | Attribut de type texte ; obligatoire pour une entité cible d'une relation ; à défaut, la clé métier |
| `reference` et relation | Deux écritures d'un même lien ; chemin refusé à travers `reference` (`src/validateur.js:1126`), permis à travers une relation | E1.35, E2.02 | `reference` vaut une relation `manyToOne` vers une liste de référence : même traversée, même renommage |
| `referenceList` | Écran d'administration « généré » (`schemas/domain.schema.json:107-108`) ; l'exemple le déclare à la main (`screens/type-salle-list.json`) | — | Généré seulement si aucun écran `list` de l'entité n'existe |
| `readOnly` | Interface seulement, ou API aussi ? Une API `create` peut exposer un calculé et un attribut en lecture seule | E2.43 | Non modifiable par l'utilisateur, écran comme API ; modifiable par le système |
| Contraintes prédéfinies | Strictes ou larges ; membre vide ; cible relation à plusieurs | E1.24 à E1.26 | `after` et `greaterThan` stricts, `between` bornes incluses ; vide = respectée |
| `notInPast` | Moment d'évaluation | `domain.json:45` | Voir 4.5 |
| Énumération | Forme courte sans libellés | E4.18 | Avertissement `libelle-manquant` |

### 4.8 API — important

- `list` : ni filtre, ni tri, ni pagination (essai E2.42).
- Identification d'une instance pour `read`, `update`, `delete`, `transition` : identifiant technique, jamais nommé.
- Représentation d'une relation dans `fields` (`features/reserver-salle/feature.json:15` expose `salle`) : identifiant, clé, objet imbriqué ?
- `create` sans les attributs obligatoires dans `fields` : accepté (essai E2.44).
- Entrées d'une API `transition` : `inputs` libres, sans lien avec `requires` (essai E4.16).
- Format des erreurs, version dans l'adresse, pagination : rien.
- `exports.api` accepte une API interne non destinée à l'export (essai E2.45) ; le sens de l'export d'une API n'est pas décrit.

**Proposition.** Un contrat d'API normatif, indépendant de la pile : adresses dérivées du module et de l'identifiant de l'API ; instance désignée par son identifiant technique ; relation lue comme `{ id, clé, affichage }` et écrite par identifiant ou par clé métier ; pagination, tri et filtres normalisés ; erreurs au format *problem details*, avec le **nom** de la règle ou de la contrainte violée, ce qui permet aux scénarios de vérifier « refusé par `capaciteMax` » ; verrou optimiste par version ; entrées d'une transition = ses `requires`. Ce contrat est aussi ce dont une interface séparée du serveur a besoin.

### 4.9 Événements et abonnements — important

- La charge utile ne peut pas porter l'identifiant de l'instance (essai E2.46 ; choix assumé par `docs/schemas.md:107`). Un consommateur ne peut ni retrouver la réservation ni dédoublonner ; `orderedByEntity` (`schemas/events.schema.json:64`) suppose pourtant une clé.
- Un champ alimenté par une relation passe avec n'importe quel type (essai E2.47).
- `create` renseigne une relation depuis un texte (essai E2.48) et peut omettre des attributs obligatoires (essai E2.49).
- `callApi` sans argument (essai E2.50).
- `lifecycle: deleted` et suppression logique : l'exemple `AgentParti` (`examples/catalogue/rh-socle/events.json:13`) suppose que la suppression logique émet.
- Double émission possible : `lifecycle` sur l'attribut d'état et `emit` du workflow (essai E4.17).

**Proposition.** Une enveloppe normative ajoutée par le générateur à tout événement : identifiant de l'événement, nom, version, date, identifiant et clé métier de l'instance, auteur. `from` sur une relation rend la clé métier de la cible. `create.set` renseigne une relation par clé métier. `callApi` reçoit un `with`. La suppression logique émet `deleted`.

### 4.10 Manifeste, cible et catalogue — important

- **Livraison.** `delivery.targets` ne connaît que `compose`, `kubernetes`, `helm` (`schemas/app.schema.json:103`). Un jar exécutable ou un WAR pour Tomcat est refusé (essai E2.52). Ni base de données, ni langue, ni fuseau (essai E2.53).
- **Cible.** `target.generator` est une chaîne libre (`schemas/app.schema.json:16`) : n'importe quelle valeur passe (essai E5.02). Une cible pour laquelle un type d'élément n'a pas de générateur passe aussi : `business-lifecycle` ne déclare que `jmix` (`examples/catalogue/business-lifecycle/module.json:12-14`) et le projet reste valide avec une autre cible (essai E5.01). `generators` est obligatoire (`schemas/module.schema.json:168`) mais « utilisé plus tard » (`docs/types-elements.md:24`) : son contrat n'existe pas.
- **Catalogue.** Un module du catalogue « n'est pas régénéré », son « artefact compilé est stocké » (`docs/metamodele.md:88-90`). Un artefact compilé appartient à une pile. Changer de cible suppose donc de régénérer tout le catalogue, ce qui contredit la phrase.
- **Personnalisations.** Le format est « opération → liste de chemins » (`schemas/app.schema.json:62-77`). `add` passe sans dire ce qui est ajouté (essai E2.55) et refuse tout contenu (essai E2.54). Seul `hide` est utilisable.
- **Menu.** Voir section 2, étape 2 (essai E2.59).

**Proposition.**

```json
"target": { "generator": "spring-react", "generatorVersion": "1.x",
            "options": { "packaging": "war", "database": "postgresql", "basePackage": "org.exemple.salles" } },
"locale": { "default": "fr", "timezone": "Africa/Dakar", "currency": "XOF" }
```

- `target.options` est validé par un JSON Schema que **publie le générateur**, comme un module publie le schéma de son type d'élément. Le noyau reste indépendant de la pile ; jar et WAR sont des options du générateur Java, pas des valeurs du noyau.
- Chaque générateur **déclare ce qu'il prend en charge** (types d'attributs, gabarits, opérations, types d'éléments, comportements). Le validateur, lancé pour une cible, signale `non-pris-en-charge` pour tout le reste. Rien n'est ignoré en silence : un élément du modèle est soit généré, soit signalé.
- Le catalogue distribue des **métadonnées**, régénérées pour la cible du projet ; l'artefact compilé n'est qu'un cache par cible.
- Menu : `from` reprend les entrées du module qui ne sont pas placées par `items` dans un autre groupe, dans l'ordre des fonctionnalités puis des entrées ; `category` n'est qu'une suggestion pour le studio.
- Personnalisations : tant que leur contenu n'a pas de format, seul `hide` est accepté pour la génération.

## 5. Écarts entre documents, schémas et exemples

| Écart | Preuve |
|---|---|
| « Le validateur global, pas encore écrit » : il existe | `docs/schemas.md:17` |
| « Contraintes `toImplement` » parmi les éléments à développer : supprimées le 4 décembre | `docs/studio.md:249` contre `docs/schemas.md:115` |
| Appel de règle « partout la même forme » : l'approbateur du workflow n'accepte que `of` | `docs/metamodele.md:287` contre `workflow.schema.json:126-134` (E2.21) |
| Circuits « sur certains états » : attachés aux transitions | `docs/metamodele.md:324` contre `workflow.schema.json:70` |
| Rôles applicatifs « désactiver, restreindre, étendre » : seul `includes` | `docs/metamodele.md:366-369` contre `schemas/app.schema.json:125-140` |
| Événement émis « par une règle ou un traitement planifié » : `emit` et `lifecycle` seulement | `docs/metamodele.md:504` contre `:522` |
| Réactions « mise à jour d'une entité, démarrage d'un workflow » : `notify`, `create`, `callApi`, `toImplement` | `docs/metamodele.md:508` contre `schemas/subscriptions.schema.json:35-76` |
| API : « rôles ou clients autorisés » : ni l'un ni l'autre | `docs/metamodele.md:55` contre `schemas/feature.schema.json:54-103` |
| Sources « déclarées » : un libellé | `docs/metamodele.md:279` contre `schemas/rules.schema.json:52` |
| Liste de référence « générée avec son écran d'administration » : déclaré à la main dans l'exemple | `docs/metamodele.md:139` contre `screens/type-salle-list.json` |
| Écran : gabarit de départ ou contrat ? | `schemas/screen.schema.json:13` |
| Exemple : le gestionnaire « valide » (description, bouton) ; le circuit désigne le chef de service et le directeur | `roles.json:28`, `reservation-detail.json:86-88`, `workflow.json:62-85` |
| Exemple : le rôle `directeur` n'est attribuable à personne | `module.json:12`, `app.json:18-21` |
| Exemple : l'API « Réservations validées » liste toutes les réservations | `features/valider-reservation/feature.json:11-19` |
| Exemple : `statut` en lecture seule dans le domaine et à nouveau dans chaque rôle | `domain.json:48`, `roles.json:13-15`, `37-39` |
| Livraison : Compose, Kubernetes, Helm ; le besoin de déploiement est jar ou WAR | `schemas/app.schema.json:103` |

## 6. Proposition d'ensemble

### 6.1 Ordre de travail

1. **Rendre l'exemple exécutable sur le papier.** Corriger `gestion-salles` (demandeur, rôle `directeur`, bouton « Valider », filtre de l'API) et écrire ses cinq à dix scénarios d'acceptation, à la main, avant tout schéma. Ils fixent ce que la suite doit savoir dire.
2. **Sémantique d'exécution v1**, un document normatif court par bloc : identité (4.1), écrans (4.2), approbations (4.3), expressions (4.4), sécurité (4.6), conventions du domaine (4.7). C'est le travail le plus rentable : il supprime la plupart des inventions du générateur sans ajouter de notion.
3. **Ajouts au métamodèle, dans cet ordre** : identité et valeurs par défaut dynamiques ; navigation et requêtes des listes ; clé métier, jeux de données, scénarios ; notifications ; compléments du workflow ; signatures des règles ; unicité composée et numérotation.
4. **Durcir le validateur** (6.2), dont l'inférence de types des expressions.
5. **Interpréteur de référence et suite de conformité** : l'aperçu interprété prévu par `docs/studio.md:139` devient la sémantique exécutable ; les scénarios et les vecteurs d'expressions sont joués contre lui et contre chaque application générée.
6. **Déclaration des capacités des générateurs** et contrôle `non-pris-en-charge` (4.10).
7. **À différer explicitement** : rapports, tâches planifiées, paramètres, intégrations sortantes, cloisonnement par structure, archivage, multilingue, pièces jointes multiples, personnalisations autres que `hide`, API externes. Chacun reçoit un type d'élément du catalogue quand une application réelle le demande ; d'ici là le validateur les signale.

### 6.2 Contrôles peu coûteux à ajouter au validateur

| Contrôle | Essai |
|---|---|
| Valeur par défaut conforme au type, aux bornes, à la clé de la liste de référence | E1.02, E1.04, E1.05 |
| `min` ≤ `max` | E1.03 |
| `computed` incompatible avec `required`, `default`, `unique` ; cycles ; type du résultat | E1.07 à E1.10 |
| `unique` refusé sur booléen, fichier, image | E1.12 |
| `oneToMany` avec `inverse` ; cardinalités complémentaires ; composition côté parent ; `required` limité aux relations à un | E1.15 à E1.19 |
| Noms réservés | E1.20 |
| `display` de type texte, présent sur une entité cible | E1.21 à E1.23 |
| Types des membres d'une contrainte prédéfinie | E1.24 à E1.26 |
| `dataScope` vise une relation à un | E1.27 |
| Arité des opérateurs standard ; `missing` suivi ; `log` refusé | E1.30 à E1.32 |
| Écran cible résoluble ; ambiguïté signalée | E2.07, E2.08 |
| Opération ou transition cohérente avec le gabarit | E2.09, E5.03 |
| Annotations, habillage, données fictives, HTML dans un écran à générer | E2.12 à E2.14, E5.05 |
| Attribut d'état en lecture seule ; ni `set` ni champ de saisie sur lui | E2.30, E4.13, E4.14 |
| Rôle cité mais inatteignable | E2.32 |
| Modèle de notification existant | E2.34 |
| `currentUser` vise l'entité principale | E2.37 |
| Droits du rôle suffisants pour ce que ses écrans montrent | E2.40, E5.06, E5.07 |
| API `create` : attributs obligatoires présents, pas de calculé ni de lecture seule | E2.43, E2.44 |
| Abonnement `create` : attributs obligatoires, types | E2.48, E2.49 |
| Filtre limité au sous-ensemble requêtable | E4.04 |
| Validation d'office sans paramètre obligatoire | E4.01 |
| Cible : un générateur existe pour chaque type d'élément utilisé | E5.01 |
| Libellé manquant | — |

### 6.3 Évolutions de wf induites

1. Vocabulaire d'extension déclaré par la plateforme (option 1 de `docs/propositions-wf.md:58`), élargi aux attributs proposés en 4.2.
2. Sur `wf-table` et `wf-list` : rendu des indications de tri, de filtres, de recherche et de taille de page.
3. Composants `calendar` et `chart` ; champ de téléversement.
4. Catégorie par composant dans `wf-app.schema.json` (structure, donnée, action, contenu, annotation, habillage), reprise par `scripts/importer-wf.mjs`.
5. Rendu d'un tableau depuis des lignes fournies : les maquettes dérivées du modèle affichent alors les jeux `sample` (3.16).

### 6.4 Décisions à faire trancher

| Décision | Options | Recommandation |
|---|---|---|
| Ajouts de la plateforme aux écrans | Garder cinq attributs ; étendre | Étendre (4.2), valeurs toujours scalaires, conditions par règles nommées |
| Sémantique des expressions | JSON Logic tel quel ; profil typé strict | Profil typé strict et vecteurs de conformité (4.4) |
| `datetime` | Instant ; heure locale dans le fuseau de l'application | Heure locale, fuseau au manifeste |
| Cumul des rôles | Union ; intersection | Union (4.6) |
| Notifications | Noyau ; module du catalogue | Noyau, comme les événements (3.13) |
| `reference` | Garder comme attribut ; l'aligner sur une relation | L'aligner (4.7) |
| Catalogue | Artefacts compilés ; métadonnées régénérées par cible | Métadonnées régénérées (4.10) |
| Démarrage d'un circuit | À l'entrée dans l'état ; à la demande | À l'entrée, sauf rôles déclarés (4.3) |
| Scénarios | Fichier du noyau ; type d'élément | Noyau : l'exemple de référence doit les passer |

## 7. Incertitudes

1. **Intentions non écrites.** L'audit porte sur ce que le dépôt contient. Une partie de la sémantique manquante existe peut-être dans le moteur BusinessLifecycle actuel ou dans la tête de son auteur ; elle n'est alors pas perdue, seulement à écrire.
2. **wf.** Seule la copie du registre 0.7.1 a été lue. Une version plus récente peut déjà offrir tri, filtres ou d'autres composants.
3. **Comportement des piles cibles.** L'affirmation que le cumul des filtres dépend de la pile s'appuie sur ma connaissance de Jmix, non vérifiée pendant l'audit (`docs.jmix.io` et `jsonlogic.com` n'étaient pas joignables depuis la session). La sémantique de JSON Logic, elle, a été observée avec `json-logic-js` 2.0.5 ; les autres implémentations n'ont pas été essayées.
4. **Gravités.** Elles valent pour un premier générateur visant `gestion-salles` et une application voisine. Un périmètre plus étroit (pas de workflow, pas de notification) en ferait baisser plusieurs.
5. **Propositions non prototypées.** Les noms de propriétés sont des suggestions. Aucune n'a été confrontée à un schéma compilé ni à un analyste. Les plus engageantes : le profil typé des expressions, le format des scénarios, l'extension des attributs d'écran.
6. **Ampleur.** Je n'ai pas chiffré le travail. L'ordre de la section 6.1 suppose que la sémantique d'exécution s'écrit en quelques jours et que les ajouts au métamodèle suivent le rythme du premier générateur.

## Annexe A — Essais

123 variantes de l'exemple de référence passées au validateur : 89 acceptées sans aucune anomalie, 3 acceptées avec de simples avertissements, 31 refusées. Huit sont des témoins (exemple inchangé) qui documentent une situation déjà présente. Sorties complètes : `sortie-1-domaine.txt`, `sortie-2-ecrans-workflow.txt`, `sortie-4-regles-filtres.txt`, `sortie-5-cible-et-gabarits.txt`.

### E1 — Domaine (`essai-1-domaine.mjs`)

| # | Variante | Résultat |
|---|---|---|
| 01 | Témoin | Valide |
| 02 | Défaut 0 avec `min` 1 | Accepté |
| 03 | `min` 10, `max` 2 | Accepté |
| 04 | Défaut d'une date : « demain matin » | Accepté |
| 05 | Défaut d'un attribut `reference` : chaîne libre | Accepté |
| 06 | Défaut dynamique `{ today }` | Refusé (schéma) |
| 07 | Calculé obligatoire, unique, avec défaut | Accepté |
| 08 | Calculé `date` dont l'expression rend un booléen | Accepté |
| 09 | Calculé qui dépend de lui-même | Accepté |
| 10 | Deux calculés en cycle | Accepté |
| 11 | Agrégat `reduce`, variable interne inexistante | Accepté |
| 12 | `unique` sur un booléen et une image | Accepté |
| 13 | Unicité composée au niveau de l'entité | Refusé (schéma) |
| 14 | Contrainte `unique` | Refusé (schéma) |
| 15 | `oneToMany` sans inverse | Accepté |
| 16 | Inverses `manyToOne` des deux côtés | Accepté |
| 17 | Composition côté `manyToOne` | Accepté |
| 18 | `manyToMany` sans inverse | Accepté |
| 19 | `oneToMany` obligatoire | Accepté |
| 20 | Attributs `id`, `version`, `createdBy`, `deleted` | Accepté |
| 21 | Entité sans `display` | Accepté |
| 22 | `display` = relation | Accepté |
| 23 | `display` = image | Accepté |
| 24 | `after` entre un entier et une date | Accepté |
| 25 | `between` sur une date, bornes 1 et « zzz », sans message | Accepté |
| 26 | `greaterThan` sur une relation `oneToMany` | Accepté |
| 27 | `dataScope` sur un attribut texte | Accepté |
| 28 | `history: true` | Accepté |
| 29 | Liste de référence sans `display` | Accepté |
| 30 | `{ "==": [1] }`, `{ "if": [] }` | Accepté |
| 31 | `missing` sur un attribut inexistant | Accepté |
| 32 | Opérateur `log` | Accepté |
| 33 | `debut > now()`, `fin - debut` | Accepté |
| 34 | Contrainte qui rend un texte | Accepté |
| 35 | Variable `type.code` (attribut `reference`) | Refusé (`reference-inconnue`) |
| 36 | `type == "REUNION"` | Accepté |
| 37 | `salle == "Salle A"` | Accepté |

### E2 — Écrans, workflow, rôles, API, événements, manifeste (`essai-2-ecrans-workflow.mjs`)

| # | Variante | Résultat |
|---|---|---|
| 01 | Colonnes `createdAt`, `createdBy` | Refusé (`reference-inconnue`) |
| 02 | Colonne `type.libelle` | Refusé (`reference-inconnue`) |
| 03 | `sortable`, `sort`, `filter`, `search`, `page-size` | Accepté, 5 avertissements |
| 04 | `where` sur un tableau | Accepté, 1 avertissement |
| 05 | `screen` sur un bouton | Accepté, 1 avertissement |
| 06 | `href` vers un écran inexistant | Accepté |
| 07 | Témoin : `create` sans formulaire pour `Salle` | Valide |
| 08 | Deux formulaires pour la même entité | Accepté |
| 09 | `save` et `delete` sur une liste, `print` | Accepté |
| 10 | `field` sur un calculé, un chemin, une relation à plusieurs | Accepté |
| 11 | Tableau lié à une relation, avec `columns` | Accepté |
| 12 | `placeholder`, `note`, `marker`, `flow`, `device` | Accepté |
| 13 | `options`, `value`, `rows`, `total` avec `bind` | Accepté |
| 14 | HTML libre avec `<script>` | Accepté |
| 15 | `kpi` lié, sans entité | Refusé (`bind-sans-entite`) |
| 16 | `kpi` calculé | Refusé (schéma) |
| 17 | Composant `calendar` | Refusé (`composant-inconnu`) |
| 18 | Gabarit `wizard` sur un contenu de liste | Accepté |
| 19 | Témoin : entrée de menu vers un formulaire | Valide |
| 20 | `visibleWhen` | Refusé (schéma) |
| 21 | Approbateur `{ rule: roleMembers, role }` | Refusé (schéma) |
| 22 | Approbateur `{ rule: roleMembers }` | Refusé (`parametre-manquant`) |
| 23 | Transition sans rôle ni circuit | Accepté |
| 24 | Transition avec rôles et circuit | Accepté |
| 25 | Séquentiel avec `quorum: any`, étapes toutes conditionnelles | Accepté |
| 26 | `onReject` | Refusé (schéma) |
| 27 | Délégation détaillée | Refusé (schéma) |
| 28 | Approbateur `user` : chaîne libre | Accepté |
| 29 | États modifiables | Refusé (schéma) |
| 30 | `set` sur l'attribut d'état et sur un calculé | Accepté |
| 31 | Deux transitions concurrentes sans condition | Accepté |
| 32 | Témoin : rôle `directeur` inatteignable | Valide |
| 33 | `directeur` dans un rôle applicatif sans l'exporter | Refusé (`role-non-exporte`) |
| 34 | Modèle de notification inexistant | Accepté |
| 35 | `channel`, `subject` | Refusé (schéma) |
| 36 | Destinataire = texte quelconque | Accepté |
| 37 | `currentUser` sur un attribut texte | Accepté |
| 38 | Accès `create` | Refusé (schéma) |
| 39 | Droits par opération | Refusé (schéma) |
| 40 | Rôle sans droit sur l'entité de ses écrans | Accepté |
| 41 | Droit sur `rh-socle:Agent` | Refusé (schéma) |
| 42 | API `list` avec filtre, tri, pagination | Refusé (schéma) |
| 43 | API `create` exposant un calculé et un attribut en lecture seule | Accepté |
| 44 | API `create` sans les attributs obligatoires | Accepté |
| 45 | API interne exportée | Accepté |
| 46 | Charge utile `from: id` | Refusé (`reference-inconnue`) |
| 47 | Charge utile depuis une relation, type texte | Accepté |
| 48 | `create` : relation depuis un texte | Accepté |
| 49 | `create` sans attributs obligatoires | Accepté |
| 50 | `callApi` avec arguments | Refusé (schéma) |
| 51 | Témoin : `deleted` et suppression logique | Valide |
| 52 | Livraison `jar`, `war` | Refusé (schéma) |
| 53 | `database`, `locales` | Refusé (schéma) |
| 54 | Personnalisation `add` avec contenu | Refusé (schéma) |
| 55 | Personnalisation `add` sans contenu | Accepté |
| 56 | Rôle applicatif restreint | Refusé (schéma) |
| 57 | Rôle applicatif relié à un groupe de l'annuaire | Refusé (schéma) |
| 58 | `auth.params` quelconque | Accepté |
| 59 | Témoin : entrée de menu reprise deux fois | Valide |

### E3 — Sémantique des expressions (`jsonlogic/essai-3-semantique-expressions.mjs`)

`json-logic-js` 2.0.5 et opérateurs de `src/operateurs.js`. Sortie : `sortie-3-semantique-expressions.txt`.

| # | Expression | Résultat |
|---|---|---|
| 1a | `capaciteMax`, `participants` vide, capacité 12 | `true` |
| 1b | `capaciteMax`, 15 participants, salle absente | `false` |
| 1c | `capaciteMax`, rien de renseigné | `true` |
| 2 | `participants > 50`, `participants` vide | `false` |
| 3b | `0 == ""` et `null == absent` | `true` |
| 3c | `"1" == 1` | `true` |
| 4a | `"10.00" > "9.50"` | `false` |
| 4b | `0.1 + 0.2 == 0.3` | `false` |
| 5a | `"2026-12-04T11:00" > "2026-12-04T10:30:00.000Z"` | `true` (comparaison de chaînes) |
| 5c | `fin - debut` | `null` |
| 5d | `"2026-12-04" < "2026-12-04T00:00"` | `true` |
| 6a | `hoursBetween('2026-03-29T01:00', '2026-03-29T04:00')` | 2 (Paris), 3 (UTC, New York) |
| 6b | `hoursBetween('2026-12-04T09:00', '2026-12-04T10:00Z')` | 2 (Paris), 1 (UTC), −4 (New York) |
| 6c | `hoursBetween(null, '2026-12-04T10:00')` | 498 993 (Paris) |
| 6d | `hoursBetween('pas une date', …)` | `NaN` |
| 6e | À 23 h 30 UTC : `today()` | 2026-12-05 (Paris), 2026-12-04 (UTC) |
| 7a | `if` sur une liste vide | branche « faux » |
| 7b | `if` sur `"0"` | branche « vrai » |
| 7c | `and: [1, "x"]` | `"x"` |
| 8a | Somme par `reduce`, une valeur vide | `null` |
| 8b | Même somme, relation absente | 0 |
| 9a | `salle == "Salle A"`, `salle` objet | `false` |
| 9b | `salle == "Salle A"`, `salle` libellé | `true` |

### E4 — Règles et filtres (`essai-4-regles-filtres.mjs`)

| # | Variante | Résultat |
|---|---|---|
| 01 | Validation d'office avec paramètre obligatoire | Accepté |
| 02 | Règle `approver` qui rend un texte | Accepté |
| 03 | Règle `computation` sans type, comparée à un entier | Accepté |
| 04 | Filtre avec `reduce`, `substr` et appel d'une règle `toImplement` | Accepté |
| 05 | Filtre `toImplement` | Accepté |
| 06 | Opérateur `currentUser` dans une expression | Refusé (`operateur-inconnu`) |
| 07 | Témoin : deux rôles, l'un filtré, l'autre non | Valide |
| 08 | Écran sur `rh-socle:Agent` | Refusé (schéma) |
| 09 | Règle sur `rh-socle:Agent` | Refusé (schéma) |
| 10 | Variable `demandeur.email` | Accepté |
| 11 | Condition de transition appelant une validation `toImplement` | Accepté |
| 12 | Paramètre de règle de valeur quelconque | Accepté |
| 13 | Attribut d'état modifiable | Accepté |
| 14 | Champ de saisie sur l'attribut d'état | Accepté |
| 15 | Témoin : bouton « Valider » réservé à un rôle hors circuit | Valide |
| 16 | API `transition` avec `inputs` sans lien avec `requires` | Accepté |
| 17 | `lifecycle` sur l'attribut d'état, en plus de `emit` | Accepté |
| 18 | Énumération en forme courte, sans libellés | Accepté |

### E5 — Cible et gabarits (`essai-5-cible-et-gabarits.mjs`)

| # | Variante | Résultat |
|---|---|---|
| 01 | Cible `spring-react`, type `workflow` fourni pour `jmix` seulement | Accepté |
| 02 | Cible `cobol-cics` | Accepté |
| 03 | Bouton de transition et `field` dans une liste | Accepté |
| 04 | Tableau des instances dans un formulaire | Accepté |
| 05 | `nav`, `sidebar`, `breadcrumb`, `toolbar` dans un écran | Accepté |
| 06 | « Enregistrer » pour un rôle en lecture seule | Accepté |
| 07 | Champ en `none` pour tous les rôles de la fonctionnalité | Accepté |
| 08 | Maître-détail réduit à un titre | Accepté |
| 09 | Module sans `roles.json` | Accepté |

## Annexe B — Rejouer les essais

```bash
cd /tmp/claude-0/-home-user-defar/f937b193-026b-5fb9-bc25-b8ee659945ea/scratchpad/audits/essais-A1
node essai-1-domaine.mjs
node essai-2-ecrans-workflow.mjs
node essai-4-regles-filtres.mjs
node essai-5-cible-et-gabarits.mjs
cd jsonlogic && TZ=Europe/Paris node essai-3-semantique-expressions.mjs
```

Les scripts importent `src/validateur.js` et `src/operateurs.js` du dépôt en lecture seule et travaillent sur des copies de `examples/` placées dans `travail/`. `json-logic-js` est installé dans `jsonlogic/node_modules`.
