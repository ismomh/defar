# Icônes : choisir, chercher, importer

Demandé par Ismaël et validé sur la maquette [UX-IC](design/maquettes/UX-IC/README.md) le 28 décembre 2026 (« Tout coder », DA-45). Une icône se choisit pour un groupe du menu, une entrée de menu, un bouton ou un composant d'écran, dans la même fenêtre partout.

## D'où vient une icône

| Nom écrit dans le modèle | Dessin |
|---|---|
| un nom de [Tabler](https://tabler.io/icons) (`truck`, `file-text`…) | bibliothèque `src/icones/tabler.json` : 5 698 icônes de la version 3.63.0, licence MIT (`src/icones/LICENCE-tabler.txt`) |
| ce nom suivi de `-filled` (`star-filled`) | version pleine, quand elle existe (1 375 icônes) |
| `projet-…` | icône du projet, dans `icons.json` |
| un ancien nom de wf (`chart`, `grid`, `image`, `info`, `more`…) | l'icône Tabler équivalente (`ALIAS` de `src/icones/dessin.js`) : les modèles existants restent valides |

La bibliothèque est committée et servie par le studio : aucun appel à un service extérieur. Elle se régénère par `node scripts/importer-icones.mjs <paquet @tabler/icons>`.

Un dessin a partout la même forme : `{ viewBox, attrs, shapes, mask? }`, où une forme est `[balise, attributs, enfants?]`. `mask` : les formes découpent la couleur du texte voisin (blanc devenu trou). `svgDe` (`src/icones/dessin.js`) est la seule fonction qui en fait du SVG, en n'écrivant qu'une liste fermée d'attributs.

## Chercher

`src/icones/recherche.js`, pur, joué dans la page. On tape un mot de tous les jours : le dictionnaire `src/icones/mots.txt` (« livraison », « congé », « approuver ») donne d'abord les icônes choisies pour ce mot, puis leurs voisines. Un nom Tabler ou un mot anglais marche aussi. Sans rien taper, la fenêtre propose des icônes d'après le libellé de l'entrée ou du bouton, celles que l'application emploie déjà, celles du projet, puis les plus courantes ; les catégories mènent au reste.

Pour qu'un mot trouve mieux, on l'ajoute à `mots.txt` (`mot:icône,icône`) et on relance le script ci-dessus.

## Importer

« Importer un SVG », dans la fenêtre de choix ou dans « Application », « Apparence » : un fichier déposé, ou du code collé.

**Un SVG peut contenir du code** (script, gestionnaire d'événement, lien, image ou police distante). Le fichier n'est donc ni envoyé au serveur, ni enregistré, ni affiché :

1. `src/icones/lire-svg.js` le lit dans la page et en **recopie** les formes d'une liste fermée (tracés, rectangles, cercles, ellipses, lignes, polygones, groupes), avec les attributs connus et des valeurs contrôlées. Rien n'est « nettoyé » : ce qui n'est pas reconnu n'a pas de chemin vers l'application, et la fenêtre dit ce qui n'a pas été repris.
2. Le serveur rejuge le résultat par le schéma `schemas/icons.schema.json`, **la frontière de sécurité**, et par `defautDeLIcone` (64 Ko au plus, 8 niveaux de groupes au plus). Le contrôle de la page n'est qu'une aide.
3. Le client d'une application n'écrit, lui aussi, que des balises et des attributs connus.

Un logo reste une ressource (PNG ou JPEG) ; un SVG déposé comme ressource est toujours refusé (`src/ressources.js`).

Une icône importée prend la couleur du texte voisin (thème, bouton, sélection), ou garde les siennes (`ownColors`).

## Dans le projet

`icons.json`, à la racine, facultatif :

```json
{
  "$schema": "https://fabrique.local/schemas/icons/v1.json",
  "icons": {
    "projet-tampon": { "label": "Tampon", "viewBox": "0 0 24 24", "attrs": { "fill": "none", "stroke": "currentColor", "stroke-width": "2" }, "shapes": [["circle", { "cx": "12", "cy": "12", "r": "9" }]] }
  }
}
```

- Le **nom** ne change jamais ; seul le libellé se modifie. Une icône n'entre donc pas dans `REFERENCES_NOYAU` ; où elle sert vient de `usagesDesIcones` (`src/icones/index.js`).
- `ajouterIcone`, `modifierIcone` et `supprimerIcone` ([`edition.md`](edition.md)) sont les seules écritures, réservées à l'analyste ; une icône qui sert encore ne se supprime pas.
- L'assistant choisit parmi les icônes de la bibliothèque et du projet ; ces trois opérations ne lui sont ni servies ni permises.
- Validateur : `icone-inconnue` (avertissement) et `icone-invalide` (erreur), [`validateur.md`](validateur.md).

## Dans les applications

Le modèle résolu porte, dans sa rubrique `icons`, le dessin des **seules** icônes que l'application montre ([`modele-resolu.md`](modele-resolu.md)) ; `/api/meta/app` la sert dans les deux moteurs ([`contrat-api.md`](contrat-api.md)) et le client la dessine (`clients/web/src/rendu/icones.tsx`). Les maquettes wf reçoivent les dessins que wf n'a pas (`src/maquettes/pages.js`).

Une application déjà livrée garde ses icônes jusqu'à sa prochaine version ; ensuite, certaines changent un peu de dessin.
