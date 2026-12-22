# Temps 1 du pilote : mode d'emploi

> **Reporté le 22 décembre 2026** : le pilote se fera avec le produit fini (DA-24 du [registre](decisions/registre.md)). Ce mode d'emploi est gardé tel quel et sera relu à ce moment. Rien n'est à préparer d'ici là.

> **Statut :** préparé le 22 décembre 2026 (DA-21), puis **rendu fictif le même jour, à la demande d'Ismaël** : pas de compte commercial, donc rien de réel (DA-22 du [registre](decisions/registre.md)). Périmètre fonctionnel d'origine : [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), sections 5 et 9.
> **Règle :** rien de réel dans ce dépôt, ni dans une conversation avec une IA. D'après [`usage-ia.md`](usage-ia.md), un compte personnel n'admet que du contenu fictif : cela vaut pour les **formulaires et leurs circuits**, pas seulement pour les personnes.

Un analyste du métier construit trois formulaires internes inventés, **sans document ni signature**, dans le studio et avec l'assistant.

## 1. Ce qu'il faut

| Quoi | État |
|---|---|
| **L'analyste** : une personne qui ne développe pas, avec son propre accès à Claude Code | **à trouver par Ismaël** ; c'est la seule attente |
| Le besoin : trois formulaires inventés | prêt, [`pilote/besoin/`](../pilote/besoin) |
| Le projet de départ, presque vide, et le journal | prêts, [`pilote/`](../pilote) |
| La structure qui valide | jouée par Ismaël, avec les réponses de `POUR-LE-PORTEUR.md` |
| L'organigramme réel, le dépôt privé, un compte commercial | **inutiles** pour cette version |

L'assistant reste nécessaire pour une chose : écrire un scénario ([`conception-ecrans-scenarios.md`](conception-ecrans-scenarios.md), seconde livraison). Depuis le 22 décembre 2026, un écran se crée et s'organise dans le studio, et le menu, les personnes et les données d'essai, un module, une capacité et le premier rôle d'un module s'y saisissent aussi ([`studio.md`](studio.md), « Studio sans l'assistant, première moitié » et « Écrans sans l'assistant »).

## 2. Déroulé

1. Copier `pilote/` hors du clone et ouvrir le studio ([`pilote/README.md`](../pilote/README.md)).
2. F1 avec l'analyste, accompagné par Ismaël. F2 puis F3 par l'analyste seul.
3. Relecture par Ismaël, dans le rôle de l'organisation, phrase par phrase.
4. Fabrication sur `spring-react` et lecture du bon.
5. Garder le projet tel que livré et une sauvegarde de sa base, avec au moins une demande à chaque étape de chaque circuit : ce sera le premier cas de mise à jour d'une application en service ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), section 9).
6. Bilan versé dans ce dépôt, sans nom, puis temps 2 (documents et signatures), lui aussi sur des gabarits et des signatures inventés.

**Critère de sortie :** les trois formulaires vont de la saisie à la clôture sur `spring-react`, le bon n'a pas de réserve cachée, et le bilan dit combien F3 a coûté comparé à F1.

## 3. Ce que ce pilote mesure, et ce qu'il laisse ouvert

| Il mesure | Il ne dit rien de |
|---|---|
| si une personne du métier arrive seule au bout, et où elle bloque | la fidélité à un vrai besoin, plus flou et plus changeant |
| le temps de F3 comparé à F1 | l'accord d'une structure propriétaire, qui signerait le bon |
| les défauts du studio, de l'assistant, du modèle et de la fabrication | l'organigramme réel : antennes sous leur site, rattachements multiples (DA-04) |
| la dérive des membres communs, utile au chantier 22 | la qualité d'un vrai fichier à reprendre |
| les questions que l'analyste oublie de poser | l'usage quotidien par de vrais agents, et la charge |

**Limite à garder en tête :** le besoin a été écrit pour tenir dans defar. Un bon résultat prouve que l'outil est utilisable, pas qu'il couvre les formulaires d'une organisation.

## 4. À faire avant toute donnée réelle

Ces points ne bloquent plus le pilote. Ils bloquent la première mise en service (L4) :

