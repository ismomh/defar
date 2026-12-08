# Reprise de dotnet-react

`2026-12-08-annuaire-persistant-securite.patch` : portage commencé le 8 décembre 2026, puis coupé par une limite
d'usage avant toute vérification, et mis de côté quand la cible a été mise en pause. Il n'a été ni compilé ni
testé en entier.

Contenu, d'après la consigne du chantier :
- annuaire persistant (`defar_utilisateur`, version des tables du système, membres d'un rôle lus en base) ;
- approbateur désigné par rôle dont le rôle est relu dans le jeton ;
- audience et émetteur toujours exigés ;
- compte PostgreSQL restreint dans le Compose de référence ;
- trace des renommages consommée par migration.

Pour l'appliquer, depuis la racine du dépôt : `git apply --3way cibles/dotnet-react/reprise/2026-12-08-annuaire-persistant-securite.patch`.
Relire d'abord contre `docs/cibles/spring-react.md`, `docs/contrat-api.md` et `docs/execution.md` du moment :
la spécification aura bougé.
