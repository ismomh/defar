# F. Plan UX/UI et briefs pour Claude Design

> Livrable F de la consolidation du 15 décembre 2026. Statut : **proposition à valider par Ismaël**.
> **Changement du 22 décembre 2026 (Ismaël) :** les maquettes ne passent plus par Claude Design. Le système de design et les écrans de référence étant validés, Claude les dessine directement ; Ismaël les valide avant le code. Les briefs ci-dessous restent la description de ce qu'il faut dessiner ; « à coller dans Claude Design » n'a plus cours.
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
| 2 | **UX-R2** Éditeur de reprises du Studio (vue et fiche « Reprises ») | L1 | Studio | étape 5 du même chantier |
| 3 | **UX-D** Impact sur les données et plan de migration | L3 | Studio | chantier 8, avant toute mise à jour en service ; **maquette validée** le 22 décembre 2026 |
| 4 | **UX-A** Vue d'ensemble et vue du bon de livraison | L4 | Studio | décision 15 du 14, rang 10 ; **maquette validée** le 22 décembre 2026 |
| 5 | **UX-B** Explication des droits (« pourquoi peut-il ? ») | L4 | Studio | recommandations UX-04, SEC-03 ; **maquette validée** le 22 décembre 2026 |
| 6 | **UX-C** Revue des changements sensibles et nouveaux scénarios | L4 | Studio | UX-07, VER-03 ; **maquette validée** le 22 décembre 2026 |
| 7 | **UX-L5** Automatismes et numérotation | L5 | Studio | restes des chantiers 13 et 2 ; **maquette validée** le 22 décembre 2026 |
| 7 bis | **UX-S** Créer un écran et un scénario sans l'assistant | L5 | Studio | studio utilisable sans IA (DA-24) ; **maquette validée** le 22 décembre 2026 ; brief : [`../design/ux-s/`](../design/ux-s/README.md) |
| 8 | **UX-RT** Expérience des applications (jetons, DataGrid, fiche et conteneurs, thèmes ; remplace UX-T) | L5 | client web | chantier 16 ; brief prêt : [`../design/runtime-ux-brief-claude-design.md`](../design/runtime-ux-brief-claude-design.md), proposé au rang 3 ([analyse](../design/runtime-ux-analyse.md), section 6) |
| 9 | **UX-E** Accueil multi-projets, membres, versions (Studio Web) | L7 | Studio | DA-25 ; **maquette validée par Ismaël le 22 décembre 2026** : [`../design/maquettes/UX-E/`](../design/maquettes/UX-E/README.md) ; [écarts avec la passerelle](../design/studio-web/ecarts-UX-E.md) |
| 10 | **UX-F** Assistant contextuel dans la fiche | L7 | Studio | UX-10, IA-02 |
| hors rang | **UX-S** Créer un écran et un scénario sans l'assistant | L5 | Studio | ajouté le 22 décembre 2026 ; [maquette](../design/maquettes/UX-S/README.md) faite, disposition de la création retenue (DA-28) ; [conception](../conception-ecrans-scenarios.md) validée le même jour |

Les briefs 1 et 2 sont détaillés et prêts. Les briefs 3 à 6 sont prêts à coller mais dépendent d'une conception encore à écrire (chantier 8, rang 10) : à relancer une fois cette conception validée. Les briefs 7 à 10 sont des amorces.

## 3. Processus

1. Claude Code rédige le brief à partir de la conception validée et de l'interface actuelle (ce document).
2. Claude dessine la maquette lui-même, avec le système de design du produit visé (Atelier pour le studio, `systeme-applications` et UX-RT pour les applications) et les écrans existants comme référence.
3. Ismaël valide la maquette avant le code (capture ou lien).
4. Claude Code range la proposition sous `docs/design/<sujet>/`, puis réalise et compare le rendu à la maquette (captures `scripts/capturer-studio.mjs`, Playwright pour le client).
5. Écarts consignés dans le `AVANCEMENT.md` du chantier.

Critères de relecture communs : chaque état prévu existe (vide, chargement, erreur, accès refusé, succès, dense) ; aucune donnée inventée ; textes en français de l'analyste ou de l'utilisateur métier ; une action d'accent ; navigation au clavier ; clair et sombre.

