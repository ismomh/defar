# defar — Vision produit et architecture cible

> **Version :** 0.1 — 15 décembre 2026, proposition à valider par Ismaël.
> **Nature :** document **évolutif**. Il décrit ce que defar ambitionne de devenir et la façon d'y aller ; il ne décrit pas l'état du code (voir [`docs/consolidation/A-diagnostic.md`](docs/consolidation/A-diagnostic.md)) et ne fixe pas l'ordre des travaux (voir [`docs/feuille-de-route.md`](docs/feuille-de-route.md)).
> **Cadre :** [`ARCHITECTURE-PRINCIPLES.md`](ARCHITECTURE-PRINCIPLES.md), charte validée (P-01 à P-20). En cas de désaccord, la charte l'emporte et le désaccord est signalé.

## 1. Positionnement

defar est une **fabrique d'applications de gestion internes** : un analyste-concepteur décrit l'application dans un modèle, l'essaie tout de suite, la fait vérifier, et la livre avec la preuve de ce qui a été vérifié. Un socle générique **exécute** ce modèle ; il n'y a pas de code métier généré par application.

Sa devise reste : **éclairée sur le modèle, éteinte sur le code**. Les humains lisent, essaient et approuvent le modèle, les scénarios et le bon de livraison ; personne ne relit un code produit, parce qu'il n'y en a pas, hors des parties « à développer » déclarées et contrôlées.

Ce qui distingue defar d'un outil sans code :

