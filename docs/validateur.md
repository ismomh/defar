# Validateur global

Vérifie la cohérence d'un projet complet, au-delà de ce que chaque JSON Schema contrôle seul (section 9 de la spec).

```bash
npm run valider -- examples/gestion-salles --catalogue examples/catalogue
```

Code de sortie : 0 si le projet est valide (aucune erreur ; les avertissements n'empêchent rien), 1 sinon, 2 en cas de mauvais usage.

Depuis le code : `validerProjet(dossier, { catalogue })` dans `src/validateur.js` renvoie `{ valide, anomalies }`. Chaque anomalie porte une `gravite` (`erreur` ou `avertissement`), un `code` stable, le `fichier` (relatif au projet), le `chemin` (pointeur JSON) et un `message` en français.

## Catalogue

Tant que le catalogue n'existe pas comme service, on lui passe un dossier : un sous-dossier par module (`<nom>/module.json`, et `<nom>/domain.json` s'il expose des entités). `examples/catalogue` contient des extraits de `rh-socle` et `business-lifecycle`.

Sans catalogue, les références vers ses modules ne sont vérifiées qu'en partie : le module doit être déclaré dans le manifeste et en dépendance, et les contraintes de version doivent être compatibles entre elles. Un avertissement `catalogue-non-verifie` le rappelle.

## Vérifications

Chaque fichier est d'abord validé contre son schéma (code `schema`). Un fichier invalide est écarté des vérifications suivantes, pour ne pas produire d'erreurs en cascade.

| Code | Fichier | Vérification |
|---|---|---|
| `fichier-introuvable`, `json-illisible` | tous | Le manifeste existe ; chaque fichier est du JSON lisible |
| `module-introuvable` | app.json | Chaque module local a son `modules/<nom>/module.json` |
| `module-catalogue-introuvable` | app.json | Chaque module du catalogue est présent dans le dossier du catalogue fourni |
| `module-non-declare` ⚠ | app.json | Tout dossier de `modules/` est déclaré dans `modules.local` |
| `nom-module-incoherent` | module.json | Le nom du module est celui de son dossier ou de sa référence au catalogue |
| `module-en-double` | app.json | Un module n'est déclaré qu'une fois |
| `version-incompatible` | app.json, module.json | La version du catalogue respecte la contrainte du manifeste ; la contrainte d'une dépendance est respectée par la version du module cible, ou, sans métadonnées, compatible avec celle du manifeste |
| `module-inconnu` | app.json | Rôles, menu et personnalisations ne citent que des modules du manifeste |
| `role-non-exporte` | app.json | Un rôle applicatif n'inclut que des rôles exportés par leur module |
| `personnalisation-module-local` | app.json | Seuls les modules du catalogue se personnalisent |
| `hors-point-extension` | app.json | Chaque personnalisation correspond à un point d'extension déclaré, avec la même opération |
| `dependance-sur-soi`, `dependance-absente-du-manifeste` | module.json | Une dépendance vise un autre module déclaré dans le manifeste |
| `version-dependance-obligatoire` | module.json | Un module du catalogue précise la version de chaque dépendance |
| `element-non-exporte` | module.json | Chaque élément de `uses` est exporté par la dépendance (ou, pour `elementTypes`, fourni par elle) |
| `entite-exportee-privee` | module.json | Une entité exportée est `public` dans le domaine |
| `cycle-dependances` | module.json | Pas de cycle entre modules |
| `reference-inconnue` | module.json, domain.json | Entités et énumérations exportées, points d'extension sur des entités, `display`, cibles de relations, `inverse`, énumérations, champs des contraintes, `dataScope` et variables des expressions désignent des éléments existants |
| `valeur-hors-enumeration` | domain.json | La valeur par défaut d'un attribut `enum` fait partie de l'énumération |
| `pas-une-liste-de-reference` | domain.json | Un attribut `reference` vise une entité `referenceList` |
| `nom-en-double` | domain.json | Un attribut et une relation ne portent pas le même nom |
| `inverse-incoherente` | domain.json | Les deux côtés d'une relation inverse se correspondent |
| `inverse-inter-modules` | domain.json | Pas d'inverse sur une relation vers un autre module (ce serait modifier son entité) |
| `dependance-non-declaree` | domain.json | Une entité `module:Entité` vient d'un module déclaré dans `dependsOn` |
| `entite-non-exportee` | domain.json | … et ce module l'exporte |
| `absent-de-uses` ⚠ | domain.json | … et elle figure dans `uses` quand la dépendance en a un |
| `operateur-inconnu`, `arite-operateur` | domain.json | Les expressions n'utilisent que JSON Logic standard et la bibliothèque de la plateforme, avec la bonne arité |
| `catalogue-non-verifie` ⚠ | app.json | Rappel quand les métadonnées du catalogue ne sont pas fournies |

⚠ : avertissement.

## Bibliothèque d'opérateurs

`src/operateurs.js` déclare les opérateurs de la plateforme, chacun avec sa définition, son arité et une implémentation de référence testée :

| Opérateur | Arité | Résultat |
|---|---|---|
| `hoursBetween` | 2 | Nombre d'heures, décimal, entre deux date-heures |
| `daysBetween` | 2 | Nombre de jours calendaires entre deux dates (heures ignorées) |
| `today` | 0 | Date du jour `AAAA-MM-JJ` |
| `now` | 0 | Date-heure courante ISO 8601 |

Dans les opérateurs de liste (`map`, `filter`, `all`, `some`, `none`, `reduce`), `var` désigne l'élément courant : ces variables ne sont pas contrôlées contre l'entité.

## Pas encore vérifié

Ces éléments n'ont pas encore de schéma ; leurs références ne sont donc pas contrôlées :

- fonctionnalités (`features/`, `feature.json`) et leur existence sur disque ;
- entrées de menu (`reservations:types-salle`) : seul le module est vérifié ;
- `roles.json` : les rôles exportés ne sont pas confrontés aux rôles déclarés ;
- exports et points d'extension portant sur des écrans, règles, API et événements.

## Point ouvert : `visibility` et `exports`

La visibilité d'une entité est déclarée deux fois : `visibility` dans le domaine et `exports.entities` dans le descripteur. Le validateur exige qu'une entité exportée soit `public`. L'exemple de la spec exportait `Reservation` tout en la déclarant `private` ; elle est passée en `public`.

Recommandation : garder `exports` comme seule source et retirer `visibility` du domaine (ou la déduire des exports), pour qu'une même décision ne soit plus écrite à deux endroits.
