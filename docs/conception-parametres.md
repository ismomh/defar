# Conception : paramètres applicatifs

Document de conception du 8 décembre 2026, **à valider par Ismaël avant tout code**. Il traite le chantier 5 de la note « seize chantiers », au rang 5 de l'ordre validé ([`programme-version-utilisable.md`](programme-version-utilisable.md)), et applique [`conception-capacites.md`](conception-capacites.md) et [`conception-primitives.md`](conception-primitives.md), validés. Lignes au commit `bbaa79e`.

**Proportion.** Le second pilote n'exige pas ce chantier ([`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md):185, « À ne pas attendre »). D'où une première version petite : une valeur par application, lue par un opérateur, modifiable par un rôle, journalisée.

## 1. Décisions qui reviennent à Ismaël

1. **Déclaration : `settings.json` à la racine du module ; désignation `module:nom` ; visibilité par `exports.settings`.**
   Raison : c'est la forme d'`events.json` (`projet.js`:113-118 ; `module.schema.json`:129-133), qui lève la contradiction « préfixe et exports ». Écartés : `app.json` (note), sans module ; la fonctionnalité, qui n'est pas une unité de visibilité.
2. **Droit de modifier : une rubrique `settings` par rôle dans `roles.json` (`"seuilValidationDrh": "write"`), comme les droits d'entité.**
   Raison : l'accès reste dans `roles.json` seulement (`roles.schema.json`:5) ; la page d'administration est générique, comme `/taches` (`App.tsx`:161-162). Écartés : `editableBy` (note) ; une fonctionnalité et un écran d'administration déclarés à la main.
3. **Lecture : opérateur `{ "setting": "nom" }` de la bibliothèque fermée, argument littéral qualifié à la résolution, évalué avant la requête comme `currentUser`.**
   Raison : un nom littéral se valide, se renomme et se lie en SQL (`evaluation.js`:535-540 ; `SousEnsembleTraduisible.java`:16-21). Écarté : `{ "var": "_settings.x" }` : `var` lit les paramètres de règle puis les données (`evaluation.js`:211), et chaque outil devrait exclure le préfixe.
4. **Lieux : toute expression du noyau et des types, sauf les droits. Pas de `timers/2` : périodicité d'un `job`, `timeout` d'étape et bornes d'attribut restent littéraux.**
   Raison : l'empreinte d'un minuteur se calcule à la résolution (`resolution.js`:347-350) ; un délai raccourci déclencherait d'un coup les relances « dues » (`workflow.js`:499-508). Écarté : `timers/2`, périodicité lue en service.
5. **Une valeur pour l'application, effet immédiat, lue au moment de l'évaluation, journal des changements.**
   Raison : pas de dépendance au chantier 4, et l'évaluation reste celle d'aujourd'hui (étape à son ouverture, `workflow.js`:316 ; abonnement à la livraison, `evenements.js`:146). Écartés : valeur par structure, date d'effet, valeur figée à la soumission.
6. **Types : `integer`, `decimal`, `amount`, `boolean`, `date`, `enum` (du module) ; bornes obligatoires pour les nombres.**
   Raison : types du domaine (`domain.schema.json`:142-145) qu'une expression compare ; aucune arithmétique de durée dans la bibliothèque (`operateurs.js`:175-221). Écartés : `duration` (un entier avec unité de libellé suffit), référence (c'est une donnée), `text` (libellé non vérifié).
7. **Noms : clé `settings`, opérateur `setting`, capacité `settings`, capacité d'exécution `settings/1` ; en français et dans le code, « paramètre applicatif » (`ParametreApplicatif`, codes `parametre-applicatif-…`). Amende `conception-capacites.md`:217 (`parameters`).**
   Raison : `params`/`parametre` sont pris (`rules.schema.json`:38 ; `evaluation.js`:484 ; `validateur.js`:1032, 1042) et « réglage » désigne en Java la configuration technique (`ReglagesDuSocle`…). Écartés : `parameters` ; « réglage ».
