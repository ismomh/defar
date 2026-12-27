# Parité du studio : avant et après la refonte

Page générée depuis `parite.json` par `node scripts/parite-studio.mjs` ; ne pas la modifier à la main.

Chaque geste du client d'avant la refonte a sa ligne. `tests/refonte-parite.test.js` lit ce client et échoue s'il y manque une opération, une route, un bouton, une page ou une adresse. « Avant » : le test qui nomme aujourd'hui ce geste ; « opération » veut dire que ce test ne passe pas par un navigateur, ce qui n'exclut pas qu'un parcours remplisse le formulaire sans le nommer. « Après » : le test du nouveau client. L'ancien client ne part que lorsque toutes les lignes ont le leur.

**197 lignes sur 197 refaites.**

## S1 : Partout

| Geste | Avant | Après |
|---|---|---|
| Voir le cadre : barre du haut, menu, compteurs, état du brouillon | `studio-droits.test.js` | `cadre.spec.ts` |
| Voir la page à jour sans la recharger (flux), sans perdre une saisie, le défilement ni le focus | `studio-pages.test.js` | `cadre.spec.ts` |
| Chercher un élément, restreindre à une sorte, ouvrir au clavier | `studio-droits.test.js` | `cadre.spec.ts` |
| Replier et déplier le menu, l'ouvrir sur téléphone | `studio-pages.test.js` | `cadre.spec.ts` |
| Ouvrir un panneau de saisie, le fermer sans rien écrire | `studio-clics.test.js` | `objets-reglages.spec.ts` |
| Enregistrer un formulaire ou un champ, voir l'erreur près du champ | `studio-surfaces-droits.test.js` | `objets.spec.ts` |
| Confirmer un retrait avec « Utilisé par » et le bilan calculé à blanc | `studio-application.test.js` | `objets.spec.ts` |
| Reprendre une saisie quand l'élément a changé ailleurs | `studio-surfaces.test.js` | `cadre.spec.ts` |
| Annuler et refaire la dernière saisie | `studio-clics.test.js` | `cadre.spec.ts` |
| Proposer un changement à l'assistant depuis un élément | `studio-modele.test.js` | `assistant.spec.ts` |
| Essayer l'application en tant qu'une personne | `studio-web-administration.test.js` | `cadre.spec.ts` |
| Garder un clic fait pendant une action, ou demander de cliquer de nouveau | `studio-clics.test.js` | `cadre.spec.ts` |
| Studio Web : voir qui a la main, lire seul un projet dont un autre a la main, archivé ou retiré | `studio-web-main.test.js` | `cadre-web.spec.ts` |
| Studio Web : se reconnecter sans perdre la page, voir une panne et réessayer | `studio-web.test.js` | `cadre-web.spec.ts` |
| Studio Web : se déconnecter, revenir aux projets | `studio-web.test.js` | `cadre-web.spec.ts` |
| Naviguer à distance : la réponse se voit avant celle du serveur, sauf sur les pages de décision | `studio-fluidite.test.js` | `cadre.spec.ts` |
| Scénarios tenus à l'écart : montrés à l'analyste, jamais à l'assistant ni à une page exportée | `studio-scenarios.test.js` | `scenarios.spec.ts` |

## S2 : Objets gérés

| Geste | Avant | Après |
|---|---|---|
| Ouvrir un objet, son module, un champ par son adresse | `studio-modele.test.js` | `objets-modules.spec.ts` |
| Ajouter un objet | `edition-cloisonnement.test.js` (opération) | `objets.spec.ts` |
| Modifier un objet : noms, description, clé, libellé affiché, suivi | `studio-saisie.test.js` | `objets-reglages.spec.ts` |
| Supprimer un objet | `studio-saisie.test.js` | `objets.spec.ts` |
| Ajouter un champ | `studio-modele.test.js` | `objets.spec.ts` |
| Modifier un champ | `studio-revue-brouillon.test.js` | `objets-reglages.spec.ts` |
| Ajouter une relation | `edition.test.js` (opération) | `objets.spec.ts` |
| Modifier une relation | `edition-liste-fermee.test.js` (opération) | `objets-reglages.spec.ts` |
| Supprimer un champ ou une relation | `studio-saisie.test.js` | `objets-reglages.spec.ts` |
| Ajouter un contrôle | `studio-saisie.test.js` | `objets.spec.ts` |
| Modifier un contrôle | `edition-liste-fermee.test.js` (opération) | `objets-reglages.spec.ts` |
| Retirer un contrôle | `edition-liste-fermee.test.js` (opération) | `objets.spec.ts` |
| Renommer un élément, avec toutes ses références | `studio-revue-brouillon.test.js` | `objets.spec.ts` |

