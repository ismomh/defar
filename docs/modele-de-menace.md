# Modèle de menace d'une application fabriquée

> **Statut :** écrit le 22 décembre 2026 (lot L4, recommandation SEC-03). Il décrit la cible `spring-react`. À relire à chaque nouvelle voie d'entrée, et avant la première mise en production. **Aucun test d'intrusion indépendant n'a eu lieu.**

## Ce qu'on protège

Les demandes et leurs pièces jointes, les données du personnel, les décisions prises (qui, quand, dans quel ordre), les signatures déposées, et la disponibilité de l'application.

## Mode de déploiement

**Une application = une base, un serveur d'application, une adresse.** defar n'héberge pas plusieurs organisations dans une même application : la séparation entre applications est celle des bases, des comptes et des audiences de connexion. À l'intérieur, la portée d'un rôle sépare les structures.

| Frontière | Ce qui la garde |
|---|---|
| Navigateur → mandataire | HTTPS ; les en-têtes `X-Forwarded-*` du client sont écartés |
| Mandataire → application | seul le mandataire est publié ; le port de gestion ne l'est pas |
| Application → base | compte sans droit de superutilisateur ; requêtes paramétrées |
| Application → fournisseur d'identité | émetteur, audience, signature et dates du jeton vérifiés |
| Application → serveur d'envoi des courriels | `STARTTLS` exigé et nom du certificat vérifié, sauf réglage contraire de l'exploitant |
| Application → services | adresses déclarées dans le modèle, `https` exigé, redirections refusées |
| Entre modules | références vers les seuls éléments exportés |
| Entre personnes | droits, filtres et portées, appliqués par le serveur |

## Menaces et réponses

| Menace | Réponse | Preuve |
|---|---|---|
| Se faire passer pour un autre | connexion déléguée ; jeton d'une autre application refusé ; pas de cookie, donc pas de requête forgée depuis un autre site | parcours Keycloak et `SecuriteProductionTest` en CI |
| Laisser le mode d'essai ouvert | refus de démarrer en essai avec une connexion réelle ; routes d'essai absentes en production | `GardeDuModeEssaiTest`, `SecuriteProductionTest` |
| Lire ou modifier ce qui n'est pas à soi | contrôle à chaque voie, réponse « introuvable » sans rien révéler | [`matrice-acces.md`](matrice-acces.md), familles du rang 4 sur chaque application |
| S'approuver soi-même | approbateurs relus au moment de décider, exclusions | familles `transitions` et `exclusions` |
| Injecter du SQL | valeurs en paramètres ; noms issus du seul modèle ; opérateurs en liste fermée | vecteurs rejoués en base |
| Injecter du code dans la page | politique de contenu stricte ; textes échappés par le client ; un SVG importé dans le studio n'est jamais gardé ni servi, ses formes sont recopiées dans une liste fermée ([`icones.md`](icones.md)) | `SecuriteProductionTest`, `tests/icones.test.js` |
| Déposer un fichier piégé | type et taille contrôlés, droits de lecture | famille `fichiers` ; **pas d'antivirus** |
| Piéger un tableur par une formule | cellules neutralisées à l'export | vecteurs `tests/vecteurs/tableau.json`, rejoués par les deux moteurs |
| Atteindre le réseau interne par un appel sortant | adresse fixée par l'exploitant, jamais par une donnée | `PrimitivesEnProductionTest` |
| Apprendre une demande par un courriel égaré | courriel à la seule adresse de la fiche, chiffrement exigé jusqu'au serveur d'envoi, lien qui ne sert qu'au destinataire ; mode `notice`, sans rien de la demande | famille `courriels`, `EnvoiSmtpTest` ; **en mode `full`, le texte de la notification sort de l'application** |
| Lire un secret | variables d'environnement, jamais au journal ni dans l'image | `PrimitivesEnProductionTest.aucunSecretJournalise` |
| Modifier une version entre son approbation et son installation | empreintes vérifiées avant l'installation | [`livraison.md`](livraison.md) |
| Code écrit à la main qui contourne les droits | contrat, lecture du texte, relecture | [`code-specifique.md`](code-specifique.md) |
| Faille d'une bibliothèque | audit à chaque changement | ci-dessous |
| Perdre les données | sauvegarde et restauration éprouvées | essai « Exploitation » en CI |

## Dépendances

**Règle : aucune faille connue élevée ou critique à la livraison.** La CI interroge à chaque changement la base ouverte [OSV](https://osv.dev), sans compte, avec les seuls noms et versions des composants :

- bibliothèques Java du socle et bibliothèques de l'interface web : `node cibles/spring-react/outils/audit-dependances.mjs` ;
- outillage de la fabrique et studio : `npm audit --audit-level=high`.

Une faille sans gravité connue arrête aussi. Une base qui ne répond pas fait échouer le contrôle. Quand aucune version corrigée n'existe et que la faille ne nous atteint pas, une exception **datée et motivée** se consigne dans `cibles/spring-react/audit-exceptions.json` (`id`, `raison`, `jusqua`) ; à sa date, le contrôle échoue de nouveau.

**Une application en service** ne passe plus par la CI : l'exploitant rejoue l'audit chaque mois sur les listes jointes à sa livraison (`composants-serveur.cdx.json`, `composants-client.cdx.json`), en les donnant en arguments à la même commande.

## Ce qui n'est pas couvert

| Sujet | État | À qui |
|---|---|---|
| Test d'intrusion indépendant | non fait ; à prévoir avant des données réelles | organisation |
| Journal probant des actions sensibles | conçu en principe (DA-05), à réaliser | L4, après L3 |
| Limitation du débit et des tentatives | aucune dans l'application ; celles de connexion relèvent du fournisseur d'identité | mandataire de l'organisation |
| Antivirus sur les pièces jointes | aucun | organisation |
| Chiffrement de la base et des sauvegardes | les sauvegardes sont en clair ; disque et lieu de copie à chiffrer | exploitant |
| Paquets du système dans les images | hors des listes de composants | exploitant |
| Signature des livraisons par une clé | empreintes seulement | L8 |
| Administrateur de la base ou du serveur | il peut tout lire et tout modifier sans trace dans l'application | organisation |
| Studio Web partagé | autre modèle : [`conception-studio-web.md`](conception-studio-web.md) | L7 |
