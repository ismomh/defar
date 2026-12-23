# Maquette UX-RT et application réelle : comparaison en clôture de L5-2

> **Date :** 22 décembre 2026. Demandée par Ismaël : voir le résultat à la fin, puis corriger.
> **Méthode :** mêmes écrans, même taille (1440 × 900, téléphone 390 × 844), application `suivi-achats` sur le moteur de référence, thème clair, densité compacte. Les couleurs et les données diffèrent parce que les deux applications diffèrent.
> **Planches :** [`docs/captures/client-web/comparaison-ux-rt/`](../../captures/client-web/comparaison-ux-rt/) (maquette à gauche, réel à droite) : liste, vue partagée, fiche à côté, pleine page, points à corriger, « Mes tâches », téléphone.

## 1. Écarts corrigés

| Écran | Avant | Maintenant |
|---|---|---|
| Fiche | titre générique (« Demande d'achat »), état loin du titre | nature et état au-dessus, nom de l'enregistrement en titre |
| Fiche à valider | « Votre décision est attendue » en étiquette, dans le circuit | encart en tête : étape, ancienneté, échéance ou retard, avancement |
| Pleine page | circuit et historique empilés avant le contenu | circuit et historique à droite, dès 1280 px de large |
| Fiche à côté | historique avant le contenu | historique après le contenu |
| Lecture | libellés aussi forts que les valeurs, très espacés | libellés discrets, devant leur valeur ; lignes resserrées |
| Actions | au bas de la fiche, hors de vue | barre toujours en vue, téléphone compris |
| Erreurs | message fugace, puis chaque champ | « 2 points à corriger » en tête, un lien vers chaque champ, onglet fermé compris |
| Encarts et étapes franchies | fond gris tiré de la couleur par Ant Design | fonds clairs des jetons |
| Téléphone, liste | une ligne par colonne | nom et montant, puis état et reste |
| « Mes tâches » | date seule | date et ancienneté |

Défaut trouvé au passage : un message flottant de maquette (« Commande passée ») restait affiché en permanence dans la liste des commandes. Sans condition `when`, il n'est plus dessiné.

## 2. Écarts gardés, avec leur raison

| Écart | Raison |
|---|---|
| Sous-titre et valeurs prioritaires (montant en grand, date, fournisseur), référence devant l'objet | **fait depuis** : en-tête déclaré par l'écran ([`conception-en-tete-de-fiche.md`](../../conception-en-tete-de-fiche.md)) |
| Actions en bas plutôt que sous le titre, sur grand écran | la rangée de boutons est placée par l'analyste dans l'écran ; elle reste à un seul endroit, toujours en vue |
| Circuit détaillé (tours précédents, étape dépliable), historique en onglet avec son compte, circuit prévu « Après la soumission » | [`conception-suivi-approbations.md`](conception-suivi-approbations.md), pas encore réalisée |
| Cases à cocher et actions sur plusieurs lignes | chantier 21 |
| Vues enregistrées par l'utilisateur, filtre ET / OU, regroupement | **fait depuis** ([`conception-listes-avancees.md`](../../conception-listes-avancees.md)) |
| « Rechercher ou aller à… » (Ctrl+K) | la maquette ne montre que le champ ; fenêtre à dessiner et à valider |
| Bouton « Trier » | le tri se fait par les en-têtes de colonnes et par « Affichage » |
| Portrait coloré devant chaque personne | le modèle ne dit pas qu'une relation désigne une personne |
| « Mes tâches » groupées par acte, « Traiter à la suite » | la liste est paginée par le serveur, la plus ancienne d'abord ; colonnes retenues par D-H3. « Traiter à la suite » : à reprendre avec L5-3 |
| Frise des états dans la fiche | posée par l'écran de `suivi-achats`, elle n'est pas dans la maquette |

## 3. Depuis la clôture de L5-2

- **En-tête de fiche** (DA-34) : référence, sous-titre et valeurs mises en avant, comme sur la maquette.
- **Thème de l'organisation** (DA-16) : couleurs de travail de la BCEAO, filet d'en-tête, clair et sombre, fournis par l'installation ([`fiche-theme-bceao.jpg`](../../captures/client-web/comparaison-ux-rt/fiche-theme-bceao.jpg)). La palette est non officielle.

## 4. Pour rejouer

`clients/web` construit, puis `node bin/essayer.js examples/suivi-achats -c examples/catalogue --interface clients/web/dist`. Les écrans sont ceux des planches. Avec le thème : ajouter `--themes deploiement/themes/themes.json`.
