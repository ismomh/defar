# Délais « N jours après une date » et personne concernée

Retenue par délégation le 1er janvier 2027 (« Applique tout les recommandations »), à revoir par Ismaël. Suite de l'essai du studio par un analyste (DA-49) : l'exigence « rappeler la personne quinze jours après la date de retour » ne pouvait pas s'écrire, et aucun message ne pouvait partir vers la personne qui a fait la demande.

## 1. Ce qui manquait

- **Le délai.** Un traitement planifié choisit ses enregistrements par une règle d'usage `filter`, qu'une base exécute. Le langage savait compter des jours entre deux dates (`daysBetween`), mais pas dans un filtre.
- **Le destinataire.** Le modèle savait déjà prévenir une personne (`notify.to` accepte une expression). Le studio n'offrait que des rôles : le rappel partait à tous les demandeurs.
- **Le message.** Rien ne disait quels champs un message peut citer ; une réaction pouvait citer un champ que l'événement n'emportait pas.

## 2. Décisions

- **D1. Un mot déjà connu, admis à un endroit de plus.** `daysBetween` entre dans le sous-ensemble traduisible en requête. Ses deux dates sont chacune un champ (à travers des relations vers un enregistrement) ou une valeur connue avant la requête (`today`, une date écrite, un paramètre, `startOf`…). Pas d'opérateur nouveau, pas de capacité nouvelle : aucun modèle existant ne change de sens.
- **D2. Le même compte en base et en mémoire.** Une différence de jours calendaires, dans le fuseau de l'application. Une date vide donne une valeur vide : aucune comparaison d'ordre n'est vraie. Les vecteurs `tests/vecteurs/filtres.json` lient les deux moteurs.
- **D3. Les jours ouvrés restent hors des filtres.** Ils demandent une liste de jours fériés, que la base ne lit pas dans une comparaison. Une condition (bouton, étape) les admet toujours.
- **D4. Un seul jour, ou chaque jour.** « Est égal à 15 » relève une fiche une seule fois ; « au moins 15 » la relève à chaque passage. Le studio le dit sous la condition d'un traitement.
- **D5. La personne se choisit comme un rôle.** « Prévenir » propose les personnes que porte l'objet (ses relations vers une personne), puis les rôles. Le modèle écrit `{ "var": "<relation>" }` ; l'événement emporte la relation, de type `reference`.
- **D6. Un message sur une transition.** « Prévenir quelqu'un » écrit un message qui porte sur l'objet et l'ajoute à ce qui suit la transition (`onComplete`). Il se modifie et se retire sur place. « Ajouter un automatisme » propose ce cas en premier.
- **D7. À la génération.** Un cycle créé depuis un objet propose de prévenir la personne qui a fait la demande à chaque décision prise par quelqu'un d'autre ; la case est cochée, et se décoche.
- **D8. Des champs par leur nom.** À l'écran, un message cite `{{Date de retour}}` ; le modèle garde le nom technique. « Insérer un champ » propose ceux que le message peut dire. Un champ inconnu est refusé à la saisie. Un champ que l'événement n'emporte pas encore y est ajouté par la même saisie.

## 3. Hors champ

- Écrire « date + N jours » comme une valeur (une échéance affichée) : aucun besoin ne l'a demandé.
- `dotnet-react`, en pause : il refuse ce filtre à l'exécution ; à reprendre avec la cible.

## 4. Vérification

Vecteurs des filtres rejoués par les deux moteurs ; tests du studio et parcours du navigateur ; projet d'épreuve `epreuve-cloisonnement` inchangé.
