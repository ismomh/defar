# Validateur global

Vérifie la cohérence d'un projet complet, au-delà de ce que chaque JSON Schema contrôle seul (section 9 de la spec).

```bash
npm run valider -- examples/gestion-salles --catalogue examples/catalogue
```

Code de sortie : 0 si le projet est valide (aucune erreur ; les avertissements n'empêchent rien), 1 sinon, 2 en cas de mauvais usage.

Depuis le code : `validerProjet(dossier, { catalogue })` dans `src/validateur.js` renvoie `{ valide, anomalies, releve }` (le relevé des capacités, qui n'est pas une anomalie : voir « Capacités »). Chaque anomalie porte une `gravite` (`erreur` ou `avertissement`), un `code` stable, le `fichier` (relatif au projet), le `chemin` (pointeur JSON) et un `message` en français.

## Catalogue

Tant que le catalogue n'existe pas comme service, on lui passe un dossier : un sous-dossier par module (`<nom>/module.json`, et `<nom>/domain.json` s'il expose des entités). `examples/catalogue` contient des extraits de `rh-socle` et `business-lifecycle`.

Sans catalogue, les références vers ses modules ne sont vérifiées qu'en partie : le module doit être déclaré dans le manifeste et en dépendance, et les contraintes de version doivent être compatibles entre elles. Un avertissement `catalogue-non-verifie` le rappelle.

## Vérifications

Chaque fichier est d'abord validé contre son schéma (code `schema`, erreurs simplifiées pour rester lisibles) ; un élément typé l'est contre le schéma fourni par le module de son type, puis par le validateur de ce type (voir [`types-elements.md`](types-elements.md), qui liste aussi les vérifications du type `workflow`). Un fichier invalide est écarté des vérifications suivantes, pour ne pas produire d'erreurs en cascade.

| Code | Fichier | Vérification |
|---|---|---|
| `fichier-introuvable`, `json-illisible` | tous | Le manifeste existe ; chaque fichier est du JSON lisible |
| `module-introuvable` | app.json | Chaque module local a son `modules/<nom>/module.json` |
| `module-catalogue-introuvable` | app.json | Chaque module du catalogue est présent dans le dossier du catalogue fourni |
| `module-non-declare` ⚠ | app.json | Tout dossier de `modules/` est déclaré dans `modules.local` |
| `nom-module-incoherent` | module.json | Le nom du module est celui de son dossier ou de sa référence au catalogue |
| `modele-de-cycle-invalide` | lifecycle-templates.json | Un modèle de cycle de vie se tient : états, rôles, renseignements et circuits cités existent et sont uniques, le départ n'est pas une fin, aucun bouton ne part d'une fin ; `hidden` réservé à l'organisation |
| `renommage-d-un-autre-module` | renames.json d'un module du catalogue | Un module du catalogue ne trace que ses propres renommages |
| `module-en-double` | app.json | Un module n'est déclaré qu'une fois |
| `fuseau-inconnu` | app.json | `locale.timezone` est un fuseau de la base IANA, casse comprise (référence des échéances des minuteurs ; un socle refuserait un fuseau inconnu au démarrage) |
| `version-incompatible` | app.json, module.json | La version du catalogue respecte la contrainte du manifeste ; la contrainte d'une dépendance est respectée par la version du module cible, ou, sans métadonnées, compatible avec celle du manifeste |
| `module-inconnu` | app.json | Rôles, menu et personnalisations ne citent que des modules du manifeste |
| `role-non-exporte` | app.json | Un rôle applicatif n'inclut que des rôles exportés par leur module |
| `personnalisation-module-local` | app.json | Seuls les modules du catalogue se personnalisent |
| `hors-point-extension` | app.json | Chaque personnalisation correspond à un point d'extension déclaré, avec la même opération |
| `dependance-sur-soi`, `dependance-absente-du-manifeste` | module.json | Une dépendance vise un autre module déclaré dans le manifeste |
| `version-dependance-obligatoire` | module.json | Un module du catalogue précise la version de chaque dépendance |
| `element-non-exporte` | module.json | Chaque élément de `uses` est exporté par la dépendance (ou, pour `elementTypes`, fourni par elle) |
| `cycle-dependances` | module.json | Pas de cycle entre modules |
| `reference-inconnue` | module.json, domain.json, feature.json, roles.json | Entités, énumérations et API exportées, points d'extension sur des entités et des fonctionnalités, entités et champs des API, fonctionnalités, entités, attributs et filtres des rôles, entité et `bind` des écrans (y compris à travers les relations), rôles des composants, points d'extension `screens.*` et `rules.*`, règles exportées, entité et variables des règles, événements exportés, entité, `from` et `lifecycle` des événements, variables (champs de la charge utile), rôles, entités et API des abonnements, `display`, cibles de relations, `inverse`, énumérations, champs des contraintes, `dataScope` et variables des expressions désignent des éléments existants |
| `valeur-de-liste-inconnue` | domain.json | La valeur comparée dans la condition simple d'une contrainte `requiredIf` (`{ "==" \| "!=": [{ var }, valeur] }`) sur un attribut de liste du module est un code de cette liste, jamais son libellé (relecture de l'étape 9 du chantier 13) |
| `valeur-hors-enumeration` | domain.json | La valeur par défaut d'un attribut `enum` fait partie de l'énumération |
| `pas-une-liste-de-reference` | domain.json | Un attribut `reference` vise une entité `referenceList` |
| `nom-en-double` | domain.json | Un attribut et une relation ne portent pas le même nom |
| `inverse-incoherente` | domain.json | Les deux côtés d'une relation inverse se correspondent |
| `inverse-inter-modules` | domain.json | Pas d'inverse sur une relation vers un autre module (ce serait modifier son entité) |
| `dependance-non-declaree` | domain.json | Une entité `module:Entité` vient d'un module déclaré dans `dependsOn` |
| `entite-non-exportee` | domain.json | … et ce module l'exporte |
| `absent-de-uses` ⚠ | domain.json | … et elle figure dans `uses` quand la dépendance en a un |
| `operateur-inconnu`, `arite-operateur` | domain.json | Les expressions n'utilisent que JSON Logic standard et la bibliothèque de la plateforme, avec la bonne arité |
| `fonctionnalite-introuvable` | module.json | Chaque fonctionnalité déclarée a son `features/<nom>/feature.json` |
| `fonctionnalite-non-declaree` ⚠ | module.json | Tout dossier de `features/` est déclaré dans `features` |
| `nom-fonctionnalite-incoherent` | feature.json | Le nom de la fonctionnalité est celui de son dossier |
| `entree-menu-en-double`, `api-en-double` | feature.json | Identifiants d'entrées de menu et d'API uniques dans le module |
| `entree-menu-inconnue` | app.json | Une entrée `module:id` du menu existe dans une fonctionnalité de ce module |
| `role-non-declare` | module.json | Chaque rôle exporté est déclaré dans `roles.json` |
| `droit-attribut-incoherent` | roles.json | Un attribut n'a pas plus de droits que son entité |
| `affichage-non-servi` ⚠ | domain.json | L'attribut d'affichage (`display`) est un attribut, enregistré ou calculé, que les cibles savent afficher : ni une relation ni un fichier (sinon l'enregistrement serait désigné par « libellé + fin de l'identifiant ») |
| `fonctionnalite-sans-role` ⚠ | module.json | Chaque fonctionnalité est accessible à au moins un rôle |
| `ecran-introuvable` | feature.json | L'écran ouvert par une entrée de menu existe dans une fonctionnalité du module |
| `ecran-en-double`, `nom-ecran-incoherent` | screens/*.json | Identifiant d'écran unique dans le module, égal au nom du fichier |
| `composant-inconnu` | screens/*.json | Chaque composant est un composant wf (registre copié) ou `field` |
| `composant-de-projet` ⚠ | screens/*.json | Composant préfixé hors wf (ex. `app-planning`), non vérifié |
| `attribut-inconnu` ⚠ | screens/*.json | Attribut ou slot inconnu du composant wf, ou non prévu pour `field` |
| `icone-inconnue` ⚠ | feature.json, app.json, screens/*.json | Icône d'une entrée de menu (`menu[].icon` d'une fonctionnalité ou d'un groupe du manifeste), d'un composant (`icon`) ou d'un composant `icon` (`name`) absente de la bibliothèque et des icônes du projet ([`icones.md`](icones.md)) : elle s'afficherait comme un carré en pointillés |
| `icone-invalide` | icons.json | Icône du projet de plus de 64 Ko, ou qui emboîte plus de 8 groupes ; le reste de sa forme est jugé par le schéma `icons` |
| `bind-sans-entite`, `bind-multiple` | screens/*.json | Un `bind` suppose une entité d'écran ; une liste de `bind` est réservée aux tableaux, listes et calendriers |
| `role-sans-acces` ⚠ | screens/*.json | Le rôle d'un composant a accès à la fonctionnalité de l'écran |
| `vues-sans-liste` | screens/*.json | `views` va sur un `table` ou un `list` relié par `bind`, sans `relation` ni `selectable` |
| `vue-en-double` | screens/*.json | Les `name` des vues d'une liste sont uniques ; leur `filter` et leur `sort` sont vérifiés comme ceux du composant |
| `en-tete-sans-fiche` | screens/*.json | `header` va sur un écran `form` |
| `en-tete-incompatible` | screens/*.json | Une valeur de l'en-tête se lit en une ligne (ni fichier, ni image, ni texte long, ni relation multiple) ; une marque est un booléen. Un chemin inconnu donne `reference-inconnue` |
| `ouverture-invalide`, `ouverture-sans-fiche` | screens/*.json | `open` d'un tableau ou d'une liste vaut `side`, `split`, `center` ou `page`, et la ligne ouvre un écran `form` de la même entité ou la fiche générée |
| `vue-introuvable` | scenarios.json | La `view` d'une étape `list` est déclarée par une liste de l'écran cité |
| `export-sans-tableau` | screens/*.json | Le `target` d'un bouton `"operation": "export"` est l'`id` d'un tableau exportable de l'écran (liste ou synthèse, sans `relation`) ; en avertissement ⚠ quand le bouton n'a pas de `target` et que l'écran n'a aucun tableau à exporter |
| `agregat-composant` | screens/*.json | `group`, `measure`, `limit` seulement sur `table`, `kpi`, `chart` ; nombre de regroupements et de mesures selon le composant (tableau 0–2 et 1–8, indicateur 0 et 1, graphique 1–2 et 1) ; `kind="pie"` à un regroupement ; pas de `limit` sur un graphique à deux regroupements ; `search`, `relation`, `screen` refusés en mode agrégé |
| `agregat-sans-entite` | screens/*.json | Un composant agrégé a une entité (la sienne ou celle de l'écran) |
| `reference-inconnue`, `chemin-vers-plusieurs` | screens/*.json | Chaque membre des chemins de `group` et `measure` existe ; un chemin ne traverse que des relations vers un enregistrement |
| `regroupement-invalide` | screens/*.json | Type du dernier membre admis pour un regroupement ; granularité seulement sur une date ou une date-heure ; date-heure sans granularité refusée |
| `mesure-invalide` | screens/*.json | Fonction compatible avec le type mesuré (`sum`, `avg` sur un nombre ; `min`, `max` sur un nombre, une date ou une heure ; `countDistinct` hors fichier, image, texte multiligne) |
| `tri-hors-agregat` | screens/*.json | En mode agrégé, chaque colonne de `sort` figure dans `group` ou `measure` ; hors mode agrégé, aucune colonne préfixée (`sum:…`) |
| `source-sans-circuit` | screens/*.json, scenarios.json | `source: "steps"` : l'entité a un circuit d'approbation, donc des étapes à compter |
| `source-ambigue` | screens/*.json, scenarios.json | `source: "steps"` : aucun membre de l'entité ne porte le nom d'un membre d'une étape (`step`, `circuit`, `outcome`, `round`, `openedAt`, `decidedAt`, `duration`) |
| `id-composant-en-double` | screens/*.json | Les `id` des composants d'un écran sont uniques |
| `valeur-ignoree` ⚠ | screens/*.json | `value` sur un indicateur agrégé ; `columns` d'un tableau agrégé qui n'a pas autant de libellés que de colonnes ; attributs de maquette `date`, `today`, `lanes`, `series` sur un calendrier, `current` sur un assistant |
| `agregat-illisible` ⚠ | screens/*.json | Pour un rôle applicatif qui a accès à l'écran, un attribut cité n'est pas lisible par chacun de ses rôles sur l'entité : le composant lui sera retiré (« lisible partout ») |
| `calendrier-absent` | screens/*.json | Un écran `calendar` contient exactement un composant `calendar` |
| `calendrier-composant` | screens/*.json | `calendar` seulement dans un écran `calendar` ou `dashboard` ; `from`, `to`, `lane`, `color` seulement sur un calendrier ; sur un calendrier, `group`, `measure`, `limit`, `sort`, `search`, `relation`, `operation` refusés ; `bind` de 1 à 3 chemins |
| `calendrier-sans-entite` | screens/*.json | Un calendrier a une entité (la sienne ou celle de l'écran) |
| `periode-invalide` | screens/*.json | `from` et `to` : attributs **directs** (pas de chemin) de type `date` ou `datetime`, stockés ou calculés ; `to` du même type que `from` et distinct |
| `couloir-invalide` | screens/*.json | `lane` : chemin et type d'un regroupement d'agrégat sans granularité, ni date ni date-heure |
| `couleur-invalide` | screens/*.json | `color` : chemin vers une énumération |
| `vue-invalide` | screens/*.json | `view` d'un calendrier : `month`, `week` ou `list` |
| `reference-inconnue`, `chemin-vers-plusieurs` | screens/*.json | Membres de `from`, `to`, `lane`, `color` connus ; `lane` et `color` ne traversent que des relations vers un enregistrement |
| `calendrier-illisible` ⚠ | screens/*.json | Pour un rôle applicatif qui a l'écran, `from` ou `to` n'est pas lisible par chacun de ses rôles sur l'entité, ou `lane` ne l'est par aucun : le calendrier lui sera retiré |
| `assistant-structure` | screens/*.json | Écran `wizard` ⇔ exactement un `wizard` ; enfants d'un `wizard` : de 2 à 10 `step`, rien d'autre ; `step` toujours enfant direct d'un `wizard`, avec un `label` et un contenu |
| `assistant-etape-roles` | screens/*.json | Pas de `roles` sur une étape (numérotation identique pour tous) |
| `champ-hors-etape` | screens/*.json | Dans un écran `wizard`, aucun composant lié au domaine (`bind`, tableau à `relation`) hors des étapes |
| `assistant-action-mal-placee` | screens/*.json | Dans un écran `wizard`, un bouton `save`, `delete` ou `transition` est dans le slot `actions` de l'assistant ; `delete` n'y est pas admis |
| `assistant-sans-fin` | screens/*.json | Le slot `actions` a au moins un bouton `save` ou `transition` |
| `assistant-membre-absent` ⚠ | screens/*.json | Un membre obligatoire, modifiable à la création et sans valeur par défaut, est lié dans une étape sans `when` : sinon la création par cet assistant pourrait échouer |
| `assistant-transition-initiale` ⚠ | screens/*.json | Une transition du slot `actions` part de l'état initial et ne passe pas par une approbation : sinon elle ne servira pas à la création |
| `type-element-invalide` | module.json (fournisseur) | Le schéma, le validateur et le traducteur déclarés dans `elementTypes` existent, sont utilisables et restent dans le dossier du module (après `realpath`) ; le `$id` du schéma se termine par `v<version>.json` ; deux schémas différents ne portent pas le même `$id` |
| `code-hors-catalogue` | module.json | `validator`, `resolver`, `operations` ou `migrations` seulement dans un module du catalogue (le code d'un module local n'est pas chargé) |
| `generators-obsolete` ⚠ | module.json | `generators` d'un type d'élément est sans effet |
| `type-element-perime`, `type-element-version-inconnue` | élément | La version de l'élément (fin de son `$schema`, 1 sans `$schema`) est celle du type ; `$schema` d'un autre type refusé |
| `type-element-manquant`, `type-element-inconnu`, `type-element-ambigu` | élément (workflow.json…) | L'élément déclare un type fourni par une seule dépendance du module |
| `validateur-en-echec` | élément | Le validateur du type s'exécute sans exception |
| `traduction-en-echec`, `traduction-instable`, `traduction-invalide` | élément | Le traducteur du type s'exécute sans exception ni modification de l'élément gelé, rend deux fois la même sortie, conforme à `schemas/primitives.schema.json`, avec les identifiants attendus (voir « Primitives d'exécution ») |
| `transition-inconnue` | screens/*.json, feature.json, subscriptions.json | Une transition citée par un bouton, une API ou une réaction `transition` est déclarée par un workflow du module, pour la même entité (celle de l'événement écouté, pour une réaction) |
| `transition-en-double` | élément | Une transition n'est déclarée que par un seul workflow |
| `etape-en-double` | workflow.json (validateur du type, `business-lifecycle` 2.3.0) | Un nom d'étape (`name`) est unique dans son circuit |
| `exclusion-invalide` | workflow.json (`…/approvals/<circuit>/excludeApprovers/<i>`, `business-lifecycle` 2.6.0) | Chaque personne écartée des approbateurs est une relation vers une seule personne, l'entité des utilisateurs (`auth.user`) ; un attribut, une liste ou une autre entité sont refusés |
| `action-groupee-impossible` | workflow.json (`/transitions/<i>/bulk`, `…/requires/<j>`) | Une transition permise sur plusieurs enregistrements (`bulk`) n'est pas réservée au système, et n'exige ni fichier, ni image, ni composition, ni relation vers plusieurs : la même saisie vaut pour tous |
| `remplacement-role-restreint` | roles.json (`/roles/<rôle>/replacements`) | Le rôle qui gère les remplacements n'a pas de `for` et a la portée `all` (ou aucune). Le rôle exigé d'un remplaçant (`delegation.role` d'un circuit) existe : `reference-inconnue` sinon, par le validateur du type |
| `remplacement-sans-effet` (avertissement) | roles.json (`/roles/<rôle>/replacements`) | Un circuit du module admet un remplaçant (`delegation`) ; sinon la rubrique n'a aucun effet et la résolution la retire |
| `etape-ambigue` | workflow.json | Deux workflows d'une même entité ne déclarent pas le même identifiant de circuit si l'un d'eux nomme ses étapes : `<circuit>.<nom>` doit désigner une seule étape (chantier 18 ; [`conception-documents.md`](conception-documents.md), décision 3). Le refus vaut dès qu'un des circuits homonymes nomme ses étapes, que l'entité ait un document ou non : plus strict que la décision 3, qui ne le demande que pour l'entité d'un document, il n'aura pas à être étendu à l'étape 4, sauf pour exiger le nom d'une étape citée par un document |
| `regle-non-exportee` | partout | Une règle `module:règle` est exportée par son module |
| `regle-inconnue` | partout | Une règle appelée existe dans le module, la plateforme ou (préfixée) une dépendance |
| `regle-en-double` | rules.json | Nom de règle unique dans le module |
| `usage-regle-incompatible` | partout | La règle appelée a l'usage attendu à cet endroit |
| `filtre-non-traduisible` | roles.json, rules.json, minuteur `forEach` | Un filtre (de rôle, d'usage `filter`, de minuteur), règles appelées comprises, reste dans le sous-ensemble traduisible d'[`expressions.md`](expressions.md) : opérateurs et formes admis, relations vers un seul enregistrement, pas d'appel d'une règle à implémenter qui n'est pas un filtre ; pas d'attribut calculé dans le filtre d'un rôle ou d'un minuteur |
| `champ-sans-personne` | partout où `currentUser` est appelée | Le champ donné à `currentUser` mène à l'entité des utilisateurs (`auth.user`) |
| `entite-regle-incompatible` | partout | Une règle du module portant sur une entité est appelée sur la même entité |
| `parametre-inconnu`, `parametre-manquant` | partout | Paramètres passés déclarés par la règle, paramètres obligatoires fournis |
| `cycle-regles` | rules.json | Les règles du module ne s'appellent pas en boucle |
| `cycle-de-calculs` | domain.json | Un attribut calculé ne se sert pas de lui-même sur la même fiche, seul, par un autre calcul ou par une règle. Un calcul qui passe par une autre fiche (le niveau du supérieur) est admis : il finit avec les données |
| `condition-constante` | tous | Une condition (`when`) dépend d'une donnée : un texte, un nombre ou `true` vaut toujours la même chose. Le nom d'une règle s'écrit `{ "rule": "nom" }`, et le message le dit |
| `regle-jamais-appliquee` ⚠ | rules.json | Une règle du module s'applique : règle de validation portant sur une entité (appliquée d'office), règle appelée, exportée ou ouverte à la surcharge |
| `evenement-inconnu` | élément, subscriptions.json | L'événement émis ou écouté est déclaré dans events.json du module |
| `entite-evenement-incoherente` | élément | Un workflow n'émet que des événements de son entité (pas un événement sans entité) |
| `evenement-non-exporte` | subscriptions.json | Un événement `module:Nom` écouté est exporté par son module |
| `abonnement-en-double` | subscriptions.json | Identifiant d'abonnement unique dans le module |
| `evenement-jamais-emis` ⚠ | events.json | Chaque événement est émis par un workflow (`emit`), par `lifecycle`, par un minuteur ou par le résultat d'un appel sortant (`onSuccess`, `onFailure`) |
| `type-incoherent` ⚠ | events.json | Le type d'un champ de la charge utile est celui de l'attribut qui l'alimente |
| `catalogue-non-verifie` ⚠ | app.json | Rappel quand les métadonnées du catalogue ne sont pas fournies |

⚠ : avertissement.

### Primitives d'exécution

Minuteurs, services et abonnements produits par les traducteurs des types d'éléments, réactions `callService` et `transition` ([`conception-primitives.md`](conception-primitives.md), sections 6 à 8 et 14.1). Code : `src/types.js` (chargement), `src/primitives.js` (appel vérifié d'un traducteur, partagé avec la résolution), `src/validateur-primitives.js` ; tests par mutation du petit projet `tests/projets/primitives` dans `tests/primitives-validation.test.js`, une mutation par code.

**Traducteur.** Il n'est appelé que sur un élément valide pour son schéma et sans erreur de son validateur. Le noyau l'appelle deux fois, chaque fois sur une copie gelée en profondeur de l'élément et avec un contexte neuf : une exception (dont la modification de l'élément gelé) donne `traduction-en-echec`, deux sorties différentes en JSON canonique `traduction-instable`, une sortie hors de `schemas/primitives.schema.json` (document racine) ou dont un identifiant n'est pas celui attendu (minuteur ou abonnement : `ctx.id` ou `ctx.id/…`, unique, `module` et `feature` de l'élément ; service : `module:<fichier>`) `traduction-invalide`. Les références de la sortie sont ensuite contrôlées comme si l'analyste les avait écrites, anomalie rapportée sur le fichier de l'élément (chemin vide) : événement émis par un minuteur (`evenement-inconnu`, `evenement-de-minuteur-invalide`, consigné comme émis), entité et règle de `forEach` (`reference-inconnue`, `usage-regle-incompatible`, `entite-regle-incompatible`), service unique dans le module (`service-en-double`). Un abonnement produit est ramené à la forme écrite par l'analyste (noms du module sans préfixe, `localiserAbonnement`) puis contrôlé par les mêmes règles qu'un abonnement de `subscriptions.json` (événement, condition, rôle et modèle de notification, entité et expressions de `create`, API, transition, `callService` complet) ; une réaction qui cite un élément d'un autre module donne `reference-inconnue` (`service-inconnu`, `evenement-inconnu` pour un service ou un événement de résultat). Ses anomalies sont rapportées sur le fichier de l'élément, chemin vide, message préfixé par l'identifiant de l'abonnement produit. Une valeur levée qui n'est pas une `Error` (`throw null`), une promesse (traducteur `async`), un objet qui n'est pas simple ou une sortie qui n'est pas du JSON (`BigInt`, référence circulaire, accesseur qui lève) donnent une anomalie (`traduction-en-echec` ou `traduction-invalide`), jamais une exception du validateur.

| Code | Fichier | Vérification |
|---|---|---|
| `service-en-double` | élément `service` | Un nom de service (nom du fichier) est unique dans le module |
| `reaction-sans-enregistrement` | subscriptions.json | Une réaction qui agit sur l'enregistrement de l'événement (réaction `transition`, `callApi` vers une API `update` ou `transition`) écoute un événement rattaché à une entité |
| `champ-hors-charge` | subscriptions.json | Une réaction `callApi` vers une API `create` ou `update` (sur un événement rattaché à une entité) n'écrit que les champs de la charge utile de même nom : chaque membre de `fields` de l'API doit être un champ de la charge utile de l'événement écouté, sinon il ne serait jamais écrit (relecture de l'étape 8 des primitives : un attribut renommé sans le champ de charge homonyme) |
| `service-inconnu`, `operation-inconnue` | subscriptions.json | Le service d'un `callService` est produit par un élément `service` du module ; l'opération figure dans son contrat |
| `parametre-inconnu`, `parametre-ambigu` | subscriptions.json | Chaque clé de `with` est un paramètre de chemin ou de requête, ou une propriété du corps (ou une propriété libre si le corps l'admet), et pas les deux |
| `parametre-manquant` | subscriptions.json | Chaque paramètre de chemin, paramètre de requête obligatoire et propriété `required` du corps a une clé dans `with` |
| `parametre-incompatible` | subscriptions.json | Un littéral est conforme au schéma du paramètre ; une variable (champ de la charge utile) a un type compatible : `integer` → `integer` ou `number`, `decimal`/`amount` → `number`, `date` → chaîne sans format ou `format: date`, `datetime` → `format: date-time`, énumération → chaîne dont l'`enum` contient tous les codes, texte → chaîne sans format de date ; fichier refusé |
| `parametre-peut-etre-vide` ⚠ | subscriptions.json | Un paramètre obligatoire reçoit un champ de la charge utile qui n'est pas `required` |
| `charge-de-reponse` | subscriptions.json | L'événement de `onSuccess`/`onFailure` est du module, a l'entité de l'événement écouté ou aucune, ses champs n'ont pas de `from` ; chaque clé de `onSuccess.payload` est un champ de sa charge utile |
| `reponse-inconnue` | subscriptions.json | Chaque pointeur de `onSuccess.payload` désigne une propriété de la réponse retenue (plus petit `2xx`), de type compatible avec le champ |
| `cycle-d-appels` | subscriptions.json | Pas de cycle événement → abonnement → événements émis par la réaction (résultats d'un `callService` ; émissions de la transition d'une réaction `transition` ou d'un `callApi` vers une API `transition`) qui ne passe que par des résultats d'appels ; avertissement si le cycle passe par une transition |
| `simulation-inconnue` | trial.json, scenarios.json | Le service (`module:service` au jeu d'essai, nom court ou qualifié dans un scénario) et l'opération d'une simulation existent ; un module absent du projet compte comme service inconnu (un module connu mais non examinable, catalogue non fourni, n'est pas jugé) |
| `appel-non-simule` ⚠ | trial.json | Chaque opération appelée par un `callService` a une réponse simulée dans `trial.json` (`services`) |

Les validateurs des types `job` et `service` reçoivent `evenement(nom)`, `lireFichier(chemin)` (fichiers annexes du module consommateur, lus au chargement : `charge.annexes`) et l'option `entity` de `verifierRegle` ; leurs codes sont listés dans [`types-elements.md`](types-elements.md).

Les calendriers et les assistants sont vérifiés par `src/validateur-ecrans-modeles.js` ; tests par mutation de `gestion-salles`, `conges` et `suivi-achats` dans `tests/validateur-ecrans-modeles.test.js`, une mutation par code. Le renommage d'un membre récrit aussi `from`, `to`, `lane` et `color` (sorte `chemin` de `REFERENCES_NOYAU`).

Les agrégats sont vérifiés par `src/validateur-agregats.js` (grammaire et types partagés avec le moteur de référence dans `src/agregats.js`) ; tests par mutation de `conges` dans `tests/validateur-agregats.test.js`, une mutation par code. Le renommage d'un membre récrit aussi les colonnes d'agrégat en gardant leur préfixe (`sum:joursOuvres` → `sum:nbJours`, sorte `colonne` de `REFERENCES_NOYAU`).

### Capacités

Capacités activables par projet ([`conception-capacites.md`](conception-capacites.md), sections 7 et 8 ; vocabulaire dans [`metamodele.md`](metamodele.md), « Capacités activables »). **Émis depuis l'étape 2 du chantier** (`notion-differee` et le relevé du différé depuis l'étape 3) : `src/capacites.js` (`CAPACITES_DU_NOYAU`, `NOTIONS_DIFFEREES`, `releverCapacites`, `notionsDifferees`, `formaterReleve`) et `src/validateur-capacites.js` (`verifierCapacites`, appelé après les modules à côté de `verifierBesoin` ; `messageTypeInconnu`, appelé par `resoudreType`). La forme d'`activations` (capacité inconnue ou du cœur, valeur non booléenne) relève du schéma `app`.

| Code | Fichier | Vérification |
|---|---|---|
| `capacite-non-activee` | premier usage dans un module local ; `app.json` (`/activations/<capacité>`) si seuls des modules du catalogue s'en servent, nommés par le message | Une capacité du noyau utilisée est activée ; une anomalie par capacité, jusqu'à cinq usages cités, le message nomme l'opération `activerCapacite` |
| `type-element-inconnu` (existant) | élément, `/type` | Inchangé ; message enrichi quand un module du dossier du catalogue fournit le type : capacité disponible non activée (`activerCapacite`, avec le module et une contrainte de version), module du catalogue non déclaré (`ajouterDependance`), module déclaré mais absent des dépendances du module (`ajouterDependance`) |
| `dependance-de-capacite` | app.json (`/activations/<capacité>` ou `/modules/catalog/<i>`) | Une capacité **activée** n'en requiert (`requires`) aucune qui ne l'est pas ; le message nomme la capacité à activer d'abord, ou dit que le catalogue ne la propose pas |
| `activation-hors-catalogue` | module.json (`/activation`) | Un bloc `activation` n'apparaît que dans un module du catalogue |
| `capacite-homonyme` | app.json (`/modules/catalog/<i>`) | Un module du catalogue qui porte un bloc `activation` ne prend pas le nom d'une capacité du noyau (`notifications`, `files`…), réservé : les deux se confondraient dans `activations`, `requires` et le relevé |
| `dependance-absente-du-manifeste` (existant) | module.json (`/dependsOn/<i>/module`) | Inchangé ; quand le module visé est une capacité du dossier du catalogue (bloc `activation`), le message la nomme et propose de l'activer (`activerCapacite`, avec une contrainte de version) : c'est le cas ordinaire d'une capacité du catalogue utilisée sans être déclarée dans `modules.catalog` |
| `notion-differee` | lieu de la notion ; `app.json` (`/modules/catalog/<i>`) si la notion est dans un module du catalogue, nommé par le message | Aucune notion différée bloquante ; pas de cascade : un lieu déjà en erreur n'en reçoit pas d'autre. Depuis l'étape 4 du cloisonnement, qui en a retiré `behaviors.dataScope`, la table n'a plus de notion bloquante : le code reste pour la prochaine |

**Disponible.** `chargerProjet` lit les `module.json` du dossier du catalogue, déclarés ou non (`projet.catalogueDisponible` : version, libellé, bloc `activation`, types fournis), comme `resumerCatalogue` de l'assistant, sans code ; un `module.json` illisible ou invalide y est ignoré. C'est ce qui enrichit `type-element-inconnu` et nomme une exigence au message de `dependance-de-capacite`.

**Activée.** Une capacité du noyau l'est selon son niveau (toutes celles d'aujourd'hui sont par défaut), sauf valeur écrite dans `activations` ; une capacité du catalogue l'est si son module est déclaré dans `modules.catalog`. Une exigence (`requires`) est satisfaite par une capacité du noyau activée ou par un module déclaré dans `modules.catalog`.

**Utilisée.** Les usages d'une capacité du noyau sont repérés par les chemins de son descripteur (`CAPACITES_DU_NOYAU`, champ `usages`) : `notifications` par les modèles de `notifications.json` (`/notifications/*`) et les réactions `notify` ; `aggregates` par `measure` et `group` d'un composant d'écran (un usage par composant ; un graphique sans `measure` est un wf-chart à valeurs écrites, qui n'agrège rien, comme un `kpi` non compté) ; `files` par un attribut `file` ou `image` du domaine, ou par un champ de ce type dans une charge utile (événement, entrées et sorties d'une API) ; `externalApi` par une API `visibility: "external"` d'une fonctionnalité ; `settings` par une définition de `settings.json` (`/settings/*`) ou un opérateur `setting` (domaine, règles, abonnements, éléments typés ; les écrans ne citent que des règles) ; `organization` par la condition de rattachement d'un rôle (`/roles/*/for` de `roles.json`), sa portée (`/roles/*/scope`) et le cloisonnement d'une entité (`/entities/*/behaviors/dataScope` de `domain.json`) ; un usage déjà en anomalie au même lieu (segment inconnu d'un `dataScope`, `reference-inconnue`) ne compte pas, et la capacité seule en anomalie n'en reçoit pas d'autre (cascade). Un élément typé compte pour la capacité qui fournit son type (le module du catalogue de ses dépendances qui porte un bloc `activation`) ; une réaction du noyau, pour la capacité de l'élément visé : `callService` pour celle du service appelé, `transition` pour celle de l'élément qui porte l'état de l'entité de l'événement (`stateField`). Les modules du catalogue chargés comptent, comme les modules locaux. Ce que les personnalisations `hide` d'`app.json` retirent du modèle (`features.<f>`, `screens.<e>`, comme la résolution) ne compte pas, ni pour les usages ni pour le différé.

**Différé.** `NOTIONS_DIFFEREES` (`src/capacites.js`) est la table fermée des notions acceptées par le schéma et sans effet observable dans l'application de référence ([`conception-capacites.md`](conception-capacites.md), section 8)  : `events.delivery.retries` (supérieur à 0), `events.delivery.deadLetter` (`true`) et `customizations` (toute opération autre que `hide`). Une valeur qui ne promet rien (`retries: 0`…) n'est pas relevée. Chaque entrée porte son libellé, son effet, sa preuve, sa sonde et ses lieux (mêmes motifs que les usages) ; sa sonde est un test de `tests/differe.test.js` qui constate l'absence d'effet sur gestion-salles (parcours identique avec et sans la notion), et un test vérifie que chaque entrée a la sienne. Quand une notion devient exécutée, sa sonde échoue : le même commit retire l'entrée et inverse la sonde (ainsi de `behaviors.dataScope`, sortie à l'étape 4 du cloisonnement : sa sonde inversée constate qu'un rôle à portée ne voit que les réservations de sa structure ; et d'`approval.delegation`, sortie avec le remplacement d'un approbateur absent).

Les usages d'un module du catalogue comptent : l'anomalie va alors sur ce que l'analyste a écrit (`app.json`). Sans catalogue (`catalogue-non-verifie`), les modules du catalogue ne sont pas chargés : le relevé les marque `verifiee: false` (avec `level: null` : sans descripteur, on ne sait pas s'ils sont des capacités), et aucune anomalie de capacité ne porte sur eux. Catalogue fourni, un module de `modules.catalog` introuvable n'est pas au relevé : `module-catalogue-introuvable` le dit déjà.

**Relevé.** `verifierProjet` rend, à côté de `{ valide, anomalies }`, un `releve` qui n'est pas une anomalie : `capacites` (pour chaque capacité : `capacite`, `label`, `level`, `origine` noyau ou catalogue, `activee`, `source` parmi `niveau`, `activations` et `modules.catalog`, `verifiee`, `execution` (capacités d'exécution que son usage peut requérir, d'après le descripteur), `usages` `{ fichier, chemin }`) et `differees` (notions sans effet de `NOTIONS_DIFFEREES`, par notion et par lieu : `notion`, `label`, `fichier`, `chemin` ; une notion bloquante n'y figure pas, c'est une erreur ; gestion-salles et suivi-achats y ont `events.delivery.retries` et `events.delivery.deadLetter`). Une capacité figure si elle est utilisée ou si son activation est écrite : « activée et inutilisée » n'est montrée que pour une activation écrite (un module de `modules.catalog`, une clé d'`activations`). Ordre : capacités du noyau dans l'ordre de `CAPACITES_DU_NOYAU`, puis celles du catalogue dans l'ordre de `modules.catalog`. `npm run valider` affiche le relevé comme « Information » (`formaterReleve`) ; il ne change ni le code de sortie, ni le compte des avertissements, et les projets de référence restent à zéro anomalie. Tests : `tests/capacites.test.js` (mutations de gestion-salles, relevé des cinq projets de référence, cohérence avec `capacitesRequises`) et `tests/differe.test.js` (sondes, `notion-differee`, relevé du différé).

### Actions en phrases

`src/validateur-actions.js` ([`conception-actions-metier.md`](conception-actions-metier.md)). Les références, les expressions et les filtres d'une action passent par les mêmes contrôles que partout (`reference-inconnue`, `filtre-non-traduisible`, `condition-constante`, `transition-inconnue`…), avec en plus :

| Code | Fichier | Vérification |
|---|---|---|
| `action-en-double` | actions.json | Nom d'action unique dans le module |
| `action-inconnue` | élément, subscriptions.json | L'action lancée par `run` est déclarée dans le module |
| `action-jamais-lancee` ⚠ | actions.json | Une transition ou un abonnement la lance |
| `etape-d-action-invalide` | actions.json | Une condition lit la fiche cherchée ; un nom de fiche trouvée sert une fois ; `upward` mène à une structure des deux côtés ; `advance` ne franchit pas une transition soumise à accord et ne donne que les champs qu'elle exige (⚠ s'il en manque) ; l'action change ou refuse quelque chose |
| `ecriture-impossible` | actions.json | Le champ écrit l'est par une action : ni état, ni calcul, ni numéro, ni fichier, ni lignes ; les champs obligatoires sont donnés à la création ; l'objet d'un autre module est exporté en `write` |
| `valeur-invalide` | actions.json | La valeur a la sorte du champ : même objet pour une fiche, même famille pour un texte, un nombre ou une date, codes admis pour une énumération |
| `personne-dans-une-action` | actions.json | Ni `currentUser` ni `hasRole`, même par une règle appelée : une action agit au nom de l'application |
| `lancement-d-action-invalide` | élément, subscriptions.json, scenarios.json | L'objet de départ est celui de la transition ou de l'événement ; `blocking` accompagne une action, sur un événement émis par un acte et que son module laisse refuser ; la fiche qu'on enregistre ne peut ni avancer de nouveau ni disparaître ; un `emit` de scénario nomme sa fiche |
| `boucle-d-actions` | actions.json | Ce qu'une action écrit ne la relance pas ; ⚠ si une étape `check` ou `find` peut arrêter la boucle |

### Paramètres applicatifs

Paramètres applicatifs ([`conception-parametres.md`](conception-parametres.md), section 10 ; vocabulaire dans [`metamodele.md`](metamodele.md), « Paramètres applicatifs »). Code : `src/parametres.js` (natures, contrôle d'une valeur partagé avec le moteur de référence, lectures, relevé) et `src/validateur-parametres.js` (`verifierParametres`, appelé après les rôles ; `resoudreParametre` et `verifierTypesDesParametres`, appelés par la vérification des expressions sur le signal `parametre` de `parcourirExpression` ; `verifierParametresDuScenario`, appelé par la vérification des scénarios). Tests par mutation de gestion-salles, à qui l'on ajoute en mémoire trois paramètres déclarés, lus, accordés et joués, une mutation par code : `tests/validateur-parametres.test.js`.

| Code | Fichier | Vérification |
|---|---|---|
| (schéma) | settings.json, roles.json, module.json, scenarios.json | Forme ; nombre sans bornes ; défaut du mauvais type ; droit autre que `write` |
| `parametre-applicatif-hors-bornes` | settings.json (`/settings/<nom>/max` ou `/default`), scenarios.json (`…/settings/<nom>`, `…/steps/<j>/value`) | `min` ≤ `max` ; le défaut entre dans les bornes ; une valeur posée par un scénario (`settings`, étape `setting` **sans** `refused`) a le type du paramètre, entre dans ses bornes et, pour une énumération, est l'un de ses codes ; une étape qui attend un refus (`refused: range`) n'est pas jugée, et un paramètre aux bornes incohérentes n'est jugé qu'une fois, sur sa déclaration |
| `valeur-hors-enumeration` (existant) | settings.json (`/settings/<nom>/default`) | Le défaut d'un paramètre `enum` est un code de son énumération |
| `parametre-applicatif-type-incompatible` | partout où une expression est écrite | Un `setting` comparé (`==`, `===`, `!=`, `!==`, `<`, `<=`, `>`, `>=`) à un littéral, ou à une `var` qui nomme directement un attribut typé de l'entité, de nature différente ; `in` avec une liste écrite (chaque élément compte). Natures : nombre (`integer`, `decimal`, `amount`), booléen, date, texte (code d'énumération) ; un attribut `datetime` est un instant, jamais égal à une date. Une comparaison à travers un calcul, une règle appelée ou un chemin n'est pas vue (point douteux de la conception) |
| `reference-inconnue` (existant) | expression (`…/setting`, chemin de l'opérateur), roles.json (`/roles/<r>/settings/<nom>`), module.json (`/exports/settings/<i>`), settings.json (`/settings/<nom>/enum`), scenarios.json (`covers`, `settings`, étape `setting`) | Un paramètre lu, accordé, exporté, posé ou couvert est déclaré dans `settings.json` de son module ; l'énumération d'un paramètre `enum` existe ; une lecture a la forme `nom` ou `module:nom` (motif `settingRef`), pas un segment de plus (`module:nom:x`) |
| `dependance-non-declaree`, `absent-de-uses` ⚠ (existants) | expression | `module:nom` : dépendance déclarée ; `settings.<nom>` dans `uses` (avertissement, comme une règle ; les scénarios ne sont pas concernés) |
| `parametre-applicatif-non-exporte` | expression | `module:nom` : exporté par `exports.settings` du module fournisseur (contrôle fait avant celui de `uses`) |
| `parametre-applicatif-dans-les-droits` | roles.json (`/roles/<r>/entities/<E>/filter`) | Un filtre de rôle ne lit aucun paramètre, ni dans son expression, ni dans une règle qu'il appelle, ni dans un attribut calculé qu'il cite, de proche en proche (règles du module et des dépendances, `expr`, `rule` et `with`, paramètres d'appel compris ; attributs calculés de l'entité filtrée, au bout d'un chemin de relations ou sur les éléments d'une liste de ses relations, et ceux qu'ils citent), une anomalie par filtre ; le message nomme la chaîne de règles et d'attributs calculés. Un `setting` écrit dans l'expression d'un filtre de rôle n'est jugé ni sur son existence ni sur sa nature : ce refus est la seule anomalie |
| `arite-operateur` (existant) | expression | L'argument de `setting` est un seul nom, écrit en clair (ni `var`, ni liste de deux noms, ni texte vide) ; le message dit la forme attendue et ce qui est écrit (« …, pas 5 »), de même pour `rule` |
| `capacite-non-activee` (existant) | premier usage (settings.json `/settings/<nom>`, ou l'opérateur) | `activations.settings: false` alors qu'un paramètre est déclaré ou lu |

`settings.json` illisible ou invalide : aucun nom n'est jugé (ni lecture, ni droit, ni export), pour éviter les cascades.

**Relevé.** Quand le projet déclare au moins un paramètre, `releve.parametresApplicatifs` liste `{ parametre, lu, modifiablePar, exerce }` (`parametre` qualifié ; `lu` : une expression du modèle le lit ; `modifiablePar` : rôles de module qui ont `write` ; `exerce` : un scénario le pose hors de son défaut, par `settings` ou par une étape `setting` acceptée) ; `formaterReleve` signale en « Information » un paramètre jamais lu, qu'aucun rôle n'écrit ou qu'aucun scénario n'exerce. Sans paramètre, la clé est absente.

### Ressources

Fichiers non JSON du projet ([`conception-documents.md`](conception-documents.md), section 9 ; vocabulaire dans [`metamodele.md`](metamodele.md), « Ressources »). Code : `src/ressources.js` (sortes, emplacements, reconnaissance du format par les octets de tête, `controlerRessource`, extraction), `src/validateur-ressources.js` (`verifierFichierDEssai`, appelé par la vérification des lignes de données ; `verifierRessources`, appelé après les cycles d'appels) ; la table des ressources est lue par `src/projet.js` (`projet.ressources`, chemin relatif à la racine du projet). Tests : `tests/ressources.test.js`, sur une copie de gestion-salles (attribut `photo`, de type `image`, de `Salle`).

| Code | Fichier | Vérification |
|---|---|---|
| `ressource-invalide` | la ressource (chemin relatif à la racine du projet) | À un emplacement fermé (`modules/<m>/templates/`, `assets/`, `assets/polices/`, `modules/<m>/data/files/`, `modules/<m>/imports/`), le fichier est d'un format admis pour sa sorte, reconnu par ses octets de tête et répondu par son extension ; il ne dépasse pas la taille de sa sorte ; ce n'est pas un SVG ; une ressource rangée par module l'est sous un module local déclaré par `app.json` ; un PDF ne contient ni JavaScript ni actions (clés `/JavaScript`, `/JS`, `/OpenAction`, `/AA`, `/Launch`, `/SubmitForm`, `/ImportData`, `/GoToR`, `/GoToE`, `/RichMedia`, et tout dictionnaire d'action `/S /<type>` des types de la norme, `URI`, `GoTo` et `Named` compris), noms lus après décodage de leurs échappements `#xx`, hors du contenu des flux mais dans les chaînes, les commentaires et les flux d'objets (`/Type /ObjStm`) décompressés ; un flux d'objets codé autrement que par `/FlateDecode` seul, ou un flux qui contient un en-tête d'objet (`12 0 obj`), rend le PDF illisible ; un gabarit n'est ni chiffré ni XFA ; un CSV est reconnu comme un texte UTF-8 sans caractère nul ou, à défaut, comme un texte windows-1252 sans octet que ce jeu ne définit pas ni caractère de contrôle autre que tabulation et fins de ligne ; un fichier d'import d'essai (`modules/<m>/imports/`) compte au plus 2 000 lignes non vides (par feuille d'un classeur), et un classeur xlsx s'ouvre (archive lisible, classeur présent, 100 Mio décompressés au plus ; [`metamodele.md`](metamodele.md), « Reprise de données ») ; un fichier vide est refusé |
| `ressource-orpheline` ⚠ | la ressource | Une ressource que rien ne cite. Un gabarit est cité par le `template` d'un document (étape 4, « Documents » ci-dessous), un logo par `designSystem.logo` et une police par `designSystem.font` de `app.json` (« Système de design » ci-dessous) ; un fichier d'import d'essai par le `file` d'une étape `import` d'un scénario (« Reprises de données » ci-dessous). Le message dit qui la citerait (« aucun document ne le cite (documents.json) ») |
| `ressource-introuvable` | data/*.json, trial.json (`…/rows/<i>/<attribut>/resource`) ; app.json (`/designSystem/logo`, `/designSystem/font`) ; scenarios.json (`…/steps/<j>/file`) | Le fichier d'essai cité existe à son emplacement ; le logo et la police du système de design aussi (« le logo « assets/logo.png » n'existe pas … ») |
| `valeur-invalide` (existant) | data/*.json, trial.json, scenarios.json | La valeur d'un attribut `file` ou `image` dans un jeu d'essai est `{ "resource": chemin }` et rien d'autre ; le chemin mène sous `data/files/` d'un module local (relatif au module dans `data/*.json`, depuis la racine du projet dans `trial.json`), sous un nom visible (pas de point en tête) ; le fichier répond à `accept` et à `maxSize` de l'attribut ; une `image` n'accepte pas de PDF ; les données de référence (`seed`), les données d'un module du catalogue et la situation de départ d'un scénario (`given`) ne citent pas de fichier d'essai |

L'inventaire d'un gabarit (`inventaireDe` de `src/documents.js`, étape 4) entre dans `ressource-invalide` : champ sans nom, noms en double, JavaScript ou actions vus par la bibliothèque PDF (énumération des objets, qui double la lecture des octets ; tests dans `tests/ressources.test.js`). Un champ d'une sorte que le remplissage n'écrit pas (signature numérique) reste admis : libre, il garde ce que le gabarit porte (`champ-de-gabarit-libre`) ; lié, il est refusé (`source-incompatible`). Un champ sans sorte (`/FT` absent) n'est pas vu par la bibliothèque : il n'entre pas dans l'inventaire.

### Système de design

Jetons du thème ([`metamodele.md`](metamodele.md), « Système de design » ; [`conception-documents.md`](conception-documents.md), décision 10). Code : `verifierSystemeDeDesign` (`src/validateur-ressources.js`), appelé avant le contrôle des ressources, qui compte le logo et la police comme cités. Le schéma (`app.schema.json`) refuse déjà une URL et un chemin hors de `assets/` (logo) ou de `assets/polices/` (police).

| Code | Fichier | Vérification |
|---|---|---|
| `ressource-introuvable` | app.json (`/designSystem/logo`, `/designSystem/font`) | Le fichier cité existe dans le projet |
| `police-non-embarquable` | app.json (`/designSystem/font`) | Seulement si un module local déclare des documents : la police s'embarque dans un PDF par les deux moteurs. Refusées : une police à contours CFF (OTF `OTTO`), que PDFBox, la bibliothèque de `spring-react`, ne sait pas embarquer ; une police dont la licence inscrite (champ `fsType` de la table OS/2, lu par `interditDEmbarquer` de `src/ressources.js`) interdit l'embarquement, bit `0x0002` « Restricted License » ou `0x0200` « Bitmap embedding only », que PDFBox refuse aussi (le bit `0x0100`, sous-ensemble interdit, est admis : les deux moteurs l'embarquent alors entière) ; une police que la bibliothèque PDF de la référence ne sait pas lire ; une police à laquelle manque un caractère du jeu fermé du français (`CARACTERES_DU_FRANCAIS` de `src/documents.js` : ASCII imprimable, lettres accentuées minuscules et majuscules, ç, œ, æ, ’, « », €, espace insécable et espace fine insécable, mention « Document non définitif » comprise), essayée par embarquement dans un document vide (`essaiDePolice` de `src/pdf/pdf.js`). Le message nomme la police, la cause et, pour les caractères, les douze premiers qui manquent. Une valeur qui porte un caractère hors de ce jeu que la police ne dessine pas échoue au rendu, dans les deux moteurs, avec le même message (vecteurs « rendus » de `tests/vecteurs/documents.json`). Une police illisible ou trop grande est déjà `ressource-invalide` sur la ressource |

### Documents

Documents d'un enregistrement ([`conception-documents.md`](conception-documents.md), décisions 6 à 9 et section 6 ; vocabulaire dans [`metamodele.md`](metamodele.md), « Documents d'un enregistrement »). Code : `src/validateur-documents.js` (`verifierDocuments`, appelé pour chaque module local après ses éléments typés, ce qui lui donne les actions `produce` relevées par le contexte du type `workflow` ; `verifierDocumentsApresModules`, appelé après le cloisonnement) et `src/validateur-execution.js` (constat `document`, spécimen cité par une étape). L'inventaire du gabarit est celui de `src/documents.js` (`inventaireDe`, mis en cache par empreinte) : un gabarit illisible ou refusé par `ressource-invalide` ne produit aucune anomalie de champ en cascade. Tests par mutation de `epreuve-documents` : `tests/validateur-documents.test.js`.

| Code | Fichier | Vérification |
|---|---|---|
| `reference-inconnue` (existant) | documents.json, roles.json, workflow.json, scenarios.json | L'entité du document est du module ; chaque segment d'un chemin `value` est un membre, et toute relation du chemin, la dernière comprise, est une relation vers-un (une relation vers plusieurs au bout du chemin joindrait le libellé de cibles que la fiche ne montre pas à tous) ; un code d'`options` est un code de l'énumération ; `step` désigne un circuit d'un cycle de vie de l'entité et une étape **nommée** de ce circuit ; `transition` est une transition de l'entité ; `specimens` désigne une entité et un attribut du module ; la rubrique `documents` d'un rôle et l'action `produce` citent un document du module, sur l'entité du workflow ; le constat `document` d'un scénario cite un document de l'entité observée et ses champs liés ou laissés vides |
| `ressource-introuvable` (existant) | documents.json (`/documents/<nom>/template`) | Le gabarit existe sous `modules/<m>/templates/` |
| `champ-de-gabarit-inconnu` | documents.json (`fields/<champ>`, `blank/<i>`) | Le champ lié ou déclaré vide existe dans l'inventaire du gabarit ; le message liste les champs du gabarit |
| `champ-de-gabarit-double` | documents.json (`blank/<i>`, `rows/<préfixe>/fields/<colonne>`) | Un champ n'est pas à la fois lié et déclaré vide, ni rempli par une rangée et par `fields` ou `blank` |
| `composition-non-bornee` | documents.json (`rows/<préfixe>/count`) | La composition montrée par des lignes répétées a un `maxItems`, et il ne dépasse pas le nombre de rangées |
| `champ-de-gabarit-libre` ⚠ | documents.json (`/documents/<nom>`) | Un champ du gabarit ni lié ni déclaré vide : il restera tel que le gabarit le porte |
| `remplacement-non-mentionne` ⚠ | documents.json (`fields/<champ>`) | Un document qui montre le nom ou la signature de qui a décidé une étape (ou franchi la transition) d'un circuit à remplaçant (`delegation`) montre aussi la personne remplacée (`show: "onBehalfOf"`) ; un avertissement par étape ou transition ([`conception-remplacements.md`](conception-remplacements.md)) |
| `source-incompatible` | documents.json (`fields/<champ>`) | La sorte du champ convient à la source : texte pour un `value` ordinaire, `status`, `verification`, `by`, `onBehalfOf`, `at` et `outcome` ; texte ou case à cocher pour un booléen ; texte, boutons radio, liste déroulante ou liste pour une énumération (et alors chaque code, ou son `options`, est une option du gabarit) ; bouton pour une image et pour `show: "signature"` ; jamais un champ de signature numérique |
| `registre-de-specimens-invalide` | domain.json (`renderOnly`), documents.json (`specimens`, `show`) | `renderOnly` porte sur une relation `holder` vers-un de l'entité des utilisateurs (`oneToOne`, ou `manyToOne` couverte par une contrainte unique sur cette seule relation) ; `specimens` désigne un attribut `image` `renderOnly` ; un emplacement de signature demande un registre au document |
| `etape-ambigue` (existant) | workflow.json (`/approvals/<circuit>`) | Une étape citée par un document est nommée : un circuit cité que plusieurs cycles de vie de l'entité déclarent est donc déjà refusé sur le cycle de vie ; la citation d'une étape d'un circuit ambigu n'est pas signalée de nouveau sur documents.json |
| `document-attache-invalide` | workflow.json (`produce/attachTo`) | L'attribut qui reçoit le document figé est un `file` en lecture seule (`readOnly`) de l'entité du workflow ; s'il déclare `accept`, la liste comprend `application/pdf` ; il ne déclare pas `maxSize` : le PDF produit est attaché sans passer par le dépôt, seul à contrôler `accept` et `maxSize`, et sa taille n'est pas bornée par le modèle |
| `document-chemin-cloisonne` | documents.json (`fields/<champ>/value`) | Un document produit (`produce`), lu ensuite par d'autres que son producteur, ne traverse pas une relation vers une entité cloisonnée ; la valeur se recopie sur l'enregistrement par un `set` de la transition (à la demande, le suffixe que le demandeur ne voit pas est rendu vide) |
| `document-revele-membre` ⚠ | documents.json (`fields/<champ>/value`) | Un rôle qui peut obtenir le document (rubrique `documents`, ou lecture de l'attribut `attachTo`) lit chaque membre que le document affiche : sur l'entité du document, il n'y est pas à `none` ; au-delà d'une relation, comme dans la fiche, un des rôles tenus avec lui (mêmes rôles applicatifs, ceux du module de l'entité atteinte pour une entité d'un autre module) lit le membre, et sans aucun droit sur l'entité atteinte seuls une relation et l'attribut d'affichage se lisent |
| `specimen-lu-hors-rendu` | domain.json, roles.json, rules.json, events.json, notifications.json, subscriptions.json, écran, élément typé (workflow.json…), scenarios.json (`with`) | Un spécimen (`renderOnly`) n'est cité que par sa déclaration de droits, le registre d'un document, les données d'essai, le besoin, les constats lus par l'observation et, depuis l'amendement de la décision 8 (15 décembre 2026, retenu par délégation, à revoir par Ismaël), le seul `field` lié à l'attribut (`bind`) d'un écran `form` de l'entité du registre, du même module, pour le dépôt (le client n'en montre ni aperçu ni lien) ; une colonne, un autre écran ou un chemin restent refusés ; l'index « où est utilisé » (`src/utilisations.js`), qui lit tous les fichiers JSON du projet chargé, éléments typés compris, trouve les autres citations : attribut calculé, `default`, règle, filtre de droits, charge utile d'un événement, modèle de notification, réaction, `when` et `bind` d'un composant d'écran, `set`, garde `when` et `emit` d'une transition. Tests : un cas par canal dans `tests/validateur-documents.test.js` |
| `capacite-non-activee` (existant, « Capacités ») | premier usage (`documents.json`, `renderOnly`, `produce`) | La capacité `documents` (au besoin) est activée (`activations.documents: true`) ; elle requiert `files` |
| `persona-inconnu` (existant) | scenarios.json (constat `document`, `fields/<champ>`) | Un `{ persona }` ou `{ by: { persona } }` cite un persona du jeu d'essai |
| `valeur-invalide` (existant) | scenarios.json (constat `document`) | `{ "resolves": true }` ne vaut que pour un champ de source `verification` |

Les lignes répétées (`rows`) passent les mêmes contrôles que `fields`, sous `rows/<préfixe>/fields/<colonne>` : une anomalie par colonne, jamais une par rangée. `relation` désigne une composition (`reference-inconnue` sinon) et les chemins partent de la ligne. Une ligne d'un jeu d'essai dont la liste dépasse son `maxItems` est refusée (`valeur-invalide`).


**Approbations du rendu** (`signoffs.json` à la racine du projet, [`conception-documents.md`](conception-documents.md), décision 9 ; `verifierApprobations` de `src/validateur-documents.js`) :

| Code | Fichier | Vérification |
|---|---|---|
| `reference-inconnue` (existant) | signoffs.json (`/documents/<module:nom>`, `…/record`) | Le document approuvé est déclaré par son module ; l'enregistrement est nommé par une étape `create` du scénario, sur l'entité du document |
| `scenario-inconnu` | signoffs.json (`…/scenario`) | Le scénario existe (`module:identifiant`) |
| `scenario-tenu-a-l-ecart` | signoffs.json (`…/scenario`) | Le scénario n'est pas tenu à l'écart : un rendu s'approuve sur un scénario que l'analyste peut voir |
| `persona-inconnu` (existant) | signoffs.json (`…/persona`) | Le persona est dans le jeu d'essai |

Que l'approbation porte encore sur la version courante (empreintes) et sur le même rendu (rejeu du scénario) n'est pas une anomalie : le bon de livraison le recalcule et en fait une réserve ([`fabrication.md`](fabrication.md), « Documents »). Tests : `tests/validateur-documents.test.js` (mutations de `signoffs.json`).

### Références séquentielles

Propriété `sequence` d'un attribut et action `assign` d'une transition ([`conception-documents.md`](conception-documents.md), section 5 ; vocabulaire dans [`metamodele.md`](metamodele.md), « Références séquentielles »). Code : `src/validateur-numerotation.js` (`verifierNumerotation`, appelé pour chaque module local après ses éléments typés ; `noterAttribution`, appelé par le validateur du type `workflow` de `business-lifecycle` 2.5.0 par `ctx.verifierAttribution`, relève les actions `assign`). L'analyse du format est celle des moteurs (`analyserFormat` de `src/numerotation.js`). Tests par mutation de `epreuve-documents` : `tests/validateur-numerotation.test.js`. `assign` n'existe qu'à partir de `business-lifecycle` 2.5.0 : un projet qui s'en sert déclare `^2.5`.

| Code | Fichier | Vérification |
|---|---|---|
| `format-de-sequence-invalide` | domain.json (`…/sequence/format`) | Le compteur `{n}` ou `{n:k}` figure une fois exactement, `k` de 1 à 12 ; `{year}` et `{month}` au plus une fois, sans largeur ; `{month}` demande `{year}` ; aucune autre accolade ; le message dit le problème |
| `sequence-incompatible` | domain.json (`…/sequence`), roles.json (`…/attributes/<attribut>`), workflow.json (`…/requires/<i>`, `…/onComplete/<i>/set/field`), subscriptions.json (`/subscriptions/<i>/reaction/create/set/<attribut>`) | Un attribut numéroté n'est ni la clé métier (une seule raison : la clé est obligatoire d'office), ni obligatoire, ni doté d'un `default`, ni calculé, ni contraint par un `pattern` (le moteur seul écrit la valeur, au format) ou un `maxLength` (le compteur n'est jamais tronqué : « {n:4} » déborde à 10 000, et le numéro attribué serait refusé à chaque transition) ; aucun rôle ne lui donne un droit `write` explicite ; aucune transition ne l'exige (`requires`) ni ne l'écrit (`set`) ; aucune réaction d'abonnement ne le pose (`reaction.create.set`) : seul le moteur l'attribue, et le moteur refuse de toute façon une écriture interne de l'attribut |
| `attribution-invalide` | workflow.json (`…/onComplete/<i>/assign`) | L'attribut cité par `assign` porte une `sequence` (une relation ou un attribut ordinaire sont refusés) |
| `attribution-apres-production` (avertissement) | workflow.json (`…/onComplete/<j>/assign`) | Dans une même transition, aucune action `produce` dont le document lit l'attribut (champ `value` égal à l'attribut ou qui commence par lui) ne précède l'action `assign` : le document figé ne porterait pas sa référence (décision 7). `attribuerReference` place `assign` en tête ; une saisie ou une proposition qui réordonne les actions est ainsi signalée |
| `reference-inconnue` (existant) | workflow.json (`…/onComplete/<i>/assign`) | L'attribut cité est un membre de l'entité du workflow |
| `capacite-non-activee` (existant, « Capacités ») | premier usage (`sequence`, `assign`) | La capacité `sequences` (par défaut) n'est pas désactivée (`activations.sequences: false`) |

### Reprises de données

`imports.json` et rubrique `imports` de `roles.json` ([`conception-reprise.md`](conception-reprise.md), sections 0 et 5 ; vocabulaire dans [`metamodele.md`](metamodele.md), « Reprise de données »). Code : `src/validateur-reprises.js` (`verifierReprises`, appelé pour chaque module local après ses documents ; `verifierEtapesDeReprise`, appelé avec les scénarios). Première version en CSV seul : le schéma refuse `format: "xlsx"` et `lines` (compositions) avec un message qui le dit. Tests par mutation de `epreuve-reprise` : `tests/validateur-reprises.test.js`.

| Code | Fichier | Vérification |
|---|---|---|
| `reprise-entite-inconnue` | imports.json (`…/entity`) | L'entité est du module, ou d'une dépendance déclarée qui l'exporte |
| `reprise-entite-en-lecture` | imports.json (`…/entity`) | L'entité d'une dépendance est exportée en `write` (premier effet du niveau d'un export) |
| `reprise-membre-inconnu` | imports.json (`…/columns/<en-tête>/member`, `…/constants/<membre>`) | Le membre est un attribut ou une relation de l'entité ; ni calculé, ni `file` ou `image`, ni relation inverse (`oneToMany`) ; une relation mène à une entité qui a une clé métier |
| `reprise-colonne-en-double` | imports.json | Un membre n'est rempli que par une colonne ou une constante |
| `reprise-format` | imports.json | Les options de conversion conviennent au type du membre (`dateFormat`, `decimal`, `thousands`, `true`, `false`, `values`, `split`) ; séparateurs distincts entre eux et du séparateur des cellules ; un texte ne vaut pas à la fois vrai et faux ; un code de `values` ou d'une constante est un code de l'énumération ; une constante de relation mène vers un seul enregistrement |
| `reprise-sans-identite` | imports.json (`…`, `…/match`) | L'entité a une clé métier ou `match` cite un attribut unique ou exactement les champs d'une contrainte unique ; chaque membre de l'identité est repris |
| `reprise-obligatoire-absent` | imports.json (`…/columns`) | Un membre obligatoire sans défaut est repris |
| `reprise-etats` | imports.json (`…/states`) | Un membre d'état repris déclare ses états admis ; `states` ne cite que des membres d'état repris et des états de leur cycle |
| `reprise-etat-d-attente` | imports.json (`…/states/<membre>/<i>`) | Un état qui attend une approbation demande `openCircuits` |
| `reprise-auteur` | imports.json (`…/openCircuits/author`) | L'auteur est une relation reprise vers l'entité des utilisateurs |
| `reprise-exemption` | imports.json (`…/exempt`) | `notInPast` cite un attribut repris qui le porte ; `rules` cite des règles `validation` de l'entité ; aucune exemption sur l'entité d'un module fournisseur |
| `reprise-sans-structure` | imports.json | Sur une entité cloisonnée, le premier membre du chemin de cloisonnement est repris (la structure n'est jamais prise de l'opérateur) |
| `reprise-correction` | imports.json (`…/correctClosed`) | `correctClosed` demande `onExisting: "update"` |
| `reprise-option-sans-effet` ⚠ | imports.json (`…/unscoped`) | `unscoped` sur une entité non cloisonnée |
| `reprise-membre-masque` | imports.json | Le rôle qui écrit l'entité lit et écrit chaque membre repris |
| `reprise-sans-droit` ⚠ | imports.json (`/imports/<nom>`) | Un rôle du module de l'entité, sans `for`, de portée `all` et sans `filter`, a `write` sur elle : sinon personne ne pourra appliquer la reprise |
| `reprise-inconnue` | roles.json (`…/imports/<i>`) ; scenarios.json (`…/steps/<j>/import`) | La rubrique `imports` d'un rôle cite une reprise du module ; une étape `import` cite une reprise d'un module local |
| `reprise-role-restreint` | roles.json (`/roles/<rôle>`, `…/imports/<i>`) | Le rôle qui lance une reprise n'a pas de `for`, a la portée `all` (ou aucune) et ne filtre pas l'entité visée |
| `ressource-introuvable` (existant) | scenarios.json (`…/steps/<j>/file`) | Le fichier d'import d'essai existe sous `modules/<m>/imports/`, `<m>` étant le module de la reprise |
| `capacite-non-activee` (existant, « Capacités ») | premier usage (`imports.json`) | La capacité `import` (au besoin) est activée |

### Organisation

Bloc `organization` de `module.json` ([`conception-cloisonnement.md`](conception-cloisonnement.md), décision 4 et section 9 ; vocabulaire dans [`metamodele.md`](metamodele.md), « Organisation »). Code : `src/validateur-organisation.js` (`verifierOrganisation`, appelé après les modules). Une seule anomalie par bloc : la première de l'ordre références, exports, forme. Tests par mutation de gestion-salles avec le catalogue d'exemple (`rh-socle` 1.5.0 porte le bloc) : `tests/validateur-organisation.test.js`.

| Code | Fichier | Vérification |
|---|---|---|
| `reference-inconnue` (existant) | module.json (`/organization/entity`, `/parent`, `/level`, `/members/entity`, `/members/structure`) | Chaque nom désigne un élément du module : entité des structures, relation `parent` de cette entité, attribut de niveau, entité des personnes, relation de rattachement |
| `entite-non-exportee` (existant) | module.json (`/organization/entity`, `/organization/members/entity`) | L'entité des structures et celle des personnes sont exportées (`exports.entities`) |
| `element-non-exporte` (existant) | module.json (`/organization/level`) | L'énumération des niveaux est exportée (`exports.enums`) |
| `organisation-incoherente` | module.json (`/organization`, `/organization/…`) ; app.json (`/modules/catalog/<i>`, `/auth/user/entity`) | Le bloc est dans un module du catalogue (sinon sur le module local, `/organization`) ; l'entité des structures a une clé (`key`) de texte ; `parent` est une relation vers-un **facultative** de l'entité vers elle-même (une racine n'a pas de parent ; la cible peut s'écrire qualifiée du nom du module) ; le niveau est un attribut `enum` ; le rattachement est une relation vers-un des personnes vers l'entité des structures ; un seul module du projet porte une organisation (le second est signalé sur sa déclaration dans `app.json`, sans examen de son bloc) ; l'entité des personnes est celle d'`auth.user` quand le manifeste en déclare une connue (sinon `app.json` `/auth/user/entity` ; une entité d'`auth.user` inconnue est déjà signalée ailleurs) |

**Rôles réservés à une structure** (`for`, étape 2 du chantier, décisions 5, 8 et 11). Code : `verifierRolesReserves` (`src/validateur-organisation.js`), appelé après le contrôle des capacités. Sur un même lieu (`/roles/<rôle>/for` du `roles.json` du module), seul le premier code de la cascade sort : `capacite-non-activee`, `cloisonnement-sans-organisation`, `dependance-non-declaree`, puis les autres. Sans l'activation `organization`, `verifierRolesReserves` ne dit rien : la seule anomalie est `capacite-non-activee`, émise une fois sur le premier usage et qui cite tous les autres ; un second rôle réservé ne reçoit pas pour autant `cloisonnement-sans-organisation` (une cause, un code). Tests : `tests/validateur-roles-reserves.test.js` (mutations du projet d'essai `tests/projets/roles-reserves.js`, gestion-salles avec un gestionnaire réservé au service logistique).

| Code | Fichier | Vérification |
|---|---|---|
| `capacite-non-activee` (existant, « Capacités ») | roles.json (`/roles/<rôle>/for`) | La capacité du noyau `organization` (au besoin) est activée (`activations.organization: true`) ; `for` est son usage |
| `cloisonnement-sans-organisation` | roles.json (`/roles/<rôle>/for`) | Un module du catalogue du projet déclare l'organisation (bloc `organization`) |
| `dependance-non-declaree` (existant) | roles.json (`/roles/<rôle>/for`) | Le module du rôle déclare une dépendance vers le module qui porte l'organisation (sauf s'il la porte) |
| `organisation-incoherente` (existant) | roles.json (`/roles/<rôle>/for`, une fois par projet, `for`, `dataScope` et `scope` confondus) | Le projet déclare `auth.user` : sans lui, rien ne relie une session à une personne, et le rôle ne vaudrait pour personne |
| `organisation-ecrite-par-role-restreint` | roles.json (`/roles/<rôle>/for`) | Un rôle réservé n'écrit pas l'organisation : ni l'entité des structures (`write` avec création, modification ou suppression), ni le rattachement des personnes (`write` sur la relation de rattachement, ou suppression d'une fiche) ; même règle pour une portée autre que `all` (ci-dessous) |
| `structure-inconnue` | roles.json (`/roles/<rôle>/for/structure`) | Avec un jeu d'essai (`trial.json`) et des données complètes, la clé désigne une ligne de l'entité des structures (jeux de données des modules ou `data` de `trial.json`, clé comparée sous sa forme canonique) ; en production, le socle le redira au démarrage |
| `condition-sans-descendants` ⚠ | roles.json (`/roles/<rôle>/for`) | Avec un jeu d'essai et des données complètes, une structure connue qui a des structures filles (relation `parent` par clé ou par `{ ref }`) et un `for` sans `includeDescendants` : par défaut (`false`), le rôle ne vaut que pour les personnes rattachées à la structure même ; l'avertissement demande d'écrire `true` ou `false` (le défaut reste à confirmer, note « Relecture de l'étape 3 » de la conception) |

**Cloisonnement des données** (`dataScope` et `scope`, étape 4 du chantier, décisions 4, 5, 6, 7 et 9). Code : `verifierCloisonnement` (`src/validateur-organisation.js`), appelé après `verifierRolesReserves` ; `entitesCloisonnees` y rend les entités cloisonnées, enfants de composition compris. Il ne joue que si la capacité `organization` est activée et que le projet porte un `dataScope` ou un `scope`. Le segment inconnu d'un chemin est signalé par le contrôle du domaine (`validateur.js`, qui suit les relations) ; sur un même lieu, seul le premier code de la cascade sort : `reference-inconnue`, `capacite-non-activee`, `cloisonnement-sans-organisation`, `dependance-non-declaree`, puis les autres. Tests : `tests/validateur-cloisonnement.test.js` (mutations du projet d'épreuve `examples/epreuve-cloisonnement`, une incohérence par mutation).

| Code | Fichier | Vérification |
|---|---|---|
| `reference-inconnue` (existant) | domain.json (`/entities/<E>/behaviors/dataScope`) | Chaque segment du chemin est un membre de l'entité atteinte (le premier, de l'entité cloisonnée ; les suivants, de la cible de la relation précédente) |
| `capacite-non-activee` (existant, « Capacités ») | premier usage (`dataScope`, `scope` ou `for`) | La capacité `organization` est activée |
| `cloisonnement-sans-organisation` | domain.json (`…/behaviors/dataScope`) ; roles.json (`/roles/<rôle>/scope`) | Un module du catalogue du projet déclare l'organisation |
| `dependance-non-declaree` (existant) | domain.json (`…/behaviors/dataScope`) ; roles.json (`/roles/<rôle>/scope`) | Le module déclare une dépendance vers le module qui porte l'organisation (sauf s'il la porte) |
| `organisation-incoherente` (existant) | une fois par projet, `for`, `dataScope` et `scope` confondus (sur le premier usage rencontré) | Le projet déclare `auth.user` |
| `cloisonnement-chemin-invalide` | domain.json (`…/behaviors/dataScope`) | Le chemin n'est fait que de relations vers-un (`manyToOne`), et aboutit à l'entité des structures de l'organisation |
| `composant-sans-inverse` | domain.json (`/entities/<E>/relations/<composition>`) | Une composition d'une entité cloisonnée déclare son `inverse` : l'enfant est cloisonné d'office par lui |
| `portee-non-declaree` | roles.json (`/roles/<rôle>`) | Un rôle qui touche une entité cloisonnée porte `scope` : il la lit ou l'écrit, écrit une relation vers elle, ou il est désigné (approbateur ou escalade d'un circuit, destinataire `{ role }` d'un `notify` de transition ou d'abonnement, rôle d'un `roleMembers` appelé par l'une de ces désignations) dans un circuit ou une réaction qui la touche ; le message nomme la raison |
| `niveau-inconnu` | roles.json (`/roles/<rôle>/scope/level`) | Le niveau d'un `{ level }` est un code de l'énumération des niveaux de l'organisation |
| `organisation-ecrite-par-role-restreint` | roles.json (`/roles/<rôle>/scope`) | Un rôle qui écrit l'organisation n'a pas d'autre portée que `all` |
| `chemin-traverse-cloisonnement` | écran (`…/search/<i>`) | Un chemin de recherche d'un composant d'écran ne traverse pas une relation vers une entité cloisonnée (la relation elle-même, son libellé, reste permise) |

**Relevé.** Une portée sans effet (section 9 de la conception) est une entrée du relevé, pas une anomalie : `releve.porteesSansEffet` liste `{ role, scope, fichier, chemin }` (rôle qualifié, lieu `/roles/<rôle>/scope`) pour chaque rôle à `scope` qui ne lit, n'écrit (relation écrite comprise) ni n'est désigné (approbateur, escalade, destinataire, `roleMembers`) sur aucune entité cloisonnée, mêmes raisons que `portee-non-declaree` ; un projet sans entité cloisonnée y met toutes ses portées. `formaterReleve` l'affiche en « Information », en rappelant que la portée demande quand même la capacité d'exécution `dataScope/1`. Sans portée sans effet, la clé est absente. Test : `tests/validateur-cloisonnement.test.js`.

**Jeu d'essai du cloisonnement** (étape 6 du chantier, décision 12, section 10). Code : `verifierEssaiDuCloisonnement` (`src/validateur-essai-cloisonnement.js`), appelé par `verifierProjet` en dernier, sur un projet **sans autre erreur** et dont les données sont complètes : le projet est résolu, et le jeu d'essai se lit avec les aides de la chaîne (`src/fabrication/controles/rattachements.js` : organigramme du jeu d'essai, structure d'une ligne le long de `dataScope`, portée par les vecteurs de `src/portee.js`). Tests : `tests/validateur-cloisonnement.test.js` (mutations du jeu d'essai de l'épreuve) et `tests/validateur-roles-reserves.test.js`.

| Code | Fichier | Vérification |
|---|---|---|
| `jeu-essai-insuffisant` | roles.json (`/roles/<rôle>/scope`) | Pour un rôle de portée `structure`, `descendants` ou `{ level }` qui lit une entité cloisonnée par son propre chemin (un enfant de composition suit sa racine), parmi les personas pour qui le rôle vaut : deux personas dont les portées ne se recouvrent pas (deux structures sœurs), chacune avec au moins une ligne de chaque entité qu'il lit ; pour `structure` et `descendants`, une ligne d'une structure fille du rattachement d'un de ces personas ; pour `{ level }`, une ligne d'une cousine (même structure du niveau, hors du sous-arbre du rattachement d'un persona rattaché en dessous) |
| `jeu-essai-insuffisant` | roles.json (`/roles/<rôle>/for`) | Pour un rôle réservé qu'un persona tient : un persona pour qui il vaut (rattaché sous la structure) et un autre pour qui il ne vaut pas (rattaché au-dehors) |

## Blocs de l'exécution

`src/validateur-execution.js` vérifie les blocs qui rendent le modèle exécutable : identité des utilisateurs (`auth.user`), clés métier et valeurs par défaut du domaine, modèles de notification, jeux de données (`data/*.json`), jeu d'essai (`trial.json`), scénarios (`scenarios.json`) et complétude. Ses fonctions sont appelées par `verifierProjet`, dans la même passe que les vérifications ci-dessus. Les tests par mutation sont dans `tests/validateur-execution.test.js` (au moins une mutation par code).

| Code | Fichier | Vérification |
|---|---|---|
| `reference-inconnue` | app.json, domain.json, notifications.json, data/*.json, scenarios.json | Entité et attributs de `auth.user` ; clé métier `key` et champs d'une contrainte `unique` ; rôle de `hasRole` ; entité et `{{chemins}}` d'un modèle de notification (champs de la charge utile pour un modèle d'événement) ; entité et membres des lignes d'un jeu de données ; `covers`, membres de `given`, `with`, `expect.values` et `expect.hidden` d'un scénario ; champs de la charge utile d'une étape `emit` |
| `identifiant-non-unique` | app.json | L'attribut `auth.user.login` est obligatoire et unique |
| `utilisateur-non-defini` | partout | `currentUser` suppose une entité des utilisateurs (`auth.user`) |
| `cle-invalide` | domain.json | Une clé métier est un attribut `text`, `integer` ou `date`, obligatoire et unique ; le message propose `_ref` pour désigner autrement les lignes d'un jeu de données |
| `nom-reserve` | domain.json | Aucun attribut ne s'appelle `id` |
| `calcule-incoherent` | domain.json | Un attribut calculé n'est ni obligatoire, ni unique, ni doté d'une valeur par défaut |
| `defaut-invalide` | domain.json | Seule une relation vers un seul élément a une valeur par défaut |
| `unicite-invalide` | domain.json | Une contrainte `unique` ne porte pas sur une relation vers plusieurs éléments |
| `obligatoire-non-renseignable` ⚠ | domain.json | Un membre obligatoire en lecture seule a une valeur par défaut (sauf l'attribut d'état d'un workflow) |
| `notification-inconnue` | élément, subscriptions.json, scenarios.json | Le modèle cité est déclaré dans notifications.json (ou produit par le moteur : `approval-requested`…) |
| `notification-incompatible` | élément, subscriptions.json | Le modèle porte sur l'entité ou l'événement de l'appelant |
| `notification-inutilisee` ⚠ | notifications.json | Chaque modèle est cité par un workflow ou un abonnement |
| `courriel-sans-canal` | scenarios.json | Un constat `emailed` cite un modèle qui porte le canal `email` |
| `courriel-revele-membre` ⚠ | notifications.json | Un message au canal `email`, adressé à un rôle par une action `notify`, ne cite pas un membre que ce rôle ne lit pas (`none`, ou sans droit sur son entité). Sans objet quand `email.content` vaut `notice` (`src/validateur-courriels.js`) |
| `ecran-introuvable` | notifications.json, scenarios.json | L'écran d'un modèle ou d'une étape existe dans le module |
| `cle-en-double`, `nom-en-double` | data/*.json, scenarios.json | Clé métier unique par entité, comparée sous sa forme canonique (`src/cles.js` : `5` et `"5"` pour un entier) ; nom (`_ref`, `name`) unique parmi les instances connues |
| `valeur-invalide` | data/*.json, scenarios.json | Valeur conforme au type (énumération, nombre, entier, booléen, texte, format de date et d'heure ; une date est une date du calendrier, `2027-02-30` est refusée) ; relation renseignée par une clé, `{ "ref": nom }` ou une liste selon sa cardinalité, vers une instance de la bonne entité |
| `valeur-manquante` | data/*.json | Une ligne renseigne les membres obligatoires (hors valeur par défaut, attribut calculé et attribut d'état) |
| `instance-inconnue` | data/*.json, scenarios.json | La clé métier ou le nom désigne une instance des jeux de données, de `given` ou d'une étape `create` précédente |
| `cle-absente` | data/*.json, scenarios.json | Une instance désignée par sa clé appartient à une entité qui a une clé métier ; des données de référence (`seed`) portent sur une telle entité |
| `donnee-de-reference-incoherente` | data/*.json | Une donnée de référence ne cite pas une ligne du jeu d'essai |
| `role-applicatif-inconnu` | trial.json | Les rôles des personas sont des rôles applicatifs du manifeste |
| `persona-sans-utilisateur`, `login-en-double` | trial.json | Avec `auth.user`, chaque persona a un login distinct, présent dans les lignes de l'entité des utilisateurs |
| `role-sans-persona` ⚠ | trial.json | Chaque rôle applicatif est tenu par au moins un persona |
| `reference-inconnue`, `valeur-manquante`, `valeur-invalide`, `instance-inconnue`, `cle-en-double` | trial.json | Données propres (`data`) : entité d'un module du projet, lignes complètes et cohérentes, clés uniques avec les jeux de données des modules |
| `jeu-d-essai-absent` | scenarios.json | Des scénarios supposent un `trial.json` |
| `scenario-en-double` | scenarios.json | Identifiant de scénario unique dans le module |
| `persona-inconnu`, `persona-manquant` | scenarios.json | Chaque étape (hors `wait` et `emit`) dit quel persona agit ; personas de `as`, `awaiting`, `notified` et `by` d'un constat `history` connus |
| `cible-manquante` | scenarios.json | Une étape `transition` désigne son instance (`on`) |
| `transition-inconnue`, `reference-inconnue` | scenarios.json | Dans un constat `history` sur une entité du module : `transition` et `closedBy` (hors `deleted`) sont des transitions de l'entité observée ; `circuit` est l'identifiant d'un circuit d'un de ses workflows ; `step`, avec `circuit`, est le `name` d'une étape de ce circuit (une étape sans nom ne se cite que par `rank` ou `stepLabel`) ; `from` et `to` sont des codes de l'énumération de son attribut d'état ; `values` ne cite que ses membres, avec des valeurs valides |
| `historique-sans-cycle-de-vie` | scenarios.json | Un constat `history` porte sur une instance d'une entité du module qui a un cycle de vie (au moins un workflow) : sans lui, son historique serait toujours vide |
| `journal-non-suivi` | scenarios.json | Un constat `changes` porte sur une instance d'une entité suivie (`behaviors.history`, ou contenue dans une entité suivie) : sans cela, son journal serait toujours vide |
| `journal-sans-effet` ⚠ | roles.json (`entities/<Entité>/history`) | Le droit de lire le journal vise une entité suivie que le rôle lit : sur une autre, il n'ouvrirait rien |
| `composant-introuvable` | scenarios.json | L'écran et le composant d'une étape `aggregate` (forme écran) ou `calendar` existent, et le composant est agrégé (`measure`), ou un calendrier |
| `etape-inconnue` | scenarios.json | Une étape `validate` désigne un écran `wizard` et un numéro d'étape de 1 à N ; une période `calendar` ne finit pas avant de commencer |
| `a-implementer-sans-scenario` ⚠ | domain.json, roles.json, rules.json, subscriptions.json | Chaque partie à implémenter d'un module local est citée par le `covers` d'un scénario (quand le module a des scénarios) |
| `role-inatteignable` ⚠ | roles.json | Chaque rôle d'un module local est inclus dans un rôle applicatif |
| `reference-inconnue` | requirements.json | Chaque élément de `realizedBy` existe dans son module (module du projet, élément de la bonne catégorie) |
| `scenario-inconnu` | requirements.json | Chaque scénario de `verifiedBy` existe dans son module |
| `id-en-double`, `exigence-inconnue` | requirements.json | Numéros d'exigence et d'hypothèse uniques ; une hypothèse ne cite que des exigences du fichier |
| `exigence-sans-scenario` ⚠, `exigence-non-realisee` ⚠ | requirements.json | Chaque exigence est vérifiée par au moins un scénario et réalisée par au moins un élément |
| `hypothese-rejetee-en-oeuvre` ⚠ | requirements.json | Une hypothèse rejetée n'est plus reliée au modèle ni à des scénarios (`realizedBy`, `verifiedBy`) |

Corrections apportées le 5 décembre 2026 en écrivant ces tests :

- **Attribut d'état d'un workflow** : l'exemption prévue pour `obligatoire-non-renseignable` et `valeur-manquante` ne s'appliquait jamais (la table « entité → attribut d'état » n'était remplie nulle part). Elle est désormais calculée depuis les éléments typés qui déclarent `entity` et `stateField` (`champsEtat`), sans que le noyau connaisse le type `workflow`.
- **Entité des utilisateurs inconnue** : une entité ou un attribut `login` introuvable produisait, en plus de l'erreur sur `app.json`, une erreur `persona-sans-utilisateur` par persona. Les logins ne sont plus vérifiés dans ce cas (sans catalogue, ils le restent en partie, comme avant).
- **Modèle de notification sur une entité inconnue** : en plus de l'erreur sur `notifications.json`, chaque workflow ou abonnement qui citait le modèle recevait une erreur `notification-incompatible`. La compatibilité n'est plus vérifiée dans ce cas.

## Bibliothèque d'opérateurs

`src/operateurs.js` déclare les opérateurs de la plateforme, chacun avec sa définition, son arité et une implémentation de référence testée :

| Opérateur | Arité | Résultat |
|---|---|---|
| `hoursBetween` | 2 | Nombre d'heures, décimal, entre deux date-heures |
| `daysBetween` | 2 | Nombre de jours calendaires entre deux dates (heures ignorées) |
| `today` | 0 | Date du jour `AAAA-MM-JJ` |
| `now` | 0 | Date-heure courante ISO 8601 |
| `rule` | 1 ou 2 | Appel d'une règle nommée : `{ "rule": "capaciteMax" }` ou `{ "rule": ["nom", { paramètres }] }` |
| `setting` | 1 | Valeur courante d'un paramètre applicatif : `{ "setting": "seuilValidationDrh" }` ou `{ "setting": "conges:seuilValidationDrh" }` ; le nom est écrit en clair (`OPERATEUR_PARAMETRE`, opérateur spécial à côté de `rule`, signalé `parametre` par `parcourirExpression`) |
| `workingDays` | 2 ou 3 | Jours ouvrés entre deux dates comprises, moins une liste de jours fériés |
| `startOf`, `endOf`, `datePart` | 2 | Premier jour, dernier jour, année ou mois d'une date ; l'unité est `"year"` ou `"month"` |
| `unique` | 1 | Vrai si la liste n'a pas de doublon |
| `normalize` | 1 | Texte sans majuscules, accents ni espaces en trop |
| `measure` | 2 ou 3 | Nombre, somme, extrême ou liste pris dans les enregistrements d'un objet |
| `self` | 1 | Membre de l'enregistrement jugé, dans la condition d'une mesure |

`measure` et `self` sont vérifiés par `src/validateur-mesures.js` : l'objet et le champ existent (`reference-inconnue`), le champ se mesure ainsi (`mesure-invalide` : la somme d'un texte, un chemin vers plusieurs enregistrements), aucun attribut calculé n'a besoin de lui-même à travers une mesure (`cycle-de-mesures`). Une unité inconnue est un `mot-invalide`. Un `self` hors d'une mesure, une mesure dans une mesure ou dans un filtre sont refusés. Dans la condition d'une mesure, `var` est contrôlé contre l'objet mesuré, `self` contre celui de la règle.

Une variable qui traverse des relations (`salle.capacite`) est vérifiée à chaque étape, comme un `bind` d'écran. Dans les opérateurs de liste (`map`, `filter`, `all`, `some`, `none`, `reduce`), `var` désigne l'élément courant : ces variables ne sont pas contrôlées contre l'entité.

## Pas encore vérifié

- sources des règles (simple libellé `source`, sans schéma) ;
- les filtres `currentUser` et `sameStructureAs` ne vérifient pas que le champ désigne bien un agent ;
- `requirements.json` (besoin et traçabilité) est vérifié par `src/validateur-besoin.js`, après les modules ; tests par mutation de `examples/conges` dans `tests/besoin.test.js`.
- `provenance.json` et les fichiers des parties à implémenter n'ont pas de schéma : la chaîne de fabrication les lit (voir [`fabrication.md`](fabrication.md)), le validateur ne les contrôle pas.
- primitives : `option-sans-effet` n'existe pas (il ajouterait un avertissement aux exemples de référence) ; les options `retries` et `deadLetter` d'un événement sont des notions acceptées sans effet, au relevé (« Capacités », différé) et en réserve du bon, par lieu ([`conception-capacites.md`](conception-capacites.md), décision 4) ; le service et l'opération d'un constat `called` de scénario ne sont pas contrôlés ; une transition `system: true` citée par un bouton d'écran ou une API n'est pas signalée.

## Visibilité des entités

Décidé le 1er décembre 2026 : `exports.entities` du descripteur de module est la seule source de vérité. Le domaine ne déclare plus de `visibility` (le schéma la refuse) ; une entité non exportée est privée au module.
