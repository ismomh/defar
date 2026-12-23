# Thèmes d'une organisation

> **Statut :** décisions V1 à V3, V5, P1 et P2 validées par Ismaël le 21 décembre 2026 (DA-16, [`conception-theme-bceao.md`](design/ux-rt/conception-theme-bceao.md)). Forme du fichier et réglage de l'installation retenus par délégation, puis réalisés, le 22 décembre 2026. Le thème et la couleur principale se choisissent dans le studio, page « Application », section « Apparence ».

## 1. Qui décide quoi

| Qui | Quoi | Où |
|---|---|---|
| L'organisation | les couleurs de ses thèmes, et le thème par défaut | un fichier `themes.json`, le même pour toutes ses applications |
| L'exploitant | le fichier livré avec l'installation | variable `DEFAR_THEMES`, chemin du fichier |
| L'analyste | le nom du thème de son application, s'il ne veut pas du thème par défaut | `designSystem.theme` d'`app.json` |

Les couleurs ne sont jamais dans le modèle : changer la charte d'une organisation ne demande de livrer aucune application.

## 2. Le fichier

```json
{
  "format": "defar-themes/1",
  "default": "bceao",
  "themes": {
    "bceao": {
      "label": "BCEAO (palette de travail, non officielle)",
      "band": "#E8AD19",
      "light": { "accent": "#654331", "accentSoft": "#F5EEE8", "onAccent": "#FFFFFF", "text": "#1D2939" },
      "dark": { "accent": "#D2AE96" }
    }
  }
}
```

- Nom d'un thème : minuscules, chiffres et tirets. `default` est facultatif ; sans lui, une application qui ne demande rien garde le thème standard.
- `light` et `dark` remplacent, jeton par jeton, les couleurs du thème standard ; un jeton absent garde la sienne. Toute couleur s'écrit `#RRGGBB`.
- Jetons : `background`, `panel`, `raised`, `hover`, `sunken`, `text`, `textMuted`, `textDisabled`, `border`, `fieldBorder`, `focus`, `success`, `warning`, `error`, `info`, `neutral` et leurs fonds `successSoft`, `warningSoft`, `errorSoft`, `infoSoft`, `neutralSoft`.
- **Marque** : `accent` (texte, lien, bouton principal), avec `accentSoft` (fond d'un élément choisi) et `onAccent` (texte posé dessus), calculés s'ils manquent. Une marque fixée en clair vaut aussi en sombre, éclaircie d'office si `dark.accent` manque.
- `band` : filet décoratif de 3 px en haut de l'application. Il ne dit jamais un état.
- Ni logo ni police : ce sont des ressources du projet (`designSystem.logo`, `designSystem.font`).

[`deploiement/themes/themes.json`](../deploiement/themes/themes.json) est la palette de travail BCEAO de la maquette UX-RT. Elle n'est pas présentée comme la charte officielle.

## 3. Règles

1. **Jamais un échec de démarrage.** Fichier illisible, fautif, ou nom inconnu : l'application démarre avec le thème par défaut, à défaut le thème standard, et le dit à l'exploitant dans ses journaux.
2. **Une seule faute refuse tout le fichier.** Une couleur mal écrite rendrait un écran illisible sans que personne le voie.
3. **La marque de l'organisation l'emporte sur `designSystem.primaryColor`** (P2). `npm run valider` le relève en information quand un projet porte les deux ; il ne sait pas si le thème fixe une marque, puisque les couleurs sont ailleurs.
4. **Le thème est lu au démarrage.** Le changer demande un redémarrage.
5. **Servi à la page de connexion.** `GET /api/meta/public` rend `theme` (`name`, `band`, `light`, `dark`), absent avec le thème standard. Le client ne prend que des couleurs `#RRGGBB`.

## 4. Vérifier avant de livrer

```bash
npm run themes -- themes.json                                   # forme, puis contrastes en clair et en sombre
npm run essayer -- <projet> --themes themes.json                # voir le résultat
```

Les contrastes suivent WCAG 2.2 AA : 4,5:1 pour un texte, 3:1 pour le contour d'un champ et le focus. L'application ne les contrôle pas au démarrage ; c'est cette commande qui le fait.

## 5. Pourquoi pas autrement

| Piste | Raison de l'écarter |
|---|---|
| Une variable d'environnement par couleur | une quarantaine de variables, sans contrôle d'ensemble ni plusieurs thèmes |
| Un fichier par application | dix applications à redéployer pour une couleur |
| Une feuille de style libre | pourrait cacher un bouton ou une alerte ; aucun contraste vérifiable |

## 6. Preuves

`tests/vecteurs/themes.json` rejoué par la référence et par `spring-react` ; `tests/themes.test.js` (contrastes du fichier livré compris) ; `clients/web/src/theme/jetons.test.ts` ; parcours `clients/web/e2e/themes.spec.ts`, avec axe en clair et en sombre.
