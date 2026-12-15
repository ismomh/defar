# Arbitrage de la revue du registre — synthèse de Claude Code

Date : 15 décembre 2026. Examine [la revue de ChatGPT](revue-chatgpt-registre.md) au regard du [registre](registre.md), des conceptions, du code et des 20 principes de la [charte](../../ARCHITECTURE-PRINCIPLES.md).
**Statut : adoptée par Ismaël le 15 décembre 2026 (16 h 07 UTC), option « Adopter tel que recommandé » : DA-01 à DA-14 validées avec ces amendements, DA-12 sur la cible des connecteurs, question 3 en (a), confirmations de la section 4.** Aucun principe n'est modifié.

## 1. Conclusion

La revue est **compatible avec la charte et avec l'existant**. Elle ne rouvre aucune décision validée et ne contredit aucun principe. Elle précise surtout **ce qu'il faut décider maintenant** (frontières, invariants, critères de preuve) et **ce qui reste à réaliser plus tard** (dans les lots déjà prévus). Je recommande de l'adopter, avec les nuances de la section 3.

Elle relève aussi **deux inexactitudes du registre**, que les sources confirment (section 4, lignes 2, 3 et 6). Elle soulève enfin **un vrai point de sécurité** que le registre n'avait pas vu : l'outil `accepter` du serveur MCP lancé à part (section 4, ligne 1).

Restent **quatre points** qui demandent une décision d'Ismaël (section 5).

## 2. Distinction appliquée

Pour chaque DA, j'ai séparé quatre choses :

- **décider maintenant** : une règle, une frontière ou un invariant, sans code ;
- **préparer le contrat** : écrire la règle dans la spécification au moment du lot ;
- **réaliser** : dans le lot déjà prévu par la feuille de route ;
- **qualifier** : les preuves que la revue énumère, qui deviennent les critères d'acceptation du lot.

## 3. DA-01 à DA-14

