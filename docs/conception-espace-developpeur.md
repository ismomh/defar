# L'espace développeur : des parties codées, écrites une fois, isolées, relues

> **Statut :** proposée le 2 janvier 2027, puis **mise de côté le même jour** à la demande d'Ismaël : le code vient en dernier, après les règles et actions appelables partout et les capacités manquantes ([`conception-regles-appelables.md`](conception-regles-appelables.md), F9). Maquette : [UX-ED](design/maquettes/UX-ED/README.md). Rien n'est à coder.
> **Origine :** question d'Ismaël du 2 janvier 2027 : quelle approche quand un développeur peut ou doit intervenir, et quand l'analyste est un ancien développeur ?

## 1. Le besoin

Une partie à implémenter est déjà décrite par l'analyste, vérifiée par des scénarios et relue ([`code-specifique.md`](code-specifique.md)). Trois choses manquent :

- **Le studio en ligne refuse le code** (W8 de [`conception-studio-web.md`](conception-studio-web.md)) : il s'exécuterait avec les pouvoirs du serveur. Le développeur travaille donc hors du studio, et l'exploitant installe.
- **Une partie s'écrit deux fois** : en JavaScript pour l'essai, en Java pour l'application livrée. Deux codes à tenir égaux, deux relectures.
- **Rien ne montre** dans le studio ce qui attend un développeur, ni ce qu'il en a fait.

Les trois ont la même réponse : exécuter partout le même JavaScript, **isolé**.

## 2. Décisions

### V1. Le code reste le dernier recours

Dans l'ordre : blocs, tableaux et actions en phrases ; partie codée ; service extérieur pour un gros calcul ou un logiciel existant. La page qui propose le code propose d'abord le reste.

### V2. Pas de « mode développeur »

Une personne qui sait coder a le même studio que les autres, avec un droit de plus. Le modèle ne se modifie jamais comme du code dans le studio.

- *Écarté, un mode où tout devient modifiable :* l'application ne serait plus lisible par ses autres auteurs, et une mise à jour du socle ne serait plus sûre.

### V3. Un seul fichier, en JavaScript, pour l'essai et pour la production

Le contrat ne change pas : la fonction reçoit `enregistrement`, `params`, `donnees`, `maintenant`, `aujourdhui`, `utilisateur`, `roles`, et rend une valeur. Le fichier vit à `<module>/implementations/<partie>.js`.

- Les parties écrites en Java restent admises dans un projet installé par l'exploitant. Le fichier propre à une cible l'emporte sur le fichier commun.
- *Écarté, Java partout :* le studio devrait compiler et lancer une machine Java pour chaque essai.
- *Écarté, TypeScript :* une étape de construction de plus. À revoir si des parties grossissent.

### V4. Isolé des deux côtés

| | Studio et moteur de référence | Application livrée (`spring-react`) |
|---|---|---|
| Interpréteur | QuickJS, compilé en WebAssembly | GraalJS, dans la machine Java |
| Ce que voit le code | ses arguments et `donnees`, rien d'autre | la même chose |
| Bornes | 2 secondes et 32 Mo par appel | nombre d'instructions, et 2 secondes |

Une partie ne peut pas ouvrir un fichier, appeler le réseau ou lire un secret : ces mots n'existent pas pour elle. La lecture du texte (`src/ilots-admis.js`) reste, pour expliquer l'écart avant l'essai. L'heure et le hasard sont retirés de l'interpréteur.

### V5. Un droit à part, « Écrire du code »

Donné par un responsable, personne par personne et projet par projet, comme l'autorisation de l'assistant. Il permet d'écrire et de relire. Un concepteur sans ce droit voit la page, la description et l'état.

### V6. Le code suit le brouillon

Une partie acceptée entre au brouillon, se publie, se compare et recule avec sa version. Aujourd'hui, revenir à une ancienne version ne ramène pas le code. L'export le contient. L'import l'admet si la personne a le droit « Écrire du code », et chaque partie importée revient « à relire ».

### V7. Trois façons d'écrire, une seule porte

1. **Dans le studio**, pour une petite partie : le code, les scénarios visibles, « Essayer ».
2. **Avec son agent**, par l'adresse MCP existante (DA-39) : trois outils de plus, lire la consigne, essayer, proposer. Un agent ne peut pas accepter, même avec l'autorisation d'appliquer.
3. **Dans son éditeur** : un dossier avec la consigne et les scénarios visibles, une commande d'essai, puis un dépôt.