## S2 : Listes de valeurs

| Geste | Avant | Après |
|---|---|---|
| Ouvrir une liste de valeurs par son adresse | `studio-surfaces.test.js` | `objets.spec.ts` |
| Créer une liste de valeurs, depuis un champ ou seule | `studio-saisie.test.js` | `objets-reglages.spec.ts` |
| Modifier une liste | `edition-liste-fermee.test.js` (opération) | `objets-reglages.spec.ts` |
| Ajouter une valeur | `edition.test.js` (opération) | `objets.spec.ts` |
| Modifier le libellé d'une valeur | `edition-liste-fermee.test.js` (opération) | `objets.spec.ts` |
| Supprimer une liste | `edition-liste-fermee.test.js` (opération) | `objets-reglages.spec.ts` |

## S3 : Cycles de vie

| Geste | Avant | Après |
|---|---|---|
| Ouvrir un cycle, un état, une transition, un circuit ou une étape par son adresse | `studio-modele.test.js` | `cycles-vues.spec.ts` |
| Créer un cycle de vie depuis une fonctionnalité | `edition-operations.test.js` (opération) | `cycles.spec.ts` |
| Modifier un cycle : libellé, état initial, états où la fiche se modifie | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Ajouter un état | `studio-surfaces-droits.test.js` | `cycles.spec.ts` |
| Modifier un état | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Ajouter une transition | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Modifier une transition : états, rôles, condition, champs exigés, effets, plusieurs dossiers | `studio-historique-apercu.test.js` | `cycles.spec.ts` |
| Supprimer une transition | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Modifier un circuit d'approbation : libellé, mode, refus, remplacement, personnes écartées | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Supprimer un circuit | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Ajouter une étape d'approbation, premier circuit compris | `studio-surfaces-droits.test.js` | `cycles.spec.ts` |
| Modifier une étape : approbateur, délai, relance | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Déplacer une étape | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |
| Retirer une étape | `edition-liste-fermee.test.js` (opération) | `cycles.spec.ts` |

## S3 : Cadre

| Geste | Avant | Après |
|---|---|---|
| Essayer le nouveau studio, puis revenir à l'ancien | `passage.spec.ts` | `passage.spec.ts` |

## S4 : Fonctionnalités et règles

| Geste | Avant | Après |
|---|---|---|
| Ouvrir une fonctionnalité, une règle par son adresse | `studio-navigation.test.js` | `regles.spec.ts` |
| Ajouter une fonctionnalité | `studio-surfaces-ecrans.test.js` | `regles.spec.ts` |
| Modifier une fonctionnalité | `studio-surfaces-droits.test.js` | `regles.spec.ts` |
| Créer une règle, seule ou près d'un champ de condition, par phrase guidée | `studio-surfaces-ecrans.test.js` | `regles.spec.ts` |
| Modifier une règle | `studio-revue-sensible.test.js` | `regles.spec.ts` |
| Supprimer une règle | `studio-surfaces-ecrans.test.js` | `regles.spec.ts` |

## S4 : Écrans

