# Conception : envoi des courriels (chantier 17)

> **Statut :** proposée le 22 décembre 2026, choix retenus **par délégation** (DA-30 du [registre](decisions/registre.md)), sans code. Ismaël peut revenir sur chacun ; la section 11 liste ceux qui engagent le plus.
> **Origine :** décision 4 du [programme](programme-version-utilisable.md), retenue dans le produit fini par DA-24.
> **Périmètre :** envoyer par courriel les notifications qu'une application produit déjà. Ni nouveau destinataire, ni pièce jointe, ni réponse par courriel (section 9).

## 1. Le besoin et l'existant

Un approbateur qui n'ouvre pas l'application ne sait pas qu'une demande l'attend.

Le modèle sait déjà le dire, mais rien ne part :

| Ce qui existe | Ce qui manque |
|---|---|
| Le canal `email` d'un modèle de notification (`notifications.schema.json`). Les deux messages intégrés des circuits, « votre décision est attendue » et la relance, le portent d'office | L'envoi : les deux moteurs écrivent le canal dans la notification et s'arrêtent là |
| L'attribut d'adresse de la personne (`auth.user.email` de `app.json`), déclaré dans huit des neuf projets d'exemple | Sa lecture : aucun moteur ne s'en sert |
| Une file d'appels sortants avec reprises et bail (`defar_appel`, `Expediteur`) | Une file pour le courriel : celle-ci ne parle que HTTP (service, opération, chemin obligatoires) |
| Une ligne fixe « envoi réel des courriels » dans « Hors du champ » du bon | Une vérification |

Trois projets d'exemple ont neuf modèles qui demandent le courriel : `suivi-achats` (5), `conges` (2) et `gestion-salles` (2).

## 2. Le principe : un second canal, pas un second système

**C1. Un courriel est la copie d'une notification.** Le moteur décide à qui il s'adresse, une notification par personne, comme aujourd'hui. Le courriel suit : même destinataire, même objet, même texte. Il n'ajoute aucune règle de destinataire.

- Rôles, portée par structure, personnes écartées, relances et escalade valent donc sans travail de plus.
- **Délégation et intérim (chantier 20, DA-31)** : le remplaçant reçoit sa propre notification, donc son courriel ; la personne absente continue de recevoir la sienne. Le courriel ne connaît pas la notion de remplacement. Accord pris avec cette conception.
- Une reprise de données ne notifie personne : elle n'envoie rien. Les relances ultérieures d'un circuit qu'elle a ouvert, si.
- *Écarté :* une action `sendEmail` distincte de `notify`. Deux façons de prévenir la même personne finiraient par diverger.

**C2. L'adresse vient de la fiche de la personne, lue au moment de l'envoi.** C'est l'attribut `auth.user.email`, et lui seul.

- Une adresse corrigée sert dès la tentative suivante. La file et les journaux ne gardent que l'identifiant de connexion.
- *Écarté :* l'adresse du jeton de connexion. Elle ferait une seconde source, et manquerait pour qui ne s'est jamais connecté.
- Pas de fiche, pas d'adresse ou une adresse que le protocole refuse : pas de courriel. L'état est `sans-adresse`, sans nouvel essai, et il est compté (C8). La notification reste dans l'application.
- La valeur doit être **une** adresse. Le contrôle de saisie actuel admet une virgule (`a,b@exemple.org`) ; l'envoi, non.

## 3. Ce que reçoit la personne

**C3. Du texte simple, un lien, et rien à faire dans le message.** Exemple avec `gestion-salles` :

```text
De :     Gestion des salles <ne-pas-repondre@exemple.org>
À :      moussa.fall@exemple.org
Objet :  Votre décision est attendue : Comité de pilotage

Étape « Chef de service » — Réservation « Comité de pilotage ».

Ouvrir dans l'application :
https://salles.exemple.org/notifications/0198f2c4-…

Message automatique de Gestion des salles. Merci de ne pas y répondre.
```

