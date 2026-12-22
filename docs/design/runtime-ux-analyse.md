# UX des applications du runtime : analyse, écarts et proposition

> **Date :** 15 décembre 2026. **Statut :** maquette UX-RT validée ; DT-1 à DT-11 et le lot L5-1 validés par Ismaël le 22 décembre 2026 (DA-18), lot réalisé le même jour dans `clients/web`. Lot L5-2 lancé le même jour par délégation : fiche à côté, au centre, en pleine page et en vue partagée réalisées ; colonnes de la liste, `views` et `open` (DA-29) aussi, avec leur saisie dans le studio ; comparaison avec la maquette et corrections faites ([`comparaison-l5-2.md`](ux-rt/comparaison-l5-2.md)). Le lot L5-3 reste à valider.
> **Entrée :** [`runtime-ux-recommandations.md`](runtime-ux-recommandations.md) (déposé le 15 décembre 2026), consigne d'Ismaël du même jour (Linear et Notion comme références, prototype sur des demandes d'achat).
> **Méthode :** lecture du code de `clients/web/` (React 19, Ant Design 6.7, TanStack Query 5, 11 200 lignes), de [`client-web.md`](../client-web.md), du registre wf (50 composants, wf 0.11.1), de [`expressions.md`](../expressions.md) et [`contrat-api.md`](../contrat-api.md) ; application `suivi-achats` lancée dans la référence et capturée (`/mnt/project-files/runtime-ux/captures/existant-*.png`).
> **Charte :** P-01 à P-20 inchangés. Toute nouvelle notion du modèle passe par la grille EXT-02 du [registre](../decisions/registre.md).

## 1. Lecture des recommandations

Le document est solide et compatible avec la charte. Il dit trois choses qui structurent tout le reste :

1. **Un seul client générique, mieux dessiné**, pas une réécriture : garder Ant Design et TanStack Query, personnaliser les jetons, ne pas envelopper chaque composant.
2. **Deux composants deviennent les plus aboutis** : le DataGrid (liste, filtres, affichage, actions) et le RecordDetail (une fiche, quatre conteneurs : Side Peek, Split View, Center Peek, pleine page).
3. **La sécurité ne bouge pas** : tout filtre, tri, compte et action reste exécuté et contrôlé par le serveur ; une préférence ou une vue ne donne jamais de droit.

Points que je retiens comme exigences fortes : séparer **sélection des données** (filtres) et **présentation** (affichage) ; Side Peek **non modal** qui ne redimensionne pas la liste ; Split View **qui** la redimensionne ; passage entre conteneurs sans perte de saisie ; état de la liste restauré au retour ; aucun faux progrès ni faux succès.

Trois réserves :

- **« Commence par »** n'existe pas dans le sous-ensemble traduisible en requête (`expressions.md`) : seul `in` (contient, sans casse) l'est. Je propose de ne pas l'ajouter (EXT-02, question 1 : « contient » suffit).
- **Les onglets de vues métier** (« Toutes », « Mes demandes », « À traiter ») et **le mode d'ouverture par défaut** de la fiche sont de nouvelles notions du modèle d'écran : elles demandent une fiche EXT-02 (section 5), pas une décision implicite du client.
- **Les actions de masse** relèvent du chantier 21 (lot L6), qui n'est pas conçu ; le prototype peut les montrer comme cible, la réalisation attend sa conception.

## 2. Ce qui existe

### Pile et architecture

