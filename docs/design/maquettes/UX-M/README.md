# Maquette UX-M : agir sur plusieurs lignes

Complète la maquette [UX-RT](../UX-RT/README.md) (étape 4, captures 01 à 07 et 14), déjà validée, qui montre la sélection dans une liste. Conception : [`conception-actions-groupees.md`](../../../conception-actions-groupees.md) (chantier 21, DA-36). **Validée telle quelle par Ismaël le 24 décembre 2026**, puis réalisée. Jetons des applications ([`tokens.json`](../../systeme-applications/tokens.json)), données fictives.

`maquette-UX-M.html` s'ouvre dans un navigateur, sans réseau. Tout répond : cocher, confirmer, arrêter.

| Écran | Capture |
|---|---|
| Sélection : chaque bouton dit combien de dossiers il peut traiter | `captures/01` |
| Confirmation, avec les dossiers laissés et leur motif | `captures/02` |
| Refus : un même motif pour tous | `captures/03` |
| Traitement en cours, avec « Arrêter » | `captures/04` |
| Compte rendu, avec un refus de l'application | `captures/05` |
| Réseau coupé : ce qui est fait, à vérifier, non traité | `captures/06` |
| « Mes tâches », avec des objets différents | `captures/07` |
| Réglage par l'analyste, dans le studio | `captures/08` |
| Thème sombre | `captures/09` |
| Téléphone : liste, confirmation, « Mes tâches » | `captures/10` à `12` |

Écarts voulus avec UX-RT :

- seules les actions permises par l'analyste sont proposées, au lieu de toutes ;
- « Arrêter » pendant le traitement ;
- 200 dossiers au plus ;
- pas d'export de la sélection : un fichier écrit par le navigateur échapperait au journal des exports ;
- sur téléphone, un bouton « Sélectionner » montre les cases.