- **Texte seul, sans HTML.** Une valeur saisie par un utilisateur ne peut pas y devenir du balisage, et les deux moteurs peuvent produire exactement le même texte. Le logo viendra si l'organisation le demande.
- **Aucun bouton « Approuver ».** Une décision se prend dans l'application, connecté, avec les contrôles du moment. Un message peut être transféré.
- **L'objet tient sur une ligne** : sauts de ligne et caractères de contrôle deviennent une espace, 200 caractères au plus. Sans cela, une valeur saisie pourrait ajouter des en-têtes.
- **En-têtes** : `Auto-Submitted: auto-generated`, pour que les répondeurs d'absence se taisent ([RFC 3834](https://www.rfc-editor.org/rfc/rfc3834.html), sections 2 et 5), et un `Message-ID` fixe par courriel, le même à chaque tentative.

**C4. Le lien passe par la notification.** `/notifications/<id>` la marque lue, puis ouvre l'enregistrement dans le bon écran, comme un clic sur la cloche.

- L'écran dépend des droits du lecteur : le navigateur le choisit déjà ainsi (`adresseDeNotification`), et le serveur n'a pas à le deviner.
- Le contrat gagne `GET /api/notifications/{id}`, réservé à son destinataire, `404` pour tout autre. Il sert aussi une notification au seul canal `email`, que la liste ne montre pas.
- L'adresse de base est `DEFAR_ADRESSE_PUBLIQUE`, qui devient obligatoire quand l'envoi est activé. Elle n'est jamais déduite de la requête : un appelant pourrait la choisir.
- Après connexion, le client revient déjà à l'adresse demandée (`session/oidc.ts`).

**C5. L'application peut taire le contenu.** Un courriel sort de l'application : il passe par des serveurs de messagerie, s'affiche sur un téléphone verrouillé, se transfère. Un réglage du modèle vaut pour toute l'application :

```json
"email": { "content": "notice" }
```

| Valeur | Objet | Texte |
|---|---|---|
| `full` (défaut) | celui de la notification | celui de la notification |
| `notice` | « Une notification vous attend » | le nom de l'application et le lien, sans aucune donnée |

- Il est dans le modèle, pas chez l'exploitant : savoir si l'objet d'une demande est sensible est une question métier, et elle se relit au bon.
- Il couvre aussi les deux messages intégrés des circuits, que l'analyste ne peut pas réécrire et qui citent toujours l'enregistrement.
- *Écarté pour l'instant :* un réglage par modèle de notification. L'analyste peut déjà retirer le canal `email` d'un message précis.
- **Avertissement nouveau du validateur**, `courriel-revele-membre` : un message adressé à un rôle cite un membre que ce rôle ne lit pas (`none`). Les messages sont rendus sans tenir compte des droits du destinataire ; c'est déjà vrai dans l'application, et plus gênant par courriel. Même idée que `document-revele-membre`.

## 4. L'envoi

**C6. Une file en base, écrite avec la notification.** Table `defar_courriel` : la notification, l'état, la tentative, la prochaine échéance, le bail, la dernière erreur, les dates. Une ligne par notification qui porte le canal `email`, **dans la même transaction** : une action annulée n'envoie rien.

- Le texte n'est pas recopié : il est lu dans la notification.
- L'envoi se fait hors transaction, sous bail, comme les appels sortants. Deux instances ne prennent pas la même ligne.
- *Écarté :* réutiliser `defar_appel`, comme le suggérait [`conception-primitives.md`](conception-primitives.md) (section 4.2). Ses colonnes obligatoires décrivent une requête HTTP. On reprend le mécanisme et les délais, pas la table.