| DA | Avis de la revue | Mon avis | Décider maintenant | Réaliser |
|---|---|---|---|---|
| 01 Identité | retenir, préciser | **Retenir l'amendement.** Le code le permet déjà : l'audience OIDC vaut le `name` par défaut, mais l'exploitant peut la fixer par instance (`DEFAR_OIDC_AUDIENCES`, `ReglagesOidc.java`). | Le `name` est l'identifiant logique immuable. Son espace d'unicité est l'installation de gouvernance. Une copie qui devient une nouvelle application change de `name` ; un clone de développement ne change pas. Le libellé reste libre. On distingue identifiant, révision, instance et environnement. Pas d'UUID. | L3 : contrôle d'immuabilité contre la version précédente (un validateur statique seul ne le prouve pas). |
| 02 Renommages | retenir (a) | **Retenir.** Aucune contradiction. Point dur à noter : la divergence de branches Git, que `renames.json` ne résout pas seul. | (a) `renames.json` versionné. Il trace seulement les changements publiés. Une seule source de vérité après une lecture transitoire de l'ancienne trace. Jamais de renommage deviné. | L3, avant la première mise à jour en service. |
| 03 Bon ↔ artefact | retenir (a), exigences | **Retenir.** La remarque sur la dépendance circulaire est juste : le digest d'une image ne peut pas être dans cette image. | Les champs sont facultatifs en lecture et obligatoires pour une livraison de production, selon un profil. Pas de `SNAPSHOT` en production. Le bon final ou l'attestation est **détaché** de l'artefact. | L4. |
| 04 Dimensions | amender la cible | **Retenir l'amendement, sans rien changer au pilote.** C'est compatible avec le noyau : il ne connaît ni site ni pays (`{ level }` est générique), les droits des rôles s'additionnent, et la portée de chaque rôle se compose avec son filtre par un « et ». | Le site comme niveau de l'arbre vaut **pour le pilote**, pas comme invariant de defar. Règle cible : intersection des contraintes d'un rôle, union des seules autorisations accordées, refus par défaut. Pas d'ABAC ni de schéma nouveau. | Conception dédiée seulement sur un cas réel multi-sites ou multi-rattachements (L2, pilote). |
| 05 Journal probant | retenir (a) | **Retenir.** C'est le même mécanisme que le lot de reprise (preuve écrite dans la transaction, refus journalisés à part) : à mutualiser. | Niveau de preuve à écrire noir sur blanc : ajout seul au niveau applicatif, sans inviolabilité face à un administrateur de la base. Pas de dispositif lourd par défaut. | L4, opérations critiques du pilote ; conservation au chantier 23. |
| 06 Studio Web | retenir (a), stratégie | **Retenir.** La revue a raison : le verrou actuel (`src/ecriture.js`) n'est pas un verrou distribué. En revanche, un ancien écrivain ne continue pas après la perte du verrou : chaque pas vérifie le jeton (`verrou-perdu`). | (a) est une stratégie de migration, pas l'obligation de garder la pile. Le serveur local n'est jamais exposé tel quel sur le réseau. Au départ, un seul écrivain par projet. Pas d'édition simultanée en temps réel promise. Le studio indisponible n'arrête aucune application livrée. | Conception en L7, après L4. |
| 07 CI en pause | déjà appliquée | **Rien à refaire.** Un seul ajout : une ligne de statut « non qualifiée, vulnérabilité connue NU1903 » dans `docs/cibles/seconde-cible.md`. | Néant. | Ajout documentaire, L0. |
| 08 Contrats publics | retenir | **Retenir.** | Les invariants listés (version, compatibilité, identités du fournisseur et du consommateur, erreurs stables, idempotence, corrélation). Aucun accès direct à la base d'une autre application. | L9. |
| 09 Observabilité | socle minimal dès L4 | **Retenir.** C'est un peu plus large que le registre (corrélation, journaux structurés), mais c'est raisonnable et ça n'impose aucun outil. | Le socle minimal de L4 et l'interdiction de journaliser secrets, jetons ou données métier brutes. | L4, puis le chantier 12. |
| 10 Politique IA | préalable | **Retenir.** C'est déjà avancé au L2 dans la feuille de route ; la revue en fait un **préalable bloquant** à tout usage réel. | Aucune donnée de production ni aucun secret dans l'assistant par défaut. Politique écrite **avant le temps 2 du pilote**. | L2 (politique), L11 (le reste). |
| 11 Événements | retenir sous réserve | **Retenir la réserve.** Ce que le code montre : `defar_evenement` est écrit dans la transaction de l'action (boîte d'envoi). Chaque événement est livré dans sa propre transaction, et une réaction qui échoue est consignée dans `defar_echec` **sans nouvel essai**. Seuls les appels sortants ont des tentatives bornées avec délai. | N'écrire « au moins une fois » qu'après des tests de panne. D'ici là, décrire la garantie telle que le code la donne. | L0 : écrire la garantie réelle. L4 : tests de panne. |
| 12 Fournisseurs IA | amender | **Point à trancher.** La revue dit que l'offre de cinq connecteurs a été « validée dans nos échanges ». Je ne trouve cette validation ni dans le dépôt ni dans le registre. | Voir la section 5, question 2. | L11 si c'est retenu, livré par étapes. |
| 13 Délégation | retenir | **Retenir**, avec les corrections de la section 4. Règle pour l'avenir : une conception retenue par délégation n'est réalisée qu'après relecture, sauf urgence notée. | La règle. | Néant. |
| 14 Assurance | amender le périmètre | **Retenir.** Viser une opération sensible, pas seulement une transition, ne coûte rien tant qu'on ne conçoit rien. | Point d'extension conceptuel seulement : exigence abstraite, vérifiée côté serveur avec l'IAM, jamais un code saisi dans l'application, jamais assimilée à une signature. | Sur besoin représentatif. |

## 4. Décisions prises par délégation (section 3.2 du registre)

