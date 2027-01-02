# Les actions métier en phrases

> **Statut :** **validée par Ismaël le 2 janvier 2027** (« Valider et coder »), avec la maquette [UX-AM](design/maquettes/UX-AM/README.md). Registre : DA-52. Étape 1 réalisée le même jour (section 8).
> **Origine :** le cap fixé par Ismaël le 2 janvier 2027 : un studio et un socle qui pourront aller vers un ERP si besoin, sans modules de gestion pour le moment, et sa question : sans langage de formules, comment gérer la logique métier ?

## 1. Le besoin

Trois choses se règlent déjà sans code : une condition ou un calcul (règles en blocs, phrases, tableaux de décision), qui fait quoi et quand (cycles et circuits), et prévenir (notifications, documents, courriels).

Une quatrième demande encore un développeur : **agir sur d'autres fiches**. Approuver une demande engage un budget. Une réception reprend les lignes d'une commande et ce qu'il en reste. Le départ d'un agent annule ses réservations. Aujourd'hui, une réaction crée une seule fiche, après coup, et un échec est consigné sans être rejoué. Les deux réactions codées des exemples (`budget:engager-budget`, `reservations:liberer-salles-agent-parti`) sont de ce genre.

## 2. Ce que l'analyste écrit

Une action a un nom, un objet de départ, un moment, et des phrases dans l'ordre :

> **Engager le budget**, quand « Approuver » est franchi, sur une demande d'achat
> 1. **Ne rien faire** si un engagement existe déjà pour cette demande.
> 2. **Trouver** la ligne budgétaire dont l'exercice est ouvert et la catégorie est celle de la demande, sinon dans la structure au-dessus. S'il n'y en a aucune, refuser : « Aucune ligne budgétaire ouverte pour cette catégorie ».
> 3. **Refuser** si le total de la demande dépasse le disponible de la ligne trouvée.
> 4. **Créer** un engagement avec l'objet, le montant, la ligne trouvée et la demande.

## 3. Décisions

### A1. Une action nommée, dans sa fonctionnalité

Un fichier `actions.json` par fonctionnalité, au noyau, comme `rules.json`. L'action se lance de trois façons : à une transition (action `run` de `onComplete`, `business-lifecycle` 2.9.0), par un événement (réaction `run` d'un abonnement), ou par un bouton sur une fiche.

- *Pourquoi un nom :* la même action sert à deux endroits, se renomme, se cite dans une exigence et dans l'historique.
- *Écarté, des phrases écrites dans la transition :* elles se recopieraient, et la réaction à un événement ne pourrait pas s'en servir.
- Capacité de projet `actions`, capacité d'exécution `actions/1`, requise seulement si une action existe. Un modèle sans action ne change pas.

### A2. Six verbes, liste fermée

