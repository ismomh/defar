# Assistant partagé : modification proposée des règles d'usage de l'IA

> **Statut : proposée le 22 décembre 2026, à valider par Ismaël.** Rien n'est changé dans [`usage-ia.md`](usage-ia.md) d'ici là, et aucune clé n'est posée sur un serveur.

## Pourquoi

[`usage-ia.md`](usage-ia.md) (DA-10) dit que chacun lance l'assistant sur son poste, avec son propre accès. Dans le Studio Web, personne n'a de poste à préparer : une seule clé, sur le serveur, sert à toutes les personnes autorisées. Il faut donc dire qui l'ouvre, qui paie, et ce qui part.

## Ce qui changerait dans la section 3, « Personnes »

La ligne « Comment » deviendrait :

> - **Comment :** sur son poste, avec son propre accès ; **ou dans le Studio Web, par la clé du serveur.** Une clé reste dans une variable d'environnement, jamais dans le projet, un message ou une capture.

Et cette ligne s'ajouterait :

> - **Dans le Studio Web :** la clé vient d'un compte commercial (console Claude), créée pour ce seul usage. Un responsable autorise chaque personne, projet par projet. Avant la première autorisation, il coche la liste de la section 5. Chaque personne autorisée connaît le tableau de la section 2.

La section 4 recevrait :

> - Studio Web : plafond de 3 USD par conversation, et un plafond par mois fixé par le porteur, posé dans le studio **et** dans la console. Les conversations restent sur le serveur, dans le dossier du projet ; l'exploitant peut les lire. Elles sont supprimées à la clôture du projet.

## Ce qui ne changerait pas

- Anthropic seul, sans intermédiaire : des crédits dans la console suffisent.
- Le tableau des données. **Sur un serveur hors de l'organisation, seul le niveau 1 (fictif ou public) est admis**, avec ou sans assistant.
- L'IA propose, une personne relit et accepte.
- Une donnée interdite n'est pas détectée par defar : c'est la personne qui lance l'assistant qui vérifie.

## À décider

1. Valider ce texte.
2. Fixer le plafond mensuel. Proposition : **20 USD** pour commencer, soit trois cadrages complets ou une cinquantaine de petites demandes (repères mesurés : 6,22 USD et 0,39 USD).

Ensuite : créer la clé dans la console avec sa propre limite, la poser sur le serveur (`DEFAR_STUDIO_IA_CLE`), autoriser une première personne sur un projet fictif.
