# Pilote fictif : dossier de l'analyste

Trois formulaires internes d'une organisation **inventée**, à construire dans le studio avec l'aide de l'assistant. Rien de réel n'entre ici, ni dans une conversation avec l'assistant : ni nom, ni formulaire, ni circuit de ta propre organisation.

- `besoin/` : ce que demande l'organisation, un fichier par formulaire. C'est volontairement incomplet : pose tes questions au porteur.
- `projet/` : le projet defar, presque vide. Il a un module, un premier rôle, l'annuaire et les cycles de vie.
- `JOURNAL.md` : une ligne par séance.

## Commencer

Il faut Node.js 20 ou plus, Claude Code connecté à ton propre compte Claude (un abonnement personnel suffit pour du contenu fictif, avec le réglage d'entraînement désactivé), et un clone de defar. Depuis ce clone :

```sh
npm ci
cp -r pilote ../pilote-essai
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_FEEDBACK_COMMAND=1
npm run studio -- ../pilote-essai/projet --catalogue examples/catalogue
```

Ouvre l'adresse affichée. Décris à l'assistant ce que tu veux obtenir, relis ce qu'il propose, puis accepte ou refuse. Tu n'as jamais de JSON à écrire.

**Ordre :** F1 avec le porteur, puis F2 et F3 sans lui. **Ne regarde pas** `examples/pilote-formulaires` ni `examples/guichet-epreuve`, qui montrent des formulaires proches déjà faits : la mesure n'aurait plus de sens.
