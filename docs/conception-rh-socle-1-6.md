# `rh-socle` 1.6.0 : données du personnel et reprise de l'annuaire

> **Statut :** réalisée le 22 décembre 2026, sur la feuille de route validée par Ismaël le même jour (mandat de mener les lots sans attendre chaque question). Le besoin est la décision 17 de [`analyse-pilote-formulaires.md`](analyse-pilote-formulaires.md), validée le 8 décembre 2026 ; les choix de détail ci-dessous sont retenus par délégation (DA-19, [registre](decisions/registre.md)).
> **Périmètre :** le module `examples/catalogue/rh-socle` et le projet d'épreuve `examples/epreuve-reprise`. Ni le métamodèle ni le contrat d'API ne changent ; deux défauts de la reprise sont corrigés au passage (section 3). Données fictives seulement.

## 1. Ce qui est ajouté

| Ajout | Détail |
|---|---|
| `Agent.fonction`, `Agent.poste` | textes de 150 caractères au plus |
| `Agent.dateEmbauche`, `Agent.datePriseService` | dates ; la prise de service (dans le poste actuel) ne précède pas l'embauche |
| `Agent` et `Structure` exportés en `write` | un module dépendant peut déclarer une reprise de l'organigramme et des fiches ; aucun droit n'est accordé à personne |
| Règle `rh-socle:myStructure` | filtre : la structure que désigne le champ est exactement celle de l'utilisateur connecté |
| Écrans `agent-fiche` et `structure-fiche` | l'administrateur RH crée, modifie et supprime ; le lecteur RH consulte |

Le niveau « site » de `Structure`, que la décision 17 demandait aussi, existe depuis la 1.5.0.

## 2. Choix retenus

1. **Les quatre champs sont facultatifs.** Une version mineure ne doit rendre invalide aucune fiche existante. Une application qui a besoin de la fonction ou d'une date l'exige chez elle, à la soumission de son formulaire (`requires`).
   - Écarté : les rendre obligatoires, comme dans `FicheAgent` de `guichet-epreuve`. Les projets en `^1.4` ne pourraient plus charger leurs agents.
2. **Fonction et poste sont des textes libres, sans nomenclature.** Aucune liste officielle n'est connue ; un projet qui en a une la tient chez lui.
3. **Le lecteur RH ne voit ni l'adresse, ni les deux dates.** Il lit la fonction et le poste. Les champs correspondants de la fiche portent `roles` : le client affiche sinon un champ vide pour un attribut que la personne ne peut pas lire. L'administrateur RH lit et écrit tout.
4. **`myStructure` compare à la structure exacte**, comme `sameStructureAs` : ni les structures filles, ni la parente. Pour couvrir les structures filles, un rôle porte une portée `descendants`. La règle sert quand une entité désigne une seconde structure, que le cloisonnement (un seul axe) ne suit pas : la structure destinataire d'une demande, par exemple.
5. **Les fiches vivent dans les fonctionnalités `consulter-agents` et `structures`**, et non dans `agent-carriere`, que les projets masquent souvent. `agent-carriere` reste un point d'extension `hide` ; son texte d'attente est remplacé par les quatre champs.

## 3. Reprendre l'annuaire : l'ordre à suivre

Une structure cite son responsable, et un agent cite sa structure. L'annuaire entre donc en trois passages, éprouvés par `epreuve-reprise` :

1. l'organigramme, colonne « Responsable » présente mais vide ;
2. les fiches des agents ;
3. l'organigramme de nouveau, colonne « Responsable » remplie.

**Le troisième passage est la même reprise que le premier**, déclarée avec `"onExisting": "update"`. Une reprise ne corrige que les enregistrements qu'elle a elle-même créés : une reprise « responsables » distincte serait refusée ligne par ligne (`existe`). Pour la même raison, une structure ou un agent saisi à la main, ou chargé comme donnée de référence, ne se corrige pas par un fichier.

Le droit de reprendre vient des deux modules à la fois : la rubrique `imports` d'un rôle du module local, et l'écriture d'`Agent` ou de `Structure` par `rh-socle:administrateur`. L'un sans l'autre est refusé (`403`).

Éprouver ce parcours sur les deux moteurs a montré deux défauts de la reprise, corrigés avec cette version :

- la référence annonçait une boucle (`cycle`) pour une ligne dont la ligne parente était refusée pour une autre raison ; elle annonce désormais une référence introuvable (`reference`), comme `spring-react`. Seules les lignes d'une vraie boucle sont en `cycle` ;
- `spring-react` s'arrêtait à la première référence introuvable d'une ligne ; il les signale désormais toutes, comme la référence.

## 4. Effets sur les applications existantes

- Les projets en `^1.4` et `^1.5` restent valides et reçoivent la 1.6.0 à leur prochaine fabrication. Leur modèle résolu ne change que par une liste fermée d'ajouts (`tests/validateur-organisation.test.js`, `DIFFERENCES`).
- Une base en service reçoit quatre colonnes facultatives, sans décision à prendre.
- `guichet-epreuve` garde son entité `FicheAgent` : il ne change pas, pour que ses mesures restent comparables. Le projet du pilote, lui, n'a plus besoin de cette entité.
- **`dotnet-react`, en pause, n'a pas d'implémentation de `myStructure`.** À sa reprise, elle est à écrire avant toute fabrication ([`cibles/seconde-cible.md`](cibles/seconde-cible.md)).

## 5. Preuves

- Scénarios de `epreuve-reprise` joués par la référence et `spring-react` : reprise de l'annuaire en trois passages, second passage sans changement, contrôles de `rh-socle` appliqués à la reprise, tenue à la main, reprise réservée à son rôle, catégories de ma structure.
- `tests/execution-reprise.test.js` : valeurs écrites, droit venu des deux modules, champs cachés au lecteur RH.
- `tests/validateur-reprises.test.js` : `reprise-entite-en-lecture` si `rh-socle` repassait en lecture.
