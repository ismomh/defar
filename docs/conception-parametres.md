# Conception : paramètres applicatifs

Document de conception du 8 décembre 2026. **Validé par Ismaël le 8 décembre 2026 : les dix décisions de la section 1 sont retenues telles que recommandées, dont la levée de « 4 après le 5 ».** Il traite le chantier 5 de la note « seize chantiers ». Il suit l'ordre validé de [`programme-version-utilisable.md`](programme-version-utilisable.md) (rang 5, « en même temps » que le rang 3) et applique [`conception-capacites.md`](conception-capacites.md) et [`conception-primitives.md`](conception-primitives.md), tous deux validés. Les numéros de ligne sont ceux du commit `50388b4`.

**Proportion.** Le second pilote n'exige pas ce chantier : « À ne pas attendre : 3, 5 (sauf ordre gardé, décision 14), … » ([`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md):185). D'où une première version petite : une valeur par application, lue par un opérateur, modifiable par un rôle, journalisée.

## 1. Décisions qui reviennent à Ismaël

Décision du 8 décembre 2026 : les dix recommandations sont retenues.

1. **Déclaration : `settings.json` à la racine du module ; désignation `module:nom` ; visibilité par `exports.settings`.**
   Raison : c'est la forme d'`events.json` (`projet.js`:113-118 ; `module.schema.json`:129-133). Elle lève la contradiction « préfixe et exports ». Écartés : `app.json` (note), qui n'appartient à aucun module ; la fonctionnalité, qui n'est pas une unité de visibilité.
2. **Droit : une rubrique `settings` par rôle dans `roles.json`, qui n'accorde que `write`. Les valeurs ne sont pas confidentielles : tout utilisateur connecté peut les lire.**
   Raison : un filtre qui lit un paramètre en révèle la valeur par tout ou rien (`{"==":[{"setting":"x"},10]}`, paramètre `filter`, `contrat-api.md`:113, 135). Il le fait aussi à travers une règle du modèle appelée par `rule`. Un droit `read` ne protégerait donc rien. Écartés : `editableBy` (note) ; `read` avec `setting` refusé dans un filtre venu du client, car la fuite passe encore par les règles appelées.
3. **Page d'administration générique `/parametres`, hors de toute fonctionnalité. Son accès est la rubrique `settings` de `roles.json`, comme `/taches` l'est par les approbations (`App.tsx`:161).**
   Raison : c'est l'entorse relevée par le programme (section 2). On la garde, car l'accès reste déclaré dans `roles.json` seulement. Écarté : une fonctionnalité et un écran d'administration déclarés à la main dans chaque application.
4. **Lecture : une expression lit la valeur par son nom, `{ "setting": "nom" }`, au moment de l'action, y compris dans un filtre de liste.**
   Raison : un nom écrit en clair se valide, se renomme et se lie en SQL comme `currentUser` (`evaluation.js`:535-540). Écarté : `{ "var": "_settings.x" }`, parce que `var` lit les paramètres de règle puis les données (`evaluation.js`:211) et que chaque outil devrait exclure ce préfixe.
5. **Lieux : toute expression du noyau et des types, sauf les droits. Pas de `timers/2` : la périodicité d'un `job`, le `timeout` d'étape et les bornes d'attribut restent littéraux. Le délai variable (« relancer après N jours ») est hors champ.**
   Raison : l'empreinte d'un minuteur est calculée à la résolution (`resolution.js`:347-350), sans valeur de service. Aucun opérateur traduisible ne retranche N jours d'une date : `daysBetween` est hors du sous-ensemble des filtres (`evaluation.js`:535-537 ; `expressions.md`:78-88). Écartés : `timers/2` ; un filtre `forEach` en `daysBetween`, que le validateur refuse (`filtre-non-traduisible`) parce que `spring-react` le traduit en SQL (`Moteur.java`:729-731).
6. **Une valeur pour toute l'application, d'effet immédiat, lue à chaque évaluation et journalisée. Un `setting` ne compte pas comme membre cité : changer un paramètre ne fait réévaluer aucun contrôle.**
   Raison : aucune dépendance au chantier 4, et la règle « un contrôle n'est évalué que si un membre qu'il cite a changé » reste telle quelle (`execution.md`:193). Conséquence assumée, écrite au bon : un seuil de validation abaissé peut bloquer l'écriture d'un enregistrement existant dont un membre cité change, et toute écriture si la validation appelle une règle. Écartés : valeur par structure, date d'effet, valeur figée à la soumission ; réévaluation à chaque écriture.
7. **Types : `integer`, `decimal`, `amount`, `boolean`, `date`, `enum` (du module) ; bornes obligatoires pour les nombres.**
   Raison : ce sont des types du domaine (`domain.schema.json`:142-145) qu'une expression compare. Écartés : `duration` (aucune arithmétique de durée, `operateurs.js`:175-221), la référence (c'est une donnée), `text` (libellé non vérifié).
8. **Noms : `settings` en anglais (clé, opérateur `setting`, capacité, `settings/1`) ; « paramètre applicatif » en français et dans le code.**
   Raison : `params` et `parametre` sont déjà pris (`rules.schema.json`:38 ; `evaluation.js`:484), et « réglage » désigne la configuration technique en Java (`ReglagesDuSocle`). Cette décision amende `conception-capacites.md`:217 (`parameters`). Écarté : `parameters`.
