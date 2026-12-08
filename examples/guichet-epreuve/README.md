# guichet-epreuve : projet d'épreuve du chantier 14 (fictif)

**Tout est fictif.** Ce projet invente une organisation à trois sites (Site Nord, Site Sud, Site Est), une Direction générale, trois directions et leurs services, et trente formulaires internes génériques. Aucun nom d'organisation, de lieu, de produit ou de personne réelle n'y figure ; les agents sont désignés par leur fonction (« Agent Nord 1 », « Chef sécurité Sud »), les numéros et adresses sont manifestement factices. Le besoin réel qui l'a inspiré vit hors de ce dépôt public.

## À quoi il sert

- **Banc d'essai du chantier 14** (« un studio à l'échelle d'une vraie application ») : mesurer, vue par vue, ce que deviennent le studio et l'assistant sur un modèle de la taille d'une application réelle (débordements, lisibilité, temps d'affichage, nombre d'actions pour atteindre un élément, coût d'un tour de l'assistant), avant d'en concevoir l'évolution. Décision 16 de [`docs/analyse-pilote-formulaires.md`](../../docs/analyse-pilote-formulaires.md), section 6.
- **Banc d'essai du chantier 10 ensuite** (rang de charge) : le même modèle, avec un jeu d'essai grossi, sert à éprouver une cible sous charge.
- Il n'est pas le pilote : le pilote du guichet vit dans un dépôt privé et ne compte que trois formulaires.

## Ce qu'il modélise

Un guichet de formulaires en **option A** : une entité par formulaire, avec les mêmes membres communs partout (demandeur, statut, dates, pièce, motif du refus, agent traitant, observations), pour préparer l'interface d'entités du chantier 22 sans migration. Chaque demande est saisie par un agent, validée par son chef (règle `rh-socle:managerOf`), parfois visée ensuite (sécurité, budget, contrôle), puis prise en charge et traitée par la structure destinataire.

| Module | Contenu |
|---|---|
| `guichet` | catalogue `Formulaire` (liste de référence : famille, site réservé, structure destinataire, version), `FicheAgent` (fonction, poste, embauche, prise de service, site), `Specimen` (spécimen de signature réservé à son titulaire et au registre) |
| `personnel`, `sante`, `finances`, `acces`, `moyens`, `monetique` | un module par famille : 5, 4, 6, 5, 6 et 4 formulaires |
| `rh-socle`, `business-lifecycle` (catalogue) | agents, structures et hiérarchie ; workflows et circuits d'approbation |

La demande de niveau d'accès (famille Accès) est **réservée au Site Nord**. En attendant la condition de rattachement d'un rôle à une structure (chantier 4, décision 12), elle s'exprime par un rôle de module dédié (`acces:demandeur-nord`, porté par le rôle applicatif `agent-site-nord`) et par une règle de validation sur le site de la fiche du demandeur.

## Tailles visées

| Modules | Entités | Écrans | Workflows | Règles nommées | Rôles applicatifs | Rôles de module | Personas |
|---|---|---|---|---|---|---|---|
| 7 locaux + 2 du catalogue | 45 (30 formulaires, 12 lignes de tableau, 3 communes) | ≈ 69 (2 par formulaire, 9 communs) | 30 | ≈ 130 | 12 | 34 | 39 |

## Commandes

```sh
npm run valider -- examples/guichet-epreuve --catalogue examples/catalogue
node bin/resoudre.js examples/guichet-epreuve --catalogue examples/catalogue
npm run studio -- examples/guichet-epreuve --catalogue examples/catalogue
```