8. **Capacité du noyau, niveau « par défaut » ; le critère de `conception-capacites.md`:70 se lit « s'exécute sur les cibles en service ».**
   Raison : aucune ressource hors de l'application, et `settings/1` n'est requis que si un paramètre est déclaré, donc `/1` inchangé. Écarté : « au besoin », qui imposerait `activations` sans ressource ni restriction.

L'ordre validé ne change pas (section 14).

## 2. Contradictions et corrections

**Avec `CLAUDE.md` ou un document existant**

- **Accès par `roles.json` seulement** : `editableBy` le contredit (décision 2). Les rôles déjà portés par un élément visent une action ou une visibilité : composant d'écran (`screen.schema.json`:99-103, permis par `CLAUDE.md`), transition (`workflow.schema.json`:65-67). Un paramètre est une donnée : on prend la forme des droits d'entité.
- **Préfixe et exports** : décision 1.
- **`conception-capacites.md`:70 et :217** : « par défaut » suppose un usage exécuté dans `/1`, or un paramètre exige `/2` (rubrique inconnue refusée, `moteur.js`:26-31, 44-45) ; le nom y est `parameters`. Décisions 7 et 8 les amendent.
- **`metamodele.md`:143** : la liste de référence n'est pas « générée avec son écran » ; il est déclaré à la main (`gerer-salles/feature.json`:8). Le précédent d'une page générique est `/notifications`.
- **`orientation.md`:121, `conception-primitives.md`:889** disent ce chantier différé : à mettre à jour à la réalisation.
- **Trou voisin** : renommer un rôle ne réécrit pas `{ "hasRole": … }` (aucune occurrence dans `src/references.js` ; `parcourirExpression` ne signale que `var` et `rule`, `operateurs.js`:253-266), alors que le validateur contrôle ce rôle (`validateur-execution.js`:89-93). Le signal ajouté pour `setting` peut le couvrir ; à confirmer par un test.

**Affirmations de la note à corriger**

- « Le validateur vérifie le type » : il n'infère pas le type d'une expression (`verifierExpression`, `validateur.js`:459). On vérifie la déclaration ; à l'exécution, une comparaison incompatible lève déjà `type-operande` (`evaluation.js`:425).
- « Les bornes sont l'enveloppe vérifiée » : seules les valeurs jouées par les scénarios le sont ; le reste va en « Hors du champ ».
- « Le validateur avertit qu'un paramètre n'est exercé par aucun scénario » : tout avertissement devient une réserve (`chaine.js`:124-125) ; c'est une entrée du relevé (décision 4 des capacités).
- « 30 jours de congé par an » : c'est déjà une donnée par agent (`SoldeConge.droits`, 24 ou 30, `conges/.../data/soldes.json`:10, 16).
- « Écran sans rien déclarer » : générique, mais gouverné par `roles.json`.
- Programme, chantier 5 : le seuil de `conges` est à `saisir-demandes/workflow.json`:115-121 (non 105-111) ; la configuration technique à `spring-react.md`:637-663 (non 493-529).

## 3. Ce que ce chantier suppose

- **Des primitives** (faites jusqu'à l'étape 7) : `formatMinimal` (`resolution.js`:445-455) ; `capacitesRequises` et `CAPACITES` (`primitives.js`:278, 284-292) ; rubriques connues des moteurs (`moteur.js`:27-31 ; `ChargeurModele.java`:108-111) et `Modele.CAPACITES` (`Modele.java`:52) ; tables du système versionnées (`Schema.java`:93, version 4) avec insertion sans écrasement (l. 283) ; table dynamique des opérations de l'assistant (étape 8).
- **Des capacités** (réalisées avant) : `CAPACITES_DU_NOYAU`, relevé, `capacite-non-activee`, `activations`, `NOTIONS_DIFFEREES` (`conception-capacites.md`, sections 6 à 8). Une notion acceptée avant d'être exécutée s'inscrit au différé dans le même commit (l. 162) : on l'évite en livrant ensemble schéma, validateur et moteur de référence (étapes 1-2).
- **Du découpage de `controles.js`** (rang 4) : la famille nouvelle a son propre module (`FAMILLES`, `controles.js`:676).