- contrôler l'organigramme réel (section 5) ;
- faire confirmer par la structure propriétaire au moins un formulaire réel et son circuit ;
- reprendre l'annuaire réel sur un serveur de l'organisation, jamais dans un projet ;
- loger le projet réel dans un dépôt privé. S'il est modélisé avec l'assistant : compte commercial et accord écrit. Sans IA, il faut d'abord compléter le studio ou écrire une partie du modèle à la main.

## 5. Contrôler un organigramme réel

La vérification se fait sur le poste de son détenteur, sans IA ni réseau. Deux fichiers CSV en UTF-8, séparés par des points-virgules, avec exactement ces en-têtes :

```text
Code;Libellé;Niveau;Structure parente;Responsable
Matricule;Nom complet;Courriel;Structure;Fonction;Poste;Date d'embauche;Prise de service
```

- **Structures :** `Niveau` vaut Direction, Service, Site, Antenne ou Unité. `Structure parente` porte un code, vide pour la seule direction générale. `Responsable` porte un matricule.
- **Agents :** une ligne par personne. `Structure` porte un code, les dates s'écrivent JJ/MM/AAAA. Courriel, poste et prise de service peuvent rester vides.
- **Depuis Excel :** enregistrer au format « CSV UTF-8 ». Si le séparateur est une virgule, ajouter `--separateur ","`. Pour un ancien CSV, ajouter `--encodage windows-1252`.
- **Exemples fictifs :** `examples/pilote-formulaires/modules/formulaires/imports/`.

```sh
npm ci
node scripts/verifier-annuaire.mjs chemin/structures.csv chemin/agents.csv
```

La commande n'écrit rien. Son compte rendu donne des nombres et des numéros de ligne, jamais une valeur : **c'est lui qu'on transmet, pas les fichiers**.

| Question | Si la réponse est non |
|---|---|
| Chaque antenne dépend-elle d'un site ? (décision 3 de [`conception-cloisonnement.md`](conception-cloisonnement.md)) | corriger l'arbre, ou réserver un formulaire à une liste de structures |
| Les structures d'un site sont-elles à un seul niveau sous lui ? | étendre la règle qui reconnaît les agents du site |
| Chaque personne n'a-t-elle qu'un rattachement ? (DA-04) | conception dédiée avant tout formulaire réservé à un site |
| Chacun a-t-il un responsable au-dessus de lui ? | son premier visa est passé ou attend, selon le circuit |
| Fonction et date d'embauche sont-elles connues ? | un formulaire qui les recopie ne peut pas être soumis |

Il ne vérifie pas que l'organigramme est vrai : une personne rattachée à la mauvaise structure ne se voit pas.

## 6. La répétition technique

[`examples/pilote-formulaires`](../examples/pilote-formulaires) porte trois autres formulaires fictifs, écrits par une IA, d'un bloc. Elle prouve que les mécanismes du pilote tiennent dans le modèle actuel ; elle ne dit rien du temps d'un analyste, **qui ne doit pas la regarder avant la fin**.

| Formulaire | Circuit | Ce qu'il éprouve |
|---|---|---|
| Situation de famille | l'agent certifie ; le Service du personnel enregistre | tableau de saisie, « autre » à préciser, justificatif exigé par enfant à charge |
| Titres de transport | responsable, puis budget ; le personnel émet | fiche recopiée à la soumission, deux visas, relance après trois jours |
| Niveau d'accès | responsable du bénéficiaire, sécurité, et responsable du site pour les zones protégées | formulaire réservé à un site, demande pour un collègue, visa conditionnel, bénéficiaire jamais juge |

Ce qu'elle a montré :

- Ses 23 scénarios passent sur la référence et sur `spring-react`.
- Le premier formulaire n'a pas de visa, donc n'atteint jamais l'état commun « Validée » : le validateur avertit. Garder la même liste d'états partout prépare le chantier 22 ; à trancher dans sa conception.
- La chaîne jugeait fautif un refus correct : un approbateur écarté qui ne lit que les demandes en attente de sa décision reçoit un `404`, pas un `403`. La famille `exclusions` admet maintenant les deux, selon ce que la personne voit.
