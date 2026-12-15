# F. Plan UX/UI et briefs pour Claude Design

> Livrable F de la consolidation du 15 décembre 2026. Statut : **proposition à valider par Ismaël**.
> Règle de travail : les écrans d'un chantier UX important sont **conçus d'abord dans Claude Design**, validés par Ismaël, puis réalisés par Claude Code. Aucun changement structurel d'interface n'est fait avant cette validation.
> Je n'ai pas d'accès direct à Claude Design depuis cette session : chaque brief ci-dessous est un **texte prêt à coller**, avec la liste des pièces à joindre.

## 1. Ce qui existe et qu'il faut préserver

Le Studio a une identité forte, choisie dans Claude Design le 7 décembre 2026 (proposition « Atelier ») puis publiée comme système de design :

- **Système de design** : `docs/design/systeme-atelier/` (jetons `tokens.json`, clair et sombre, contour des champs à 3:1), publié à https://claude.ai/artifact/Ey9kyvygnhvuV35GQzNsZY ; composants : Arbre, Bouton, Champ, Confirmation, Etiquette, FicheAvantApres, FormulaireFiche, Frise, LigneChangement, ListeGroupee, MenuActions, Navigation, PointATrancher, Recherche, Saisie, Segmente.
- **Maquettes Claude Design** : `docs/design/studio-atelier/*.dc.html` (Revue, Ensemble, Assistant, Besoin, Brouillon).
- **Captures du studio réel** : `docs/captures/studio/1` à `25` (`node scripts/capturer-studio.mjs`).
- **Maquettes wf des parcours** : `docs/maquettes/studio/`.
- **Client web des applications fabriquées** : React, TypeScript, Ant Design (`clients/web/`), recetté ; il n'a pas de système de design propre (chantier 16).

Acquis à ne pas perdre, à rappeler dans chaque brief :

1. vocabulaire de l'analyste, jamais de JSON ni de nom technique à l'écran ;
2. aucune donnée inventée : chiffres et libellés viennent du modèle, du jeu d'essai ou d'un compte rendu ;
3. une seule action d'accent par vue ;
4. « Garder / Écarter » pour toute proposition, « Utilisé par » avant toute suppression ;
5. liste et fiche avec une adresse par élément, recherche « / » ;
6. état visible de ce qui est relu, vérifié, tenu à l'écart ;
7. thèmes clair et sombre, contrastes AA.

## 2. Chantiers UX, par ordre de priorité

| Rang | Brief | Lot | Surface | Pourquoi maintenant |
|---|---|---|---|---|
| 1 | **UX-R1** Page « Reprise de données » de l'application | L1 | client web | prochaine étape du programme (`conception-reprise.md`, étape 2) |
| 2 | **UX-R2** Vue et fiche « Reprises » du Studio | L1 | Studio | étape 5 du même chantier |
| 3 | **UX-D** Impact sur les données et plan de migration | L3 | Studio | chantier 8, avant toute mise à jour en service |
| 4 | **UX-A** Vue d'ensemble et vue du bon de livraison | L4 | Studio | décision 15 du 14, rang 10 |
| 5 | **UX-B** Explication des droits (« pourquoi peut-il ? ») | L4 | Studio | recommandations UX-04, SEC-03 |
| 6 | **UX-C** Revue des changements sensibles et nouveaux scénarios | L4 | Studio | UX-07, VER-03 |
| 7 | **UX-L5** Automatismes et numérotation | L5 | Studio | restes des chantiers 13 et 2 |
| 8 | **UX-T** Thème des applications fabriquées | L5 | client web | chantier 16 |
| 9 | **UX-E** Accueil multi-projets (Studio Web) | L7 | Studio | DA-06, à arbitrer |
| 10 | **UX-F** Assistant contextuel dans la fiche | L7 | Studio | UX-10, IA-02 |

Les briefs 1 et 2 sont détaillés et prêts. Les briefs 3 à 6 sont prêts à coller mais dépendent d'une conception encore à écrire (chantier 8, rang 10) : à relancer une fois cette conception validée. Les briefs 7 à 10 sont des amorces.

