# Confirmation

Confirmation d'une suppression ou d'un renommage (édition directe, [`conception-edition-directe.md`](../../../../conception-edition-directe.md), décision 6) : avant d'écrire, le studio essaie le geste à blanc et dit ce qu'il touche, chiffré. Rien n'est écrit avant le bouton du geste.

- Dessinée dans la fiche, sous son en-tête, à la place du geste : `role="alertdialog"`, titre en `body-strong` (« Supprimer l'objet « Zone demandée » ? »), sur `surface-muted` avec un filet `hairline` et `radius-lg`. Pas de fenêtre : la fiche reste lisible.
- Le texte, en phrases courtes : « Utilisé par 1 écran, 1 entité, 3 scénarios et 1 jeu de données » (« Utilisé par », chiffré par sorte, comme sur la fiche) ; le nombre de références qui resteront à corriger et deviendront des anomalies du brouillon ; ce qu'aucune surface ne sait corriger (« 1 persona du jeu d'essai devra être corrigé par l'assistant ») ; puis jusqu'à quatre résumés des changements.
- Deux boutons : le geste, nommé par son verbe (« Supprimer », « Renommer », « Retirer »), en `danger` ; « Annuler » en `ghost`. Échap annule. Le focus va au bouton du geste à l'ouverture et revient au Menu d'actions à la fermeture.
- Un geste que le serveur refuse (un élément du catalogue, une liste encore prise) ne propose que « Annuler », avec l'alerte « Impossible » qui dit pourquoi.
- Une fois écrit, le geste se défait par « Annuler la dernière saisie » de la page Brouillon, comme toute saisie.

Pourquoi pas `wf-modal` : la confirmation se lit avec la fiche qu'elle concerne (les écrans et règles qui citent l'élément y sont listés), et elle garde l'ordre de lecture et du clavier de la page.