1. **Édition directe.** Je propose de la confirmer. Les points douteux de la section 20 restent à éprouver au pilote. **Point de sécurité nouveau :** le serveur MCP lancé à part (`npm run assistant`) sert `accepter` par défaut. C'est alors l'IA du client qui l'appelle « sur décision de l'analyste » (`docs/assistant.md`, l. 146), sans preuve que c'est l'analyste qui a décidé. Le studio, lui, ne donne jamais `accepter` à ses moteurs. Voir la section 5, question 3.
2. **`includeDescendants: false`.** La revue a raison. La **décision 8** (la clé `includeDescendants`) est **validée** depuis le 9 décembre (`conception-cloisonnement.md`, l. 3). Seule la **valeur par défaut**, un écart de réalisation, reste « à confirmer par Ismaël » (remarque 6, l. 368). Il faut corriger la ligne du registre et vous demander de confirmer ce défaut.
3. **Antennes sous leur site.** Cette ligne est **mal classée**. La décision 3 a été validée le 9 décembre avec les quatorze autres ; elle porte une **réserve**, la confrontation à l'organigramme réel. Elle passe en 3.1 avec cette réserve. Il n'y a rien à trancher.
4. **Documents, 21 décisions.** Je propose de les confirmer en bloc, sans les rouvrir. Les garde-fous de la revue sont déjà tenus ou prévus :
   - JSON canonique et ressources opaques à emplacements fermés, avec empreinte ;
   - historique reconstitué marqué `source: "reconstitue"` ;
   - aucune approbation du rendu par l'IA (`reserve-a-l-analyste`) ;
   - comparaison canonique entre les deux moteurs ;
   - gabarits versionnés au chantier 8.

   Deux précisions sont à écrire. La numérotation « sans numéro perdu » laisse un trou après une suppression (déjà dit, `conception-documents.md`, l. 123) et un saut après une reprise. Et un PDF figé n'est pas une protection cryptographique.
5. **Spécimen (décision 8 amendée).** Je propose de le confirmer comme **reproduction visuelle seulement**, jamais comme signature ni comme preuve de consentement. Réserve avant tout usage réel : une partie à implémenter qui lit l'enregistrement est une frontière de confiance à traiter.
6. **Reprise de données.** Elle est déjà validée. Il ne reste qu'à corriger la duplication : la ligne 3.2 renvoie vers 3.1.

## 5. Ce qui demande une décision d'Ismaël

1. **Adopter cette synthèse** : DA-01 à DA-14 comme en section 3, puis passer les fiches de « proposée » à « validée » avec ces amendements.
2. **DA-12, fournisseurs d'IA.** Deux cibles possibles :
   - celle du registre : l'interface remplaçable, plus un adaptateur ajouté sur besoin ;
   - celle de la revue : une offre de connecteurs prêts à configurer (OpenRouter, Anthropic, OpenAI, Gemini, API compatible OpenAI), livrée par étapes, avec catalogue et budgets en L11.

   Les deux respectent P-06. La seconde engage davantage. Je recommande la seconde **comme cible**, livrée connecteur par connecteur, chacun qualifié sur le corpus des opérations typées. Mais elle doit venir de vous.
3. **`accepter` du serveur MCP lancé à part.** Trois options :
   - (a) ne servir `accepter` que sur demande explicite (`--avec-decision`), `--sans-decision` devenant le défaut ;
   - (b) garder le défaut actuel et le documenter ;
   - (c) retirer `accepter` du serveur MCP.

   Je recommande (a). Le changement est petit et réversible, et il garde « l'IA propose, l'humain décide » (P-05) sans casser l'usage voulu.
4. **Confirmations des lignes 3.2** : le défaut `includeDescendants: false` (ligne 2), les documents (ligne 4), le spécimen (ligne 5) et l'édition directe (ligne 1).

## 6. Mises à jour préparées

Elles sont toutes faites dans cette branche **sans changer aucun statut** :

- `registre.md` : renvoi vers ce document, et corrections des lignes 2, 3 et 6 de la section 3.2, notées « proposé, à confirmer ».
- `feuille-de-route.md` : en L0, garantie réelle des événements et statut de `dotnet-react` ; en L2, politique IA préalable au temps 2 ; en L3, contrôle d'immuabilité du `name` ; en L4, profil de livraison de production, socle d'observabilité et tests de panne des événements.

À faire **après** votre validation seulement :

- passer les statuts à « validée » dans le registre ;
- écrire les précisions de la section 4 dans les conceptions ;
- traiter la question 3 dans le code, si vous choisissez (a).