## 3. Processus

1. Claude Code rédige le brief à partir de la conception validée et de l'interface actuelle (ce document).
2. Ismaël colle le brief dans Claude Design avec les pièces jointes, et itère.
3. Ismaël valide une proposition (capture ou lien de l'artefact).
4. Claude Code range la proposition sous `docs/design/<sujet>/`, puis réalise et compare le rendu à la maquette (captures `scripts/capturer-studio.mjs`, Playwright pour le client).
5. Écarts consignés dans le `AVANCEMENT.md` du chantier.

Critères de relecture communs : chaque état prévu existe (vide, chargement, erreur, accès refusé, succès, dense) ; aucune donnée inventée ; textes en français de l'analyste ou de l'utilisateur métier ; une action d'accent ; navigation au clavier ; clair et sombre.

---

## 4. Brief UX-R1 — Page « Reprise de données » d'une application fabriquée

**Pièces à joindre** : captures du client web (liste, fiche, panneau Historique : `clients/web/e2e` ou captures de recette), la section 7 de `docs/conception-reprise.md` (forme du lot), un compte rendu d'exemple ci-dessous.

```text
Contexte
Je conçois l'interface d'une plateforme qui fabrique des applications de gestion interne à partir d'un modèle. Les applications fabriquées ont un client web générique (React, Ant Design). Je veux ajouter une page « Reprise de données » : un opérateur habilité y charge un fichier CSV ou Excel venant de l'ancien outil (registre, tableur), le fait contrôler à blanc, lit le compte rendu, corrige son fichier si besoin, puis applique le lot. L'application est « tout ou rien » : un lot avec au moins une ligne refusée ne peut pas être appliqué.

Utilisateur
Un agent de la direction métier, habilité par son rôle, pas un informaticien. Il fait cette opération quelques fois, pendant une fenêtre ouverte par l'exploitant (par exemple « jusqu'au 31 janvier »).

Données (fictives, à reprendre telles quelles)
- Reprises permises : « Demandes de l'ancien registre » (entité Demande de fourniture, fichier xlsx), « Équipements » (CSV).
- Fenêtre : ouverte jusqu'au 31 janvier 2027.
- Lot contrôlé : fichier « registre-2026.xlsx », 120 lignes, 48 Ko, contrôlé par Zoé Exemple le 16 décembre à 10 h 12.
  Compte : 110 à créer, 0 à modifier, 6 inchangées, 4 refusées, 1 avertissement.
  Colonne ignorée : « Observations internes ».
  Refus : ligne 7, colonne « Catégorie » : « Papeterie » n'est pas une catégorie connue. Ligne 18 : doublon de la ligne 12 (même numéro). Ligne 31, colonne « Date » : « 31/02/2026 » n'est pas une date. Ligne 64, colonne « Demandeur » : agent inconnu « A999 ».
  Avertissement : ligne 90, la référence sera attribuée plus tard (aucune transition reprise ne la donne).
- Journal : 3 lots précédents (un contrôlé, un refusé à l'application, un appliqué avec 112 créations).

Parcours
1. L'opérateur ouvre « Reprise de données » dans le menu (entrée visible seulement s'il a au moins une reprise permise).
2. Il choisit la reprise, voit la fenêtre (ouverte jusqu'au… ou fermée) et le journal des lots.
3. Il dépose le fichier (glisser-déposer ou parcourir), lance « Contrôler ».
4. Il lit le compte rendu : compteurs, colonnes ignorées, liste des refus filtrable (refusées par défaut, puis avertissements, puis toutes), chaque refus avec sa ligne, sa colonne et un message clair.
5. S'il y a des refus : il ne peut pas appliquer ; il corrige le fichier et recontrôle. Le bouton d'application est absent ou désactivé avec la raison.
6. Sans refus : « Appliquer ce lot » avec une confirmation qui rappelle le nombre de créations et de modifications et que l'opération écrit tout ou rien.
7. Succès : compte rendu final, lien vers les enregistrements créés ; la fiche d'un enregistrement repris porte une marque « Repris de … le … par … » et son historique une entrée « créé par reprise ».

États et erreurs à dessiner
- Aucune reprise permise (pas d'entrée de menu ; page atteinte par lien : accès refusé).
- Fenêtre fermée : journal lisible, dépôt impossible, phrase « La reprise est fermée depuis le … ».
- Contrôle en cours (fichier de 10 000 lignes : quelques secondes).
- Fichier trop gros (plus de 10 Mo), fichier illisible, mauvaise feuille, en-tête manquant : erreur de lot, rien n'est jugé.
- Un autre lot est en cours pour cette reprise.
- Lot déjà appliqué ; fichier modifié depuis le contrôle ; application modifiée depuis le contrôle (le lot doit être recontrôlé).
- Application refusée à la dernière seconde (une donnée a changé) : nouveau compte rendu, rien d'écrit.
- Succès, avec 0 création (tout inchangé) : le dire simplement.
- Densité : 4 refus et 400 refus (pagination par 200, filtre par colonne).

Contraintes
- Ant Design, ton sobre d'une application de gestion ; pas de jargon (« lot », « contrôle à blanc » peuvent devenir « fichier contrôlé », « essai sans écrire »).
- Rien n'est inventé : les messages viennent du serveur, les codes ne sont pas affichés.
- Accessible au clavier ; compteurs lisibles par un lecteur d'écran.

Livrables attendus
Une page en trois états principaux (avant dépôt, compte rendu avec refus, succès), la confirmation, les états d'erreur, la marque sur la fiche et l'entrée d'historique. Clair, et une vue en largeur réduite (1024 px).
```

**Critères de validation** : le parcours « refus → correction → recontrôle → application » se lit sans aide ; l'impossibilité d'appliquer est expliquée ; la fenêtre et le journal sont visibles ; la marque `_import` est discrète sur la fiche.

---

## 5. Brief UX-R2 — Vue et fiche « Reprises » du Studio

**Pièces à joindre** : lien du système de design Atelier, `docs/design/studio-atelier/Ensemble.dc.html` et `Revue.dc.html`, captures 14 à 17 (fiches du groupe « Modèle ») et 23 à 25 (édition directe), la fiche « Documents » (vue en trois colonnes, `docs/studio.md`, « Documents »), section 13 de `docs/conception-reprise.md`.

```text
Contexte
Le Studio « Atelier » est l'outil d'un analyste qui décrit une application de gestion sans écrire de code ni de JSON. Il a un groupe « Modèle » en liste et fiche (une adresse par élément), une édition directe par formulaires, un assistant, une revue par « Garder / Écarter ». Je veux ajouter une vue « Reprises » et la fiche d'une reprise, sur le modèle de la fiche « Documents » existante (trois colonnes : inventaire, correspondance en phrases, aperçu rendu).

Préserver
Système de design Atelier joint (jetons, composants Arbre, Champ, FormulaireFiche, ListeGroupee, MenuActions, Confirmation, Etiquette, Segmente). Une action d'accent par vue. Aucune donnée inventée. Aucun JSON à l'écran. Thèmes clair et sombre.

Fiche d'une reprise, en trois colonnes
1. À gauche, le fichier d'essai choisi (liste des fichiers déposés pour cette reprise) et son inventaire : colonnes de l'en-tête, type deviné (texte, nombre, date, oui/non), nombre de cellules vides, jusqu'à vingt valeurs distinctes. Un fichier réservé aux vérifications tenues à l'écart est marqué comme tel (l'analyste le voit, l'assistant non).
2. Au centre, la correspondance en phrases, éditable :
   « La colonne Catégorie remplit Catégorie ; Papeterie → Fournitures de bureau, Info → Informatique. »
   « La colonne Date de demande remplit Date, au format jour/mois/année. »
   « Les lignes sont reconnues par Numéro. Une ligne déjà présente : ne rien changer / mettre à jour si elle vient de cette reprise. »
   « États admis : Brouillon, Soumise. Les circuits d'approbation s'ouvrent au nom de : Demandeur. »
   « Valeur fixe : Origine = Ancien registre. »
   « Exemption : la règle Date dans le futur ne s'applique pas (réserve au bon de livraison). »
   Colonnes sans correspondance listées en bas, avec « Lier à… ».
   Lignes d'une seconde feuille (lignes de commande) liées à leur parent.
3. À droite, le compte rendu du contrôle de ce fichier sur l'état du brouillon : compteurs (à créer, à modifier, inchangées, refusées, avertissements), refus par ligne et colonne, recalculé après chaque saisie (indiquer le recalcul en cours).

Vue « Reprises »
Liste groupée par module : libellé, entité visée, format, nombre de colonnes liées, dernier compte rendu (tout passe / n refus), rôles autorisés.

Actions
Ajouter une reprise (depuis la vue d'un module), déposer un fichier d'essai (réservé à l'analyste), lier une colonne, définir les valeurs, fixer une valeur, admettre un état, exempter d'un contrôle, autoriser un rôle, supprimer (confirmation avec « Utilisé par » : scénarios, rôles, exigences).

États
Aucune reprise ; reprise sans fichier d'essai (colonne de gauche vide avec appel à déposer, droite « déposez un fichier pour voir le compte rendu ») ; fichier illisible ; compte rendu tout vert ; 40 refus ; capacité « Reprise » non activée (l'action propose de l'activer, ce qui passe par une proposition à garder) ; JSON du projet illisible (fiche en lecture seule, comme aujourd'hui).

Données fictives
Module « fournitures », reprise « Demandes de l'ancien registre », entité Demande de fourniture, fichier registre-2026.xlsx (120 lignes, colonnes Numéro, Date de demande, Demandeur, Catégorie, Quantité, Urgent, Observations internes), deux rôles autorisés (Gestionnaire du magasin, Administrateur fonctionnel).

Livrables
Vue « Reprises », fiche en trois colonnes avec saisie en cours, compte rendu avec refus, compte rendu tout vert, confirmation de suppression, état sans fichier. Clair et sombre.
```

**Critères de validation** : l'analyste comprend en une lecture ce que devient chaque colonne ; la correspondance se modifie sans JSON ; le compte rendu de droite suit la saisie ; la fiche ressemble à la fiche « Documents ».

---

## 6. Brief UX-D — Impact sur les données et plan de migration (L3, après la conception du chantier 8)

```text
Contexte
Le Studio Atelier (système de design joint) permet à un analyste de modifier le modèle d'une application déjà en service. Avant de publier une nouvelle version, il doit voir ce que le changement fait aux données en base : colonnes ajoutées, renommées (suivies), retirées, valeurs d'énumération renommées, états devenus inconnus, enregistrements à reprendre, décisions à prendre (« À DÉCIDER » : par exemple que faire des 37 demandes à l'état Suspendue que le modèle retire).

Écran demandé
Dans la revue d'un brouillon, un onglet « Effet sur les données » : liste des changements par entité, chacun avec son effet (aucun / automatique / décision à prendre / perte), le nombre d'enregistrements touchés si une base de recette est connue, et pour chaque décision un choix guidé (ex. « Passer ces 37 demandes à l'état Annulée »). Une décision non prise bloque la publication, avec la raison. Un résumé en tête : « 3 changements automatiques, 1 décision à prendre, aucune perte ».

États : aucune application en service (onglet absent ou phrase) ; aucune base connue (pas de chiffres, le dire) ; perte de données (avertissement fort, confirmation) ; tout automatique.
Préserver : FicheAvantApres, PointATrancher, Confirmation, « Garder / Écarter », pas de SQL ni de JSON à l'écran.
```

## 7. Brief UX-A — Vue d'ensemble et vue du bon de livraison (L4)

```text
Contexte
Le Studio Atelier (joint) produit pour chaque application un « bon de livraison » : rangs de vérification 0 à 5, contrôles réussis, réserves, hors champ, approbations (rendus de documents), capacités, cloisonnement, historique. Aujourd'hui il n'existe qu'en fichier. Je veux le voir dans le Studio et en faire le cœur d'une vue d'ensemble de l'application.

Écran demandé
1. Vue d'ensemble : identité de l'application (version du modèle, empreinte abrégée, cible), santé (anomalies du modèle, scénarios joués, tenus à l'écart), dernier bon et son rang atteint, réserves ouvertes, décisions en attente.
2. Vue du bon : sections dans l'ordre du bon (capacités, rangs, familles de contrôles, réserves, hypothèses, documents approuvés, cloisonnement, hors champ), chaque réserve reliée à l'élément du modèle qu'elle concerne, ligne « signé par … le … » ou « non signé ».
États : jamais fabriqué ; bon périmé (modèle changé depuis) ; rang 3 seulement ; réserves nombreuses ; fabrication en cours.
Préserver : Frise pour les rangs, Etiquette pour les statuts, pas de chiffre inventé (tout vient du bon).
```

## 8. Brief UX-B — Explication des droits (L4)

```text
Contexte
Le Studio Atelier a une matrice des droits par rôle applicatif, avec portée par structure et rôles réservés à une structure. L'analyste doit pouvoir répondre à : « Pourquoi Awa Exemple peut-elle modifier cette demande ? » ou « Pourquoi Paul ne voit-il pas les équipements du site Sud ? ».

Écran demandé
Depuis la fiche d'une entité ou d'un rôle, « Expliquer un accès » : choisir une personne du jeu d'essai, une action (lire, créer, modifier, transition, document, reprise) et un enregistrement ; réponse en phrases ordonnées : rôles de la personne (et pourquoi : rattachement, condition « réservé à »), droit du rôle, portée (« structure et descendants : couvre SITE-NORD/ANT-1 »), filtre, état de l'enregistrement, conclusion. Lien vers chaque élément cité.
États : accès accordé, refusé (première raison mise en avant), personne sans rattachement, entité non cloisonnée.
```

## 9. Brief UX-C — Revue des changements sensibles et nouveaux scénarios (L4)

```text
Contexte
La revue d'une proposition dans le Studio Atelier liste les changements en phrases et l'aperçu « Ce que verra l'utilisateur ». Certains changements sont sensibles (élargissement d'un droit, portée passée à « toute l'organisation », règle de validation retirée, exemption, document qui révèle un membre) et certains ajoutent des scénarios.

Écran demandé
Dans la revue, une bande « À regarder de près » en tête : changements sensibles avec leur raison, chacun à garder explicitement (case dédiée, pas de « tout garder » qui l'emporte). Scénarios ajoutés ou modifiés présentés en étapes lisibles (personne, action, attendu) avec leur résultat sur le brouillon.
```

## 10. Amorces des briefs 7 à 10

- **UX-L5 Automatismes et numérotation** : fiche d'un minuteur, d'un service et d'une référence séquentielle en phrases (« Chaque nuit à 2 h, pour chaque demande Soumise depuis plus de 5 jours : émettre Relance »), sur le modèle des fiches de règles. À écrire avec le reste du chantier 13.
- **UX-T Thème des applications** : quatre jetons (couleur principale, secondaire, logo, police) appliqués au client Ant Design ; écran d'accueil, liste, fiche, document, en clair et sombre, avec deux thèmes fictifs contrastés. À écrire avec le chantier 16.
- **UX-E Accueil multi-projets** : liste des projets de l'analyste, état de chacun (brouillon ouvert, dernière fabrication, réserves), ouverture ; seulement si DA-06 retient le Studio Web.
- **UX-F Assistant contextuel** : panneau de l'assistant ouvert depuis une fiche, avec l'élément en contexte, propositions arrivant dans la revue ; à écrire après le retour du second pilote.