## 4. Ce qu'est un paramètre

Une valeur **unique et typée** pour l'application, déclarée avec un défaut et des bornes, changée en service par un rôle sans refabrication, lue par une expression sans parcourir de relation.

| Nature | Exemple | Où | Changée par |
|---|---|---|---|
| Constante du modèle | `capacite` ≥ 1, `100` d'une formule | modèle | refabrication |
| **Paramètre applicatif** | seuil de 50 participants, de 10 jours | `settings.json`, valeur en base | un rôle, en service |
| Donnée par enregistrement | `CategorieAchat.plafond` (`achats/domain.json`:40) | entité | droits d'entité |
| Liste de référence | `TypeSalle`, `JourFerie` | `referenceList` (`domain.schema.json`:111) | droits d'entité |
| Configuration d'exploitation | `DEFAR_REPRISE`, secret | variable (`spring-react.md`:637-663) | l'exploitant |
| Règle | « plus de N jours » | `rules.json` | refabrication |

Critères : ce que la chaîne doit jouer pour vérifier un comportement métier est dans le modèle ; s'il change en service, c'est un paramètre ; s'il dépend de l'hôte ou d'un secret, une variable ; s'il varie par enregistrement, une donnée. Un paramètre ne remplace pas une règle, il en devient l'argument : `{ "rule": ["plusDeJoursQue", { "seuil": { "setting": "seuilValidationDrh" } }] }` (paramètres d'appel évalués, `evaluation.js`:437).

## 5. Forme source

```json
{
  "$schema": "https://fabrique.local/schemas/settings/v1.json",
  "settings": {
    "seuilValidationDrh": {
      "label": "Jours ouvrés au-delà desquels la DRH valide",
      "description": "Une demande plus longue passe par la DRH après le chef de service.",
      "type": "integer", "default": 10, "min": 1, "max": 60, "unit": "jours ouvrés"
    }
  }
}
```

- Nom `^[a-z][A-Za-z0-9]*$` ; `label`, `type`, `default` obligatoires ; `description` s'adresse à l'administrateur ; `min`/`max` obligatoires pour les nombres, facultatifs pour `date` ; `enum` nomme une énumération du module ; `unit` est un libellé.
- Depuis un autre module : `conges:seuilValidationDrh`, avec `dependsOn` et `uses: ["settings.seuilValidationDrh"]`, contrôlés comme une règle (`validateur.js`:996-1005).
- Droits, dans `roles.json` du **même** module : `"drh": { …, "settings": { "seuilValidationDrh": "write" } }`. `read` montre la valeur sans la modifier. Les expressions lisent toujours la valeur. Un rôle d'application en hérite par `includes`.

## 6. Usage

**Opérateur.** `{ "setting": "nom" | "module:nom" }`, un texte littéral, sinon `arite-operateur` (`validateur.js`:473). Opérateur spécial à côté de `rule` (`operateurs.js`:229) ; `parcourirExpression` le signale par un type `parametre` (validateur, renommage, références).

**Évaluation.** Entrée de contexte `parametresApplicatifs: { "module:nom": valeur }` dans les deux évaluateurs (`environnement`, `evaluation.js`:479-504 ; record `Contexte`, `Contexte.java`:20-21), remplie par `contexte()` (`moteur.js`:338-350). Nom absent : `ErreurEvaluation` `parametre-applicatif-inconnu`. Qualification par `reecritures` (`resolution.js`:67). L'opérateur entre dans `TRADUISIBLES` et `CONSTANTS` des deux côtés, sinon un filtre qui l'emploie serait `filtre-non-traduisible` (`spring-react.md`:207).

