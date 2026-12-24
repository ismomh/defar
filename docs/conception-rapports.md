# Rapports : export Excel, synthèses et délais par étape

> **Statut :** rédigée le 22 décembre 2026 et **retenue par délégation** le même jour. Ismaël a demandé que les recommandations de ce document soient retenues sans attendre sa réponse ([registre](decisions/registre.md), section 3.4 et DA-19). Il peut revenir sur chacune des décisions ci-dessous. **L'étape 1 (export, R1 à R5) est réalisée le 22 décembre 2026** (section 11), **l'étape 2 (délais par étape, R6) aussi** (section 12), **et l'étape 3 (lignes répétées, R7)** (section 13).
> **Origine :** troisième document du chantier 2, annoncé par la décision 12 de [`conception-documents.md`](conception-documents.md). Besoins : E9 de [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), et la section 13 de `conception-documents.md`.
> **Place :** fin du lot L1 de la [feuille de route](feuille-de-route.md). Le pilote n'en dépend pas : son analyse range « les synthèses et l'export Excel » parmi ce qu'il ne faut pas attendre.

## 1. Le besoin

Sources : les documents du dépôt. Aucun utilisateur n'a encore demandé un rapport précis ; le pilote dira lesquels servent.

| Besoin | D'où il vient | Ce qui existe | Ce qui manque |
|---|---|---|---|
| Sortir une liste dans Excel | programme, constat 2 ; analyse, décision 10 | bouton « Exporter » : un CSV écrit par le navigateur, 5 000 lignes au plus | un vrai classeur : nombres et dates typés, sans coupure |
| Sortir une synthèse (nombre par état, total par structure) | E9 | tableaux agrégés à l'écran, avec les filtres choisis par l'utilisateur | leur export : le bouton répond aujourd'hui « Cet écran n'a pas de liste à exporter » |
| Choisir la période d'une synthèse | programme, constat 2 | l'attribut `filters` d'un tableau agrégé : une date y donne une période | rien à l'écran ; il faut que l'export reprenne ce choix |
| Délai par étape d'un circuit | E9 | l'historique garde `openedAt` et `at` de chaque étape | aucun calcul sur l'historique |
| Rapport envoyé chaque semaine ou chaque mois | programme, constat 2 | un `job` émet un événement ; `notify` prévient | produire un fichier hors de toute session |
| Lignes d'une demande dans un gabarit PDF | `conception-documents.md`, section 13 | un champ de gabarit par attribut | des rangées répétées |
| Document sans gabarit, gabarit `.docx` | idem | — | aucun cas connu |
| Totaux sur tous les formulaires | E9, E11 | un agrégat porte sur une seule entité | l'interface d'entités (chantier 22), hors de ce document |

Deux défauts constatés en préparant ce document :

- `conception-agregats.md` (section 7.2) annonçait l'export CSV d'un tableau agrégé « comme une liste ». Il n'a pas été fait : `Agregat.tsx` ne se déclare jamais comme liste exportable.
- L'export actuel prévient après coup quand il coupe à 5 000 lignes. Le fichier, lui, ne le dit pas : la personne qui le reçoit croit avoir tout.

## 2. Résumé des décisions

| N° | Décision | Étape |
|---|---|---|
| R1 | Pas de notion « rapport » : le tableau d'un écran, liste ou synthèse, **est** le rapport | 1 |
| R2 | L'export se fait sur le serveur, en Excel ou en CSV, avec les mêmes droits et les mêmes filtres que l'écran | 1 |
| R3 | 20 000 lignes au plus ; au-delà, un refus clair, jamais un fichier coupé | 1 |
| R4 | Un classeur à deux feuilles, « Données » et « À propos », sans aucune formule | 1 |
| R5 | Écrivain xlsx fait maison dans les deux moteurs, comparés sur les valeurs | 1 |
| R6 | Délais par étape : un tableau agrégé dont la source est les étapes décidées (`source: "steps"`) | 2 |
| R7 | Lignes répétées d'un gabarit : un nombre de rangées fixe et une composition bornée par `maxItems` | 3 |
| R8 | Rapport périodique : principe fixé, réalisation sur un cas réel | différé |
| R9 | Document sans gabarit : différé. Gabarit `.docx` : écarté | différé |