| Situation | Suite |
|---|---|
| Accepté par le serveur | `envoye` |
| Refus définitif du message ou de l'adresse (`5xx` sur le destinataire ou le contenu) | `echec` |
| Refus de l'adresse d'envoi (réglage de l'exploitant), refus provisoire (`4xx`), serveur injoignable, délai dépassé, certificat refusé, identifiants refusés | nouvel essai après 1 min, 5 min, 15 min, 1 h, puis toutes les 4 h |
| Notification vieille de plus de 24 h | `expire` : une relance de l'avant-veille n'aide plus personne |
| Notification déjà lue dans l'application | `inutile`, vérifié avant chaque tentative |
| Pas d'adresse valable | `sans-adresse` |

- **Au moins une fois, pas exactement une fois.** Si l'application s'arrête entre l'acceptation du serveur et l'écriture de l'état, le message repart ; le `Message-ID` fixe permet de reconnaître le doublon.
- **Débit** : 30 messages par minute et par instance, une connexion à la fois, réglable. C'est la [limite d'Exchange Online](https://learn.microsoft.com/en-us/exchange/troubleshoot/send-emails/smtp-submission-improvements), la plus serrée que j'aie vérifiée. Pour la cible de 100 000 demandes par an, soit environ 400 par jour ouvré, et quatre courriels par demande (hypothèse), il part 1 600 messages par jour : moins d'une heure de débit. Un message à 500 personnes prend 17 minutes.
- **Conservation** : les lignes closes sont effacées après 30 jours, échecs compris. Elles ne portent ni texte ni adresse.

**C7. SMTP seulement, et chiffré.** C'est le seul protocole que toute messagerie accepte, sans dépendre d'un fournisseur.

| Variable | Rôle | Défaut |
|---|---|---|
| `DEFAR_COURRIEL_SERVEUR` | nom du serveur ; **vide : aucun envoi** | — |
| `DEFAR_COURRIEL_PORT` | port | `587` |
| `DEFAR_COURRIEL_CHIFFREMENT` | `starttls` (exigé, jamais facultatif), `tls`, ou `aucun` | `starttls` |
| `DEFAR_COURRIEL_UTILISATEUR`, `_MOT_DE_PASSE` | compte d'envoi, s'il en faut un | — |
| `DEFAR_COURRIEL_EXPEDITEUR` | adresse d'envoi ; le nom affiché est celui de l'application | — (obligatoire) |
| `DEFAR_COURRIEL_DEBIT` | messages par minute | `30` |
| `DEFAR_COURRIEL_DETOURNER_VERS` | envoie tout à cette seule adresse | — |

- `aucun` sert à un relais interne sans chiffrement. Avec un mot de passe, l'application refuse de démarrer.
- **Bibliothèque** : `angus-mail`, dans la version que gère Spring Boot 4.2.0. *Précisé en réalisant :* la bibliothèque seule, sans `spring-boot-starter-mail`, dont la configuration automatique et la sonde de santé ne servaient à rien ici. Trois points ne sont pas laissés au défaut :
  - vérification du nom du serveur, imposée et testée. Son absence a été une faille de Spring Boot ([CVE-2026-40992](https://advisories.gitlab.com/pkg/maven/org.springframework.boot/spring-boot-starter-mail/), versions 4.0.0 à 4.0.6) ;
  - délais bornés à 10 s : [certains sont infinis par défaut](https://docs.spring.io/spring-boot/4.2-SNAPSHOT/reference/io/email.html) ;
  - aucune sonde de santé de la messagerie : une messagerie en panne ne doit pas sortir l'application du service.
- **Exchange Online** : Microsoft commence fin janvier 2027 à couper l'envoi par simple mot de passe, avec une exemption à demander avant le 31 mars 2027 ([annonce](https://techcommunity.microsoft.com/blog/exchange/reminder-smtp-auth-basic-authentication-will-be-disabled-by-default-soon/4583078)). Si l'organisation l'utilise, il faudra un relais interne ou l'étape 4 (OAuth 2). Je ne sais pas quelle messagerie sera utilisée.

**C8. Rien ne part sans un geste de l'exploitant, et tout manque se voit.**

- Sans serveur configuré, l'application démarre normalement et n'écrit aucune ligne dans la file. Elle l'annonce au démarrage. Refuser de démarrer casserait toute application à circuit déjà installée, puisque les messages intégrés demandent le courriel.
- Activer l'envoi plus tard n'envoie donc pas les anciens messages.
- **Copie de production** : une base restaurée pour une répétition de mise à jour contient de vraies adresses. Elle n'envoie rien tant qu'on ne lui donne pas de serveur. En recette, `DEFAR_COURRIEL_DETOURNER_VERS` redirige tout, et le message nomme l'identifiant du vrai destinataire.
- **Suivi** : compteurs par état et âge du plus ancien message en attente, sur le port de gestion. Une erreur est journalisée avec l'identifiant de connexion et le code du serveur ; le texte de la réponse est tronqué et ses adresses masquées. Pas d'écran d'administration.

## 5. À l'essai et dans la référence

**C9. À l'essai, aucun courriel réel, mais le message exact.**

- Les deux moteurs composent le courriel (destinataire, objet, texte, ou `sans-adresse`) et le rangent dans `GET /api/essai/courriels`. Aucun client SMTP n'est créé. Le mode essai refuse de démarrer si `DEFAR_COURRIEL_SERVEUR` est posé, comme pour l'adresse d'un service.
- Les scénarios gagnent un constat facultatif `emailed`, de même forme que `notified` :

```json
"expect": { "emailed": [{ "to": "moussa", "template": "approval-requested" }] }
```

- `notified` ne change pas : les scénarios existants restent valides.

## 6. Modèle, contrat et compatibilité

- **Modèle** : une seule propriété nouvelle, `email.content` dans `app.json`, écrite dans le modèle résolu quand elle est déclarée. Les modèles existants restent identiques à l'octet.
- **Pas de capacité d'exécution.** Le canal `email` est déjà dans `defar-modele/1` ; en exiger une ferait passer en `/2` toute application à circuit. Une cible déclare qu'elle envoie (`courriels: true`, comme `historique`). Sans cette déclaration, le bon garde sa ligne « Hors du champ ». `dotnet-react`, en pause, n'envoie rien et ne peut donc pas trahir `notice`.
- **Pas de capacité de projet** `emailDelivery`, contrairement à ce qu'annonçait [`conception-capacites.md`](conception-capacites.md) : `notifications` et le canal suffisent.
- **Contrat** : `GET /api/notifications/{id}` et `GET /api/essai/courriels`, deux ajouts.
- **Base** : une table de plus dans les tables du système, dont le numéro de version se prend à la fusion. Aucune donnée reprise.
- **Outillage** : opération typée `reglerCourriels`, comparaison (« les courriels ne citent plus aucune donnée »), assistant.
- **Studio** : aucun écran ne change dans les trois premières étapes. Un choix « Contenu des courriels » irait dans la page « Application » ; il demande une maquette validée par Ismaël.

## 7. Au bon de livraison

Une section « Courriels », présente si un message peut partir : messages concernés, contenu (`full` ou `notice`), variables à fournir. En réserve :

- `auth.user.email` non déclaré : aucun courriel ne partira ;
- attribut d'adresse facultatif : les personnes sans adresse ne seront prévenues que dans l'application (cas de `rh-socle`) ;
- un message au canal `email` qu'aucun scénario ne constate.

Hors du champ : la remise. Le serveur accepte un message, il ne garantit pas qu'il arrive dans la boîte. Les retours d'erreur vont à l'adresse d'envoi, que quelqu'un doit relever.

## 8. Preuves attendues

- **Vecteurs communs** `tests/vecteurs/courriels.json` : accents, saut de ligne et `Bcc:` dans une valeur citée par l'objet, objet trop long, `notice`, adresse absente, double ou mal formée.
- **Contrôles dérivés**, famille `courriels` : chaque notification au canal `email` d'un scénario a son courriel, au même destinataire ; en `notice`, aucune valeur de l'enregistrement n'y figure ; `GET /api/notifications/{id}` répond `404` à toute autre personne. Trois mutants : destinataire décalé, contenu servi en `notice`, notification d'autrui lisible.
- **`spring-react`**, contre un vrai serveur SMTP local lancé par les tests : chaque ligne du tableau de C6, `STARTTLS` retiré par le serveur (refus), certificat d'un autre nom (refus), arrêt en plein envoi, deux instances, action annulée, base restaurée sans configuration.
- **De bout en bout** : une demande soumise, le courriel lu dans le serveur local, le lien ouvert, la connexion, puis la demande affichée.

Rien de tout cela ne demande de compte d'envoi, de serveur ni de donnée réelle.

## 9. Hors de ce chantier

| Sujet | Pourquoi |
|---|---|
| Pièce jointe (document produit, rapport) | le lien suffit et vérifie les droits à l'ouverture ; à rouvrir si un document doit parvenir à quelqu'un qui n'a pas accès à l'application |
| Destinataire hors des utilisateurs (fournisseur, candidat) | demande une adresse saisie, un consentement et une réponse à l'abus ; aucun cas |
| Décider en répondant au message | voir C3 |
| Lecture des retours d'erreur | demande une boîte à relever ; l'exploitant la surveille |
| SMS, messagerie instantanée | aucun cas ; un `service` appelé par un abonnement le permet déjà |
| Purge des notifications elles-mêmes | elles ne sont jamais effacées aujourd'hui ; relève du chantier 23 |

## 10. Étapes

1. **Modèle et référence** : `email.content`, composition du message, journal d'essai, `GET /api/notifications/{id}`, constat `emailed`, avertissement du validateur, vecteurs. Client : la route `/notifications/<id>`.
2. **`spring-react`** : table, file, envoi SMTP, configuration, suivi, tests contre un serveur local.
3. **Fabrication et outillage** : famille de contrôles, section du bon, opération typée, assistant, comparaison, variables dans `compose.yaml` et le guide d'installation, documents. Un serveur de courriel d'essai rejoint le profil `integration`.
4. **Seulement si le besoin se confirme** :
   - connexion OAuth 2 au serveur, si l'organisation est sur Exchange Online ;
   - résumé quotidien au choix de la personne (« tout de suite », « un résumé par jour », « jamais »). Un approbateur très sollicité le demandera sans doute. C'est un écran de préférences, donc une maquette d'abord.

L'étape 1 touche `src/execution/evenements.js` et `api.js` ; l'étape 2, `Notifications.java` et les tables du système. Le chantier 20 modifie les mêmes messages : le premier fusionné fixe la forme, l'autre s'y adapte.

## 11. Ce qu'Ismaël peut vouloir revoir

1. **Le courriel cite la demande par défaut** (C5). L'inverse protège mieux, mais oblige à ouvrir l'application pour savoir de quoi il s'agit. Se change en une ligne par application.
2. **Une personne ne peut pas refuser les courriels** dans les trois premières étapes (section 10).
3. **Un courriel par notification**, sans regroupement.
4. **Abandon après 24 heures** (C6). Une constante.

Pour l'envoi réel, plus tard : le serveur de messagerie de l'organisation, une adresse d'envoi et la personne qui relève ses retours. Rien de cela ne bloque les étapes 1 à 3.

## 12. Grille EXT-02 et principes

| Question | Réponse |
|---|---|
| Un mécanisme existant suffit-il ? | Oui pour l'essentiel : le canal et l'attribut d'adresse sont déjà au modèle. Une propriété nouvelle, `email.content`. |
| Besoin récurrent ? | Oui : toute application à circuit. |
| Compris sans code ? | Oui : « prévenir aussi par courriel ». |
| Portable et testable ? | Oui : même message dans les deux moteurs, vecteurs communs ; l'envoi appartient à la cible. |
| Migrations, sécurité, petites applications ? | Une table vide ; rien ne part sans configuration ; une application sans messagerie ne change pas. |
| Principes | P-03 (aucun fournisseur au modèle), P-09 (une seule source d'adresse), P-11 (messagerie en panne, application en service), P-13 (aucune décision hors de l'application), P-14 (recette et copies isolées), P-15 (ni texte ni adresse aux journaux), P-16 (remise non vérifiée, dite), P-20 (pas de second système) |

## 13. Notes de réalisation

**Réalisée le 22 décembre 2026, étapes 1 à 3**, sans compte d'envoi : les essais se font contre un petit serveur SMTP écrit pour les tests. L'étape 4 attend un besoin.

- **Panne générale** : serveur injoignable, certificat, identifiants ou adresse d'envoi refusés suspendent l'envoi une minute pour tous, au lieu d'user une tentative par message.
- **Version 12** des tables du système (la 10 est celle de la tenue en charge, la 11 celle de la version servie). **`expire`** se constate quand le message redevient dû : il peut donc suivre les 24 heures de quelques heures.
- **Section du bon** sans détail des pages : la référence compose les courriels sans les envoyer, et son bon le dit.
- **Pas fait** : le serveur de messagerie d'essai du profil `integration`, et le parcours de bout en bout dans un navigateur (section 8). L'ouverture du lien est couverte par les tests du client, l'envoi par ceux du socle, sans être enchaînés.