**Vecteurs** (`tests/vecteurs/README.md`:28) : lecture, seuil de part et d'autre, passage en paramètre de règle, nom absent (erreur), argument non littéral (refus) dans `expressions.json` ; valeur liée avant la requête dans `filtres.json`.

| Lieu | Admis | Raison |
|---|---|---|
| `when` de transition, d'étape, d'abonnement, d'affichage ; règles `condition`, `validation`, `computation` ; `defaultExpr` ; contrainte `expr` ; `with` | oui | évalués en service ; `with` évalué (`moteur.js`:376, 482) |
| Règle `filter` d'écran, de liste, de `forEach` | oui | l'empreinte du minuteur ne porte que le nom de la règle (`resolution.js`:350) |
| Filtres de rôle (`roles.schema.json`:73) et règles qu'ils appellent, même indirectement | **non** (`parametre-applicatif-dans-les-droits`) | droits lisibles dans le modèle seul |
| `schedule` d'un `job` | **non**, pas de `timers/2` | empreinte réinitialisée quand elle change (`modele-resolu.md`:401) ; le schéma refuse déjà un objet |
| `timeout`, délai d'escalade | **non** | chaîne ISO (`workflow.schema.json`:180) ; recalcul des relances (`workflow.js`:499-508) |
| `min`, `max`, `maxLength` d'attribut | **non** | publiés dans l'OpenAPI (`openapi.js`:41-44) ; une contrainte `expr` suffit |
| `quorum` | sans objet | `all`/`any` (`workflow.schema.json`:155) |
| Modèles de notification | non, ici | lisent l'enregistrement et trois variables du moteur (`execution.md`:434) |

Délai variable : un `job` quotidien filtré par `{ ">": [{ "daysBetween": [{ "var": "soumiseLe" }, { "today": [] }] }, { "setting": "delaiRelance" }] }` suit la valeur sans toucher à l'empreinte.

## 7. Portée, moment, stockage, audit

- **Valeur unique.** Une valeur par structure (après le chantier 4) ajouterait une dimension à la valeur stockée, sans changer l'opérateur.
- **Lue à l'évaluation, jamais figée** : une garde voit la valeur courante (`workflow.js`:59) ; une étape la lit à son ouverture (`workflow.js`:316), donc en séquentiel les étapes non ouvertes d'un circuit en cours voient la nouvelle valeur ; un abonnement la lit à la livraison (`evenements.js`:146). `execution.md` le dira.
- **Stockage** : une ligne par paramètre modifié (`module`, `nom`, `valeur`, `version`, `modifie_par`, `modifie_le`), absente tant que le défaut s'applique ; « revenir au défaut » l'efface. **Journal** : une ligne par changement (qui, quand, ancienne et nouvelle valeur). C'est le premier journal d'écriture : l'audit ne garde que le dernier auteur (`execution.md`:55).

## 8. Modèle résolu, API, client, `spring-react`

**Modèle résolu.** Rubrique `settings` (`{ "module:nom": { module, label, description, type, default, min?, max?, enum?, unit? } }`) après `subscriptions`, avec les primitives ; `capacitesRequises` ajoute `settings/1` si elle n'est pas vide (donc `/2`). Droits dans `moduleRoles`, expressions qualifiées. À tenir : `RUBRIQUES` (`moteur.js`:29-31), `CAPACITES` (`primitives.js`:278), `RUBRIQUES_2` (`ChargeurModele.java`:111), `Modele.CAPACITES`, `modele-resolu.md`.

**Contrat d'API.** Routes présentes seulement si le modèle déclare des paramètres (sinon `404` « chemin inconnu », OpenAPI d'un `/1` inchangée).

