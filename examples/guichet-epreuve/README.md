# guichet-epreuve : projet d'épreuve du chantier 14 (fictif)

**Tout est fictif.** Ce projet invente une organisation à trois sites (Site Nord, Site Sud, Site Est), une Direction générale, trois directions et leurs services, et trente formulaires internes génériques. Aucun nom d'organisation, de lieu, de produit ou de personne réelle n'y figure ; les agents sont désignés par leur fonction (« Agent Nord 1 », « Chef sécurité Sud »), les numéros et adresses sont manifestement factices et les montants s'expriment en unités de compte fictives, sans lien avec une monnaie réelle. Seules exceptions, hors du projet : les cinq agents d'essai du module `rh-socle` du catalogue, chargés avec lui (voir « Où sont les données »). Le besoin réel qui l'a inspiré vit hors de ce dépôt public.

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

La demande de niveau d'accès (famille Accès) est **réservée au Site Nord**. En attendant la condition de rattachement d'un rôle à une structure (chantier 4, décision 12), elle s'exprime par un rôle de module dédié (`acces:demandeur-nord`, porté par le rôle applicatif `agent-site-nord`) et par une règle de validation sur le site de la fiche du demandeur. La condition `for` existe depuis le 9 décembre 2026 (`docs/conception-cloisonnement.md`, étapes 2 et 3) ; ce projet ne la reprend pas encore, pour que ses scénarios et ses mesures ne bougent pas : l'écriture par `for` est montrée par `examples/epreuve-cloisonnement`.

## Tailles visées

| Modules | Entités | Écrans | Workflows | Règles nommées | Rôles applicatifs | Rôles de module | Personas |
|---|---|---|---|---|---|---|---|
| 7 locaux + 2 du catalogue | 45 (30 formulaires, 12 lignes de tableau, 3 communes) | ≈ 69 (2 par formulaire, 9 communs) | 30 | ≈ 130 | 12 | 34 | 39 |

Tailles atteintes (8 décembre 2026) : 7 modules locaux, 45 entités (444 attributs, 103 relations), 42 énumérations, 69 écrans, 30 workflows (210 transitions, 35 étapes d'approbation), 148 règles nommées, 34 rôles de module composés en 12 rôles applicatifs, 60 modèles de notification, 39 personas, 116 demandes d'essai et 126 scénarios (dont 2 tenus à l'écart). Chaque formulaire a deux scénarios de circuit (`<formulaire>-circuit-complet` et `<formulaire>-refus-et-rejet`) : ensemble, les scénarios jouent chacune des 210 transitions. Le besoin fictif et sa traçabilité sont dans `requirements.json` (14 exigences, 5 hypothèses à confirmer).

## Où sont les données

- `trial.json` : horloge, personas, annuaire (structures et agents), fiches des agents et catalogue des trente formulaires. La hiérarchie a sa propre racine, la structure `DGE` « Direction générale », dirigée par l'agent `DG-1` « Directeur général ».
- `modules/<famille>/data/<formulaire>.json` (`kind: "sample"`) : les demandes d'essai de chaque formulaire, trois ou quatre par formulaire, dans des états variés et sur les trois sites. Elles ne sont pas recopiées dans `trial.json` (elles y seraient chargées deux fois).
- Les données d'essai du module `rh-socle` du catalogue (cinq agents nommés, structures `DG`, `ETU`, `LOG`) restent chargées, faute de moyen de les exclure, en attendant la décision 17 (nouvelle version de `rh-socle`) : elles apparaissent dans l'annuaire mais ne servent à aucun persona ni à aucune hiérarchie du guichet.

## Palliatifs et limites connues

- Aucun cloisonnement par site ni par structure : le chantier 4 l'a réalisé (`behaviors.dataScope`, `scope`), mais ce projet n'est volontairement pas converti, pour que ses 126 scénarios et les mesures du chantier 14 ne bougent pas (`docs/conception-cloisonnement.md`, notes de réalisation) ; le cloisonnement s'éprouve dans `examples/epreuve-cloisonnement`. Tout agent traitant d'une famille voit donc toutes les demandes transmises de sa famille ; un seul rôle applicatif « Agent traitant » regroupe les traitants des familles Moyens, Accès et Monétique (hypothèses H1 et H2 de `requirements.json`).
- La réservation de la demande de niveau d'accès au Site Nord passe par un rôle de module dédié et par le site de la fiche du demandeur (exigence E6), et non par la condition de rattachement `for` que le chantier 4 a réalisée (décision 12), pour la même raison ; `examples/epreuve-cloisonnement` porte un formulaire réservé au site Nord par `for`.
- Le chef qui valide un questionnaire de santé en lit les réponses (un approbateur lit chaque membre) ; seul le pilotage en est tenu à l'écart (hypothèse H3).
- Le catalogue est indicatif (hypothèse H5) : retirer un formulaire du catalogue (« Proposé au catalogue ») ne bloque pas la saisie de ses demandes depuis le menu de sa famille, le site réservé n'a d'effet que pour la demande de niveau d'accès, et la version du formulaire n'est pas reportée sur les demandes. Aucune demande n'est liée à son formulaire du catalogue.
- Le pilote est aussi agent, donc demandeur dans chaque famille : la condition `roles` du tableau des visiteurs (questionnaire visiteur) ne peut pas le distinguer, et la lecture de cette relation sur la demande d'un autre agent lui est refusée (403), comme le relèvent les quatre avertissements de `npm run maquettes`. Le vrai client donnera la même erreur. À trancher dans `src/` (niveau d'accès d'un membre servi par enregistrement, ou tableau vide sur un 403 de relation) ; le projet n'a pas à changer.
- Une demande d'impression exige son fichier pour être soumise, et un scénario ne sait pas déposer de fichier : son circuit se joue à partir des demandes d'essai déjà soumises ou validées. Pour la même raison, le registre des spécimens n'a pas de scénario et aucune demande d'essai ne porte de pièce justificative.
- Les énumérations `StatutDemande` (six modules) et `Site` (quatre modules) sont recopiées : le validateur d'un type d'élément (ici le workflow de `business-lifecycle`) ne lit que les énumérations du module qui le porte (`src/validateur.js`, `contexteElement`), si bien qu'un attribut d'état typé par une énumération importée ne serait pas vérifié. `tests/guichet-epreuve.test.js` vérifie que les copies restent identiques, comme les déclarations des membres communs.
- Le « Mes demandes » transversal, toutes familles confondues, n'est pas exprimable (une table porte sur une seule entité, chantier 22) : chaque formulaire a son onglet « Mes demandes ».

## Commandes

```sh
npm run valider -- examples/guichet-epreuve --catalogue examples/catalogue
node bin/resoudre.js examples/guichet-epreuve --catalogue examples/catalogue
npm run scenarios -- examples/guichet-epreuve --catalogue examples/catalogue
npm run studio -- examples/guichet-epreuve --catalogue examples/catalogue
node --test tests/guichet-epreuve.test.js
```
