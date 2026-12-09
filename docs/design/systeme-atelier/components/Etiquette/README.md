# Etiquette

Un mot d'état en `label` (11 px semi-gras), coloré selon son sens, sans fond ni contour.

| Mot | Couleur |
|---|---|
| Ajouté, Confirmée, Vérifiée, Nouveau | `added` |
| Modifié, Hors demande, À confirmer, Aide modifiée | `changed` |
| Hypothèse | `assumption` |
| Rejetée | `ink-secondary` |
| Supprimé, Erreur | `removed` |
| Réservé à : …, Affiché sous condition : … (sur un composant d'un écran rendu) | `ink-secondary` |

- Pas de pastille pleine ni de badge à fond coloré : le studio reste calme, la couleur du mot suffit.
- L'état du modèle dans la barre du haut est la seule forme avec un point (`status-ok`, 7 px) suivi du mot « Modèle valide » ou « 2 erreurs ».
- Sur un écran rendu (revue, fiche d'un écran), l'étiquette se pose en tête du composant réservé ou conditionné, qu'un filet en tirets borde à gauche ; la description de la règle va en info-bulle, et la légende sous l'écran mène à la fiche de la règle ou du rôle.
