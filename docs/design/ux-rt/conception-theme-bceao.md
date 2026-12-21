# Thème d'organisation BCEAO et ergonomie de la liste et de la fiche

> **Statut :** **décisions V1 à V5 et points P1 et P2 tranchés par Ismaël le 21 décembre 2026** (section 8). Le reste (écarts, plan) est à instruire lot par lot. Ce document ne change rien au runtime de production et n'ajoute aucune bibliothèque d'interface.
> **Maquette :** `docs/design/maquettes/UX-RT/`, étape 7 : barre de maquette, réglage « Organisation : Standard ou BCEAO », adresse `?organisation=bceao`. Captures dans `docs/design/maquettes/UX-RT/captures/etape-7/`, avec les planches 18 à 21 qui comparent les deux thèmes à composition identique.
> **Registre :** [DA-16](../../decisions/registre.md#da-16--thème-dorganisation-distinct-du-thème-standard) (proposée).

## 1. Ce qui est demandé et ce qui est fait

| Demande | Réponse de la maquette |
|---|---|
| Thème BCEAO distinct du thème standard, jamais imposé dans le cœur | **Thème d'organisation** : une couche de jetons choisie à l'installation ou par organisation (`ORGANISATIONS` de `prototype/src/jetons.ts`). Le cœur et le modèle n'en savent rien, et le thème standard reste celui par défaut. |
| Palette de travail **non officielle** | Les valeurs fournies sont reprises telles quelles, et deux d'entre elles sont ajustées pour l'accessibilité (section 3). **Retenue pour le thème BCEAO (V1, 21 décembre 2026)**, sans être présentée comme la charte officielle certifiée. |
| Logo officiel | **Non utilisé, non redessiné.** Le logo neutre de l'application (« A ») est gardé. Un asset autorisé, fourni par l'organisation, viendrait par `designSystem.logo` (ressource `assets/`, décision 10 de `conception-documents.md`). |
| Couleurs métier découplées de la marque | Succès, attention, erreur et info restent des jetons sémantiques. La marque ne sert jamais à dire un état. |
| Doré avec parcimonie | Le doré n'apparaît qu'en filet décoratif de 3 px en haut de l'en-tête et du bloc du logo. Il n'est jamais du texte ni un état, et ne peut donc pas être confondu avec un avertissement. |
| Comparaison avec le bleu standard | Mêmes écrans, mêmes données, même persona : captures 01 à 08 (standard), 09 à 16 (BCEAO) et planches 18 à 21. |
| Thème sombre | Non exigé. En BCEAO, le mode sombre garde les surfaces sombres standard et éclaircit l'accent brun en #D2AE96 (8,66:1). Capture 17. |

## 2. Architecture du thème

- **Décision V2 (21 décembre 2026).** Les thèmes sont **définis par l'organisation**, qui en désigne **un par défaut**. Chaque **application** peut avoir un thème différent, choisi parmi ceux de l'organisation ; sans choix, elle reçoit le thème par défaut. Le thème standard de defar reste le défaut d'une organisation qui n'en définit aucun.
- **Points d'application de V2, confirmés le 21 décembre 2026 :**
  - **P1. Où l'application nomme son thème.** Par son nom seul dans le modèle (`designSystem.theme`, par exemple `"bceao"`), les valeurs restant hors du modèle, chez l'organisation. Comme la clé de structure d'un rôle `for`, le nom est une donnée de l'organisation : contrôlé à chaque démarrage, un nom inconnu fait démarrer l'application sur le thème par défaut avec une remarque à l'exploitant (jamais un échec). L'analyste le choisit dans une liste fournie par l'installation.
  - **P2. Accent du projet.** Un thème qui fixe une marque l'emporte sur `designSystem.primaryColor`, et le validateur le relève ; un thème sans marque (le standard) laisse le projet choisir son accent. C'est le comportement de la maquette.
- **Niveaux, du plus général au plus précis** :
  1. jetons standard ;
  2. thème choisi par l'application parmi ceux de l'organisation, ou le thème par défaut de l'organisation (surfaces, marque, accent, couleurs d'état ajustées) ;
  3. accent du projet (`designSystem.primaryColor`).