---

## 4. Brief UX-R1 — Page « Reprise de données » d'une application fabriquée

*Révisé le 15 décembre 2026 d'après les arbitrages d'Ismaël (`docs/conception-reprise.md`, section 0), première version en CSV seul. Les maquettes issues de ce brief sont validées par Ismaël avant la réalisation définitive de la page ; Claude Code reste responsable de l'implémentation technique.*

**Pièces à joindre** : captures du client web (liste, fiche, panneau Historique : `clients/web/e2e` ou captures de recette), les sections 0 et 7 de `docs/conception-reprise.md` (forme du lot, contrat de l'application), le compte rendu d'exemple ci-dessous. Le système de design commun des applications defar est celui du client web (Ant Design et jetons du thème : couleur, logo, police) ; la page doit s'y fondre.

```text
Contexte
Je conçois l'interface d'une plateforme qui fabrique des applications de gestion interne à partir d'un modèle. Les applications fabriquées ont un client web générique (React, Ant Design, jetons de thème du projet). Je veux ajouter une page « Reprise de données » : un opérateur habilité y charge un fichier CSV exporté de l'ancien outil (première version en CSV seul ; Excel viendra plus tard, le dessin doit pouvoir l'accueillir), le fait contrôler sans rien écrire, lit le compte rendu, corrige son fichier si besoin, puis confirme et applique. L'application est « tout ou rien » : un fichier avec au moins une ligne refusée ne peut pas être appliqué. C'est une reprise ponctuelle à la mise en service, pas un import régulier.

Utilisateur
Un agent de la direction métier, habilité par son rôle, pas un informaticien. Il fait cette opération quelques fois, pendant une période ouverte par l'exploitant (par exemple « jusqu'au 31 janvier »). Les données sont réelles et parfois sensibles.

Règles à respecter dans le dessin
- Aucune valeur du fichier n'apparaît dans un message : un refus dit la ligne, la colonne et la raison (« n'est pas une catégorie connue »), jamais le contenu de la cellule.
- Rien n'est écrit tant que l'opérateur n'a pas confirmé, en voyant ce qui va se passer (créations, modifications, inchangées). La confirmation porte sur ce plan précis : si les données ont changé entre-temps, l'application est refusée et il faut recontrôler.
- Seule la personne qui a contrôlé le fichier peut l'appliquer, en déposant de nouveau le même fichier (il n'est jamais conservé par l'application).
- Pas de fausse barre de progression : pendant le traitement (jusqu'à une minute pour 10 000 lignes), montrer l'étape en cours (« Lecture du fichier », « Contrôle des lignes », « Écriture ») et qu'il ne faut pas fermer la page.

Données (fictives, à reprendre telles quelles)
- Reprises permises, dans l'ordre conseillé : 1. « Catégories de l'ancien registre » (CSV ; appliquée le 15 décembre, 18 créées) ; 2. « Demandes de l'ancien registre » (CSV séparé par des points-virgules, Windows-1252 ; à faire après les catégories).
- Fenêtre : ouverte jusqu'au 31 janvier 2027, motif « Mise en service, décision EXPL-12 ».
- Lot contrôlé : fichier CSV de 120 lignes, 48 Ko, contrôlé par Zoé Exemple le 16 décembre à 10 h 12.
  Plan : 110 à créer, 0 à modifier, 6 inchangées, 4 refusées, 1 avertissement.
  Colonne ignorée : « Observations internes ».
  Exemption déclarée par l'analyste : « Date du besoin peut être passée ».
  Refus : ligne 7, colonne « Catégorie » : n'est pas une catégorie connue. Ligne 18 : même numéro que la ligne 12 (les deux sont refusées). Ligne 31, colonne « Date de la demande » : n'est pas une date au format jour/mois/année. Ligne 64 : aucun approbateur disponible pour ouvrir le circuit.
  Avertissement : ligne 90, la référence sera attribuée plus tard.
- Journal : 3 lots précédents (un contrôlé, un refusé à l'application parce que les données avaient changé, un appliqué avec 112 créations).

Parcours
1. L'opérateur ouvre « Reprise de données » dans le menu (entrée visible seulement s'il a au moins une reprise permise).
2. Il voit la liste des reprises avec l'ordre conseillé, ce qui est déjà fait (dernière application, comptes) et l'état de la fenêtre (ouverte jusqu'au…, motif ; ou fermée).
3. Il choisit une reprise : prérequis (« à faire après : Catégories, faite le 15 décembre »), format attendu (colonnes, séparateur, encodage), journal des lots.
4. Il dépose le fichier (glisser-déposer ou parcourir), lance « Contrôler sans écrire ».
5. Traitement : étape en cours, sans pourcentage.
6. Compte rendu : plan (à créer, à modifier, inchangées, refusées, avertissements), colonnes ignorées, exemptions en vigueur, liste filtrable (refusées par défaut, puis avertissements, puis toutes ; filtre par colonne), chaque ligne avec sa colonne et sa raison. « Télécharger le compte rendu » (CSV, sans valeurs du fichier).
7. S'il y a des refus : impossible d'appliquer, avec la raison ; il corrige et recontrôle.
8. Sans refus : « Appliquer » ouvre une confirmation qui récapitule le plan, dit que tout est écrit ou rien, et demande de déposer de nouveau le même fichier.
9. Résultat : succès (comptes, lien vers les enregistrements) ; ou refus parce que les données ont changé depuis le contrôle (lignes concernées, « recontrôlez le fichier »).
10. La fiche d'un enregistrement repris porte une marque discrète « Repris de … le … par … » ; son historique une entrée « créé par reprise ». Un circuit ouvert par la reprise est marqué comme tel, avec « auteur d'origine (déclaré) » distinct de la personne connectée.

États et erreurs à dessiner
- Aucune reprise permise (pas d'entrée de menu ; page atteinte par lien : accès refusé).
- Aucune reprise encore faite (état vide de la liste et du journal).
- Fenêtre fermée : journal et comptes rendus lisibles, dépôt impossible, phrase « La reprise est fermée depuis le … ».
- Traitement en cours ; un autre lot est en cours pour cette reprise.
- Fichier trop gros (plus de 10 Mo ou 10 000 lignes), fichier illisible, mauvais encodage, fichier qui n'est pas un CSV (un classeur Excel déposé par erreur), colonne manquante : erreur de fichier, rien n'est jugé.
- Lot contrôlé par une autre personne ; lot déjà appliqué ; fichier différent de celui contrôlé ; application modifiée depuis le contrôle : recontrôler.
- Conflit : une ligne prévue en création correspond maintenant à un enregistrement saisi entre-temps (plan changé).
- Ligne qui modifierait un enregistrement saisi ou modifié dans l'application : refusée, expliqué.
- Succès avec 0 création (tout inchangé) : le dire simplement.
- Densité : 4 refus et 400 refus (pagination par 200, filtre par colonne).

Contraintes
- Ant Design et jetons du thème, ton sobre ; pas de jargon (« lot », « contrôle à blanc » deviennent « fichier contrôlé », « contrôle sans écrire »). Les codes ne sont pas affichés ; les messages viennent du serveur.
- Accessible au clavier ; compteurs lisibles par un lecteur d'écran ; clair et sombre.

Livrables attendus
Liste des reprises avec ordre et prérequis ; page d'une reprise avant dépôt ; traitement en cours ; compte rendu avec refus ; compte rendu sans refus ; confirmation ; succès ; refus pour plan changé ; fenêtre fermée ; états d'erreur de fichier ; marque sur la fiche, entrée d'historique et circuit issu d'une reprise. Largeur normale et 1024 px.
```

**Critères de validation** : le parcours « refus → correction → recontrôle → confirmation → application » se lit sans aide ; aucune valeur du fichier n'apparaît dans un message ; l'impossibilité d'appliquer et le refus pour plan changé sont expliqués ; prérequis, fenêtre et journal sont visibles ; le traitement ne montre pas de faux pourcentage ; la marque `_import` est discrète sur la fiche.

---

## 5. Brief UX-R2 — Éditeur de reprises du Studio (vue et fiche « Reprises »)

*Révisé le 15 décembre 2026 d'après les arbitrages d'Ismaël (`docs/conception-reprise.md`, section 0), première version en CSV seul. Maquettes validées par Ismaël avant l'étape 5 du chantier.*

**Pièces à joindre** : lien du système de design Atelier, `docs/design/studio-atelier/Ensemble.dc.html` et `Revue.dc.html`, captures 14 à 17 (fiches du groupe « Modèle ») et 23 à 25 (édition directe), la fiche « Documents » (vue en trois colonnes, `docs/studio.md`, « Documents »), sections 0 et 13 de `docs/conception-reprise.md`.

```text
Contexte
Le Studio « Atelier » est l'outil d'un analyste qui décrit une application de gestion sans écrire de code ni de JSON. Il a un groupe « Modèle » en liste et fiche (une adresse par élément), une édition directe par formulaires, un assistant, une revue par « Garder / Écarter ». Je veux ajouter une vue « Reprises » et la fiche d'une reprise, sur le modèle de la fiche « Documents » existante (trois colonnes : inventaire, correspondance en phrases, aperçu rendu). L'analyste y conçoit comment un fichier exporté de l'ancien outil devient des données de l'application, en ne travaillant que sur des fichiers d'essai fictifs : le vrai fichier n'entre jamais dans le Studio.

Préserver
Système de design Atelier joint (jetons, composants Arbre, Champ, FormulaireFiche, ListeGroupee, MenuActions, Confirmation, Etiquette, Segmente). Une action d'accent par vue. Aucune donnée inventée. Aucun JSON à l'écran. Thèmes clair et sombre.

Fiche d'une reprise, en trois colonnes
1. À gauche, le fichier d'essai choisi (liste des fichiers fictifs déposés pour cette reprise) et son inventaire : colonnes de l'en-tête, type deviné (texte, nombre, date, oui/non), nombre de cellules vides, jusqu'à vingt valeurs distinctes. Un fichier réservé aux vérifications tenues à l'écart est marqué comme tel (l'analyste le voit, l'assistant non). Un bandeau rappelle : « Fichiers fictifs seulement. »
2. Au centre, la correspondance en phrases, éditable :
   « La colonne Catégorie remplit Catégorie ; Papeterie → Fournitures de bureau, Info → Informatique. »
   « La colonne Date de la demande remplit Date d'origine, au format jour/mois/année. » (conversion visible : format, séparateurs décimal et de milliers, oui/non)
   « La colonne Demandeur (matricule) désigne un Agent par son matricule. » (référence)
   « Les lignes sont reconnues par N° registre. Une ligne déjà présente : refuser / mettre à jour si elle vient de cette reprise et n'a pas été touchée depuis. »
   « États admis : Validée, Refusée, Soumise. Les circuits s'ouvrent au nom de la personne connectée ; auteur d'origine : Demandeur. »
   « Valeur fixe : Origine = Ancien registre. » (constante)
   « Exemption : Date du besoin peut être passée. » (réserve au bon de livraison, étiquette visible)
   Options exceptionnelles, chacune avec son étiquette de réserve : « Accepter des demandes sans structure de rattachement » ; « Corriger des demandes reprises déjà closes — motif : … ».
   Colonnes du fichier sans correspondance listées en bas (« ignorées »), avec « Lier à… » ; membres obligatoires non couverts signalés.
3. À droite, le compte rendu du contrôle de ce fichier d'essai sur l'état du brouillon : plan (à créer, à modifier, inchangées, refusées, avertissements), refus par ligne et colonne, recalculé après chaque saisie (indiquer le recalcul en cours).

Vue « Reprises »
Liste groupée par module, dans l'ordre conseillé : libellé, entité visée, format, nombre de colonnes liées, exemptions et options exceptionnelles (étiquettes), dernier compte rendu (tout passe / n refus), rôles autorisés.

Assistant
L'assistant peut proposer une correspondance à partir de l'inventaire du fichier fictif (jamais de ses octets, jamais d'un fichier tenu à l'écart). Sa proposition apparaît comme une proposition à revoir (« Garder / Écarter ») ligne par ligne ; rien n'est appliqué sans l'analyste.

Actions
Ajouter une reprise (depuis la vue d'un module), déposer un fichier d'essai (réservé à l'analyste), lier une colonne, définir les valeurs, choisir la conversion, fixer une valeur, désigner une référence, admettre un état, exempter d'un contrôle, activer une option exceptionnelle avec son motif, autoriser un rôle, renommer, supprimer (confirmation avec « Utilisé par » : scénarios, rôles, exigences).

États
Aucune reprise ; reprise sans fichier d'essai (gauche vide avec appel à déposer, droite « déposez un fichier fictif pour voir le compte rendu ») ; fichier illisible ou mal encodé ; compte rendu tout vert ; 40 refus ; proposition de l'assistant en attente ; capacité « Reprise » non activée (l'action propose de l'activer, ce qui passe par une proposition à garder) ; JSON du projet illisible (fiche en lecture seule, comme aujourd'hui).

Données fictives
Module « fournitures », reprise « Demandes de l'ancien registre », entité Demande, fichier demandes-essai.csv (20 lignes, points-virgules, Windows-1252, colonnes N° registre, Date de la demande, Date du besoin, Demandeur (matricule), Catégorie, Montant estimé, Urgent, Statut, Observations internes), rôle autorisé « Reprise des données ».

Livrables
Vue « Reprises », fiche en trois colonnes avec saisie en cours, colonnes ignorées, exemption et option exceptionnelle, compte rendu avec refus, compte rendu tout vert, proposition de l'assistant, confirmation de suppression, état sans fichier. Clair et sombre.
```

**Critères de validation** : l'analyste comprend en une lecture ce que devient chaque colonne (correspondance, conversion, constante, référence) et ce qui est ignoré ; exemptions, options exceptionnelles et états admis sont visibles et marqués comme réserves ; la correspondance se modifie sans JSON ; le compte rendu de droite suit la saisie ; une proposition de l'assistant ne s'applique qu'après validation ; la fiche ressemble à la fiche « Documents ».

---

## 6. Brief UX-D — Impact sur les données et plan de migration (L3, après la conception du chantier 8)

> Corrigé le 22 décembre 2026 d'après [`conception-mise-a-jour.md`](../conception-mise-a-jour.md) (M6, M7, M12) : une décision en attente bloque la préparation de la version, pas la publication du brouillon ; circuits ouverts ajoutés. À lancer dès maintenant, sans attendre le pilote (DA-24).

```text
Contexte
Le Studio Atelier (système de design joint) permet à un analyste de modifier le modèle d'une application déjà en service. Avant de publier une nouvelle version, il doit voir ce que le changement fait aux données en base : colonnes ajoutées, renommées (suivies), retirées, valeurs d'énumération renommées, états devenus inconnus, enregistrements à reprendre, décisions à prendre (« À DÉCIDER » : par exemple que faire des 37 demandes à l'état Suspendue que le modèle retire).

Écran demandé
Dans la revue d'un brouillon, un onglet « Effet sur les données » : liste des changements par entité, chacun avec son effet (aucun / automatique / décision à prendre / perte), le nombre d'enregistrements touchés si une base de recette est connue, et pour chaque décision un choix guidé (ex. « Passer ces 37 demandes à l'état Annulée »). Pour un circuit d'approbation modifié : « 12 demandes en cours finiront comme prévu » ou « recommencer leur circuit ». Une décision non prise ne bloque pas le brouillon ; elle bloque la préparation de la version à livrer, avec la raison. Le même contenu sert à la page de préparation d'une version. Un résumé en tête : « 3 changements automatiques, 1 décision à prendre, aucune perte ».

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
- **UX-T Thème des applications** (*remplacé le 15 décembre 2026 par UX-RT, qui l'englobe*) : quatre jetons (couleur principale, secondaire, logo, police) appliqués au client Ant Design ; écran d'accueil, liste, fiche, document, en clair et sombre, avec deux thèmes fictifs contrastés. À écrire avec le chantier 16.
- **UX-E Accueil multi-projets** (*remplacée le 22 décembre 2026 par le brief complet de [`../design/studio-web/`](../design/studio-web/README.md)*).
- **UX-F Assistant contextuel** : panneau de l'assistant ouvert depuis une fiche, avec l'élément en contexte, propositions arrivant dans la revue ; à écrire après le retour du second pilote.
