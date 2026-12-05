# Propositions d'évolution pour wf

Proposition du 4 décembre 2026, issue des maquettes du studio defar (`docs/maquettes/studio/`, wf 0.7.1) et de la décision de reprendre le format JSON de wf pour les écrans de defar (`docs/schemas.md`, section Écrans). Transmise à une session de travail sur le dépôt `ismomh/wf` pour mise en œuvre.

**État (5 décembre 2026)** : les trois propositions sont faites dans la branche principale de wf, après la 0.7.1 (`valign` de `wf-row`, marques `*` `+` `!` et flèches `=>` `~>` de `wf-flow`, vocabulaire d'extension retenu selon l'option 1, employé par `bin/ecrans-wf.js`) ; elles ne seront sur le CDN qu'à la prochaine version publiée. Les évolutions qui restent souhaitables sont listées dans [maquettes.md](maquettes.md#évolutions-souhaitables-de-wf).

Les propositions 1 et 2 sont prêtes à implémenter : elles ajoutent des possibilités sans rien casser. La proposition 3 demande d'abord une décision de conception.

## 1. `wf-row` : alignement vertical

**Constat.** `.wf-row` aligne ses enfants en bas (`align-items: flex-end`), ce qui convient à une barre de filtres (champs et boutons alignés sur leur ligne de base) mais pas à une mise en page en colonnes (`<wf-row><wf-col span="8">…</wf-col><wf-col span="4">…</wf-col></wf-row>`) : la colonne la plus courte est poussée vers le bas, laissant un grand vide au-dessus d'elle. Les maquettes du studio ont dû passer par `<wf-columns cols="12">`.

**Proposition.** Un attribut `valign` sur `wf-row` : `end` (défaut, comportement actuel inchangé), `start`, `center`, `stretch`.

```html
<wf-row valign="start">
  <wf-col span="8">…contenu long…</wf-col>
  <wf-col span="4">…contenu court…</wf-col>
</wf-row>
```

- Rendu : `data-valign` sur `.wf-row`, et les règles CSS correspondantes (`align-items: flex-start | center | stretch`).
- La documentation de `wf-col` peut recommander `valign="start"` pour une mise en page en colonnes.
- Compatibilité : aucun changement sans l'attribut.

## 2. `wf-flow` : mettre en évidence une boîte ou une flèche

**Constat.** `wf-flow` sert aussi à dessiner un diagramme d'états ou un schéma de relations. Il manque un moyen de signaler un élément particulier : l'état courant, une transition modifiée, un élément proposé mais pas encore validé. Dans les maquettes du studio, la transition « rejeter » proposée par l'assistant ne peut être signalée que par une note à côté.

**Proposition.** Deux marques, sur les boîtes et sur les flèches, en suivant les conventions existantes de wf (`*` = actif) :

| Syntaxe | Effet |
|---|---|
| `*Nom` (sur une boîte, dans n'importe quelle ligne où elle apparaît) | Boîte **mise en avant** : bordure et texte à la couleur primaire, fond légèrement teinté |
| `+Nom` | Boîte **nouvelle ou proposée** : bordure en tirets à la couleur primaire |
| `A => B : libellé` | Flèche **mise en avant** : trait plus épais, couleur primaire (flèche et pastille du libellé) |
| `A ~> B : libellé` | Flèche **nouvelle ou proposée** : trait en tirets, couleur primaire |

```html
<wf-flow>
  Brouillon > Soumise : soumettre
  Soumise > Validée : valider
  *Soumise ~> Rejetée : rejeter
  +Archivée
</wf-flow>
```

- La marque d'une boîte vaut pour toutes ses apparitions : écrire `*Soumise` une fois suffit. Le nom affiché et l'identifiant de la boîte n'incluent pas la marque (`Soumise`, pas `*Soumise`).
- Vérifier comment `WF.item()` traite déjà `*` (actif) et ne pas casser `Écran@page.html` : `*Écran@page.html` doit donner une boîte mise en avant et cliquable.
- Les séparateurs `=>` et `~>` s'ajoutent à `>` dans l'analyse des lignes ; un libellé peut toujours contenir `+` (exemple actuel : `: + Réserver`).
- Classes proposées : `.wf-flow-node.is-active`, `.wf-flow-node.is-new`, et sur les chemins SVG `.is-active` / `.is-new` (avec un marqueur de pointe de flèche de la bonne couleur), uniquement avec les variables du thème ; vérifier `sketch` et `clean`.
- Mettre à jour la description, l'exemple (catalogue, `wf-reference.md`), la page `generate.html` si elle documente `wf-flow`, et le README si l'API publique y est décrite.

## 3. Accepter les ajouts d'une plateforme dans le format JSON (à discuter avant d'implémenter)

**Constat.** defar décrit ses écrans au format JSON de wf tel quel, avec quelques ajouts : le composant `field` (champ dont le type, le libellé et le caractère obligatoire se déduisent d'un modèle de données), et les attributs `bind` (lien vers un attribut du modèle, ou liste de colonnes pour un tableau), `transition` et `operation` (action d'un bouton), `roles` (composant visible pour certains rôles). Aujourd'hui, `wf-app.schema.json` refuse ces attributs (`propertyNames` limité aux attributs connus, plus `data-` et `aria-`) et le composant `field` (nom sans tiret, donc ni primitive ni composant de projet). L'éditeur et le générateur de wf ne peuvent donc pas ouvrir un écran de defar.

**Options.**

1. **Vocabulaire d'extension déclaré par le projet** : un fichier (ou une rubrique de `app.json`) déclare des attributs supplémentaires par composant et des composants supplémentaires avec leur rendu de repli (`field` → `wf-input` avec le libellé tiré de `bind`). Le schéma JSON généré les intègre ; le générateur les ignore ou les rend selon le repli.
2. **Attributs préfixés libres** : accepter un préfixe réservé aux plateformes (ex. `x-bind`, `x-roles`), ignoré au rendu. Simple, mais defar devrait alors renommer ses attributs.
3. **Tolérance générale** : le générateur ignore les attributs inconnus sans erreur, le schéma reste strict. Ne règle pas le cas de `field`.

**Recommandation.** L'option 1 : elle garde un schéma strict, laisse chaque plateforme déclarer son vocabulaire, et permet un rendu de repli fidèle (un `field` lié à un attribut obligatoire s'affiche comme un champ obligatoire). Elle demande une décision du mainteneur de wf sur le format du vocabulaire avant toute implémentation.

## Vérifications attendues (dépôt wf)

- `npm test` et `npm run check` sans échec, sans erreur console ni `.wf-broken` ; captures de `.check/` regardées en `sketch` et `clean`.
- `wf-reference.md`, `wf-app.schema.json` et les pages générées de `examples/json/` régénérés et committés.
- Une branche par changement, commits en français à l'impératif, une pull request par proposition (ou une pour les deux), CI verte.
