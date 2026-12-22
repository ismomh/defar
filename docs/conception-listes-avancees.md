# Listes : filtre avancé, vues personnelles, regroupement, aller à (lot L5-3)

> **Statut :** proposée et retenue par délégation le 22 décembre 2026 (DA-35), d'après la maquette UX-RT validée (captures 08 à 13 de l'étape 4). La palette « Aller à » n'y est pas dessinée : elle attend une maquette validée par Ismaël.
> **Portée :** client web générique seulement. Ni le modèle, ni le contrat, ni les serveurs ne changent.

## 1. Le besoin

Une personne qui traite des demandes cherche souvent la même chose : « en attente, et du site de Dakar ou d'un gros montant ». Aujourd'hui ses filtres se combinent toujours par « et », et elle les repose chaque matin.

## 2. Filtre avancé

- « Filtrer » propose « Filtre avancé (ET / OU) ». Il s'ajoute par « et » aux pastilles et aux droits : il ne peut que restreindre.
- Un groupe racine (« toutes » ou « au moins une ») et **un seul niveau** de sous-groupes. Au-delà, la phrase ne se lit plus.
- Mêmes champs et mêmes opérateurs que les pastilles (DT-11). Une condition dont la valeur manque est ignorée ; elle n'est pas envoyée.
- Une phrase en clair résume le filtre dans l'éditeur, puis au-dessus de la liste.
- **Adresse :** le filtre y va (`fa`), sauf si une condition porte sur un texte saisi librement. Dans ce cas il reste entier dans l'historique du navigateur (DT-3). Une adresse que le modèle n'admet plus est ignorée, condition par condition.
- L'export du tableau l'emporte avec les autres filtres.
- Bornes : 20 conditions, 5 sous-groupes.

## 3. Vues personnelles

- Dès que la liste diffère de sa vue (filtres, tri, regroupement, colonnes), « Vue modifiée » s'affiche avec « Rétablir » et « Enregistrer la vue… ».
- Une vue personnelle a un nom et repose sur une vue de l'analyste : elle garde sa règle, donc ne montre jamais plus qu'elle. Elle se renomme, se met à jour et se supprime.
- **Où :** dans le navigateur, par application, par utilisateur et par écran (DT-5). La personne le lit au moment d'enregistrer : la vue ne la suit pas sur un autre poste. Un stockage par le serveur viendra avec les vues partagées.
- La recherche n'est jamais gardée. Un filtre de texte l'est, parce que la personne enregistre elle-même la vue ; la fenêtre montre les filtres gardés.
- Au chargement, ce que le modèle ne connaît plus (attribut, valeur, vue de base) est retiré. Si un filtre est retiré, la vue le dit : sans lui, elle montrerait plus que son nom ne l'annonce.
- 20 vues par écran au plus.

## 4. Regroupement

- « Affichage » propose « Regrouper par » : une énumération, un booléen ou une relation vers un seul enregistrement, parmi les colonnes et les filtres de la liste.
- Les groupes et leurs comptes viennent du serveur (`…/aggregate`), donc portent sur **toute** la vue et pas sur la page. Le total d'un montant s'affiche si la liste montre exactement un montant.
- Chaque groupe charge dix lignes, puis « Afficher plus » par vingt-cinq. Seuls les cinq premiers groupes sont ouverts d'office.
- L'agrégat est plus strict que la liste (« lisible partout ») : un attribut qui n'est pas lisible par chaque rôle de la personne ne se propose pas. Si le serveur refuse, la liste revient sans regroupement et le dit.
- L'agrégat ne connaît pas la recherche. Pendant une recherche, le compte de chaque groupe vient de sa liste, et les totaux ne s'affichent pas.
- 50 groupes au plus ; au-delà, la liste le dit.
- Liste d'une entité seulement ; ni maître-détail, ni tableau de synthèse.

## 5. Aller à (Ctrl + K)

La maquette montre le champ « Rechercher ou aller à… » dans l'en-tête, sans l'écran qu'il ouvre. Proposition à dessiner puis à valider : aller à un écran du menu, à « Mes tâches », ou à un enregistrement récemment ouvert. Une recherche dans toutes les données demanderait une route au serveur : hors du lot.

## 6. Étapes

1. Filtre avancé.
2. Vues personnelles.
3. Regroupement.
4. Aller à, après validation de sa maquette.
5. Comparaison avec la maquette, feuille de route.

Chaque étape : tests unitaires, parcours et axe dans le navigateur, `docs/client-web.md`.

## 7. Écarts voulus avec la maquette

| Écart | Raison |
|---|---|
| Pas de case à cocher devant les groupes | actions sur plusieurs lignes, chantier 21 |
| Étiquettes « nouveau » absentes | elles signalaient, dans la maquette, ce qui restait à faire |