- le modèle est une **spécification validée et exécutable**, pas une configuration d'écran ;
- la **vérification** fait partie de la fabrication (rangs 0 à 5, contrôles dérivés, scénarios tenus à l'écart, bon de livraison) ;
- l'**IA propose des opérations typées**, jamais du code libre ni des décisions ;
- l'application livrée est **autonome** : sa base, son image, son cycle de vie, sans dépendance au studio.

## 2. Périmètre

### Ce que defar fait bien (adéquation démontrée en essai)

| Famille | Exemples dans le dépôt |
|---|---|
| Demandes, autorisations, circuits d'approbation | `conges`, `suivi-achats`, `epreuve-cloisonnement` |
| Référentiels et listes administrées | `rh-socle`, listes de référence, paramètres |
| Réservation de ressources | `gestion-salles` |
| Dossiers avec documents produits et visés | `epreuve-documents` |
| Formulaires internes nombreux, cloisonnés par structure | `guichet-epreuve`, second pilote |
| Traitements planifiés et appels à des services | `epreuve-primitives` |

### Ce que defar fera avec des extensions ou des intégrations

Reporting élaboré (en s'appuyant sur un outil décisionnel existant), composants d'écran spécialisés (calendrier riche, Gantt), calculs complexes (règles « à développer »), satellites d'un ERP (par ses API, sans accès à ses tables).

### Ce que defar ne vise pas

Un ERP généraliste, un moteur comptable ou de paie, un cœur bancaire, une application grand public très personnalisée, un système temps réel critique. Quand le besoin est d'abord un algorithme ou une interface sur mesure, une application traditionnelle reste préférable ; elle peut rejoindre l'écosystème par ses contrats (section 6).

### Trois niveaux de réalisation (P-19)

1. **Modèle déclaratif** : domaine, écrans, droits, règles en JSON Logic, cycles de vie. C'est le cas normal.
2. **Module du catalogue** : une capacité réutilisable, versionnée, avec ses types d'éléments (`business-lifecycle`, `planification`, `integrations`, `rh-socle`). On y va quand le besoin revient dans plusieurs applications.
3. **Partie « à développer »** (`toImplement`) : du code derrière un contrat typé, vérifié par des scénarios tenus à l'écart. On y va quand le code est plus clair que le modèle.

Un besoin isolé ne devient pas une primitive du langage. Toute nouvelle notion passe par une conception qui répond à la grille du registre des décisions (besoin récurrent, compréhensible par un analyste, sémantique portable et testable, impact sur les migrations et la sécurité).

## 3. Qui fait quoi

| Rôle | Responsabilité | Ce qu'il ne fait pas |
|---|---|---|
| Analyste-concepteur | décrit et fait évoluer le modèle, tranche les hypothèses, écrit les scénarios, approuve le modèle | coder, déployer, relire du code |
| Responsable métier | valide le besoin, les règles et la recette | modifier le modèle sans revue |
| Assistant IA | propose des opérations typées, explique, prépare | accepter, approuver, publier, déployer |
| Développeur de la fabrique | fait évoluer le socle, les cibles, le catalogue ; écrit ou relit les parties « à développer » sensibles | modifier une application en service hors livraison |
| Responsable applicatif | signe le bon de livraison | approuver seul son propre changement si la criticité l'interdit |
| Exploitant | déploie un artefact approuvé, sauvegarde, surveille | reconstruire l'artefact, changer le modèle |

Concevoir, vérifier, approuver et déployer restent des actes distincts et identifiables (P-14). Leur répartition entre personnes dépend de l'organisation et de la criticité.

## 4. Les sept piliers

Les piliers sont des **domaines de capacités**, pas sept produits, services ou dépôts. Aujourd'hui, tout vit dans un dépôt et une application livrée est un seul processus.

| Pilier | Rôle | Existe aujourd'hui | À consolider à court terme | Cible institutionnelle | Facultatif ou différable |
|---|---|---|---|---|---|
| **Studio** | concevoir, essayer, relire, collaborer | studio local, édition directe, assistant, revue, brouillons | vue du bon, explication des droits, revue des nouveaux scénarios | Studio Web centralisé (SSO, plusieurs projets, collaboration asynchrone), modes locaux préservés | édition simultanée temps réel |
| **Runtime** | exécuter le modèle | référence JavaScript, `spring-react` | migrations en service, charge, audit des mutations | socle versionné et épinglé par application | autres cibles (`dotnet-react`, mobile) |
| **Catalog** | mutualiser | quatre modules, types d'éléments, activations | trace des versions consommées | catalogue gouverné (maturité, consommateurs, retrait) | place de marché |
| **Assurance** | vérifier, auditer, observer | rangs 0 à 5, mutants, vecteurs, bon, traçabilité des exigences | bon lié à l'artefact, audit probant, observabilité minimale | preuves par environnement, boucle incident → scénario | rejeu visuel de session |
| **Delivery** | livrer, promouvoir, déployer | image OCI reproductible, compose, retour arrière documenté | manifeste de livraison, environnements isolés, procédure d'approbation | demandes et promotions outillées, inventaire des instances | Kubernetes, GitOps |
| **Workspace** | unifier le travail des utilisateurs | tâches et notifications par application | contrat de tâche (lecture) | portail des tâches et actions rapides, ouvert aux applications non defar | actions depuis le portail, recherche transverse |
| **Analytics** | valoriser les données | agrégats dans les écrans, historique horodaté | définitions d'indicateurs locaux | publications gouvernées vers la plateforme décisionnelle existante | moteur BI propre (jamais) |

## 5. Architecture cible

```text
                         ┌──────────────────────────── conception ────────────────────────────┐
 Analyste ──navigateur──►│ Studio (local aujourd'hui, Web demain)                             │
                         │  opérations typées · validation · aperçu (référence) · revue        │
                         │  assistant IA remplaçable (MCP, outils typés)                       │
                         └───────────────┬────────────────────────────────────────────────────┘
                                         │ fichiers canoniques (JSON + ressources), versionnés
                                         ▼
                         ┌────────────── fabrication et vérification (sans IA) ───────────────┐
 Catalogue versionné ───►│ validation → résolution (defar-modele/n) → rangs 0 à 5 → bon        │
                         │ parties « à développer » écrites par un agent borné, holdouts       │
                         └───────────────┬────────────────────────────────────────────────────┘
                                         │ artefact immuable (image OCI) + manifeste + bon
                                         ▼
                ┌──────── application A ────────┐     ┌──────── application B ────────┐
 Utilisateurs ─►│ client générique + socle      │◄───►│ client générique + socle      │
   (OIDC)       │ (version épinglée) + modèle   │ API │ + modèle + îlots              │
                │ base PostgreSQL propre        │ évt │ base PostgreSQL propre        │
                └──────────────┬────────────────┘     └──────────────┬────────────────┘
                               │ contrats publics (tâches, actions, publications)    │
                               ▼                                                      ▼
                  Workspace (facultatif)      Plateforme décisionnelle existante (facultatif)
```

Règles de cette architecture :

1. **Le modèle est le seul canal du comportement** (P-01) ; données métier et paramètres en service restent distincts du modèle.
2. **Pas de base commune** entre applications ; échanges par API, événements et publications explicites (P-08 à P-10).
3. **Monolithe modulaire** par application ; aucune distribution sans contrainte démontrée (P-20).
4. **Les services transverses ne sont jamais sur le chemin critique** d'une application qui n'en dépend pas (P-11) : une application tourne sans Studio, Workspace, Analytics, Delivery ni IA.
5. **Les choix techniques sont révisables** (charte, section 8) : Spring Boot, React, PostgreSQL, Keycloak, OCI aujourd'hui.

### Garanties d'exécution déjà tenues, à ne pas perdre

- Droits appliqués par le serveur ; une condition d'affichage n'est jamais une frontière de sécurité.
- Événements écrits dans la transaction de l'acte et livrés au moins une fois, dans l'ordre par enregistrement ; pas de broker.
- Minuteurs et appels sortants pris une seule fois par instance (`SKIP LOCKED`), appels idempotents (`Idempotency-Key`).
- Migrations qui refusent de démarrer plutôt que de perdre une donnée ; pas de migration descendante.
- Toute capacité non prise en charge par une cible est refusée explicitement.

## 6. Frontières avec les solutions spécialisées

defar **intègre** plutôt qu'il ne réimplémente (P-20) :

| Besoin | Outil spécialisé | Ce que defar fournit |
|---|---|---|
| Identité, authentification forte | IAM institutionnel (Keycloak ou autre, OIDC) | droits applicatifs, portées, rôles réservés |
| Référentiels RH et organisationnels | système source de l'institution | consommation et projection (`rh-socle`), jamais une source concurrente |
| GED, archivage probant | GED ou archivage existants | documents d'un enregistrement, code de vérification, export |
| Signature électronique à valeur probante | service de signature qualifié | signature par le rendu seul, dite « jamais une preuve » |
| Décisionnel | plateforme BI existante | indicateurs locaux, publications gouvernées |
| Observabilité | OpenTelemetry, pile de supervision existante | journaux structurés, santé, attributs de version |
| CI/CD, registre, secrets, orchestrateur | outils de l'organisation | artefact portable, manifeste, procédures |
| Messagerie | serveur de courriel existant | notifications, file d'envoi (chantier 17) |
| Fournisseurs d'IA | tout fournisseur approuvé | moteurs remplaçables derrière des outils typés |

Une application non defar peut rejoindre l'écosystème en respectant les contrats publics utiles, sans adopter le modèle de defar (P-10).

## 7. Décisions à anticiper sans tout construire

Les détails, options et compromis sont dans [`docs/decisions/registre.md`](docs/decisions/registre.md). En résumé :

- garder les **noms** comme identité, mais **versionner la trace des renommages** dans le projet ;
- donner à chaque application une **identité stable** (son nom dans `app.json`), réutilisée par le bon, les journaux et les futurs catalogues ;
- **lier le bon à l'artefact** (empreinte de l'image, versions du socle et du client) ;
- garder **un seul axe d'organisation** (le site est un niveau) jusqu'à ce qu'un pilote exige d'autres dimensions ;
- partir de l'**API `/api/external` et de l'OpenAPI** pour les futurs contrats publics, sans nouveau format ;
- **faire évoluer le studio actuel** vers le Studio Web plutôt que de le réécrire ;
- écrire une **politique minimale d'usage de l'IA** dès qu'elle touche des données institutionnelles.

## 8. Comment cette vision évolue

- Elle est relue à la fin de chaque pilote et de chaque lot de la feuille de route.
- Une modification de la vision est une décision ordinaire, notée au registre ; une modification de la charte demande une révision formelle par le porteur (charte, section 9).
- Les priorités de la revue v14 sont des indications, pas un ordre de réalisation ; l'ordre est celui de la feuille de route validée.
