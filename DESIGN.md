---
name: defar Atelier
description: Le studio où un analyste décrit, relit et fait évoluer une application de gestion
colors:
  bg: "#ffffff"
  surface-sidebar: "#f6f6f8"
  surface-detail: "#fbfbfd"
  surface-muted: "#f7f7f9"
  surface-control: "#ebebef"
  surface-active: "#e3e3e8"
  ink: "#1d1d1f"
  ink-secondary: "#6e6e73"
  ink-tertiary: "#3a3a3c"
  ink-faint: "#aeaeb2"
  hairline: "#e5e5ea"
  hairline-soft: "#f0f0f2"
  control-border: "#d2d2d7"
  field-border: "#86868b"
  accent: "#0071e3"
  accent-ink: "#0058b0"
  accent-soft: "#eaf2fd"
  on-accent: "#ffffff"
  primary: "#1d1d1f"
  on-primary: "#ffffff"
  link: "#0066cc"
  added: "#1e7a3a"
  added-soft: "#f1f8f3"
  changed: "#9a5200"
  changed-soft: "#fff6e8"
  changed-ink: "#5c3a00"
  assumption: "#5b3fb0"
  removed: "#b3261e"
  status-ok: "#34a853"
typography:
  title-page:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: "31px"
    letterSpacing: "-0.02em"
  title-item:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: "25px"
    letterSpacing: "-0.015em"
  heading:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: "20px"
  body:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "19px"
  body-strong:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: "19px"
  caption:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "17px"
  label:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: "14px"
  figure:
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: "28px"
    letterSpacing: "-0.02em"
rounded:
  sm: "6px"
  md: "7px"
  lg: "9px"
  xl: "12px"
  2xl: "14px"
  pill: "999px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "24px"
  space-6: "32px"
  space-7: "48px"
---

# Design System: defar Atelier

<!-- Résumé lu par le skill Impeccable. La source est docs/design/systeme-atelier/ (README.md, tokens.json) : en cas d'écart, elle l'emporte, et ce fichier se corrige. Valeurs du thème clair ; celles du thème sombre sont dans tokens.json. -->

## Overview

Sobre, dense sans être serré, dans l'esprit des applications Mac : des filets plutôt que des ombres, une seule couleur d'action, des mots du métier. Deux thèmes, clair et sombre, selon la préférence du système.

## Colors

Le studio est neutre : `bg`, `surface-sidebar`, `surface-detail` et les filets `hairline` font presque tout. `accent` sert à l'action principale, à la sélection et aux cases cochées, rien d'autre. `added`, `changed`, `assumption` et `removed` ont chacune un sens fixe et viennent toujours avec un mot. `ink-faint` n'est jamais du texte à lire. Le contour d'un champ est `field-border`.

## Typography

Une seule famille, celle du système. Corps de 13 px, titres de page de 26 px, titres d'objet de 19 px, titres de groupe de 11 px semi-gras en casse de phrase.

## Layout

Pas de 4 px. Barre du haut de 52 px, menu de 216 px repliable à 60 px, colonne d'objet de 400 px puis détail. Sous 900 px, le menu se replie et les colonnes s'empilent. Commandes de 32 px de haut, 44 px au doigt sur téléphone.

## Elevation & Depth

Des filets, pas d'ombres. Deux exceptions : le bouton actif d'un contrôle segmenté, et une fenêtre ou un menu au-dessus de la page, toujours avec un contour `hairline`.

## Shapes

7 px pour ce qu'on clique, 9 px pour les lignes, 12 px pour les cartes, 14 px pour les fenêtres.

## Components

Décrits un par un dans `docs/design/systeme-atelier/components/`, appliqués par le client du studio (`clients/studio/src/atelier/`) et `src/studio-web/pages.css`.

Le nouveau studio (`clients/studio/`, refonte DA-40) porte ces composants en React : `src/atelier/` pour les composants, `src/gabarits/` pour les quatre gabarits d'écran, `src/schema/` pour le schéma. Sa galerie (`galerie.html`, en développement) les montre tous. Un écran nouveau s'y compose ; il n'ajoute ni couleur ni composant à lui. Un schéma ne montre que ce qui se lit à l'échelle où il est : de loin, les noms seuls ; un choix fait de loin rapproche le dessin.

## Do's and Don'ts

- **Do** garder une seule action `accent` par colonne, et le bouton noir `primary` pour la barre du haut et les confirmations.
- **Do** dire l'effet d'un bouton, sans point final.
- **Don't** employer de dégradé, d'émoji, de carte à bordure gauche colorée, de capitales espacées, d'ombre large, ni de couleur d'état sans mot.
- **Don't** montrer du JSON ni un nom technique comme seul libellé.