| Geste | Avant | Après |
|---|---|---|
| Ouvrir un écran par son adresse, choisir la personne qui le regarde | `studio-modele.test.js` | `ecrans-fiche.spec.ts` |
| Créer un écran depuis un gabarit, préparé sans être écrit | `studio-creation-ecran.test.js` | `ecrans-creation.spec.ts` |
| Régler le gabarit : colonnes, rangement, indicateurs | `studio-creation-ecran.test.js` | `ecrans-creation.spec.ts` |
| Modifier un écran : titre, description, en-tête de fiche | `studio-historique-apercu.test.js` | `ecrans-fiche.spec.ts` |
| Supprimer un écran | `edition-liste-fermee.test.js` (opération) | `ecrans-fiche.spec.ts` |
| Choisir un bloc dans le plan ou sur le rendu | `studio-plan-ecran.test.js` | `ecrans.spec.ts` |
| Ajouter un champ, une section, un onglet, un tableau, un bouton | `studio-surfaces-ecrans.test.js` | `ecrans.spec.ts` |
| Modifier un bloc : libellé, rôles, condition, colonnes, vues, ouverture | `studio-surfaces-ecrans.test.js` | `ecrans.spec.ts` |
| Déplacer un bloc, à la souris ou au clavier | `studio-clics.test.js` | `ecrans.spec.ts` |
| Retirer un bloc | `studio-surfaces-ecrans.test.js` | `ecrans.spec.ts` |
| Voir l'historique d'un enregistrement dans l'aperçu | `studio-historique-apercu.test.js` | `ecrans-fiche.spec.ts` |
| Ouvrir les maquettes à montrer ou à imprimer | `studio-web.test.js` | `ecrans.spec.ts` |

## S5 : Droits

| Geste | Avant | Après |
|---|---|---|
| Voir la matrice de l'application, d'un module ; déplier un module | `studio-droits.test.js` | `droits.spec.ts` |
| Ouvrir un rôle de module, un rôle applicatif par son adresse | `studio-modele.test.js` | `droits.spec.ts` |
| Ouvrir ou fermer une fonctionnalité à un rôle | `studio-creation-ecran.test.js` | `droits.spec.ts` |
| Régler l'accès d'un rôle à un objet : opérations, données visibles, champs masqués, modifications lues | `studio-revue-sensible.test.js` | `droits.spec.ts` |
| Retirer l'accès d'un rôle à un objet | aucun | `droits.spec.ts` |
| Donner une portée à un rôle | `studio-revue-sensible.test.js` | `droits-structures.spec.ts` |
| Réserver un rôle à une structure | `studio-surfaces-droits.test.js` | `droits-structures.spec.ts` |
| Permettre à un rôle de nommer des remplaçants | `remplacements.test.js` (opération) | `droits-structures.spec.ts` |
| Ajouter un rôle | `edition-liste-fermee.test.js` (opération) | `droits.spec.ts` |
| Modifier un rôle | `edition-liste-fermee.test.js` (opération) | `droits.spec.ts` |
| Supprimer un rôle | `edition-liste-fermee.test.js` (opération) | `droits.spec.ts` |
| Ajouter un rôle applicatif, avec l'export du rôle réuni | `studio-surfaces-droits.test.js` | `droits.spec.ts` |
| Modifier un rôle applicatif | `studio-surfaces-droits.test.js` | `droits.spec.ts` |
| Supprimer un rôle applicatif | `studio-saisie.test.js` | `droits.spec.ts` |
| Expliquer un droit : personne, objet, action, enregistrement | `studio-explication.test.js` | `droits-structures.spec.ts` |

## S5 : Structures

| Geste | Avant | Après |
|---|---|---|
| Voir l'arbre des structures du jeu d'essai, en tant qu'une personne | `studio-droits.test.js` | `droits-structures.spec.ts` |

## S5 : Paramètres

| Geste | Avant | Après |
|---|---|---|
| Ouvrir un paramètre par son adresse | `studio-surfaces-droits.test.js` | `droits-structures.spec.ts` |
| Ajouter un paramètre | `edition-parametres.test.js` (opération) | `droits-structures.spec.ts` |
| Modifier un paramètre | `edition-parametres.test.js` (opération) | `droits-structures.spec.ts` |
| Supprimer un paramètre | `edition-parametres.test.js` (opération) | `droits-structures.spec.ts` |
| Permettre à un rôle de modifier un paramètre | `studio-surfaces-droits.test.js` | `droits-structures.spec.ts` |

## S5 : Application