| Route | Effet |
|---|---|
| `GET /api/settings` | paramètres lisibles : définition, valeur, `isDefault`, `editable`, `_version` |
| `PUT /api/settings/{module}/{nom}` `{ value, _version }` | `403` sans `write` ; `404` inconnu ou illisible ; `422` type ou bornes ; `409` `conflict` (verrouillage des enregistrements, `contrat-api.md`:182) |
| `DELETE /api/settings/{module}/{nom}` | retour au défaut |
| `GET …/history` | journal paginé, auteurs en `{ login, label }` |

`/api/meta/app` gagne `settings` ; l'OpenAPI ses chemins ; `POST /api/essai/reinitialiser` (`contrat-api.md`:419) accepte `settings: { "module:nom": valeur }`, contrôlé comme un `PUT`, et vide valeurs et journal.

**Client web.** Page générique `/parametres` à côté de `/taches` (`App.tsx`:161), visible si `/api/meta/app` sert un paramètre : formulaire selon type et bornes, journal. Le client n'évalue aucune expression.

**`spring-react`.** Tables `defar_parametre` et `defar_parametre_journal` à la version suivante de `VERSION_SYSTEME`. **Pas de cache** : valeurs lues une fois par action, dans sa transaction, comme l'annuaire (`contrat-api.md`:23) ; cohérence entre instances sans invalidation. Écriture : `SELECT … FOR UPDATE`, bornes, journal, dans la même transaction.

## 9. Capacité

- **Descripteur** (`CAPACITES_DU_NOYAU`) : « Paramètres applicatifs », `level: "default"`, `execution: ["settings/1"]`, `requires: []`, `exploitation` : « Les valeurs modifiées en service sont gardées en base, journalisées, et survivent aux mises à jour du modèle » ; usage : `settings.json` non vide ou opérateur `setting`.
- **Relevé** : paramètre jamais lu ; qu'aucun rôle n'écrit ; qu'aucun scénario n'exerce hors de son défaut.
- **Désactivation** : tout usage donne `capacite-non-activee`. **Différé** : rien à inscrire (section 3).

## 10. Outillage

**Validation** (`src/validateur-parametres.js`, sur le modèle de `validateur-agregats.js`) :

| Code | Gravité | Quand |
|---|---|---|
| (schéma) | erreur | forme, nombre sans bornes, `default` du mauvais type |
| `parametre-applicatif-hors-bornes` | erreur | `min > max`, défaut ou valeur de scénario hors bornes |
| `reference-inconnue` (existant) | erreur | `setting`, droit de rôle ou `enum` vers un nom absent (comme `hasRole`, `validateur-execution.js`:92) |
| `dependance-non-declaree`, `absent-de-uses` (existants) | erreur, avertissement | `module:nom` (`validateur.js`:996-1000) |
| `parametre-applicatif-non-exporte` | erreur | comme `regle-non-exportee` (l. 1005) |
| `parametre-applicatif-dans-les-droits` | erreur | `setting` atteint depuis un filtre de rôle |

**Renommage.** Sorte `settings` dans `REFERENCES_NOYAU` (`references.js`:37) et `sorteDeFichier` ; motifs `/settings/*`, `/roles/*/settings/*`, `/exports/settings/*`, `/scenarios/*/settings/*` ; le signal `parametre` couvre toutes les expressions déclarées (noyau et types) ; genre `parametre` dans `renommer` (`edition.js`:291) et la trace (`renommages.js`:17).

**Comparaison.** `COMPARATEURS.settings` (`comparaison.js`:264), `GENRES` (l. 32), `decrireLieu` (`lieux.js`:234) : « paramètre … ajouté (10, de 1 à 60) », « valeur par défaut passée de 10 à 15 », « bornes resserrées », « la DRH peut désormais le modifier ».

