# Vues d'une liste et mode d'ouverture d'une fiche

> **Date :** 22 décembre 2026. **Statut :** retenue par délégation (carte blanche rappelée par Ismaël le 22 décembre 2026), à revoir par Ismaël ; **réalisée le même jour** dans le modèle, les applications et le studio. Registre : DA-29.
> **Origine :** décision DT-4 de [`design/runtime-ux-analyse.md`](design/runtime-ux-analyse.md), renvoyée au lot L5-2 avec une fiche EXT-02 ; maquette UX-RT, étapes 1, 2 et 7.

## 1. Le besoin

Une même liste sert à plusieurs moments : tout voir, voir les siennes, traiter celles qui attendent. Aujourd'hui, l'analyste écrit un écran par usage. `suivi-achats` en a déjà deux
sur la même entité (« Mes demandes » et « Demandes à approuver »). Il ne peut pas non plus dire qu'une liste se traite à la suite, fiche à côté :
c'est l'utilisateur qui choisit, écran par écran.

## 2. Ce que l'analyste écrit

Deux attributs facultatifs sur un composant `table` ou `list` :

```json
{ "table": {
  "bind": ["objet", "demandeur.nomComplet", "total", "statut"],
  "screen": "demande-detail",
  "open": "split",
  "views": [
    { "name": "toutes", "label": "Toutes" },
    { "name": "les-miennes", "label": "Mes demandes", "filter": "mesDemandes" },
    { "name": "a-traiter", "label": "À traiter", "filter": "aTraiter", "sort": ["dateSoumission"] }
  ]
} }
```

| Attribut | Valeur | Sens |
|---|---|---|
| `views` | liste de 2 à 8 vues | Onglets au-dessus de la liste ; la première est ouverte d'office |
| `views[].name` | nom en kebab-case, unique dans la liste | Désigne la vue dans l'adresse (`vue=a-traiter`) et dans un scénario |
| `views[].label` | texte | Libellé de l'onglet |
| `views[].filter` | règle d'usage `filter` de l'entité, facultative ; citée et vérifiée comme le `filter` du composant | S'ajoute au `filter` du composant, par « et » |
| `views[].sort` | comme `sort` | Remplace le tri initial du composant dans cette vue |
| `open` | `side`, `split`, `center` ou `page` | Où s'ouvre une ligne tant que l'utilisateur n'a rien choisi pour cet écran ; `side` à défaut |

## 3. Règles

1. **Une vue ne donne ni ne retire aucun droit.** Elle restreint ce que la personne lit déjà. Une restriction de sécurité reste dans `roles.json`.
2. **Aucun changement du contrat d'API.** Le client envoie `screen`, comme aujourd'hui, et la règle de la vue dans `filter` (`{ "rule": "achats:aTraiter" }`), forme déjà
   admise ; le tri dans `sort` ; le compte d'un onglet par `GET …/aggregate?measure=count`, avec repli sur la liste, comme un indicateur.
3. **Les filtres de l'utilisateur s'ajoutent à la vue** et restent posés quand il change d'onglet. La page revient à 1, le tri choisi est oublié.
4. **Une vue inconnue dans l'adresse** est ignorée : la première s'ouvre.
5. **Le choix de l'utilisateur l'emporte** sur `open`, et reste gardé dans son navigateur (DT-5). Sous 1025 px, `open` est sans effet : la fiche prend la page.
6. **`open` exige** que la ligne mène à un écran `form` de la même entité, ou à la fiche générée ; sinon le validateur le refuse, puisqu'il ne ferait rien.
7. **Refusés :** `views` avec `measure` (mode agrégé), avec `relation` (lignes d'une fiche) ou sur un tableau `selectable`. Un maître-détail à deux colonnes est déjà en vue partagée.

## 4. Grille EXT-02

| Question | Réponse |
|---|---|
| 1. Un mécanisme existant suffit-il ? | `views` : plusieurs écrans donnent le même résultat, mais chacun répète colonnes, droits et boutons, et l'utilisateur perd sa recherche en passant de l'un à l'autre. `open` : la préférence de l'utilisateur existe, mais rien ne permet à l'analyste de proposer le bon départ |
| 2. Récurrent ? | Oui : listes « les miennes » et « à traiter » dans `suivi-achats`, `conges` et `gestion-salles` |
| 3. Compris sans code ? | Oui : un libellé et une règle nommée déjà écrite ; quatre places pour une fiche |
| 4. Portable et testable ? | Oui : règles `filter` existantes, donc mêmes vecteurs ; un scénario désigne la vue par son nom. `open` est de la présentation : vérifié dans le client seulement |
| 5. Impact ? | Attributs facultatifs, aucun modèle à migrer. Pas de capacité activable : rien ne change sans eux. Une cible qui les ignore montre la liste entière, avec ses droits intacts |
| 6. Principes | P-02 (le socle exécute le modèle), P-03 (rien de propre à une pile), P-13 (droits au serveur) |

## 5. Ce que la réalisation touche

| Où | Quoi |
|---|---|
| `schemas/screen.schema.json`, `src/wf-extensions.json` | Les deux attributs, et leur aller-retour avec l'éditeur de wf |
| `src/validateur.js` | `ATTRIBUTS_PLATEFORME` ; règle existante, d'usage `filter`, de la bonne entité ; noms uniques ; refus de la section 3 |
| `src/references.js` | `views/*/filter` (règle) et `views/*/sort` (chemins) dans `REFERENCES_NOYAU`, sans quoi un renommage les oublierait |
| `src/resolution.js` | Règle de chaque vue qualifiée par son module |
| `src/comparaison.js`, `src/edition.js`, studio | Phrases de la comparaison ; saisie sur la fiche d'un écran (`surfaces-vues.js`), par l'opération existante `modifierComposant` : les deux opérations typées prévues, `definirVues` et `definirOuverture`, n'auraient rien apporté de plus, puisqu'elle garde déjà le composant attendu et que le validateur juge les vues |
| `src/execution/scenarios.js`, `clients/web/e2e/joueur.ts` | `view` sur une étape qui lit la liste d'un écran |
| `clients/web` | Onglets avec compteurs, `vue` dans l'adresse, `open` comme conteneur de départ |

Les serveurs n'exécutent rien de nouveau. Les fichiers de la liste (`Tableau.tsx`) sont aussi touchés par l'export Excel et par les colonnes de la liste : cette réalisation vient après.

## 6. Hors champ

- **Vues enregistrées par l'utilisateur**, filtres « ou », regroupement : lot L5-3.
- **Une vue réservée à un rôle** : la règle de la vue peut déjà ne rien rendre à qui n'est pas concerné ; à reprendre sur un cas réel.
- **Colonnes propres à une vue** : l'utilisateur règle ses colonnes lui-même.