| Geste | Avant | Après |
|---|---|---|
| Ouvrir la page Application | `studio-application.test.js` | `application.spec.ts` |
| Ajouter un module | `edition.test.js` (opération) | `application.spec.ts` |
| Utiliser un module du catalogue | `edition-capacites.test.js` (opération) | `application.spec.ts` |
| Changer la version d'un module du catalogue | `edition-liste-fermee.test.js` (opération) | `application.spec.ts` |
| Activer une capacité | `edition-capacites.test.js` (opération) | `application.spec.ts` |
| Désactiver une capacité | `edition-capacites.test.js` (opération) | `application.spec.ts` |
| Régler la connexion | `edition-operations.test.js` (opération) | `application.spec.ts` |
| Régler l'apparence : thème, couleurs | `edition-documents.test.js` (opération) | `application.spec.ts` |
| Ajouter un groupe au menu | `studio-creation-ecran.test.js` | `application.spec.ts` |
| Modifier un groupe du menu, l'ordre de ses entrées | `edition-essai-menu.test.js` (opération) | `application.spec.ts` |
| Supprimer un groupe du menu | `edition-essai-menu.test.js` (opération) | `application.spec.ts` |
| Ajouter une entrée au menu | `studio-creation-ecran.test.js` | `regles.spec.ts` |
| Modifier une entrée du menu | `edition-essai-menu.test.js` (opération) | `regles.spec.ts` |
| Retirer une entrée du menu | `edition-essai-menu.test.js` (opération) | `regles.spec.ts` |

## S6 : Automatismes

| Geste | Avant | Après |
|---|---|---|
| Ouvrir un automatisme par son adresse | `studio-automatismes.test.js` | `automatismes.spec.ts` |
| Ajouter un automatisme depuis une page guidée | `studio-automatismes.test.js` | `automatismes.spec.ts` |
| Planifier un traitement | `edition-capacites.test.js` (opération) | `automatismes.spec.ts` |
| Modifier une planification | `primitives-outillage.test.js` (opération) | `automatismes.spec.ts` |
| Modifier un service externe | `edition-automatismes.test.js` (opération) | `automatismes.spec.ts` |
| Supprimer un automatisme | `edition-automatismes.test.js` (opération) | `automatismes.spec.ts` |
| Ajouter un événement | `edition-capacites.test.js` (opération) | `automatismes.spec.ts` |
| Supprimer un événement | `edition-automatismes.test.js` (opération) | `automatismes.spec.ts` |
| Ajouter une réaction | `primitives-outillage.test.js` (opération) | `automatismes.spec.ts` |
| Modifier une réaction | `edition-automatismes.test.js` (opération) | `automatismes.spec.ts` |
| Supprimer une réaction | `edition-automatismes.test.js` (opération) | `automatismes.spec.ts` |
| Ajouter une notification, y insérer un champ | `edition-operations.test.js` (opération) | `automatismes.spec.ts` |
| Modifier une notification | `edition-automatismes.test.js` (opération) | `automatismes.spec.ts` |
| Supprimer une notification | `edition-automatismes.test.js` (opération) | `automatismes.spec.ts` |
| Définir un numéro automatique, voir un exemple | `edition-numerotation.test.js` (opération) | `automatismes.spec.ts` |
| Retirer un numéro automatique | `edition-numerotation.test.js` (opération) | `automatismes.spec.ts` |
| Attribuer le numéro à une transition, ou ne plus le faire | `edition-numerotation.test.js` (opération) | `automatismes.spec.ts` |
| Essayer un automatisme sans rien envoyer | `studio-automatismes.test.js` | `automatismes.spec.ts` |

## S6 : Documents

| Geste | Avant | Après |
|---|---|---|
| Ouvrir un document par son adresse | `studio-documents.test.js` | `documents.spec.ts` |
| Ajouter un document en déposant son gabarit | `edition-documents.test.js` (opération) | `documents.spec.ts` |
| Remplacer un gabarit | `studio-documents.test.js` | `documents.spec.ts` |
| Modifier un document | `studio-documents.test.js` | `documents.spec.ts` |
| Supprimer un document | `edition-documents.test.js` (opération) | `documents.spec.ts` |
| Lier un champ du gabarit à sa source | `studio-documents.test.js` | `documents.spec.ts` |
| Délier un champ, le laisser vide | `studio-documents.test.js` | `documents.spec.ts` |
| Répéter des lignes, lier leurs colonnes, ne plus les répéter | `edition-documents.test.js` (opération) | `documents.spec.ts` |
| Produire le document à une transition, ou ne plus le faire | `edition-documents.test.js` (opération) | `documents.spec.ts` |
| Dire quels rôles obtiennent le document | `studio-documents.test.js` | `documents.spec.ts` |
| Voir l'aperçu pour un scénario et une personne | `studio-documents.test.js` | `documents.spec.ts` |
| Approuver le rendu | `studio-documents.test.js` | `documents.spec.ts` |

