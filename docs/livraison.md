# Livrer une version et la promouvoir

Ce document dit comment une version d'application passe du modèle au serveur, qui l'approuve et ce qui en reste comme preuve (décisions DA-03 et DA-27 ; recommandations DEL-01 à DEL-03). La procédure est manuelle et volontairement courte ; elle sera outillée au lot L8. L'installation elle-même est décrite dans le README de l'application.

## Ce qu'est une livraison

```bash
npm run livrer -- <projet> --catalogue examples/catalogue
```

La commande vérifie l'application (rangs 0 à 5), construit son image de production et écrit `livraisons/<application>-<version>/` :

| Pièce | Rôle |
|---|---|
| `livraison.json` | Manifeste `defar-livraison/1` : version, empreintes de l'image, du modèle, du bon, de l'interface web et des migrations ; versions du socle, du client et des modules ; commit de la fabrique |
| `bon-de-livraison.md`, `.json` | Ce qui a été vérifié, et les réserves : c'est lui qu'on lit et qu'on signe |
| `image.tar` | L'image, à charger par `docker load` ; aucun registre n'est nécessaire |
| `installation/` | `compose.yaml`, mandataire, scripts d'exploitation, `production.env.exemple`, README |
| `composants-serveur.cdx.json`, `composants-client.cdx.json` | Bibliothèques tierces et leurs versions (CycloneDX), pour savoir si une faille publiée nous touche |
| `SHA256SUMS` | Empreintes de tout ce qui précède ; la sienne identifie la livraison entière |

Le manifeste est à côté de l'image, pas dedans : l'empreinte d'une image ne peut pas être écrite dans cette image.

**Rien n'est livré** si le bon n'est pas « conforme » ou « conforme avec réserves », s'il décrit un autre modèle, s'il reste une décision « À DÉCIDER » dans les migrations, si l'interface web n'est pas construite, ou si la fabrique contient des fichiers modifiés hors de Git. `--profil essai` lève ces exigences pour éprouver une installation ; le serveur refuse une telle livraison par défaut.

**Une version livrée ne change plus.** Tout changement, même du seul socle, demande une nouvelle `version` dans `app.json`. Le socle et le client portent leur version et le commit de la fabrique (`0.1.0-a1b2c3d4e5f6`) : une version, un contenu. Le dossier `migrations/` du projet est à garder avec lui dans Git : c'est l'historique de la base.

Le projet garde aussi le modèle de chaque version, dans `releases/` ([`fabrication.md`](fabrication.md), « Versions livrées ») : `npm run mettre-a-jour -- <projet> --preparer` avant de livrer dit ce que la nouvelle version change aux données ; `--en-service <version>` après l'installation en production. `livrer` ne le fait pas encore d'office.

## Depuis le Studio Web

La page « Mise en service » d'un projet en ligne fabrique la même livraison et la rend en un `.zip` ([`studio-web.md`](studio-web.md), « Fabriquer et télécharger une application »). Il se décompresse sur le serveur (`unzip`, qui garde les droits d'exécution), et la suite est la même.

## Environnements

La même livraison, aux mêmes empreintes, va de la recette à la production. On ne reconstruit jamais entre les deux ; seuls `.env` et `local/` diffèrent.

| | Essai | Recette | Production |
|---|---|---|---|
| Sert à | Relire et essayer pendant la conception | Faire accepter la version par ceux qui s'en serviront | Travailler |
| Lancé par | `npm run essayer`, ou `fabriquer.js --essai` | Livraison installée | La même livraison |
| Personnes | Personas du jeu d'essai, sans mot de passe | Comptes de recette du fournisseur d'identité | Comptes réels |
| Données | Fictives | Fictives. Une copie de la production contient des données réelles : elle demande les mêmes protections que la production | Réelles |
| Services appelés | Simulés ; une adresse réelle empêche le démarrage | Services de recette | Services réels |
| Base, secrets, client OIDC, nom de domaine | Aucun | Propres à la recette | Propres à la production |
| `DEFAR_ENVIRONNEMENT` | — | `recette` | `production` |
| Sauvegarde et supervision | Non | Oui, pour s'y exercer | Oui |

Recette et production sont de préférence deux serveurs. Sur un même serveur, deux dossiers, deux `.env` et deux `COMPOSE_PROJECT_NAME`, sans quoi elles partageraient leurs volumes.

