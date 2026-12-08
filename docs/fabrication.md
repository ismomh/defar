# Chaîne de fabrication

La chaîne mène un projet du modèle à l'application vérifiée, puis écrit le **bon de livraison**. C'est un programme ordinaire : aucune IA n'y décide de rien. Personne ne relit le code produit ; on relit le modèle, les scénarios et le bon. Le principe est posé dans [`orientation.md`](orientation.md) ; ce document décrit ce qui est construit.

```
npm run fabriquer -- <projet> [--catalogue <dossier>] [--cible reference|spring-react|dotnet-react]
                              [--sortie <dossier>] [--jusqu-a <rang>] [--json]
```

La commande rend `1` quand le verdict est « non conforme », `0` sinon. Avec `--sortie`, l'application est assemblée dans `<sortie>/application` et le bon est écrit dans `<sortie>/bon-de-livraison.json` et `<sortie>/bon-de-livraison.md`.

## Les rangs de vérification

Chaque rang est un contrôle. Un rang qui échoue se lit sur le bon ; un rang qui n'a pas été exécuté compte comme **non vérifié**, et le bon le dit.

| Rang | Contrôle | Ce qu'il établit |
|---|---|---|
| 0 | Modèle valide | Les schémas et le validateur global n'ont aucune erreur. Les avertissements deviennent des réserves. |
| 1 | Scénarios sur l'exécution de référence | Le modèle dit bien ce que l'analyste attend : tous les scénarios passent sur le moteur de référence. Une partie à implémenter sans implémentation de référence est un échec. |
| 2 | Assemblage, construction, démarrage | La cible produit une application qui démarre en mode essai. |
| 3 | Scénarios rejoués par l'API | Les mêmes scénarios, en boîte noire, sur l'application réelle. |
| 4 | Contrôles dérivés du modèle | Ce que le modèle implique sans qu'un analyste l'écrive (voir plus bas). |
| 5 | Parties à implémenter | Chaque partie est présente, et vérifiée par des scénarios dont au moins un tenu à l'écart. |

Les rangs 0, 1 et 2 arrêtent la chaîne quand ils échouent : sans modèle valide, sans attendu clair ou sans application, la suite n'a pas de sens. Une fois l'application démarrée, les rangs 3, 4 et 5 sont tous joués, pour que le bon dise tout ce qui ne va pas en une seule passe.

Le rang 6 d'`orientation.md` (parcours de l'interface dans un navigateur) n'appartient pas à la chaîne d'une application : l'interface est générique, elle se vérifie une fois pour toutes par ses propres tests (`clients/web`). Le bon le rappelle dans « Hors du champ ».

## Contrôles dérivés du modèle

`src/fabrication/controles.js` déduit du seul modèle résolu des vérifications en boîte noire, jouées par l'API en mode essai avec les personas du jeu d'essai. Elles ne remplacent pas les scénarios : elles ratissent ce que personne n'écrit à la main, refus compris.