## S6 : Reprises

| Geste | Avant | Après |
|---|---|---|
| Ouvrir une reprise par son adresse | `studio-reprises.test.js` | `reprises.spec.ts` |
| Ajouter une reprise | `edition-reprises.test.js` (opération) | `reprises.spec.ts` |
| Modifier une reprise | `studio-reprises.test.js` | `reprises.spec.ts` |
| Supprimer une reprise | `edition-reprises.test.js` (opération) | `reprises.spec.ts` |
| Déposer un fichier d'essai et le contrôler à blanc | `studio-reprises.test.js` | `reprises.spec.ts` |
| Lier une colonne, la délier | `studio-reprises.test.js` | `reprises.spec.ts` |
| Traduire les valeurs d'une colonne | `edition-reprises.test.js` (opération) | `reprises.spec.ts` |
| Fixer une valeur, la retirer | `edition-reprises.test.js` (opération) | `reprises.spec.ts` |
| Admettre un état, le retirer | `studio-reprises.test.js` | `reprises.spec.ts` |
| Ouvrir les circuits à la reprise, ou non | `edition-reprises.test.js` (opération) | `reprises.spec.ts` |
| Exempter d'un contrôle avec un motif, lever l'exemption | `edition-reprises.test.js` (opération) | `reprises.spec.ts` |
| Dire quels rôles reprennent des données | `edition-reprises.test.js` (opération) | `reprises.spec.ts` |

## S7 : Scénarios

| Geste | Avant | Après |
|---|---|---|
| Ouvrir un scénario par son adresse | `studio-scenarios.test.js` | `scenarios.spec.ts` |
| Écrire un scénario, depuis une amorce | `studio-revue-sensible.test.js` | `scenarios.spec.ts` |
| Modifier un scénario, le dupliquer, le tenir à l'écart | `edition-scenarios.test.js` (opération) | `scenarios.spec.ts` |
| Supprimer un scénario | `edition-scenarios.test.js` (opération) | `scenarios.spec.ts` |
| Ajouter une étape | `edition-operations.test.js` (opération) | `scenarios.spec.ts` |
| Modifier une étape, garder un constat comme attente | `edition-scenarios.test.js` (opération) | `scenarios.spec.ts` |
| Déplacer une étape | `edition-scenarios.test.js` (opération) | `scenarios.spec.ts` |
| Retirer une étape | `edition-scenarios.test.js` (opération) | `scenarios.spec.ts` |
| Jouer un scénario, tous les scénarios | `studio-scenarios.test.js` | `scenarios.spec.ts` |
| Lire le passage : constats, refus, étape en échec | `studio-scenarios.test.js` | `scenarios.spec.ts` |

## S7 : Jeu d'essai

| Geste | Avant | Après |
|---|---|---|
| Ouvrir le jeu d'essai, les données d'un objet | `studio-fluidite.test.js` | `essai.spec.ts` |
| Ajouter une personne | `edition-operations.test.js` (opération) | `essai.spec.ts` |
| Modifier une personne | `edition-operations.test.js` (opération) | `essai.spec.ts` |
| Supprimer une personne | `edition-essai-menu.test.js` (opération) | `essai.spec.ts` |
| Régler la date de l'essai | `studio-application.test.js` | `essai.spec.ts` |
| Ajouter un enregistrement | `edition-operations.test.js` (opération) | `essai.spec.ts` |
| Modifier un enregistrement | `edition-essai-menu.test.js` (opération) | `essai.spec.ts` |
| Supprimer un enregistrement | `edition-essai-menu.test.js` (opération) | `essai.spec.ts` |

## S7 : Anomalies

| Geste | Avant | Après |
|---|---|---|
| Filtrer les anomalies par gravité, module, fonctionnalité ; ouvrir l'élément en cause | `studio-application.test.js` | `anomalies.spec.ts` |

## S7 : Besoin

