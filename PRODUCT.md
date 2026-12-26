# Product

<!-- impeccable:product-schema 1 -->
<!-- Lu par le skill Impeccable. Tiré de CLAUDE.md, docs/orientation.md et docs/design/systeme-atelier/README.md, qui font foi. -->

## Platform

web

## Users

Un **analyste**, pas un développeur : il décrit, relit et fait évoluer une application de gestion interne, le plus souvent sur ordinateur. Autour de lui, dans le Studio Web : le responsable du projet, qui publie et gère les membres ; le concepteur ; le lecteur ; l'administrateur du studio, qui règle les accès sans lire les projets.

## Product Purpose

defar (« faire » en wolof) est une fabrique applicative : l'application est décrite par des métadonnées, puis exécutée sur une pile cible. Le studio est l'outil où l'analyste travaille ce modèle. Réussir, c'est qu'il comprenne et valide le modèle, les scénarios et le bon de livraison sans jamais lire de code ni de JSON.

## Positioning

La fabrique est éclairée sur le modèle, éteinte sur le code : on relit le modèle, les scénarios et le bon de livraison, jamais le code produit. Le studio calcule, l'assistant propose, l'analyste décide.

## Operating Context

Sessions longues de lecture et de saisie : fiches du modèle, matrices de droits, revue des propositions, brouillon par étapes, scénarios, publication d'une version. Une personne à la fois modifie un projet du Studio Web (« la main »).

## Capabilities and Constraints

- Français partout ; vocabulaire du métier (objet géré, cycle de vie, brouillon, demande de revue, personne), jamais celui de Git ou du JSON.
- Client en modules ES chargés tels quels, sans étape de construction, sur la bibliothèque de composants wf ; pages de la passerelle en HTML qui marche sans script.
- Chaque nombre affiché vient du modèle, du validateur ou d'une vérification.

## Brand Commitments

Système de design **defar Atelier** : `docs/design/systeme-atelier/` (principes, jetons, composants). Il l'emporte sur toute autre recommandation.

## Accessibility

Contraste de 4,5:1 pour le texte et de 3:1 pour le contour d'un champ, dans les deux thèmes ; état jamais porté par la couleur seule ; clavier complet ; cibles de 44 px sur téléphone.
