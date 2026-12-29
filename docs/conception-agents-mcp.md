# Travailler sur un projet du Studio Web depuis n'importe quel agent d'IA (MCP)

Décision DA-39. Demandé par Ismaël le 27 décembre 2026, réalisation et mise en ligne comprises ; choix de détail par délégation. Mode d'emploi : [`studio-web.md`](studio-web.md), « Agents extérieurs ». Règles : [`usage-ia.md`](usage-ia.md).

## 1. Le besoin

L'assistant du studio demande une clé Anthropic payée par le studio, et n'accepte qu'un fournisseur. Chacun doit pouvoir travailler avec l'agent qu'il a déjà : Claude, ChatGPT ou un autre. Le protocole MCP est leur langue commune ; le serveur local (`npm run assistant`) le parle déjà, mais sur un poste, sans compte ni droits.

## 2. Ce qui est décidé

| | Décision | Raison |
|---|---|---|
| G1 | **Une adresse** pour tout le studio, `<adresse>/mcp` ; la personne coche les projets | un agent n'a qu'un connecteur à régler |
| G2 | L'agent agit au nom de **la personne qui le connecte**, jamais plus qu'elle ; ses droits sont relus à chaque appel | un membre retiré, un projet archivé ou une autorisation levée valent aussitôt |
| G3 | L'agent **lit et propose** ; il ne publie et n'administre jamais. Il n'accepte rien non plus, sauf si la personne choisit « Lire, proposer et appliquer » : ses changements vont alors au brouillon, dans les bornes de [`conception-application-d-office.md`](conception-application-d-office.md) (DA-47, 29 décembre 2026) | la relecture par une personne reste la règle, avant l'application ou avant la publication |
| G4 | Dans un projet : le responsable, et les personnes qu'il autorise (colonne « Assistant et agents »). Un lecteur connecte un agent qui lit seulement | la même autorisation que l'assistant : c'est la même exposition du modèle |
| G5 | Connexion par OAuth, faite par le studio lui-même ; à défaut, une **clé** de 90 jours, montrée une fois | l'adresse suffit à Claude et à ChatGPT ; certains agents n'acceptent qu'un en-tête |
| G6 | Les outils sont ceux de l'assistant, sauf `accepter` et `questions_poser`, plus `projets_lister`, `projet_creer` (G10), `mode_d_emploi`, `operations_lire` et `propositions_lister` | un seul moteur de propositions ; l'agent pose ses questions dans sa propre conversation |
| G7 | Le schéma des 166 opérations se lit **à la demande** (`operations_lire`) | 72 000 caractères et des formes que des clients refusent ; la liste d'outils entière en fait 13 000 |
| G8 | Proposer **ne prend pas la main** | le brouillon ne change qu'à l'acceptation, par une personne |
| G9 | Admis dès l'installation ; l'administrateur peut tout couper, ou retirer un agent | un réglage, pas un redémarrage |
| G10 | **Créer un projet depuis l'agent** (ajout du 28 décembre 2026, demandé par Ismaël) : une case « Mes prochains projets », décochée, ouvre à l'agent les projets que la personne crée ensuite, et lui permet d'en créer (`projet_creer`) avec « Lire et proposer » | tout commencer depuis l'agent, sans lui ouvrir d'office ce qui n'existe pas encore |

## 3. Protocole

`src/studio-web/mcp.js`, écrit à la main comme le serveur local, sans dépendance. Une requête POST, une réponse JSON, aucune session. La version 2026-07-28 (chaque requête dit sa version) et les précédentes (`initialize` : 2025-11-25, 2025-06-18, 2025-03-26) sont servies à la même adresse.

L'agent reçoit une consigne courte à la connexion et le mode d'emploi complet par `mode_d_emploi`. Tous les clients ne lisent pas la consigne : l'essentiel est donc aussi dans la description des outils.

## 4. Connexion

```
agent → /mcp                          401, où trouver la description
agent → /.well-known/…                adresses d'autorisation et de jetons
personne → /oauth/autoriser           se connecte au studio, coche les projets, accepte
agent → /oauth/jeton                  jeton d'une heure, et jeton de renouvellement
```

- **Qui est l'agent.** Il donne l'adresse d'un document qui le décrit (lu en https, sur internet seulement, borné en temps et en taille, une fois la personne connectée), ou s'enregistre. Un enregistrement n'est pas gardé : l'identifiant rendu le contient, signé.
- **Où il revient.** À une adresse qu'il a déclarée : https, le poste de la personne (port libre), ou une application connue (`cursor`, `vscode`, `windsurf`). La page nomme cette destination.
- **Jetons.** PKCE obligatoire. Un code vaut deux minutes et une fois ; rejoué, il referme l'accès. Un jeton de renouvellement sert une fois, avec une minute de grâce ; réutilisé plus tard, il a été copié, et l'accès est retiré. Trente jours sans usage terminent la connexion.
- **Sur le disque.** `studio/agents.json` n'a que des empreintes, et une clé de signature. Il entre dans la sauvegarde.

Code : `agents.js` (accès), `oauth.js` (ce que l'agent annonce), `agents-web.js` (routes et droits), `pages-agents.js` (pages), `src/assistant/outils-agent.js` (outils et mode d'emploi) ; l'appel s'exécute dans le processus du projet (`ouvrier.js`, commande `agent`).

## 5. Écrans

- **Agents connectés** (`/agents`, menu du compte) : l'adresse, la marche à suivre par agent, les agents de la personne, leurs projets, leur dernier usage ; changer, retirer, créer une clé.
- **Connecter … au studio ?** : aucun projet n'est coché d'avance quand il y en a plusieurs.
- « Mes prochains projets », dans les deux : cochée d'avance seulement si la personne n'a aucun projet à ouvrir. Un projet où un autre l'ajoute n'est pas concerné. La changer ne demande pas de reconnecter l'agent.
- Administration, « Assistant et agents » : admettre ou couper, retirer celui de quelqu'un.
- Une proposition dit « Proposée par Awa (avec Claude) ».

Pages dans le système Atelier, sans maquette préalable : Ismaël a demandé la mise en ligne sans attendre de validation.

## 6. Limites

- Ce que l'agent lit part chez son fournisseur, sous les conditions de l'abonnement de la personne : **contenu fictif ou public seulement**. Le studio ne peut pas le vérifier.
- Le plafond de dépense du studio ne compte pas ces agents : chacun paie le sien.
- 120 appels par minute et par agent, 1 Mo par message, 20 agents par personne.
- Créer un projet et, s'il y est autorisé, appliquer au brouillon sont les seuls gestes d'un agent qui valent sans relecture. La création est bornée : la case, le nombre de projets par personne, un refus si elle a déjà un projet du même nom, une ligne au journal. L'agent ne supprime ni n'archive aucun projet.
- Le nom d'un agent est celui qu'il se donne ; la destination affichée est, elle, vérifiée.
- Un texte du modèle pourrait contenir un ordre adressé à l'IA. La consigne dit de ne pas le suivre, et l'agent ne peut que proposer, ou toucher le brouillon s'il y est autorisé.
- Un « skill » Claude n'est pas fourni : le serveur porte son mode d'emploi, valable pour tous les agents.

## 7. Preuves

`tests/studio-web-agents.test.js` : découverte, consentement, retours et fiches refusés, proposition puis décision, droits relus, jetons rejoués, clé, débit, coupure, personne écartée, adresses privées. Essayé en local avec Claude Code et les deux bibliothèques officielles de client MCP (1.32 et 2.6, dans les deux générations du protocole).
