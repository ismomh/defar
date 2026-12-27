# Maquette UX-AP : page « Application » réorganisée

Demandée par Ismaël le 27 décembre 2026. **Validée par Ismaël le 27 décembre 2026**, puis réalisée. Habillage et jetons du studio lui-même, contenu fictif. `maquette-UX-AP.html` s'ouvre dans un navigateur ; un choix en haut montre chaque situation.

| Situation | Capture |
|---|---|
| Projet vide : par où commencer | `captures/01` |
| Modules et menu | `captures/02` |
| Apparence, rien de choisi, puis logo et couleur choisis | `captures/03`, `captures/04` |
| Couleurs fixées par le thème de l'organisation | `captures/05` |
| Connexion et courriels | `captures/06` |
| Capacités, rangées par usage | `captures/07` |
| Déposer une police | `captures/08` |
| Thème sombre, téléphone | `captures/09`, `captures/10` |

## Ce qui manquait à « Apparence »

| Réglage | Modèle et applications | Opération | Studio avant |
|---|---|---|---|
| Logo | affiché en haut du menu | `deposerLogo`, `modifierSystemeDeDesign` | aucun écran |
| Police | à l'écran et dans les documents | `deposerPolice`, `modifierSystemeDeDesign` | aucun écran |
| Couleur principale | boutons, liens, choix courant | `modifierSystemeDeDesign` | un code à taper, sans aperçu |
| Thème de l'organisation | fichier de l'installation (`DEFAR_THEMES`) | `modifierSystemeDeDesign` | un nom à deviner quand l'installation n'en a pas |
| Contenu des courriels | `email.content` | `reglerCourriels` | aucun écran |

`secondaryColor` n'est pas montrée : elle n'a encore aucun effet.

## Partis pris

- quatre onglets, chacun avec son adresse ; un projet vide montre des étapes, pas des sections vides ;
- aucune opération nouvelle, aucun changement du métamodèle, des droits ou des données ;
- l'aperçu suit le calcul de lisibilité des applications (`clients/web/src/theme/jetons.ts`) : une couleur trop claire est foncée, et on le voit ;
- le thème de l'organisation ne paraît que si l'installation en fournit, ou si le projet en cite déjà un ;
- le bouton « Jeu d'essai » quitte l'en-tête : il reste un onglet de « Scénarios » et devient un lien près de « Qui se connecte » ;
- déposer une police demande de confirmer sa licence, comme le schéma le prévoit déjà (« son dépôt vaut déclaration »).

## Écarts à la réalisation

- le thème BCEAO de travail est proposé dans le studio en ligne, sans être imposé ;
- un groupe sans icône montre un « + » à sa place ;
- la page dit « Présentes » des capacités prêtes, car certaines le sont d'office.