**Ordre.** L'étape 1 est utile à toute application et ne change pas le modèle : elle peut se faire pendant le pilote. Les étapes 2 et 3 attendaient un cas du pilote ; le pilote venant après le produit (DA-24), un projet fictif du dépôt en tient lieu. R8 et R9 ne se réalisent pas sans demande.

## 3. Étape 1 : exporter ce qu'on voit

### R1. Le tableau est le rapport

L'analyste dessine déjà une liste ou une synthèse, avec ses colonnes, son filtre et ses droits. Un « rapport » déclaré à part redirait tout cela et pourrait s'en écarter. Le bouton `"operation": "export"` existe et garde sa forme.

- Le bouton exporte le **tableau principal** de l'écran, comme aujourd'hui. À défaut de liste, il exporte le premier tableau agrégé.
- Un attribut facultatif `target` du bouton nomme un autre tableau de l'écran par son `id` (l'attribut `id` existe déjà pour les agrégats). Le validateur refuse un `id` absent, ou qui ne désigne pas un tableau (`export-sans-tableau`).
- Un tableau de lignes liées à une fiche (`relation`) n'est pas exportable en première version.
- Un clic propose « Excel » (par défaut) et « CSV ».
- *Écarté :* un élément `report` au métamodèle. Il échoue à la première question de la grille EXT-02, puisqu'un mécanisme existant suffit.

*Ce qu'on voit.* Le gestionnaire filtre « Demandes » sur le mois de janvier, clique sur « Exporter », et reçoit `Demandes.xlsx` avec les mêmes lignes et les mêmes colonnes, toutes pages comprises.

### R2. Sur le serveur, avec les droits de l'écran

`GET /api/screens/{module}/{écran}/export`

| Paramètre | Rôle |
|---|---|
| `format` | `xlsx` (défaut), `csv`, ou `values` (valeurs canoniques, R5) |
| `table` | `id` du tableau ; absent : le tableau principal |
| `filter`, `q`, `sort` | les choix de l'utilisateur, avec la grammaire de la liste ou de l'agrégat |

- **L'écran commande.** Les colonnes viennent de l'écran, jamais de la requête. Un appel ne peut donc pas demander une colonne que l'écran ne montre pas. `filter` se combine par « et » avec le filtre du tableau et celui des droits : il ne fait que restreindre.
- **Mêmes lignes que la liste.** Portée, filtres de rôle et attributs illisibles suivent la règle de la liste ou de l'agrégat. Une colonne illisible est absente, comme à l'écran. Un écran fermé à l'utilisateur répond `403`.
- **Pas de droit propre à l'export.** Qui lit une liste peut déjà la recopier page par page. Un droit séparé donnerait une fausse assurance. Pour un cas sensible, l'analyste retire le bouton ou le réserve par `roles`, en sachant que cela n'ôte pas la lecture.
- **Trace.** L'export s'inscrira au journal probant (DA-05, L4) : qui, quand, quel écran, combien de lignes, jamais les valeurs. D'ici là, une ligne de journal technique suffit, sans donnée métier.
- **Un export ne modifie rien** et lit une seule image des données : sur `spring-react`, une transaction en lecture seule au niveau `REPEATABLE READ`.
- Le CSV du navigateur est retiré quand le serveur sait exporter. `/api/meta/app` l'annonce par `exports: ["xlsx", "csv"]`. Sans cette clé (`dotnet-react`, en pause), le client garde son CSV.

### R3. Refuser plutôt que couper

