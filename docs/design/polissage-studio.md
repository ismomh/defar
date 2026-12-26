# Polissage des écrans du studio

Suivi du travail demandé par Ismaël le 26 décembre 2026 : polir tous les écrans du studio et du Studio Web avec le skill Impeccable (`.claude/skills/impeccable`, commande `polish`), sans refaire le design. Le système Atelier ([`systeme-atelier/`](systeme-atelier/README.md)) l'emporte sur le skill. Ni la structure, ni la navigation, ni les couleurs, ni la police, ni la logique, ni les droits, ni les données, ni l'API ne changent.

Chaque écran est vu avant et après en clair et en sombre à 1360 et 1024 px, et à 390 px (téléphone). Les planches avant/après sont dans [`docs/captures/polissage/`](../captures/polissage/).

## Avancement

| Lot | Écrans | État |
|---|---|---|
| 1 | Connexion (et refus), invitation, mot de passe, mes projets, nouveau projet, importer, projet introuvable | fait |
| 2 | Administration : personnes, projets, limites, assistant, journal, retrait | fait |
| 3 | Cadre commun (barre, menu), vue d'ensemble, besoin, application, membres, recherche | fait |
| 4 | Objets gérés, fiche d'un objet, fonctionnalités et règles, cycles de vie, droits, matrice d'un module, expliquer un droit | fait |
| 5 | Écrans, créer un écran, automatismes, documents, reprises, structures, paramètres | fait |
| 6 | Jeu d'essai, données d'essai, scénarios, anomalies, assistant | fait |
| 7 | Propositions, revue, brouillon, relecture, publier, versions, bon de livraison, mise en service | fait |

## Choix faits

Quand un choix était ambigu, l'option la plus discrète a été prise.

- **Lot 1.** Un bouton sans contour, premier de son groupe, aligne son texte sur la colonne ; son fond de survol la déborde. Le titre d'une section de l'import passe à 15 px, la taille `heading` du système. Sur téléphone, toute commande a 44 px de haut.
- **Lot 2.** Les gestes d'une ligne se rangent à droite du tableau ; les chiffres ont une largeur fixe. Sur téléphone, les cinq onglets se partagent la largeur au lieu de sortir de l'écran.
- **Lot 3.** Menu replié : toute la largeur du rail se clique (44 px au lieu de 18). « Replier le panneau » reste visible en bas du menu. Quatre tuiles se rangent par quatre ou par deux, jamais trois et une. Sur téléphone, toute commande a 44 px de haut, comme le demande Atelier.
- **Lot 4.** Entre 901 et 1180 px, la liste du modèle passe de 400 à 280 px pour laisser la place à la fiche ; le jeton `size-column` ne change pas. Le tableau des transitions garde des colonnes lisibles et défile dans son cadre. Les ombres de la question « Expliquer un droit » et des cartes de confirmation disparaissent (Atelier : des filets, pas d'ombres).
- **Lot 5.** Les trois colonnes d'un document suivent la largeur de la fiche et non celle de la fenêtre ; elles restent trois à 1360 px. Sur téléphone, le titre amené en haut garde 16 px d'air.
- **Lot 6.** « Modifier » et « Supprimer » d'un enregistrement restent côte à côte au-delà de 1180 px. Un titre de scénario long passe au-dessus de ses gestes au lieu d'être écrasé.
- **Lot 7.** « Publier » du brouillon et de la relecture était écrit en bleu sur bleu, illisible : il est blanc. Les autres liens présentés en boutons prennent la couleur des boutons. Quand la revue passe l'une sous l'autre, la liste des changements prend toute la largeur.
