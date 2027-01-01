# Aider l'analyste : pourquoi, et maintenant, l'application à côté, une condition en une phrase

Maquette UX-AN validée par Ismaël le 1er janvier 2027 (`docs/design/maquettes/UX-AN/`). Suite de l'essai du studio par un analyste (DA-49, DA-50). Registre : DA-51.

Rien ne change dans le métamodèle, ni dans le contrat d'une application : ces aides vivent dans le studio et dans son essai. Aucune opération typée nouvelle.

## 1. Une condition, partout la même phrase

- **P1. Une phrase se lit et s'écrit.** « Montant dépasse 500 000 et date de retour est plus de 3 jours après date de départ. » Calcul pur `src/studio/phrase-condition.js`, au-dessus de l'arbre du composeur (DA-46) : ce que la phrase ne sait pas dire reste au composeur, et rien n'est réécrit sans geste.
- **P2. Le modèle garde une règle nommée.** Une étape, un bouton, une liste, un traitement, des fiches visibles citent une règle ; la phrase en crée une. Sans nom donné, la règle porte sa phrase, et son nom suit la phrase quand elle change. Une règle qui sert ailleurs le dit avant d'être modifiée.
- **P3. « Refuser si ».** Un contrôle dit ce qui est refusé. Le modèle garde ce qui est accepté : l'inverse exact (`!`), pour qu'une valeur absente ne soit pas refusée par surprise.
- **P4. Le résultat à côté.** Chaque changement est jugé sur le jeu d'essai (`POST /api/regles/essai`, déjà là).
- **P5. Le composeur reprend la phrase.** « Ouvrir le composeur » enregistre la règle et l'ouvre : « ou », calculs, autres fiches.

## 2. Et maintenant ?

- **S1. Calculé, jamais retenu.** La suite logique d'un élément se lit dans le modèle (`src/studio/suites.js`, pur) : un bouton que rien ne montre, un objet sans écran, un objet que personne ne lit. Ce qui est fait à la main ailleurs est donc compté comme fait.
- **S2. Le nécessaire d'abord, le facultatif ensuite.** Un geste sûr se fait d'un clic ; un geste qui demande un choix ouvre la fenêtre qui existe déjà.
- **S3. L'accueil rappelle le nécessaire.** Rien à cocher pour « plus tard » : ce qui manque encore y figure tant qu'il manque.
- **S4. Une transition et un objet.** Ce sont les deux créations après lesquelles l'essai d'un analyste s'est arrêté.

## 3. L'application à côté

- **C1. Un volet, sur toutes les pages.** « Voir l'application » ouvre l'essai à droite, vu par la personne choisie. Sur une fenêtre étroite, il passe dessous.
- **C2. L'essai suit le modèle.** Après chaque saisie, le moteur de l'essai est rebâti sur le brouillon et reprend les enregistrements tels qu'ils étaient. Si le modèle a une erreur, l'essai garde sa dernière version et le volet le dit.
- **C3. Le dossier ouvert reste ouvert.** L'application relit sa description sans recharger la page ; ce qui est saisi reste.
- **C4. L'adresse de l'essai reste à part.** Le studio et l'essai ne partagent ni session ni script ; ils s'échangent deux messages connus (« relire », « prêt »), dont l'origine est vérifiée.

## 4. Pourquoi ?

- **Q1. Seulement à l'essai.** L'explication est servie par le studio (`/api/essai/pourquoi`), jamais par une application livrée : elle nomme des règles et des rôles.
- **Q2. Une réponse, puis ce qui a été contrôlé, puis un geste.** La réponse vient du moteur de référence, qui vient de décider : mêmes droits, mêmes conditions, même enregistrement.
- **Q3. Ce qui est absent se montre.** En mode « Pourquoi ? », un champ ou un bouton que la personne ne voit pas apparaît en pointillé, à sa place.
- **Q4. Corriger depuis l'essai, seulement ce qui est sûr.** La page envoie la question, jamais une opération : le studio refait le calcul, et n'applique qu'une correction d'une liste fermée (laisser un rôle lire un objet, montrer un champ). Elle entre au brouillon, avec les droits et la main de la personne, et s'annule.
- **Q5. Pour le reste, la page où le faire.** Chaque réponse porte l'adresse de l'élément en cause dans le studio.