- **Verrouillage de l'accent.** Un thème qui porte une marque verrouille l'accent du projet : dans la maquette, le sélecteur « Projet » est désactivé et l'infobulle explique pourquoi (point P2).
- **Un seul point d'entrée.** Les jetons d'Ant Design 6 sont projetés par un seul `ConfigProvider` (`themeAntd`), et les variables CSS `--df-*` par `variablesCss`. Aucun composant n'est enveloppé, aucune bibliothèque n'est ajoutée.
- **Où vivent les thèmes** (proposition) : les définitions (valeurs) chez l'organisation, livrées avec l'installation par l'exploitant, jamais dans `app.json` ; l'application ne porte que le nom du thème choisi (P1). Les jetons minimaux du projet (décision 10) ne changent pas. Le thème est servi au client par `/api/meta/public`, comme le logo et la police aujourd'hui.

## 3. Palette et contrastes (WCAG 2.2 AA)

Le calcul a été fait sur les valeurs, avec la formule de luminance relative de WCAG 2.2.

| Jeton | Valeur | Contre | Rapport | Verdict |
|---|---|---|---|---|
| Texte | #1D2939 | panneau #FFFFFF / fond #F7F8FA | 14,70 / 13,83 | conforme |
| Texte discret proposé | #667085 | panneau / fond / **fond de marque #F5EEE8** | 4,97 / 4,68 / **4,33** | **échoue sur le fond de marque** |
| Texte discret retenu | **#5F6879** | panneau / fond de marque | 5,61 / 4,88 | conforme (ajustement) |
| Marque | #654331 | panneau / fond de marque | 8,75 / 7,61 | conforme |
| Texte sur bouton | #FFFFFF | marque / survol #4C3023 | 8,75 / 11,97 | conforme |
| Succès, erreur, info | #18794E, #B42318, #245A80 | panneau | 5,41 / 6,57 / 7,37 | conformes ; sur leurs fonds doux, 4,78 à 6,40 |
| Attention proposée | #92400E | panneau | 7,09 | conforme, mais trop proche de la marque (1,23:1 entre eux) |
| **Attention retenue (V3)** | **#B54708** | panneau / fond / fond doux #FDF2E2 / fond de marque | 5,43 / 5,11 / 4,90 / 4,72 | conforme ; 1,61:1 avec la marque, nettement plus orangé |
| Doré | #E8AD19 | panneau | **2,01** | décoratif seulement (exempté) ; jamais du texte ni un élément informatif |
| Bordure | #E4E7EC | panneau | 1,24 | séparations seulement (décoratives) |
| Contour de champ | **#7B8496** (ajouté) | panneau / fond | 3,76 / 3,54 | conforme (3:1 pour un élément non textuel) |
| Focus | #2563EB (standard, gardé) | panneau | 5,17 | conforme ; le focus est une fonction, pas une couleur de marque |

**Point de vigilance, levé par V3.** La marque #654331 et l'attention proposée #92400E étaient deux bruns proches (1,23:1). L'attention passe à un orangé brûlé, #B54708, qui reste conforme partout et se distingue de la marque ; une attention porte en outre toujours une icône et un mot.

## 4. Ergonomie de la liste (DataGrid)

| Point | Avant | Proposition faite dans la maquette |
|---|---|---|
| « À traiter » en trois endroits | entrée de menu « À traiter » (vue partagée), onglet « À traiter » de la liste, « Mes tâches » dans l'en-tête | **L'entrée de menu disparaît.** « Mes tâches » reste la boîte de réception transverse (tous modules). L'onglet « À traiter » reste une vue de l'analyste sur l'entité, et il gagne un bouton « Traiter à la suite » qui ouvre la vue partagée sur la première demande. |
| Ligne ouverte et lignes cochées | même fond d'accent doux et même barre | **Ligne ouverte** : fond neutre enfoncé, titre en gras, repère « Ouverte », `aria-current`, sans barre latérale. **Lignes cochées** : fond d’accent doux opaque, case cochée, `aria-selected`. Les deux peuvent se cumuler. |
| Filtres actifs | pastilles seulement | compteur sur « Filtrer » (« Filtrer 4 », nom accessible « 4 filtres actifs ») et lien « Effacer les filtres » (était « Réinitialiser ») |
| Colonnes et préférences | « Affichage », vue personnelle | gardés (étape 4) |

## 5. Ergonomie de la fiche

