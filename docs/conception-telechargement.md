# Fabriquer une application et la télécharger depuis le Studio Web

Décision DA-38. Demandé par Ismaël le 26 décembre 2026 ; maquette [UX-T](design/maquettes/UX-T/README.md) validée le même jour, réalisée aussitôt. Mode d'emploi : [`studio-web.md`](studio-web.md), « Fabriquer et télécharger une application ».

## 1. Le besoin

Livrer une application ([`livraison.md`](livraison.md)) demandait un poste avec Java, Maven, PostgreSQL et le dépôt. Un membre d'un projet en ligne devait exporter le modèle et le confier à un développeur. Il obtient maintenant la livraison depuis la page « Mise en service », vérifications comprises.

## 2. Ce qui est décidé

| | Décision | Raison |
|---|---|---|
| T1 | Le fichier est la livraison de production de `npm run livrer`, réunie en un `.zip` ; rien de plus léger n'est proposé | une seule sorte de fichier circule, et son bon dit ce qu'il vaut ; « Essayer » montre déjà l'application |
| T2 | Seule une version **publiée** se fabrique, jamais un brouillon | le fichier correspond à une version que tout le monde peut relire |
| T3 | Une vérification en échec ne donne **aucun** fichier | la règle de `livrer` ne change pas en ligne |
| T4 | Un responsable fabrique, arrête et déclare en service ; tout membre suit et télécharge | un lecteur peut déjà exporter le modèle |
| T5 | La fabrication se fait dans un service à part, **sans réseau, sans secret et sans accès aux données du studio** ; ils échangent des fichiers dans un volume | la fabrique exécute l'application et ses outils : une faute de ce côté ne doit atteindre ni les autres projets, ni les mots de passe |
| T6 | Une fabrication à la fois pour tout le studio, dans l'ordre des demandes ; le studio passe devant pour le processeur | un serveur de 8 Go |
| T7 | L'historique de la base (`migrations/`) est gardé avec l'archive de la version en service, dans `releases/<version>/`, et la suivante en part | sans lui, une mise à jour ne pourrait pas être fabriquée ici |
| T8 | Une mise à jour ne se déclare en service qu'après un essai sans écart sur une copie des données (M9 à M11 de [`conception-mise-a-jour.md`](conception-mise-a-jour.md)) | règle existante |
| T9 | Le studio garde la dernière version fabriquée et celle en service ; les fichiers n'entrent pas dans la sauvegarde | environ 150 Mo chacun ; une version se refabrique, et l'exploitant garde celle qu'il a installée |
| T10 | Sans fabrique réglée (`DEFAR_STUDIO_FABRIQUE`), la page reste celle d'avant | studio local, petit serveur |

Le studio **n'installe rien** sur un serveur : il rend un fichier.

## 3. Comment cela marche

```
studio (passerelle)                     volume « fabrique »                 service « fabrique »
prépare la version, dépose une copie →  demandes/<id>/                  →   prend la plus ancienne
montre les étapes                    ←  suivi/<id>.json                 ←   vérifie, construit
range le bon, propose le fichier     ←  resultats/<id>/                 ←   rend le .zip, ou les raisons
```

- Un dossier paraît d'un seul geste. Retirer une demande arrête son travail.
- La fabrique écrit un signe de vie toutes les 3 secondes. Après 30 secondes de silence, le studio la dit arrêtée et n'accepte plus de demande.
- Relancée, elle reprend la demande. Une demande qui l'a emportée deux fois est rendue en échec. Une fabrication s'arrête au bout de 30 minutes.
- Tout ce que la construction prend sur internet est mis dans l'image au moment où on la construit, par une livraison d'essai ; Maven travaille ensuite hors ligne.
- Une livraison dit de quel commit elle vient. L'image n'a pas de dépôt Git : `source.json`, écrit à sa construction, le dit, et une image construite sur des sources modifiées refuse de livrer.

Code : `src/studio-web/file-fabrique.js` (échanges), `fabrications.js` (côté studio), `fabrique.js` et `fabrique-travailleur.js` (côté fabrique), `src/studio/client/vue-fabrication.js` (page).

## 4. Limites

- Compter une à trois minutes par version sur quatre processeurs. Deux projets qui fabriquent ensemble attendent l'un après l'autre.
- Le catalogue est celui de la fabrique, à la même version que le studio : les deux images se construisent ensemble.
- Une version mise en service hors du studio n'a pas ici l'historique de sa base : sa mise à jour se fabrique avec `npm run livrer`.
- Le code écrit à la main (parties à implémenter) est exécuté par la fabrique pendant les vérifications. Il n'entre dans le studio que par l'exploitant.
- La livraison n'est pas signée ; ses empreintes (`SHA256SUMS`) disent si un fichier a changé, pas qui l'a fait.

## 5. Preuves

`tests/studio-web-fabrication.test.js` : droits, suivi, arrêt, reprise après une panne, échec, mise en service, mise à jour, puis le parcours à deux navigateurs. `deploiement/studio-web/essai.mjs`, rejoué en intégration continue : une vraie fabrication dans un conteneur sans réseau, le fichier téléchargé, ses empreintes vérifiées.