- **20 000 lignes et 100 colonnes au plus**, la même borne dans les deux moteurs. Au-delà : `422`, code `export-too-large`, « 48 312 lignes à exporter, 20 000 au plus : ajoutez un filtre, par exemple une période ». Rien n'est produit.
- La borne se compte **avant** la lecture. Pour une synthèse, la limite de 500 groupes de l'agrégat est levée à 20 000 pour l'export seul. Un tableau qui déclare `limit` (« les 10 premiers ») garde sa limite, et la feuille « À propos » le dit.
- *Mesuré le 22 décembre 2026* avec un écrivain d'essai en JavaScript, sur 30 colonnes : 20 000 lignes, écrites puis relues, occupent un processus de 430 Mo et donnent un fichier de 3,7 Mo ; l'écriture seule prend 2,7 s. Avec 50 000 lignes, 5,9 s et 605 Mo. La borne de 20 000 garde une requête courte sans file de traitement. Elle est à confirmer sur `spring-react` au rang de charge (L4).
- *Écarté :* un export en arrière-plan avec un fichier à venir chercher. Il demanderait une file générique que le socle n'a pas.

### R4. Le classeur

- **Feuille « Données » :** une rangée d'en-têtes figée avec un filtre automatique, puis les lignes.

| Type du membre | Cellule Excel |
|---|---|
| entier, décimal, montant | nombre, au format de l'échelle du modèle ; la devise est dans l'en-tête (« Montant (XOF) ») |
| date | numéro de série, format `jj/mm/aaaa` |
| date-heure | numéro de série dans le **fuseau de l'application**, à la minute |
| heure | fraction de jour, format `hh:mm` |
| booléen | « Oui » ou « Non » |
| énumération, relation | libellé, comme à l'écran |
| texte | texte, quel que soit son premier caractère |
| fichier, image | nom du fichier seul |
| mois, année d'une synthèse | texte, comme à l'écran (« février 2027 ») |