## Promouvoir une version

| Étape | Qui | Fait | Preuve |
|---|---|---|---|
| 1. Livrer | Celui qui tient la fabrique | `npm run mettre-a-jour -- <projet> --preparer`, plan lu ; `npm run livrer` ; note l'empreinte affichée | Dossier de livraison |
| 2. Installer en recette | Exploitant | `installer-version.sh <livraison> --controler`, puis `--confirmer` | `local/versions/journal.log` |
| 3. Recetter | Structure propriétaire | Rejoue ses cas, lit le bon et **chaque réserve** | Fiche d'approbation |
| 4. Approuver | Structure propriétaire, puis responsable de l'exploitation | Signent la fiche, qui porte l'empreinte | Fiche d'approbation |
| 5. Répéter la mise à jour | Exploitant, puis analyste | `exploitation/repeter.sh <sauvegarde du jour> <livraison>` ; l'analyste dépose `local/repetition.json` dans le studio (page « Versions livrées ») ou par `mettre-a-jour -- <projet> --repetition <fichier>` | `releases/<version>/rehearsal.json` |
| 6. Installer en production | Exploitant, autre que l'approbateur si possible | `--controler` : l'empreinte affichée doit être celle de la fiche ; puis `--confirmer`, à l'heure convenue | `local/versions/journal.log` |
| 7. Vérifier | Exploitant et une personne de la structure ; puis celui qui tient la fabrique | `exploitation/etat.sh`, une connexion, un cas réel ; puis `mettre-a-jour -- <projet> --en-service <version>` | Fiche complétée |

`--confirmer` sauvegarde d'abord. Si la version ne démarre pas, ou si l'étape 7 échoue, `installer-version.sh --revenir --confirmer` remet la version d'avant et les données de cette sauvegarde : **ce qui a été saisi entre-temps est perdu**, donc décider vite.

Une correction urgente suit le même chemin. La recette peut être réduite au cas corrigé, jamais l'approbation ni la sauvegarde.

L'étape 5 ne concerne pas une première version, ni une version sans données en service. La nouvelle version y démarre sur une copie de la base, sans rien envoyer : elle éprouve la sauvegarde, compte les enregistrements et les demandes en cours, et mesure l'arrêt à annoncer ([`conception-mise-a-jour.md`](conception-mise-a-jour.md), M9 et M10). Un écart arrête la mise à jour. `--en-service` refuse une version non répétée, sauf `--sans-repetition "<motif>"`, gardé avec la version.

### Fiche d'approbation

À garder avec la livraison, hors du serveur. Elle ne contient aucune donnée de l'application.

```markdown
# Approbation — <application> <version>
- Empreinte de la livraison :
- Bon de livraison : conforme / conforme avec réserves
- Réserves acceptées, et pourquoi :
- Recette : date, personnes, cas joués, écarts constatés
- Approuvée pour la structure propriétaire : nom, fonction, date
- Approuvée pour l'exploitation : nom, fonction, date
- Répétition : date, sans écart, durée mesurée
- Installation prévue : date et heure, interruption annoncée à
- Installée : date et heure, par
- Vérifiée : date, par, résultat ; retour à la version d'avant : oui / non
```

## Failles des composants

Chaque mois, l'exploitant confronte les composants de la version en service aux failles publiées depuis ([`modele-de-menace.md`](modele-de-menace.md), « Dépendances ») :

```
node cibles/spring-react/outils/audit-dependances.mjs <livraison>/composants-serveur.cdx.json <livraison>/composants-client.cdx.json
```

## Limites

- Les empreintes disent qu'une livraison n'a pas été altérée depuis son approbation, à condition que la fiche soit gardée ailleurs. La livraison n'est pas signée par une clé : cela dépend de l'organisation (L8).
- L'image de base (système, JRE) est désignée par son nom. Pour figer son contenu, la donner avec son empreinte : `--image-base eclipse-temurin:21-jre@sha256:…`. Ses paquets ne sont pas dans les listes de composants.
- Les listes de composants ne sont pas confrontées d'office aux failles publiées.
- Le bon est établi sur une construction d'essai du même modèle et du même commit, pas sur l'image elle-même, qui ne contient ni personas ni jeu d'essai.
