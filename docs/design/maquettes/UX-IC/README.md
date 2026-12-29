# UX-IC : choisir et importer une icône

Maquette du 28 décembre 2026, demandée par Ismaël (« pour les icônes […] le maximum de choix possible avec un sélecteur […], si possible même importer une icône SVG »). **Validée par Ismaël le 28 décembre 2026 (« Tout coder »), puis réalisée** (DA-45, [`docs/icones.md`](../../../icones.md)). Elle répond aux gestes ; la liste du haut montre sept situations.

`corps.html` et `mots.txt` sont les sources ; la page publiée se construit avec les vraies icônes, jamais committées ici :

```bash
npm install --ignore-scripts @tabler/icons@3.63.0   # dans un dossier à part
node construire.mjs <dossier>/node_modules/@tabler/icons <sortie>
```

## Constat

- Le studio propose 20 icônes pour le menu et 35 pour un bouton, choisies d'après leur nom.
- « Liste à cocher » (`list-check`) et « Lieu » (`map-pin`) n'ont pas de dessin dans les applications (`clients/web/src/rendu/icones.tsx`).
- Le rendu d'un écran dans le studio ne dessine pas l'icône d'un bouton (`src/studio/wf-statique.js`).

## Proposé

| Situation | Ce qui change |
|---|---|
| Choisir | Une même fenêtre partout : 5 699 icônes de Tabler (licence MIT), au trait, dont une partie aussi en version pleine |
| Trouver | Recherche en français, suggestions d'après le nom, icônes déjà utilisées, catégories, clavier |
| Voir | L'icône choisie dans le menu ou le bouton, en clair et en sombre |
| Importer | Un SVG déposé ou collé : seules ses formes sont gardées ; couleur de l'application ou les siennes |
| Icônes du projet | Dans « Application », « Apparence » : où chacune sert, remplacer, supprimer si elle ne sert plus |

## À retenir pour le code

- Le SVG reçu n'est jamais enregistré ni servi : on en recopie les formes d'une liste fermée, avec des valeurs contrôlées, dans une donnée du projet. La règle « un SVG est refusé comme ressource » (`src/ressources.js`) reste entière. Le contrôle se fait côté serveur ; celui de la maquette n'en est que l'image.
- Cela ajoute au métamodèle (icônes du projet) et au modèle résolu (dessins des seules icônes utilisées) : l'application reste légère.
- Les noms d'icônes déjà enregistrés gardent un dessin.