- **Texte trop long :** Excel n'admet que 32 767 caractères par cellule. Un texte plus long est coupé et finit par « … [coupé] », et « À propos » compte les cellules touchées.
- **Nombre trop long :** au-delà de 15 chiffres significatifs, Excel arrondit. La valeur est alors écrite en texte. Seuls comptent les chiffres que la colonne montre : un taux calculé (36,1111…, deux décimales) reste un nombre.
- **Feuille « À propos » :** application, écran, date et heure, personne, filtres en clair, nombre de lignes, et la phrase « Ce fichier contient ce que cette personne pouvait voir à cet instant ». Un fichier transmis reste ainsi lisible hors de son contexte.
- **Aucune formule, aucun lien, aucune macro.** Un texte qui commence par `=` est écrit comme texte (`t="inlineStr"`). L'essai le confirme : `=HYPERLINK(…)` se relit comme un texte. L'apostrophe de protection ne sert donc qu'au CSV.
- **CSV :** même contenu que « Données », avec le format d'aujourd'hui (point-virgule, marque d'ordre des octets, formules neutralisées). Il n'a pas de feuille « À propos ».
- Le nom du fichier est le titre de l'écran, sans caractère interdit, suivi de la date.

### R5. Un écrivain fait maison, comparé sur les valeurs

- **Node :** `src/tableur/ecrire-xlsx.js`, sur `node:zlib`. L'écrivain d'essai de `scripts/fichiers-d-import-d-essai.mjs` en montre la taille : une centaine de lignes. Cela suit la décision 16 de `conception-documents.md`.
- **Java :** `java.util.zip` et un écrivain XML en flux, **sans POI**. La reprise a déjà choisi de s'en passer, et écrire un classeur sans style riche ne le justifie pas.
- **Deux moteurs, mêmes valeurs :** `format=values` rend `defar-tableau/1`, avec les colonnes (libellé, type) et les lignes typées. C'est ce que comparent les vecteurs, les scénarios et la famille de contrôles, jamais les octets du fichier. C'est la règle des documents (décision 17).
- **Relecture :** le lecteur `src/tableur/xlsx.js`, gardé sans emploi depuis la reprise, relit chaque classeur produit par les deux moteurs. Une ouverture dans Excel et LibreOffice reste un contrôle manuel, à faire une fois avant la livraison de l'étape.

### Modèle, capacité, versions

- Le seul ajout au modèle est `target`, facultatif, sur un bouton. Le modèle résolu ne le porte que s'il est écrit ; un modèle existant reste identique à l'octet.
- `target` demande la capacité d'exécution `exports/1`, donc `defar-modele/2`. Sans lui, aucun modèle ne change et toute application existante gagne l'export à sa prochaine fabrication.
- Pas de capacité de projet : l'export dépend des écrans, comme aujourd'hui.

## 4. Étape 2 : délais par étape

### R6. Un agrégat sur les étapes décidées

```json
{ "table": {
    "id": "delais", "source": "steps", "entity": "Demande",
    "group": ["step", "month:decidedAt"],
    "measure": ["count", "avg:duration", "max:duration"],
    "filters": ["decidedAt", "structure"]
} }
```

- **Une rangée comptée est une étape décidée** d'un circuit (`outcome` `approved` ou `rejected`). Une étape passée (`skipped`) n'a attendu personne : elle n'entre pas dans les délais. Une étape encore attendue n'a pas de délai : elle se voit dans « Mes tâches ».
- **Membres propres :** `step` (nom de l'étape, à défaut son rang et son libellé), `circuit`, `outcome`, `round`, `openedAt`, `decidedAt`, `duration`. Tout autre chemin est un membre de l'enregistrement (`structure`, `demandeur.structure`), avec sa valeur **d'aujourd'hui**, pas celle du jour de la décision.
- **`duration` est en heures écoulées**, à deux décimales, affichée « 3 j 4 h ». Les jours ouvrés demandent un calendrier que le noyau n'a pas : c'est la réponse déjà donnée pour les échéances (Q4 de [`conception-suivi-contrat.md`](conception-suivi-contrat.md)).
- **Mêmes droits que l'historique :** ne comptent que les étapes d'enregistrements visibles par l'utilisateur.
- **Jamais par personne en première version.** `by` n'est ni un regroupement ni un filtre : mesurer le délai d'un agent nommé est un suivi individuel, qui relève d'une décision de l'organisation (chantier 23), pas d'un choix d'analyste.
- **Limites à dire au bon :** un enregistrement supprimé sort des délais ; un circuit clos avant l'arrivée de l'historique n'y figure que s'il a été reconstitué ; un circuit ouvert par une reprise compte depuis la reprise.
- **Route :** `GET /api/data/{module}/{Entité}/aggregate?source=steps&…`. L'export de l'étape 1 s'y applique sans rien de plus.
- **Capacité :** `stepDurations/1`. Précisions prises à la réalisation : section 12. Le validateur refuse `source: "steps"` sur une entité sans circuit (`source-sans-circuit`).
- *Écartés :* un attribut calculé par étape, que l'analyste recopierait dans chaque formulaire ; une page fixe « Délais », que personne ne pourrait adapter ni réserver à un rôle.

## 5. Étape 3 : lignes répétées dans un gabarit

### R7. Des rangées en nombre fixe

- Le gabarit porte des champs numérotés : `lignes.1.designation`, `lignes.2.designation`, et ainsi de suite. La correspondance les déclare une fois :

```json
"rows": { "lignes": { "count": 10, "fields": { "designation": { "value": "article.libelle" }, "quantite": { "value": "quantite" } } } }
```

- Le validateur contrôle que les `count` rangées existent dans le gabarit (`champ-de-gabarit-inconnu`). Une rangée sans ligne reste vide. L'ordre est celui de l'écran.
- **La borne est tenue à la saisie.** Une composition gagne `maxItems`, contrainte ordinaire du domaine, vérifiée à chaque écriture (« 10 lignes au plus »). Le validateur exige `maxItems` ≤ `count` (`composition-non-bornee`). Une approbation finale n'échoue donc jamais parce que la demande a une ligne de trop.
- Un enregistrement antérieur qui dépasse la borne : le rendu à la demande et `produce` sont refusés avec un message qui donne le nombre de lignes. La migration compte ces enregistrements dans une remarque « À SAVOIR ».
- *Écartés :* une page annexe, qui demanderait un second dessin dans les deux moteurs ; couper les lignes en trop, qui produirait un document faux.

`maxItems` est utile hors des documents. Il passe la grille EXT-02 : besoin courant, compris sans code, même règle dans les deux moteurs.

## 6. Ce qui attend

### R8. Rapport périodique : le principe

Trois points sont fixés pour que la suite ne se trompe pas de chemin ; le reste se conçoit sur un cas réel.

1. **Le fichier vit dans une entité du module**, par exemple `RapportMensuel` avec une période et un attribut `file`. La consultation, la conservation et la suppression suivent alors les droits ordinaires. Pas de dossier de fichiers à part.
2. **Un `job` déclenche, une réaction produit.** La réaction `create` recevrait une source `export` pour l'attribut fichier : l'écran, le tableau et la période.
3. **Le contenu est calculé pour un rôle nommé, jamais comme le système.** Un calcul fait avec tous les droits révélerait à ses lecteurs ce que leurs écrans leur cachent. Le rôle doit être sans `for` ni filtre personnel, et de portée `all`, comme pour la reprise.

L'envoi par courriel dépend du chantier 17. D'ici là, `notify` prévient, et le fichier se télécharge dans l'application.

*Sans attendre :* une synthèse filtrée sur la période, exportée par la personne qui en a besoin, rend le même service.

### R9. Document sans gabarit et `.docx`

- **Mise en forme standard** (document dessiné par le moteur sans gabarit) : différée. Un gabarit PDF couvre les formulaires du pilote. Il faudrait écrire la même mise en page deux fois, sur `@pdfme/pdf-lib` et sur PDFBox.
- **Gabarit `.docx`** : écarté. Produire du `.docx` donnerait un document modifiable après signature. Produire du PDF depuis un `.docx` demanderait LibreOffice sur le serveur. L'analyste convertit son modèle en PDF à champs, une fois. À rouvrir seulement si un document officiel l'impose.
- **Reprise en xlsx** : inchangée, toujours différée ([`conception-reprise.md`](conception-reprise.md), section 0.8).

## 7. Preuves attendues

- **Vecteurs** `tests/vecteurs/tableau.json` : chaque type de R4, vide compris ; texte en `=`, `+`, `-`, `@` ; `_x0041_` écrit littéralement ; caractères de contrôle ; date-heure de part et d'autre de minuit dans un fuseau décalé ; 15 et 16 chiffres ; texte de 32 768 caractères.
- **Droits, par une famille de contrôles `exports`** : pour chaque écran exportable et chaque persona du jeu d'essai, les lignes de `format=values` sont exactement celles de la liste, et les colonnes celles que l'écran sert. Trois mutants à attraper : la portée oubliée, une colonne illisible servie, une coupure silencieuse.
- **Scénarios** : une étape `export` (`as`, écran, filtre) et son constat (nombre de lignes, colonnes, lignes contenues), jouée sur la référence et `spring-react`.
- **Client** : parcours « filtrer puis exporter » sur `suivi-achats`, sur une liste et une synthèse ; refus au-delà de la borne.
- **Délais** : un circuit à deux tours, avec une étape passée et une refusée ; les moyennes se vérifient à la main.
- **Lignes** : dix lignes dans un gabarit de dix rangées, la onzième refusée à la saisie ; projet `epreuve-documents`.

## 8. Étapes de réalisation

1. **Export** (R1 à R5) : a) écrivain, valeurs canoniques et vecteurs ; b) route dans la référence, scénarios ; c) `spring-react` ; d) client, famille de contrôles, documents.
2. **Délais par étape** (R6), sur `suivi-achats` (réalisée le 22 décembre 2026, section 12) : référence, `spring-react`, validateur, éditeur de tableau du studio.
3. **Lignes répétées** (R7), sur un gabarit du pilote : `maxItems` d'abord, seul et utile à part, puis les rangées dans les deux moteurs.

