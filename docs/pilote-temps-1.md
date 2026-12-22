# Temps 1 du pilote : mode d'emploi

> **Statut :** préparé le 22 décembre 2026, par délégation d'Ismaël (DA-21 du [registre](decisions/registre.md)). Périmètre validé le 8 décembre 2026 : [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), sections 5 et 9.
> **Règle :** rien de réel dans ce dépôt, ni dans une conversation avec une IA ([`usage-ia.md`](usage-ia.md)).

Le temps 1 met en service trois formulaires internes, **sans document ni signature**. Une répétition fictive existe déjà, [`examples/pilote-formulaires`](../examples/pilote-formulaires) : elle montre que les trois tiennent dans le modèle actuel. Le pilote réel, lui, attend ce que décrit la section 1.

## 1. Ce qu'Ismaël doit fournir

| Quoi | Sous quelle forme | Où |
|---|---|---|
| L'organigramme et les agents | deux fichiers CSV (section 2) | sur son poste seulement ; il n'en transmet que le compte rendu du contrôle |
| L'analyste | une personne du métier, qui ne développe pas | nommée dans le journal du dépôt privé |
| La structure qui valide | celle qui instruit les trois formulaires | idem |
| Le dépôt privé `defar-pilote-formulaires` | son accord pour le créer, ou sa création | GitHub |
| Les trois formulaires réels | gabarits vierges et circuit de chacun | dépôt privé |

Pour que l'assistant lise le modèle réel, il faut d'abord un compte commercial et l'accord écrit de la structure propriétaire. **Sans IA, l'analyste ne peut pas aller seul jusqu'au bout** (constat du 22 décembre 2026, sur le projet vide ; limites déjà notées dans [`conception-edition-directe.md`](conception-edition-directe.md), « Surfaces absentes ») :

- **Par saisie directe :** objets, listes, cycles de vie, circuits, droits, règles, besoin.
- **Sans formulaire dans le studio :** créer un écran, le menu, les scénarios, les personnes et données du jeu d'essai, les notifications, un module ou une capacité. L'assistant les propose, ou le porteur les écrit à la main.
- **Défaut relevé :** sur un module sans rôle, la page « Droits » n'offre pas d'en créer un. Le projet vide porte donc un premier rôle.

## 2. Contrôler l'organigramme réel

Deux fichiers CSV en UTF-8, séparés par des points-virgules, avec exactement ces en-têtes :

```text
Code;Libellé;Niveau;Structure parente;Responsable
Matricule;Nom complet;Courriel;Structure;Fonction;Poste;Date d'embauche;Prise de service
```

- **Structures :** `Niveau` vaut Direction, Service, Site, Antenne ou Unité. `Structure parente` porte un code, vide pour la seule direction générale. `Responsable` porte un matricule.
- **Agents :** une ligne par personne. `Structure` porte un code, les dates s'écrivent JJ/MM/AAAA. Courriel, poste et prise de service peuvent rester vides.
- **Depuis Excel :** enregistrer au format « CSV UTF-8 ». Selon les réglages du poste, le séparateur peut être une virgule : ajouter alors `--separateur ","`. Pour un ancien CSV, ajouter `--encodage windows-1252`.
- **Exemples fictifs :** `examples/pilote-formulaires/modules/formulaires/imports/`.

Dans un clone de defar, avec Node.js 20 ou plus :

```sh
npm ci
node scripts/verifier-annuaire.mjs chemin/structures.csv chemin/agents.csv
```

La commande n'utilise pas le réseau et n'écrit rien. Son compte rendu donne des nombres et des numéros de ligne, jamais une valeur : **c'est lui qu'il faut transmettre, pas les fichiers**. Il répond à ces questions :

