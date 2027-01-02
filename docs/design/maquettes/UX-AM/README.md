# UX-AM : les actions métier en phrases

Maquette proposée le 2 janvier 2027, à valider par Ismaël avant tout code. Conception : [`docs/conception-actions-metier.md`](../../../conception-actions-metier.md). Contenu fictif.

`node construire.mjs <sortie.html>` assemble la page : style et icônes repris de UX-AP et de UX-AN, corps dans `corps.html`. La liste en haut montre chaque situation ; l'adresse la retient (`#phrases`, `#refus`…).

1. **Ajouter une action à « Approuver ».** Une transition dit « Ce qui se fait ensuite » ; une entrée de plus : « Agir sur d'autres fiches ».
2. **Écrire et essayer.** Une phrase par ligne, dans l'ordre. À droite, ce que l'action ferait sur une demande du jeu d'essai, sans rien écrire.
3. **L'essai refuse.** La phrase qui bloque est en rouge, les suivantes sont grisées, et le message est celui que la personne lira.
4. **Préparer un document avec ses lignes.** Une réception reprend les lignes d'une demande et propose le reste à recevoir. Le contrôle du dépassement vaut aussi pour une saisie à la main.
5. **Dans l'application, réceptionner en deux fois.** Rien n'est enregistré tant que la personne n'a pas corrigé et enregistré.
6. **Dans l'application, tout ou rien.** Sans ligne budgétaire, l'approbation est refusée, et rien n'est écrit.
7. **Relire avant d'accepter.** L'application écrit à la place de la personne : c'est une question, jamais une ligne parmi d'autres.
