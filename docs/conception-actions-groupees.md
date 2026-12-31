# Agir sur plusieurs lignes à la fois (chantier 21)

> **Statut :** retenue le 24 décembre 2026 (DA-36), **maquette validée par Ismaël le même jour**, réalisée le même jour, étapes 1 à 5 (section 7). Chantier retenu dans le produit fini (DA-24, feuille de route, ligne C). Les écrans de la liste sont ceux de la maquette UX-RT, validée ([captures 01 à 07 et 14 de l'étape 4](design/maquettes/UX-RT/README.md)) ; la maquette [UX-M](design/maquettes/UX-M/README.md) montre ce qui y manquait.
> **Portée :** une propriété facultative d'une transition, servie par les deux moteurs ; le reste est dans le client web et le studio. Ni route nouvelle, ni droit nouveau.

## 1. Le besoin

Un chef de service qui reçoit vingt demandes simples les ouvre une par une. Il veut en cocher plusieurs et les approuver, ou les refuser pour la même raison. Même besoin pour affecter dix demandes à la même personne.

## 2. Décisions

### M1. L'analyste dit quelles actions s'y prêtent

`"bulk": true` sur une transition. Sans cette propriété, l'action se fait dossier par dossier, comme aujourd'hui.

- *Pourquoi :* dans `suivi-achats`, « Refuser » avec un même motif a un sens. « Commander » demande une référence de commande : la même pour cinq commandes serait une erreur. Le client ne peut pas le deviner. Et approuver sans ouvrir chaque dossier est un choix de l'organisation, pas du logiciel.
- *Pourquoi sur la transition et pas sur la liste :* la même action se retrouve dans plusieurs listes et dans « Mes tâches ».
- *Ce n'est pas un droit :* la propriété règle l'écran. Le serveur juge chaque dossier comme s'il était traité seul.
- *Écart avec UX-RT :* la maquette proposait toutes les actions d'office.
- *Écarté :* tout proposer sauf refus de l'analyste. Un oubli ouvrirait alors l'approbation en nombre.

### M2. Une requête par dossier, l'une après l'autre

Le client appelle la route de transition existante, une fois par dossier.

- *Pourquoi :* chaque dossier garde ses contrôles, sa transaction, son historique, ses notifications et son courriel. Un refus ne touche que son dossier. Le contrat, la matrice des accès et les contrôles dérivés ne changent pas.
- *Écarté, tout ou rien :* un dossier modifié entre-temps annulerait les dix-neuf autres décisions.
- *Écarté, une route de lot au résultat partiel :* un second chemin vers les mêmes contrôles, à écrire et à prouver dans chaque moteur, pour un gain de temps faible. À revoir si le traitement de 200 dossiers dépasse la minute au banc de charge.

### M3. 200 dossiers au plus

C'est la taille maximale d'une page lue du serveur. Au-delà, « Tout sélectionner » prend les 200 premiers, dans l'ordre de la liste, et le dit.

### M4. La sélection

- Cases à cocher si au moins une action groupée est servie pour l'entité ; Maj + clic pour une plage, Espace au clavier.
- Elle suit d'une page à l'autre et d'un tri à l'autre. Elle se vide si l'on change de vue, de filtre ou de recherche : on n'agit jamais sur une ligne que la liste ne montre plus.
- Elle n'est ni dans l'adresse, ni gardée après l'écran.
- « La page » et « toute la vue » sont deux gestes distincts, comme dans UX-RT.
- Liste groupée : la case d'un groupe coche ses lignes chargées, et le dit.
- Ligne cochée et ligne ouverte sont deux choses ; ouvrir une fiche ne coche rien.

### M5. Avant : ce qui sera fait, ce qui sera laissé

- Chaque bouton porte le nombre de dossiers où l'action est possible, lu dans `_allowed`. À zéro, il est désactivé avec le motif.
- Une confirmation toujours, même quand l'action seule n'en demande pas : nombre exact, premiers dossiers, dossiers ignorés avec leur motif.
- Les attributs exigés (`requires`) se saisissent une fois et valent pour tous ; la fenêtre l'écrit. Les champs partent vides : une valeur déjà saisie sur un dossier ne se recopie pas sur les autres.

### M6. Pendant : on voit, on peut arrêter

- Avancement « 7 sur 20 » et bouton « Arrêter » : le dossier en cours se termine, les suivants ne partent pas.
- Chaque appel porte la `_version` lue. Un dossier modifié depuis est refusé (`409`), jamais écrasé.
- Quitter la page demande confirmation.
- Réseau coupé ou session expirée : le traitement s'arrête. Rien n'est renvoyé tout seul. Le dossier dont la réponse s'est perdue est relu ; s'il ne peut pas l'être, il est dit « à vérifier ».

### M7. Après : un compte rendu exact

- Tout a réussi : un message court.
- Sinon une fenêtre : traités, refusés avec le motif du serveur, non envoyés, à vérifier. Ceux qui n'ont pas abouti restent cochés s'ils sont encore dans la liste.

### M8. « Mes tâches » aussi

Mêmes cases et même barre. Les tâches cochées peuvent venir d'objets différents : un bouton par décision et par objet (« Approuver · 4 demandes d'achat »). Une tâche dont la décision n'est pas groupable n'a pas de case active, et dit pourquoi.

Une personne qui en remplace une autre garde ses règles : le serveur refuse une seconde décision sur le même tour, et le compte rendu le dit.

### M9. « Traiter à la suite »

Pour lire chaque dossier sans revenir à la liste : le bouton ouvre la vue partagée, déjà faite, sur le premier dossier où la personne peut agir. Il paraît dans une liste qui montre au moins un tel dossier, sur un écran assez large.

### M10. Hors de cette version

| Absent | Raison |
|---|---|
| Supprimer plusieurs lignes | définitif ; une par une |
| Exporter la sélection (montré par UX-RT) | un fichier écrit par le navigateur échapperait au journal des exports ; l'export par le serveur de la liste filtrée reste |
| Modifier un champ sur plusieurs lignes | se modélise par une transition (« Affecter », qui exige la personne) : elle a ses droits et sa trace |
| Produire un document pour plusieurs lignes | aucun cas |
| Marque « traité en nombre » dans l'historique | changerait le contrat ; à reprendre si un contrôle le demande |

## 3. Modèle, validateur, contrat

- `bulk`, booléen facultatif d'une transition ; `business-lifecycle` 2.8.0. Aucun modèle existant ne change.
- Refus du validateur, code `action-groupee-impossible` : transition `system`, ou qui exige un fichier, une image, une composition ou une relation vers plusieurs.
- Servi dans `workflows[].transitions[].bulk` de `/api/meta/app` par la référence et `spring-react` ; absent sinon. Un client ou une cible qui l'ignore se comporte comme aujourd'hui : pas de capacité d'exécution.
- Studio : une case sur la fiche de la transition, par l'opération typée existante ; phrase dans la comparaison ; signalement « sensible » quand on l'active sur une décision d'approbation.
- Bon de livraison : la liste des décisions d'approbation permises en nombre.

## 4. Principes

P-13, P-14, P-20 : aucun n'est modifié. La décision reste humaine, nominative et tracée dossier par dossier ; elle n'est permise en nombre que si l'analyste l'a voulu.

## 5. Étapes

1. `bulk` : schéma, validateur, résolution, `/api/meta/app` dans les deux moteurs, studio, bon ; exemples `suivi-achats` (« Viser », « Approuver », « Refuser ») et `conges`.
2. Sélection et barre d'actions dans une liste.
3. Confirmation, traitement, arrêt, compte rendu.
4. « Mes tâches », « Traiter à la suite », téléphone.
5. Mesure de 200 dossiers au banc de charge ; comparaison avec les maquettes ; documentation.

## 6. Preuves attendues

- Validateur : un cas par refus. `/api/meta/app` égal dans les deux moteurs.
- Client : sélection vidée au changement de filtre, compte des dossiers possibles, dossier modifié entre-temps, arrêt, réseau coupé avec réponse perdue. Jamais deux envois pour un même dossier.
- Parcours sur les deux cibles : cinq demandes approuvées, cinq entrées d'historique au nom de la personne ; une refusée par le serveur pendant le traitement. Accessibilité (axe) en clair, en sombre et sur téléphone.

## 7. Réalisation (24 décembre 2026)

Précisions prises en codant :

- Les cases paraissent si l'analyste a permis une action **et** que la personne a pu en faire une sur une ligne déjà chargée ; elles restent ensuite, d'une page à l'autre. Seule la `table` principale d'un écran en porte, pas le composant `list`.
- Les textes évitent l'accord avec l'objet, dont le modèle ne dit pas le genre : « Sélection : 4 », « Viser : enregistré pour 3 sur 4 demandes d'achat ». Quand l'action envoie des demandes dans un circuit, le texte ajoute « , en attente d'approbation » ou « , dont 2 en attente d'approbation » (DA-50).
- Quand des champs sont exigés, ils sont d'abord validés à blanc sur le premier dossier : une valeur refusée se corrige avant qu'un seul dossier parte.
- Réponses 502, 503 et 504 : la demande a pu aboutir, elles comptent comme une réponse perdue. Une erreur 500 est un refus, et arrête le traitement.
- « Mes tâches » ne sert ni la version ni les droits des dossiers : ils sont lus au moment de confirmer. Une tâche reçue deux fois pour le même dossier (en son nom et en remplacement) ne donne qu'une décision.
- Au passage, trois défauts d'accessibilité ou de place corrigés : le contraste d'un bouton rouge survolé, un tableau de lignes en lecture seule qui défile et que le clavier n'atteignait pas, et la date de « Mes tâches », sur deux lignes.

**Mesure.** Dans le navigateur, sur l'application de référence, 205 demandes en attente : les 200 premières visées en 7,5 s, 200 requêtes. Avec `spring-react`, le traitement de 200 dossiers n'a pas été joué ; soumettre une demande y prend 20 ms ([`tenue-en-charge.md`](tenue-en-charge.md)), ce qui laisse prévoir le même ordre de grandeur. Sous la minute, la route de lot écartée en M2 n'est pas à reprendre.

**Preuves.** `tests/actions-groupees.test.js`, `clients/web/src/modele/actionsGroupees.test.ts`, `clients/web/src/rendu/ActionsGroupees.test.tsx`, `clients/web/src/coquille/Taches.test.tsx`, `clients/web/e2e/actions-groupees-achats.spec.ts` (sur l'application de référence ; le parcours n'est pas rejoué sur `spring-react`, dont `EcartsDuContratTest` vérifie que `bulk` est servi, et lui seul).
