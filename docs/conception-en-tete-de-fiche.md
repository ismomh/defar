# En-tête d'une fiche

> **Statut :** principe validé par Ismaël le 21 décembre 2026 (V4 de [`conception-theme-bceao.md`](design/ux-rt/conception-theme-bceao.md), section 5, et maquette UX-RT) ; détail retenu par délégation le 22 décembre 2026 (DA-33).
> **Réalisée** le même jour pour le modèle, les maquettes, l'outillage et le client. L'en-tête se règle aussi dans le studio, dans les propriétés de l'écran.

## 1. Le besoin

Sur la maquette, une fiche dit d'abord ce qu'il faut pour décider : la référence du dossier, son état, les personnes concernées, le montant, l'échéance. Dans les applications fabriquées, ces valeurs étaient rangées parmi les autres champs. Le client ne peut pas deviner lesquelles comptent : c'est à l'analyste de le dire.

## 2. Ce que l'on déclare

Une propriété facultative `header`, à la racine d'un écran `form` :

```json
"header": {
  "reference": "numero",
  "marks": ["urgent"],
  "subtitle": ["demandeur", "demandeur.structure"],
  "values": ["total", "dateBesoin", "fournisseur"]
}
```

| Partie | Nombre | Ce qu'elle montre |
|---|---|---|
| `reference` | une | la référence du dossier, au-dessus du titre |
| `marks` | 1 à 3 | le libellé d'un attribut « oui ou non », seulement quand il vaut oui |
| `subtitle` | 1 à 4 | une ligne sous le titre, valeurs séparées par un point médian |
| `values` | 1 à 4 | des valeurs avec leur libellé, la première en plus grand |

Chaque élément est un chemin depuis l'entité de l'écran, éventuellement à travers des relations vers un seul enregistrement.

## 3. Règles

1. **De l'affichage, jamais un droit.** Une valeur que la personne ne peut pas lire n'arrive pas du serveur : elle disparaît, comme une valeur vide.
2. **La valeur enregistrée.** L'en-tête ne suit pas la saisie en cours ; il change après l'enregistrement. Il est absent à la création.
3. **Pas de répétition.** Un champ dont la valeur est déjà dans l'en-tête est retiré du reste de la fiche s'il est en lecture seule. Il reste s'il est modifiable, s'il est vide, ou s'il est dans une fenêtre. Un bloc qui n'avait rien d'autre disparaît avec lui.
4. **Des valeurs d'une ligne.** Fichiers, images, textes longs et relations multiples sont refusés (`en-tete-incompatible`), comme une marque qui n'est pas un « oui ou non ».
5. **Une fiche seulement.** `header` sur un autre modèle d'écran est refusé (`en-tete-sans-fiche`).

## 4. Pourquoi pas autrement

| Piste | Raison de l'écarter |
|---|---|
| Déduire les valeurs du type (premier montant, première date) | Faux dès que l'objet a deux dates, et l'analyste ne pourrait pas le corriger. |
| Un nouveau composant dans `content` | Le vocabulaire des écrans est celui de wf, repris tel quel ; et l'en-tête n'a qu'une place possible. |
| Le déclarer sur l'entité | Deux fiches d'un même objet ne servent pas la même décision : le demandeur et le valideur ne regardent pas la même chose. |

## 5. Effets

- **Contrat et serveurs :** l'écran est transmis tel quel ; ni la référence ni `spring-react` ne changent, et aucune capacité d'exécution n'est ajoutée. Un client qui ignore `header` montre la fiche entière.
- **Outillage :** les chemins suivent les renommages et paraissent dans « Utilisé par » (`REFERENCES_NOYAU`) ; `modifierEcran` écrit ou retire l'en-tête en entier ; la comparaison le dit partie par partie, par les libellés.
- **Maquettes et aperçu du studio :** l'en-tête y est montré sous le titre, avec les composants de wf. Le champ y reste aussi dans la fiche.