9. **Valeur stockée devenue invalide après une mise à jour du modèle (bornes resserrées, code d'énumération retiré, type changé) : retour au défaut, journalisé « Système » et annoncé « À SAVOIR » dans la migration.**
   Raison : le défaut est valide par construction, le changement reste visible, et l'administrateur peut le reprendre en une minute. Écarté : refuser de démarrer tant qu'une décision manque (`Migration.java`:31-35), une perte de disponibilité pour une seule valeur.
10. **Ordre : le 5 se réalise après l'étape 6 (faite), les capacités (rang 2) et le découpage de `controles.js` (rang 4), en même temps que le 14 et le 13, comme le prévoit l'ordre validé (`programme-version-utilisable.md`:15, 17). La vue du studio vient après le 14. Comme la décision 6 rend le 4 indépendant du 5, on propose aussi de lever « 4 après le 5 » (l. 18).** *Fait au chantier 14 (9 décembre 2026, [`conception-studio-echelle.md`](conception-studio-echelle.md), décisions 8 et 12, étape 5) : la vue « Paramètres » du studio est faite.*
    Raison : le pilote exige le 4 réduit pour F3 (`analyse-pilote-formulaires.md`:176), pas le 5. Écarté : garder « 4 après le 5 » ; cela reste possible, mais en connaissance du retard pour le pilote.

## 2. Contradictions et corrections

**Avec `CLAUDE.md` ou un document existant**

- **Accès par `roles.json` seulement** (`CLAUDE.md`). Le programme relève deux entorses (`programme-version-utilisable.md`:258). La première est `editableBy`, levée par la décision 2. La seconde est une page d'administration hors fonctionnalité, gardée par la décision 3 : son accès passe par `roles.json`, mais pas par une fonctionnalité. Les rôles déjà portés par un élément visent une action, comme un composant d'écran (`screen.schema.json`:99-103) ; un paramètre est une donnée.
- **Préfixe et exports** : levée par la décision 1.
- **`conception-capacites.md`:70 et :217.** Le niveau « par défaut » est retenu. Le critère « s'exécute dans `/1` » se lit « s'exécute sur les cibles en service », parce qu'un paramètre exige `/2` (`moteur.js`:26-31). `settings/1` n'est requis que si un paramètre est déclaré. Le nom passe à `settings` (décision 8).
- **`metamodele.md`:143** : la liste de référence n'est pas « générée avec son écran », car cet écran est déclaré à la main (`gerer-salles/feature.json`:8). **`orientation.md`:121** et **`conception-primitives.md`:889** disent ce chantier différé. Ces trois documents seront mis à jour à la réalisation.
- **Trou voisin** : renommer un rôle ne réécrit pas `{ "hasRole": … }`. `parcourirExpression` ne signale que `var` et `rule` (`operateurs.js`:253-266), alors que le validateur contrôle ce rôle (`validateur-execution.js`:89-93). Le signal ajouté pour `setting` peut couvrir ce cas ; un test le confirmera.

**Affirmations de la note à corriger**

- « Le validateur vérifie le type » : il n'infère pas le type d'une expression (`validateur.js`:459). À l'exécution, une comparaison entre valeurs de natures différentes rend `false` **sans signal** (`evaluation.js`:76-86, 289-295). `type-operande` ne vaut que pour les opérateurs de la plateforme (l. 425). D'où un contrôle limité aux cas simples (section 10) ; le reste va en « Hors du champ ».
- « Les bornes sont l'enveloppe vérifiée » : seules les valeurs jouées le sont.
- « Le validateur avertit qu'un paramètre n'est exercé par aucun scénario » : tout avertissement devient une réserve (`chaine.js`:124-125). C'est donc une entrée du relevé.
- « 30 jours de congé par an » : c'est déjà une donnée par agent (`conges/.../data/soldes.json`:10, 16).
- Programme, chantier 5 : le seuil de `conges` est à `saisir-demandes/workflow.json`:115-121, et la configuration technique à `spring-react.md`:637-663.

## 3. Ce que ce chantier suppose

- **Des primitives** (faites jusqu'à l'étape 7) : `formatMinimal` (`resolution.js`:445-455) ; `capacitesRequises` (`primitives.js`:284) ; les rubriques connues (`moteur.js`:29-31 ; `ChargeurModele.java`:111) et `Modele.CAPACITES` (`Modele.java`:52) ; `VERSION_SYSTEME` (`Schema.java`:93) avec insertion sans écrasement (l. 283) ; la table dynamique des opérations de l'assistant (étape 8).
- **Des capacités** (réalisées avant) : `CAPACITES_DU_NOYAU`, le relevé, `capacite-non-activee`, `activations`, `NOTIONS_DIFFEREES`, et le renommage de `CAPACITES` (`primitives.js`:278) en `CAPACITES_D_EXECUTION` (`conception-capacites.md`:64). Une notion acceptée avant d'être exécutée s'inscrit au différé dans le même commit (l. 162). On l'évite parce que l'étape 1 livre ensemble le schéma, le validateur et la référence.
- **Du découpage de `controles.js`** : la famille nouvelle a son module (`FAMILLES`, `controles.js`:676). *Depuis le découpage (8 décembre 2026) : un module dans `src/fabrication/controles/` et une ligne au registre `FAMILLES_JOUEES` de `controles.js`, dont `FAMILLES` est dérivé ; voir [`fabrication.md`](fabrication.md), « Ajouter une famille ».*

## 4. Ce qu'est un paramètre

Une valeur **unique et typée** pour l'application, déclarée avec un défaut et des bornes, changée en service par un rôle sans refabrication, lue par une expression sans parcourir de relation. Ce n'est jamais un secret, car tout utilisateur connecté le lit.

| Nature | Exemple | Où | Changée par |
|---|---|---|---|
| Constante du modèle | `capacite` ≥ 1 | modèle | refabrication |
| **Paramètre applicatif** | seuil de 10 jours | `settings.json`, valeur en base | un rôle, en service |
| Donnée par enregistrement | `CategorieAchat.plafond` (`achats/domain.json`:40) | entité | droits d'entité |
| Liste de référence | `TypeSalle` | `referenceList` (`domain.schema.json`:111) | droits d'entité |
| Configuration d'exploitation | `DEFAR_REPRISE`, secret | variable (`spring-react.md`:637-663) | l'exploitant |

Un paramètre ne remplace pas une règle, il en devient l'argument : `{ "rule": ["plusDeJoursQue", { "seuil": { "setting": "seuilValidationDrh" } }] }`. Les paramètres d'appel sont évalués (`evaluation.js`:437).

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

- Le nom suit `^[a-z][A-Za-z0-9]*$`. `label`, `type` et `default` sont obligatoires ; `description` s'adresse à l'administrateur. `min` et `max` sont obligatoires pour les nombres, facultatifs pour `date`. `enum` nomme une énumération du module ; `unit` est un libellé.
- Depuis un autre module : `conges:seuilValidationDrh`, avec `dependsOn` et `uses: ["settings.seuilValidationDrh"]`, contrôlés comme une règle (`validateur.js`:996-1005).
- Droit, dans `roles.json` du **même** module : `"drh": { …, "settings": { "seuilValidationDrh": "write" } }`. Un rôle d'application en hérite par `includes`.

## 6. Usage

**Opérateur.** `{ "setting": "nom" | "module:nom" }`. L'argument est un texte écrit en clair, sinon `arite-operateur` (`validateur.js`:473). C'est un opérateur spécial à côté de `rule` (`operateurs.js`:229). `parcourirExpression` le signale par un type `parametre`, que lisent le validateur, le renommage et les références.

**Évaluation.** Les deux évaluateurs reçoivent une entrée de contexte `parametresApplicatifs: { "module:nom": valeur }` (`environnement`, `evaluation.js`:479 ; `Contexte.java`:20-21), remplie par `contexte()` (`moteur.js`:339-350). Un nom absent lève `ErreurEvaluation` `parametre-applicatif-inconnu`. La qualification passe par `reecritures` (`resolution.js`:67). L'opérateur entre dans `TRADUISIBLES` et `CONSTANTS`, des deux côtés (`SousEnsembleTraduisible.java`:16-21) ; il est donc admis dans le `filter` d'un client, comme `currentUser` (décision 2).

**Vecteurs** (`tests/vecteurs/README.md`:28) : lecture, seuil de part et d'autre, passage en paramètre de règle, nom absent (erreur), argument non littéral (refus), dans `expressions.json`. Dans `filtres.json` : `{ ">=": [{ "var": "soumiseLe" }, { "setting": "debutCampagne" }] }`, avec la valeur liée avant la requête.

| Lieu | Admis | Raison |
|---|---|---|
| `when` de transition, d'étape, d'abonnement, d'affichage ; règles `condition`, `validation`, `computation` ; `defaultExpr` ; contrainte `expr` ; `with` | oui | évalués en service (`moteur.js`:376, 482) |
| Règle `filter` d'écran, de liste, de `forEach` | oui | l'empreinte ne porte que le nom de la règle (`resolution.js`:350) |
| Filtres de rôle (`roles.schema.json`:73) et règles qu'ils appellent | **non** (`parametre-applicatif-dans-les-droits`) | des droits lisibles dans le modèle seul |
| `schedule` d'un `job` | **non**, pas de `timers/2` | le schéma n'admet ni expression ni `{ setting }` dans une périodicité : clés fermées, valeurs sous motif (`job.schema.json`, `$defs.schedule`) |
| `timeout`, délai d'escalade | **non** | une chaîne ISO (`workflow.schema.json`:180) ; un délai raccourci rattraperait d'un coup les relances (`workflow.js`:499-508) |
| `min`, `max`, `maxLength` d'attribut | **non** | publiés dans l'OpenAPI (`openapi.js`:41-44) ; une contrainte `expr` suffit |
| Modèles de notification | non, ici | ils ne lisent que l'enregistrement et trois variables (`execution.md`:434) |

## 7. Portée, moment, stockage

- **Valeur unique.** Une valeur par structure ajouterait une dimension au stockage sans changer l'opérateur.
- **Lue à l'évaluation, jamais figée.** Une garde voit la valeur courante (`workflow.js`:59). Une étape la lit à son ouverture (`workflow.js`:316). Un abonnement la lit à la livraison (`evenements.js`:143-146). Dans une cible, l'unité est **une lecture par transaction** : requête, réaction livrée, exécution d'un minuteur, passage des échéances d'un circuit. La référence, qui reconstruit son contexte à chaque évaluation (`moteur.js`:339-350) et ne s'exécute que sur un fil, s'y conforme.
- **Validation.** `setting` n'est pas un membre. Il n'entre donc pas dans « les membres qu'il cite » (`execution.md`:193), et `CITES` l'ignore pour l'étape d'un assistant (l. 454) sans passer à `null`. Une règle qui appelle une règle reste évaluée à chaque écriture.
- **Stockage.** Une ligne par paramètre, créée au premier changement et jamais effacée : `module`, `nom`, `valeur`, `est_defaut`, `version`, `modifie_par`, `modifie_le`. Revenir au défaut met `est_defaut` à vrai et incrémente la version. Sans ligne, `_version` vaut 0. **Journal** : une ligne par changement effectif (qui, quand, ancienne et nouvelle valeur, retour au défaut). C'est le premier journal d'écriture, car l'audit ne garde que le dernier auteur (`execution.md`:55).
- `execution.md` dira ces quatre points.

## 8. Modèle résolu, API, client, `spring-react`

**Modèle résolu.** Une rubrique `settings` (`{ "module:nom": { module, label, description, type, default, min?, max?, enum?, unit? } }`) se place après `subscriptions`, avec les primitives. `capacitesRequises` y ajoute `settings/1` si elle n'est pas vide, d'où `/2`. Les droits vont dans `moduleRoles`. À tenir : `RUBRIQUES`, `CAPACITES_D_EXECUTION`, `RUBRIQUES_2`, `Modele.CAPACITES` et `modele-resolu.md`.

**Contrat d'API.** Les routes, la clé de `/api/meta/app` et les chemins de l'OpenAPI n'existent que si le modèle déclare des paramètres (sinon `404` « chemin inconnu », clé absente, OpenAPI d'un `/1` inchangée).

| Route | Effet |
|---|---|
| `GET /api/settings` | tous les paramètres, pour tout utilisateur connecté : définition, valeur, `isDefault`, `editable`, `_version` |
| `PUT /api/settings/{module}/{nom}` `{ value, _version }` | modifie la valeur |
| `DELETE /api/settings/{module}/{nom}` `{ _version }` | revient au défaut |
| `GET /api/settings/{module}/{nom}/history` | journal de ce paramètre, paginé, auteurs en `{ login, label }` ; exige `write` (`403`) |

**Ordre des contrôles en écriture**, calqué sur `contrat-api.md`:180-185 :
1. paramètre inconnu (`404`) ;
2. corps qui n'est pas un objet (`400`) ;
3. droit `write` absent (`403`) ;
4. `_version` qui ne correspond plus (`409`, `conflict`). La ligne est verrouillée dès le contrôle 3 : `INSERT … ON CONFLICT DO NOTHING`, puis `SELECT … FOR UPDATE`. De deux premiers `PUT` simultanés, le second rend `409`, jamais `500` ;
5. type, bornes ou code (`422`).

Une valeur et un `isDefault` inchangés rendent `200` sans écriture ni journal.

`/api/meta/app` gagne `settings`, la liste des paramètres que l'utilisateur peut modifier ; elle décide de l'entrée de menu. `POST /api/essai/reinitialiser` (`contrat-api.md`:419) accepte `settings: { "module:nom": valeur }`, contrôlé comme un `PUT`, et vide les valeurs et le journal.

**Client web.** Page générique `/parametres` à côté de `/taches` (`App.tsx`:161), visible si `settings` n'est pas vide : formulaire selon le type et les bornes, journal. Le client n'évalue aucune expression.

**`spring-react`.** Tables `defar_parametre` et `defar_parametre_journal`, à la version suivante de `VERSION_SYSTEME`. **Pas de cache** : la valeur est lue une fois par transaction (section 7), comme l'annuaire (`contrat-api.md`:23), ce qui garde la cohérence entre instances sans invalidation.

## 9. Capacité

- **Descripteur** (`CAPACITES_DU_NOYAU`, forme de `conception-capacites.md`:99-105) : `label` « Paramètres applicatifs » ; `level: "default"` ; `description` « Des valeurs du modèle qu'un rôle change en service, sans refabrication » ; `execution: ["settings/1"]` ; `requires: []`. `exploitation` contient deux phrases : « Les valeurs modifiées sont gardées en base et journalisées ; elles survivent aux mises à jour du modèle, sauf renommage non tracé ou valeur devenue invalide, qui revient au défaut. » et « Les valeurs sont lisibles par tout utilisateur connecté. » Usage : `settings.json` non vide ou opérateur `setting`.
- **Relevé** : une rubrique `releve.parametresApplicatifs` (`[{ parametre, lu, modifiablePar, exerce }]`) étend la décision 4 des capacités (`conception-capacites.md`:132-139). Elle signale un paramètre jamais lu, qu'aucun rôle n'écrit, ou qu'aucun scénario n'exerce hors de son défaut.
- **Désactivation** : tout usage donne `capacite-non-activee`. **Différé** : rien à inscrire (section 3).

## 10. Outillage

**Validation** (`src/validateur-parametres.js`, sur le modèle de `validateur-agregats.js`) :