Les trois finissent à la même relecture. La provenance (`provenance.json`) dit qui, quand, et si un agent a aidé.

### V8. Des scénarios cachés à l'auteur

Comme dans l'atelier d'aujourd'hui : l'auteur et son agent voient les scénarios ordinaires, jamais ceux tenus à l'écart. S'il en existe, ils se jouent à la relecture. L'échec ne dit que « un scénario caché ne passe pas ». Changer un scénario en même temps que le code qu'il juge est signalé à la relecture.

### V9. Une autre personne relit

Trois questions, celles de `code-specifique.md` : ce qui sort, ce qu'il fait de plus, ce qu'il coûte quand l'application est pleine. L'isolement ne répond à aucune : une partie isolée peut encore rendre une donnée à la mauvaise personne.

- L'auteur ne relit pas son code. **Seul sur un projet**, il le peut, et le bon de livraison l'écrit en réserve.
- Une relecture vaut pour un fichier et une description. Si l'un change, la partie redevient « à revoir », et l'ancien code reste en service d'ici là.

### V10. Une page, seulement quand elle sert

« Parties codées » paraît dans le menu quand le projet en a une. Elle range par ce qu'il reste à faire : à écrire, à relire, à revoir, en service.

## 3. Ce qui a été essayé

Deux prototypes, hors du dépôt, avec les vraies parties des exemples.

| Essai | Résultat |
|---|---|
| Les parties JavaScript de `gestion-salles`, `conges`, `suivi-achats` et `rh-socle`, sans les modifier, dans QuickJS | 23, 36 et 46 scénarios réussis, comme avant |
| Coût dans le studio | environ 0,3 ms par appel ; le passage des trois projets prend 0 à 0,35 s de plus |
| Boucle sans fin, mémoire sans fin, réseau, processus, dans QuickJS | tous arrêtés ou introuvables |
| Une partie réelle (`joursOuvres`) dans GraalJS, Java 21 | bon résultat ; 0,5 s au premier appel, puis 1,4 ms, et moins de 0,1 ms une fois chaud |
| Boucle sans fin, `System.exit`, réseau, fichiers, dans GraalJS | tous arrêtés ou introuvables |

**Ce que ces essais ne prouvent pas :** les écritures et les accès simultanés dans `spring-react`, l'égalité des nombres et des dates entre les deux interpréteurs, et l'effet sur une liste de 200 lignes qui calcule une partie codée par ligne. La limite de temps de GraalJS n'a pas été mesurée, seulement celle des instructions.

## 4. Risques

- **QuickJS pour WebAssembly** se dit sûr pour du code inconnu, mais n'a pas été audité, et son mainteneur y travaille sur son temps libre. Le studio garde donc un processus par projet, sans secret, et n'ouvre l'écriture qu'à des personnes nommées.
- **GraalJS ajoute environ 60 Mo** à l'application livrée, et s'exécute plus lentement sans la machine Java de GraalVM. Il n'entrerait dans le paquet que si l'application a une partie codée.
- **Deux interpréteurs** peuvent différer sur un détail. Chaque partie est donc jouée sur les deux avant une livraison, par les mêmes scénarios, comme aujourd'hui.

Sources : [quickjs-emscripten](https://cdn.jsdelivr.net/npm/quickjs-emscripten@0.32.0/README.md), [isolement de GraalVM](https://www.graalvm.org/dev/security-guide/sandboxing/).

## 5. Réalisation proposée

Après les actions en phrases, qui retirent le besoin de plusieurs de ces parties. Une demande de fusion par étape.

1. **Isoler**, sans rien changer à l'écran : QuickJS dans la référence, GraalJS dans `spring-react`, fichier commun, vecteurs joués par les deux. Mesure sur une liste de 200 lignes : si elle est trop lente, on s'arrête là et on en parle.
2. **Le studio** : page, écriture, essai, relecture, droit, code dans le brouillon et les versions.
3. **L'agent et l'éditeur** : trois outils MCP, dossier, dépôt.
4. **Le bout de la chaîne** : import, fabrication en ligne, bon de livraison, documentation.

## 6. Hors champ

- Des bibliothèques extérieures dans une partie, ou plusieurs fichiers.
- Un composant d'écran écrit en code (chantier 6).
- Un point d'arrêt ou un pas à pas.
- `dotnet-react`, en pause.
