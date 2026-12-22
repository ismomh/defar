# Studio Web : ce qui est fait

Le Studio Web sert le studio de l'analyste à plusieurs personnes et sur plusieurs projets, dans un navigateur. Raisons et suite : [`conception-studio-web.md`](conception-studio-web.md) (DA-25). Le studio local (`npm run studio`) ne change pas.

**Fait :** la passerelle (connexion, droits, main, projets, un processus par projet, essai sur sa propre adresse, journal), les versions et le nom de la personne sur chaque acte.
**Pas encore :** export et import, accueil et écrans des membres (maquette UX-E), image à déployer. L'assistant est éteint. À n'utiliser qu'avec du contenu fictif tant que ces points manquent.

## Lancer

```bash
npm ci
(cd clients/web && npm ci && npm run build)   # interface de « Essayer »
npm run studio-web                            # réglé par l'environnement
npm run studio-web -- admettre awa@exemple.test
npm run studio-web -- installer examples/conges "Gestion des congés" --responsable awa@exemple.test
```

`installer` copie un projet existant, code compris : c'est un acte de l'exploitant, qui répond de ce code. Les fichiers cachés (`.defar`, `.git`) ne sont pas copiés.

## Réglages

| Variable | Sens |
|---|---|
| `DEFAR_STUDIO_DONNEES` | dossier des données (projets, registre, journal) ; à sauvegarder |
| `DEFAR_STUDIO_ADRESSE` | adresse publique du studio, sans chemin |
| `DEFAR_STUDIO_ADRESSE_ESSAI` | adresse publique de l'essai ; un **autre nom**, car un cookie ne distingue pas les ports |
| `DEFAR_STUDIO_OIDC_EMETTEUR`, `_CLIENT`, `_SECRET` | fournisseur d'identité ; retour à déclarer chez lui : `<adresse>/connexion/retour` |
| `DEFAR_STUDIO_OIDC_IDENTIFIANT` | information comparée à l'identifiant d'une personne admise (défaut `email`, qui doit être vérifié par le fournisseur) |
| `DEFAR_STUDIO_OIDC_PORTEE` | portée demandée (défaut `openid profile email`) |
| `DEFAR_STUDIO_ADMINISTRATEUR` | identifiant admis comme administrateur au premier lancement |
| `DEFAR_STUDIO_HOTE`, `_PORT`, `_PORT_ESSAI` | écoute (défaut `127.0.0.1`, 8780 et 8781) |
| `DEFAR_STUDIO_CATALOGUE`, `DEFAR_WF` | catalogue des modules ; copie locale de wf (sinon le CDN) |

`https` est obligatoire hors de la machine ; un mandataire porte les certificats et transmet l'en-tête `Host` tel quel. Un réglage absent ou dangereux arrête le lancement. Dans un réseau de conteneurs fermé, `DEFAR_STUDIO_OIDC_SANS_TLS=oui` admet un fournisseur en `http`.

## Ce que la passerelle garantit