React 19, TypeScript strict, Vite, Ant Design 6.7.2 (`antd`, `@ant-design/icons`), TanStack Query 5, React Router 8, dayjs, DOMPurify, Vitest, Playwright. Le rendu est un interprète du JSON wf : `rendu/` (registre de composants, repli), `ecrans/` (page d'écran, formulaire, approbation, historique, documents), `coquille/` (en-tête, menu, tâches, notifications, paramètres), `essai/`. Aucune UI propre à une application.

### Inventaire par exigence

Légende : **D** disponible, **A** à améliorer, **N** à concevoir, **R** différé (lot ultérieur).

| Exigence de la recommandation | Existant (preuve) | Verdict |
|---|---|---|
| Coquille : en-tête, menu groupé, fil d'Ariane, tâches, notifications | `Coquille.tsx` : en-tête à la couleur principale, menu par groupes, compteur de tâches, notifications | **A** : en-tête plein écran coloré et lourd ; menu non rétractable en icônes ; pas de recherche globale |
| Palette de commandes Ctrl/Cmd+K | — | **R** |
| Jetons de thème | `primaryColor`, `logo`, `font` (`App.tsx`, `styles.css`) ; `secondaryColor` et `theme` ignorés ; couleurs codées en dur (`#fff`, `#1c2530`, `#cf1322`) | **A** : pas de jetons sémantiques |
| Thème sombre | — (Atelier l'a, le client non) | **N** (Ant Design `darkAlgorithm` + jetons) |
| Densités | `size="middle"` fixe | **N** (`compactAlgorithm`, `componentSize`) |
| Liste : pagination, tri, recherche serveur | `Tableau.tsx` : `page`, `size`, `sort`, `q` temporisé 300 ms, `keepPreviousData`, annulation par `signal` | **D** |
| Barre d'outils compacte | Rangée de `Select` larges, un par chemin de `filters` (capture `existant-01`) | **A** |
| Filtres dynamiques champ / opérateur / valeur en pastilles | Égalité, « contient », période seulement ; pas d'opérateur, pas de pastille, pas de « vide / non vide » | **N** côté client ; **contrat suffisant** : `!=`, `<`, `>`, `in` sur liste, `!!`, `and`, `or`, `!`, `today` sont traduisibles |
| Filtres avancés ET / OU | — | **R** (même contrat, conception de l'éditeur) |
| Champs filtrables déclarés par l'analyste | `filters` sur `table` ; nombres et montants exclus (`cheminsFiltrables`) | **A** : ouvrir nombres et montants avec opérateurs |
| Nombre de résultats | Dans la pagination seulement (« N résultats ») | **A** |
| État de la liste restauré au retour, adresse partageable | Filtres, tri, page en `useState` : **perdus** au retour | **A** (priorité) |
| En-tête de tableau persistant, colonnes alignées | Montants alignés à droite ; pas d'en-tête collant | **A** |
| Statut iconographique et textuel | `Tag` coloré d'après le workflow | **A** (pastille + point, contraste) |
| Personne (avatar) | `avatar` + `bind` | **D** |
| Menu de ligne, actions au survol et au focus | — ; une ligne est un lien vers l'écran `screen` | **N** (reprend les actions existantes : ouvrir, transitions permises, documents, historique, copier le lien) |
| Sélection multiple et barre d'actions | — ; `selectable` de defar désigne la **ligne courante** d'un maître-détail, alors que `selectable` de wf désigne des **cases à cocher** | **N** + collision de vocabulaire à trancher (décision DT-6) |
| Actions de masse | — (chantier 21, L6) | **R** |
| Options d'affichage : colonnes visibles, ordre, largeur, densité | — | **N** (préférence locale) |
| Regroupement | Agrégats (`table` + `measure`) ; pas de liste groupée | **R** |
| Vues métier en onglets | — (un écran = une vue) | **N** + EXT-02 (DT-4) |
| Vues personnelles enregistrées | — | **R** (lot 3) |
| Kanban, Gantt | — (calendrier et planning : **D**) | **R** |
| Export | CSV 5 000 lignes, formules neutralisées | **D** |
| Maître-détail | `masterDetail` : deux colonnes fixes, première ligne choisie d'office, identifiant dans l'adresse | **A** : séparateur fixe, défilement commun, fiche vide pleine de tirets quand la liste est vide (capture `existant-03`) |
| Side Peek non modal | `drawer` de wf : `Drawer` d'Ant Design **modal** (masque), ouvert par un bouton `opens`, pas par une ligne | **N** |
| Center Peek | `modal` de wf, même limite | **N** |
| Pleine page | Écran `form` / `detail` à son adresse | **D** |
| Passage d'un conteneur à l'autre sans perte | Garde de sortie avec saisie (`useGarde`) | **A** |
| Fiche commune (en-tête, état, actions, sections, approbation, historique, documents) | `PageEcran.tsx` : titre, alertes, panneau d'approbation, documents, historique repliable, audit | **A** : la mise en page dépend de l'écran ; pas d'en-tête de fiche normalisé. Suivi : trois composants distincts (situation, circuit, historique), DA-15 et `ux-rt/conception-suivi-approbations.md` |
| Formulaires : validation à blanc, erreurs aux champs, 409, 422, garde | `formulaire.ts` : `validate`, `PATCH` avec `_version`, 409 propose de recharger, erreurs de composition | **D** ; **A** : barre d'actions collante, conflit montré côte à côte |
| Assistant multi-étapes | `wizard` : étapes dans l'adresse, validation par étape, 390 px | **D** |
| Squelettes, erreurs, accès refusé, 401 | `Skeleton` pour la fiche, pages d'erreur, retour à la connexion | **A** : squelette de liste absent, actualisation peu visible |
| Mobile, tablette | 390 px testé (`robustesse.spec.ts`), calendrier en vue Liste | **A** : la liste devient un tableau défilant (capture `existant-05`) |
| Accessibilité | Lien d'évitement, `:focus-visible`, noms accessibles, `aria-selected` | **A** : pas d'audit automatique (axe) |
| Mouvement réduit | Aucune animation propre | **N** (à poser avec les transitions) |
| Galerie de composants | — (banc de test `src/tests/banc.tsx`) | **N** |
| Mesures INP, LCP, CLS | — | **N** |

**Bilan.** Le socle fonctionnel est riche et sûr (données serveur, droits, conflits, workflow, historique, documents) ; ce qui manque est surtout la **couche d'interaction et de présentation** : jetons, barre d'outils, pastilles de filtres, menu de ligne, conteneurs de fiche, état d'URL. La plupart des manques se comblent **sans changer le contrat d'API** ; deux demandent une notion d'écran (vues, mode d'ouverture), une demande une API (actions de masse).

## 3. Raccord avec les travaux existants (sans doublon)

| Travail existant | Rapport avec cette recommandation | Proposition |
|---|---|---|
| Chantier 16, rang 11, lot **L5** « Thème et expérience des applications » | C'est le même chantier | La recommandation **devient le contenu de L5**, pas un chantier parallèle |
| Brief **UX-T** (amorce, `F-plan-ux-ui.md`, rang 8) | Quatre jetons, accueil, liste, fiche | **Remplacé** par le brief **UX-RT** (ce dossier), qui l'englobe |
| Système de design **Atelier** (`systeme-atelier/tokens.json`) | Studio, pas les applications | Réutiliser **la forme** (fichier de jetons, contrôle de contraste en test) ; identité distincte, plus neutre, accent = `primaryColor` du projet |
| Brief **UX-R1** page `/reprise` (en cours dans Claude Design) | Première page nouvelle du client | Garder son calendrier ; la page prendra les jetons UX-RT une fois validés (coût : une passe de style) |
| Chantier **21** « actions sur plusieurs lignes » (L6) | Actions de masse | Prototype oui, réalisation après sa conception |
| Chantier **22** « interfaces d'entités » (pendant le pilote, L2) | Écrans générés d'une entité | Les patterns UX-RT (liste + fiche + peek) sont la forme naturelle des écrans générés : à concevoir ensemble |
| Pilote (L2) | Vrais utilisateurs métier | Les mesures de la recommandation (temps de traitement, clics) se font au pilote |

## 4. Architecture UI proposée

```text
Modèle (écrans au format wf + ajouts de la plateforme)
  └─► Moteur de rendu (rendu/, inchangé dans son principe : nœud → composant du registre)
        └─► Patterns defar        : DataGrid, RecordDetail + conteneurs, AppShell, FilterBar, ViewOptions,
        │                           RowActions, StatusBadge, EmptyState / ErrorState / Skeleton
        └─► Jetons defar (--df-*) : sémantiques, clair / sombre, densité ; projetés en jetons Ant Design
              └─► Ant Design 6 (composants, algorithmes dark et compact) · TanStack Query (données, cache)
```

- **Composants techniques :** Ant Design reste la base. `Table` d'Ant Design suffit pour le DataGrid (colonnes fixes, en-tête collant, `rowSelection`, virtualisation `virtual` si besoin) ; pas de TanStack Table ni d'AG Grid en lot 1. `Splitter` d'Ant Design pour le Split View ; `Drawer` avec `mask={false}` pour le Side Peek ; `Modal` pour le Center Peek ; `Dropdown` à déclencheur clavier pour les menus de ligne.
- **Patterns defar :** une couche fine dans `rendu/` et `coquille/`, un composant par pattern, pas d'enveloppe par composant Ant Design.
- **État d'une liste :** un seul objet sérialisable (filtres, tri, page, vue, élément actif) ; filtres, tri, page et élément actif dans l'adresse ; recherche libre dans l'état d'historique, pas dans l'adresse (DT-3).
- **Préférences d'affichage :** stockage local par application, utilisateur, écran (DT-5) ; jamais de valeur de donnée.
- **Données :** TanStack Query inchangé ; clés déjà partitionnées par application et utilisateur (`cles` de `outils.ts`) ; préchargement de la fiche au survol seulement si la ligne est lisible (même requête que l'ouverture).
- **Jetons :** `docs/design/systeme-applications/tokens.json` (clair, sombre, densités) produit à partir des maquettes validées ; `styles.css` ne lit plus que des variables ; `primaryColor` du projet devient l'accent, contrôlé à 4,5:1 sur les deux thèmes (repli automatique sinon).

## 5. Décisions techniques à prendre

| N° | Décision | Options | Recommandation |
|---|---|---|---|
| DT-1 | Bibliothèque de composants | (a) Ant Design 6 personnalisé ; (b) shadcn/ui + Radix ; (c) mixte | **(a)** : tout le client y est, `darkAlgorithm` et `compactAlgorithm` couvrent thème et densité ; (b) réécrirait le client pour son apparence, ce que la recommandation exclut |
| DT-2 | Grille | (a) `Table` d'Ant Design ; (b) TanStack Table sans tête ; (c) AG Grid | **(a)** en lot 1 ; réévaluer (b) seulement si l'ordre des colonnes par glisser, le regroupement ou l'édition en cellule l'exigent (lot 3) ; (c) écarté (poids, licence) |
| DT-3 | État de la liste dans l'adresse | (a) tout dans l'adresse ; (b) filtres, tri, page, vue, élément actif dans l'adresse, recherche libre dans l'état d'historique ; (c) rien | **(b)** : adresse partageable, aucune saisie libre (possiblement sensible) dans l'adresse ; les identifiants de relation y vont (ils ne donnent aucun droit) |
| DT-4 | Vues métier et mode d'ouverture déclarés dans le modèle | (a) attributs de plateforme sur `table` : `views` (libellé + règle `filter` + tri) et `open` (`peek`, `split`, `page`) ; (b) déduits sans modèle ; (c) plusieurs écrans | **(a)**, avec fiche EXT-02 au lot 2 ; en lot 1, aucun changement de schéma : le Side Peek s'applique quand une ligne ouvre un écran `form`/`detail` de la même entité, avec « Ouvrir en pleine page » |
| DT-5 | Préférences d'affichage | (a) `localStorage` par application, utilisateur, écran, avec l'empreinte du modèle ; (b) table serveur | **(a)** en V1 (colonnes, largeur, densité, mode d'ouverture) ; références invalides retirées en silence au chargement ; (b) avec les vues partagées |
| DT-6 | Collision `selectable` (wf : cases ; defar : ligne courante) | (a) garder `selectable` pour le maître-détail et ajouter `multiSelect` ; (b) aligner sur wf et renommer l'usage defar | **(a)** : ne casse aucun écran existant ; à confirmer avec wf (proposition dans `propositions-wf.md`) |
| DT-7 | Icônes | (a) `@ant-design/icons` (déjà là, correspondance des icônes wf faite) ; (b) Lucide | **(a)** ; Lucide seulement si la maquette validée l'exige (nouvelle dépendance, nouvelle correspondance) |
| DT-8 | Police par défaut | (a) pile système ; (b) Inter embarquée dans le client (OFL) | **(b)** si la maquette la retient, servie par le client (pas de CDN) ; `designSystem.font` du projet garde la priorité |
| DT-9 | Galerie de composants | (a) Storybook ; (b) page de démonstration interne au client, en développement seulement, sur le banc de test existant | **(b)** : pas de nouvelle chaîne d'outillage ; captures Playwright de la galerie en clair et sombre |
| DT-10 | Accessibilité automatisée | (a) `@axe-core/playwright` en dépendance de développement ; (b) contrôles manuels | **(a)** dans les essais de bout en bout de la galerie et de trois écrans |
| DT-11 | Opérateurs de filtre | Limiter aux opérateurs du sous-ensemble traduisible | Oui : texte (contient, est, n'est pas, vide), nombre / montant / date (=, ≠, <, ≤, >, ≥, entre, vide), date relative (`today` ± n), énumération (est, n'est pas, parmi), relation (est, parmi), booléen ; **pas de « commence par »** |

## 6. Intégration dans la feuille de route

Sans changer l'ordre validé, je propose de **remplir le lot L5** avec cette recommandation et de le découper :

| Sous-lot | Contenu | Quand |
|---|---|---|
| **L5-0 Conception** | Brief UX-RT dans Claude Design, validation par Ismaël, `tokens.json` des applications, fiches DT-1 à DT-11 | **Maintenant**, en parallèle de la reprise (L1) : c'est du travail de conception, sans code |
| **L5-1 Fondations et DataGrid** | Premier lot de réalisation (section 7) | **Avant le temps 1 du pilote (L2)** — tranché, réalisé le 22 décembre 2026 : c'est la seule avance proposée, parce que le pilote est la première fois que de vrais utilisateurs verront une application ; sinon après L4 comme prévu |
| **L5-2 Split View et conteneurs** | Split View redimensionnable (refonte de `masterDetail`), Center Peek, passage fluide entre conteneurs, options d'affichage (colonnes, ordre, largeur), fiche EXT-02 `views` / `open` | Pendant le pilote |
| **L5-3 Vues et filtres avancés** | Vues personnelles, filtres ET / OU, regroupement serveur, Ctrl/Cmd+K | Selon le pilote |
| L6 (inchangé) | Actions de masse (chantier 21), édition en cellule, Kanban | Après conception dédiée |

Mises à jour documentaires proposées : `F-plan-ux-ui.md` (UX-T remplacé par UX-RT, priorité remontée au rang 3 après UX-R1 et UX-R2), `feuille-de-route.md` (contenu de L5).

## 7. Premier lot recommandé (L5-1), après validation des maquettes

1. **Jetons et thèmes :** `systeme-applications/tokens.json`, variables `--df-*` sémantiques, clair / sombre / système, densités compacte et confortable, accent contrôlé ; `styles.css` sans couleur en dur ; test de contraste comme pour Atelier.
2. **Coquille :** en-tête allégé, menu latéral rétractable en icônes, bascule de thème et de densité dans le menu de la personne.
3. **DataGrid de base :** en-tête de page (titre, compteur, action principale, menu des secondaires) ; barre d'outils compacte (recherche, « Filtrer », « Affichage ») ; pastilles de filtres éditables sur les chemins `filters` existants avec les opérateurs DT-11 ; en-tête collant ; pastille d'état ; menu de ligne (ouvrir, ouvrir en pleine page, copier le lien, transitions permises, documents) accessible au clavier ; états vide, aucun résultat, chargement (squelette de lignes), actualisation discrète, erreur avec réessai, accès refusé.
4. **État restauré :** DT-3, retour à la liste à la même page, même filtre, même ligne en vue.
5. **Side Peek :** fiche existante dans un panneau non modal à droite, liste utilisable, précédent / suivant, Échap, « Ouvrir en pleine page », garde de saisie au changement de ligne ; pleine page sous 720 px.
6. **Correctif maître-détail :** état vide guidé à la place d'une fiche pleine de tirets (capture `existant-03`).
7. **Preuves :** galerie (DT-9), captures avant / après (clair, sombre, 1440, 1024, 390), essais Playwright (retour à la liste, changement de ligne avec saisie, Échap, clavier, mouvement réduit), axe (DT-10), non-régression des trois applications de référence et de leurs scénarios rejoués à l'écran.

**Hors du lot :** multi-sélection et actions de masse, vues enregistrées, ET / OU, regroupement, Split View redimensionnable, Center Peek, tout changement de schéma ou de contrat.

**Critère de sortie :** les écrans de `suivi-achats`, `gestion-salles` et `conges` passent leurs scénarios à l'écran sans changement de modèle, et ressemblent aux maquettes validées à densité et thème égaux.

## 8. Brief Claude Design

Prompt prêt à coller et liste des pièces : `/mnt/project-files/runtime-ux/brief-UX-RT-claude-design.txt` (copie : [`runtime-ux-brief-claude-design.md`](runtime-ux-brief-claude-design.md)). Captures de l'existant : `/mnt/project-files/runtime-ux/captures/`.