| Geste | Avant | Après |
|---|---|---|
| Voir les exigences et ce qui les réalise | `studio-fluidite.test.js` | `besoin.spec.ts` |
| Ajouter une exigence | `studio-surfaces-ecrans.test.js` | `besoin.spec.ts` |
| Modifier une exigence | `studio-surfaces-ecrans.test.js` | `besoin.spec.ts` |
| Lier une exigence à un élément ou un scénario, la délier | `studio-surfaces-ecrans.test.js` | `besoin.spec.ts` |
| Ajouter une hypothèse | `studio-surfaces-ecrans.test.js` | `besoin.spec.ts` |
| Confirmer ou rejeter une hypothèse | `studio-pages.test.js` | `besoin.spec.ts` |

## S8 : Assistant

| Geste | Avant | Après |
|---|---|---|
| Discuter ou proposer, joindre un élément, arrêter | `studio-pages.test.js` | `assistant.spec.ts` |

## S8 : Propositions

| Geste | Avant | Après |
|---|---|---|
| Voir les propositions et leur état | `studio-echelle.test.js` | `revue.spec.ts` |
| Relire une proposition, l'aperçu des écrans, les signalements | `studio-revue.test.js` | `revue.spec.ts` |
| Garder ou écarter chaque ligne, tout garder | `studio-pages.test.js` | `revue.spec.ts` |
| Accepter les lignes gardées, dans le brouillon ou le projet | `studio-pages.test.js` | `revue.spec.ts` |
| Voir l'effet des choix sur les scénarios et la cause d'un échec | `studio-revue-sensible.test.js` | `revue-sensible.spec.ts` |
| Refuser une proposition, la renvoyer à l'assistant avec un motif | `studio-revue.test.js` | `revue.spec.ts` |
| Recalculer une proposition périmée | `studio-revue.test.js` | `revue.spec.ts` |
| Demander une relecture et télécharger la page | `studio-revue.test.js` | `revue.spec.ts` |
| Saisir une proposition en JSON (développement, hors du menu) | `studio-pages.test.js` | `revue.spec.ts` |

## S8 : Brouillon

| Geste | Avant | Après |
|---|---|---|
| Ouvrir, abandonner un brouillon | `studio-web.test.js` | `brouillon.spec.ts` |
| Revenir à une étape | `studio-pages.test.js` | `brouillon.spec.ts` |
| Relire tout le brouillon, l'aperçu de ses écrans | `studio-revue-brouillon.test.js` | `brouillon.spec.ts` |
| Demander la relecture d'un brouillon | `studio-revue-brouillon.test.js` | `brouillon.spec.ts` |
| Publier le brouillon dans le projet | `studio-clics.test.js` | `brouillon.spec.ts` |

## S8 : Versions publiées (Studio Web)

| Geste | Avant | Après |
|---|---|---|
| Publier une version avec sa phrase, demander sa publication | `studio-web-publication.test.js` | `studio-nouveau-web.test.js` |
| Voir les versions, repartir de l'une d'elles | `studio-web-publication.test.js` | `studio-nouveau-web.test.js` |

## S9 : Vue d'ensemble

| Geste | Avant | Après |
|---|---|---|
| Voir l'état du projet et par où commencer | `studio-application.test.js` | `accueil.spec.ts` |

## S9 : Bon de livraison

| Geste | Avant | Après |
|---|---|---|
| Fabriquer et lire le bon, une section à la fois | `studio-bon.test.js` | `bon.spec.ts` |
| Voir le détail, l'exporter, l'imprimer | `studio-bon.test.js` | `bon.spec.ts` |
| Lire les réserves et signer | `studio-bon.test.js` | `bon.spec.ts` |

## S9 : Mise en service

| Geste | Avant | Après |
|---|---|---|
| Voir les versions livrées et préparer la suivante | `studio-mise-a-jour.test.js` | `mise-en-service.spec.ts` |
| Décider de l'effet sur les données | `studio-mise-a-jour.test.js` | `mise-en-service.spec.ts` |
| Déposer le compte rendu d'une répétition | `studio-mise-a-jour.test.js` | `mise-en-service.spec.ts` |
| Studio Web : fabriquer une version publiée et la télécharger | `studio-web-fabrication.test.js` | `studio-nouveau-web.test.js` |

## S9 : Membres (Studio Web)

| Geste | Avant | Après |
|---|---|---|
| Renommer le projet, ajouter, changer ou retirer un membre | `studio-revue-brouillon.test.js` | `studio-nouveau-web.test.js` |