| Code | Gravité | Quand |
|---|---|---|
| (schéma) | erreur | forme, nombre sans bornes, `default` du mauvais type |
| `parametre-applicatif-hors-bornes` | erreur | `min > max`, défaut hors bornes, valeur hors bornes dans les `settings` d'un scénario ou dans une étape **sans** `refused` |
| `parametre-applicatif-type-incompatible` | erreur | `setting` comparé (`==`, `<`, `in`…) à un littéral, ou à une `var` d'un attribut typé, de nature différente |
| `reference-inconnue` (existant) | erreur | `setting`, droit de rôle ou `enum` vers un nom absent (`validateur-execution.js`:92) |
| `dependance-non-declaree`, `absent-de-uses` (existants) | erreur, avertissement | `module:nom` (`validateur.js`:996-1000) |
| `parametre-applicatif-non-exporte` | erreur | comme `regle-non-exportee` (l. 1005) |
| `parametre-applicatif-dans-les-droits` | erreur | `setting` atteint depuis un filtre de rôle |

**Renommage.** Une sorte `settings` entre dans `REFERENCES_NOYAU` (`references.js`:37) et `sorteDeFichier`, avec les motifs `/settings/*`, `/roles/*/settings/*`, `/exports/settings/*` et `/scenarios/*/settings/*`. Le signal `parametre` couvre toutes les expressions. Le genre `parametre` entre dans `renommer` (`edition.js`:291) et dans la trace (`fabrication/renommages.js`:17).

**Comparaison.** `COMPARATEURS.settings` (`comparaison.js`:264), `GENRES` (l. 32) et `decrireLieu` (`lieux.js`:234) produisent des phrases comme « paramètre … ajouté (10, de 1 à 60) », « défaut passé de 10 à 15 », « la DRH peut désormais le modifier ».