## 9. Grille EXT-02 et principes

| Question | Réponse |
|---|---|
| Un mécanisme existant suffit-il ? | Pour l'export, oui : aucun concept nouveau. Pour les délais, non : aucun agrégat ne lit l'historique. |
| Besoin récurrent ? | Export : quatre des projets d'exemple ont déjà un bouton « Exporter ». Délais et lignes : un besoin noté pour le pilote, donc réalisés sur son cas. |
| Compris sans code ? | Oui : « le tableau que je vois, dans Excel ». |
| Portable et testable ? | Oui : valeurs canoniques et vecteurs communs. |
| Migrations, sécurité, petites applications ? | Aucune table modifiée à l'étape 1 ; droits de la liste ; rien à activer. |
| Principes | P-02 et P-03 (même modèle, deux moteurs comparés), P-13 (droits calculés par le serveur), P-15 (trace), P-20 (pas de notion « rapport »). |

## 10. Ce qu'Ismaël peut vouloir revoir

Les choix qui engagent le plus, avec leur retour en arrière :

1. **Aucun délai par personne** (R6). L'ajouter plus tard est simple ; le retirer après usage ne l'est pas.
2. **Pas de `.docx`** (R9). Rien n'empêche de l'ajouter.
3. **Pas de droit « exporter »** (R2). L'ajouter ensuite retirerait un bouton à des utilisateurs qui l'ont.
4. **20 000 lignes** (R3). Une constante, relevable après mesure.

