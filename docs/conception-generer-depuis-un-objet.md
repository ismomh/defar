# Conception : générer depuis un objet, et modèles de cycle de vie

**Statut : validée par Ismaël le 28 décembre 2026 avec la maquette [UX-GO](design/maquettes/UX-GO/README.md) (« Tout coder »), réalisée les 28 et 29 décembre 2026, étapes 1 à 4 (DA-44).** Écarts et précisions : section 6.

## 1. Demande

Depuis un objet géré, une action facultative génère ses écrans, son menu, son cycle de vie. Les cycles partent de modèles réutilisables, définis pour l'organisation et pour un projet.

## 2. Ce qui existe

- `composerEcran` (`src/gabarits-ecran.js`) compose déjà un écran, sa fiche, son entrée de menu et l'accès des rôles à la fonctionnalité, en opérations typées. Six formes, une page par écran.
- « Créer un cycle de vie » part d'une liste d'états à écrire et d'un premier bouton ; le reste se règle ensuite. Aucun modèle.
- Rien n'enchaîne les deux, et les droits sur l'objet se donnent à part.

## 3. Décisions

- **G1. Une page, une saisie.** « Générer… » sur la fiche d'un objet, au clic droit dans le schéma et après une création. Cycle, écrans, menu et droits se décochent un à un ; l'aperçu est à côté. Tout part en une seule saisie, qu'« Annuler » défait d'un coup.
- **G2. Rien de nouveau dans l'application.** Le résultat est fait des opérations typées existantes : il se modifie comme s'il avait été fait à la main. Ce qui existe déjà pour l'objet est montré et jamais écrasé.
- **G3. Un modèle est copié, pas lié.** Changer un modèle ne touche pas les cycles déjà créés : une application en service ne doit pas changer sans qu'on le décide.
- **G4. Les rôles d'un modèle sont des places à tenir** (« Demandeur », « Valideur ») : à l'emploi, on attribue chacune à un rôle du module, existant ou nouveau. La première place donne aussi à l'objet sa relation vers la personne, pour « voir les siennes ».
- **G5. Ce qu'un modèle contient :** états (départ, fin, modifiable), boutons, circuits et étapes d'approbation, champs exigés (créés sur l'objet s'ils manquent). Ni condition, ni règle, ni notification : elles citent les objets d'un projet. Elles sont nommées quand on garde un cycle comme modèle.
- **G6. Un modèle naît d'un cycle.** On garde un cycle comme modèle, on le remplace par un autre cycle ; pas de second éditeur.
- **G7. Deux niveaux.** Projet : un fichier `lifecycle-templates.json` à la racine, avec son schéma, écrit par des opérations typées, contrôlé par le validateur et absent du modèle résolu. Organisation : un fichier hors des projets, tenu par la passerelle du Studio Web et écrit par les administrateurs du studio seuls ; dans le studio local, un fichier désigné par réglage, comme les thèmes. À nom égal, celui du projet l'emporte.
- **G8. Quatre modèles fournis** au départ de l'organisation : validation simple, validation à deux niveaux, traitement d'une demande, publication.

## 4. Étapes

1. Format d'un modèle, schéma, opérations du projet, composition pure « modèle + objet + rôles → opérations », extraction depuis un cycle ; chaque modèle fourni doit donner un projet sans anomalie et un scénario vert.
2. Page « Générer… » et son aperçu.
3. Onglet « Modèles », « Garder comme modèle », et le choix d'un modèle dans « Créer un cycle de vie ».
4. Niveau organisation dans le Studio Web : fichier, droits, sauvegarde.

## 5. Hors de ce lot

Le sélecteur d'icônes (travail séparé, à réemployer ici), des modèles d'écrans ou d'objets, un lien suivi entre un modèle et ses copies.

## 6. Réalisée : précisions et écarts

- **Une personne d'essai par nouveau rôle**, facultative : sans elle, l'écran d'un nouveau rôle ne s'essaie pas. Elle prend une fiche libre du jeu d'essai ; quand il n'y en a plus, la page nomme les rôles que personne ne tient.
- **« À traiter » vit dans sa propre fonctionnalité**, donnée aux seuls rôles qui décident : sinon celui qui demande la verrait aussi. Chaque écran autre que la fiche a son entrée de menu.
- **« Créer un cycle de vie » renvoie à la page « Générer »**, sans écran coché, quand on part d'un modèle : une seule façon d'attribuer les rôles.
- **Remplacer un modèle par un cycle** se fait depuis « Garder ce cycle comme modèle », par « À la place de ».
- **Un modèle fourni ne se supprime pas** : l'organisation cesse de le proposer, puis le rétablit au besoin.
- **Le niveau organisation ne passe pas par le brouillon** : il vaut tout de suite dans tous les projets, et la page le dit avant d'écrire.
- Le sélecteur d'icônes viendra remplacer le choix d'icône de la page quand il sera disponible.
