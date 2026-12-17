# Études préalables au choix de la seconde cible

Études du 6 décembre 2026, faites avec recherche web, à l'appui de la décision [seconde-cible.md](seconde-cible.md). Elles sont reproduites telles quelles.

---

## Annexe : Client mobile générique

Étude : client mobile générique pour defar

*6 décembre 2026. Le dépôt n'a pas été modifié. J'ai lu `docs/orientation.md`, `docs/contrat-api.md`, `docs/fabrication.md` (§ Cibles), `docs/cibles/spring-react.md`, `clients/web/AVANCEMENT.md` et le code de `clients/web/src`. J'ai relevé les versions npm sur le registre le jour même. Les pages expo.dev et docs.expo.dev ne sont pas joignables depuis cette session : ce qui concerne Expo vient des résultats de recherche, pas d'une lecture directe des pages.*

## 1. Point de départ dans le dépôt

- Le contrat convient déjà à un client mobile. `/api/meta/public` sert l'émetteur OIDC, le `clientId` et le `scope` pour une connexion PKCE. `/api/meta/app` sert le modèle tel que le voit l'utilisateur. `_allowed` et `unavailable` disent quelles actions sont possibles et pourquoi les autres ne le sont pas. Les erreurs suivent la RFC 9457, avec des messages en français affichables tels quels.
- Ce que le mobile peut reprendre de `clients/web` : sur environ 5 600 lignes de source hors tests, à peu près 1 950 sont de la logique pure, sans DOM ni Ant Design :
  - `api/` (688 lignes) ;
  - `modele/` (463) ;
  - `formats/` (240) ;
  - `rendu/noeuds.ts` (184) ;
  - `ecrans/formulaire.ts` (314) ;
  - `outils.ts` (57).

  Une seule retouche est nécessaire (`window.setTimeout` dans `formulaire.ts`). `session/` (284 lignes) est à réécrire, car `oidc-client-ts` et `sessionStorage` sont propres au navigateur. Tout le dessin (`rendu/*.tsx`, `coquille/`, `ecrans/*.tsx`) dépend d'Ant Design et du DOM : il est à refaire sur mobile.
- Les versions s'alignent. Expo SDK 58 (sorti le 15/10/2026) embarque React Native 0.88 et React 19.3, la même version de React que `clients/web` (19.3.1). TanStack Query 5 fonctionne sous React Native. Versions sur npm le 06/12/2026 :
  - expo 58.1.1, react-native 0.88.1, expo-router 58.0.34 ;
  - expo-auth-session 58.0.20, expo-sqlite 58.0.18, expo-notifications 58.1.11 ;
  - jest-expo 58.0.16, @testing-library/react-native 14.1.1 ;
  - persisters TanStack 5.108.6.
- Environnement de travail :
  - Node 22.23, Java 21.0.13, Gradle 8.14.3, google-chrome présent ;
  - pas de `/dev/kvm`, donc pas d'émulateur ;
  - joignables : registry.npmjs.org, pub.dev, repo1.maven.org, storage.googleapis.com ;
  - non joignables : dl.google.com (téléchargement du SDK Android), expo.dev.

## 2. Options comparées

| Critère | **React Native + Expo** | **Flutter** | **Kotlin / Compose Multiplatform** | **PWA installable** (`clients/web` étendu) |
|---|---|---|---|---|
| Réutilisation de `clients/web` | Le noyau TypeScript (~2 000 lignes et ses 171 tests Vitest) passe tel quel dans un paquet partagé ; seuls l'interface et la session sont à refaire | Aucune : tout est réécrit en Dart, formats et valeurs compris | Aucune : tout est réécrit en Kotlin | Totale : même code, même recette Playwright |
| Niveau entreprise | Architecture « New Architecture » seule depuis RN 0.82 ; écosystème le plus large ; recrutement facile (profils web) | Mûr, rendu identique sur toutes les plateformes ; Dart moins répandu en entreprise | Compose iOS stable depuis la 1.8 (mai 2025) ; interop Swift Export encore en alpha/bêta (feuille de route d'août 2026) | Mûr sur Android ; limité sur iOS |
| Hors ligne en lecture | expo-sqlite (option chiffrée SQLCipher) ou persister TanStack Query | sqflite ou drift, bon | SQLDelight ou Room KMP, bon | IndexedDB et service worker ; éviction possible sous iOS (environ 7 jours hors écran d'accueil d'après des sources secondaires) |
| File d'écritures et conflits | Possible : boîte d'envoi SQLite, rejeu au retour du réseau, conflit `409` présenté à l'utilisateur ; aide de `@tanstack/offline-transactions` (1.0.x) | Possible, tout à écrire | Possible, tout à écrire | Pas de Background Sync sur Safari iOS (toujours non pris en charge en 26.5 d'après caniuse) : rejeu seulement quand l'application est ouverte |
| Push | expo-notifications (FCM et APNs), envoi direct ou par le relais Expo | firebase_messaging | Natif ou bibliothèques KMP | Web Push : bon sur Android ; sur iOS ≥ 16.4 seulement après ajout à l'écran d'accueil, et pas de push silencieux |
| OIDC PKCE natif | expo-auth-session (PKCE recommandé, guide Keycloak 2026) ou react-native-app-auth (AppAuth) | flutter_appauth (AppAuth) | AppAuth natif des deux côtés | oidc-client-ts, déjà en place |
| Accessibilité | Propriétés `accessibility*` vers VoiceOver et TalkBack ; en export web, vers ARIA (contrôlable par axe) | Bonne en natif ; sur le web, la sémantique est à activer et le rendu se fait sur canevas | En progrès sur iOS ; le web (Wasm) est encore en bêta | ARIA d'Ant Design, déjà recetté |
| Tests ici (Linux, sans émulateur) | Bons : Vitest pour le noyau, jest-expo et RNTL pour les composants, `expo export --platform web` puis Playwright avec le joueur de scénarios. La couche native n'est pas vérifiée | Moyens : `flutter test` (widgets, captures de référence) sans écran ; Playwright sur le web seulement à travers les nœuds `flt-semantics` à activer, ce qui est fragile | Faibles : tests JVM et communs ; web Wasm en bêta, sur canevas ; artefacts AndroidX probablement inaccessibles (dl.google.com) | Excellents : outillage actuel, mode hors ligne Playwright (`setOffline`), service worker sous Chromium |
| Distribution | EAS Build et Submit ; distribution interne puis MDM ; App Store / Apple Business Manager (applications privées), Google Play privé | Stores et MDM (outillage classique) | Stores et MDM | URL plus « ajouter à l'écran d'accueil » ; pas de MDM ni de configuration gérée ; distribution par store via TWA seulement sur Android |
| Maintenance d'un client générique | Chaque évolution du contrat ne touche que l'interface, le noyau est commun avec le web ; montée de version Expo environ 3 fois par an | Logique en double (formats, valeurs, formulaire) : deux surfaces de conformité | Même double emploi que Flutter, avec une pile de plus (Gradle, Xcode) | Nulle en plus du web, mais plafonnée par les limites d'iOS |

