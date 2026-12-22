# « Mes tâches » : structure du dossier et échéance

> **Statut :** conçue le 22 décembre 2026, suite de la décision D-H3 ([DA-17](decisions/registre.md), validée par Ismaël). Étape 1 (serveur) **réalisée le 22 décembre 2026** dans la référence et `spring-react`. Étape 2 (écran) : **réalisée le même jour**, avec une colonne « Structure », présentation choisie par Ismaël sur maquette.
> **Origine :** adaptations A1 et A2 de [`analyse-habilitations-multi-roles.md`](design/ux-rt/analyse-habilitations-multi-roles.md), section 8.
> **Périmètre :** `GET /api/tasks`, son OpenAPI et l'écran « Mes tâches » du client. Ni le métamodèle, ni le modèle résolu, ni les droits ne changent.

## 1. Le besoin

Une personne qui décide pour plusieurs structures (le gestionnaire des moyens d'un site et de ses antennes) reçoit toutes ses tâches dans une seule liste. Rien n'y dit de quelle structure vient chaque demande : il faut ouvrir la fiche. L'échéance, elle, est servie depuis le 21 décembre (`dueAt`), mais l'écran ne l'affiche pas.

## 2. Décisions

1. **Une clé de plus sur une tâche : `structure`**, `{ id, _display }`, la forme de tout lien. L'analyse proposait `scope: { key, label }` ; « scope » désigne déjà la portée d'un rôle, et une seconde forme de lien n'apporterait rien.
2. **C'est la structure du cloisonnement**, au bout de `behaviors.dataScope`. Une entité non cloisonnée n'a pas la clé : le noyau ne devine pas quelle relation « serait » sa structure. Les applications sans cloisonnement (`gestion-salles`, `conges`, `suivi-achats`) gardent donc leurs réponses, au champ près.
3. **Les droits sont ceux de la fiche.** La structure est servie si la personne lirait `fields=demandeur.structure` : premier membre lisible sur l'enregistrement (un approbateur désigné le lit toujours), puis règle des chemins (« Chemins à travers les relations » du contrat). Sinon la clé est **absente**. En particulier, rien ne se lit au-delà d'une relation vers une entité cloisonnée (décision 9b du cloisonnement) : la tâche d'un enfant de composition n'a pas de structure.
4. **`null` quand l'enregistrement n'a pas de structure.** « Pas de structure » et « vous ne la lisez pas » ne se confondent pas.
5. **Valeur du moment.** Avec un chemin (`demandeur.structure`), la structure suit la personne si elle change de rattachement, comme la portée. Rien n'est figé à l'ouverture de l'étape.
6. **Lue après la pagination**, pour les seules tâches servies ; `GET /api/tasks/count` n'en paie pas le coût.
7. **Ni tri, ni filtre, ni regroupement côté serveur.** Le filtre par structure est le contexte de travail (D-H2), prévu après le premier essai pilote ; il demandera son paramètre.
8. **Pas de capacité nouvelle** : une précision du contrat, comme `dueAt`. `dotnet-react` la recevra à sa reprise.

## 3. L'écran

Ismaël a choisi la colonne « Structure ». Commun aux deux présentations de la maquette :

- la colonne d'étape s'intitule « Étape qui vous attend » ;
- la nature de la demande passe sous son titre, pour faire de la place ;
- « Échéance » ne paraît que si une tâche de la page en a une ; une étape sans délai laisse la case vide ; « En retard » passe sous la date ;
- la structure ne paraît que si une tâche de la page en porte une ;
- sur téléphone, une carte par tâche, comme les listes ;
- sur la fiche, le panneau du circuit dit « Étape qui vous attend : … », et la date limite si l'étape a un délai.

| Présentation | Gain | Limite |
|---|---|---|
| **Une colonne « Structure »** (retenue) | l'ordre d'ancienneté est gardé ; juste quel que soit le nombre de tâches | les structures sont mélangées |
| Un tableau par structure | on traite ensemble ce qui vient d'une même structure | la liste étant paginée par ancienneté, une structure se répète d'une page à l'autre |

## 4. Preuves

- Référence : `tests/execution-cloisonnement.test.js` (structure servie, membre illisible, enregistrement sans structure, entité non cloisonnée).
- `spring-react` : `CloisonnementALEssaiTest`, mêmes cas en base ; autant de requêtes pour deux tâches que pour trois, de personnes et de structures différentes ([`tenue-en-charge.md`](tenue-en-charge.md)) ; OpenAPI égal à celui de la référence.
- Contrôle dérivé de la famille `portee` : après l'ouverture d'un circuit, la tâche de l'approbateur porte la structure de la ligne du jeu d'essai ; mutants dans `tests/fabrication-portee.test.js`. La famille `reference` compare déjà les tâches entières à l'exécution de référence.