**Assistant.** `ajouterParametre`, `modifierParametre`, `supprimerParametre` (refusée tant qu'une expression le lit), `accorderParametre` et `retirerParametre` entrent dans `PARAMETRES` et `OBLIGATOIRES` (`outils.js`:29, 80). `exporter` (`edition.js`:378) accepte le genre.

**Studio** (après le 14) : une entrée « Paramètres » sous « Modèle » (`interface.js`:55-59) et une colonne dans la matrice des droits. *Fait au chantier 14 (9 décembre 2026, [`conception-studio-echelle.md`](conception-studio-echelle.md), décisions 8 et 12, étape 5) : l'entrée « Paramètres », présente dès qu'un module déclare un paramètre, ouvre une fiche par paramètre (libellé, type, bornes, défaut, rôles qui le modifient) ; la colonne « Paramètres » est dans la matrice d'un module, dont les rôles sont en lignes, et dans la revue ; la matrice transverse des rôles applicatifs n'en porte pas.*

## 11. Chaîne

- **Scénarios.** Un scénario peut porter `settings: { nom: valeur }`, comme `services` (`scenarios.schema.json`:71-77), appliqué à la réinitialisation. Une étape `{ "as": "drh", "setting": "seuilValidationDrh", "value": 15 }` se joue par l'API, avec `refused` (`forbidden`, `range`, `conflict`, l. 184). `covers` admet `settings.<nom>` (l. 61). Le jeu d'essai part des défauts.
- **Contrôles dérivés**, famille `parametres-applicatifs` :
  - matrice persona × paramètre ;
  - refus à borne − 1, à borne + 1 et sur un mauvais type ;
  - relecture, journal, retour au défaut et `_version` ;
  - **effet** : chaque paramètre lu par un `when` d'affichage ou de transition, ou par le filtre d'une liste d'écran, est posé à son `min` puis à son `max`, et `_allowed` ou la liste sont comparés à la référence.

  Chaque contrôle est vérifié par mutation : droit retiré, borne élargie, journal non écrit, opérateur qui lit le défaut.
- **Bon.** Une section « Paramètres applicatifs » sur le modèle de `decrirePrimitives` (`bon-primitives.js`:83) donne le libellé, le type, les bornes, le **défaut livré**, les **rôles qui le modifient** et les valeurs jouées ; elle reprend le relevé et dit que les valeurs sont lisibles par tous. Une réserve s'ajoute si un paramètre est lu par une validation : « l'abaisser peut bloquer l'écriture d'enregistrements existants ». « Hors du champ » (`chaine.js`:31-38) reçoit quatre lignes : valeurs non jouées ; effet d'une valeur changée sur une étape, une validation, un abonnement ou un minuteur, vérifié par les seuls scénarios ; comparaisons de natures différentes non détectées ; libellés qui recopient une valeur.

## 12. Migration (chantier 8)

**Fait ici.** L'insertion se fait sans écrasement : une valeur modifiée survit à une nouvelle version (`spring-react.md`:540-546). `Migration.java` compare les rubriques `settings`. Il ne produit **aucun « À DÉCIDER »** : un défaut changé, un paramètre retiré (ligne gardée, ignorée) ou une valeur devenue invalide (décision 9) donnent un « À SAVOIR » (l. 38-40). Un renommage tracé produit un `UPDATE` de la clé par `Correspondance.java`.

**Reste au chantier 8** : porter ces décisions hors du code de la cible. **Risque** : la trace vit sous `.defar/`, que git ignore (`.gitignore`:11). Sans elle, un renommage devient un retrait plus un ajout, et la valeur en service revient au défaut.

## 13. Seuils des applications de référence

Ce chantier ne modifie que `conges`. `gestion-salles` et `suivi-achats` restent en `/1`, avec leurs candidats laissés tels quels : 50 et 20 participants (`reserver-salle/workflow.json`:69) ; les montants de `demander-achat/workflow.json`:98, 115, 120 ; le 1 000 000 écrit deux fois (`demander-achat/rules.json`:113, 127).

**Démonstrateur** (étape 4) : le seuil de 10 jours ouvrés (`conges/.../saisir-demandes/workflow.json`:115-121), le droit de la DRH, et deux scénarios ajoutés. Dans le premier, la DRH abaisse le seuil, et une demande de 9 jours passe par elle. Dans le second, un agent essaie et reçoit `forbidden`. Les textes qui recopient un seuil (`conges/.../roles.json`:58) deviennent faux sans signal ; le bon le dit.

## 14. Compatibilité et ordre de réalisation

**Compatibilité.** Sans `settings.json`, le modèle résolu est identique octet pour octet (`gestion-salles`, `suivi-achats` en `/1` ; `epreuve-primitives` en `/2`) ; routes, méta, OpenAPI et coquille sont inchangées ; zéro anomalie sur les quatre projets.

**Ordre** (décision 10). Chaque étape sort avec une CI verte. La CI fabrique `conges` sur `spring-react` (`ci.yml`:138), et le socle refuse une capacité qu'il ne connaît pas (`ChargeurModele.java`:74-78). Le socle précède donc le démonstrateur, comme pour les primitives (étape 6, puis 7).

1. **Spécification, validation et référence, en un commit** : `metamodele.md`, `schemas.md`, `validateur.md`, `execution.md`, `contrat-api.md` ; schéma, `exports.settings`, `roles.settings` ; validateur, opérateur, signal, descripteur, relevé ; contexte, vecteurs, rubrique, routes, journal, réinitialisation, scénarios. Sortie : une anomalie par mutation, vecteurs verts, `/1` identique.
2. **Chaîne** : famille par mutation, section du bon, « Hors du champ ». Sortie : verdicts inchangés.
3. **`spring-react`** : tables, opérateur Java, routes, migration, essayés sur un modèle de test du socle ; `cibles/spring-react/AVANCEMENT.md`. Sortie : vecteurs et tests du socle verts.
4. **Démonstrateur `conges`**, modèles embarqués régénérés. Sortie : rang 2 conforme sur `reference` et sur `spring-react` ; une valeur changée survit à une montée de version.
5. **Client web** : `/parametres` (vitest, Playwright) ; `clients/web/AVANCEMENT.md`.
6. **Outillage et documents** : renommage (et `hasRole` si le test le confirme), comparaison, assistant, studio ; `edition.md`, `assistant.md`, `studio.md`, `orientation.md`:121, `conception-primitives.md`:889, `conception-capacites.md`:70 et :217.

## 15. Tests attendus

- **Schéma** : cas valides (entier borné, `enum`, `date` sans bornes) ; cas invalides (nombre sans `min`, `text`, `duration`, nom mal formé, `default` absent).
- **Validateur**, par mutation de gestion-salles, une anomalie par cas : défaut hors bornes ; `setting` inconnu ; `setting` comparé à un littéral d'une autre nature ; `setting` dans un filtre de rôle, puis à travers une règle appelée ; paramètre non exporté ; droit vers un paramètre absent ; argument non littéral ; `activations.settings: false` avec un usage ; étape `refused: range` acceptée.
- **Référence** :
  - droits `write` et absent ;
  - `422` aux bornes ;
  - `409` sur un `_version` périmé, y compris pour `DELETE` ;
  - journal et retour au défaut ;
  - étape ouverte après un changement ;
  - seuil abaissé : la modification d'un membre cité est refusée en `422`, celle d'un membre non cité passe ;
  - réinitialisation.
- **Résolution** : `/1` identique sans paramètre ; sinon `/2` avec `settings/1` ; qualification.
- **Édition** : renommage dans les expressions, `roles.json`, `exports` et scénarios ; refus de supprimer un paramètre lu.
- **`spring-react`** :
  - filtre avec valeur liée ;
  - deux premiers `PUT` simultanés (`409`) ;
  - deux instances ;
  - valeur changée entre deux réactions d'un même lot ;
  - migration : défaut changé, bornes resserrées (retour au défaut journalisé), renommage tracé.

## 16. Hors champ et points douteux

**Hors champ** :
- valeur par structure ;
- date d'effet ;
- valeur figée par demande ;
- délai variable et opérateur `addDays` (à proposer à part, traduisible, avec ses vecteurs) ;
- paramètre dans les droits, une périodicité, un délai d'étape, une borne d'attribut ou un modèle de notification ;
- valeurs confidentielles ;
- types `text`, `duration` et référence ;
- transport des valeurs entre environnements ;
- `dotnet-react`, en pause.

**Points douteux** :
- Pas de cache dans `spring-react` : à mesurer au rang de charge (chantier 10).
- Le refus transitif dans les droits suppose de suivre les règles appelées depuis un filtre de rôle, `with` compris. Ce parcours sera confirmé à l'étape 1.
- Le contrôle de type ne voit que les cas simples. Une comparaison à travers une règle ou un calcul reste silencieuse.

## 14 (suite). Notes de réalisation

Ces notes complètent la section 14. Elles sont placées après la section 16 pour ne pas déplacer les lignes 1 à 245, que d'autres documents citent par numéro.

### Étape 1 réalisée

Réalisée le 8 décembre 2026 : spécification (`metamodele.md`, « Paramètres applicatifs » ; `schemas.md` ; `validateur.md` ; `execution.md` ; `contrat-api.md` ; aussi `modele-resolu.md`, `scenarios.md`, `expressions.md` et `tests/vecteurs/README.md`), schéma `schemas/settings.schema.json`, `exports.settings`, rubrique `settings` de `roles.json`, `settings` dans `activations` et `settings/1` dans les capacités d'exécution, étape et `settings` des scénarios ; chargement (`src/projet.js`) ; opérateur `setting` (`src/operateurs.js`, `src/evaluation.js`, signal `parametre`) ; validateur (`src/parametres.js`, `src/validateur-parametres.js`) ; capacité `settings` et relevé (`src/capacites.js`) ; résolution (`src/resolution.js`, `src/primitives.js`) ; référence (`src/execution/parametres.js`, branché dans `moteur.js`, `api.js`, `meta.js`, `openapi.js`) ; exécuteur de scénarios. Tests : `tests/validateur-parametres.test.js` (une anomalie par mutation de gestion-salles), `tests/execution-parametres.test.js` (API, effet immédiat, réinitialisation, absence sans paramètre), `tests/vecteurs/parametres.json` rejoué par `tests/evaluation.test.js`, cas de schéma sous `tests/valides/` et `tests/invalides/`. Le modèle résolu des projets sans paramètre est inchangé (comparaison octet pour octet avec les modèles embarqués de `spring-react`) ; les cinq projets de référence restent sans anomalie et leurs scénarios verts.

Le point douteux « refus transitif » (section 16) est confirmé : le parcours suit l'expression du filtre, les règles appelées du module et des dépendances, leurs `expr`, `rule` et `with`, et les paramètres d'appel, de proche en proche, sans boucler.

**Écarts de réalisation**

1. **Vecteurs dans un fichier à part.** Les vecteurs de `setting` vivent dans `tests/vecteurs/parametres.json` (listes `expressions` et `filtres`), et non dans `expressions.json` et `filtres.json` (section 6) : le socle `spring-react` rejoue ces deux fichiers en entier, et un opérateur qu'il ne connaît pas encore les ferait échouer jusqu'à l'étape 3. Le fichier ajoute un champ `regles` (registre `nom → expression`) pour le passage en paramètre de règle. L'étape 3 les rejoue côté Java ; on pourra alors les fondre dans les deux fichiers communs.
2. **Codes des refus de valeur.** La section 8 dit « type, bornes ou code (`422`) » sans code d'erreur : un mauvais type ou un code d'énumération inconnu donne `{ "path": "value", "code": "format" }`, une valeur hors bornes `{ "path": "value", "code": "range" }`, comme le motif `range` de la section 11. `null` est toujours refusé (`format`). Une étape de scénario attend donc `refused: "format"` pour un mauvais type.
3. **`_version` facultatif.** Comme pour un enregistrement, un `PUT` ou un `DELETE` sans `_version` n'est pas contrôlé en version ; le corps d'un `DELETE` est facultatif (absent, il vaut `{}`). La section 8 écrit `{ value, _version }` et `{ _version }` sans dire si la version est exigée.
4. **Étape `setting` : champ `version`.** La section 11 prévoit le refus `conflict` sans dire comment une étape provoque une version périmée. L'étape lit la `_version` courante par `GET /api/settings` avant son `PUT` ; un champ facultatif `version` la remplace, ce qui permet de jouer un conflit.
5. **Valeurs d'un scénario.** Une valeur du mauvais type ou hors de l'énumération dans les `settings` d'un scénario ou dans une étape sans `refused` est rapportée, elle aussi, comme `parametre-applicatif-hors-bornes` (la section 10 ne nomme que les bornes). Un paramètre aux bornes incohérentes (`min > max`) n'est jugé qu'une fois, sur sa déclaration.
6. **Ordre des contrôles d'une lecture inter-modules.** `parametre-applicatif-non-exporte` est contrôlé avant `absent-de-uses`, pour qu'un paramètre non exporté ne donne qu'une anomalie. L'anomalie d'une expression porte le chemin de l'opérateur (`…/<=/1`), pas celui de son argument.
7. **Place et forme de la rubrique résolue.** `settings` vient après `timers` et `services` (présents même vides en `/2`), donc « après `subscriptions`, avec les primitives » ; elle est absente quand le projet ne déclare aucun paramètre, même en `/2`, pour que `epreuve-primitives` reste identique. Chaque définition porte `module`, et non `name` (la clé `module:nom` le donne) ; l'API sert `id`, `module` et `name`.
8. **Réinitialisation refusée.** Des `settings` invalides à `POST /api/essai/reinitialiser` (paramètre inconnu, type, bornes, code) donnent `400` sans rien réinitialiser, comme des `services` invalides, et non `422` comme un `PUT` : la section 8 dit « contrôlé comme un `PUT` » pour les contrôles, le statut suit les autres refus de cette route.
9. **Journal.** `GET …/history` rend le plus récent d'abord, paginé comme les tâches (`page`, `size`, `total`) ; `before` et `after` sont les valeurs effectives (le défaut pour un retour au défaut). Un changement du système aurait `by: { login: null, label: "Système" }` ; aucune voie ne l'emploie encore.
10. **Relevé.** `releve.parametresApplicatifs` n'existe que si le projet déclare au moins un paramètre (sans quoi le relevé des projets de référence changerait) ; `modifiablePar` nomme des rôles de module qualifiés.
11. **Contrôle de type.** Un paramètre `date` comparé à un attribut `datetime` est signalé (`parametre-applicatif-type-incompatible`) : une date et un instant sont de natures différentes ([`expressions.md`](expressions.md), « Nature d'une chaîne »).
12. **Effets hors du périmètre de l'étape.** La cible de référence de la fabrication déclare d'office les capacités d'exécution de la référence, `settings/1` comprise (les attendus de `tests/fabrication-primitives.test.js` sont mis à jour) ; `ROUTES_GARDEES` (`src/fabrication/bon-capacites.js`) reçoit une entrée `settings`, exigée par le test « chaque capacité du noyau a ses routes gardées » ; sa formulation sera revue à l'étape 2 (section du bon). Les tests de l'assistant, du studio et des messages de capacités listent désormais `settings` parmi les capacités du noyau.
13. **Codes d'évaluation.** `expressions.md` dit que les mises en œuvre emploient les mêmes codes ; `parametre-applicatif-inconnu` n'existe encore que dans la référence : l'évaluateur Java le reçoit à l'étape 3.

**Reste pour l'étape 2** : famille de contrôles dérivés `parametres-applicatifs` (module sous `src/fabrication/controles/` et ligne au registre), section « Paramètres applicatifs » du bon et réserve des validations, quatre lignes de « Hors du champ ». **Plus tard** : `spring-react` (étape 3 : tables, opérateur Java, routes, migration, vecteurs de `parametres.json`), démonstrateur `conges` (étape 4), page `/parametres` du client (étape 5), renommage, comparaison, assistant et studio (étape 6 ; le signal `parametre` est déjà émis par `parcourirExpression`).

### Étape 2 réalisée

Réalisée le 8 décembre 2026 : famille de contrôles dérivés `parametres-applicatifs` (`src/fabrication/controles/parametres.js`, une ligne au registre `FAMILLES_JOUEES` de `src/fabrication/controles.js`, avant `reference`), réinitialisation étendue par la clé nommée `settings` (`reinitialiser` et `reinitialiserReference`, `src/fabrication/controles/contexte.js`, envoyée seulement si elle est donnée), section « Paramètres applicatifs » du bon (`src/fabrication/bon-parametres.js`, rendue par `bon.js` après « Services et traitements planifiés », branchée dans `chaine.js` avec le relevé du rang 0), réserves et quatre lignes de « Hors du champ » ; [`fabrication.md`](fabrication.md) est à jour (tableau des familles, mutations, format du bon, réserves, « Hors du champ », sous-section « Paramètres applicatifs »). Tests : `tests/fabrication-parametres.test.js` (17 cas), sur gestion-salles chargée en mémoire avec cinq paramètres (un seuil lu par une condition d'affichage, un plafond lu par la garde d'une transition à travers `capaciteMax` et par une validation, un minimum lu par le filtre d'une liste d'écran, un booléen et une énumération que rien ne lit) : moteur intact (avec et sans oracle), et une mutation par contrôle — droit `write` retiré, droit `write` accordé à tort, borne élargie, journal non écrit, version qui n'avance pas, opérateur `setting` qui lit le défaut (vu par l'effet, avec un oracle seulement), valeurs de réinitialisation ignorées ; section, réserves et « Hors du champ » du bon ; une fabrication complète sur la cible `reference` d'une copie de gestion-salles à un paramètre (six rangs réussis, famille jouée). Bons de la cible `reference` des cinq applications : verdicts, rangs et résumés inchangés (aucune ne déclare de paramètre ; `conges` en déclarera à l'étape 4).

**Écarts de réalisation**