## 3. Recommandation

**React Native + Expo, avec un noyau TypeScript commun au web.** Une PWA vient d'abord comme marchepied bon marché.

1. **Étape 0 : PWA.** Manifeste, service worker pour l'enveloppe de l'application, cache de lecture persistant, bandeau « hors ligne ». Elle couvre le besoin de consultation sur Android et dépanne sur iOS. Elle ne remplace ni la file d'écritures fiable, ni le push iOS, ni le MDM.
2. **Étape 1 : client Expo**, sur le même principe que `clients/web` : il se construit entièrement depuis `/api/meta/app`.
   - Créer `clients/noyau`, extrait de `clients/web` (client API, modèle, formats, nœuds wf, logique de formulaire), avec ses tests Vitest.
   - Interface en composants React Native, navigation expo-router tirée du `menu`.
   - Ne viser qu'un **sous-ensemble mobile** du vocabulaire wf : liste en cartes, formulaire et onglets, transitions avec leurs motifs, approbation, tâches, notifications, lignes de composition.
3. **Un seul binaire générique**, configuré par l'adresse du serveur. Cette adresse vient d'une configuration gérée par le MDM (AppConfig ou configuration gérée Android), ou d'un code QR. Une version « marque blanche » par application reste possible avec EAS, en lisant `/api/meta/public`.
4. Flutter et Kotlin Multiplatform ne valent pas la réécriture : ils doublent la surface de conformité, et on ne peut presque pas les vérifier ici.

**Extensions du contrat à prévoir.** Je les signale sans les trancher. Chacune touche la référence, `spring-react`, l'OpenAPI et les scénarios :

