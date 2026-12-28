# UX-BE : la page « Besoin »

Maquette du 28 décembre 2026, demandée par Ismaël (« au niveau besoin, […] une analyse détaillée et allons le plus loin possible »). **Validée par Ismaël le 28 décembre 2026, sans les thèmes, priorités et exemples ; réalisée le même jour** (`docs/studio.md`, « Besoin, de la phrase à la preuve ») : <https://claude.ai/artifact/NRGpTDJyjPoT1iqsGRcXhv>. `maquette-UX-BE.html` répond aux gestes ; la réglette du haut montre trois situations. Texte, exigences, scénarios et hypothèses viennent de `examples/conges` ; une phrase, trois verdicts, les thèmes, les priorités et les exemples sont inventés pour montrer les cas utiles.

## Déjà fait sans changer la page

Texte modifiable, découpage d'un texte collé ou d'un document Word, suggestions de liens, scénario écrit depuis une exigence, écarts, filtres : [`docs/studio.md`](../../../studio.md), « Besoin, de la phrase à la preuve ».

## Proposé

| Situation | Ce qui change | Écrit par |
|---|---|---|
| Lire et couvrir | Le texte à gauche, chaque phrase soulignée selon l'état de ses exigences ; la liste au milieu ; l'exigence choisie à droite. Des mots sélectionnés deviennent une exigence | `ajouterExigence` |
| Matrice | Chaque exigence face aux fonctionnalités, avec le nombre de scénarios de chaque case | rien |
| Thèmes, priorités, exemples (option) | Trois renseignements facultatifs par exigence, repris par le bon de livraison et le dossier à imprimer | **`requirements.json` à étendre** |

Les deux premières ne changent ni le format, ni les opérations, ni les droits. La troisième, **non retenue**, demanderait une décision au registre, un schéma étendu, une opération et une ligne au bon de livraison.

## À retenir pour le code

- Le lien entre une phrase et une exigence n'est pas dans le modèle : il se calcule sur les mots, comme les suggestions (`src/studio/suggestions-besoin.js`). La page doit le dire, et ne jamais en faire une anomalie.
- Une exigence reformulée s'éloigne du texte : elle paraît « ajoutée depuis », ce qui n'est pas une faute.
- La matrice défile dans son cadre, exigence figée à gauche ; sur `guichet-epreuve`, les fonctionnalités se groupent par module.
- Sous 1 000 px, les trois colonnes passent l'une sous l'autre ; une phrase se choisit aussi au clavier.