**Trouver** une fiche ; **vérifier** (refuser avec un message, ou s'arrêter là) ; **créer**, avec des lignes au besoin ; **modifier** ; **faire avancer** (franchir une transition) ; **supprimer**. Les trois derniers s'appliquent à la fiche de départ, à la fiche trouvée, ou à toutes les fiches qui répondent à une condition.

- Ni boucle, ni variable à nommer, ni « si… sinon » imbriqué : on dit « la ligne trouvée ». Deux cas différents font deux actions, chacune avec sa condition.
- Les conditions et les valeurs sont celles des règles (DA-46, DA-51), sans langage de plus.
- *Écarté, un langage de scripts :* tout serait possible, et plus rien ne serait relu, essayé ni traduit en requête. Ce que les six verbes ne savent pas dire reste une partie à implémenter.

### A3. Tout ou rien

Sur une transition ou un bouton, toutes les phrases s'écrivent dans la transaction de l'acte. Une phrase qui ne peut pas se faire refuse l'acte, avec le message de l'analyste, et rien n'est écrit.

- *Pourquoi :* une demande approuvée sans budget engagé est une erreur que personne ne voit.
- **Entre modules, après coup par défaut.** L'abonné n'a pas à bloquer l'émetteur à son insu. Un échec est consigné, comme aujourd'hui, et l'exploitant peut en plus le rejouer.
- **Avec l'émetteur, s'il l'admet.** L'événement peut déclarer, dans les exports de son module, qu'un abonné a le droit de refuser. C'est le même consentement que l'export en `write` de la reprise. L'exemple du budget en a besoin : `achats` l'accorde pour l'approbation.

### A4. Écrire tout de suite, ou montrer d'abord

« Créer » a deux façons. **Tout de suite** : l'application écrit. **Montrer avant d'enregistrer** : la personne reçoit un formulaire prérempli, le corrige et l'enregistre, avec ses propres droits. Rien n'est en base avant.

- « Montrer » n'existe que pour un bouton, et finit l'action : une seule fiche à montrer, avec ses lignes.
- *Écarté, un brouillon enregistré d'office :* il prendrait un numéro, compterait dans le reste, et il faudrait le nettoyer.

### A5. « Reste à recevoir » n'est pas un mécanisme nouveau

« Déjà reçu » est un attribut calculé par `measure`, « Reste à recevoir » un autre, le dépassement une contrainte sur la ligne, avec une tolérance. Le studio pose les trois quand l'analyste choisit « le reste ».

- *Pourquoi :* le contrôle vaut alors pour toute écriture, à la main comprise, et se lit sur la fiche de l'objet.
- Deux réceptions simultanées : la contrainte passe par le verrou des contrôles qui lisent d'autres enregistrements (PR #115).

### A6. Trouver sans ambiguïté

- Aucune fiche : refuser avec un message, ou ne rien faire. L'analyste choisit ; il n'y a pas de défaut caché.
- Plusieurs fiches : refuser, en disant combien. Jamais « la première ».
- « Sinon dans la structure au-dessus » remonte l'arbre déclaré par le bloc `organization`. Sans cette capacité, le choix n'est pas offert.

### A7. Au nom de l'application, et c'est demandé

Une action écrit sans regarder les droits de la personne, comme une réaction aujourd'hui : le directeur qui approuve n'a pas le droit de créer un engagement. Ce qui l'autorise, c'est la relecture.

- « L'application peut-elle créer des engagements à la place du directeur ? » est une question de la relecture, sans réponse d'avance. Elle entre dans la liste de ce qui n'est jamais appliqué d'office (DA-47), et le bon de livraison l'énumère.
- Les contrôles des objets, eux, s'appliquent toujours.
- Écrire chez un autre module demande que cet objet soit exporté en `write`.
- Un message de refus ne cite aucune valeur que la personne n'a pas le droit de lire ; le validateur le signale, comme pour un courriel (DA-30).

### A8. Des bornes

1 000 fiches touchées par action, lignes comprises ; au-delà, refus, et rien n'est écrit. Les limites des chaînes automatiques restent (20 transitions, 32 événements). Deux actions qui se relancent l'une l'autre sont une anomalie du validateur.

### A9. Deux personnes en même temps

Les fiches trouvées sont verrouillées avant d'être jugées, dans un ordre constant, et un conflit entre transactions est rejoué. Deux approbations sur la même ligne budgétaire ne dépassent donc pas le disponible. À prouver dans `spring-react` par un essai simultané, comme pour la double réservation.

### A10. Essayer sans rien écrire

Le panneau de droite joue l'action sur une fiche du jeu d'essai, dans une copie du moteur de référence, et montre ce qui serait créé, modifié ou refusé. « En faire un scénario » garde le résultat.

### A11. Une trace

L'historique garde la personne et le nom de l'action. Toute écriture passe par le journal des modifications (DA-33). Une fiche créée porte un lien vers sa fiche de départ si l'analyste l'a mis dans la phrase ; le studio le propose toujours.

### A12. Revenir en arrière se dit

Annuler une demande approuvée ne défait rien d'office. Le studio signale « Annuler ne libère pas l'engagement » et propose l'action inverse.

- *Écarté, l'annulation automatique :* un paiement ou une livraison entre-temps la rendrait fausse.

### A13. Une valeur vide ne correspond à rien

Chercher « l'engagement de cette demande » quand la demande est vide ne trouve rien, et surtout pas un engagement sans demande. Le prototype est tombé sur ce cas.

### A14. Peu d'opérations

`enregistrerAction` et `supprimerAction`, plus le renommage existant. Le contexte de l'assistant est presque plein (107 819 octets sur 108 000 au 26 décembre) : les phrases se décrivent à la demande, par `operations_lire`.

## 4. Forme dans le modèle

À titre d'exemple ; le schéma sera fixé à l'étape 1.

```json
{
  "engager-budget": {
    "label": "Engager le budget",
    "entity": "achats:DemandeAchat",
    "steps": [
      { "check": { "exists": "Engagement", "where": { "==": [{ "var": "demande" }, { "self": "id" }] }, "then": "stop" } },
      { "find": { "entity": "LigneBudgetaire", "as": "ligne",
          "where": { "and": [
            { "==": [{ "var": "exercice.ouvert" }, true] },
            { "==": [{ "var": "categorie" }, { "self": "categorie" }] } ] },
          "upward": { "field": "structure", "from": "demandeur.structure" },
          "orElse": { "refuse": "Aucune ligne budgétaire ouverte pour cette catégorie" } } },
      { "check": { "if": { ">": [{ "self": "total" }, { "found": "ligne.disponible" }] },
          "then": { "refuse": "Le disponible de la ligne est dépassé" } } },
      { "create": { "entity": "Engagement", "set": {
          "objet": { "self": "objet" }, "montant": { "self": "total" },
          "ligne": { "found": "ligne" }, "demande": { "self": "id" } } } }
    ]
  }
}
```

`var` lit la fiche cherchée, ou la ligne reprise dans `lines` ; `self`, la fiche de départ, comme dans `measure` ; `found`, mot nouveau, la fiche trouvée. Une recherche reste traduisible en requête : les mesures y sont refusées, comme dans tout filtre.

## 5. Ce qui a été essayé

Un interprète d'une trentaine de lignes, hors du dépôt, posé sur le moteur de référence :

| Essai | Résultat |
|---|---|
| Les deux réactions codées remplacées par des phrases | `suivi-achats` 46 scénarios sur 46, `gestion-salles` 23 sur 23, ceux tenus à l'écart compris |
| Réception en deux fois, avec le langage d'aujourd'hui | le reste suit, un dépassement est refusé sans rien changer |

**Ce que ces essais ne prouvent pas :** le tout ou rien dans la transition (ils jouaient après coup), les accès simultanés, et `spring-react`, qui n'a pas été touché.

## 6. Réalisation proposée

Une demande de fusion par étape, soumise à Ismaël.

1. **Modèle, validateur, moteur de référence** : `actions.json`, `run`, `found`, vecteurs partagés.
2. **`spring-react`** : mêmes vecteurs, verrouillage, essai simultané, échecs rejouables.
3. **« Montrer avant d'enregistrer »** : contrat, client web, lignes reprises, reste.
4. **Studio** : phrases, essai, question de relecture, action inverse.
5. **Preuves** : les deux réactions codées des exemples retirées, réception partielle dans `suivi-achats`, famille de contrôles, section du bon.

Risque principal : l'étape 2. Le tout ou rien entre modules change l'ordre actuel, où un événement est livré après la transaction.

## 7. Hors champ

- Les modules de gestion (stock, achats, comptabilité) : à la fin, selon le cap.
- Les registres et soldes (mouvements, contre-mouvements, période fermée) : conception suivante, qui s'appuiera sur ces actions.
- Recopier une valeur pendant la saisie, comme le prix de l'article choisi : à part, c'est l'écran qui agit.
- Regrouper (une commande par fournisseur depuis vingt demandes) : à reprendre quand un cas réel le demandera.
- Un événement émis à la main, sans fiche de départ, ne lance pas d'action.
- `dotnet-react`, en pause.

## 8. Réalisation

### Étape 1 (2 janvier 2027) : modèle, validateur, moteur de référence, outillage

Le format est celui de la section 4, décrit dans [`metamodele.md`](metamodele.md) (« Actions en phrases »). Le comportement à reproduire est dans [`execution.md`](execution.md) (« Actions »).

Ce qui a été précisé en réalisant :

- **Le consentement d'un autre module** (A3) s'écrit `exports.blockingEvents`, une liste d'événements exportés. L'abonnement dit `blocking: true`.
- **La fiche de départ changée pendant sa propre transition** l'est dans cette transition : une seule version, un seul événement. Elle ne peut alors ni avancer de nouveau, ni disparaître ; le validateur le dit.
- **Le message d'un refus** ne cite jamais une valeur : « cette valeur est déjà utilisée », sans la donner.
- **Une valeur vide** (A13) ne correspond à rien, même sous une négation.
- **Un scénario qui émet un événement** lançant une action doit nommer la fiche (`on`). Ceux des exemples ne le font pas ; ils seront complétés à l'étape 5, avec le retrait des réactions codées.

Essais, sur des copies des exemples : `suivi-achats` et `gestion-salles` avec leurs réactions codées remplacées par des phrases, tous leurs scénarios passants, avec l'acte et après coup.

Pas encore là : lignes reprises (`lines`) et « montrer avant d'enregistrer » (étape 3), lancement par un bouton (étape 3), écrans du studio (étape 4). D'ici là, une action s'écrit par les opérations typées, donc par l'assistant.

### Étape 2 (2 janvier 2027) : `spring-react`

L'application fabriquée joue les mêmes actions. Détail technique : [`cibles/spring-react.md`](cibles/spring-react.md), « Actions métier ».

Ce qui a été précisé en réalisant :

- **Le conflit se rejoue sur l'acte entier** (A9) : cinq essais au plus, puis « ces données changent en ce moment même : réessayez ». Cela vaut aussi pour deux modifications de la même fiche sans action, où la seconde écrasait la première en silence.
- **Un échec se rejoue à la demande de l'exploitant**, par `exploitation/rejouer.sh`, jamais tout seul. Il porte sur une réaction à un événement ; un minuteur en échec attend son passage suivant.

Preuves :

| Essai | Résultat |
|---|---|
| Vecteurs partagés | 20 sur 20 |
| Mêmes gestes joués par les deux moteurs, réponses et données comparées | 17 cas sur 17 |
| Deux approbations en même temps sur la même ligne budgétaire | 12 essais, jamais de dépassement |
| `suivi-achats`, budget en phrases avec l'acte, puis après coup | conforme, 46 scénarios sur 46 dans les deux cas |
| `gestion-salles`, réaction en phrases | conforme, 23 scénarios sur 23 |

Les deux applications sont fabriquées depuis des copies : les exemples du dépôt changent à l'étape 5, qui les fera aussi fabriquer par l'intégration continue.
