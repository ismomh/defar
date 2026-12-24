# Maquette UX-K : aller à (Ctrl+K)

Fenêtre ouverte par le champ « Rechercher ou aller à… » de l'en-tête, que la maquette UX-RT montre sans dire ce qu'il ouvre (lot L5-3, DA-35, [`conception-listes-avancees.md`](../../../conception-listes-avancees.md)). **Validée par Ismaël le 24 décembre 2026, puis réalisée** (`clients/web/src/coquille/AllerA.tsx`). Jetons des applications ([`tokens.json`](../../systeme-applications/tokens.json)), données fictives.

`maquette-UX-K.html` s'ouvre dans un navigateur, sans réseau : la saisie, les flèches, Entrée, Échap et Ctrl+K répondent.

| Écran | Capture |
|---|---|
| À l'ouverture : dossiers récents, puis écrans du menu | `captures/01` |
| Un mot saisi : écrans, vues, puis recherche dans une liste | `captures/02` |
| Rien de ce nom : chercher le texte dans une liste | `captures/03` |
| Thème sombre | `captures/04` |
| Téléphone, en pleine page | `captures/05` |

Choix retenus :

- rien au-delà de ce que la personne voit déjà : son menu, les vues de ses listes, « Mes tâches » ;
- dossiers récents gardés le temps de l'onglet, dix au plus, effacés à la déconnexion : leurs titres sont des données, et un poste peut être partagé ;
- pas de recherche dans toutes les données à la fois, qui demanderait une route au serveur et un contrôle d'accès par entité : le texte se cherche dans une liste choisie, qui s'ouvre avec cette recherche.