| Question | Si la réponse est non |
|---|---|
| Chaque antenne dépend-elle d'un site ? (décision 3 de [`conception-cloisonnement.md`](conception-cloisonnement.md)) | corriger l'arbre, ou réserver F3 à une liste de structures |
| Les structures d'un site sont-elles à un seul niveau sous lui ? | étendre la règle `beneficiaireDuSiteNord` |
| Chaque personne n'a-t-elle qu'un rattachement ? (DA-04) | conception dédiée avant F3 |
| Chacun a-t-il un responsable au-dessus de lui ? | son premier visa est passé (F2) ou attend (F3) |
| Fonction et date d'embauche sont-elles connues ? | la personne ne peut pas soumettre F2 |

Il ne vérifie pas que l'organigramme est vrai : une personne rattachée à la mauvaise structure ne se voit pas.

## 3. La répétition fictive

| Formulaire | Circuit | Ce qu'il éprouve |
|---|---|---|
| **F1** Situation de famille | l'agent certifie ; le Service du personnel enregistre | tableau de saisie, « autre » à préciser, justificatif exigé par enfant à charge |
| **F2** Titres de transport | responsable, puis budget ; le personnel émet | fiche recopiée à la soumission, deux visas, relance après trois jours |
| **F3** Niveau d'accès | responsable du bénéficiaire, sécurité, et responsable du site pour les zones protégées | formulaire réservé à un site, demande pour un collègue, visa conditionnel, bénéficiaire jamais juge |

Un refus est motivé, et l'agent peut corriger puis soumettre de nouveau. « Mes demandes » réunit les trois formulaires. L'annuaire entre par fichiers, en trois passages ([`conception-rh-socle-1-6.md`](conception-rh-socle-1-6.md), section 3).

```sh
npm run essayer -- examples/pilote-formulaires --catalogue examples/catalogue
npm run scenarios -- examples/pilote-formulaires --catalogue examples/catalogue
```

**Ce qu'elle a montré :**

- Les 23 scénarios passent sur la référence et sur `spring-react`.
- F1 n'a pas de visa, donc n'atteint jamais l'état commun « Validée » : le validateur avertit. Garder la même liste d'états partout prépare le chantier 22 ; à trancher dans sa conception.
- La chaîne jugeait fautif un refus correct : un approbateur écarté qui ne lit que les demandes en attente de sa décision reçoit un `404`, pas un `403`. La famille `exclusions` admet maintenant les deux, selon ce que la personne voit.

**Ce qu'elle ne montre pas :** le modèle a été écrit par une IA, d'un bloc. Elle ne dit donc rien du temps d'un analyste, ni du coût du troisième formulaire comparé au premier. Ses six hypothèses (`requirements.json`) sont à confirmer par la structure qui valide.

## 4. Déroulé du temps 1

1. Contrôler l'organigramme (section 2) et corriger ce qui bloque.
2. Créer le dépôt privé : le besoin, le journal, un projet defar **vide** (un module, un premier rôle, le lien avec l'annuaire et les cycles de vie, rien d'autre). L'analyste ne part pas de la répétition : la mesure n'aurait plus de sens.
3. F1 avec l'analyste, accompagné par Ismaël. F2 puis F3 par l'analyste seul.
4. Relecture des scénarios par la structure qui valide, puis fabrication sur `spring-react` et signature du bon.
5. Reprise de l'annuaire réel sur le poste ou le serveur de l'organisation, jamais dans le projet.
6. Bilan, puis temps 2 (documents et signatures).

**Critère de sortie :** les trois formulaires vont de la saisie à la clôture sur `spring-react`, le bon n'a pas de réserve cachée, et la structure qui valide l'a signé. L'ouverture à de vrais utilisateurs reste une décision d'Ismaël.

## 5. Journal à tenir

Une ligne par séance, dans le dépôt privé :

```text
Date | Formulaire (F1, F2, F3) | Étape (besoin, modèle, scénarios, relecture) | Minutes analyste | Minutes Ismaël | Blocage | Classe (modèle, studio, runtime, module, documentation)
```

À la fin de chaque formulaire, noter aussi le nombre de scénarios, de corrections demandées par la structure et d'aides d'Ismaël, et tout membre commun nommé ou typé autrement que dans F1. **Mesure principale :** minutes d'analyste pour F3, comparées à F1.
