# Saisie

Zone de saisie de l'assistant : le texte, le mode (Discuter / Proposer) et la cible de la conversation.

- Carte `bg`, contour `control-border`, rayon `radius-2xl`, ombre `shadow-window`, centrée sous le fil (680 px au plus).
- Au-dessus du champ, une ligne en `label` dit ce que fait le mode : « Discuter : questions et explications, aucune modification » ou « Proposer : l'assistant prépare des changements que vous relirez ».
- L'indication du champ invite à un cas concret, jamais à une confirmation (principe du studio : demander des exemples plutôt que « c'est bien ça ? »).
- La cible (« Ciblé sur Réservation ») vient de l'élément sélectionné dans une vue ; elle se retire d'un bouton à `aria-label`.
- Bouton d'envoi `accent` à icône seule, `aria-label="Envoyer"`.
