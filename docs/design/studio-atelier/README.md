# Studio : direction visuelle « Atelier »

Direction retenue par le porteur le 7 décembre 2026, parmi trois pistes dessinées dans Claude Design (Atelier, Conversation, Récit). Le canevas d'origine garde les trois pistes et les écrans ci-dessous.

La retenue est l'**Atelier**, avec deux idées reprises des autres pistes :

- de **Conversation**, l'aperçu « ce que verra l'utilisateur » : à la relecture d'une proposition, l'écran touché est rendu avec le jeu d'essai, pour un rôle choisi ;
- de **Récit**, l'obligation de trancher : une ligne ajoutée par hypothèse ou hors du périmètre de la demande n'est ni cochée ni décochée d'office. L'analyste choisit « Garder » ou « Écarter », et « Accepter » reste inactif tant qu'un point attend.

Demande du porteur après coup : un menu latéral **avec des icônes**, **repliable**. Replié, il ne garde que les icônes, avec leur nom au survol.

## Écrans

Les fichiers `.dc.html` sont les sources des maquettes du canevas : de l'HTML avec des styles en ligne. Ils servent de référence visuelle et de comportement. Le studio ne les exécute pas.

| Fichier | Écran | Ce qu'il montre |
|---|---|---|
| `Revue.dc.html` | Revue d'une proposition | Trois colonnes : navigation, lignes de la proposition (dans le périmètre / à trancher), puis « Ce que verra l'utilisateur » ou « Modèle ». |
| `Ensemble.dc.html` | Vue d'ensemble | À traiter, ce que décrit le modèle, qui fait quoi, dernière fabrication et parties à développer. |
| `Assistant.dc.html` | Assistant | Conversation, carte de proposition qui mène à la revue, modes Discuter et Proposer, cible de la conversation. |
| `Besoin.dc.html` | Besoin et hypothèses | Exigences avec leur traçabilité ; hypothèses à confirmer ou à rejeter avec un motif. |
| `Brouillon.dc.html` | Brouillon | Étapes enregistrées, retour à une étape avec confirmation, changements depuis la version publiée. |

## Jetons

| Rôle | Valeur |
|---|---|
| Police | `-apple-system, "SF Pro Text", Inter, system-ui, sans-serif`, 13 px, interligne 1,45 |
| Texte | `#1D1D1F` ; secondaire `#6E6E73` ; tertiaire `#3A3A3C` |
| Fonds | page `#FFFFFF`, panneau latéral `#F6F6F8`, zone de détail `#FBFBFD`, élément actif `#E3E3E8` |
| Filets | `#E5E5EA` (séparations), `#F0F0F2` (lignes internes), `#D2D2D7` (contours des boutons et champs) |
| Accent | `#0071E3` (action principale, sélection) ; texte d'accent `#0058B0` |
| Ajouté / valide | `#1E7A3A` sur `#F1F8F3` |
| Modifié / hors demande | `#9A5200` |
| Hypothèse | `#5B3FB0` |
| Rayons | 7 px (boutons), 9 à 10 px (lignes), 12 px (cartes), 14 px (fenêtres) |
| Hauteurs | barre du haut 52 px ; boutons 30 à 32 px ; lignes du menu 32 px ; panneau 216 px déplié, 60 px replié |

Pas de dégradé, pas d'émoji, pas de carte à bordure colorée, pas de chiffre inventé : chaque nombre affiché vient du modèle ou d'une vérification.

## Système de design

Ces jetons et les composants du studio sont réunis dans le système de design **defar Atelier** (`docs/design/systeme-atelier/` : `tokens.json` clair et sombre, charte `README.md`, un dossier par composant avec son aperçu). Il est publié dans Claude Design pour dessiner les écrans suivants avec les mêmes briques : https://claude.ai/artifact/Ey9kyvygnhvuV35GQzNsZY (privé, à partager depuis la page).