## 11. Notes de réalisation de l'étape 1

Réalisée le 22 décembre 2026 dans la référence, dans `spring-react` et dans le client web. Documents à jour : [`contrat-api.md`](contrat-api.md), [`execution.md`](execution.md), [`client-web.md`](client-web.md), [`fabrication.md`](fabrication.md), [`cibles/spring-react.md`](cibles/spring-react.md).

Précisions prises en route :

- **Entiers sans séparateur de milliers.** Le format Excel d'un entier est `0` : une année écrite « 2 027 » serait fausse.
- **Quinze chiffres montrés.** La règle des nombres trop longs compte les chiffres que la colonne montre. Sans cela, un taux calculé (36,1111…) devenait un texte, inutilisable dans un calcul.
- **`when` est sans effet sur l'export.** C'est une aide de présentation, pas un droit.
- **Synthèse vérifiée sur `conges`** et non sur `suivi-achats`, qui n'a pas de bouton d'export sur une synthèse. Le bouton de `tableau-absences` cite désormais son tableau par `target`.
- **Onglets par rôle.** La famille `exports` a révélé un défaut plus ancien des listes, corrigé dans les deux moteurs : le paramètre `screen` prenait le premier tableau du modèle, même réservé à un autre rôle. Dans un écran à onglets par rôle (« Mes demandes », « À valider »), une personne qui ne recevait pas le premier onglet voyait donc sa liste filtrée par la règle de cet onglet, le plus souvent vide.

Restent à faire : l'ouverture d'un classeur dans Excel lui-même (faite dans LibreOffice seulement). La borne de 20 000 lignes est confirmée le 22 décembre 2026 sur trois ans de demandes ([`tenue-en-charge.md`](tenue-en-charge.md), section 5).

## 12. Notes de réalisation de l'étape 2

Réalisée le 22 décembre 2026 dans la référence, dans `spring-react`, dans le client web et dans le studio, sur le projet fictif `suivi-achats` : une carte « Délais d'approbation » dans l'écran « Pilotage des achats » et un scénario à deux tours, un refus et des étapes passées, aux moyennes vérifiées à la main. Aucun écran nouveau.

