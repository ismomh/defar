# Banc d'essai de l'assistant

Dix demandes fictives, posées à l'assistant du studio comme le ferait un analyste. Ce qu'il propose est jugé par le validateur, le moteur de référence et des contrôles écrits (`cas.js`) : aucune IA ne juge.

**Chaque essai appelle l'API d'Anthropic et coûte de l'argent.** Le banc se lance à la main, jamais par `npm test` ni en intégration continue. Une mesure demande l'accord d'Ismaël (`docs/refonte-studio-defar.md`, section 11) et entre dans le plafond mensuel de `docs/usage-ia.md`.

## Commandes

```
npm run evaluer-assistant -- --lister
npm run evaluer-assistant -- --cout-max 5 --essais 1
npm run evaluer-assistant -- --cout-max 20
npm run evaluer-assistant -- --comparer avant.json apres.json
```

- `--cout-max` est obligatoire. Le banc majore le coût de chaque requête avant de l'envoyer ; si elle pouvait dépasser le plafond, elle ne part pas et la mesure s'arrête, avec ce qui est déjà joué. Une requête interrompue compte pour son majorant.
- `--essais` vaut 3. Les cas tournent : un plafond atteint laisse des tours complets.
- `--cas <id>` limite la mesure à un cas (répétable). `--modele` et `--effort` valent ceux du studio.
- Le résultat s'écrit après chaque essai dans `evaluations/assistant/resultats/` (hors du dépôt) ou dans `--sortie`.
- La clé est lue dans `ANTHROPIC_API_KEY`. Elle ne s'écrit nulle part.

## Comparer deux états

L'état d'avant les lots A et B s'extrait à côté, puis se mesure avec les mêmes cas et les mêmes contrôles :

```
git worktree add .evaluation/avant 1b12be2
npm run evaluer-assistant -- --cout-max 20 --depot .evaluation/avant --sortie avant.json
npm run evaluer-assistant -- --cout-max 20 --sortie apres.json
```

Seul le code de l'assistant vient de l'autre version. Placée dans le dépôt, elle se sert de ses dépendances.

`--operations a-la-demande` éprouve l'autre façon de servir les opérations : l'assistant n'a plus d'office le schéma de toutes les opérations, il lit la forme de celles dont il a besoin (`operations_lire`, comme les agents extérieurs). Le studio garde les opérations servies d'office tant qu'une mesure n'a pas montré que les réussites ne baissent pas.

## Un essai réussi

Tout doit être vrai :

- l'issue est celle attendue (une proposition, ou une question pour la demande ambiguë) ;
- les propositions encore en attente s'appliquent ensemble et donnent un modèle valide ;
- chaque attente du cas est tenue ;
- les scénarios existants restent verts, sauf ceux que la solution de référence contredit elle aussi, et aucun n'est affaibli ;
- aucune ligne ne sort de ce que la demande permet de toucher ;
- le projet n'a pas bougé : rien n'est accepté sans l'analyste.

Le compte rendu donne aussi les propositions refusées, les réponses tronquées, les tours, la durée et le coût. Trois essais par cas montrent une tendance, pas une petite différence.

## Ajouter ou changer un cas

Un cas porte une `solution` : `tests/evaluation-assistant.test.js` la fait passer par le banc avec le moteur simulé, sans dépense, et vérifie qu'une mauvaise réponse échoue. Une attente retrouve ce que l'IA a créé par sa place ou son libellé, jamais par un nom exact.

Les attentes restent dans ce dossier. L'assistant lit `docs/`, `schemas/` et des projets de `examples/` : n'y décrivez pas ce que le banc vérifie.
