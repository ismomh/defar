# Règles d'usage de l'IA

> **Statut :** retenues par délégation d'Ismaël le 22 décembre 2026 (DA-10 du [registre](decisions/registre.md)). Usage partagé dans le Studio Web et son plafond de 20 USD par mois **validés par Ismaël le 22 décembre 2026** (DA-25). **Obligatoires avant le temps 2 du pilote et avant toute donnée réelle.** **Élargies le 27 décembre 2026** aux agents extérieurs du Studio Web, pour le niveau 1 seulement (DA-39). La politique complète (budgets, catalogue de modèles, registre de consommation) viendra au lot L11.

Ces règles couvrent l'assistant du studio, local ou partagé dans le Studio Web, le serveur MCP (`npm run assistant`), l'atelier (`npm run implementer`) et Claude Code utilisé sur un projet defar. Une application fabriquée n'appelle aucune IA.

## 1. Fournisseur

**Pour ce que defar lance lui-même : Anthropic, et lui seul**, par les moteurs `claude-code` et `api`. Les autres connecteurs prévus par DA-12 ne sont pas activés. Chacun demandera une décision au registre, la lecture de ses conditions et sa qualification sur les opérations typées. `DEFAR_API_URL` ne pointe vers aucun relais tiers.

| Compte | Entraînement sur vos échanges | Conservation chez Anthropic | Contenu admis |
|---|---|---|---|
| **Commercial** : clé d'API, Team ou Enterprise | non, sauf accord exprès | 30 jours en règle générale | niveaux 1 et 2 |
| **Personnel** : Pro, Max… | selon un réglage, **à désactiver** | 30 jours si désactivé, 5 ans sinon | niveau 1 seulement |

Un échange signalé pour abus peut être gardé jusqu'à 2 ans, un retour envoyé par `/feedback` 5 ans. Les données sont stockées aux États-Unis, et le calcul peut se faire dans d'autres pays.

**Agents extérieurs (DA-39).** Dans le Studio Web, chacun peut connecter son propre agent, de tout fournisseur (Claude, ChatGPT…), par MCP. Ce que l'agent lit part chez ce fournisseur, sous les conditions de l'abonnement de la personne, que defar ne connaît pas : **niveau 1 seulement, même avec un compte commercial**. Un projet de niveau 2 n'est ouvert à aucun agent extérieur : l'administrateur les coupe (« Administration », « Assistant et agents »). La personne désactive l'entraînement sur ses échanges quand son fournisseur le permet, et n'autorise que les projets utiles.

## 2. Données

| Niveau | Contenu | Règle |
|---|---|---|
| **1. Fictif ou public** | ce dépôt, ses exemples, un jeu d'essai inventé | autorisé |
| **2. Modèle réel, sans personne** | besoin reformulé, libellés, règles, circuits, codes de structures, gabarits vierges d'un projet privé | compte commercial, **et** accord écrit de la structure propriétaire, informée du stockage aux États-Unis |
| **3. Interdit** | données de production, fichiers à reprendre, noms ou matricules réels, organigramme nominatif, signatures, données de santé ou financières d'une personne, mots de passe et clés, journaux ou captures qui en contiennent | jamais, quel que soit le compte |

L'assistant peut lire **tous les fichiers JSON du projet, jeu d'essai compris**. Ce jeu reste donc fictif, et aucun contenu de niveau 3 n'entre dans le dossier du projet, même provisoirement. « Anonymisé » veut dire que personne ne peut être reconnu, y compris par recoupement ; dans le doute, on invente. defar ne détecte pas une donnée interdite : c'est la personne qui lance l'assistant qui vérifie.

## 3. Personnes

- **Qui lance l'assistant :** l'analyste et le porteur du projet, nommés dans le journal du projet. L'atelier est réservé au porteur ou à un développeur qu'il désigne.
- **Comment :** sur son poste, avec son propre accès ; **ou dans le Studio Web, par la clé du serveur.** Une clé reste dans une variable d'environnement, jamais dans le projet, un message ou une capture.
- **Dans le Studio Web :** la clé vient d'un compte commercial (console Claude), créée pour ce seul usage. Un responsable autorise chaque personne, projet par projet. Avant la première autorisation, il coche la liste de la section 5. Chaque personne autorisée connaît le tableau de la section 2. Sur un serveur hors de l'organisation, seul le niveau 1 (fictif ou public) est admis, avec ou sans assistant.
- **Agent extérieur :** la personne le connecte avec son compte, dans les projets où un responsable l'a autorisée, et répond de ce qu'il fait. Une clé d'agent se range dans les réglages de l'agent, jamais dans un message ou un projet ; perdue ou montrée, elle se retire de la page « Agents connectés ».
- **Qui décide :** l'IA propose, l'analyste relit et accepte dans le studio. `--avec-decision` n'est pas utilisé sur un projet réel.
- **Atelier :** son agent peut lire le disque. Sur un projet de niveau 2, il tourne dans un conteneur qui ne monte que l'atelier.
- **Sans IA :** le studio permet la saisie directe d'une partie du modèle ; le reste (écrans, menu, scénarios, jeu d'essai) est alors écrit à la main par le porteur ([`pilote-temps-1.md`](pilote-temps-1.md), section 1). Un projet réel qui ne remplit pas ces conditions avance ainsi ; le pilote, fictif, utilise l'assistant avec un compte personnel (DA-22).

## 4. Réglages, traces et incident

- Avec Claude Code, poser `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` et `DISABLE_FEEDBACK_COMMAND=1`. Ne jamais envoyer de transcription.
- Garder le plafond par conversation (3 USD par défaut). Le relever est une décision du porteur.
- Studio Web : 3 USD par conversation et **20 USD par mois**, posés dans le studio **et** dans la console. Changer le plafond mensuel est une décision du porteur. Ces plafonds ne comptent pas les agents extérieurs. Les conversations restent sur le serveur, dans le dossier du projet ; l'exploitant peut les lire. Elles sont supprimées à la clôture du projet.
- Les conversations du studio local restent sur le poste, dans `.defar/conversations/`, hors de Git. Elles sont supprimées à la clôture du projet.
- **Donnée interdite envoyée :** arrêter la conversation, prévenir le porteur le jour même, changer la clé ou le mot de passe exposé, retirer la donnée du projet, noter l'incident sans la recopier. Le porteur prévient la structure propriétaire.

## 5. Avant le premier usage sur un projet réel

- [ ] Compte commercial en place (niveau 2)
- [ ] Accord écrit de la structure propriétaire, noté au journal
- [ ] Personnes autorisées nommées au journal
- [ ] Jeu d'essai relu : aucune personne réelle
- [ ] Réglages de la section 4 posés

Le porteur coche cette liste dans le journal du projet. Une exception aux sections 1 à 3 demande une décision au registre ; le niveau 3 n'en admet pas.

**Sources**, relues le 22 décembre 2026 et à relire avant le temps 2 puis tous les six mois : [données dans Claude Code](https://code.claude.com/docs/en/data-usage), [conservation des données commerciales](https://privacy.claude.com/en/articles/7996866-how-do-you-handle-data-from-claude-for-work), [conservation par l'API](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention), [lieu de traitement](https://platform.claude.com/docs/en/manage-claude/data-residency).