- **Connexion.** Code OIDC avec PKCE. Le navigateur ne reçoit qu'un cookie illisible par la page. Une personne admise est liée à son compte à sa première venue ; ensuite, un autre compte au même courriel n'entre pas. Session : 12 heures, ou 2 heures sans activité. Un redémarrage déconnecte tout le monde, sans perte de travail.
- **Droits.** Lecteur, concepteur, responsable, vérifiés à chaque requête par la table fermée de `src/studio-web/droits.js`. Une route nouvelle du studio fait échouer un test tant qu'elle n'y est pas classée. Un non-membre, administrateur compris, reçoit « introuvable ».
- **Le projet publié ne change qu'à la publication.** Accepter une proposition, décider d'une hypothèse ou approuver un rendu sans brouillon ouvre d'abord un brouillon.
- **Une version par publication**, au nom de qui publie, avec une phrase. Repartir d'une version antérieure ouvre un brouillon avec son contenu : on le relit, puis on le publie comme une version de plus. L'historique n'est jamais réécrit. Les parties à implémenter ne reculent pas : leur code se reprend par un développeur.
- **Qui a fait quoi.** Brouillon, étape, saisie, proposition et décision portent la personne connectée. Son nom vient de la session, jamais de la page.
- **Une personne à la fois écrit.** La première écriture prend la main ; 30 minutes sans écriture la libèrent. Un responsable peut la reprendre ; le brouillon est gardé.
- **Essai et maquettes** sur leur adresse, par un lien valable une minute et une fois. L'essai est commun aux membres d'un projet : le relancer repart du jeu d'essai pour tous. Un navigateur n'essaie qu'un projet à la fois.
- **Isolement.** Un processus par projet, sans aucun secret dans son environnement. Une requête de plus de 60 secondes arrête le processus de ce projet seul ; le brouillon est sur le disque. Ce n'est pas une barrière contre du code hostile (section 6 de la conception).
- **Arrêt en pleine publication.** Le projet est écrit en entier ou pas du tout. S'il l'est, la version est faite à la relance, avec sa phrase et son auteur.
- **Journal** `studio/journal.ndjson`, en ajout seul : connexions, projets, membres, main, publications, reprises d'une version. Jamais le contenu d'une saisie.

## API de la passerelle

Toute écriture exige l'origine du studio et l'en-tête `x-defar-jeton` (vide), qu'un formulaire d'un autre site ne peut pas envoyer.

| Route | Qui |
|---|---|
| `GET /studio/moi`, `POST /studio/deconnexion` | toute personne admise |
| `GET`, `POST /studio/projets` (`{ libelle }`) | toute personne admise ; 20 projets au plus par responsable |
| `GET`, `POST /studio/projets/<p>/membres` (`{ identifiant, droit }`), `DELETE …/membres/<personne>` | lire : membre ; changer : responsable ; se retirer : chacun |
| `GET`, `POST /studio/projets/<p>/main` (`{ action }` : `prendre`, `rendre`, `reprendre`) | lire : membre ; prendre : concepteur ; reprendre : responsable |
| `GET /studio/projets/<p>/versions`, `GET …/versions/<id>/changements[?depuis=<id>]` | membre |
| `POST /studio/projets/<p>/versions/<id>/repartir` | responsable ; refusé si un brouillon est ouvert |
| `POST /p/<projet>/api/brouillon/publier` (`{ phrase }`, le nom du brouillon à défaut) | responsable |
| `GET`, `POST /studio/personnes`, `DELETE /studio/personnes/<id>` | administrateur |
| `/p/<projet>/api/…` | le studio du projet, selon la table des droits |

La page `/` est une simple liste des projets, sans habillage, en attendant la maquette UX-E.

## Versions et Git

Chaque projet est un dépôt Git ordinaire (`projets/<p>/.git`, branche `main`), que le serveur seul écrit. L'auteur d'une révision est `<nom> <<id>@studio.invalid>` : le courriel n'y figure pas. Les dossiers cachés (`.defar`) n'y entrent pas. Une modification faite hors du studio reçoit sa propre version, « Modifications faites hors du studio », avant la publication suivante. Git 2.28 ou plus récent est nécessaire.

## Code et tests

`src/studio-web/` : `passerelle.js` (HTTP), `connexion.js` (OIDC, `openid-client`), `droits.js` (table), `registre.js` (personnes, projets, journal), `main.js`, `sessions.js`, `processus.js` et `ouvrier.js`, `revisions.js` (versions), `pages.js`, `configuration.js`. L'auteur d'un acte vient de `src/acteur.js`, que le studio local laisse vide. Le client du studio trouve son API par `adresseApi` (`src/studio/client/api.js`), à la racine en local et sous `/p/<projet>/` ici.

`tests/studio-web-droits.test.js` joue chaque route avec chaque droit ; `tests/studio-web.test.js` la connexion, les retours falsifiés, la main, les versions, l'arrêt en pleine publication, l'essai, l'isolement et un parcours dans un navigateur. Le fournisseur d'identité y est simulé : l'essai contre un vrai Keycloak reste à faire avec l'image.
