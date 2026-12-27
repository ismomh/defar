# defar

Fabrique applicative : décrire une application de gestion interne par des métadonnées (domaine, écrans, règles, workflows, documents), puis l'exécuter sur une cible : le socle de la cible exécute le modèle résolu, sans génération de code par application. Première cible : `spring-react` (Spring Boot, PostgreSQL, client React générique) ; un moteur de référence en JavaScript sert d'aperçu et d'oracle.

Direction du projet : [`docs/orientation.md`](docs/orientation.md). Spécification du métamodèle : [`docs/metamodele.md`](docs/metamodele.md).

## Démarrer

```bash
npm install
npm --prefix clients/studio ci && npm --prefix clients/studio run build   # des tests ouvrent la page du studio
npm test
```

Les JSON Schema du noyau sont dans `schemas/`, l'exemple de référence dans `examples/gestion-salles/`. Commandes utiles : `npm run valider -- <projet>`, `npm run scenarios -- <projet>`, `npm run essayer -- <projet>`, `npm run studio -- <projet>`, `npm run fabriquer -- <projet> --cible spring-react`.