| Famille | Ce qui est vérifié |
|---|---|
| `anonyme` | Rien n'est servi sans authentification (`401`), sauf `/api/meta/public`. |
| `droits` | Pour chaque persona et chaque entité : présence dans les métadonnées, liste servie ou refusée (`403`), chaque attribut présent ou absent et annoncé en lecture ou en écriture, attribut de niveau `none` jamais servi, valeurs par défaut et création accordées ou refusées. |
| `cloisonnement` | Ce qu'une liste ne montre pas à un persona lui est refusé en accès direct : lecture, modification, transition, suppression (`404`, ou `403` sans aucun droit sur l'entité). |
| `transitions` | Les transitions annoncées partent de l'état courant ; celles qui ne sont pas annoncées sont refusées (`403` ou `409`), avec le motif annoncé dans `_allowed.unavailable` ; une transition réservée au système (`system: true`) n'y est jamais annoncée et se refuse à tous, `409` hors de son état de départ, `403` sinon ; l'état ne se change pas sans transition. |
| `validation` | Chaque contrainte d'attribut prise seule (longueur, bornes, formats, énumération) est refusée avec le bon code ; une création vide réclame tous les membres obligatoires. |
| `agregats` | Pour chaque composant agrégé et chaque persona : présent ou retiré dans `/api/meta/app` selon la règle « lisible partout » recalculée du modèle (et `roles`) ; servi, il se calcule (`GET …/aggregate`) ; avec `count`, la somme des comptes est le `total` de la liste de même filtre ; sans aucun accès à une entité, son agrégat est refusé (`403`). |
| `calendriers` | Pour chaque composant `calendar` et chaque persona : présent ou retiré dans `/api/meta/app` selon la règle recalculée du modèle (rôle sur l'entité, premier membre de `from` et de `to` lisible par tous ses rôles, `lane` lisible) ; servi, la liste de la période de sa vue autour du jour de l'horloge (`requeteCalendrier` de `src/calendrier.js`) répond, et retient exactement les enregistrements de la règle `filter` seule qui touchent la période (jours calculés par `joursDElement`, dans le fuseau de l'application), triés par début. C'est la vérification en base de la traduction des bornes d'instant sans décalage. |
| `assistants` | Pour chaque écran `wizard` et chaque persona : écran hors de ses fonctionnalités, `POST /api/screens/…/validate` refusé (`403`) ; sinon (droit de création), étapes `0` et `N + 1` refusées (`400`) ; corps vide, chaque étape `n` ne rend que des erreurs d'étape `≤ n` (`step: null` seulement à la dernière), toutes parmi celles de la validation à blanc de la création ; à la dernière étape, exactement celles-ci ; pour chaque étape `k ≥ 2`, une valeur mal formée (`"?"`) d'un membre que `k` lie pour la première fois (nombre, date, heure ou composition, modifiable par le persona) n'est pas jugée à l'étape `k − 1` et l'est à l'étape `k`. |
| `reference` | L'application répond comme l'exécution de référence sur le même modèle et le même jeu d'essai : métadonnées (telles quelles, ordre compris), liste de chaque entité pour chaque persona (mêmes enregistrements, mêmes valeurs, mêmes actions permises), agrégats servis à chaque persona (mêmes colonnes, mêmes rangées dans le même ordre), tâches. |

Les six premières familles n'utilisent pas le moteur de référence : l'attendu est recalculé du modèle par des règles simples, écrites une seconde fois. Un écart est soit un défaut de la cible, soit un défaut de ces règles ; il mérite d'être regardé dans les deux cas. La famille `reference` fait le contraire, et ne se joue que sur une vraie cible : elle prend l'exécution de référence comme oracle. Elle seule voit, par exemple, un filtre de rôle oublié partout (la liste et l'accès direct restent cohérents entre eux, mais montrent trop). Les identifiants techniques ne sont pas comparés : deux applications n'attribuent pas les mêmes.

Ces contrôles sont eux-mêmes vérifiés par mutation (`tests/fabrication.test.js`) : on fait exécuter au moteur un modèle altéré (un droit de création en trop, un attribut ouvert, une transition élargie, une contrainte oubliée…) et les contrôles du vrai modèle doivent relever la faute.

Sur l'exemple `gestion-salles` : 496 contrôles pour 5 personas et 5 entités.

## Bon de livraison

Format `defar-bon/1`. Le fichier JSON fait foi ; le Markdown en est la forme lisible, avec un cadre de signatures.

```json
{
  "format": "defar-bon/1",
  "date": "2026-12-04T17:10:00.000Z",
  "fabrique": { "nom": "defar", "version": "0.1.0" },
  "application": { "name": "gestion-salles", "label": "Gestion des salles", "version": "0.1.0" },
  "modele": { "format": "defar-modele/1", "empreinte": "<sha256 du modèle résolu>", "entites": 5, "ecrans": 8, "regles": 9, "workflows": 1, "scenarios": 20, "partiesAImplementer": 5 },
  "cible": { "nom": "reference", "description": "…" },
  "rangs": [
    { "rang": 0, "titre": "Modèle valide", "statut": "réussi", "resume": "aucune erreur, 0 avertissement(s)", "duree": 85 }
  ],
  "ilots": [
    {
      "element": "reservations:rules.pasDeChevauchement", "usage": "validation", "description": "…",
      "fichiers": [{ "fichier": "modules/reservations/implementations/reference/rules.pasDeChevauchement.js", "empreinte": "<sha256>" }],
      "provenance": { "auteur": "agent de code", "date": "…", "essais": 1, "empreinte": "<sha256>", "relecture": null },
      "scenarios": [{ "id": "reservations:double-reservation-refusee", "ok": true }],
      "scenariosEcartes": [{ "id": "reservations:creneaux-qui-se-suivent", "ok": true }],
      "verdict": "vérifiée"
    }
  ],
  "exigences": [
    {
      "id": "E5", "texte": "Le solde de congé annuel de l'agent ne peut pas devenir négatif.",
      "elements": ["conges:rules.soldeSuffisant", "conges:entities.SoldeConge"],
      "scenarios": [{ "id": "conges:solde-insuffisant", "ok": true }, { "id": "conges:tenir-les-soldes", "ok": true }],
      "verdict": "couverte"
    }
  ],
  "hypotheses": [
    {
      "id": "H6", "texte": "La DRH peut refuser une demande à toute étape.", "origine": "assistant", "statut": "à confirmer",
      "exigences": ["E6"], "scenarios": [{ "id": "conges:refus-motive", "ok": true }]
    }
  ],
  "reserves": ["…"],
  "horsChamp": ["…"],
  "verdict": "conforme avec réserves"
}
```

- `statut` d'un rang : `réussi`, `échoué` ou `non exécuté`. Un rang échoué porte `echecs` (une ligne par échec) ; le rang 4 porte le décompte par famille dans `details.familles`.
- `verdict` d'une partie à implémenter : `vérifiée`, `fournie par la plateforme`, `sans scénario tenu à l'écart`, `sans scénario`, `échouée`, `absente`.
- `exigences` et `hypotheses` n'existent que pour un projet qui décrit son besoin (`requirements.json`, voir [`metamodele.md`](metamodele.md)). `verdict` d'une exigence : `couverte` (au moins un scénario qui la vérifie réussit sur la cible, aucun n'échoue), `en échec`, `non couverte`. Un seul scénario rouge suffit à mettre l'exigence `en échec`, même à côté de scénarios verts. Ce calcul (`couvertureExigence`, `src/tracabilite.js`) est aussi celui de la page « Besoin » du studio. Le résultat d'un scénario est celui du rang 3 ; si l'application n'a pas joué les scénarios, celui du rang 1, et `tracabilite.rang` vaut alors 1 (3 sinon), ce que le Markdown et les réserves disent ; `ok: null` s'il n'a pas été joué. `statut` d'une hypothèse : `à confirmer`, `confirmée` ou `rejetée` (avec `motif` s'il a été donné) ; `origine` : `assistant` ou `analyste`. Une hypothèse à confirmer est une réserve ; une hypothèse rejetée n'en est une que si elle reste reliée au modèle ou à des scénarios (`realizedBy`, `verifiedBy`).
- `verdict` du bon : **non conforme** (un rang a échoué), **incomplet** (des rangs n'ont pas été exécutés), **conforme avec réserves**, **conforme**.

Les **réserves** sont ce qui n'empêche pas de livrer mais doit être su de qui signe : avertissements du validateur, fonctionnalité sans scénario, exigence du besoin qu'aucun scénario vert ne vérifie ou dont un scénario échoue, hypothèse du cadrage non confirmée (avec le scénario qui la tient, ou « aucun scénario ne la tient »), partie à implémenter sans scénario (ou sans scénario tenu à l'écart), implémentation modifiée depuis ce que dit sa provenance, cible « reference » (aucune application de production n'a été fabriquée). Un module du catalogue se vérifie à sa publication, par ses propres scénarios : le bon le rappelle en une ligne par module, sans le revérifier.

Le Markdown présente le besoin en deux sections, avant les réserves : « Exigences du besoin » (chaque exigence, les éléments qui la réalisent, ses scénarios ✔/✘, « couverte par N scénario(s) vert(s) » ou « non couverte ») et « Hypothèses à confirmer » (chaque hypothèse, qui l'a prise, les exigences qu'elle précise, son statut et le scénario qui la tient). Des scénarios verts ne prouvent que ce qu'ils testent : la section des exigences dit ce que le besoin demandait et si un scénario le montre, phrase par phrase.

« Hors du champ » liste ce que la chaîne ne vérifie pas du tout (performances, infrastructure, envoi réel des courriels, reprise de données…). Cette liste est fixe et figure sur chaque bon : un contrôle absent ne doit jamais passer pour un contrôle réussi.

## Cibles

Une cible sait assembler l'application d'un projet, la construire et la démarrer en mode essai. La chaîne n'en connaît que ce contrat (`src/fabrication/cibles.js`) :

```js
export default {
  nom: 'spring-react',
  description: '…',
  ilots: { dossier: 'spring-react', extensions: ['java'] },   // <module>/implementations/<dossier>/
  contratIlot(usage) { /* texte remis à qui écrit une partie à implémenter de cet usage */ },
  fichierIlot({ element, usage }) { /* nom du fichier attendu (facultatif) */ },
  ilotsIntegres: ['business-lifecycle:rules.awaitingDecision'], // parties fournies par le socle (facultatif)
  async verifierIlot({ fichier, element, usage }) { return { ok, sortie }; }, // construire un îlot seul (facultatif)
  async assembler({ dossierProjet, catalogue, sortie, essai }) { return { dossier, migration }; }, // migration : facultatif
  async construire({ dossier }) { return { artefact }; },
  async demarrer({ dossier, dossierProjet, catalogue, port, essai }) { return { url, arreter }; },
};
```

- `reference` est fournie par la fabrique : c'est le moteur de référence servi en HTTP, sans rien à construire. Elle vérifie le modèle et son aperçu, pas une application de production.
- `assembler` peut rendre `migration: { fichier, aDecider }`, la migration de la base de production écrite pour cette version et ses décisions en attente (`-- À DÉCIDER :`, une ligne par décision ; `spring-react` les relève dans tout l'historique des migrations, préfixées par le fichier) : chacune devient une **réserve** du bon, car l'application livrée ne passera pas cette migration telle quelle. Règle commune aux cibles qui migrent une base : une migration qui porte encore une marque `-- À DÉCIDER :` (reconnue en forme Unicode NFC comme NFD, et avec tous les blancs Unicode de `\s` en JavaScript, espace insécable comprise : `/^\s*--\s*À\s+DÉCIDER\s*:/m` ; ce que la fabrication signale, l'application le refuse) n'est **jamais appliquée** ; l'application refuse de démarrer en nommant la migration et ses décisions, plutôt que de passer une migration sans effet (`spring-react` : callback Flyway `DecisionsEnAttente`, `docs/cibles/spring-react.md`, « Décider »).
- `verifierIlot` construit un fichier d'implémentation seul, vite (`spring-react` : `javac` contre le socle, quelques secondes) : c'est le premier contrôle de l'atelier, et la commande donnée à l'agent.
- Une cible se désigne par son nom (`cibles/<nom>/cible.js`) ou par le chemin de son module (`--cible ./ma-cible.mjs`, pour une cible en cours d'écriture ou la cible d'essai des tests).
- Les autres cibles vivent dans `cibles/<nom>/cible.js`. Ajouter une cible (une autre pile, une application mobile) ne change ni le métamodèle ni la chaîne : elle doit servir le [contrat d'API](contrat-api.md), mode essai compris, et passer les mêmes rangs.

## Implémenter : l'atelier des parties à implémenter

Une règle, une réaction ou une API que le modèle ne sait pas exprimer est décrite en langage naturel (`toImplement`) et s'écrit à la main, dans un fichier par partie. C'est le seul code propre à une application. L'atelier le fait écrire par un agent de code, sans le croire sur parole :

```
npm run implementer -- <projet> [--catalogue <dossier>] [--cible <nom>] [--element <référence>]…
                                --agent "<commande>" [--essais 2] [--delai 900] [--atelier <dossier>] [--json]
```

Les parties sont d'abord **ordonnées selon leurs dépendances** : une partie dont la description (ou les paramètres, le message) cite le nom d'une autre partie à écrire passe après elle (`joursPris`, « somme des jours ouvrés (joursOuvres) », après `joursOuvres`). Sans dépendance citée, l'ordre du modèle est gardé ; un cycle aussi.

Pour chaque partie sans implémentation sur la cible :

1. **Copie de travail.** Le projet et le catalogue sont copiés dans un atelier, **sans les scénarios tenus à l'écart** (`"holdout": true`) ni leur nom dans `requirements.json`. Une `CONSIGNE.md` y est écrite : la description de l'analyste, le contrat de la cible, l'entité ou l'événement concerné, les scénarios visibles qui couvrent la partie et les commandes pour vérifier son travail **sur la cible visée** : `npm run scenarios -- projet --cible <nom> [--seulement <id>]` (l'application est assemblée avec le fichier, construite, démarrée et jouée par son API) et, si la cible sait le faire, `--ilot <fichier>` pour construire le fichier seul. Pour une autre cible que `reference`, la consigne rappelle que le moteur de référence (sans `--cible`) n'exécute pas le fichier écrit.
2. **Agent.** La commande `--agent` est lancée dans l'atelier ; elle reçoit la consigne sur son entrée standard, et les variables `DEFAR_ELEMENT`, `DEFAR_FICHIER` (le fichier à écrire) et `DEFAR_CONSIGNE`. N'importe quel outil convient : le moteur est remplaçable.
3. **Contrôles de l'atelier.** Rien d'autre que le fichier demandé n'a changé (toute autre modification est annulée et fait rejeter l'essai) ; le fichier existe ; il se construit seul sur la cible (`verifierIlot`, quand la cible le fournit) ; les scénarios visibles passent sur la cible — ceux qui couvrent la partie, et tous ceux qui réussissaient avant. Un scénario qui échouait déjà pour une autre raison (une autre partie reste à écrire) n'est pas imputé à l'agent, et la consigne le lui dit. En cas d'échec, l'agent est relancé avec le compte rendu (sortie de la construction, scénarios en échec), dans la limite de `--essais`.
4. **Entrée dans le projet.** Le fichier est copié dans le vrai projet, et sa provenance consignée dans `provenance.json` à côté de lui : auteur, commande, date, nombre d'essais et **toutes les tentatives** (tour, essai, date, issue, motif d'un refus), tours abandonnés compris, empreinte.

Une partie peut dépendre d'une autre sans que sa description le dise : une partie `abandonnée` est reprise après le tour, tant qu'au moins une autre partie y a été écrite.

5. **Scénarios tenus à l'écart, en fin d'atelier.** Une fois tous les tours faits, ils sont joués sur le vrai projet, pour toutes les parties écrites à la fois, hors de la vue de l'agent. Une partie n'est donc pas jugée sur un état où une autre manquait encore (un scénario tenu à l'écart de `soldeSuffisant` lit `joursPris`). Un échec donne le statut `à revoir` ; rien n'en est dit à l'agent, pour qu'ils gardent leur valeur.

Statuts : `écrite`, `à revoir` (les scénarios tenus à l'écart échouent : la chaîne refusera l'application), `abandonnée` (aucun essai n'a passé les contrôles de l'atelier ; rien n'entre dans le projet).

Exemple avec Claude Code en agent :

```
npm run implementer -- examples/gestion-salles --catalogue examples/catalogue \
  --agent "claude -p --permission-mode acceptEdits --allowedTools 'Read,Write,Edit,Glob,Grep,Bash(node:*)'"
```

Sur `spring-react`, l'agent doit pouvoir lancer `node` (les commandes de la consigne passent par `bin/scenarios.js`, qui appelle `javac` et Maven) : `--cible spring-react` et `Bash(node:*)` suffisent. De même sur `dotnet-react` (`bin/scenarios.js` appelle `dotnet build` pour `--ilot`, `dotnet publish` pour les scénarios) : `--cible dotnet-react` et `Bash(node:*)`.

### Ce que l'isolement garantit, et ce qu'il ne garantit pas

L'isolement est **logique** : l'agent travaille sur une copie d'où les scénarios tenus à l'écart sont absents, et ce qu'il modifie hors de son fichier est détecté. Ce n'est pas un bac à sable : une commande d'agent qui irait lire le dépôt d'origine sur le disque le pourrait. Pour une garantie forte, lancer la commande d'agent dans un conteneur qui ne monte que l'atelier (elle n'a besoin de rien d'autre).

### Provenance et relecture

`provenance.json` (dans `<module>/implementations/<cible>/`) dit qui a écrit chaque partie :

```json
{
  "reservations:rules.pasDeChevauchement": {
    "auteur": "agent de code", "commande": "claude", "date": "2026-12-04T17:29:16.164Z",
    "essais": 2, "empreinte": "<sha256 du fichier écrit>",
    "tentatives": [
      { "tour": 1, "essai": 1, "date": "…", "issue": "refusé", "motif": "1 scénario(s) visible(s) en échec" },
      { "tour": 2, "essai": 1, "date": "…", "issue": "accepté" }
    ],
    "relecture": { "par": "Prénom Nom", "date": "2026-12-05" }
  }
}
```

Une implémentation écrite à la main s'y consigne de la même façon (`auteur`, `date`). `relecture` se renseigne à la main quand quelqu'un a relu le fichier ; le bon l'affiche. Si le fichier ne correspond plus à l'empreinte consignée, le bon porte une réserve : une retouche sans trace doit se voir.

Qu'une partie écrite par un agent doive être relue par un humain n'est pas décidé par l'outil : la règle proposée est de relire celles dont le bon dit `sans scénario tenu à l'écart`, et de s'en remettre aux scénarios pour les autres.

## Écrire de bons scénarios pour les parties à implémenter

- Un scénario déclare ce qu'il vérifie dans `covers` (`rules.pasDeChevauchement`, `subscriptions.liberer-salles-agent-parti`…). C'est ce lien que lit le rang 5.
- Pour chaque partie, garder au moins un scénario **visible** (il sert d'exemple à qui implémente) et au moins un scénario **tenu à l'écart** qui exerce un cas que le premier ne montre pas (une limite, une exception citée dans la description).
- La description en langage naturel est la spécification : tout cas vérifié par un scénario tenu à l'écart doit s'y lire. Un scénario tenu à l'écart ne doit pas piéger, il doit vérifier ce qui est écrit.

## Limites connues

- `covers` ne désigne que des éléments du module du scénario : un projet ne peut pas déclarer qu'il vérifie une partie d'un module du catalogue.
- Les contrôles dérivés n'exercent pas encore les contraintes entre attributs (`after`, `requiredIf`…), ni les formes de texte (`pattern`), ni les bornes de dates : elles restent à la charge des scénarios, et le bon le dit dans « Hors du champ ».
- La famille `reference` compare l'état initial du jeu d'essai, pas ce qui suit une écriture : les écritures sont l'affaire des scénarios (rang 3).
