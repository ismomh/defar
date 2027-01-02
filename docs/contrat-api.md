# Contrat d'API des applications fabriquées

Toute application fabriquée par defar expose la même API, quelle que soit la technologie du serveur, et toute interface (web, mobile) ne parle qu'à cette API. C'est la couture stable de la fabrique : on peut remplacer le serveur ou ajouter une interface sans toucher au modèle, et les scénarios (`docs/scenarios.md`) se jouent contre n'importe quelle cible.

Le contrat se déduit entièrement du modèle : rien n'y est écrit à la main. Il a deux mises en œuvre : l'exécution de référence (`src/execution/`, commande `npm run essayer`) et la cible `spring-react` (`cibles/spring-react/`). Ce que fait le serveur derrière chaque appel (droits, validations, workflow, événements) est décrit dans `docs/execution.md`.

## Principes

- JSON sur HTTP, préfixe `/api`. Les noms d'entités, d'attributs, de transitions et de rôles sont ceux du modèle.
- Une entité se désigne par son module et son nom : `/api/data/reservations/Reservation`. Dans les corps JSON, une entité, un écran, une règle ou un événement se désigne par sa référence qualifiée : `reservations:Reservation`.
- Le serveur applique **toujours** les droits, les filtres sur les données, les validations et le workflow ; l'interface ne fait que les anticiper pour l'affichage.
- Dates : `date` → `AAAA-MM-JJ` ; `time` → `HH:MM[:SS]` (servie `HH:MM:SS`) ; `datetime` → instant ISO 8601 en temps universel (`2027-01-11T09:00:00Z`). Une date-heure reçue avec un autre décalage est acceptée ; reçue sans décalage, elle est lue dans le fuseau de l'application (`locale.timezone` du manifeste). Une date-heure est rangée et servie **à la milliseconde** : sans fraction quand elle est nulle (`…09:00:00Z`), sinon avec trois chiffres, tronqués (`…09:00:00.5Z` reçu → `…09:00:00.500Z` ; `.123456Z` → `.123Z`) ; les calculs portent sur la valeur rangée.
- Nombres : `integer`, `decimal` et `amount` sont des nombres JSON ; le serveur les traite en décimal exact.
- Nombres : un `integer` se range dans un entier signé de 64 bits ; au-delà, la valeur est mal formée (`format`). La référence, dont les nombres sont binaires, ne le contrôle pas (propre à la référence).
- Textes : le caractère U+0000 n'est admis dans aucun texte enregistré (`format`) : une base PostgreSQL ne peut pas le ranger (la référence, en mémoire, ne le contrôle pas). Une recherche `q` qui le contient ne trouve rien ; tout autre texte qui le contient (nom de fichier déposé, paramètre) est refusé (`400`).
- Corps JSON : une clé répétée dans un même objet (`{"nom": "a", "nom": "b"}`) vaut sa **dernière** valeur, comme `JSON.parse` et Jackson. Une cible de production borne la profondeur d'imbrication d'un JSON reçu (corps, `filter`, objets et tableaux confondus) à 256 niveaux : au-delà, il est illisible (`400`) ; la référence ne la borne pas (propre à la référence).
- Identifiants : chaînes opaques (UUID). Un identifiant reçu (chemin, relation, `id` d'un corps) se compare **tel quel** à celui qui a été servi : une autre écriture du même UUID (majuscules, sans tirets, entre accolades) ne désigne rien (`404`, ou erreur `reference` dans un corps).
- Les propriétés techniques d'un enregistrement commencent par `_` ; aucun attribut du modèle ne peut commencer ainsi.

## Authentification

- En production : jeton porteur OIDC (`Authorization: Bearer …`). L'utilisateur est identifié par son **identifiant de connexion** (la revendication configurée, `preferred_username` par défaut), qui est la valeur de l'attribut `auth.user.login` de l'entité des utilisateurs. Les rôles **applicatifs** (`app.json`, rubrique `roles`) sont lus dans le jeton : dans la revendication `auth.rolesClaim` du modèle (chemin pointé admis, `resource_access.app.roles`), à défaut `roles`, sinon `realm_access.roles` (Keycloak) ; une liste de textes, ou un texte seul. Les rôles que l'application ne déclare pas sont ignorés. Le serveur en déduit les rôles de module. Le jeton est vérifié par sa signature (clés de l'émetteur ; un jeton non signé, `alg: none`, est refusé), son émetteur, ses dates (`exp` **exigée** : un jeton sans date d'expiration est refusé ; `nbf` s'il est présent ; tolérance d'horloge réglable, 60 s par défaut), son audience (**toujours exigée** : les audiences configurées, à défaut le nom de l'application, `app.name` ; un jeton émis pour une autre application du même fournisseur est refusé) et, s'il est présent, son en-tête `typ` (`JWT`, `at+jwt` ou `application/at+jwt`, RFC 9068 ; tout autre type est refusé). L'émetteur est une configuration **obligatoire** de la production, même quand les clés sont données par une adresse JWKS : sans lui, l'application refuse de démarrer. Un jeton refusé ou qui ne porte pas l'identifiant de connexion vaut `401`, avec la raison dans `detail`. L'en-tête `WWW-Authenticate` d'un `401` peut annoncer les métadonnées de la ressource protégée (RFC 9728, `/.well-known/oauth-protected-resource`) : elles nomment l'émetteur (`authorization_servers`), et leur `resource` vient de l'**adresse publique** configurée (`DEFAR_ADRESSE_PUBLIQUE`), jamais de l'en-tête `Host` d'une requête quand elle est configurée ; `tls_client_certificate_bound_access_tokens` y vaut `false`.
- L'**annuaire** de la production (libellé d'un identifiant sans fiche, membres d'un rôle pour `roleMembers`, les approbateurs `{ role }` et les destinataires par rôle) connaît les utilisateurs déclarés par la configuration et ceux qui se sont déjà présentés avec un jeton valide portant **au moins un rôle de l'application** (leur libellé est la revendication `name`, leurs rôles ceux du dernier jeton) ; un jeton sans rôle de l'application n'inscrit personne, et vide les rôles d'une personne déjà inscrite. Il est **partagé** par les instances d'une même application et survit à leur redémarrage (une cible qui range ses données dans PostgreSQL le tient dans la table du système `defar_utilisateur`, `docs/cibles/spring-react.md`) ; ses lectures (membres d'un rôle, libellés) se font dans la transaction de l'action. Une durée de **conservation** facultative (`DEFAR_ANNUAIRE_CONSERVATION`, sans limite par défaut) fait oublier les personnes qui ne se sont plus présentées depuis. Un utilisateur jamais vu ni déclaré n'est membre d'aucun rôle, et son libellé est son identifiant de connexion. À l'essai, l'annuaire est celui des personas.
- En mode essai (voir plus bas) : authentification HTTP Basic dont le nom d'utilisateur est l'identifiant d'un **persona** du jeu d'essai (`trial.json`) ou son identifiant de connexion ; le mot de passe est ignoré. Un persona porte des rôles applicatifs, comme un vrai utilisateur.
- Sans authentification valide : `401`. Seuls `/api/meta/public`, `/api/meta/assets/{empreinte}` (le logo et la police du système de design, et rien d'autre), la sonde de santé et, en mode essai, `/api/essai/…` sont anonymes.
- Sonde de santé : `/sante` → `{ "status": "UP" }`, quelle que soit la méthode.
- Résolution d'une requête, dans l'ordre : corps illisible (`400`, « corps JSON illisible » : sous `/api/`, pour une méthode autre que `GET`, `HEAD`, `DELETE` et `OPTIONS`, un corps non vide qui n'est pas un envoi `multipart/form-data` doit être du JSON, quel que soit le type déclaré (`application/x-www-form-urlencoded` compris, en `PUT` et `PATCH` comme en `POST`), et un corps fait de blancs ne l'est pas ; il est lu avant toute résolution) ; chemin inconnu (`404`, « chemin inconnu : … ») ; méthode non admise sur ce chemin (`405`) ; authentification (`401`, avec l'en-tête `WWW-Authenticate` : `Basic realm="essai", charset="UTF-8"` à l'essai, `Bearer` sinon) ; puis le traitement. Un segment littéral l'emporte sur une variable (`…/aggregate` sur `…/{id}`), mais faute de route littérale pour la méthode, la route à variable s'applique : `PATCH …/Salle/aggregate` vise l'enregistrement d'identifiant `aggregate` (`404`).
- Interface web servie en production par l'application : `/api/meta/public` publie `auth: { mode: "oidc", issuer, clientId, scope }`, de quoi ouvrir une session (code d'autorisation avec PKCE) ; le client revient sur `/oidc/retour`, y compris dans un cadre caché pour le renouvellement silencieux de la session. Une politique de contenu doit donc admettre l'émetteur en `connect-src` et `frame-src`, l'application elle-même en `frame-src` (`frame-src 'self' <émetteur>`), et laisser `/oidc/retour` (lui seul) être encadré par l'application (`frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`), toute autre réponse gardant `frame-ancestors 'none'` et `X-Frame-Options: DENY` ; éprouvé contre Keycloak 26 (`docs/cibles/spring-react.md`, « Keycloak »).
- Fichiers de l'interface web, quand le serveur la sert (hors de `/api/` et de `/sante`) : un fichier présent est servi tel quel ; un chemin sans extension (une route du client : `/`, `/reservations/…`, `/oidc/retour`) rend `index.html` ; un fichier absent répond `404`, sauf `/favicon.ico`, que les navigateurs demandent d'office : sans icône fournie par l'interface, il répond `204` sans contenu (une page n'affiche ainsi aucune erreur de ressource). Le serveur d'essai de la référence rend `index.html` pour tout chemin absent ; seule la règle ci-dessus est garantie.
- CORS : en mode essai, toute origine est admise (l'origine reçue, sinon `*` ; en-têtes `authorization, content-type` ; méthodes `GET, POST, PATCH, DELETE, OPTIONS`) et une requête `OPTIONS` répond `204` ; en production, CORS est fermé sauf pour les origines configurées.

## Enregistrement

```json
{
  "id": "0193e0a2-7b1c-7c3e-9a55-2f6d1c9e4b10",
  "_display": "Comité de direction",
  "_version": 3,
  "_audit": { "createdBy": { "login": "A001", "label": "Awa Diop" }, "createdAt": "2027-01-04T08:12:00Z", "updatedBy": { "login": "A001", "label": "Awa Diop" }, "updatedAt": "2027-01-04T08:15:10Z" },
  "_allowed": {
    "update": true, "delete": false, "transitions": ["soumettre"],
    "unavailable": { "valider": { "code": "state", "message": "Impossible dans l'état « Brouillon »" } }
  },
  "_approval": null,
  "objet": "Comité de direction",
  "debut": "2027-01-11T09:00:00Z",
  "fin": "2027-01-11T11:00:00Z",
  "participants": 8,
  "statut": "BROUILLON",
  "duree": 2,
  "salle": { "id": "0193…", "_display": "Baobab" },
  "demandeur": { "id": "0193…", "_display": "Awa Diop" }
}
```

- Attributs : valeur JSON de leur type, `null` si vide. `enum` → code. `reference`, `manyToOne`, `oneToOne` → `{ "id", "_display" }` ou `null`. `file`, `image` → `{ "id", "name", "size", "contentType" }` ou `null`. Attribut calculé → valeur, en lecture seule.
- `manyToMany` portée par l'entité : tableau de `{ "id", "_display" }`. `oneToMany` sans composition : absente de l'enregistrement ; on la lit par `/api/data/{module}/{Entité}/{id}/{relation}`.
- Composition : tableau des enregistrements enfants, complets (sans `_allowed` ni `_approval`). À l'écriture, le tableau reçu **remplace** l'ensemble : un enfant avec `id` est modifié, sans `id` il est créé, absent il est supprimé.
- Un attribut que l'utilisateur n'a pas le droit de lire est **absent**.
- `_display` : le texte qui désigne l'enregistrement (attribut `display` de l'entité).
- `_version` : présent si l'entité a le verrouillage optimiste. `_audit` : présent si l'entité a l'audit ; `createdBy` et `updatedBy` donnent l'identifiant de connexion et le nom affichable de l'utilisateur (`{ "login": null, "label": "Système" }` pour une action sans utilisateur).
- `_allowed` : ce que l'utilisateur courant peut faire sur cet enregistrement **maintenant** (droits, périmètre, état du workflow, gardes). `transitions` liste les transitions qu'il peut déclencher. `unavailable` donne, pour **chacune des autres** transitions des workflows de l'entité (dans leur ordre), le motif de l'indisponibilité : `{ "code", "message", "rule"? }`. Les contrôles suivent l'ordre de ceux d'une transition (« Workflow ») et seul le premier qui échoue est donné :

  | `code` | Cas | `message` | Refus si on déclenche |
  |---|---|---|---|
  | `state` | L'état n'est pas un état de départ de la transition | `Impossible dans l'état « Brouillon »` ; `Impossible dans l'état actuel` si l'utilisateur ne lit pas l'attribut d'état | `409` |
  | `approval` | Transition soumise à approbation, circuit ouvert, l'utilisateur n'est pas approbateur de l'étape en cours | `En attente d'approbation : « Chef de service »` (étapes en attente, déjà lisibles dans `_approval`) | `403` |
  | `forbidden` | L'utilisateur n'a pas le droit de la déclencher (rôle de la transition, droit de modifier, approbateur) | `Vous ne pouvez pas déclencher « Rejeter »` | `403` |
  | `condition` | Il a ce droit, mais la garde `when` est fausse | Le message du refus `409` (celui de la règle nommée, sinon « « … » n'est pas possible. Condition à remplir : … » avec le libellé de cette règle, sinon « Les conditions de « … » ne sont pas réunies »), avec une majuscule ; `rule` : la règle qualifiée quand la garde en est une | `409` |

  Le motif ne dit rien que l'utilisateur ne puisse déjà apprendre : les transitions et leurs états de départ sont servis dans `/api/meta/app`, les étapes dans `_approval`, et la garde n'est évaluée que pour qui a le droit de déclencher (elle lui serait opposée par le refus `409`). Pour un utilisateur qui ne lit pas l'attribut d'état, le code `state` indique seulement que l'état courant n'est pas un état de départ de la transition (ce que le refus `409` lui dirait aussi), sans nommer l'état. Une interface **masque** une transition de code `state`, `approval` ou `forbidden`, et montre **désactivée**, avec le motif, une transition de code `condition` : l'utilisateur pourra la déclencher une fois la condition remplie. `unavailable` vaut `{}` pour une entité sans workflow. Une transition **réservée au système** (`system: true`) n'apparaît ni dans `transitions` ni dans `unavailable` : seul le système la franchit (réaction `transition`), elle est refusée à tout utilisateur (`403`, `transition-forbidden`) et n'est pas décrite dans `/api/openapi.json`.
- `_allowed.documents` (seulement sur une entité qui a des documents) : les noms des documents que l'utilisateur peut obtenir à la demande sur cet enregistrement (voir « Documents ») ; `[]` s'il n'en obtient aucun.
- `_approval` : `null`, ou le circuit d'approbation en cours :

```json
{
  "transition": "valider", "transitionLabel": "Valider",
  "circuit": "circuit-validation", "label": "Validation d'une réservation",
  "run": "…", "round": 1,
  "since": "2027-01-04T08:00:00Z",
  "steps": [
    { "label": "Chef de service", "status": "approved", "by": { "login": "A002", "label": "Moussa Fall" }, "at": "2027-01-04T09:10:00Z" },
    { "label": "Gestionnaire des salles", "status": "pending", "since": "2027-01-04T09:10:00Z", "dueAt": "2027-01-06T09:10:00Z", "late": false, "approvers": [{ "login": "A003", "label": "Fatou Sarr" }] },
    { "label": "Directeur", "status": "waiting", "expected": false }
  ],
  "canDecide": false
}
```

  `status` d'une étape : `waiting` (pas encore ouverte), `pending` (en attente de décision), `approved`, `skipped` (condition fausse ou aucun approbateur), `rejected`, `cancelled`. `expected`, seulement `false` et seulement sur une étape `waiting` : la condition (`when`) de l'étape ne tient pas sur l'enregistrement tel qu'il est, l'étape serait donc passée ; calculé à la lecture, il change si l'enregistrement change, et l'étape se juge toujours à son ouverture. `canDecide` : l'utilisateur courant est approbateur d'une étape en attente. `run` : l'identifiant du circuit ouvert, le même que le `run` des entrées de l'historique. `round` : le tour de ce circuit sur l'enregistrement, à partir de 1, parmi les circuits du même workflow et du même nom ouverts sur lui, clos compris (une demande refusée puis soumise de nouveau passe au tour 2 ; un autre circuit est compté à part) ; calculé à la lecture, jamais stocké. `dueAt` et `late`, sur une étape `pending` seulement, et seulement si l'étape du modèle déclare un `timeout` : l'échéance (`since` + délai, durée fixe, sans jours ouvrés) et le fait qu'elle est atteinte ; une étape sans délai n'en porte aucun. Les relances et l'escalade ne sont pas servies ([`conception-suivi-contrat.md`](conception-suivi-contrat.md), E3 et E5). `declaredAuthor` (`{ login, label }`), seulement pour un circuit ouvert par une reprise de données qui déclare l'auteur d'origine (`openCircuits.author`) : cette personne est écartée des approbateurs de toutes les étapes.

En écriture, on envoie les seuls attributs à créer ou modifier ; une relation s'écrit `{ "id": "…" }`, `"…"` (l'identifiant) ou `null` ; une relation `manyToMany` s'écrit comme un tableau d'identifiants ou d'objets `{ "id" }` ; c'est un ensemble : un identifiant répété n'est retenu qu'une fois, à sa première place. Les propriétés `_…` sont ignorées, sauf `_version`. Un attribut inconnu est refusé (`400`).

## Données

| Méthode et chemin | Effet |
|---|---|
| `GET /api/data/{module}/{Entité}` | Liste paginée |
| `POST /api/data/{module}/{Entité}` | Création → `201` et l'enregistrement ; avec `?transition=t`, création puis transition dans la même transaction (voir « Création suivie d'une transition ») |
| `GET /api/data/{module}/{Entité}/{id}` | Lecture : l'enregistrement visible (par un rôle, ou par un circuit dont l'utilisateur est ou a été approbateur, même sans rôle sur l'entité) ; sinon `403` sans aucun droit sur l'entité, `404` avec |
| `PATCH /api/data/{module}/{Entité}/{id}` | Modification partielle → l'enregistrement |
| `DELETE /api/data/{module}/{Entité}/{id}` | Suppression (logique si l'entité a `softDelete`) → `204` |
| `GET /api/data/{module}/{Entité}/{id}/{relation}` | Liste des enregistrements liés (`oneToMany`, `manyToMany`), mêmes paramètres qu'une liste |
| `GET /api/data/{module}/{Entité}/{id}/_history` | Historique des actes du cycle de vie de l'enregistrement (entité qui a un workflow), le plus ancien d'abord sauf `order=desc`, filtrable par `kind` (voir « Historique ») ; le segment `_history` ne peut pas être un nom de membre (`^[a-z][A-Za-z0-9]*$`) et ne se confond pas avec une relation |
| `GET /api/data/{module}/{Entité}/{id}/_changes` | Journal des modifications de l'enregistrement et de ses lignes (entité suivie, `behaviors.history`), réservé aux rôles qui ont le droit `history` (voir « Journal des modifications ») |
| `GET /api/data/{module}/{Entité}/_changes?kind=…` | Suppressions (`deleted`) et exports (`exported`) de l'entité, aux rôles qui ont ce droit sans filtre et sur toutes les structures ; `kind` obligatoire |
| `GET /api/data/{module}/{Entité}/{id}/_documents/{nom}` | Document à la demande (PDF « Document non définitif »), ou ses valeurs canoniques avec `?format=values` (voir « Documents ») ; le segment `_documents` ne peut pas être un nom de membre |
| `GET /api/data/{module}/{Entité}/aggregate` | Agrégat : groupes et mesures calculés sur les enregistrements visibles (voir « Agrégat ») |
| `GET /api/data/{module}/{Entité}/defaults` | Valeurs par défaut d'un nouvel enregistrement, pour un formulaire de création (sans `id`), et `_allowed` d'un enregistrement neuf (voir « Valeurs par défaut ») |
| `POST /api/data/{module}/{Entité}/validate` | Valide un enregistrement sans l'enregistrer (avec `id` : une modification ; un enregistrement que l'utilisateur ne voit pas et un identifiant inexistant reçoivent la même réponse, `404`, après le droit sur l'entité) → `200` `{ "errors": [...] }` ; avec `?transition=t` (création seulement), la création suivie de la transition, jouée à blanc |

### Paramètres d'une liste

| Paramètre | Rôle |
|---|---|
| `page` (défaut 1), `size` (défaut 20, maximum 200) | Pagination |
| `sort` | Tri : noms d'attributs séparés par des virgules, `-` devant pour décroissant ; chemins permis (`salle.nom`) ; les valeurs vides vont à la fin ; une relation se trie sur son texte d'affichage |
| `q` | Recherche simple, insensible à la casse : « contient », sur l'attribut d'affichage et les attributs `text` (ou sur les chemins `search` du tableau de l'écran donné par `screen`). `q` vide vaut l'absence de recherche ; tout autre texte, blancs compris (`q=%20`), est cherché tel quel |
| `filter` | Expression JSON Logic, encodée dans l'URL, limitée au sous-ensemble traduisible en requête (`docs/expressions.md`). Une règle de type `filter` s'y appelle par `{"rule":"module:nom"}` |
| `fields` | Attributs à renvoyer, séparés par des virgules ; un chemin (`salle.capacite`) ajoute la valeur dans l'objet de la relation, sous la clé du reste du chemin. Un chemin qui mène à **plusieurs** enregistrements (`salle.reservations`) est omis : il citerait des enregistrements que l'utilisateur ne voit pas ; un membre inconnu au-delà d'une relation vaut `null`. Paramètre de liste seulement : la lecture d'un enregistrement l'ignore |
| `screen` | Référence d'un écran (`reservations:reservation-list`) : la liste reprend le filtre (`filter`), le tri par défaut (`sort`) et les chemins de recherche (`search`) du premier tableau de cet écran qui affiche l'entité, parmi ceux que l'utilisateur reçoit (un tableau réservé à d'autres rôles ne compte pas). L'utilisateur doit avoir accès à l'écran |

Réponse : `{ "items": [ … ], "page": 1, "size": 20, "total": 134 }`. Sans `sort`, l'ordre est celui de création.

Les pages sont numérotées **à partir de 1** : `page=1` est la première, `page=2` commence au rang `size`. Pour `page`, une valeur absente, nulle, négative ou illisible vaut 1 ; une valeur décimale est tronquée. Pour `size`, une valeur absente, nulle ou illisible (ou inférieure à 1 une fois tronquée) vaut 20, une valeur négative 1, une valeur au-delà de 200 vaut 200. Une page au-delà de la dernière rend `items` vide (avec le `total`). Il en va de même pour `/api/tasks` et `/api/notifications`. Une valeur se lit comme un nombre décimal (signe, fraction et exposant admis, blancs autour ignorés), écrit en chiffres ASCII : des chiffres d'une autre écriture (`١٢`, `５`) rendent la valeur illisible ; une valeur non finie (`Infinity`, `1e400`) est illisible ; une autre notation (`0x10`) et une page au-delà de 2⁵³ ne sont pas garanties. Un paramètre répété dans l'adresse (`size=1&size=2`) vaut sa **dernière** valeur, pour tous les paramètres de l'API.

Le filtre de l'appelant se **combine par ET** avec les filtres de droits : il ne peut jamais élargir ce que l'utilisateur voit. Un filtre ou un tri sur un attribut inconnu est refusé (`400`), sur un attribut illisible pour l'utilisateur aussi (`403`).

**Lecture du paramètre `filter`.** `filter=null` vaut l'absence de filtre (toute autre valeur littérale est un filtre constant : `filter=0` ne rend rien). Une chaîne qui contient le caractère U+0000 est refusée (`400`) : une base PostgreSQL ne peut pas la comparer. Un `filter` qui n'est pas du JSON se refuse à la lecture de la requête (`400`, « filter : expression JSON illisible »), comme un corps illisible : pour une liste, juste après l'entité inconnue (`404`) et **avant** le droit sur l'entité (`403`) ; pour une liste liée (`…/{id}/{relation}`), après ses propres contrôles, dans cet ordre : enregistrement visible, sinon `403` sans aucun droit sur l'entité (qu'il existe ou non) et `404` avec (un approbateur désigné d'un circuit de l'enregistrement le voit même sans rôle sur l'entité), relation vers plusieurs connue (`404`), relation lisible pour l'utilisateur sur cet enregistrement (`403`, « vous n'avez pas accès à « … » ») ; puis les contrôles d'une liste de l'entité cible. Un agrégat, lui, refuse d'abord sans rôle (`403`, avant toute lecture des paramètres, voir « Agrégat »). Un filtre lisible mais hors du sous-ensemble traduisible, même dans une sous-expression constante (`{"+": [1]}`), est refusé (`400`) après les contrôles des attributs cités ([`expressions.md`](expressions.md), « Sous-ensemble traduisible en requête »).

**Chemins à travers les relations.** Au-delà de son premier membre, un chemin (`fournisseur.evaluation`) est contrôlé sur chaque entité traversée par une relation vers un enregistrement. Si l'utilisateur a des rôles sur cette entité, le membre doit y être lisible par au moins un d'entre eux (par chacun pour un agrégat) ; s'il n'en a aucun, seuls une relation et l'attribut d'affichage de l'entité sont admis, ce que montre déjà le `_display` d'une relation (un chef de service sans rôle sur `rh-socle:Agent` lit `agent.nomComplet` et `agent.structure.libelle`, pas `agent.matricule`). Sinon : filtre ou tri refusé (`403`, le message nomme le chemin), chemin de `fields` omis de la réponse comme un attribut illisible. Un membre inconnu au-delà d'une relation, dans un filtre, est refusé (`400`, « « inconnu » n'est pas un attribut de « Fournisseur » »). Le contrôle se fait par entité, pas par enregistrement : un attribut lisible sur l'entité cible se lit à travers la relation même sur un enregistrement cible que les filtres de rôle cacheraient (limite connue, `docs/conception-agregats.md`, section 10), sauf si l'entité cible est **cloisonnée** : au-delà d'une relation vers une entité cloisonnée, rien ne se lit (voir « Cloisonnement par structure »). Un filtre ou un tri de l'appelant (liste, liste liée, agrégat) ne suit que des relations vers un enregistrement : une variable ou un chemin dont un segment, le premier compris, est une relation vers plusieurs (plusieurs-plusieurs, un-à-plusieurs, composition), `{"in": [id, {"var": "equipementsConcernes"}]}` ou `equipementsConcernes.1.libelle`, est refusé (`400`, « « equipementsConcernes » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un enregistrement »), après les contrôles des attributs cités ; sinon il lirait les cibles que la fiche cache (cloisonnement, décisions 9b et 9d). Ce contrôle porte sur le filtre et le tri de l'appelant.

### Agrégat

`GET /api/data/{module}/{Entité}/aggregate` regroupe les enregistrements que l'utilisateur voit et calcule des mesures par groupe. C'est ce qu'appellent les tableaux, indicateurs et graphiques agrégés des écrans (`docs/metamodele.md`, « Agrégats ») ; conception : `docs/conception-agregats.md`.

| Paramètre | Rôle |
|---|---|
| `group` | Colonnes de regroupement, séparées par des virgules (0 à 2) : un chemin (`agent.structure`), ou `day:`, `month:`, `year:` devant le chemin d'une date ou d'une date-heure |
| `measure` | Colonnes de mesure, séparées par des virgules (1 à 8) : `count`, ou `countDistinct:`, `sum:`, `avg:`, `min:`, `max:` devant un chemin |
| `filter` | Expression JSON Logic encodée dans l'URL, sous-ensemble traduisible, comme pour une liste ; une règle `filter` s'y appelle par `{"rule":"module:nom"}`. Combinée par ET avec les droits |
| `sort` | Colonnes de tri, séparées par des virgules, `-` devant pour décroissant ; chacune figure dans `group` ou `measure`. Par défaut : les regroupements, croissants |
| `limit` | Nombre de groupes rendus, de 1 à 500 (défaut : 500) |
| `source` | Facultatif : `steps` compte les étapes décidées des circuits au lieu des enregistrements (voir « Délais par étape ») ; toute autre valeur est refusée (`400`) |

Il n'y a pas de paramètre `screen` : l'agrégat tient tout entier dans ses paramètres, et quiconque lit l'entité peut agréger ce qu'il voit.

Réponse :

```json
{
  "entity": "conges:DemandeConge",
  "columns": [
    { "key": "agent.structure", "kind": "group", "path": "agent.structure", "label": "Structure", "type": "relation", "target": "rh-socle:Structure" },
    { "key": "count", "kind": "measure", "function": "count", "label": "Nombre", "type": "integer" },
    { "key": "sum:joursOuvres", "kind": "measure", "function": "sum", "path": "joursOuvres", "label": "Jours ouvrés (total)", "type": "integer" }
  ],
  "rows": [
    { "agent.structure": { "id": "5b0c…", "_display": "Service des études" }, "count": 1, "sum:joursOuvres": 2 },
    { "agent.structure": { "id": "8e41…", "_display": "Service logistique" }, "count": 2, "sum:joursOuvres": 9 }
  ],
  "total": 2,
  "truncated": false
}
```

- `columns` : les regroupements puis les mesures, dans l'ordre demandé. `key` est la colonne telle qu'écrite ; `kind` `group` ou `measure` ; `function` (mesure), `granularity` (regroupement avec granularité), `path` ; `label`, dans la langue de l'application (libellé du dernier membre ; « (mois) », « (jour) », « (année) » après une granularité ; `count` « Nombre » ; « (valeurs distinctes) », « (total) », « (moyenne) », « (minimum) », « (maximum) » après le libellé du membre mesuré) ; `type` du résultat (types du domaine, ou `relation` avec `target`) et selon lui `enum` (référence qualifiée), `currency`, `scale`. `scale` figure sur **toute** colonne `decimal` ou `amount` : l'échelle de l'attribut (`0` pour un décimal sans échelle déclarée, `2` pour un montant sans échelle), plus deux pour `avg`.
- `rows` : un objet par groupe, indexé par `key`. Valeurs comme dans un enregistrement (code d'énumération, `{ id, _display }` pour une relation, date `AAAA-MM-JJ`) ; une granularité est une chaîne (`2027`, `2027-02`, `2027-02-03`) ; un groupe vide vaut `null`.
- `total` : nombre de groupes avant `limit` ; `truncated` : `total` dépasse le nombre de rangées rendues.
- Sans regroupement, `rows` contient exactement une rangée, même sans aucun enregistrement (`{ "count": 0, "sum:joursOuvres": 0 }`), et `total` vaut 1.

**Comportement garanti** (toute cible ; vecteurs `tests/vecteurs/agregats.json`) :

1. Enregistrements : exactement ceux d'une liste de l'entité sans paramètre (non supprimés, visibles par un rôle ou par un circuit d'approbation dont l'utilisateur est approbateur), puis le filtre de l'appelant. Chaque enregistrement est lu par sa vue, attributs calculés compris.
2. Clé de groupe : la valeur du chemin (`null` si une étape est vide) ; une relation se groupe par identifiant ; une granularité d'une date-heure se calcule sur la date de l'instant **dans le fuseau de l'application**.
3. Mesures : les valeurs vides sont ignorées, sauf par `count`. `sum` d'aucune valeur vaut `0` ; `avg`, `min`, `max` valent `null` ; `countDistinct` compte les valeurs non vides distinctes. `sum` garde le type (et la devise) de l'attribut ; pour un `decimal` ou un `amount`, c'est la somme exacte arrondie à l'échelle `s` de sa colonne, de la même façon (un attribut calculé sans échelle déclarée : 1,25 + 1,25 → 3). `avg` est le quotient exact arrondi au plus proche à `s + 2` décimales (`s` : échelle de l'attribut, `0` pour un entier, `2` pour un montant sans échelle), à égale distance loin de zéro.
4. Tri : colonne par colonne ; valeurs vides **toujours à la fin**, quel que soit le sens ; textes à la française (insensibles à la casse et aux accents, puis par code de caractère) ; relation par son `_display` avec la même comparaison, puis par identifiant ; énumération dans l'**ordre de déclaration** de ses codes (différence voulue avec les listes : un graphique « par état » suit le workflow) ; booléen `false` avant `true` ; nombres, dates, instants et granularités dans leur ordre naturel. À égalité, les groupes restent rangés par leurs clés de regroupement croissantes.
5. Limite : les `limit` premiers groupes après le tri.

**Droits, « lisible partout ».** Un chemin cité par un regroupement, une mesure ou le filtre de l'appelant n'est permis que si son premier membre a un niveau autre que `none` pour **chacun** des rôles de l'utilisateur qui donnent accès à l'entité ; sinon `403`. C'est plus strict que pour une liste (un seul rôle suffit) : une somme combine des valeurs de nombreux enregistrements sans dire d'où elles viennent. Au-delà du premier membre, chaque entité traversée est contrôlée comme pour une liste (« Chemins à travers les relations », ci-dessus), mais « partout » : `group=fournisseur&measure=max:fournisseur.evaluation` est refusé (`403`) à qui ne lit pas `evaluation` par chacun de ses rôles sur `Fournisseur`. Le filtre d'une règle appelée n'est pas contrôlé (les règles voient tout), comme pour une liste.

**Contrôles, dans l'ordre** : entité inconnue (`404`) ; aucun rôle sur l'entité (`403`, avant toute lecture des paramètres) ; paramètres mal formés : colonne hors grammaire, plus de 2 regroupements, aucune mesure, plus de 8 mesures, colonne en double, `limit` hors de 1 à 500 (`400`) ; chemin inconnu ou qui traverse une relation vers plusieurs, type incompatible avec la fonction ou la granularité, tri sur une colonne absente de `group` et `measure` (`400`) ; attribut non lisible partout : premiers membres des colonnes et du filtre, puis colonnes au-delà du premier membre (`403`) ; attribut inconnu au premier membre du filtre (`400`) ; puis, chemin par chemin du filtre au-delà du premier membre, membre inconnu (`400`) ou non lisible partout (`403`) ; filtre non traduisible (`400`). Une cible de production qui calcule en mémoire (attribut calculé cité) refuse au-delà de 10 000 enregistrements candidats (`400`), comme pour une liste. Les messages nomment la colonne en cause.

### Ordre des contrôles en écriture

0. Entité inconnue (`404`), puis corps qui n'est pas un objet JSON, absent compris (`400`, « le corps de la requête est un objet JSON ») : ces deux contrôles passent **avant** les droits.
1. Droit sur l'entité (`403`, que l'enregistrement visé existe ou non), puis visibilité de l'enregistrement existant (`404`) et droit de le modifier ou de le supprimer (`403`).
2. État du workflow : hors des états modifiables (`editableStates`), l'enregistrement ne se modifie ni ne se supprime (`409`, `not-editable`).
3. Verrouillage optimiste : `409` (`conflict`) si le `_version` reçu ne correspond plus. Deux écritures simultanées avec le même `_version` ne passent pas toutes deux : la cible verrouille l'enregistrement (`SELECT … FOR UPDATE`) dès le contrôle 1 d'une modification ou d'une suppression, jusqu'à la fin de la transaction ; la seconde voit la version écrite par la première (`409`).
4. Attributs reçus : un attribut inconnu est refusé (`400`) ; un attribut en lecture seule pour l'utilisateur, calculé, ou portant l'état du workflow est refusé (`403`, `attribute-not-writable`) s'il change de valeur (une valeur mal formée change toujours).
5. Valeurs par défaut (création), puis validation : forme des valeurs reçues (`format`), types et options des attributs, contraintes du domaine, règles `validation` de l'entité, lignes des compositions. Toutes les erreurs sont renvoyées ensemble (`422`) : d'abord les valeurs mal formées (le membre garde alors sa valeur précédente, ou sa valeur par défaut, et aucune autre erreur n'est rendue sur lui), puis les autres erreurs de l'enregistrement, jugé avec ses lignes telles qu'elles ont été reçues, puis celles des lignes (chemin `lignes.2.quantite`). Sous concurrence, une cible à base garantit l'unicité d'un attribut `unique` par un index : de deux écritures simultanées de la même valeur, la seconde est refusée par `422` avec l'erreur `unique` sur cet attribut, même quand le conflit n'apparaît qu'à l'écriture en base (cette erreur est alors la seule rendue), jamais par `500`.
   - **Nombre de lignes au plus** (`maxItems` d'une composition, code `maxItems`) : jugé dès que la liste est écrite, sur ce qu'elle devient ; l'erreur porte sur la composition (« « Lignes » compte 12 lignes : 10 au plus »). Une ligne créée ou rattachée pour elle-même, par l'API de sa propre entité, est jugée sur la liste de son parent ; l'erreur porte alors sur le lien vers ce parent. Le schéma OpenAPI d'écriture annonce `maxItems`, et `/api/meta/app` le sert avec la relation.
6. Périmètre : l'enregistrement modifié doit rester visible et modifiable pour son auteur ; on ne peut pas le faire sortir de son propre périmètre (`403`).
7. Enregistrement, événements de cycle de vie, circuits d'approbation de l'état atteint ; les attributs calculés sont recalculés dans la réponse.

Suppression : refusée (`409`, `in-use`) si un autre enregistrement vivant y fait référence ; les enfants d'une composition sont supprimés avec leur parent.

### Cloisonnement par structure

Une entité **cloisonnée** (modèle résolu : `behaviors.dataScope`, capacité `dataScope/1` ; enfants d'une composition cloisonnée compris) ne montre à un rôle que les enregistrements dont la structure est dans sa portée (`moduleRoles[r].scope`), **et** que son filtre lui montre ; un rôle sans portée n'en voit rien. Le comportement complet est dans [`execution.md`](execution.md), « Cloisonnement par structure » ; ce qu'en voit un client :

- **Lecture** : un enregistrement hors de la portée de tous les rôles de l'utilisateur n'est pas visible : il manque à la liste, à la recherche, au calendrier, à l'export, aux agrégats (qui comptent exactement la liste), aux choix d'une relation et à `GET …/{id}/{relation}`, et `GET …/{id}` répond `404`, comme pour un identifiant inexistant.
- **Écriture** : une création hors portée, ou une modification qui fait sortir l'enregistrement de la portée, est refusée (`403`, « cet enregistrement sortirait de votre périmètre », contrôle 6 de « Ordre des contrôles en écriture »). Une **transition** dont l'état d'après (valeurs exigées et `set` des actions compris) n'est plus couvert par la portée d'aucun des rôles qui la permettent est refusée de même (`403`), après la validation de l'enregistrement dans son nouvel état, et rien n'est enregistré ; le système et l'accord d'un circuit ne sont pas contrôlés.
- **Valeur par défaut** : une relation directe vers les structures (cloisonnement par un seul segment) sans valeur par défaut déclarée prend, à la création, la structure de rattachement de l'utilisateur ; `…/defaults` la sert (`{ "id", "_display" }`).
- **Cible d'une relation écrite** (décision 9a) : une cible **nouvelle** d'une entité cloisonnée que l'auteur ne voit pas reçoit une réponse **identique, octet pour octet, à celle d'un identifiant inexistant** (`422`, `{ path, code: "reference" }`), à l'écriture comme aux validations à blanc (`…/validate`, `…/transitions/{t}/validate`, `/api/screens/…/validate`). Une cible déjà liée reste admise. Avec un `id`, `…/validate` répond `404` pour un enregistrement caché comme pour un identifiant inexistant.
- **Chemins** (décision 9b) : un chemin qui traverse une relation vers une entité cloisonnée (`equipement.libelle`, attribut d'affichage compris) ne se lit pas, même pour un rôle qui lit l'entité cible : sa suite est **omise** de `fields` (le lien lui-même et son `_display` restent servis) ; il est refusé en `403` dans un filtre, un tri ou une colonne d'agrégat, au rang des chemins au-delà du premier membre, avec le message d'un attribut illisible ; une **règle d'un filtre du client** (`filter={"rule": …}`) dont l'expression le traverse, de proche en proche, est refusée en `400` (« filtre : la règle « r » lit « x », au-delà d'une relation vers une entité cloisonnée ») ; la recherche `q` ne le parcourt pas. Un filtre ou un tri à travers une relation vers plusieurs est refusé en `400` (« Chemins à travers les relations »).
- **Plusieurs-plusieurs** (décision 9d) : une relation plusieurs-plusieurs vers une entité cloisonnée ne sert que ses cibles visibles ; à l'écriture, les cibles que l'utilisateur ne voit pas, qu'il n'a donc pas reçues, restent liées.
- **Désignations** (décision 9c) : les approbateurs, escalades et destinataires désignés par un rôle, et `roleMembers`, sont réduits aux porteurs dont la portée couvre l'enregistrement : `GET /api/tasks` et `canDecide` le reflètent, et un approbateur dont la portée ne couvre plus l'enregistrement ne décide plus (`403`).
- Sans entité cloisonnée dans le modèle, rien de cela ne s'applique.

### Délais par étape

`GET /api/data/{module}/{Entité}/aggregate?source=steps&…` : le même agrégat, dont chaque unité comptée est une **étape décidée** d'un circuit d'approbation de l'entité, accord ou refus, à chaque tour. Une étape passée ou encore attendue n'est pas comptée. Les étapes sont celles des enregistrements que l'utilisateur voit, lues dans leur historique. Conception : [`conception-rapports.md`](conception-rapports.md), R6.

`group`, `measure` et `filter` citent les membres de l'enregistrement, avec leur valeur d'aujourd'hui, et ceux de l'étape :

| Membre | Type | Valeur |
|---|---|---|
| `step` | texte | Libellé de l'étape : celui du modèle en service si l'étape a un nom (`name`), sinon celui gardé par l'historique |
| `circuit` | texte | Libellé du circuit, de même |
| `outcome` | texte | « Accord » ou « Refus » |
| `round` | entier | Tour du circuit, comme dans `_history` |
| `openedAt`, `decidedAt` | date-heure | Instant où l'étape est devenue attendue, et celui de la décision |
| `duration` | décimal, 2 décimales | Heures écoulées entre les deux, nuits et jours non ouvrés compris ; `null` si l'ouverture est inconnue (l'étape compte dans `count`, pas dans les autres mesures) |

- Deux étapes de même libellé sont réunies, sauf si `circuit` est aussi un regroupement.
- `duration` est arrondie avant d'être agrégée ; sa moyenne garde deux décimales. Sa colonne porte `"unit": "hours"` : l'interface écrit « 3 j 4 h » (un jour y vaut 24 heures), un export garde le nombre et ajoute « , en heures » au titre.
- **Droits** : les membres d'une étape se lisent avec l'enregistrement, comme son historique ; ceux de l'enregistrement gardent la règle « lisible partout ». La personne qui a décidé n'est pas un membre : `by` est refusé (`400`), dans un regroupement comme dans un filtre.
- **Refus `400`** : entité sans circuit d'approbation ; membre de l'entité qui porte le nom d'un membre d'une étape.

### Export d'un tableau

`GET /api/screens/{module}/{écran}/export` : un tableau d'un écran, liste ou synthèse, tel que l'utilisateur le voit, toutes pages comprises ([`conception-rapports.md`](conception-rapports.md), R1 à R5). C'est ce qu'appelle un bouton `"operation": "export"`.

| Paramètre | Rôle |
|---|---|
| `format` | `xlsx` (défaut), `csv`, ou `values` : les valeurs canoniques en JSON ; toute autre valeur : `400` |
| `table` | `id` du tableau ; absent : la première liste de l'écran, à défaut sa première synthèse. Un tableau de lignes liées (`relation`) ne s'exporte pas |
| `filter`, `q`, `sort` | Les choix de l'utilisateur, avec la grammaire de la liste ou de l'agrégat ; `q` sur une synthèse : `400`. `filter` se combine par « et » avec celui du tableau ; `sort` remplace son tri |

- **Lignes et colonnes** : celles de l'écran que reçoit l'utilisateur (`/api/meta/app`), avec les mêmes droits, la même portée et le même filtre que la liste ou l'agrégat. Une colonne qu'il ne lit pas est absente. La requête ne choisit jamais une colonne. Une condition d'affichage (`when`) sur le tableau est sans effet : elle présente l'écran, elle ne protège rien.
- **Refus** : écran inconnu, ou sans tableau de cet `id` pour cet utilisateur, `404` ; écran fermé, ou aucune colonne lisible, `403` ; plus de 20 000 lignes ou de 100 colonnes, `422` de code `export-too-large`, dont le `detail` donne les deux nombres. Rien n'est jamais coupé en silence. Une synthèse n'est pas limitée à 500 groupes ; un tableau qui déclare `limit` garde sa limite.
- **Fichier** : `Content-Disposition` porte le nom (`<titre de l'écran> <AAAA-MM-JJ>.xlsx`), `Cache-Control: no-store`. Le classeur a deux feuilles, « Données » et « À propos » (application, écran, date, personne, filtres en clair, nombre de lignes). Le CSV a le contenu de « Données » : point-virgule, marque d'ordre des octets, formules neutralisées.
- **`format=values`** : `{ "format": "defar-tableau/1", "screen", "title", "table", "columns": [{ "key", "label", "type", "scale"?, "currency"?, "kind"? }], "rows": [[…]], "total", "limit"?, "filters": ["…"] }`. `type` vaut `text`, `integer`, `decimal`, `amount`, `date`, `datetime`, `time` ou `boolean` ; une énumération et une relation sont leur libellé ; une date-heure est locale au fuseau de l'application, à la minute (`2027-02-03T09:05`). C'est la forme que comparent les vecteurs, les scénarios et les contrôles, jamais les octets d'un fichier.

Un serveur qui sait exporter l'annonce par `"exports": ["xlsx", "csv"]` dans `/api/meta/app`. Sans cette clé, le client écrit son propre CSV dans le navigateur.

## Workflow

| Méthode et chemin | Effet |
|---|---|
| `POST /api/data/{module}/{Entité}/{id}/transitions/{transition}` | Déclenche une transition → l'enregistrement (ou `{ "id" }` s'il n'est plus visible pour l'appelant) |
| `POST /api/data/{module}/{Entité}/{id}/transitions/{transition}/validate` | Validation à blanc, même corps : mêmes contrôles, puis tout est annulé (rien n'est enregistré, aucun événement ni notification, un accord d'approbation n'est pas compté) → `200` `{ "errors": [...] }` |
| `GET /api/tasks` | Étapes d'approbation en attente pour l'utilisateur courant (`page`, `size`), les plus anciennes d'abord |
| `GET /api/tasks/count` | `{ "count": 3 }` |

Corps d'une transition : `{ "values": { "commentaire": "Salle indisponible" }, "_version": 3 }`. `values` ne porte que les attributs exigés par la transition (`requires`) ; ils sont enregistrés avec elle. Tout autre attribut est refusé (`400`). Un corps absent ou `null` vaut `{}` ; un corps qui n'est pas un objet est refusé (`400`), après l'entité inconnue (`404`) et avant les droits.

Contrôles, dans l'ordre : enregistrement visible, sinon `403` sans aucun droit sur l'entité (que l'enregistrement existe ou non) et `404` avec ; un approbateur désigné d'un circuit de l'enregistrement le voit, même sans rôle sur l'entité ; transition connue (`404`) ; état de départ (`409`, `transition-not-available` ; le message ne nomme l'état que pour qui lit l'attribut d'état, sinon « … n'est pas possible dans l'état actuel ») ; permission (`403`, `transition-forbidden`) ; `_version` (`409`, `conflict`) ; garde `when` (`409`, `transition-not-available`, avec la règle en cause dans `errors`) ; attributs exigés renseignés (`422`) ; puis validation de l'enregistrement dans son nouvel état (`422`) ; puis, pour une entité cloisonnée, l'état d'après doit rester dans la portée d'un des rôles qui permettent la transition (`403`, « cet enregistrement sortirait de votre périmètre », voir « Cloisonnement par structure »).

La validation à blanc rend dans `errors` ce qui serait refusé en `422` ; les autres refus (`400`, `403`, `404`, `409`) restent des refus, que `_allowed` permet d'anticiper. Une interface l'appelle avant de déclencher, comme `…/validate` avant d'écrire.

### Création suivie d'une transition

`POST /api/data/{module}/{Entité}?transition={t}` crée l'enregistrement puis déclenche la transition `t` sur lui, **dans une seule transaction** : c'est le « Soumettre » d'un formulaire de création ou d'un assistant. Un paramètre `transition` absent ou vide vaut une création simple. Contrôles, dans l'ordre :

0. Entité inconnue (`404`), corps qui n'est pas un objet (`400`), puis `transition` qui ne nomme aucune transition des workflows de l'entité (`400`) : avant le droit de créer.
1. Contrôles 1 à 6 de la création (« Ordre des contrôles en écriture »), valeurs par défaut comprises. Les attributs exigés par la transition (`requires`) se donnent dans le corps, et la création les écrit.
2. Transition sur l'enregistrement créé : état de départ qui ne contient pas l'état initial (`409`, `transition-not-available`) ; transition soumise à approbation (`403`, `transition-forbidden` : son circuit ne peut pas s'ouvrir sur un enregistrement qui n'existait pas), puis permission comme pour toute transition (`403`, `transition-forbidden`) ; garde `when` (`409`, `transition-not-available`, avec la règle dans `errors`) ; attributs exigés renseignés (`422`) ; validation dans le nouvel état (`422`).
3. Effets de la transition : `set`, ouverture des circuits d'approbation de l'état atteint, notifications, `emit`.

Au moindre refus, **rien n'est créé**. Réponse `201` : l'enregistrement après la transition, ou `{ "id" }` s'il n'est plus visible pour l'appelant. Les événements sont livrés après la transaction : celui du cycle de vie de la création, puis ceux de la transition.

`POST /api/data/{module}/{Entité}/validate?transition={t}` joue le tout, puis annule : il rend dans `errors` ce qui serait refusé en `422` ; les autres refus (`400`, `403`, `409`) restent des refus, comme pour la validation à blanc d'une transition. Il n'émet ni événement ni notification. Avec un `id`, `transition` est refusé : `400` si l'enregistrement est visible (un enregistrement existant se modifie, puis sa transition se valide à part, `…/{id}/transitions/{t}/validate`), `404` sinon, caché ou inexistant, avec la même réponse (décision 9a du cloisonnement). Il n'y a pas de `PATCH …?transition`.

Transition avec circuit d'approbation : elle n'est déclenchée que par les approbateurs de l'étape en cours. Chaque appel enregistre l'accord de l'appelant ; l'enregistrement ne change d'état qu'à l'accord de la dernière étape. La réponse porte `_approval` à jour. La transition de rejet du circuit (`onReject`) est ouverte aux mêmes approbateurs.

Une tâche :

```json
{
  "id": "…", "entity": "reservations:Reservation", "record": { "id": "…", "_display": "Point projet SI" },
  "transition": "valider", "transitionLabel": "Valider", "reject": "rejeter",
  "step": "Chef de service", "since": "2027-01-04T08:00:00Z", "dueAt": "2027-01-06T08:00:00Z", "late": false,
  "screen": "reservations:reservation-detail",
  "structure": { "id": "…", "_display": "Antenne logistique du site Nord" }
}
```

`reject` : la transition de rejet, ou `null`. `dueAt` : l'échéance de l'étape, la même que dans `_approval`, présente seulement si l'étape déclare un délai. `late` : l'échéance est atteinte (`false` pour une étape sans délai). `screen` : l'écran où traiter la tâche (formulaire de l'entité), ou `null`. `structure` ([`conception-structure-des-taches.md`](conception-structure-des-taches.md)) : pour une entité cloisonnée, la structure de l'enregistrement au moment de la lecture, `null` s'il n'en a pas ; clé absente pour une entité non cloisonnée, ou si la personne ne lit pas le chemin de cloisonnement (mêmes droits que `fields=demandeur.structure` sur la fiche).

### Historique

`GET /api/data/{module}/{Entité}/{id}/_history` (`page` à partir de 1 ; `size`, 50 par défaut, 200 au plus ; `order` et `kind`, plus bas) rend `{ "items", "page", "size", "total" }` : le journal des actes du cycle de vie de l'enregistrement, **le plus ancien d'abord**, dans l'ordre où le moteur les a écrits. Il est tenu pour toute entité qui a un workflow (`404` pour une autre), en ajout seul, chaque entrée écrite dans la transaction de l'acte. Il est permis à **qui lit l'enregistrement**, par la même règle que `GET …/{id}` (`404`, ou `403` sans aucun droit sur l'entité), ancien approbateur et portée compris ; un enregistrement supprimé n'a plus d'historique lisible (`404`). `_approval` ne change pas.

Deux paramètres facultatifs ([`conception-suivi-contrat.md`](conception-suivi-contrat.md), E6) : `order` (`asc` par défaut, ou `desc`, la plus récente d'abord : l'inverse exact de l'ordre d'écriture, appliqué avant la pagination) et `kind` (une ou plusieurs sortes parmi `created`, `transition`, `step`, `closed`, `migrated`, séparées par des virgules, espaces tolérés ; le filtre s'applique avant la pagination et `total` ne compte que les entrées retenues). Une valeur inconnue, ou `kind` vide, est refusée (`400`, `bad-request`) avant tout contrôle d'accès, même sur un identifiant inexistant.

Une entrée :

```json
{ "kind": "transition", "transition": "refuser", "transitionLabel": "Refuser", "from": "SOUMISE", "fromLabel": "Soumise", "to": "A_CORRIGER", "toLabel": "À corriger",
  "values": { "motifRefus": "Quantité à préciser" }, "at": "2027-01-04T08:00:00Z", "by": { "login": "A002", "label": "Yann Fictif" }, "source": "engine" }
```

- `kind` : `created` (création), `transition` (transition franchie, par une personne, le dernier accord d'un circuit ou le système), `step` (étape d'un circuit décidée ou passée), `closed` (circuit clos), `migrated` (état retiré par une mise à jour de l'application : l'enregistrement a changé d'état sans transition ; seulement dans une application en service).
- Champs propres : `transition`, `transitionLabel`, `from`, `fromLabel`, `to`, `toLabel`, `values` pour `transition` ; `circuit`, `circuitLabel`, `run` (l'identifiant du circuit ouvert, qui distingue les tours d'un même circuit), `round` (le tour, comme dans `_approval`, calculé à la lecture), `step` (nom de l'étape, s'il est déclaré), `rank` (à partir de 1), `stepLabel`, `openedAt` (instant où l'étape est devenue attendue), `outcome` (`approved`, `rejected`, `skipped`), `values` (valeurs de l'accord) pour `step` ; `circuit`, `circuitLabel`, `run`, `round`, `outcome` (`approved`, `rejected`, `cancelled`), `closedBy` (la transition qui a clos le circuit, `deleted`, ou `update` pour une mise à jour de l'application) pour `closed` ; `from`, `fromLabel`, `to`, `toLabel` pour `migrated`.
- `roles` (`[{ "name": "module:rôle", "label" }]`, avant `values`) sur `created`, `transition`, `step` et la clôture d'une suppression : les rôles au titre desquels la personne a agi, figés à l'acte. Absent s'il n'y en a pas (système, personne désignée par une règle) ou si l'entrée est antérieure à ce champ ([`execution.md`](execution.md), « Rôle exercé »).
- Champs communs, en dernier : `at`, `by` (`{ "login", "label" }` figés à l'acte ; `{ "login": null, "label": "Système" }` pour le système, qui passe aussi les étapes sans objet), `source` (`engine`, ou `reconstitue` pour une entrée reconstituée, une fois, par la migration qui a ajouté l'historique à une base existante : seulement `step` et `closed` de circuits déjà clos, sans `values` ; `closedBy` y manque pour un circuit annulé ; `import` pour une création par une reprise ; `update` pour ce qu'une mise à jour a fait, au nom de `{ "login": null, "label": "Mise à jour 0.2.0" }`).
- `action`, `actionLabel` : sur `created` et `transition`, l'action en phrases qui a fait l'acte, le cas échéant ; `by` est la personne dont le geste l'a lancée, ou le système.
- Les libellés et le nom de la personne sont **figés** à l'acte. `values` reprend les attributs exigés (`requires`) de la transition (dont le motif d'un refus) ou de l'accord, lus sur l'enregistrement ; chaque valeur est filtrée par le niveau de lecture du membre comme dans la fiche, et un enregistrement lié est servi comme dans la fiche, `{ "id", "_display" }`, même supprimé depuis (une plusieurs-plusieurs ne garde que ses cibles vivantes et visibles) ; `values` est omis s'il ne reste rien.
- Ordre d'écriture (celui de la référence, [`execution.md`](execution.md), « Historique », que toute cible reproduit) :
  - création : `created`, puis les étapes passées des circuits ouverts par l'état initial, puis une transition demandée par `?transition=` ;
  - accord qui ne termine pas le circuit : `step approved` (une par étape où l'approbateur était attendu), puis les étapes suivantes passées (`step skipped`, par le système) ;
  - dernier accord : `step approved`, puis les étapes passées par l'avancée (en `parallel` `quorum: any`, celles restées en attente), puis `transition`, puis `closed approved` ;
  - refus : `transition` (avec son motif), puis `step rejected` pour les seules étapes où l'auteur du refus était attendu (aucune s'il ne l'était pas), puis `closed rejected` ;
  - autre transition qui sort de l'état du circuit (une annulation, par exemple) : `transition`, puis `closed cancelled` ;
  - suppression : `closed cancelled` avec `closedBy: "deleted"`.

  Une étape encore attendue quand le circuit est clos par une autre transition ou une suppression n'a pas d'entrée. Un enregistrement chargé (jeu d'essai, données de référence, `given`) n'a pas d'entrée pour ce qui précède son chargement, ni pour les étapes passées à l'ouverture d'un circuit pendant ce chargement.

### Journal des modifications

Servi si le modèle requiert `changes/1` ([`conception-journal-probant.md`](conception-journal-probant.md) ; [`execution.md`](execution.md), « Journal des modifications »). Les deux routes rendent `{ "items", "page", "size", "total" }` (`size` : 50 par défaut, 200 au plus), les plus anciennes d'abord, ou l'inverse exact avec `order=desc`. `kind` filtre avant la pagination : `created`, `updated`, `deleted` pour un enregistrement ; `deleted`, `exported` pour une entité. Une autre valeur : `400`, avant le contrôle d'accès.

```json
{
  "kind": "updated", "entity": "acces:Equipement",
  "record": { "id": "…", "key": null, "label": "Échelle" },
  "values": [
    { "name": "libelle", "label": "Libellé", "before": "Échele", "after": "Échelle" },
    { "name": "structure", "label": "Structure", "before": { "id": "…", "label": "Antenne sécurité Nord" }, "after": { "id": "…", "label": "Antenne logistique Nord" } }
  ],
  "roles": [{ "name": "acces:gestionnaire-materiel", "label": "Gestionnaire des moyens du site" }],
  "at": "2026-12-22T09:30:00", "by": { "login": "N102", "label": "Yann Exemple" }, "source": "user"
}
```

- `values` : absent d'une création et d'une suppression logique ; `before` seul à la suppression d'un enregistrement qui disparaît ; `{ "name", "label", "concealed": true }` pour une valeur tue. Un fichier vaut `{ "name", "sha256" }`, une liste de liens `[{ "id", "label" }]`.
- `parent` : `{ "entity", "id", "label" }`, sur l'entrée d'une ligne contenue.
- `transition` et `transitionLabel`, `onBehalfOf`, `roles` : quand ils ont un sens, comme dans l'historique.
- `source` : `user`, `system`, `reaction` (avec `subscription`), `action` (avec `action` et `actionLabel` : une action en phrases, au nom de la personne dont le geste l'a lancée) ou `import` (avec `import`, `importLabel` et `run`).
- Une entrée `exported` n'a pas de `record` : `screen`, `screenLabel`, `format`, `lines`, `filters` (`[{ "name", "label" }]`) et `search`.
- `request` : la référence de la requête (`X-Request-Id`), quand la cible en rend une.
- `/api/meta/app` : `changes: true` sur une entité dont l'utilisateur lit le journal, et `entityChanges: true` s'il lit aussi ses suppressions et ses exports. L'OpenAPI décrit alors les deux routes et le schéma `EntreeModification`.

## Notifications et fichiers

| Méthode et chemin | Effet |
|---|---|
| `GET /api/notifications` | Notifications de l'utilisateur dans l'application, les plus récentes d'abord (`page`, `size`, `unread=true`) |
| `GET /api/notifications/count` | `{ "count": 2 }` : notifications non lues |
| `GET /api/notifications/{id}` | Une notification de l'utilisateur, tous canaux (celle du seul canal `email` aussi, que la liste ne montre pas) ; celle d'un autre : `404`. Le lien d'un courriel y mène par la page `/notifications/<id>` du client |
| `POST /api/notifications/{id}/read` | Marque comme lue → `204` |
| `POST /api/files` | Dépose un fichier → `201` `{ "id", "name", "size", "contentType" }` |
| `GET /api/files/{id}` | Télécharge, si l'utilisateur a déposé le fichier ou peut lire un enregistrement qui le référence dans un attribut qu'il lit, approbateur sans rôle sur l'entité compris (sinon `404` « fichier inconnu », comme un fichier absent) ; en-tête `Content-Disposition: inline; filename*=UTF-8''<nom encodé en pourcentage>` |

Une notification : `{ "id", "template": "reservations:reservation-validee", "label", "channels": ["inApp", "email"], "subject", "body", "entity", "record", "screen", "at", "read" }`. `record` est l'identifiant de l'enregistrement concerné et `screen` l'écran où l'ouvrir (ou `null`).

Dépôt d'un fichier : `multipart/form-data` avec le champ `file` et, pour contrôler `accept` et `maxSize`, les champs `entity` (référence qualifiée) et `attribute`. L'objet reçu en réponse est la valeur à donner à l'attribut. `accept` admet un type MIME, une famille (`image/*`) ou une extension (`.docx`). À l'écriture d'un enregistrement, un fichier que l'attribut ne porte pas déjà est contrôlé à son tour : `422`, code `format` « fichier inconnu » si la personne ne le lit pas, `format` ou `max` s'il sort de `accept` ou `maxSize`.

## Paramètres applicatifs

Routes servies **seulement si le modèle déclare au moins un paramètre** (rubrique `settings` du modèle résolu, capacité `settings/1`) ; sinon le chemin est inconnu (`404`, `not-found`), `/api/meta/app` n'a pas de clé `settings` et l'OpenAPI n'a ni chemin ni schéma de paramètre ([`conception-parametres.md`](conception-parametres.md), section 8).

| Méthode et chemin | Effet |
|---|---|
| `GET /api/settings` | Tous les paramètres, pour tout utilisateur connecté (les valeurs ne sont pas confidentielles) → `{ "items": [paramètre…] }`, dans l'ordre du modèle |
| `PUT /api/settings/{module}/{nom}` `{ "value", "_version"? }` | Modifie la valeur → `200` et le paramètre |
| `DELETE /api/settings/{module}/{nom}` `{ "_version"? }` | Ramène le paramètre à son défaut → `200` et le paramètre ; corps facultatif |
| `GET /api/settings/{module}/{nom}/history` | Journal de ce paramètre, le plus récent d'abord, paginé (`page`, `size`) → `{ "items": [{ "at", "by": { "login", "label" }, "before", "after", "reset" }], "page", "size", "total" }` ; exige le droit `write` (`403`) |

Un paramètre : `{ "id": "conges:seuilValidationDrh", "module", "name", "label", "description"?, "type", "default", "min"?, "max"?, "enum"? (énumération qualifiée), "unit"?, "value", "isDefault", "editable", "_version" }`. `value` est la valeur courante (le défaut tant qu'aucune n'est enregistrée ou après un retour au défaut) ; `editable` : un rôle de l'utilisateur a le droit `write` ; `_version` vaut `0` tant que le paramètre n'a jamais été changé, puis augmente de un à chaque changement effectif (retour au défaut compris). Dans le journal, `by` suit la forme des approbateurs (`{ "login", "label" }`, `{ "login": null, "label": "Système" }` pour un changement du système) ; `before` et `after` sont les valeurs effectives avant et après (le défaut pour un retour au défaut, `reset: true`). Une entrée où `before` et `after` sont égaux, avec `reset: false`, dit qu'un paramètre jusque-là à son défaut a été **fixé** à cette valeur : `isDefault` est passé à faux, et le paramètre ne suivra plus un défaut changé par une version suivante du modèle. C'est la seule entrée de cette forme, une valeur posée et renvoyée inchangée n'écrivant rien ; le client la présente comme telle.

**Ordre des contrôles en écriture** (`PUT`, `DELETE`), calqué sur celui des enregistrements :

1. paramètre inconnu (`404`) ;
2. corps qui n'est pas un objet JSON (`400`) ; pour `DELETE`, un corps absent vaut `{}` ;
3. droit `write` absent (`403`, `forbidden`) ;
4. `_version` reçu qui ne correspond plus (`409`, `conflict`) ; `_version` absent : pas de contrôle de version, comme pour un enregistrement. Une cible à base verrouille la ligne dès le contrôle 3 (`INSERT … ON CONFLICT DO NOTHING`, puis `SELECT … FOR UPDATE`) : de deux premiers `PUT` simultanés, le second rend `409`, jamais `500` ;
5. valeur (`PUT`) : mauvais type ou code inconnu (`422`, erreur `{ "path": "value", "code": "format" }`), hors des bornes (`422`, `{ "path": "value", "code": "range" }`). Types : `integer` (nombre entier), `decimal` et `amount` (nombre), `boolean`, `date` (`AAAA-MM-JJ`, date réelle), `enum` (un code de l'énumération) ; `null` est toujours refusé (`format`).

Une valeur et un `isDefault` inchangés rendent `200` sans écriture ni journal (la `_version` ne bouge pas) ; un `DELETE` sur un paramètre déjà au défaut aussi. Un changement est d'**effet immédiat** : la requête suivante, la réaction livrée ensuite, le passage suivant le lisent.

## Remplacements

Remplacer un approbateur absent ([`conception-remplacements.md`](conception-remplacements.md)). Routes servies **seulement si un circuit l'admet** (`delegation`, capacité `delegation/1`) ; sinon `404`, et ni `/api/meta/app` ni l'OpenAPI n'en parlent.

| Méthode et chemin | Effet |
|---|---|
| `GET /api/replacements` | Remplacements donnés et reçus par l'utilisateur, le début le plus récent d'abord (`page`, `size`). `scope=managed` : ceux qui touchent les modules dont il gère les remplacements (`403` s'il n'en gère aucun) |
| `POST /api/replacements` | Nomme un remplaçant → `201`. Corps fermé : `{ "replacement", "from", "to", "modules"?, "absent"? }` |
| `POST /api/replacements/{id}/stop` | Met fin à un remplacement en cours ou à venir : la personne absente, son remplaçant, ou un gestionnaire d'un des modules (`404` pour tout autre, `409` s'il est déjà terminé) |
| `GET /api/replacements/candidates?q=` | Personnes de l'annuaire dont le nom ou l'identifiant contient `q` (sans accents ni majuscules, deux lettres au moins, vingt résultats), nom et identifiant seulement ; ni soi-même, ni qui ne serait admis par aucun circuit de `modules` (noms séparés par des virgules, tous par défaut). `role=absent`, réservé au gestionnaire : la personne à remplacer, donc tout l'annuaire |

```json
{ "id": "…", "absent": { "login": "A004", "label": "Ibrahima Sow" }, "replacement": { "login": "A005", "label": "Mariama Ba" },
  "from": "2027-01-04", "to": "2027-01-15", "modules": null, "status": "active", "replacementAbsent": false,
  "createdBy": { "login": "A004", "label": "Ibrahima Sow" }, "createdAt": "2027-01-04T08:00:00Z", "canStop": true }
```

`from` et `to` sont inclus, dans le fuseau de l'application. `modules` : `null` pour tous. `status` : `upcoming`, `active`, `ended` ou `stopped` (avec `stoppedBy` et `stoppedAt`). `replacementAbsent` : le remplaçant est lui-même remplacé sur une partie de la période ; une interface avertit, rien ne l'interdit.

`absent` est réservé à qui gère les remplacements (rubrique `replacements` d'un rôle) : `403` sinon, ou pour un module qu'il ne gère pas ; sans `modules`, le remplacement vaut pour tous ceux qu'il gère. Refus `422`, par champ : `required` et `format` ; `from` `notInPast` ; `to` `after` (fin avant le début) et `max` (plus de 366 jours) ; `replacement` `reference` (inconnu), `self` (soi-même, ou le gestionnaire qui se nommerait), `noEffect` (aucun circuit visé ne l'admet), `unique` (déjà nommé pour la même personne sur une période et un module communs) ; `absent` et `modules` `reference`.

Ajouts aux réponses, présents seulement dans une telle application :

- `_approval.steps[]` : `onBehalfOf` (`{ "login", "label" }`, la personne remplacée) sur une étape décidée en remplacement ; `replacedBy` (liste de personnes) sur chaque approbateur attendu que quelqu'un peut remplacer aujourd'hui ;
- `GET /api/tasks` : `onBehalfOf`, absent si l'utilisateur est attendu en son nom ;
- historique : `onBehalfOf` sur les entrées `step` et `transition`, figé comme `by`, qui reste la personne qui a décidé ;
- `/api/meta/app` : `replacements`, `{ "modules": [{ "name", "label" }], "managed": ["…"] }`, les modules où un remplacement a un effet et ceux dont l'utilisateur gère les remplacements ;
- OpenAPI : ces routes (`remplacements`, `declarerRemplacement`, `candidatsAuRemplacement`, `arreterRemplacement`), les schémas `Remplacement` et `NouveauRemplacement`, et les champs ci-dessus.

## Documents

Documents d'un enregistrement ([`metamodele.md`](metamodele.md), « Documents d'un enregistrement » ; comportement détaillé dans [`execution.md`](execution.md), « Documents »), capacité `documents/1`.

| Méthode et chemin | Effet |
|---|---|
| `GET /api/data/{module}/{Entité}/{id}/_documents/{nom}` | Le document à la demande : `application/pdf`, `Content-Disposition` avec le nom `<nom>.pdf`, marqué « Document non définitif » au bas de chaque page, sans code de vérification ; rien n'est conservé. `?format=values` → ses valeurs canoniques en JSON (`format` inconnu : `400`). `404` si le document n'est pas un document de l'entité ou si l'enregistrement n'est pas visible (`403` sans aucun droit sur l'entité, comme la fiche) ; `403` si aucun des rôles qui voient l'enregistrement ne cite le document (rubrique `documents` de `roles.json`) ; `422` (`code: "document"`) si le rendu échoue |
| `GET /api/documents/verification/{code}` | Ouverte à tout utilisateur connecté : `{ "document", "label", "producedAt", "sha256" }` du document figé qui porte ce code, plus `"record": { "id", "label" }` si l'utilisateur lit l'enregistrement ; `404` pour un code inconnu ou mal formé. Le code se saisit sans souci de casse ni de tirets (`O` vaut `0`, `I` et `L` valent `1`) |

Un **document figé** (action `produce` d'une transition) n'a pas de route propre : il est la valeur de son attribut `file` (`{ "id", "name", "size", "contentType" }`) et se télécharge par `GET /api/files/{id}`, avec les droits de cet attribut. Ses octets ne sont jamais comparés d'une cible à l'autre ; ses **valeurs canoniques** le sont, jointes au PDF sous `valeurs.json` :

```json
{ "format": "defar-document-valeurs/1", "document": "materiel:bon-de-sortie", "template": "9c28d779…653f",
  "record": "0193…", "definitive": true, "producedAt": "2027-03-01T09:00:00Z",
  "fields": { "reference": "SORTIE-0001", "urgent": true, "priorite": "Haute", "visa_chef": "Ibrahima Sow",
              "issue_magasin": "Accord", "signature_demandeur": { "image": "c090b417…", "by": "A001" },
              "statut_document": "Document définitif", "code": "7K3D-Q9TA-M2XE", "cadre_reserve_magasin": null } }
```

Un **spécimen de signature** (attribut `image` `renderOnly`) se dépose par `POST /api/files` puis s'attache comme toute image ; il n'est ensuite servi à personne, même remplacé : `GET /api/files/{id}` rend `404`, déposant compris, et l'enregistrement le présente par `{ "name", "size", "contentType" }`, sans identifiant (schéma OpenAPI `FichierRenduSeul`). Un fichier qui a été un spécimen ne peut pas devenir la valeur d'un autre attribut `file` ou `image` (`422`, `format`, « fichier inconnu »). `by` d'une signature est le login de la personne consignée. Un `format` inconnu est refusé (`400`) avant tout contrôle de droits ; `_allowed.documents` n'est décrit dans le schéma `Permissions` que si une entité servie a des documents.

## Reprise de données

Reprises de données ([`metamodele.md`](metamodele.md), « Reprise de données » ; comportement détaillé dans [`execution.md`](execution.md), « Reprise de données »), capacité `import/1`. Les routes n'existent que si le modèle déclare une reprise. `{module}/{nom}` désigne une reprise (`imports` du modèle résolu) ; toute route demande que la session la cite dans la rubrique `imports` d'un de ses rôles (`403` sinon).

| Méthode et chemin | Effet |
|---|---|
| `GET /api/imports` | `{ "window": { "open", "until", "reason" }, "items": [{ "id", "label", "description"?, "entity", "source", "columns", "exemptions", "after", "lastApplied" }] }` : les reprises que la session peut lancer ; `window.reason` : le motif donné par l'exploitant à l'ouverture (`DEFAR_REPRISE_DE_DONNEES_MOTIF`), ou `null` ; `columns` : les colonnes que le fichier doit porter, chacune `{ "header", "member", "label", "type", "required" }` plus la conversion déclarée (`dateFormat`, `decimal`, `thousands`, `true`, `false`, `values`, `split`), `required` disant si la cellule peut rester vide ; `exemptions` : `[{ "kind": "notInPast", "member", "label" } \| { "kind": "rule", "rule", "label" }]` ; `after` : les reprises du même module dont elle cite l'entité par une relation reprise (à appliquer avant) ; `lastApplied` : `{ "at", "run", "counts" }` du dernier lot appliqué, ou `null` |
| `POST /api/imports/{module}/{nom}/check` | `multipart/form-data`, champ `file`. Contrôle à blanc → `201` et le lot `checked` (même avec des lignes refusées) : `{ "id", "import", "label", "entity", "status", "by": { "login", "label" }, "checkedAt", "appliedAt", "windowUntil", "file": { "sha256", "size", "lines" }, "model", "declaration", "plan": { "sha256" }, "counts": { "created", "updated", "unchanged", "rejected", "warnings" }, "columns": { en-tête: { "errors", "warnings" } }, "ignoredColumns", "exemptions" }` (`columns` : par colonne, le nombre de lignes qui y portent une erreur ou un avertissement) et la première page des lignes refusées ou à avertissement (`items`, `page`, `size`, `total`). `403` sans le droit d'écrire l'entité ou un membre repris ; `409 import-closed` fenêtre fermée ; `409 import-busy` (ci-dessous) ; `413 too-large` au-delà de 10 Mio ; `422` sur une erreur de lot (code `fichier-illisible`, `encodage`, `colonne-absente`…) |
| `GET /api/imports/{module}/{nom}/runs` | Lots de la reprise, du plus récent au plus ancien, paginés (`page`, `size`) |
| `GET /api/imports/{module}/{nom}/runs/{id}` | Le lot et ses lignes : sans `?outcome`, les lignes refusées et celles qui portent un avertissement ; `?outcome=rejected` (les seules refusées), `warnings` (celles qui portent un avertissement), `created`, `updated`, `unchanged` ou `all` ; `?column=<en-tête>` : seulement les lignes qui portent une erreur ou un avertissement sur cette colonne ; `page`, `size` (200 par défaut, 1 000 au plus). Une ligne : `{ "line", "outcome", "record"?, "errors"?, "warnings"?, "closedCorrection"? }` (`record` : l'enregistrement créé, modifié ou inchangé, ou celui qui existait déjà pour une ligne refusée ; une ligne créée ne le cite que dans un lot appliqué, jamais dans un lot contrôlé ni refusé), chaque remarque `{ "column"?, "path", "code", "message" }` ; `404` pour un lot inconnu |
| `POST /api/imports/{module}/{nom}/runs/{id}/apply` | `multipart/form-data` : le même fichier (`file`) et l'empreinte du plan confirmé (`plan`, `plan.sha256` du lot contrôlé). Application tout ou rien → `200` et le lot `applied`. `400` sans `plan` ; `403 import-not-yours` ; `409` : `import-applied`, `import-file-changed`, `import-stale`, `import-has-rejections`, `import-plan-changed` (`errors` : `{ "line", "planned", "outcome" }` au rejeu) ; `422 import-rejected` (une ligne refusée au rejeu ; `errors` : ces lignes) ; `409 import-closed` ; `409 import-busy` |
| `GET /api/imports/{module}/{nom}/runs/{id}/report` | Compte rendu en CSV (`text/csv`, UTF-8 avec marque d'ordre des octets, séparateur `;`) : `ligne;issue;nature;colonne;chemin;code;message`, une ligne par erreur ou avertissement, une ligne pour une ligne sans remarque ; aucune valeur de cellule |

Sur `check` et `apply`, `409 import-busy` : un autre lot de la même reprise est en cours de contrôle ou d'application (une cible à base le garde par un verrou sans attente ; la référence, qui traite une requête à la fois, ne le rend jamais). Rien n'est journalisé ; il suffit de recommencer.

La fiche d'un enregistrement d'une entité visée par une reprise porte `_import` : `null`, ou `{ "import", "label", "run", "outcome", "at", "by": { "login", "label" } }` de la dernière reprise qui l'a écrit (absent des listes). `/api/meta/session` porte `imports` (booléen : la session peut lancer au moins une reprise) quand le modèle en déclare. L'OpenAPI ne décrit les chemins et les schémas de reprise (`Reprise`, `LotDeReprise`, `LigneDeLot`) qu'à qui peut lancer une reprise, et ajoute `_import` (`MarqueDeReprise`) au schéma de lecture de chaque entité visée.

## Métadonnées

| Chemin | Contenu |
|---|---|
| `GET /api/meta/public` | Anonyme : `name`, `label`, `version`, `locale`, `designSystem` (absent si l'application n'en déclare pas, ici comme dans `app` de `/api/meta/app`), `auth` (`{ "mode": "oidc", "issuer", "clientId", "scope" }` — de quoi ouvrir une session par le parcours « code d'autorisation avec PKCE » — ou `{ "mode": "essai" }`), `trial` (vrai en mode essai, faux sinon), et `theme` si l'installation donne un thème d'organisation (`name`, `band`, `light`, `dark`, couleurs `#RRGGBB` ; [`conception-themes-organisation.md`](conception-themes-organisation.md)) : un réglage de l'exploitant, que `/api/meta/app` ne porte pas |
| `GET /api/meta/assets/{empreinte}` | Anonyme : le logo ou la police du système de design (`designSystem.logo` et `designSystem.font`), octets transportés avec leur type (`image/png`, `image/jpeg`, `font/ttf`, `font/otf`), `Cache-Control: public, max-age=31536000, immutable` ; seules les deux ressources que `designSystem` cite sont servies, toute autre empreinte (un gabarit, un fichier d'essai, une empreinte inconnue) rend `404` |
| `GET /api/meta/session` | Utilisateur courant : `id`, `login`, `label`, `description`, `roles` (applicatifs), `moduleRoles`, `userEntity`, `record` (`{ "id", "_display" }` de son enregistrement, ou `null`) |
| `GET /api/meta/app` | Le modèle **vu par l'utilisateur courant** : `format` (`defar-meta/1`), `app`, `modules`, `menu`, `features`, `screens`, `entities`, `enums`, `workflows`, et `settings` si le modèle déclare des paramètres applicatifs |
| `GET /api/openapi.json` | Le document OpenAPI 3.1 de l'application **vu par l'utilisateur courant** (voir plus bas) |

Dans `/api/meta/session` :

- `id` : l'identifiant du persona à l'essai, l'identifiant de connexion en production ;
- `label` : le nom à afficher pour l'utilisateur, le même que dans `_audit` et les approbateurs : le texte d'affichage (`_display`) de son enregistrement dans l'entité des utilisateurs (`userEntity`) ; **sans fiche** (`record` vaut `null`, ou l'application n'a pas d'entité des utilisateurs), le libellé de l'annuaire, c'est-à-dire le `label` du persona à l'essai ou la revendication `name` du jeton en production, et à défaut l'identifiant de connexion ;
- `description` : le libellé de l'annuaire, tel quel (`label` du persona, revendication `name` du jeton, à défaut l'identifiant de connexion) ; à l'essai il décrit le persona (« Awa Diop, agent du service des études ») et peut servir d'infobulle.

`/api/meta/app` est ce qui permet à une interface générique d'afficher l'application sans code propre à celle-ci : le serveur y retire les fonctionnalités, écrans, composants (`roles`), entités et attributs auxquels l'utilisateur n'a pas droit, ainsi que les composants agrégés qu'il ne pourrait pas calculer (entité sans accès, attribut cité qui n'est pas lisible partout : l'interface ne montre pas un composant qui répondrait `403`). Forme : celle du modèle résolu (`docs/modele-resolu.md`), réduite, avec :

- pour chaque entité : `access` (`read` ou `write`), `create`, `update`, `delete` (booléens : ce que ses rôles permettent, avant tout filtre) ;
- l'entité des lignes d'une composition est servie avec son parent, au niveau d'accès de la composition, même si aucun rôle ne la cite ; elle porte alors `compositionOf` (`module:Parent.composition`), et le lien vers le parent n'y figure pas (les lignes ne se lisent et ne s'écrivent qu'à travers le parent) ;
- pour chaque attribut ou relation : `access` (`read` ou `write`) ; un attribut calculé porte `computed: true` (son expression n'est pas servie) ; une valeur par défaut calculée n'est pas servie (on la demande à `/defaults`) ;
- pour chaque workflow : `id`, `label`, `entity`, `stateField`, `initial`, `final`, `editableStates`, et ses transitions (`id`, `label`, `from`, `to`, `requires`, `approval`, `reject`, et `bulk: true` si l'analyste permet de la faire sur plusieurs enregistrements à la suite, absent sinon : une indication pour l'écran, jamais un droit, chaque enregistrement gardant sa requête) ;
- pour une entité qui a des documents : `documents`, `[{ "name", "label" }]` dans l'ordre du modèle (tous les documents de l'entité ; ce que l'utilisateur obtient sur un enregistrement se lit dans son `_allowed.documents`) ;
- `exports` : les formats de l'export d'un tableau (`["xlsx", "csv"]`, « Export d'un tableau ») ; absent d'un serveur qui n'exporte pas ;
- `settings` (dernière clé, présente seulement si le modèle déclare des paramètres applicatifs) : la liste des paramètres que l'utilisateur peut modifier (`["conges:seuilValidationDrh"]`, dans l'ordre du modèle, éventuellement vide) ; elle décide de l'entrée de menu de la page `/parametres` du client. Les valeurs se lisent par `GET /api/settings`.

Forme exacte (une seconde cible la compare en boîte noire à la référence) :

- `app` ne garde que `name`, `label`, `version`, `locale` et `designSystem` (absent s'il est vide) : ni `description`, ni `target`, ni `auth` ;
- `icons` : dessins des icônes de l'application, recopiés du modèle résolu, les mêmes pour tous ; un client n'écrit que les balises et les attributs qu'il connaît, et un nom sans dessin garde le repli du client ([`icones.md`](icones.md)) ;
- dans `designSystem` (ici comme dans `/api/meta/public`), `logo` et `font` sont des chemins sur le serveur de l'application, `/api/meta/assets/<empreinte>`, jamais une URL d'un autre site ; les autres jetons (`theme`, `primaryColor`, `secondaryColor`) sont servis tels quels. Le document OpenAPI ne décrit la route `/api/meta/assets/{resource}` (opération `ressourceDuTheme`, `security: []`, réponse `200` en `image/png`, `image/jpeg`, `font/ttf` ou `font/otf`, `format: binary`) que si le modèle cite un logo ou une police ;
- `entities` : d'abord les entités qu'un rôle de l'utilisateur ouvre, dans l'ordre du modèle, puis les lignes de composition, dans l'ordre où on les rencontre en parcourant en largeur les entités déjà servies ; une entité porte `referenceList` seulement s'il est vrai, ni `constraints` ni `validations` ; les lignes de composition n'ont pas de `workflows` ;
- `enums` : les énumérations citées par un membre servi, dans l'ordre de leur première citation (entités dans l'ordre ci-dessus, membres dans l'ordre du modèle), puis celles des paramètres applicatifs de type `enum` qui n'y sont pas encore, dans l'ordre du modèle : tout utilisateur connecté lit les paramètres, et la page `/parametres` du client écrit leurs libellés ;
- une transition ne porte `approval` que s'il n'est pas nul, et `reject: true` que si elle est le `onReject` d'un circuit du workflow ;
- dans `/api/meta/session`, `moduleRoles` suit l'ordre des rôles applicatifs puis de leurs `includes` (sans doublon), sans tri ; un rôle de module réservé à une structure (`for`, capacité `organization/1`) n'y figure que si l'utilisateur y est rattaché au moment de la requête, et il en va de même de tout ce que ces rôles ouvrent (métadonnées, OpenAPI, données, tâches, paramètres) ([`execution.md`](execution.md), « Rôles réservés à une structure »).

### Conditions d'affichage

Un composant d'écran peut porter `when`, le nom d'une règle de type `condition` : il n'est affiché que si elle est vraie. C'est le serveur qui l'évalue, sur ce que l'utilisateur est en train de saisir :

| Méthode et chemin | Effet |
|---|---|
| `POST /api/screens/{module}/{écran}/conditions` | Corps : les valeurs en cours de saisie (avec `id` pour un enregistrement existant, dont les autres valeurs sont reprises). → `{ "conditions": { "module:règle": true }, "computed": { "total": 300000 } }` : `conditions` pour chaque règle citée par un `when` de l'écran ; `computed`, absent s'il n'y a rien à dire, pour chaque membre calculé que l'écran montre (voir « Calculs sur la saisie »). Contrôles : écran inconnu (`404`), fonctionnalité fermée (`403`), corps qui n'est pas un objet (`400`) ; avec un `id` non nul (de quelque type qu'il soit), l'enregistrement doit exister et être visible de l'utilisateur, sinon refus comme une lecture : `403` sans aucun droit sur l'entité (qu'il existe ou non), `404` avec (les conditions d'un enregistrement caché en diraient le contenu) ; un approbateur d'un circuit de l'enregistrement le voit, même sans rôle sur l'entité ; un écran sans `when` ni membre calculé ne lit rien et rend `{ "conditions": {} }` |

Une valeur illisible (saisie en cours) est tenue pour vide. Un écran sans `when` ni membre calculé rend `{ "conditions": {} }` : l'interface n'a pas besoin d'appeler.

**Compositions.** Le corps peut porter les lignes en cours de saisie d'une composition (`"lignes": [ { … }, … ]`, comme pour une création). Elles **remplacent**, pour l'évaluation, les lignes de l'enregistrement, et les attributs calculés (le total d'une demande) sont évalués sur elles ; un membre de ligne non reçu prend sa valeur par défaut, comme à la création (de même pour un membre non reçu d'un enregistrement neuf). Sans cela, une condition qui lit un total vaudrait faux pendant toute une création (l'étape « Devis » d'un assistant ne s'afficherait jamais). Rien n'est enregistré.

**Calculs sur la saisie.** `computed` donne, sur ce même brouillon, la valeur des membres calculés que montre l'écran : ceux que cite le `bind` d'un composant (un texte, pas une liste de colonnes) ou `header.values`. Seulement ceux que l'utilisateur lit : sur l'enregistrement existant, ou par un rôle qui crée l'entité pour un neuf. Un calcul qui échoue sur une saisie incomplète est omis. `computed` est absent si aucun membre n'est à rendre, et aussi dès qu'une cible **nouvelle** du brouillon, lignes reçues comprises, n'est pas de celles que l'utilisateur pourrait écrire (décision 9a du cloisonnement) : un calcul ne dit rien d'un enregistrement que l'écriture refuserait de citer. Il rend donc ce que l'utilisateur lirait après avoir enregistré, rien de plus.

### Valeurs par défaut

`GET /api/data/{module}/{Entité}/defaults` → les valeurs par défaut de chaque membre servi (relation vers un : `{ "id", "_display" }`), et `_allowed`, les permissions d'un enregistrement **neuf, à l'état initial** :

```json
{ "objet": null, "urgence": "NORMALE", "statut": "BROUILLON", "demandeur": { "id": "…", "_display": "Awa Diop" },
  "_allowed": { "create": true, "transitions": ["soumettre"],
                "unavailable": { "viser": { "code": "state", "message": "Impossible dans l'état « Brouillon »" } } } }
```

- `transitions` : les transitions dont l'état de départ contient l'état initial de leur workflow, **sans approbation**, que les rôles de l'utilisateur permettent (un des rôles de la transition parmi ceux qu'il a sur l'entité ; sans rôles déclarés, un rôle qui peut modifier l'entité). Les gardes **ne sont pas évaluées** : elles le seront sur la saisie, par `…/validate?transition`. Un bouton de transition peut ainsi s'afficher dès la création, dans un formulaire comme dans un assistant.
- `unavailable` : pour chacune des autres transitions des workflows de l'entité, dans leur ordre, `state` (« Impossible dans l'état « Brouillon » », ou « … dans l'état actuel » pour qui ne lit pas l'attribut d'état) ou `forbidden` (transition à approbation, ou non permise).
- Entité sans workflow : `"transitions": []`, `"unavailable": {}`.
- Entité cloisonnée par une relation directe vers les structures, sans valeur par défaut déclarée : la relation vaut la structure de rattachement de l'utilisateur (voir « Cloisonnement par structure »).

### Validation d'une étape (assistant)

`POST /api/screens/{module}/{écran}/validate?step={n}` : le bouton « Suivant » d'un écran `wizard` ([`metamodele.md`](metamodele.md), « Assistant »).

- **Corps** : celui de `…/validate` (valeurs en cours de saisie, compositions comprises ; `id` et `_version` pour un enregistrement existant).
- **Effet** : joue la création (ou la modification) à blanc exactement comme `POST /api/data/…/validate`, puis filtre les erreurs. Rien n'est enregistré, aucun événement.
- **Réponse** : `200 { "errors": [ { "path", "code", "message", "rule"?, "step" } ] }`, jamais `422`.
- **Membres d'une étape** : le premier segment de chaque `bind` (chaîne ou liste) d'un composant de l'étape, dans le contenu **servi à l'utilisateur** (après retrait des composants à `roles`), et la `relation` de chaque tableau (dont les `bind` désignent alors les membres des lignes) ; les `bind` propres d'un composant qui porte `entity` ne lient rien. Le contenu et les emplacements (`slots`) de tout composant se parcourent, ceux d'un tableau et d'un composant à `entity` compris (un nom qui n'est pas un membre de l'entité de l'écran est ensuite ignoré). L'écran est un assistant si son modèle d'écran (`template`) est `wizard` ; ses étapes sont les enfants `step` (ou `wf-step`) de son composant `wizard` (ou `wf-wizard`). Un membre lié à plusieurs étapes appartient à la **première**. Les étapes masquées par leur `when` comptent dans la numérotation.
- **Membres cités par une erreur** : erreur d'un membre (valeur mal formée, obligatoire, options, erreur d'une ligne `lignes.2.quantite`) → ce membre (le premier segment du chemin) ; contrainte du domaine → `field`, `than`, `fields`, les variables de `expr` et de `when` ; règle `validation` à expression → ses variables ; un attribut calculé est remplacé par les membres qu'il lit, de proche en proche ; les noms qui ne sont pas des membres de l'entité (variables de `map`, `reduce`) sont ignorés. Une règle appelée (`rule`, opérateur `rule`), une règle ou un calcul à implémenter rendent les membres cités **inconnus**.
- **`step` d'une erreur** : la plus grande étape parmi les membres cités qui sont liés dans l'écran, l'étape d'un membre étant la **première** qui le lie (un récapitulatif qui le lie à nouveau ne compte pas) ; `null` si les membres cités sont inconnus ou qu'aucun n'est lié.
- **Erreurs rendues** : celles dont `step ≤ n` et, à la dernière étape (`n = N`), celles dont `step` est `null` : à la dernière étape, l'appel rend donc toutes les erreurs de `…/validate`, dans le même ordre. Une étape masquée compte comme passée : le serveur juge les données, pas l'affichage.
- **Contrôles, dans l'ordre** : écran inconnu (`404`) ; fonctionnalité fermée (`403`) ; écran qui n'est pas un assistant (`400`) ; `step` absent, qui n'est pas un entier écrit en chiffres (blancs autour ignorés : `step=%201` vaut 1), ou hors de 1..N (`400`) ; corps qui n'est pas un objet (`400`) ; puis ceux de `…/validate` (droit de créer ou de modifier, visibilité, état modifiable, verrou).

Exemple (`suivi-achats`, assistant `demande-assistant` : 1 Besoin, 2 Lignes, 3 Devis, 4 Récapitulatif) : une demande de fournitures (plafond 3 000 000 F CFA) avec une ligne de 4 × 1 000 000 F CFA et une seconde ligne « serveur » de quantité nulle ne rend rien à l'étape 1 ; à l'étape 2, `plafondCategorie` (cite `categorie` et `total`, calculé sur `lignes` : étape 2) et `lignes.1.quantite` (étape 2) ; à l'étape 4, en plus, `lignesSansDoublon` (à implémenter : `step` vaut `null`).

### Calendrier

Un composant `calendar` ([`metamodele.md`](metamodele.md), « Calendrier ») n'a **pas d'appel propre** : l'interface lit la liste filtrée de l'entité sur la fenêtre affichée. Il apparaît dans `/api/meta/app` seulement si l'utilisateur a un rôle sur son entité, si le premier membre de `from` et de `to` est **lisible partout** (niveau autre que `none` pour chacun de ses rôles sur l'entité : le niveau d'un membre se juge enregistrement par enregistrement, et sans cette règle des éléments arriveraient sans date), et si `lane` est lisible selon la règle des listes (premier membre par au moins un rôle, la suite comme « Chemins à travers les relations »). Sinon il est retiré, comme un composant agrégé incalculable.

**Fenêtre** `D1/D2` (premier et dernier jour, compris) : vue `month` → du 1er au dernier jour du mois civil qui contient la date affichée ; `week` → du lundi au dimanche de sa semaine ; `list` → la fenêtre de la dernière vue mois ou semaine (mois au départ). Date affichée au départ : aujourd'hui, à l'horloge de l'application (`GET /api/essai/horloge` à l'essai).

**Requête** :

```
GET /api/data/{module}/{Entité}?size=200&sort=<from>&fields=<from>,<to>,<lane>,<color>,<bind…>&filter=<F>
```

`fields` : les attributs cités, dans cet ordre, sans doublon. `F` : une seule conjonction `{"and": [ {"rule": "<filtre qualifié du composant>"}, <filtres choisis parmi filters>, <prédicats de la fenêtre> ]}`, sans ce qui manque (un seul terme : le terme seul). Avec `T1` = `D1T00:00` et `T2` = `(D2 + 1 jour)T00:00`, **écrits sans décalage** (le serveur les lit dans le fuseau de l'application : [`expressions.md`](expressions.md), « Nature d'une chaîne ») :

| Période | Prédicats de la fenêtre |
|---|---|
| `from` et `to` en `date`, `to` obligatoire | `{"<=": [{"var": from}, D2]}`, `{">=": [{"var": to}, D1]}` |
| `from` et `to` en `datetime`, `to` obligatoire | `{"<": [{"var": from}, T2]}`, `{">": [{"var": to}, T1]}` |
| `to` facultatif | le second prédicat devient `{"or": [ <second prédicat>, {"and": [ {"==": [{"var": to}, null]}, <from ≥ D1, resp. T1> ]} ]}` |
| `from` seul, `date` | `{"<=": [D1, {"var": from}, D2]}` |
| `from` seul, `datetime` | `{">=": [{"var": from}, T1]}`, `{"<": [{"var": from}, T2]}` |

La fin d'une `date` est donc **incluse**, celle d'une `datetime` **exclue** (une réservation de 22:00 à minuit le dimanche n'est pas dans la semaine qui commence le lundi). Exemple, `conges`, janvier 2027 :

```
GET /api/data/conges/DemandeConge?size=200&sort=dateDebut&fields=dateDebut,dateFin,agent,statut,type
  &filter={"and":[{"rule":"conges:absencesPrevues"},{"<=":[{"var":"dateDebut"},"2027-01-31"]},{">=":[{"var":"dateFin"},"2027-01-01"]}]}
```

**Borne** : 200 éléments, le maximum d'une liste, sans pagination ; si `total` dépasse 200, l'interface le dit (« 200 éléments affichés sur N : choisissez la semaine ou filtrez ») et dessine les 200 premiers par début. Les droits sont ceux de la liste : le calendrier n'élargit rien.

**Affichage garanti** (dans le fuseau de l'application ; figé par [`tests/vecteurs/calendrier.json`](../tests/vecteurs/calendrier.json)) :

1. Jours d'un élément : `date` → du début à la fin compris (fin vide ou antérieure : le seul jour du début) ; `datetime` → du jour local du début au jour local de `fin − 1 ms` (fin vide ou pas après le début : un instant, sur le jour du début).
2. Ordre : début croissant, fin décroissante (une fin vide vaut le début), texte à la française (insensible à la casse et aux accents, puis par code de caractère), identifiant. Dans un planning, les éléments d'une même ligne qui se chevauchent s'empilent en sous-rangées, rangées gloutonnement dans cet ordre (première sous-rangée où l'élément ne chevauche rien, au jour près).
3. Lignes (`lane`) : les valeurs présentes dans les éléments chargés, rangées comme les groupes d'un agrégat (point 4 de « Agrégat » : relation par `_display` puis identifiant, énumération dans l'ordre de déclaration, booléen `false` puis `true`, textes à la française, nombres dans l'ordre naturel) ; la ligne « Non renseigné » (valeur vide ou illisible pour cet enregistrement) en dernier. Aucune ligne vide : pour qui ne voit qu'une partie des enregistrements, une ligne vide dirait « libre » à tort.
4. Couleur (`color`, une énumération) : rang de la valeur dans la déclaration, modulo 6 (`--wf-chart-1` à `--wf-chart-6`) ; valeur vide ou inconnue : neutre. La légende montre les valeurs présentes, dans l'ordre de déclaration.
5. Texte : valeurs de `bind` mises en forme comme partout (énumération par son libellé, relation par son `_display`), jointes par « · » ; sans `bind`, `_display`. Une date-heure ajoute l'heure de début sur son premier jour.

## API déclarées (`feature.json`, rubrique `api`)

Les opérations déclarées par une fonctionnalité pour d'autres applications sont exposées sous `/api/services/{module}/{id}` (visibilité `internal`) et `/api/external/v{version}/{module}/{id}` (visibilité `external`), avec le même format d'enregistrement, restreint aux `fields` déclarés :

| `operation` | Méthode | Corps ou paramètres |
|---|---|---|
| `list` | `GET` | paramètres d'une liste |
| `read` | `GET …/{recordId}` | — |
| `create` | `POST` | enregistrement |
| `update` | `PATCH …/{recordId}` | enregistrement partiel |
| `delete` | `DELETE …/{recordId}` | — |
| `transition` | `POST …/{recordId}` | `{ "values": … }` |
| `custom` | `POST` | `inputs` → `outputs` (partie à implémenter) |

Elles partagent droits, règles et workflow avec les écrans ; l'appelant doit avoir accès à la fonctionnalité.

## Document OpenAPI

`GET /api/openapi.json` (authentifié, comme `/api/meta/app`) rend un document OpenAPI 3.1 produit depuis le modèle, **pour l'utilisateur courant** : il se déduit de ce que lui sert `/api/meta/app` et des API déclarées des fonctionnalités qui lui sont ouvertes, et ne décrit donc rien qu'il ne puisse déjà lire. On y trouve les chemins communs (métadonnées, tâches, notifications, fichiers, conditions d'affichage), pour chaque entité servie (hors lignes de composition) les chemins des données que ses droits permettent (liste, lecture, et selon `create`, `update`, `delete` : création, valeurs par défaut, validation, modification, suppression), les listes liées, l'agrégat (`…/aggregate`, opération `agreger.<n>`, colonnes admises pour cette entité et cet utilisateur énumérées dans la description des paramètres), les transitions et leur validation à blanc, l'historique d'une entité qui a un workflow (`…/{id}/_history`, opération `historique.<n>`, paramètres `page`, `size` (`tailleHistorique`, 50 par défaut, 200 au plus), `order` (`ordreHistorique`, `asc` ou `desc`) et `kind` (`sortesHistorique`), réponse paginée d'`EntreeHistorique`) (et, sur la création et sa validation d'une entité à workflow, le paramètre `transition`, énumération de ses transitions ; la réponse de `…/defaults` décrit `_allowed`, schéma `PermissionsCreation`), la validation d'une étape de chaque assistant servi (`POST /api/screens/{module}/{écran}/validate`, opération `validerEtape.<module>.<écran>`, paramètre `step` de 1 au nombre d'étapes, réponse `ErreursEtape`), puis les API déclarées (`x-defar-fields` : leurs attributs que l'utilisateur voit), puis, si le modèle déclare des paramètres applicatifs, leurs chemins (`/api/settings`, `/api/settings/{module}/{name}` en `put` et `delete`, `…/history` ; opérations `parametres`, `modifierParametre`, `revenirAuDefaut`, `journalDuParametre`, schémas `Parametre` et `ChangementDeParametre`), puis, pour chaque document d'une entité servie, `…/{id}/_documents/{nom}` (opération `document.<n>.<nom>`, paramètre `format`, réponse `application/pdf` ou `ValeursDeDocument`) et, si une entité servie a des documents, `/api/documents/verification/{code}` (opération `verifierDocument`, schéma `VerificationDeDocument`) ; dans `components.schemas`, deux schémas par entité, `module.Entité` (enregistrement lu ; un attribut en lecture seule pour l'utilisateur y porte `readOnly`) et `module.Entité.ecriture` (ce qu'il peut écrire ; un fichier s'y désigne par son identifiant, et un attribut non modifiable n'y figure pas, même si le serveur tolère qu'on le renvoie inchangé), et les objets communs (`Probleme`, `Lien`, `Fichier`, `Permissions`, `Approbation`, `Tache`, `Agregat`, `ColonneDAgregat`…). L'authentification déclarée (`security` et `components.securitySchemes`) est HTTP Basic en mode essai, schéma `essai` (`{ "type": "http", "scheme": "basic", "description": "Mode essai : identifiant d'un persona, mot de passe ignoré" }`), le jeton porteur sinon, schéma `oidc` (`{ "type": "http", "scheme": "bearer", "bearerFormat": "JWT", "description": "Jeton porteur OIDC" }`).

Précisions de forme (relevées sur la référence ; une seconde cible doit rendre le même document) : l'`operationId` d'une API déclarée est `api.<module>.<id>` et son `summary` son `label`, à défaut sa référence qualifiée ; les colonnes de regroupement admises par `…/aggregate` sont, parmi les membres **servis** à l'utilisateur (calculés compris), les relations vers un, les attributs `enum`, `boolean`, `integer`, `email` et `text` non multiligne, une date s'écrivant `nom (day:, month:, year:)` et une date-heure `day:nom, month:nom, year:nom` ; le schéma `.ecriture` d'une ligne de composition porte `id` (`string`, pour désigner une ligne existante) et jamais `_version` ; la validation d'une étape (`validerEtape.<module>.<écran>`, `summary` « Validation d'une étape : <titre de l'écran> ») a pour seul paramètre `step` (`query`, requis, `{ "type": "integer", "minimum": 1, "maximum": N }`, description « Numéro de l'étape, à partir de 1 (étapes masquées comprises) »), pour corps le schéma `.ecriture` de l'entité de l'écran, pour réponse `200` `ErreursEtape` = `{ "type": "object", "required": ["errors"], "properties": { "errors": { "type": "array", "items": { "type": "object", "required": ["path", "code", "message", "step"], "properties": { "path", "code", "message", "rule" : string, "step": { "type": ["integer", "null"], "minimum": 1 } } } } } }`, et `default` `#/components/responses/Probleme` ; `PermissionsCreation` = `{ "type": "object", "required": ["create", "transitions", "unavailable"], "properties": { "create": { "const": true }, "transitions": { "type": "array", "items": { "type": "string" } }, "unavailable": { "type": "object", "additionalProperties": { "type": "object", "required": ["code", "message"], "properties": { "code": { "enum": ["state", "forbidden"] }, "message": { "type": "string" } } } } } }`. Un client s'en sert pour se générer des types ou documenter l'API ; `/api/meta/app` reste la source d'une interface générique.

## Erreurs

Toutes les erreurs suivent la RFC 9457 (`application/problem+json`) :

```json
{
  "type": "https://fabrique.local/problems/validation",
  "title": "Données invalides",
  "status": 422,
  "code": "validation",
  "detail": "2 erreurs",
  "errors": [
    { "path": "fin", "code": "after", "message": "La fin doit être après le début" },
    { "path": "", "code": "rule", "rule": "reservations:pasDeChevauchement", "message": "La salle est déjà réservée sur ce créneau" }
  ]
}
```

| Statut | `code` | Cas |
|---|---|---|
| 400 | `bad-request` | Requête illisible, filtre non traduisible, attribut inconnu |
| 401 | `unauthenticated` | Pas d'authentification valide |
| 403 | `forbidden`, `attribute-not-writable`, `transition-forbidden` | Droit manquant ; écriture de l'organisation par un rôle réservé à une structure, de son propre rattachement (relation ou identifiant de connexion de sa fiche), ou d'une structure dont il dépend (`forbidden`, [`execution.md`](execution.md), « Écriture de l'organisation ») |
| 404 | `not-found` | Chemin inconnu ; enregistrement absent **ou invisible** pour l'utilisateur |
| 405 | `bad-request` | Méthode non admise sur ce chemin |
| 409 | `conflict` (verrou optimiste), `not-editable` (état non modifiable), `transition-not-available`, `in-use` (suppression d'un enregistrement référencé), `action-refused` (une action en phrases lancée par cet acte ne peut pas se faire : rien n'est enregistré, et `message` dit pourquoi) | État incompatible |
| 422 | `validation` | Types, contraintes, règles de validation, attributs exigés |
| 422 | `export-too-large` | Export d'un tableau de plus de 20 000 lignes ou de 100 colonnes |
| 500 | `internal` ; `not-implemented` pour une partie « à implémenter » absente | Erreur inattendue |
| 503 | `identity-unavailable` | Production seulement : le fournisseur d'identité ne répond pas, le jeton n'a pas pu être vérifié ; `Retry-After` dit quand réessayer. La session n'est pas refusée : ne pas relancer la connexion |

`type` vaut `https://fabrique.local/problems/<code>` et `title` dépend du seul `code` : `bad-request` « Requête invalide », `unauthenticated` « Authentification requise », `forbidden` « Action non autorisée », `attribute-not-writable` « Attribut non modifiable », `transition-forbidden` « Transition non autorisée », `not-found` « Introuvable », `conflict` « Enregistrement modifié entre-temps », `not-editable` « Enregistrement non modifiable dans cet état », `transition-not-available` « Transition impossible dans cet état », `in-use` « Enregistrement utilisé ailleurs », `validation` « Données invalides », `not-implemented` « Partie non implémentée », `internal` « Erreur inattendue », `identity-unavailable` « Connexion momentanément indisponible ». `errors` est toujours présent (liste vide hors `422`).

Une cible peut rendre `X-Request-Id` dans toute réponse et, dans le corps d'une `5xx`, `requestId` : la référence de la requête dans ses journaux, que la personne communique à l'exploitant. Le client l'affiche quand elle est là ; `spring-react` la rend, la référence non.

`detail` est un message en français, affichable tel quel ; pour `422`, c'est le message de l'erreur quand il n'y en a qu'une, sinon « N erreurs ». `errors[].path` est le nom de l'attribut (ou un chemin `lignes.2.quantite` dans une composition), vide pour une erreur portant sur l'enregistrement. `errors[].code` est celui de la contrainte (`required`, `maxLength`, `min`, `max`, `pattern`, `unique`, `notInPast`, `after`, `before`, `greaterThan`, `lessThan`, `between`, `requiredIf`, `expr`, `rule`, `format`, `reference`, et `cycle` : boucle dans le `parent` d'une structure de l'organisation, capacité `organization/1`) ; pour `rule`, `errors[].rule` est la règle qualifiée. `format` couvre une valeur mal formée pour son type, une adresse, un numéro ou une valeur d'énumération invalide, et un nombre qui dépasse `scale` décimales ou `precision` chiffres (`precision` compte tous les chiffres, dont les `scale` décimales). Les messages sont en français, ceux du modèle quand il en donne. Les autres (texte de `detail`, `errors[].message` par défaut) ne sont **pas garantis mot pour mot** d'une cible à l'autre : seuls le statut, `code`, `errors[].path`, `errors[].code` et `errors[].rule` le sont, comme pour la validation (`docs/execution.md`, « Validation »).

## Mode essai

Un profil d'exécution réservé aux essais et à la vérification (**jamais actif en production**) ajoute des points d'entrée anonymes. C'est sur eux que s'appuie l'exécuteur de scénarios : même scénario, même résultat attendu, quelle que soit la cible. En mode essai, l'horloge de l'application est figée (celle de `trial.json`) tant qu'on ne la libère pas.

| Méthode et chemin | Effet |
|---|---|
| `GET /api/essai/personas` | `{ "personas": { "awa": { "label", "login", "roles": [rôles applicatifs] } } }` |
| `POST /api/essai/reinitialiser` `{ "clock"?, "given"?, "services"?, "settings"?, "importClosed"? }` | Vide les données, les journaux, la file des appels sortants et l'état des minuteurs, fige l'horloge (`clock`, sinon celle du jeu d'essai), recharge les données de référence, le jeu d'essai, puis les jeux `given` (`[{ "entity", "rows" }]`, forme des jeux de données, voir `docs/scenarios.md`), puis initialise les minuteurs (dernière échéance passée, sans exécution). `services` (`{ service qualifié: { opération: simulation } }`, `docs/scenarios.md`) remplace les simulations du jeu d'essai pour les opérations citées, les autres restant celles du jeu d'essai ; autre chose qu'un objet d'objets, ou une simulation qui n'a pas la forme d'une simulation du jeu d'essai (`$defs/simulation` de `schemas/trial.schema.json` : `{ "status": entier de 100 à 599, "body"? }`, `{ "timeout": true }` ou une liste non vide de ces réponses) : `400`, sans rien réinitialiser. Les valeurs et le journal des paramètres applicatifs sont vidés (tous reviennent à leur défaut) ; `settings` (`{ "module:nom": valeur }`) pose ensuite ces valeurs, en version 1, sans journal ; un paramètre inconnu, ou une valeur refusée comme par un `PUT` (type, bornes, code) : `400`, sans rien réinitialiser. `importClosed: true` ferme la fenêtre de reprise de données jusqu'à la réinitialisation suivante (valeur non booléenne : `400`) ; le journal des lots est vidé. → `{ "instant", "refs": { nom: { "entity", "id" } } }` : les enregistrements nommés (`_ref`) |
| `POST /api/essai/resoudre` `{ "entity", "key" }` | Identifiant de l'enregistrement qui a cette clé métier → `{ "entity", "id" }` (`404` sinon). La clé est comparée sous sa forme canonique (`5` et `"5"` pour un entier, `AAAA-MM-JJ` pour une date) |
| `GET /api/essai/horloge` | Lit l'horloge sans la changer → `{ "instant", "frozen" }` (`frozen` : figée ; sinon elle suit l'heure réelle) |
| `POST /api/essai/horloge` `{ "instant" }` ou `{ "avancer": "P1D" }` | Fige l'horloge à un instant (`null` ou absent, `{}` : la libère) ou l'avance d'une durée (composantes entières seulement : `PT1.5S` est refusé, `400`), puis fait le **passage** : échéances d'approbation (relances, escalades), recalage des minuteurs si l'horloge a reculé avant leur dernière échéance traitée (ramenée à la dernière échéance inférieure ou égale à l'instant, sans exécution : recalée exactement sur une échéance, celle-ci reste traitée), minuteurs échus, puis livraison des événements et tentatives d'appel dues jusqu'à épuisement (au plus 500 tentatives : la 501e fait répondre `500`) → `{ "instant", "frozen" }`. Le corps est un objet (absent, `null` ou autre chose : `400`) ; `avancer`, dès qu'il est présent (même `null`), l'emporte sur `instant` et doit être une durée en chiffres ASCII qui ne porte pas l'horloge au-delà de l'an 9999 (`400` sinon) ; `instant` est un texte ou `null` (`400` sinon) |
| `POST /api/essai/evenement` `{ "event", "payload", "record"? }` | Émet un événement comme le ferait un tiers, et le livre → `202` `{ "id" }`. Événement inconnu ou absent : `404`, d'abord ; `payload` absent vaut `{}`, `null` ou autre chose qu'un objet est refusé (`400`), un champ qui n'est pas déclaré par l'événement aussi (`400`) ; `record`, s'il est présent, est un texte (`400` sinon) |
| `POST /api/essai/observer` `{ "entity", "id", "paths", "history"?, "changes"? }` | Valeurs d'un enregistrement **sans contrôle de droits** → `{ "exists", "values": { chemin: valeur }, "awaiting": [identifiants de connexion des approbateurs attendus] }` ; un enregistrement lié y figure comme `{ "id", "key", "_display" }`. Avec `"history": true`, la réponse porte aussi `history` : toutes les entrées de son historique (voir « Historique »), même supprimé, valeurs non filtrées et liens `{ "id", "key", "_display" }` ; c'est ce que lit le constat `history` des scénarios. Avec `"changes": true`, `changes` : toutes les entrées du journal des modifications de l'enregistrement et de ses lignes, valeurs non filtrées, liens avec leur clé métier ; c'est ce que lit le constat `changes`. Avec `"document": { "name", "produced"? }`, la réponse porte `document` : les valeurs canoniques du document (calculées comme le système, ou, avec `produced: true`, lues dans le `valeurs.json` du dernier document figé attaché, `null` s'il n'y en a pas) ; c'est ce que lit le constat `document` |
| `GET /api/essai/evenements?depuis=n` | Événements émis depuis la réinitialisation, à partir du rang `n` → `{ "items": [{ "id", "event", "version", "entity", "record", "payload", "at" }], "total" }` |
| `GET /api/essai/notifications?depuis=n` | Notifications produites → `{ "items": [{ "id", "to", "template", "label", "channels", "subject", "body", "entity", "record", "screen", "at" }], "total" }` (`to` : identifiant de connexion) |
| `GET /api/essai/courriels?depuis=n` | Courriels composés, jamais envoyés, un par notification au canal `email` → `{ "items": [{ "notification", "to", "template", "at", "status", "address", "subject", "text" }], "total" }` ; `status` vaut `composed`, ou `no-address` (les trois derniers champs à `null`) ([`execution.md`](execution.md), « Courriels ») |
| `GET /api/essai/echecs?depuis=n` | Réactions à un événement qui ont échoué → `{ "items": [{ "id", "subscription", "event", "eventId", "at", "code", "message" }], "total" }`. Une entrée peut porter `timer` (minuteur en échec : `subscription`, `event` et `eventId` valent alors `null`) ; un événement non livré pour profondeur dépassée a `subscription` à `null` et `code` `chaine-trop-longue` |
| `GET /api/essai/appels?depuis=n` | Tentatives d'appel sortant faites contre le simulateur, une entrée par tentative → `{ "items": [{ "id", "call", "service", "operation", "attempt", "method", "path", "body", "key", "status", "timeout", "interrupted", "outcome", "at", "event", "eventId", "subscription" }], "total" }`. `service` est qualifié (`module:service`) ; `path` est relatif à l'adresse de base, requête comprise ; `key` est la clé d'idempotence (`<eventId>:<subscription>`) ; `status` vaut `null` si le délai est dépassé (`timeout` vrai) ou le bail expiré (`interrupted` vrai) ; `outcome` : `succeeded`, `retrying` ou `failed` |
| `GET /api/essai/minuteurs` | État des minuteurs, dans l'ordre du modèle → `{ "items": [{ "id", "last", "next", "runs" }] }` : dernière échéance traitée, prochaine échéance (première après l'instant de l'horloge), nombre d'exécutions (une exécution en échec compte) |
| `GET /api/essai/non-implementes` | Parties « à implémenter » sans implémentation → `{ "items": [{ "element", "usage", "description", "called" }] }` |

Aucun passage spontané en mode essai : ni les échéances d'approbation ni les minuteurs ne sont traités sans `POST /api/essai/horloge`. Après toute action qui livre (écriture, transition, API, `POST /api/essai/evenement`), les événements sont livrés, puis, tant qu'il reste des tentatives d'appel dues, elles sont faites contre le simulateur et leurs résultats livrés, avant la réponse ; au plus 500 tentatives par requête (`docs/execution.md`, « Passage à l'essai »). Le simulateur des appels sortants n'existe qu'en mode essai : aucune cible n'appelle un vrai service à l'essai.

En mode essai, une partie « à implémenter » absente ne fait pas échouer l'appel : le comportement par défaut de son usage s'applique (`docs/execution.md`, « Parties à implémenter ») et l'appel est consigné (`called`).
