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
- **C4. L'adresse de l'essai reste à part.** Le studio et l'essai ne partagent ni session ni script ; ils s'échangent quelques messages connus (« relire », « prêt », et pour la section 4 « ouvrir une page » et « le brouillon a changé »), dont la fenêtre et l'origine sont vérifiées.

## 4. Pourquoi ?

- **Q1. Seulement à l'essai.** L'explication est servie par le studio (`/api/essai/pourquoi`), jamais par une application livrée : elle nomme des règles et des rôles.
- **Q2. Une réponse, puis ce qui a été contrôlé, puis un geste.** La réponse vient du moteur de référence, qui vient de décider : mêmes droits, mêmes conditions, même enregistrement.
- **Q3. Ce qui est absent se montre.** En mode « Pourquoi ? », un champ ou un bouton masqué par un droit, un état ou une condition apparaît en pointillé, à sa place. Ce que le serveur n'envoie pas à la personne (réservé à un rôle) et un changement d'état qu'aucun bouton ne propose n'ont pas de place connue : le panneau les liste, « Absents de cet écran ».
- **Q4. Corriger depuis l'essai, seulement ce qui est sûr.** La page envoie la question, jamais une opération : le studio refait le calcul, et n'applique qu'une correction d'une liste fermée (laisser un rôle lire un objet ou un champ, montrer un champ, poser un bouton). Une correction qui laisserait une erreur dans le modèle est refusée. Elle entre au brouillon, avec les droits et la main de la personne, et s'annule.
- **Q5. Pour le reste, la page où le faire.** Chaque réponse porte l'adresse de l'élément en cause dans le studio.
- **Q6. Continuer comme une autre personne.** Quand quelqu'un d'autre peut le faire, la réponse propose de poursuivre l'essai à sa place, sur le même dossier.

### Comment la correction s'écrit

Dans le studio local, l'essai la reçoit lui-même et vérifie que la demande vient de sa propre page. Dans le Studio Web, la passerelle la reçoit sur l'adresse d'essai, vérifie l'origine, le droit de modifier et la main, puis la confie au projet comme toute écriture. Dans les deux cas le calcul est refait, essayé à blanc, puis écrit par une saisie ordinaire (`POST /api/essai/corriger`, `/annuler`).

## 5. Limites connues

- Hors du même site, un navigateur ne donne pas la session d'essai à un cadre : le volet le dit et renvoie à « Essayer ».
- « Pourquoi ? » porte sur les champs, les boutons et les refus d'une fiche ou d'un écran ; une ligne absente d'une liste s'explique par « Expliquer un droit », dans le studio.
- Une règle encore à développer ne se juge pas : la réponse le dit.
- Dans le studio local, les liens vers une page s'ouvrent dans l'onglet qui a lancé l'essai. S'il a été fermé ou rechargé, l'application demande de relancer l'essai.