1. **Effet seulement avec un oracle.** La section 11 dit « comparés à la référence » : la partie « effet » se joue, comme la famille `reference`, seulement quand la chaîne fournit un oracle, donc pour une vraie cible ; sur la cible `reference`, les trois autres parties se jouent seules. La mutation « opérateur qui lit le défaut » n'est donc vue qu'avec un oracle (test explicite des deux cas).
2. **Extrêmes hors des nombres.** « Posé à son `min` puis à son `max` » ne vaut que pour les nombres et les dates bornées. Un booléen est posé à faux puis vrai, une énumération à son premier puis son dernier code, une date sans borne au défaut décalé d'un an de part et d'autre.
3. **Lieux d'effet.** Un paramètre compte comme lu par un `when` d'affichage, une garde de transition ou le filtre d'une liste d'écran s'il y est atteint de proche en proche à travers les règles appelées (opérateur `rule`, règles `call` et leur `with`). Ce qui est comparé : les conditions d'affichage de l'écran (`POST …/conditions`, brouillon vide puis dix enregistrements au plus, reconnus par leurs valeurs chez les deux applications), la liste de l'entité du circuit avec `_allowed`, la liste filtrée par la règle de l'écran (`filter={"rule": …}`). Le `when` d'une étape d'approbation n'est pas mesuré ici : il relève de « Hors du champ » (ligne 2), comme la section 11 le dit.
4. **Contrôles ajoutés.** Au-delà de la section 11 : `401` sans authentification ; `/api/meta/app` qui annonce exactement les paramètres modifiables ; journal lisible (vide) avec le droit ; refus d'un nombre non entier pour un entier et d'un code inconnu pour une énumération ; bornes comprises acceptées ; valeur et version inchangées après les refus ; même valeur sans écriture ni journal ; relecture par chaque persona ; valeur posée à la réinitialisation relue (sans quoi l'effet ne prouverait rien).
5. **Textes qui recopient un seuil.** La section 13 demande que le bon le dise. Outre la ligne générale de « Hors du champ », le bon relève, en réserve et dans `recopies`, les textes du modèle résolu qui écrivent la valeur livrée d'un paramètre numérique **suivie de son unité** (« 10 jours ouvrés ») ; sans unité, rien n'est cherché, un nombre seul se trouvant partout. Sur l'essai de gestion-salles, la description du rôle du directeur (« plus de 50 participants ») est relevée.
6. **Réserve des validations.** « Lu par une validation » : une règle `validation` qui le lit de proche en proche, ou une contrainte d'entité. La réserve reprend la phrase de la section 11 et la conséquence de la décision 6 (jugée à la prochaine écriture d'un enregistrement dont un membre cité change, à toute écriture si la validation appelle une règle), avec « le relever, pour un minimum ».
7. **Section « Services et traitements planifiés ».** Un modèle qui ne déclare que des paramètres est un `/2` : `decrirePrimitives` y produit sa section avec la seule capacité `settings/1`, sans service ni minuteur. Laissé tel quel, et dit dans `fabrication.md`.
8. **`ROUTES_GARDEES.settings` vide.** La formulation laissée à l'étape 1 se contredisait (« routes toujours servies », « aucune ne l'est »). Désactiver `settings` interdit tout paramètre, donc les routes et la page `/parametres` n'existent pas : l'entrée est vide, l'état du bon dit « rien n'en reste dans l'application », sans ligne « Hors du champ » ; la comparaison (`src/comparaison.js`) le dit de même. La clé reste, pour le test « chaque capacité du noyau a ses routes gardées ».
9. **Défaut de l'étape 1 relevé par la famille.** Sur la cible `reference` jouée par HTTP, `DELETE /api/settings/…` avec une version périmée rendait `200` : le serveur d'essai (`src/execution/serveur.js`) ne lisait pas le corps d'un `DELETE`. Il le lit désormais (facultatif, `null` s'il est vide), et `PUT` entre dans `access-control-allow-methods`. À retenir pour l'étape 3 : le socle `spring-react` devra lire ce corps.

**Reste pour l'étape 3** : `spring-react` (tables, opérateur Java et `parametre-applicatif-inconnu`, routes dont le corps facultatif de `DELETE`, migration, vecteurs de `tests/vecteurs/parametres.json`), où la famille se jouera avec l'oracle, effet compris. **Plus tard** : `conges` (étape 4, dont le texte de `roles.json`:58 que le bon relèvera), client web (étape 5), outillage (étape 6).

### Étape 3 réalisée

Réalisée le 8 décembre 2026 : socle `spring-react` ([`cibles/spring-react.md`](cibles/spring-react.md), « Paramètres applicatifs » et « Migrations » ; `cibles/spring-react/AVANCEMENT.md`, section du même nom). Modèle (`Modele.parametres`, `RoleModule.parametres`, `settings/1` connue du socle et déclarée par `cible.js`) ; tables `defar_parametre` et `defar_parametre_journal` (version 5 des tables du système) ; opérateur `setting` dans l'évaluateur Java et la traduction des filtres en SQL, valeur liée ; service `moteur/ParametresApplicatifs` et routes `GET /api/settings`, `PUT` et `DELETE /api/settings/{module}/{nom}`, `GET …/history`, clé `settings` de la méta, schémas de l'OpenAPI, `settings` de la réinitialisation ; migration (`migrations/ParametresEnMigration`) : retour au défaut journalisé « Système » d'une valeur devenue invalide, « À SAVOIR » pour un défaut changé ou un paramètre retiré, renommage tracé. Tests Java : `VecteursParametresTest` (28), `VecteursFiltresSqlTest` (+5), `MigrationDesParametresTest` (9), `ParametresApplicatifsTest` (11) ; socle 1311 tests, 0 échec (1258 avant). `npm test` 2872 tests, 0 échec ; cinq applications de référence valides, scénarios verts ; modèles embarqués identiques (19 sur 19). Fabrication sur `spring-react` d'une copie de gestion-salles aux paramètres de `tests/projets/parametres.js` : rangs 0 à 5 verts, famille `parametres-applicatifs` 206 contrôles sur 206 avec l'oracle, effet compris.

**Écarts de réalisation**