- (a) en-tête `Idempotency-Key` sur les écritures et les transitions, pour qu'un rejeu ne crée pas de doublon quand une réponse se perd ;
- (b) synchronisation par différence (`updatedSince`, ou ETag sur les listes et sur `/api/meta/app`) ;
- (c) enregistrement des appareils (`POST /api/devices`) et canal `push` dans `notifications.json`, avec une charge minimale (identifiant et écran, aucune donnée personnelle) ;
- (d) OIDC mobile : client public, redirection en schéma propre ou lien https revendiqué (RFC 8252), éventuellement un `clientId` distinct dans `auth` ;
- (e) écritures hors ligne. C'est une question de métamodèle (quelles entités l'autorisent), car le contrat pose que « le serveur applique toujours » droits, `when`, `/defaults` et règles. Une saisie hors ligne n'est donc qu'un **brouillon à envoyer**, validé au retour du réseau (`422` ou `409` présentés à l'utilisateur). À refuser sur les entités sans `_version`, où le dernier qui écrit gagne sans que personne ne le voie.

## 4. Estimation (jours-agent)

| Lot | RN + Expo | Flutter | KMP / CMP | PWA |
|---|---|---|---|---|
| Noyau commun (extraction ou réécriture) | 1–1,5 | 6–8 | 7–9 | 0 |
| Enveloppe, navigation, session essai et OIDC PKCE | 2–3 | 3 | 3–4 | 0,5 (déjà là) |
| Rendu mobile des écrans wf (sous-ensemble) | 6–8 | 8–10 | 9–12 | 0 (déjà à 390 px) |
| Hors ligne en lecture (cache chiffré, purge au changement d'utilisateur) | 2 | 2–3 | 2–3 | 2–3 |
| File d'écritures, conflits, extension d'idempotence (référence et socle) | 4–6 | 5–7 | 5–7 | 3–4 (rejeu au premier plan seulement) |
| Push (contrat, référence, socle FCM/APNs, client) | 3–4 | 3–4 | 3–4 | 2–3 (Web Push VAPID) |
| Tests (composants, joueur de scénarios sur l'export web) | 4–5 | 6–8 (Dart, ou Playwright à travers la sémantique) | 6–8 | 1–2 |
| Distribution (EAS, MDM, fiches store), recette a11y | 3 | 3 | 3–4 | 1 |
| **Total** | **≈ 25–33** | **≈ 36–46** | **≈ 38–51** | **≈ 9–14** |

Le temps humain n'est pas compté : comptes Apple Developer, Google Play et Apple Business Manager, signature, revue Apple.

## 5. Risques

- **Écrans pensés pour le bureau.** Les maquettes wf sont faites pour un grand écran. Sans règle d'adaptation (tableau en cartes, colonnes prioritaires, onglets empilés), le rendu mobile sera pauvre. Un indice de présentation dans le métamodèle serait peut-être utile ; c'est à trancher, pas à inventer.
- **Hors ligne contre « le serveur décide ».** Ni les règles `toImplement`, ni les filtres de droits, ni les `when` ne s'évaluent sur l'appareil. L'évaluateur JS (`src/evaluation.js`) permettrait seulement un pré-contrôle partiel. L'analyste doit accepter la validation différée.
- **Sécurité des données sur l'appareil.** `/api/meta/app` et les données sont propres à chaque utilisateur. Il faut chiffrer (SQLCipher, jetons dans SecureStore), purger à la déconnexion et permettre l'effacement à distance par le MDM.
- **Hermes contre V8.** Les formats reposent sur `Intl.DateTimeFormat` avec `timeZone` et `formatToParts`. Les tests Vitest tournent sous V8 : il faut rejouer les tests de formats sous Hermes, sur appareil ou dans un service cloud.
- **Contrat élargi.** Les extensions (a) à (d) font évoluer un contrat déjà recetté sur trois applications, à porter dans la référence, `spring-react` et les scénarios.
- **Dépendance à Expo et EAS.** Elle reste facultative : on peut construire localement après `expo prebuild`, mais iOS demande macOS.
- **Rythme des montées de version.** Expo sort environ 3 SDK par an, et Google Play impose chaque année un niveau d'API cible.
- **Revue Apple.** Une application « coquille générique » sur l'App Store public risque un rejet au titre des règles sur les applications issues de gabarits (règle 4.2.6, de mémoire, non vérifiée). La voie sûre est l'application privée par Apple Business Manager.
- **Réseau de la session.** expo.dev et dl.google.com sont bloqués ici. EAS et le SDK Android ne sont utilisables qu'une fois ces hôtes autorisés.

## 6. Ce qui serait vérifiable ici (Linux, Chromium, PostgreSQL local, sans Docker ni émulateur)

**Vérifiable :**

- Noyau commun : Vitest (les 171 tests existants) et vecteurs de formats ; `tsc` strict.
- Composants React Native : jest-expo et @testing-library/react-native sous Node (formulaire, transitions avec motif `condition`, approbation, erreurs `422` par ligne).
- **Export web d'Expo (`expo export --platform web`) puis Playwright sous Chromium**, avec le joueur de scénarios (`e2e/joueur.ts`, 1 057 lignes, à adapter aux sélecteurs RN Web). Il se joue contre l'exécution de référence et contre `spring-react` sur PostgreSQL local, en gabarit mobile (390 px, tactile) et en mode hors ligne (`context.setOffline`) pour la file d'écritures et le rejeu. Contrôles axe-core sur l'ARIA produit.
- Extensions du contrat (idempotence, appareils, canal push à transport factice consigné dans `/api/essai/notifications`) : tests de la référence et scénarios rejoués sur `spring-react`.
- `expo prebuild` et la configuration des greffons (vérification statique).
- PWA : manifeste, installabilité, service worker, cache hors ligne, tous sous Playwright et Chromium.

**Non vérifiable ici** (à déclarer « non vérifié » au bon de livraison, ou à confier à EAS Workflows avec Maestro, ou à une CI disposant d'un émulateur ou d'un Mac) :

- exécution sous Hermes ;
- modules natifs : SQLite natif, SecureStore, redirection OIDC native, réception du push FCM/APNs ;
- construction Android : le SDK est sur dl.google.com, bloqué ;
- construction iOS : macOS obligatoire ;
- lecteurs d'écran réels ;
- inscription au MDM ;
- passage en revue sur les stores.

## Sources

- Expo SDK 58 : https://expo.dev/changelog/sdk-58 · https://expo.dev/sdk/58 · https://expo.dev/blog/expo-router-sdk-58-even-more-native
- React Native 0.82, New Architecture seule : https://reactnative.dev/blog/2025/10/08/react-native-0.82 · https://docs.expo.dev/guides/new-architecture
- Expo, authentification et PKCE : https://docs.expo.dev/guides/authentication/ · Keycloak et Expo (2026) : https://skycloak.io/blog/keycloak-react-native-expo-authentication/ · https://www.npmjs.com/package/react-native-app-auth
- expo-sqlite (web en alpha, Wasm) : https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/ · TanStack offline-transactions : https://tanstack.com/db/latest/docs/guides/offline-transactions
- Expo, E2E avec Maestro (EAS Workflows, 2026) : https://docs.expo.dev/eas/workflows/examples/e2e-tests/ · https://expo.dev/changelog/maestro-testing-improvements
- Distribution interne et MDM : https://docs.expo.dev/build/internal-distribution/ · Apple, applications privées : https://developer.apple.com/business/custom-apps · https://support.apple.com/guide/deployment/dep0113f6e18
- Compose Multiplatform iOS stable (1.8, mai 2025) : https://blog.jetbrains.com/kotlin/2025/05/compose-multiplatform-1-8-0-released-compose-multiplatform-for-ios-is-stable-and-production-ready/ · web en bêta (1.9) : https://blog.jetbrains.com/kotlin/2025/09/compose-multiplatform-1-9-0-compose-for-web-beta/ · CMP 1.12 (août 2026) : https://blog.jetbrains.com/kotlin/2026/08/compose-multiplatform-1-12-0/ · feuille de route Kotlin (Swift Export) : https://kotlinlang.org/docs/roadmap.html · State of Kotlin 2026 : https://kotlinlang.org/state-of-kotlin-2026/
- Flutter, accessibilité web (sémantique à activer) : https://docs.flutter.dev/ui/accessibility/web-accessibility
- PWA sous iOS : Background Sync, https://caniuse.com/background-sync · limites, https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide · https://firt.dev/notes/pwa-ios/ · maintien dans l'UE, https://www.gsmarena.com/apple_backtracks_wont_remove_progressive_web_apps_in_the_eu_after_all-news-61836.php
- Comparatifs 2026 (sources secondaires, souvent commerciales, chiffres à prendre avec prudence) : https://tech-insider.org/kotlin-multiplatform-vs-flutter-vs-react-native-2026/ · https://kotlinlang.org/docs/multiplatform/kotlin-multiplatform-react-native.html
- Versions npm relevées le 06/12/2026 avec `npm view` (expo, react-native, expo-router, expo-auth-session, expo-sqlite, expo-notifications, jest-expo, @testing-library/react-native, react-native-app-auth).

Fichiers du dépôt sur lesquels s'appuie l'étude : /home/user/defar/docs/contrat-api.md, /home/user/defar/docs/fabrication.md, /home/user/defar/docs/orientation.md, /home/user/defar/clients/web/AVANCEMENT.md, /home/user/defar/clients/web/package.json, /home/user/defar/clients/web/src/session/oidc.ts, /home/user/defar/clients/web/src/formats/dates.ts, /home/user/defar/clients/web/e2e/joueur.ts

---

## Annexe : Second socle serveur

Étude : un second socle serveur sur une autre stack

Rien n'a été modifié dans le dépôt. J'ai mesuré le code et sondé l'environnement (outils présents, accès réseau aux dépôts de paquets) sans rien installer.

## 1. Point de départ mesuré

- **Socle Java `cibles/spring-react/socle`** : 13 370 lignes de code principal en 107 fichiers, plus 3 353 lignes de tests.
  - Répartition : `moteur` 3 088, `donnees` 2 356, `processus` 1 962, `api` 1 670, `expressions` 1 418, `modele` 963, `securite` 601, `migrations` 470, le reste sous 260.
  - S'y ajoutent `cible.js` + `fabriquer.js` (458 lignes) et le gabarit (298 lignes).
  - Les 14 îlots Java des exemples font 704 lignes.
- **Couplage au framework** : seuls 25 fichiers sur 107 importent Spring ou servlet, soit environ 2 850 lignes. Il s'agit surtout de `securite`, `configuration`, `essai`, de l'habillage HTTP et de `JdbcTemplate`. `modele`, `expressions`, `json` et `moteur` ne dépendent pas de Spring.
- **Moteur de référence JS** : environ 3 900 lignes dans `src/execution/`, plus 870 pour `evaluation.js` et `operateurs.js`.
- **Ce qui est déjà en boîte noire et donc réutilisable tel quel par toute cible** :
  - vecteurs en JSON : 521 expressions et 95 filtres (`tests/vecteurs/`) ;
  - scénarios (`npm run scenarios -- --url`) ;
  - rangs 0 à 5 et contrôles dérivés, famille `reference` (comparaison à l'oracle) comprise (`npm run fabriquer -- --cible <module>`) ;
  - `outils/comparer-avec-reference.sh` ;
  - client web générique (fichiers statiques et `/api/meta/app`) et ses 98 parcours Playwright.
- **Coût d'une nouvelle cible pour le reste de la fabrique** : un `cibles/<nom>/cible.js` d'environ 400 lignes, le portage des 14 îlots (par l'atelier) et un job d'intégration continue.
- **Calendrier observé** : le socle Java a été fait en 4 étapes, du 4 au 6 décembre, avec des sessions en parallèle. Je n'ai pas de compte exact en jours-agent ; mon estimation est de 8 à 12.

## 2. Tableau comparatif

| Critère | Quarkus 4 (JVM ; natif en option) | .NET 10 LTS, ASP.NET Core + Npgsql/Dapper | Node 24 / TypeScript, Fastify 5 + pg | Go (net/http + pgx v5) |
|---|---|---|---|---|
| Demande entreprise en Afrique de l'Ouest francophone | Forte pour Java ; Quarkus lui-même est rare dans les annonces | **Seconde stack après Java** dans les banques et institutions : annonces AFG Bank (C#/ASP.NET), BAD Abidjan (.NET senior), offres « DOTNET, JAVA » au Sénégal | Moyenne : fintech, agences, profils full-stack. Rare dans les SI bancaires | Faible localement : absente des annonces relevées ; Wave, par exemple, est en Python |
| Tendance mondiale | Java : 78 % des développeurs Java travaillent côté serveur (JetBrains 2025) | ASP.NET Core utilisé par 19,7 % des répondants (Stack Overflow 2025) | Node.js en tête à 48,7 % (Stack Overflow 2025) | Langage le plus souhaité, 11 % (JetBrains 2025) |
| Éprouve l'indépendance du modèle ? | **Faiblement** : on réutiliserait le noyau Java, donc mêmes défauts que spring-react | **Oui** : autre langage, autre runtime, autres types de dates et de nombres, sans code commun | **Faiblement** si l'on réutilise `src/execution` : la comparaison à l'oracle devient en partie tautologique. Oui pour un portage séparé | **Oui** |
| Réutilisation possible | Environ 80 % du socle Java, une fois un module `defar-noyau` extrait. Jackson 3 des deux côtés | Le portage suit la structure Java paquet par paquet ; aucun code repris | Évaluateur et moteur JS repris, mais il faut rendre le magasin asynchrone et SQL, ce qui touche l'oracle lui-même | Aucune |
| Nombres exacts | BigDecimal, comme spring-react | `decimal`, 28 à 29 chiffres : suffit pour les vecteurs, mais le dépassement est à traiter comme l'erreur `depassement` de la référence JS | Il faut une bibliothèque décimale ; les nombres JS sont flottants | `cockroachdb/apd` ou `shopspring/decimal` |
| Pièges propres à la stack | Le natif demande GraalVM/Mandrel ; les Dev Services veulent Docker et doivent être coupés | EF Core inadapté (pas de classes d'entités) : prendre Npgsql + Dapper, à l'image de `JdbcTemplate`. Pas de Flyway : migrations maison ou DbUp. NodaTime recommandé pour les fuseaux | Risque de mode commun avec l'oracle | `encoding/json` perd l'ordre des clés, or la famille `reference` compare les métadonnées « ordre compris » : il faut une structure ordonnée. Gestion d'erreurs verbeuse |
| Testable ici (Linux, PostgreSQL 16, sans Docker) | JVM : oui (Maven Central joignable, Quarkus 4.0.1 publié). **Natif : non** (GraalVM introuvable, téléchargement GitHub refusé) | **Oui** : `dotnet-sdk-10.0` (10.0.115) est dans l'archive Ubuntu noble-updates et `api.nuget.org` répond. Le SDK n'est pas encore installé | Oui (npm joignable ; Fastify 5.12.8, novembre 2026) | Oui (Go 1.24.7 installé mais ancien ; `proxy.golang.org` joignable pour une chaîne récente ; pgx v5.13.0, novembre 2026) |
| Effort estimé en jours-agent | **3 à 5** | **10 à 14** | 5 à 8 en réutilisant, 9 à 12 en portant | 12 à 17 |

## 3. Recommandation

Pour cette famille (second socle serveur), je recommande **.NET 10 LTS : ASP.NET Core minimal APIs, Npgsql + Dapper, NodaTime, JwtBearer pour OIDC**.

1. **C'est la seule option qui répond à la fois au marché et à l'objectif.** Java/Spring domine les annonces relevées à Dakar et Abidjan. .NET/C# arrive juste derrière dans les banques et les institutions financières. Une cible .NET ouvre donc les clients « Microsoft » que spring-react ne couvre pas.
2. **L'indépendance est réellement mise à l'épreuve.** Aucun code n'est partagé avec l'oracle JS ni avec le socle Java. Un écart relevé par la famille `reference` ou par les scénarios désigne alors un manque de la spécification (`docs/execution.md`, `docs/contrat-api.md`, `docs/modele-resolu.md`), et c'est précisément ce qu'on veut découvrir.
3. **Version** : .NET 9 n'est plus supporté depuis le 10 novembre 2026, comme .NET 8. **.NET 10 est la LTS, supportée jusqu'au 14 novembre 2028.** La consigne « .NET 9 » est donc à remplacer par .NET 10.
4. **EF Core est à écarter.** Le socle exécute un modèle chargé au démarrage, sans classes d'entités. On garde l'architecture de spring-react : SQL paramétré construit depuis le modèle.

Quarkus est une option bon marché pour plus tard, comme **variante de conditionnement** (natif, empreinte mémoire), pas comme preuve d'indépendance. Je ne recommande pas Node en réutilisant le moteur : la comparaison à l'oracle perdrait sa valeur. Go a une demande régionale faible.

## 4. Découpage et estimation pour .NET 10 (10 à 14 jours-agent)

| Étape (calquée sur l'avancement de spring-react) | Jours-agent |
|---|---|
| 1. Fondations : JSON décimal et ordonné, chargement du modèle résolu, évaluateur, 521 + 95 vecteurs (xUnit), traduction des filtres en SQL avec les 95 cas sur PostgreSQL, schéma | 2 à 3 |
| 2. Données, moteur, API : droits et cloisonnement, écritures et validations (`422`), listes, méta `defar-meta/1`, OpenAPI par utilisateur, erreurs RFC 9457, mode essai (Basic, jeu d'essai, horloge) | 3 à 4 |
| 3. Processus : transitions, circuits d'approbation, délais, événements après transaction (`FOR UPDATE SKIP LOCKED`), notifications, reprise périodique | 2 à 3 |
| 4. Production et assemblage : `cibles/dotnet/cible.js` (`assembler`, `construire` par `dotnet publish`, `demarrer`, `verifierIlot` par la compilation d'un seul fichier), migrations, OIDC, interfaces d'îlots et portage des 14 îlots par l'atelier, job d'intégration continue | 2 à 3 |
| Recette contradictoire, comparaison à l'oracle sur les 3 applications, rattrapage des agrégats (en cours dans le moteur de référence) | 1 à 2 |

## 5. Risques

- **Cible mouvante** : les agrégats et la clé date sont en cours dans la référence et dans spring-react (tâches 11 à 14). Il vaut mieux démarrer après leur stabilisation ou prévoir un rattrapage.
- **Spécification implicite** : une partie du comportement n'existe peut-être que dans le code JS ou Java (ordre des contrôles, formats français des notifications, messages d'erreur). C'est le but de l'exercice, mais chaque écart coûte une décision et une mise à jour de `docs/execution.md`.
- **Arithmétique et dates** :
  - `decimal` limité à 28-29 chiffres, à comparer aux 34 chiffres de Java et à `depassement` en JS ;
  - fuseaux IANA : ICU est présent ici ; NodaTime recommandé ;
  - tri « par points de code » : `CompareOrdinal` compare des unités UTF-16, comme Java et JS.
- **Charge de maintenance** : toute évolution du métamodèle se fait désormais dans trois moteurs (JS, Java, C#). Le coût est récurrent, pas seulement initial.
- **Îlots par cible** : chaque partie « à implémenter » doit exister en Java **et** en C#. L'atelier le fait, mais cela double la surface non déterministe et la provenance.
- **Conditionnement** : non vérifiable ici (pas de Docker, pas d'hébergement IIS ou Windows).

## 6. Ce qui serait vérifiable automatiquement ici

L'environnement dispose de Linux, de PostgreSQL 16 (`initdb` sous `/usr/lib/postgresql/16/bin`, via `cibles/spring-react/outils/postgres-local.sh`), de Chrome (`/usr/bin/google-chrome`, ou `/opt/pw-browsers/headless_shell_as_downloaded/chrome-headless-shell` à passer dans `DEFAR_CHROMIUM`), de Node 22, Java 21 et Maven. Il faudrait seulement `apt-get install dotnet-sdk-10.0`.

**Vérifiable automatiquement :**

- les 521 vecteurs d'expressions et les 95 de filtres, en mémoire et traduits en SQL sur PostgreSQL ;
- les rangs 0 à 5 par `npm run fabriquer -- examples/<app> --cible dotnet` sur `gestion-salles` (20 scénarios), `suivi-achats` (41) et `conges` (20) ;
- les contrôles dérivés (496 sur gestion-salles), famille `reference` comprise, et la comparaison différentielle par l'équivalent de `comparer-avec-reference.sh` ;
- les 98 parcours Playwright du client web, joués contre le serveur .NET ;
- OIDC : seulement de façon partielle, avec un JWKS local et des jetons signés en test.

**Non vérifiable ici :**

- OIDC contre un vrai fournisseur ;
- image de conteneur et Compose ;
- Quarkus natif (aucune option n'en dépend dans la recommandation) ;
- performances et montée en charge ;
- hébergement Windows ou IIS.

## Sources

Annonces d'emploi (ponctuelles, à prendre comme indices et non comme une étude de marché) :
- [GoAfrica Sénégal, full-stack senior .NET/C# (décembre 2025)](https://www.goafricaonline.com/sn/emploi/job-14157-developpeur-fullstack-senior-net-c)
- [GoAfrica Sénégal, Java/Spring/React](https://www.goafricaonline.com/sn/emploi/job-15539-developpeur-fullstack-senior-java-react)
- [GoAfrica Sénégal, Java/Angular](https://www.goafricaonline.com/sn/emploi/job-13078-developpeur-senior-full-stack-java-angular)
- [emploi.ci, Lead Java JEE (avril 2026)](https://www.emploi.ci/node/1417104)
- [emploi.ci, développeur .NET](https://emploi.ci/offre-emploi-cote-ivoire/dotnet-developer-mf-1386341)
- [AFG Bank, postes .NET (décembre 2025)](https://yop.l-frii.com/s/9qfdo9j)
- [BAD, postes .Net senior (avril 2026)](https://yop.l-frii.com/emploi/postulez-pour-ces-nouveaux-postes-vacants-a-la-bad-09-avril-2026/)
- [SIB, Java/Grails (GoAfrica CI)](https://www.goafricaonline.com/ci/emploi/job-11116-eoi-recruitment-of-senior-javagrails-developers-tcis)
- [Wave, stack Python et Postgres](https://boards.greenhouse.io/wavemm1/jobs/5254152004)

Systèmes bancaires de la zone :
- [Orabank sur Sopra Amplitude dans 12 pays](https://www.fintechfutures.com/?p=672841)
- [Orange Bank Africa sur Temenos](https://www.alwihdainfo.com/Orange-Bank-Africa-deploie-la-solution-SaaS-de-Temenos_a91042.html.md)

Tendances mondiales :
- [Stack Overflow Developer Survey 2025](https://survey.stackoverflow.co/2025/technology/)
- [Visual Studio Magazine, ASP.NET Core à 19,7 %](https://visualstudiomagazine.com/Articles/2025/08/01/Stack-Overflow-Dev-Survey-Visual-Studio-VS-Code-Hold-of-AI-IDEs-to-Remain-on-Top.aspx?admgarea=ALM)
- [JetBrains, State of Developer Ecosystem 2025](https://blog.jetbrains.com/research/2025/10/state-of-developer-ecosystem-2025/)
- [JetBrains, State of Java 2025](https://lp.jetbrains.com/the-state-of-java-2025)
- [heise, résultats JetBrains 2025](https://heise.de/-10771317)
- [BCG 2026, développeurs en Afrique](https://www.bcg.com/publications/2026/develop-the-developers-a-strategic-priority-for-africa)

Versions et cycles de support :
- [.NET, STS supportées 24 mois](https://devblogs.microsoft.com/dotnet/dotnet-sts-releases-supported-for-24-months/)
- [.NET 8 et 9, fin de support](https://devblogs.microsoft.com/dotnet/dotnet-8-9-end-of-support/)
- [Politique de support .NET](https://dotnet.microsoft.com/platform/support/policy/dotnet-core)
- [Annonce de Quarkus 4.0](https://quarkus.io/blog/quarkus-4-0-released/)
- [endoflife.ai, Quarkus 4.0 non LTS](https://endoflife.ai/quarkus-framework/4.0)
- [Red Hat build of Quarkus 3.33 LTS](https://developers.redhat.com/index%2ephp/articles/2026/07/03/red-hat-build-quarkus-3-33-lts-release)

Versions relevées directement dans les registres :
- [npm Fastify](https://registry.npmjs.org/fastify)
- [proxy Go, pgx](https://proxy.golang.org/github.com/jackc/pgx/v5/@latest)
- [NuGet Npgsql](https://api.nuget.org/v3-flatcontainer/npgsql/index.json)
- [Maven Central, quarkus-bom](https://repo1.maven.org/maven2/io/quarkus/platform/quarkus-bom/maven-metadata.xml)

Accès réseau : `quarkus.io` et `jobs.dcg.co` ne se résolvent pas depuis cette session. Les dates de Quarkus 4.0 (beta en octobre 2026, version finale annoncée le 25 novembre 2026 par un site tiers, 4.0.1 publiée sur Maven Central) viennent donc de résumés de recherche et de la métadonnée Maven, pas de la page officielle. Les téléchargements directs de .NET (builds.dotnet.microsoft.com) et de GraalVM (GitHub) sont refusés ; l'archive Ubuntu, NuGet, npm, Maven Central et le proxy Go répondent.

---

## Annexe : Plateforme existante (Jmix, low-code, ERP)

Étude : cible sur une plateforme existante (Jmix, Odoo, Directus, Appsmith/ToolJet, Camunda)

Je n'ai pas modifié le dépôt. Sources lues dans le dépôt : `docs/orientation.md`, `docs/contrat-api.md`, `docs/fabrication.md` (contrat des cibles), `docs/cibles/spring-react.md`, `docs/execution.md` (droits, circuits), `clients/web/AVANCEMENT.md`, et les notes `research_notes/…/5-verification.md` et `plateformes_low_code.md`.

**Contradiction relevée.** L'introduction de `CLAUDE.md` dit encore « Jmix/Vaadin en premier ». `docs/orientation.md` (« Décisions révisées ») a remplacé ce choix par `spring-react`, et c'est lui qui fait foi. Il faudrait corriger `CLAUDE.md`.

## 1. Ce qu'une cible doit honorer

Le contrat de cible (`src/fabrication/cibles.js`) demande quatre choses : assembler l'application, la construire, la démarrer **en mode essai**, et servir **le contrat d'API**. Les rangs 3 à 5 sont joués par cette API. Cela comprend :
- les points d'entrée `/api/essai/*` : réinitialisation, horloge figée, `observer`, événements ;
- `_allowed.unavailable`, avec le motif de chaque transition indisponible ;
- les erreurs 422 groupées, avec leurs codes.

Une plateforme du marché a donc deux façons d'entrer dans la chaîne :

- **(A) Interpréter le modèle résolu.** Un module générique de la plateforme lit `modele.json` et configure la plateforme : tables, rôles, vues, actions.
- **(B) Générer de façon déterministe.** On produit un module Odoo, un projet Jmix, un instantané de schéma Directus ou un fichier BPMN. Le résultat est vérifié par les mêmes scénarios.

Dans les deux cas, il faut **une façade qui sert le contrat d'API**. Sans elle, ni les scénarios, ni les contrôles dérivés, ni la comparaison à l'oracle ne s'appliquent.

Le point dur est la sémantique de `docs/execution.md`, qu'aucune plateforme n'a nativement :
- chaque rôle ne compte que pour les enregistrements que son filtre lui montre ;
- les droits s'additionnent par enregistrement : on peut modifier si l'un des rôles **qui voient** l'enregistrement peut modifier ;
- le niveau d'un attribut dépend de l'enregistrement ;
- les approbateurs voient l'enregistrement qu'ils ont à approuver ;
- un enregistrement modifié ne doit pas sortir du périmètre de son auteur (sinon `403`) ;
- un enregistrement invisible répond `404` ;
- les nombres sont des décimaux exacts ;
- les filtres traitent les valeurs vides de façon précise ;
- les événements sont livrés après la transaction ;
- l'horloge du mode essai est figée.

D'où un dilemme. Soit la façade porte cette sémantique, et l'on réécrit le socle à côté de la plateforme. Soit l'interface native de la plateforme applique ses propres droits, et elle diverge de l'API. Les contrôles du rang 4 (matrice des droits, cloisonnement) ne voient que l'API.

## 2. Options comparées

| Option | Mode possible | Apport (adoption, écosystème) | Fidélité du comportement | Droits et cloisonnement | Workflow et approbations | Licence et pérennité (2025-2026) | Vérifiable ici |
|---|---|---|---|---|---|---|---|
| **Jmix 3** (Spring Boot 4, Vaadin 25.1, Flowable 8, sorti le 30 juin 2026) | B seulement : entités JPA et vues compilées par application, donc du code par application | Pile Java d'entreprise, interface d'administration riche, rapports ; c'était le choix initial du projet | Moyenne : la façade peut reprendre des parties de `defar-socle` (expressions, processus) | Les rôles de ressources s'additionnent. Les politiques JPQL ne filtrent que la racine du graphe (il faut des prédicats pour les collections imbriquées) et ne s'appliquent que par `DataManager`. Les droits sur les attributs sont fixés par rôle, pas par enregistrement (inférence) | Le module BPM est commercial, et son portage vers 3.0 n'était pas confirmé à la sortie. Les circuits defar seraient à recoder ou à reprendre du socle | Cœur Apache 2.0 ; BPM payant (licence par instance) ; sortie repoussée de février à juin 2026 | **Non** : Jmix n'est pas sur Maven Central (`io.jmix.core:jmix-core` absent) et `global.repo.jmix.io` est injoignable |
| **Odoo 19 Community** (LGPL) | A (module générique) ou B (module Python généré) | Très large adoption, modules ERP (RH, achats), application mobile, courriel | Faible à moyenne. Les champs `Float` sont des flottants Python, pas des décimaux exacts (connaissance non vérifiée ici). La sémantique des domaines sur `False`/NULL diffère de celle des filtres defar | Règles de groupe combinées par OU, règles globales par ET, règles par défaut permissives. Les droits d'accès (ACL) et les règles par groupe se combinent indépendamment, ce qui permet un mélange entre groupes absent de defar. Les droits sur les champs (`groups`) sont fixes | États et boutons à générer. L'application Approvals est réservée à l'édition Enterprise ; en Community, il faut des modules tiers de licences variées | Version majeure chaque année, chaque module est à migrer. XML-RPC et JSON-RPC sont dépréciés en 19 au profit de JSON-2, avec une date de suppression incertaine | **Non** : Odoo n'est pas sur PyPI (`odoo` 1.0 n'y est qu'un nom réservé), `nightly.odoo.com` est injoignable et `github.com/odoo` répond 403 |
| **Directus 12** | A, le plus naturel : schéma et politiques créés par l'API depuis le modèle, plus des extensions pour le contrat | Interface d'administration et API REST/GraphQL immédiates sur PostgreSQL | Moyenne si la sémantique vit dans une extension ; faible sinon | Filtres d'éléments des politiques combinés par OU, proche de defar. Le cumul de politiques qui se recouvrent a déjà causé une faille (CVE-2025-27089, modification de champs non prévus) | Pas de machine à états ni de circuit ; les Flows sont de l'automatisation | Licence BSL 1.1 en 2025, puis MSCL en v12. Gratuit en dessous de 50 salariés et de 5 M$ de chiffre d'affaires ; limites de l'auto-hébergement au-delà, contestées par la communauté | **Oui** : `directus` 12.7.0 est sur npm, avec le PostgreSQL local et Chromium pour l'interface |
| **Appsmith / ToolJet** | Ni A ni B comme cible : ce sont des constructeurs d'interfaces posés sur une source de données | Constructeur d'écrans connu des équipes internes | Sans objet : ils n'ont pas de couche de données propre, la sécurité reste au serveur | Contrôle d'accès fin payant (Appsmith Business) ; sécurité par ligne de ToolJet réservée à l'édition Enterprise | Aucun | Appsmith : Apache 2.0 pour le cœur | **Non** : l'auto-hébergement passe par Docker. Construire ToolJet depuis les sources n'a pas été essayé |
| **Camunda 8 / Camunda 7 / Flowable / Operaton** | Ni l'un ni l'autre comme cible : ce sont des moteurs de processus BPMN, pas des applications. Un **export BPMN** déterministe des workflows est en revanche possible | Interopérabilité avec des équipes qui ont déjà du BPMN | Un workflow à états sur une entité se traduit en BPMN (tâches utilisateur, passerelles, minuteries), mais l'état métier reste dans la base de l'application | Sans objet | Riche, mais redondant avec les circuits déjà exécutés par le socle | Camunda 8.6 et suivants : licence payante en production. Camunda 7 Community : fin de vie le 14 octobre 2025. Flowable 8.0.0 et Operaton 2.2.2 : Apache 2.0, sur Maven Central | **Partiellement** : Flowable 8 ou Operaton embarqués sous JUnit peuvent déployer et simuler un BPMN exporté. Camunda 8 : non (testcontainers ou Docker requis, licence) |

## 3. Recommandation pour cette famille

1. **Ne pas faire d'une plateforme existante une cible de production maintenant.** Elle n'honore le principe « exécuter le modèle » qu'au prix d'une façade qui recode la sémantique de defar. Elle crée aussi deux sources de vérité pour les droits (interface native et API), que le bon de livraison ne saurait pas couvrir. Elle n'est pas une bonne preuve d'indépendance du modèle non plus : les écarts y seraient imposés par la plateforme. Pour la seconde cible (priorité 5), mieux vaut un client mobile qui consomme le contrat, ou un autre socle interprète.
2. **Traiter cette famille par l'interopérabilité, à faible coût :**
   - ces plateformes consomment le contrat d'API et `/api/openapi.json` : Appsmith, ToolJet et Odoo comme clients ou intégrateurs ;
   - un export BPMN des workflows, à titre documentaire et pour l'interopérabilité, vérifié par déploiement dans un Flowable 8 ou un Operaton embarqué.
3. **Ne rouvrir le sujet que sur une demande ferme** (une organisation impose Odoo ou Jmix), avec une porte d'entrée chiffrée :
   - une étude de 3 à 5 jours-agent qui mesure la part des contrôles des rangs 3 et 4 qui passent **avec l'application native des droits par la plateforme**, sans logique dans la façade ;
   - critères proposés : 100 % sur les familles `droits` et `cloisonnement`, au moins 95 % sur le reste ; sinon, abandon.
   - Ordre de préférence : **Jmix** pour un environnement Java (même JVM, reprise de parties de `defar-socle`), **Odoo** pour une organisation qui vit dans l'ERP, **Directus** seulement sous son seuil de licence.
4. **Piège à éviter.** On pourrait faire tourner le moteur de référence JS dans une extension Directus, Directus servant de magasin. La fidélité serait gratuite, mais l'oracle deviendrait du code de production (`orientation.md` l'exclut), et la comparaison du rang 3 et de la famille `reference` opposerait le moteur à lui-même.

## 4. Effort estimé (jours-agent)

Étalonnage : le socle `spring-react` (environ 16 700 lignes Java, moteur JS de référence d'environ 4 000 lignes) a été porté sur 2 à 3 jours calendaires avec plusieurs agents, soit à peu près 8 à 12 jours-agent. Il avait l'avantage d'une liberté totale de conception.

| Travail | Jours-agent | Remarques |
|---|---|---|
| Export BPMN déterministe et tests sur Flowable ou Operaton embarqué | 2 à 4 | Faisable ici |
| Générateur d'application Appsmith ou ToolJet branchée sur le contrat (client de remplacement) | 5 à 10 | Peu de valeur : `clients/web` est déjà générique et recetté |
| Étude « porte d'entrée » (une plateforme, `gestion-salles`, rangs 2 à 4) | 3 à 5 | Directus est faisable ici ; Jmix et Odoo demandent d'ouvrir le réseau |
| Cible Directus (interprétation, extension qui sert le contrat, essai, circuits) | 20 à 30 | Environ 70 % de la sémantique serait recodée dans l'extension |
| Cible Jmix (génération JPA et vues, rôles, façade appuyée sur `defar-socle`, workflow sans le module BPM) | 25 à 40 | Plus des droits réseau vers le dépôt Jmix |
| Cible Odoo (module générique ou généré, ACL et règles, vues, façade JSON, essai, approbations) | 30 à 45 | Plus la migration à chaque version majeure annuelle (environ 3 à 5 jours-agent par an) |

## 5. Risques

1. **Divergence entre l'interface native et l'API.** Les rangs 3 et 4 ne voient que l'API ; il faudrait marquer l'interface native « hors du champ » ou la vérifier par Playwright, ce qui est fragile.
2. **Dérive par personnalisation.** Odoo Studio ou l'administration Directus permettent de modifier l'application hors du modèle, et le modèle cesse alors d'être la spécification.
3. **Licences instables.** Directus est passé de GPL à BSL puis à MSCL, Camunda 8.6 exige une licence en production, Camunda 7 Community est en fin de vie, la licence de NocoBase a changé en 2026, le module BPM de Jmix est payant.
4. **Rythme des versions.** Odoo publie une version majeure par an et déprécie ses API ; Jmix 3 est sorti avec quatre mois de retard et un module BPM en décalage.
5. **Sémantique inatteignable ou coûteuse.** Décimaux exacts (`Float` d'Odoo), valeurs vides dans les filtres, `_allowed.unavailable`, contrôle du périmètre, horloge figée et échéances, livraison des événements après la transaction.
6. **Parties à implémenter dans la langue de la plateforme** (Python, Groovy ou Java). Il faut un contrat d'îlot par cible et `verifierIlot`. C'est faisable, mais l'atelier double.

## 6. Ce qui est vérifiable automatiquement ici

Environnement constaté le 6 décembre 2026 : Linux, Java, Maven, Gradle, Node 22, Python 3.13, PostgreSQL local, Chromium. La commande `docker` existe, mais aucun démon ne répond.

- **Oui :**
  - Directus 12.7.0 (npm) sur le PostgreSQL local, avec les rangs 2 à 4 de la chaîne par `--cible ./cible-directus.mjs` et Playwright sur l'interface d'administration ;
  - Flowable 8.0.0 et Operaton 2.2.2 (Maven Central) embarqués, pour déployer et simuler un BPMN exporté ;
  - les vecteurs `tests/vecteurs/` rejoués contre toute traduction de filtres (domaines Odoo, filtres Directus, JPQL), dès que la traduction tourne localement.
- **Non sans changer l'environnement :**
  - Jmix (dépôt `global.repo.jmix.io` à autoriser) ;
  - Odoo (`nightly.odoo.com` ou `github.com/odoo` à autoriser ; compatibilité avec Python 3.13 à confirmer).
- **Non :** Camunda 8 (testcontainers ou Docker, licence), Appsmith et ToolJet (Docker).

Je n'ai pas pu ouvrir les pages des éditeurs : `docs.jmix.io`, `www.jmix.io`, `www.odoo.com`, `directus.io` et `www.nocobase.com` ne se résolvent pas dans cette session, et il faudrait les autoriser dans les réglages réseau. Les points tirés de ces sites reposent sur des extraits de recherche, à revérifier avant toute citation. Trois points viennent de ma connaissance et n'ont pas été vérifiés ici : les flottants d'Odoo, le préfixe `x_` imposé aux modèles créés à l'exécution dans Odoo, et les droits sur les attributs de Jmix fixés par rôle plutôt que par enregistrement.

## Sources

- Jmix 3.0 : [notes de version](https://docs.jmix.io/jmix/whats-new/release-3.0.html), [annonce](https://www.jmix.io/blog/jmix-3-0-is-released/), [report à juin 2026 et module BPM](https://forum.jmix.io/t/release-schedule-update-2-8-lts-in-march-3-0-in-june/7313), [forum, sortie de 3.0](https://forum.jmix.io/t/jmix-3-0-released/7517), [module BPM sur la Marketplace (2.8.1)](https://www.jmix.io/marketplace/bpm/)
- Jmix, droits et licence : [rôles par ligne](https://docs.jmix.io/jmix/security/row-level-roles.html), [combinaison des rôles](https://docs.jmix.io/jmix/security/combining-roles.html), [abonnements et prix](https://jmix.io/subscription-plans-and-prices), [BPM et abonnement](https://docs.jmix.io/2.x/jmix/2.3/bpm/index.html)
- Odoo : [sécurité (19.0)](https://www.odoo.com/documentation/19.0/es/developer/reference/backend/security.html), [dépréciation de XML-RPC (PR de la documentation)](https://mergebot.odoo.com/odoo/documentation/pull/16765), [migration vers JSON-2](https://www.cybrosys.com/blog/how-to-migrate-xml-rpc-and-json-rpc-integrations-to-json-2-in-odoo-20), [Approvals (Enterprise)](https://www.cybrosys.com/odoo/odoo-books/v19/approvals/), [exemple de module tiers d'approbation](https://apps.odoo.com/apps/modules/19.0/dynamic_approval_workflow)
- Directus : [contrôle d'accès](https://directus.io/docs/guides/auth/access-control), [CVE-2025-27089](https://osv.dev/vulnerability/CVE-2025-27089), [licence v12 (MSCL)](https://directus.com/resources/directus-v12-license-change), [discussion v12](https://community.directus.com/t/everything-v12-upgrades-new-features-and-mscl-license/2237), [FAQ BSL](https://directus.io/bsl-faq)
- Appsmith et ToolJet : [sécurité par ligne de ToolJet](https://docs.tooljet.com/docs/app-builder/dynamic-access-rule/row-level-security/), [dépôt Appsmith (Apache 2.0)](https://github.com/appsmithorg/appsmith), [prix d'Appsmith en 2026 (source tierce)](https://dev.to/beton/appsmith-pricing-teardown-2026-4mpo)
- Camunda, Flowable, Operaton : [licences Camunda](https://docs.camunda.io/docs/reference/licenses/), [licence de Camunda 8 Self-Managed](https://camunda.com/blog/2024/04/licensing-update-camunda-8-self-managed/), [fin de vie de Camunda 7](https://camunda.com/de/platform-7/), [Operaton](https://github.com/operaton/operaton), [forks de Camunda 7 comparés](https://wz-it.com/en/blog/camunda-7-end-of-life-operaton-cibseven-fluxnova-compared/), [versions de Flowable](https://github.com/flowable/flowable-engine/releases)
- NocoBase (contexte sur les licences) : [annonce du changement de licence](https://dev.to/nocobase/nocobase-open-source-license-and-pricing-adjustments-1bcj), [mise à jour du 26 février 2026](https://www.nocobase.com/en/blog/weekly-updates-20260226)
- Registres consultés dans cette session (Maven Central, PyPI, npm), le 6 décembre 2026.