Précisions prises en route :

- **`step` et `circuit` sont des libellés**, pas des noms techniques : c'est ce qui se lit. Une étape nommée porte son libellé d'aujourd'hui, une étape sans nom celui gardé par l'historique. Deux étapes de même libellé dans deux circuits se séparent en regroupant aussi par `circuit`.
- **`outcome` vaut « Accord » ou « Refus »**, en texte : aucune énumération du modèle ne le décrit.
- **Arrondi** : chaque durée est arrondie à deux décimales, puis agrégée ; une moyenne de durées garde deux décimales, et non deux de plus comme les autres nombres.
- **Ouverture inconnue** (circuit clos puis reconstitué) : l'étape est comptée, sa durée est vide.
- **La règle `filter` du composant ne lit que l'entité** ; le filtre de l'utilisateur lit aussi l'étape. Une règle propre aux étapes serait un usage de plus au métamodèle, sans besoin constaté.
- **Nom déjà pris** : une entité qui a déjà un membre `round` ou `duration` ne peut pas servir de source (`source-ambigue`). Un préfixe aurait alourdi tous les cas pour éviter celui-là.
- **Vue et filtre** : la comparaison des deux moteurs a révélé qu'un filtre mêlant l'étape et un membre de l'enregistrement ne trouvait rien dans la référence ; corrigé, et couvert par un test.
- **Studio** : « Ajouter à l'écran » propose « Les délais par étape » dès qu'un objet du module a un circuit, sur un tableau de bord aussi. Le reste (autre regroupement, autre mesure) passe par l'assistant ou l'éditeur de wf.
- **`dotnet-react`**, en pause, refusera un modèle qui demande `stepDurations/1` jusqu'à sa reprise : c'est désormais le cas de `suivi-achats`.

## 13. Notes de réalisation de l'étape 3

Réalisée le 22 décembre 2026 dans la référence, dans `spring-react` et dans le client web, sur le projet fictif `epreuve-documents` : une demande de sortie porte dix équipements complémentaires au plus, et le bon de sortie les montre sur sa seconde page. Trois scénarios : dix lignes dans dix rangées puis la onzième refusée, un bon figé, une demande écrite avant la borne dont le bon est refusé.

Précisions prises en route :

- **`relation` s'ajoute à la déclaration de R7.** La clé (`lignes`) est le préfixe des champs du gabarit, un nom du PDF qui ne se renomme pas ; la composition est un nom du modèle, que « renommer » doit suivre. Les confondre aurait cassé le gabarit au premier renommage.
- **Une colonne ne montre qu'une valeur de la ligne** (`value`). Une étape, une signature ou un code n'ont pas de sens par ligne.
- **La borne tient aussi hors de la liste.** Une ligne peut avoir son propre écran et désigner sa demande : elle est alors jugée sur la liste de cette demande. Limite connue de `spring-react` : deux ajouts au même instant peuvent passer tous les deux.
- **Une ligne se lit avec son parent.** Un rôle sans droit propre sur les lignes les voit dans la fiche ; le document n'en révèle donc pas plus. Un chemin qui continue vers une autre entité reste jugé comme avant (`document-revele-membre`, `document-chemin-cloisonne`).
- **Jeu d'essai** : une liste plus longue que sa borne est refusée par le validateur ; un scénario peut tenter de l'écrire, pour montrer le refus.
- **Mise à jour d'une application** : une borne changée est un contrôle changé, sans rien à décider ; les données gardent leurs lignes, et la migration donne la requête qui compte les dépassements.
- **Studio** (24 décembre 2026, maquette validée par Ismaël) : bloc « Lignes répétées » de la fiche d'un document et « Nombre de lignes au plus » de la fiche d'une relation (`blocLignesRepetees`, `docs/studio.md`). Une relation qui cesse d'être une composition perd ce nombre dans la même opération.
- **`dotnet-react`**, en pause, refusera ces modèles jusqu'à sa reprise.