- **Modes.** Partagé (Split View) et superposé (Side Peek, Center Peek), comme aux étapes 1 et 2. Le passage d'un mode à l'autre garde la saisie.
- **En-tête piloté par les métadonnées** : propriété `entete` de l'entité, proposée au modèle et déclarée par l'analyste. Rien n'est codé en dur ; l'étiquette « Urgente », qui l'était, vient désormais de `marques`.

  ```json
  "entete": { "sousTitre": ["demandeur", "site", "categorie"], "valeurs": ["montant", "dateBesoin", "fournisseur"], "marques": ["urgente"] }
  ```

  - Ordre de l'en-tête : référence, état et marques, puis titre, sous-titre en une phrase, et valeurs prioritaires (la première mise en avant).
  - Une valeur déjà dans l'en-tête ne se répète pas dans les propriétés.
  - Sans `entete`, la fiche garde la forme des étapes précédentes.
  - Au métamodèle, ce serait une propriété facultative d'un écran `form` ou `detail` (grille EXT-02 : besoin récurrent, sur toutes les fiches ; lisible par un analyste ; sans effet sur l'exécution ni sur la sécurité, les valeurs passant par le même filtre que la fiche). Retenue (V4, 21 décembre 2026).
- **Actions accessibles.**
  - Sur ordinateur : la barre d'actions de l'en-tête.
  - Sur tablette et téléphone : la barre collante du bas.
  - L'action d'accent reste unique.
- **Suivi.** Les trois composants de DA-15 (situation, circuit, historique) sont intégrés dans les deux thèmes.

## 6. Correction annexe

Sur téléphone, la fiche en pleine page débordait à droite : la grille `1fr` prenait la largeur minimale du tableau des lignes. La grille passe en `minmax(0, 1fr)`, et le tableau des lignes défile dans son bloc. Les captures de l'étape 6 ont été refaites.

## 7. Écarts et impacts sur le runtime

| N° | Écart | Impact |
|---|---|---|
| T1 | Pas de thème d'organisation | socle : lecture d'un thème d'exploitation, projection dans `/api/meta/public` ; client : fusion des jetons avant le `ConfigProvider` |
| T2 | Pas d'en-tête déclaré | métamodèle (propriété facultative `entete`), validateur, studio (surface d'édition), client |
| T3 | Entrée de menu « À traiter » | aucune côté serveur : le menu vient des écrans ; à vérifier sur les projets d'exemple |
| T4 | Ligne ouverte et cochée confondues | client seulement (CSS et `aria-current`) |
| T5 | Compteur et « Effacer les filtres » | client seulement |

## 8. Décisions à valider

1. **V1. Tranchée :** la palette actuelle est retenue (avec les ajustements de la section 3), sans être présentée comme la charte officielle certifiée.
2. **V2. Tranchée :** thèmes définis par l'organisation, un thème par défaut, un thème possible par application (section 2) ; **P1** (le modèle ne porte que le nom du thème, nom inconnu : thème par défaut et remarque à l'exploitant) et **P2** (un thème à marque l'emporte sur l'accent du projet, relevé par le validateur) confirmés.
3. **V3. Tranchée :** attention en orangé brûlé #B54708 dans le thème BCEAO (section 3), appliqué à la maquette.
4. **V4. Tranchée :** propriété facultative `entete` (sous-titre, valeurs prioritaires, marques) d'un écran `form` ou `detail`, à concevoir au métamodèle avec son validateur, la référence, le client et une surface du studio ; sans elle, l'en-tête reste celui d'aujourd'hui.
5. **V5. Tranchée :** logo neutre tant qu'aucun logo autorisé n'est fourni par l'organisation ; jamais redessiné ; un logo reçu passe par `designSystem.logo` (ressource `assets/`).

## 9. Plan d'implémentation progressif

1. **Client seul, sans risque** : ligne ouverte et lignes cochées (T4), compteur et « Effacer les filtres » (T5), retrait de l'entrée « À traiter » (T3).
2. **Thème d'organisation** (T1), d'abord avec le seul thème standard pour valider la mécanique, puis BCEAO (V1 et V2 tranchées) et le choix d'un thème par application (P1, P2) ; contrôle automatique des contrastes en CI (axe) sur les deux thèmes.
3. **En-tête déclaré** (T2, V4 retenue) : schéma, validateur, référence, client, puis surface du studio.
4. **Suivi** (DA-15) en parallèle, sur le contrat actuel, puis avec les ajouts E2 à E8.