**Assistant.** `ajouterParametre`, `modifierParametre`, `supprimerParametre` (refusée tant qu'une expression le lit), `accorderParametre`, `retirerParametre` dans `PARAMETRES`/`OBLIGATOIRES` (`outils.js`:29, 80) ; `exporter` (`edition.js`:378) accepte le genre ; `resumerProjet` les liste.

**Studio** (après le 14) : entrée « Paramètres » sous « Modèle » (`interface.js`:55-59), paramètres lus dans la fiche des règles, colonne dans la matrice des droits, page dans l'aperçu ; lisible sur le projet d'épreuve du 14.

## 11. Chaîne

- **Scénarios** : `settings: { nom: valeur }` au niveau du scénario, comme `services` (`scenarios.schema.json`:71-77), appliqué à la réinitialisation ; étape `{ "as": "drh", "setting": "seuilValidationDrh", "value": 15 }` jouée par l'API, avec `refused` (`forbidden`, `range`, `conflict`, l. 184) ; `covers` admet `settings.<nom>` (l. 61). Le jeu d'essai part des défauts.
- **Contrôles dérivés**, famille `parametres-applicatifs` : matrice persona × paramètre ; refus à borne − 1, borne + 1 et mauvais type ; relecture, journal, retour au défaut ; accord avec la référence. Vérifiés par mutation (droit retiré, borne élargie dans le transport, journal non écrit).
- **Bon** : section « Paramètres applicatifs » sur le modèle de `decrirePrimitives` (`bon-primitives.js`:83) : libellé, type, bornes, **défaut livré**, **rôles qui le modifient**, valeurs jouées ; relevé repris. « Hors du champ » (`chaine.js`:31-38) : valeurs comprises dans les bornes non jouées ; libellés qui recopient une valeur.

## 12. Migration (chantier 8)

**Fait ici.** Insertion sans écrasement : une valeur modifiée survit à une nouvelle version, comme les données de référence installées une fois (`spring-react.md`:540-546). `Migration.java` compare les rubriques `settings` : défaut changé en « À SAVOIR » (l. 38-40) ; retrait et type changé en « À DÉCIDER », comme une colonne (l. 32) ; bornes resserrées : `VerificationDeLaBase` refuse de démarrer tant qu'une valeur stockée en sort, la migration proposant en commentaire le retour au défaut ; renommage tracé : `UPDATE` de la clé par `Correspondance.java`.
**Reste au chantier 8** : porter ces décisions hors du code de la cible. **Risque** : la trace vit sous `.defar/`, ignoré par git (`.gitignore`:11) ; sans elle, un renommage devient retrait plus ajout, et la valeur en service se perd au « À DÉCIDER ».

## 13. Seuils des applications de référence

Rien n'est modifié par ce chantier ; `gestion-salles` reste en `/1`, valide et inchangé.

| Valeur | Où | Devient |
|---|---|---|
| 50 et 20 participants | `reserver-salle/workflow.json`:69 ; `gerer-salles/subscriptions.json`:8 | candidats, laissés tels quels |
| 500 000, 2 000 000, 5 000 000 | `demander-achat/workflow.json`:98, 115, 120 | candidats (déjà règle à paramètre) |
| 1 000 000, écrit deux fois | `demander-achat/rules.json`:113, 127 | candidat : supprime le doublon |
| 5 jours ouvrés ; 5 000 000 | `demander-achat/rules.json`:64 ; `suivre-budget/subscriptions.json`:14 | candidats |
| **10 jours ouvrés** | `conges/.../saisir-demandes/workflow.json`:115-121 | **démonstrateur** (déjà `/2`) |
| P2D, P3D ; `daily 02:00`, `weekly` | workflows ; `classement.json`:6-8, `rappel.json`:6 | non (décision 4) |

**Démonstrateur** (étape 4) : la section 5, le `when` de la section 4, le droit de la DRH ; deux scénarios ajoutés (la DRH abaisse le seuil et une demande de 9 jours passe par elle ; un agent essaie et reçoit `forbidden`), sans toucher aux existants. **Textes qui recopient un seuil** (`conges/.../roles.json`:58, `gestion-salles/.../roles.json`:29) : ils deviennent faux sans signal ; l'assistant ne recopie pas une valeur paramétrée, le bon le dit.

## 14. Compatibilité et ordre de réalisation

**Compatibilité.** Sans `settings.json`, modèle résolu identique octet pour octet (`gestion-salles`, `suivi-achats` en `/1` ; `epreuve-primitives` en `/2`) ; routes, OpenAPI et coquille inchangées ; seul le bon de `conges` change, au démonstrateur ; zéro anomalie sur les quatre projets.

**Ordre**, après l'étape 6 des primitives (faite), les capacités (rang 2), les chantiers 14 et 13 (rang 3) et le découpage de `controles.js` (rang 4) :

1. **Spécification et validation** : `metamodele.md`, `schemas.md`, `validateur.md` ; schéma, `exports.settings`, `roles.settings` et cas ; `validateur-parametres.js`, opérateur, signal, descripteur, relevé. Sortie : mutations, une anomalie par cas.
2. **Évaluateur, résolution, référence** : contexte, vecteurs, rubrique, `settings/1`, routes, journal, réinitialisation, scénarios. Sortie : vecteurs verts, `/1` identique.
3. **Chaîne** : famille par mutation, section du bon, « Hors du champ ». Sortie : verdicts inchangés.
4. **Démonstrateur `conges`**, modèles embarqués régénérés.
5. **`spring-react`** : tables, opérateur Java, routes, migration. Sortie : rang 2 conforme sur `conges` ; une valeur changée survit à une montée de version.
6. **Client web** : `/parametres` (vitest, Playwright).
7. **Outillage et documents** : renommage (et `hasRole` si confirmé), comparaison, assistant, studio ; `edition.md`, `assistant.md`, `studio.md`, `orientation.md`:121, `conception-primitives.md`:889, `conception-capacites.md`:70 et :217.

## 15. Tests attendus

- **Schéma** : valides (entier borné, `enum`, `date` sans bornes) ; invalides (nombre sans `min`, `text`, `duration`, nom mal formé, `default` absent).
- **Validateur**, par mutation de gestion-salles, une anomalie par cas : défaut hors bornes ; `setting` inconnu ; `setting` dans un filtre de rôle, puis via une règle appelée ; paramètre non exporté lu d'un autre module ; droit vers un paramètre absent ; argument non littéral ; `activations.settings: false` avec un usage.
- **Vecteurs** de la section 6, par les deux évaluateurs.
- **Référence** : droits `read`, `write`, absent ; `422` aux bornes ; `409` concurrent ; journal ; retour au défaut ; étape ouverte après un changement ; réinitialisation.
- **Résolution** : `/1` identique sans paramètre, `/2` avec `settings/1` sinon, qualification.
- **Édition** : renommage dans expressions, `roles.json`, `exports`, scénarios ; phrases ; refus de supprimer un paramètre lu.
- **`spring-react`** : filtre avec valeur liée ; deux instances ; migration (défaut changé, bornes resserrées qui bloquent le démarrage, renommage tracé).

## 16. Hors champ et points douteux

**Hors champ** : valeur par structure (après le 4) ; date d'effet et historique servi aux expressions ; valeur figée par demande ; paramètre dans les droits, une périodicité, un délai d'étape, une borne d'attribut ou un modèle de notification ; types `text`, `duration`, référence ; transport des valeurs entre environnements ; `dotnet-react`, en pause.

**Points douteux** :
- Pas de cache dans `spring-react` : à mesurer au rang de charge (chantier 10).
- Refuser de démarrer sur des bornes resserrées est sévère ; l'alternative est le retour automatique au défaut, journalisé « Système ».
- La page générique échappe à l'accès par fonctionnalité, comme `/taches` ; un menu « Administration » unique demanderait une entrée de menu générique.
- Le refus transitif dans les droits suppose de suivre les règles appelées depuis un filtre de rôle, `with` compris ; parcours à confirmer à l'étape 1.