1. **Vecteurs de filtres.** Les `filtres` de `tests/vecteurs/parametres.json` portent désormais sur l'entité `Reservation` et les données de `filtres.json` (jour, participants, demandeur, urgente, statut), avec des paramètres d'un module `vecteurs`, au lieu de `soumiseLe` : le socle les rejoue par `VecteursFiltresSqlTest` sur les tables de ce modèle. Deux cas ajoutés (booléen, code d'énumération). Les vecteurs restent dans `parametres.json` (écart 1 de l'étape 1) ; les fondre dans `expressions.json` et `filtres.json` est laissé à une relecture, rien ne l'exige.
2. **Lecture paresseuse.** « Lu au moment de l'action » (décision 3) : les valeurs sont lues à la première consultation dans la transaction, puis fixes jusqu'à sa fin ; une transaction qui ne lit aucun paramètre ne fait aucune requête. Une réaction d'un lot qui lit un paramètre changé entre-temps par une autre transaction voit la valeur du début de sa propre transaction (test dédié). Un `PUT` invalide la valeur gardée par sa transaction.
3. **Verrou.** Le premier changement d'un paramètre insère une ligne de version 0 (`ON CONFLICT DO NOTHING`) puis la verrouille (`FOR UPDATE`) ; tout refus l'annule. Un `DELETE` d'un paramètre jamais changé n'écrit rien. Deux premiers `PUT` concurrents donnent `200` et `409`, jamais `500`.
4. **Corps de tout `DELETE` lu.** Le contrôleur lit désormais le corps de toutes les routes `DELETE` (écart 9 de l'étape 2) ; un corps qui n'est pas du JSON donne `400` aussi sur la suppression d'un enregistrement, comme le serveur d'essai de la référence. CORS admet `PUT`.
5. **Tables pour toute application.** La version 5 des tables du système n'est pas conditionnée aux paramètres : la prochaine migration de toute application crée les deux tables, vides si le modèle n'en déclare pas. Plus simple qu'un schéma du système qui dépendrait du modèle, et sans effet sur l'API (routes, clé de la méta et schémas de l'OpenAPI absents sans paramètre).
6. **Migration d'une définition resserrée.** Elle écrit toujours deux instructions automatiques (ligne de journal « Système » puis retour au défaut), même si aucune valeur en service n'est invalide : la migration produit donc un fichier, rejouable sans effet. Un entier devenu décimal ou montant, un décimal devenu montant ou l'inverse ne sont pas des resserrements. L'identifiant du journal vient de `gen_random_uuid()` (PostgreSQL 13 et plus ; le Compose emploie PostgreSQL 16). La comparaison des dates bornées se fait en `COLLATE "C"`.
7. **Renommage tracé : seul le socle est prêt.** Le genre `parametre` de `defar-renommages/1` est lu par `Renommages` et rejoué par `Correspondance` (ambiguïté écartée, comme pour les attributs), mais la chaîne ne le produit qu'à l'étape 6 : d'ici là, un paramètre renommé est retiré puis ajouté, et sa valeur revient au défaut avec « retiré » annoncé, sauf trace passée par `--renommages`.
8. **Journal paginé en mémoire**, comme les tâches (`Routeur.paginer`) ; un paramètre a peu de changements.
9. **Fixture partagée.** Les paramètres d'essai de l'étape 2 passent de `tests/fabrication-parametres.test.js` à `tests/projets/parametres.js` (`avecParametres`) ; `avecParametresDuSocle` y ajoute `seuilPreparation`, lu par le `when` d'un abonnement, pour l'épreuve du lot. Le modèle de test du socle en est résolu par `cibles/spring-react/outils/modele-parametres.mjs`.
10. **Pas de lecture défensive.** Une valeur stockée devenue invalide n'est pas recontrôlée à la lecture : la migration est la seule garde (décision 9), comme dans la référence.

Le point douteux « pas de cache » (section 16) reste ouvert : la lecture paresseuse en borne le coût à une requête par transaction qui lit un paramètre ; à mesurer au rang de charge (chantier 10).

**Reste pour l'étape 4** : démonstrateur `conges` (paramètres, scénarios ajoutés, texte de `roles.json`:58 relevé par le bon), où la famille se jouera sur une application de référence et sur `spring-react`. **Plus tard** : page `/parametres` du client web (étape 5) ; outillage (étape 6), dont la production du genre `parametre` dans la trace des renommages (`src/fabrication/renommages.js`).

### Relecture de l'étape 3

Faite le 8 décembre 2026 : neuf remarques des relecteurs, toutes traitées (sept corrigées, test rouge avant, vert après ; une écartée en code et écrite au contrat ; une corrigée dans la documentation).

1. **Refus dans les droits contourné par un attribut calculé (corrigé).** Un filtre de rôle qui citait un attribut calculé lisant un `setting` passait le validateur ; la référence changeait alors les droits par une valeur en service, et `spring-react` refusait la liste en `500`. Le parcours de `parametre-applicatif-dans-les-droits` (`src/validateur-parametres.js`) suit désormais les attributs calculés que cite le filtre, de proche en proche : de l'entité filtrée, au bout d'un chemin de relations (`salle.grande`), sur les éléments d'une liste quand la liste est une relation (`some`, `all`…), et à travers les règles appelées (sur l'entité déclarée de la règle). Le message nomme la chaîne (« à travers la règle « reservations:grandes », puis l'attribut calculé « Salle.grande » »). Une variable d'élément de liste dont l'entité n'est pas connue n'est pas suivie (pas de faux refus par homonymie, test dédié).
2. **Date et montant non gardés sur `spring-react` (corrigé).** `avecParametresDuSocle` (`tests/projets/parametres.js`) gagne `ouverturePlanning` (date bornée, lue par le filtre du planning, traduit en SQL avec la valeur liée) et `tarifParticipant` (montant, lu par une condition d'affichage, calcul décimal). `cibles/spring-react/outils/modele-parametres.mjs` écrit aussi `parite.json` : 40 requêtes jouées par la référence (refus `format` et `range` d'une date — 2027-02-30, 2023-02-29, 2027-1-01, un instant, 20270101, `null`, texte vide, booléen —, bornes ± 1 jour, bornes comprises, version et `409`, retour au défaut, journal, filtre aux extrêmes ; refus d'un montant — « 0.5 », « 2,5 », booléen, `null`, −0,01, 500,01, 1 000 000,01 —, 1e-7, 1.0000001, bornes ; réinitialisation refusée puis acceptée), que `ParametresApplicatifsTest` rejoue à l'identique (statuts et réponses ; une liste par ses enregistrements affichés). La famille `parametres-applicatifs`, jouée sur `spring-react` avec l'oracle, mesure leur effet.
3. **Journal d'un paramètre fixé à son défaut (écarté en code, écrit au contrat).** Un `PUT` de la valeur par défaut sur un paramètre jamais changé écrit bien une ligne et une entrée `{ before: 200, after: 200, reset: false }` : `isDefault` change, ce que la section 8 compte comme changement effectif (« une valeur et un `isDefault` inchangés rendent `200` sans écriture »), et ne rien écrire ferait perdre l'information. L'entrée est sans ambiguïté : une valeur posée et renvoyée inchangée n'écrivant rien, `before` égal à `after` avec `reset` faux ne se lit que comme « valeur fixée : le paramètre ne suit plus le défaut ». [`contrat-api.md`](contrat-api.md) le dit, et le client (étape 5) la présentera ainsi. Tests : référence (`tests/execution-parametres.test.js`) et `spring-react` (`fixerAuDefautUnParametreJamaisChangeSeLitAuJournal`). Aucun champ ajouté au journal.
4. **`metamodele.md`, liste de référence (corrigé).** La phrase « générée avec son écran d'administration » (section 2) est corrigée : l'écran se déclare dans une fonctionnalité (`type-salle-list`, `gerer-salles/feature.json`). Restent `orientation.md`:121 et `conception-primitives.md`:889, à l'étape 6.
5. **Référence à trois segments (corrigé).** `{ "setting": "achats:plafond:x" }` passait le validateur et faisait échouer l'évaluation en `500`. `resoudreParametre` refuse toute référence qui ne suit pas le motif `settingRef` (`reference-inconnue`, chemin de l'opérateur, message « écrivez nom ou module:nom ») avant de la découper, en local comme entre modules.
6. **Paramètre retiré puis revenu, renommage vers une ligne orpheline (corrigé, `spring-react`).** La ligne d'un paramètre retiré reste (section 12). `ParametresEnMigration` traite désormais tout paramètre **ajouté** (ni dans l'ancien modèle, ni arrivée d'un renommage) comme une définition inconnue pour une valeur laissée sous son nom : retour au défaut journalisé « Système » (les deux instructions d'une définition resserrée, sans condition sur la valeur) et « À SAVOIR ». Par B → A → C, une vieille valeur ne reparaît plus sous une autre définition (décision 9). Avant l'`UPDATE` d'un renommage tracé, une ligne laissée sous le nom d'arrivée est effacée (`DELETE`), sans quoi la clé primaire faisait échouer la migration au déploiement ; son journal reste sous ce nom.
7. **Message de `arite-operateur` (corrigé).** Pour `setting` (et `rule`, même gabarit), le validateur écrit la forme attendue et ce qui est écrit : « « setting » attend le nom d'un paramètre applicatif, écrit en clair (…), pas 5 ». Les deux messages vivent dans `src/operateurs.js` (`MESSAGE_PARAMETRE`, `MESSAGE_REGLE`), partagés avec l'évaluateur, dont les messages ne changent pas.
8. **Deux anomalies pour un défaut dans un filtre de rôle (corrigé).** Un `setting` écrit dans l'expression d'un filtre de rôle n'est plus jugé ni sur son existence ni sur sa nature (`verifierExpression`, option `filtreDeRole`) : `parametre-applicatif-dans-les-droits` est la seule anomalie, comme le veut la convention d'une anomalie par mutation. Un défaut dans une **règle** appelée par le filtre reste signalé sur la règle (c'est un second défaut, dans un autre fichier).
9. **Nombre hors de la portée d'un double (corrigé, `spring-react`).** `{"value": 1e400}` : la référence lit `Infinity` et refuse en `format` (« pas null ») ; le socle refusait en `range`. `ParametresApplicatifs.controlerValeur` traite comme non fini tout nombre dont la valeur absolue atteint `Double.MAX_VALUE` plus un demi-ulp (ce que `JSON.parse` arrondit à l'infini) : `format`, écrit `null`, pour un entier comme pour un décimal ou un montant, en `PUT` comme à la réinitialisation.

**Écarts de réalisation**

1. **Filtres de rôle sur un attribut calculé : seul le cas des paramètres est fermé.** Le relecteur proposait aussi de refuser à la validation tout filtre de rôle qui cite un attribut calculé (refusé par `spring-react` à l'exécution, admis par la référence). C'est un défaut antérieur au chantier, hors de son périmètre : il est laissé à une correction à part (une anomalie nouvelle et `validateur.md`), signalé ici. Sur les 108 filtres de rôle des cinq applications de référence, aucun filtre écrit en expression ne cite directement un attribut calculé.
2. **Migration d'un paramètre ajouté : deux instructions toujours écrites.** Comme pour une définition resserrée (écart 6 de l'étape 3), la migration ne sait pas s'il reste une ligne orpheline : ajouter un paramètre produit donc un fichier de migration (deux instructions sans effet s'il n'y a rien) et une remarque « À SAVOIR » au conditionnel. Un renommage tracé écrit trois instructions au lieu de deux (`DELETE` d'abord).
3. **Ligne orpheline effacée avant un renommage.** La section 7 dit qu'une ligne n'est « jamais effacée » ; c'est ici la seule exception, pour une ligne qu'aucun paramètre ne lit plus et que la clé primaire empêcherait de remplacer. Son journal n'est pas effacé : il précède, sous le même nom, celui de la valeur renommée.
4. **Parité par fichier.** Les cas date et montant du socle sont comparés à des réponses enregistrées depuis la référence (`parite.json`, régénéré par `outils/modeles-de-test.sh`) plutôt qu'à des messages écrits à la main ; `1e400` n'y figure pas (JSON ne l'écrit pas comme la référence le lit) et a son test propre.

### Étape 4 réalisée

Réalisée les 8 et 9 décembre 2026 : démonstrateur `conges` (section 13 ; [`pilote-conges.md`](pilote-conges.md), « Seuil de la DRH réglable en service »). `modules/conges/settings.json` déclare `seuilValidationDrh` (entier, 1 à 60 jours ouvrés, livré à 10) ; l'étape de la DRH (`saisir-demandes/workflow.json`) le passe en paramètre de `plusDeJoursQue` au lieu du 10 écrit en dur ; `roles.json` donne `write` au rôle `drh`. Deux scénarios ajoutés à `valider-demandes/scenarios.json`, les 33 existants inchangés : `seuil-abaisse-par-la-drh` (9 jours ouvrés s'arrêtent au chef de service au seuil livré ; la DRH abaisse le seuil à 8 ; une demande de 9 jours soumise avant le changement passe par elle ; une demande de 8 jours, au seuil exactement, s'arrête au chef de service) et `seuil-reserve-a-la-drh` (un agent, puis un chef de service, reçoivent `forbidden` ; le seuil n'a pas changé). `requirements.json` : exigence E19, E8 complétée, hypothèse H23 (à confirmer). `conges` reste en `defar-modele/2`, avec `settings/1` en plus ; `modele.json` et `essai.json` de `cibles/spring-react/applications/conges` et des ressources de test du socle sont **régénérés** (`outils/modeles-de-test.sh`) : ce sont les seuls modèles embarqués qui changent, ceux de `gestion-salles`, `suivi-achats`, `epreuve-primitives` et `parametres` restent identiques octet pour octet. Bons (`npm run fabriquer -- examples/conges --catalogue examples/catalogue --cible …`) : sur `reference`, rangs 0 à 5 réussis, 35 scénarios sur 35, 938 contrôles dérivés (894 avant, plus `parametres-applicatifs` 44/44), « conforme avec réserves », 30 réserves (28 avant : la recopie du seuil et H23), 14 lignes « Hors du champ » (10 avant, plus les quatre des paramètres) ; sur `spring-react`, mêmes rangs et scénarios, 1046 contrôles dont `parametres-applicatifs` 44/44 et `reference` 108/108, 29 réserves. Survie à une montée de version : `DemarrageApresMigrationTest.uneValeurDeParametreChangeeSurvitAUneMonteeDeVersion` (socle `spring-react`, 1317 tests).

**Écarts de réalisation**

1. **Scénarios plus larges que la section 13.** Le premier scénario exerce aussi le moment de lecture (une demande soumise avant le changement suit la valeur lue à l'ouverture de l'étape de la DRH, quand le chef de service valide) et la borne du `>` (8 jours au seuil 8 : pas de DRH) ; le second refuse aussi un chef de service, puis vérifie que le seuil n'a pas bougé. Ni l'un ni l'autre n'est tenu à l'écart.
2. **Bornes et moment de lecture : hypothèse H23.** Les bornes 1 à 60 et la règle « une demande déjà soumise suit le changement, une demande validée par le chef de service n'est pas reprise » sont des choix du démonstrateur, posés en hypothèse de l'analyste à confirmer. La description du paramètre les écrit.
3. **`requirements.json` cite un paramètre.** L'exigence E19 est réalisée par `conges:settings.seuilValidationDrh` : le motif `elementRef` de `schemas/requirements.schema.json` admet désormais `settings.<nom>`, et le contrôle du besoin refuse un paramètre inconnu (`reference-inconnue`, un cas de plus dans `tests/besoin.test.js` ; cas valide `tests/valides/requirements/parametre-applicatif.json`).
4. **Textes qui recopient le seuil : laissés tels quels.** La description de l'application et celle du rôle DRH, la frise et l'aide de l'écran de la demande écrivent « 10 jours ouvrés » : le bon les relève en une réserve (section 13). La description du rôle applicatif DRH (`app.json`, « au-delà de 10 jours », sans l'unité) n'est pas relevée ; elle relève de la ligne « Hors du champ » sur les textes qui recopient une valeur.
5. **Effet non mesuré par les contrôles dérivés.** Le seul lieu de lecture est le `when` d'une étape d'approbation, que la famille ne mesure pas (écart 3 de l'étape 2) : les 44 contrôles de `parametres-applicatifs` sont ceux de la matrice, des refus et du journal, les mêmes sur les deux cibles ; l'effet sur le circuit est vérifié par les scénarios seuls, comme le dit la ligne « Hors du champ ».
6. **Survie à une montée de version : sur `spring-react`.** La référence garde ses données en mémoire et ne connaît pas de montée de version. Le test démarre l'application de production (Flyway, vérification de la base) sur `conges` 0.1.0, fait changer le seuil à 8 par la DRH (service `ParametresApplicatifs`, sans HTTP), livre une 0.2.0 (attribut ajouté, défaut du seuil passé à 12, maximum à 90 : migration sans décision, « À SAVOIR » sur le défaut), redémarre et lit 8, `isDefault` faux, version 1, une entrée de journal de la DRH ; la condition de l'étape de la DRH rend vrai pour 9 jours ouvrés. Le retour au défaut donne alors 12, le défaut de la nouvelle version.
7. **Comptes des tests mis à jour, sans toucher aux scénarios** : 35 scénarios dont 6 tenus à l'écart (`execution-conges`), 29 joués par l'assistant, 35 joués dans le studio (`studio-besoin`, `studio-pages`), 19 exigences et 23 hypothèses dont 22 à confirmer (bon, studio), relevé des capacités de `conges` (`settings` 2 lieux), capacités `/2` de `conges` (`primitives-resolution`) ; `congesAvantEtape7` (`primitives-outillage`) recopie la lecture du paramètre dans l'étape de la DRH du circuit d'avant l'étape 7.
8. **Comparaison différentielle** (`outils/comparer-avec-reference.sh --projet conges`) : 7606 requêtes, comme avant, aucun écart non expliqué ; l'outil ne joue pas les routes `/api/settings`, couvertes par la famille `parametres-applicatifs` jouée avec l'oracle et par `parite.json` (étape 3).
9. **Joueur Playwright du client web touché avant l'étape 5.** La CI rejoue chaque scénario de `conges` à l'écran (`clients/web/e2e/scenarios-conges.spec.ts`) ; le joueur (`clients/web/e2e/joueur.ts`) prenait l'étape `setting` pour l'émission d'un événement, et les deux scénarios nouveaux échouaient (« événement inconnu : undefined », vérifié en rejouant le joueur d'avant). Il fait désormais l'étape par l'API, comme l'exécuteur de référence (`_version` lue juste avant, ou celle de l'étape), notée « api » dans la couverture faute de page, et passe les `settings` d'un scénario à la réinitialisation. La page `/parametres` reste à l'étape 5, qui remplacera ce passage par l'API par l'écran ; `clients/web/AVANCEMENT.md` le dit.
10. **`CLAUDE.md` non modifié** : il dit encore « `conges` 33 » scénarios ; à porter à 35 par le porteur.

**Reste pour l'étape 5** : page `/parametres` du client web (vitest, Playwright ; `clients/web/AVANCEMENT.md`), qui doit présenter l'entrée « fixé au défaut » du journal. **Plus tard** : outillage (étape 6), dont la production du genre `parametre` dans la trace des renommages et les corrections de `orientation.md`:121, `conception-primitives.md`:889 et `conception-capacites.md`:70 et :217.

### Étape 5 réalisée

Réalisée le 9 décembre 2026 : page générique `/parametres` du client web ([`client-web.md`](client-web.md), « Paramètres applicatifs » ; `clients/web/src/coquille/Parametres.tsx`, logique dans `clients/web/src/modele/parametres.ts`, route chargée à la demande à côté de `/taches`). Elle n'existe que si `/api/meta/app` porte la clé `settings` ; l'entrée « Paramètres » du menu n'apparaît que si cette liste n'est pas vide. Tout utilisateur connecté lit les valeurs (libellé, description, valeur actuelle avec son unité, défaut livré, valeurs admises, « Valeur par défaut » ou « Modifiée ») ; qui a le droit `write` saisit une valeur selon le type (composants de saisie des écrans), l'enregistre (`PUT` avec la `_version` lue), revient au défaut après confirmation (`DELETE`) et lit le journal. Un `422` s'affiche sous le champ avec le message du serveur ; un `409` relit la valeur, garde la saisie et l'explique. Le journal présente l'entrée « fixé au défaut » (`before` égal à `after`, `reset` faux) comme « Fixé à … : ne suit plus le défaut livré ». Le joueur Playwright fait désormais l'étape `setting` d'un scénario par cette page. Tests : Vitest 261 (244 avant : `modele/parametres.test.ts` 5, `coquille/Parametres.test.tsx` 12 contre un serveur simulé qui suit le contrat), Playwright `e2e/parametres-conges.spec.ts` (5 parcours) et un parcours de plus dans `e2e/essai.spec.ts` (gestion-salles, sans paramètre) ; parcours complet des trois applications : 158 réussis, 0 échec (152 avant).

**Écarts de réalisation**

1. **`enums` de `/api/meta/app` étendu (les deux moteurs).** Une énumération qu'aucun membre servi ne cite n'était pas servie au client : la page aurait montré et proposé des codes. `enums` sert désormais, après les énumérations citées par un membre servi, celles des paramètres de type `enum`, dans l'ordre du modèle (`src/execution/meta.js`, `api.Meta` de `spring-react` ; [`contrat-api.md`](contrat-api.md), « Métadonnées »). Rien ne change pour un modèle sans paramètre d'énumération : les cinq applications de référence servent les mêmes métadonnées. Le modèle de test `parametres` du socle gagne un neuvième paramètre, `niveauDAlerte`, d'une énumération qu'aucun membre ne cite (`tests/projets/parametres.js`) ; seul son dossier est régénéré. Tests : `tests/execution-parametres.test.js` (rouge avant, vert après) et `ParametresApplicatifsTest` (méta par persona identique à la référence ; rouge sans la ligne de `Meta`).
2. **Entrée de menu.** Elle rejoint le groupe « Administration » du modèle s'il en a un (c'est le cas de `conges` et de `gestion-salles`), sinon elle le crée en dernier. Sans aucun écran au menu mais avec un paramètre modifiable, l'accueil mène à `/parametres`.
3. **Page lisible par adresse sans entrée de menu.** Un utilisateur sans droit `write` ouvre `/parametres` et lit les valeurs (décision 2), sans saisie ni journal ; seule l'entrée de menu dépend de `settings`. Sans clé `settings`, la page est introuvable sans appel au serveur, comme l'est `…/nouveau` sans droit de créer.
4. **Pas de validation à blanc ni de bornes dans la saisie.** Le contrat n'a pas de `validate` pour un paramètre : le `PUT` est envoyé tel quel et son refus `422` s'affiche sous le champ. Comme pour les champs des écrans, la saisie n'est pas bornée (elle ramènerait la valeur à la borne sans rien dire) ; les bornes sont écrites au-dessus (« De 1 à 60 jours ouvrés »).
5. **Conflit (`409`) : relire et garder la saisie.** Pour un enregistrement, le client propose de recharger ; ici, la valeur est relue aussitôt, la saisie gardée, et un second « Enregistrer » part sur la nouvelle version. Après un changement, tout ce qui a été lu est relu (clé `donnees`), puisqu'un paramètre change ce que le serveur rend ailleurs (conditions, listes, étapes).
6. **Fixer un paramètre à son défaut : pas depuis la page.** « Enregistrer » reste inactif tant que la saisie égale la valeur affichée ; un paramètre au défaut ne peut donc pas y être fixé à cette même valeur (l'entrée « fixé » du journal ne vient que de l'API). La page présente cette entrée, comme le demande la relecture de l'étape 3.
7. **Joueur de scénarios.** L'étape `setting` se fait par la page (constat `ecran` ; refus `range` ou `format` constaté au message sous le champ) ; `forbidden` se constate à ce que la carte ne propose aucune saisie (`indirect`, vérifié par l'API) ; une étape qui impose sa `version` (conflit simulé) et une valeur égale à celle affichée passent par l'API. Dans `conges`, l'étape de la DRH est faite à l'écran et les deux refus sont constatés `indirect`. Les chemins `range` et `version` imposée, qu'aucun scénario de `conges` n'exerce, sont gardés par un parcours qui joue un scénario écrit dans le test (`e2e/parametres-conges.spec.ts`), sans toucher aux `scenarios.json`.
8. **Journal paginé par 10** (le contrat sert 20 par défaut) : la carte reste courte.
9. **`CLAUDE.md` non modifié** : il dit encore « `conges` 33 » scénarios (35 depuis l'étape 4).

**Reste pour l'étape 6** : outillage et documents (renommage, `hasRole` si le test le confirme, comparaison, assistant, studio ; genre `parametre` dans la trace des renommages ; `edition.md`, `assistant.md`, `studio.md`, `orientation.md`:121, `conception-primitives.md`:889, `conception-capacites.md`:70 et :217).

### Étape 6 réalisée

Outillage et documents ([`edition.md`](edition.md), « Paramètres applicatifs » ; [`assistant.md`](assistant.md), même titre) :

- **Renommage** : la sorte `settings` entre dans `REFERENCES_NOYAU` et `sorteDeFichier` (`src/references.js`), avec les genres `parametre` (valeur, `module:nom` résolu depuis le fichier) et `cle-parametre` (clé) : `/settings/*`, `/roles/*/settings/*`, `/exports/settings/*`, `/scenarios/*/settings/*` et `/scenarios/*/steps/*/setting` ; le signal `parametre` de `parcourirExpression` réécrit l'opérateur `setting` dans toutes les expressions (règles, `when`, filtres de scénarios…). `renommer` accepte le genre `parametre` (`src/edition.js`), la trace des renommages le recueille (`src/fabrication/renommages.js`, consommée par `spring-react` depuis l'étape 3). Renommer `seuilValidationDrh` dans `conges` réécrit 11 références sans changer les anomalies ; un paramètre de `achats` lu par `budget` sous `achats:…` suit d'un module à l'autre, homonyme d'un autre module compris.
- **Opérations typées** : `ajouterParametre`, `modifierParametre`, `supprimerParametre`, `accorderParametre`, `retirerParametre` (61 opérations en tout) ; `exporter` accepte le genre `parametre`. `supprimerParametre` est refusée (`parametre-encore-lu`) tant qu'une expression le lit, en nommant les lieux (`lecturesDuParametre`, `src/references.js`).
- **Comparaison** (`src/comparaison.js`, `src/lieux.js`) : ajout, suppression, modification d'un paramètre (type, défaut, bornes, unité, libellé) et droits d'un rôle sur un paramètre, en phrases ; le renommage se lit « Renommage du paramètre applicatif … ».
- **Assistant** : les cinq opérations dans `PARAMETRES` et `OBLIGATOIRES` (`src/assistant/outils.js`), périmètre d'une proposition, `projet_resume` qui liste les paramètres de chaque module et ceux qu'un rôle peut modifier ; point 7 de la consigne (`src/assistant/moteurs/consigne.js`).
- **Studio** : libellés des cinq opérations et de la sorte « Paramètre » dans la revue (`src/studio/interface.js`) ; pas de vue (décision 10 : après le 14), noté dans [`studio.md`](studio.md). *Fait au chantier 14 (9 décembre 2026, [`conception-studio-echelle.md`](conception-studio-echelle.md), décisions 8 et 12, étape 5).*
- **Documents** : `edition.md`, `assistant.md`, `studio.md`, `orientation.md` (ligne 121 complétée, ligne du chantier dans le tableau), `programme-version-utilisable.md` (rang 5), `conception-primitives.md` (ligne 922), `conception-capacites.md` (ligne 70 : `settings`, et la puce du chantier 5), `cibles/spring-react.md` (la trace recueille le genre `parametre`), `CLAUDE.md` (« Paramètres applicatifs » réalisé, « Fait » avec `conges` à 35 scénarios, point 5 de « À faire », « Organisation du dépôt »). `metamodele.md` disait déjà que l'écran d'une liste de référence se déclare comme tout autre écran (corrigé à la relecture de l'étape 3).
- **Tests** : `tests/edition-parametres.test.js` (18 tests : renommage dans `conges` et entre les modules de `suivi-achats`, refus, opérations et leurs refus, suppression refusée ou acceptée, phrases de comparaison, lieux, trace des renommages par une session, schéma et périmètre de l'assistant, `projet_resume`, consigne) ; `tests/evaluation.test.js` (signal `role` de `hasRole`). `npm test` : 2909 tests, 2907 réussis, 0 en échec, 2 sautés (2891 avant l'étape) ; scénarios des cinq applications inchangés (22, 45, 35, 11, 126) ; les 19 `modele.json` comparés restent identiques.

**Écarts de réalisation**

1. **`hasRole` : trou confirmé, comblé.** Un essai a montré que renommer un rôle laissait `{ "hasRole": "ancien" }` dans les expressions (d'où une `reference-inconnue`). `parcourirExpression` émet désormais un signal `role` pour le premier argument littéral de `hasRole` (pas pour une `var`), que le renommage d'un rôle du même module réécrit ; le test d'évaluation qui attendait aucun signal en attend un.
2. **`supprimerParametre` emporte droits et export.** Les droits `settings` des rôles et l'entrée d'`exports.settings` sont retirés avec la définition (`settings.json` est effacé s'il devient vide), et la réponse le dit (`droitsRetires`, `exportRetire`). Les valeurs d'un scénario et une exigence de `requirements.json` qui le citent ne sont pas retirées : elles restent des anomalies introduites par la proposition, à corriger par l'analyste.
3. **Codes d'erreur d'édition** : codes nouveaux `parametre-inconnu`, `parametre-existant` et `parametre-encore-lu` ; `parametres-invalides` (déjà employé par `activerCapacite`) refuse un nom mal formé ou une définition qui n'est pas un objet ; une définition hors du schéma de `settings.json` n'est pas refusée par l'opération : elle sort en anomalie de la proposition. Le bloc des résumés est `parametres`.
4. **Phrases de comparaison** : la forme retenue est « Ajout du paramètre applicatif « Jours ouvrés au-delà desquels la DRH valide » (nombre entier, défaut 10 jours ouvrés, de 1 à 60 jours ouvrés). », « Le rôle « DRH » peut désormais modifier le paramètre « … » ». Une définition resserrée (borne ajoutée ou resserrée, code retiré, type changé) porte en détail le retour au défaut à la mise à jour, journalisé « Système » (décision 9).
5. **Lieux d'un renommage décrits après coup** : comme pour les autres genres, le lieu d'une référence réécrite est décrit sur l'état d'arrivée ; la clé renommée s'y lit sous son nom technique quand le paramètre n'a pas de libellé.
6. **Documents modifiés sur place** : pour garder valables les numéros de ligne cités ailleurs, `orientation.md`, `conception-primitives.md` et `conception-capacites.md` sont complétés dans leurs lignes ; seule une ligne de tableau est ajoutée à `orientation.md`, après la ligne 121.
7. **Dates** : la conception a été validée le 8 décembre 2026 ; les étapes 1 à 3 ont été réalisées le 8, l'étape 4 commencée le 8 et finie le 9, les étapes 5 et 6 le 9. La note ci-dessous, `orientation.md` et `programme-version-utilisable.md` disent « réalisée les 8 et 9 décembre 2026 » (corrigé à la relecture de l'étape 6 ; `CLAUDE.md` dit encore « réalisé le 8 décembre 2026 », voir « Relecture de l'étape 6 »).

**Reste** : la vue « Paramètres » du studio et la colonne de la matrice des droits (après le 14 ; Fait au chantier 14 (9 décembre 2026, [`conception-studio-echelle.md`](conception-studio-echelle.md), décisions 8 et 12, étape 5)) ; une montée de version avec renommage d'un paramètre jouée de bout en bout contre Keycloak (le socle est couvert par ses tests, la chaîne par la trace) ; la page `/parametres` rejouée contre le serveur Java (elle l'est contre la référence).

### Réalisée les 8 et 9 décembre 2026 (étapes 1 à 6)

Les paramètres applicatifs sont réalisés : `settings.json` et `exports.settings`, droits par la rubrique `settings` de `roles.json`, opérateur `setting` (évaluateur, vecteurs, moteur de référence, `spring-react`), routes `/api/settings` et page `/parametres` du client web, capacité `settings/1`, contrôles dérivés et section du bon, `conges` qui lit son seuil de validation DRH (35 scénarios), migration des valeurs en service, renommage tracé, opérations typées et assistant. Hors de ce chantier : la vue du studio (après le 14) et ce que la section 16 laisse hors champ. *Fait au chantier 14 (9 décembre 2026, [`conception-studio-echelle.md`](conception-studio-echelle.md), décisions 8 et 12, étape 5) : vue « Paramètres » et colonne « Paramètres » de la matrice d'un module.*

### Relecture de l'étape 6

Douze remarques, traitées le 9 décembre 2026 :

- **`409` sur « Revenir au défaut » (client web)** : la page gardait l'ancienne valeur dans le champ et laissait « Enregistrer » actif ; un clic la renvoyait sur la nouvelle version et écrasait le changement de l'autre utilisateur. Corrigé dans `clients/web/src/coquille/Parametres.tsx` : la saisie n'est gardée qu'après un `409` sur « Enregistrer » (drapeau `garderSaisie`) ; après un `409` sur le retour au défaut, elle suit la valeur relue ; « Enregistrer » est inactif tant que la saisie égale la valeur affichée, conflit ou non. Test ajouté à `Parametres.test.tsx`, rouge avant, vert après.
- **`supprimerParametre` et le périmètre (assistant)** : l'opération retire en cascade le droit `write` des rôles ; elle n'est désormais dans le périmètre que si chacun de ces rôles est déclaré (`dansPerimetre`, `src/assistant/outils.js`), comme `accorderParametre`. La phrase du droit retiré nomme le paramètre par le libellé de l'état de départ quand il n'existe plus à l'arrivée (`src/comparaison.js`). Test ajouté à `tests/edition-parametres.test.js`, rouge avant, vert après.
- **Description MCP de `projet_resume`** (`src/assistant/outils-mcp.js`) : cite les paramètres applicatifs de chaque module et ceux que chaque rôle peut modifier. Assertion ajoutée au test « résumé du projet et consigne », rouge avant, vert après.
- **Documents** : `orientation.md`:121 corrigée sur la même ligne (restent différés les rapports, le cloisonnement par `dataScope` et l'historisation, la délégation et les personnalisations autres que `hide` ; « exécutés par la référence et `spring-react`, avec la page `/parametres` du client web ») ; `cibles/spring-react/AVANCEMENT.md` (genre `parametre` de la trace : fait à l'étape 6) ; `assistant.md` (« les cinq du noyau », périmètre de `supprimerParametre`) ; `edition.md` (`settings` parmi les capacités du noyau, exception à « l'application garde ses routes ») ; `validateur.md` (usages de `settings`) ; `fabrication.md` (phrases `exploitation` de `settings`) ; `client-web.md` et `clients/web/AVANCEMENT.md` (`409` du retour au défaut) ; ici, « depuis l'étape 3 » et l'écart 3 de l'étape 6 réécrit.
- **Dates** : « réalisée les 8 et 9 décembre 2026 » dans `orientation.md` (ligne 121, tableau, liste « À faire »), `programme-version-utilisable.md`, la note « Étape 4 réalisée » et le titre final.

**Écarts de réalisation**

1. **`CLAUDE.md` non modifié** : il dit encore « validé et réalisé le 8 décembre 2026 » (décision « Paramètres applicatifs ») et « réalisés le 8 décembre 2026 » (point 5 de « À faire ») ; à porter à « réalisés les 8 et 9 décembre 2026 » par le porteur.
2. **Fichiers non suivis** : la consigne interdit tout commit ; les six fichiers nouveaux (`clients/web/src/coquille/Parametres.tsx` et son test, `clients/web/src/modele/parametres.ts` et son test, `clients/web/e2e/parametres-conges.spec.ts`, `tests/edition-parametres.test.js`) sont à commiter dans le même commit que les fichiers suivis qui les importent (`App.tsx`, `Coquille.tsx`, `outils.ts`, `api.ts`, `types.ts`, `joueur.ts`, `declarer.ts`, `essai.spec.ts`).
3. **Cascade gardée** : `supprimerParametre` retire toujours droits et export avec la définition (écart 2 de l'étape 6) ; seul le périmètre change. L'export retiré reste couvert par `{ module }`, comme `exporter`.
4. **Libellé de repli limité aux paramètres applicatifs** : les autres libellés de la comparaison restent lus dans l'état d'arrivée, comme avant.
