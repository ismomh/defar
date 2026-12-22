# Maquette UX-E : Studio Web, accueil, projets, membres et versions

Maquette du Studio Web à plusieurs projets (lot L7, DA-25). Elle répond au brief `docs/design/studio-web/brief-UX-E-studio-multi-projets.txt` et suit la conception `docs/conception-studio-web.md`, avec le système de design [« Atelier »](../../systeme-atelier/) tel quel. L'intérieur d'un projet n'est pas redessiné.

**Validée par Ismaël le 22 décembre 2026**, en deux temps : écrans 2, 5 et 6, puis tout le reste. **Reprise le même jour à sa demande** : connexion par un identifiant et un mot de passe propres au studio, et liens à transmettre dans « Administration ». Cette reprise suit la passerelle déjà codée (`docs/studio-web.md`, W2) ; Ismaël l'a validée le 22 décembre 2026. C'est une **maquette, pas le produit** : données fictives, en mémoire, aucun code du studio modifié. Elle débloque le travail P7.

## Ouvrir la maquette

- Version à essayer (artefact privé d'Ismaël) : <https://claude.ai/artifact/PGm4zEDN8s1fwjJKjd9Poo>. Page « Prototype », puis agrandir la planche (⤢) ; sur le canevas, un clic sélectionne la planche au lieu d'activer un bouton. Échap ferme aussi l'agrandissement. La bande pointillée du bas change de personne et montre les états de la connexion : elle ne fait pas partie du produit.
- `captures/` : une image par planche, échelle 2, à lire sans l'artefact.
- `planches/` : les fichiers de l'artefact (`canvas.json` et une planche par fichier). Ils ne s'ouvrent pas seuls dans un navigateur : il leur faut l'éditeur Design.
- `source/` : ce qui produit les planches. `python3 source/build.py` les reconstruit ; `node source/parcours.mjs` joue le parcours complet sur la logique, sans navigateur.

## Choix validés

- **Droits.** La personne qui crée un projet en est responsable. Un concepteur ne publie pas : il demande la publication, ce qui rend la main ; toute nouvelle saisie annule la demande.
- **Contrôles avant de publier.** Une erreur du modèle bloque. Un scénario en échec ne bloque pas, mais la version en porte la mention. Une phrase est obligatoire.
- **Publier ne met rien en service** : expliqué une fois, dans le panneau de publication.
- **Repartir d'une version, importer dans un projet existant** : réservé aux responsables, impossible tant qu'un brouillon est ouvert. Rien n'est écrasé, un brouillon s'ouvre.
- **Faire publier par une autre personne** : option de chaque projet, dans « Membres ».
- **Assistant** : au menu des seules personnes autorisées ; « Propositions » reste visible pour tous.
- **Menu d'un projet** : entrées « Membres » et « Versions » ajoutées.

## Connexion et mots de passe (reprise)

- **Identifiant et mot de passe du studio d'abord.** « Continuer avec le compte de l'organisation » est un bouton secondaire, présent si le studio est réglé ainsi.
- **Incorrect** : un seul message, qui ne dit pas si le compte existe ; l'identifiant est gardé. **Trop d'essais** : l'heure du prochain essai est écrite, champs et bouton sont inactifs jusque-là.
- **Lien d'invitation** : sert une fois, sept jours. Expiré, remplacé ou déjà utilisé : une seule page, qui propose de se connecter ou de demander un nouveau lien.
- **Changer son mot de passe** : depuis le menu de la personne. Les autres sessions se ferment.
- **Session expirée pendant un travail** : le mot de passe est demandé sur place, sans quitter la page ; la saisie en cours reste.
- **Administration, Personnes** : « Ajouter » demande le nom et l'identifiant, puis montre le lien une seule fois. « Nouveau lien » sert à un mot de passe oublié ; l'ancien vaut tant qu'un nouveau n'est pas choisi. Le journal garde l'acte, jamais le lien.

Écarts avec la passerelle au 22 décembre 2026, à coder : l'heure du prochain essai (elle ne donne que des minutes) et les champs inactifs ; la reconnexion sur place, sans changer de page ; l'écran du changement de mot de passe, dont seule la route existe.

## Ce qui n'est pas une décision

Contenu de remplissage : dates et heures, journal, fichiers d'import et leurs refus, les deux modèles de départ (« Demande à valider », « Registre à tenir »), les limites affichées (20 projets ouverts, 10 essais, 50 Mo, 30 personnes), le budget de l'assistant (50 USD par mois, 3 USD par conversation), la dépense affichée, et la ligne « Justificatif » des attributs de Gestion des congés.

## Limites

- Non dessinés : un studio réglé sur le seul compte de l'organisation, la reconnexion sur place avec ce compte, la suite du bouton « Maquettes », la navigation d'un projet ouvert sur téléphone.
- Non essayés dans un navigateur : la navigation à la touche Tab et le retour du focus après Échap. L'attendu, composant par composant, est écrit dans la planche [Composants](captures/Composants.jpg).

## Planches

### Prototype

| Capture | Écran | Taille |
|---|---|---|
| [Main](captures/Main.jpg) | Prototype : de la connexion aux versions | 1440 × 900 |

### 1. Entrée

| Capture | Écran | Taille |
|---|---|---|
| [Entree](captures/Entree.jpg) | Connexion | 1440 × 820 |
| [EntreeOrganisation](captures/EntreeOrganisation.jpg) | Avec le compte de l'organisation, si le studio est réglé ainsi | 1440 × 820 |
| [EntreeIncorrect](captures/EntreeIncorrect.jpg) | Identifiant ou mot de passe incorrect | 1440 × 820 |
| [EntreeAttente](captures/EntreeAttente.jpg) | Trop d'essais, avec l'attente | 1440 × 820 |
| [EntreeInvitation](captures/EntreeInvitation.jpg) | Lien d'invitation : choisir son mot de passe | 1440 × 820 |
| [EntreeInvitationFaute](captures/EntreeInvitationFaute.jpg) | Lien d'invitation : mot de passe refusé | 1440 × 820 |
| [EntreeLienExpire](captures/EntreeLienExpire.jpg) | Lien expiré, remplacé ou déjà utilisé | 1440 × 820 |
| [EntreeChanger](captures/EntreeChanger.jpg) | Changer son mot de passe | 1440 × 820 |
| [EntreeChangerFaute](captures/EntreeChangerFaute.jpg) | Changer : mot de passe actuel faux | 1440 × 820 |
| [EntreeChange](captures/EntreeChange.jpg) | Mot de passe changé | 1440 × 820 |
| [EntreeSeance](captures/EntreeSeance.jpg) | Session expirée pendant un travail (Awa) | 1440 × 900 |
| [EntreeSeanceRefus](captures/EntreeSeanceRefus.jpg) | Session expirée : mot de passe incorrect | 1440 × 900 |
| [EntreeExpiree](captures/EntreeExpiree.jpg) | Session expirée, page rouverte plus tard | 1440 × 820 |
| [EntreeRefus](captures/EntreeRefus.jpg) | Compte de l'organisation non admis | 1440 × 820 |
| [EntreeSombre](captures/EntreeSombre.jpg) | Connexion, thème sombre | 1440 × 820 |
| [EntreeChangerSombre](captures/EntreeChangerSombre.jpg) | Changer son mot de passe, sombre | 1440 × 820 |
| [EntreeTelephone](captures/EntreeTelephone.jpg) | 390 px | 390 × 844 |
| [EntreeInvitationTelephone](captures/EntreeInvitationTelephone.jpg) | Lien d'invitation, 390 px | 390 × 844 |
| [EntreeAttenteTelephone](captures/EntreeAttenteTelephone.jpg) | Trop d'essais, 390 px, sombre | 390 × 844 |

### 2. Accueil

| Capture | Écran | Taille |
|---|---|---|
| [Accueil](captures/Accueil.jpg) | Awa, trois projets actifs | 1440 × 900 |
| [AccueilSombre](captures/AccueilSombre.jpg) | Thème sombre | 1440 × 900 |
| [AccueilUn](captures/AccueilUn.jpg) | Un seul projet (Fatou, lectrice) | 1440 × 620 |
| [AccueilVide](captures/AccueilVide.jpg) | Aucun projet | 1440 × 620 |
| [AccueilQuarante](captures/AccueilQuarante.jpg) | Quarante projets (noms de remplissage) | 1440 × 2020 |
| [AccueilTablette](captures/AccueilTablette.jpg) | 1024 px | 1024 × 800 |
| [AccueilTelephone](captures/AccueilTelephone.jpg) | 390 px | 390 × 844 |
| [AccueilTelephoneSombre](captures/AccueilTelephoneSombre.jpg) | 390 px, sombre | 390 × 844 |

### 3. Nouveau projet

| Capture | Écran | Taille |
|---|---|---|
| [Creation](captures/Creation.jpg) | Nouveau projet | 1440 × 820 |
| [NouveauModele](captures/NouveauModele.jpg) | À partir d'un modèle de départ | 1440 × 900 |
| [NouveauManque](captures/NouveauManque.jpg) | Nom oublié | 1440 × 820 |
| [NouveauArrivee](captures/NouveauArrivee.jpg) | Arrivée dans un projet vide | 1440 × 820 |
| [NouveauArriveeModele](captures/NouveauArriveeModele.jpg) | Arrivée après un modèle de départ | 1440 × 820 |
| [NouveauTablette](captures/NouveauTablette.jpg) | 1024 px, sombre | 1024 × 900 |

### 4. Import

| Capture | Écran | Taille |
|---|---|---|
| [ImportDepot](captures/ImportDepot.jpg) | Fichier à déposer | 1440 × 820 |
| [ImportControle](captures/ImportControle.jpg) | Contrôle en cours | 1440 × 820 |
| [ImportAccepte](captures/ImportAccepte.jpg) | Ce qu'il contient | 1440 × 960 |
| [ImportTaille](captures/ImportTaille.jpg) | Refusé : trop gros | 1440 × 980 |
| [ImportCode](captures/ImportCode.jpg) | Refusé : contient du code | 1440 × 1040 |
| [ImportModule](captures/ImportModule.jpg) | Refusé : module absent du studio | 1440 × 1000 |
| [ImportExistant](captures/ImportExistant.jpg) | Vers un projet existant : les différences (Moussa) | 1440 × 820 |
| [ImportOccupe](captures/ImportOccupe.jpg) | Vers un projet qui a déjà un brouillon (Moussa) | 1440 × 820 |
| [ImportFormat](captures/ImportFormat.jpg) | Refusé : pas un projet exporté, 1024 px | 1024 × 960 |

### 5. Barre de contexte

| Capture | Écran | Taille |
|---|---|---|
| [BarreContexte](captures/BarreContexte.jpg) | Témoin de contexte ouvert | 1440 × 680 |
| [BarreProjets](captures/BarreProjets.jpg) | Passer à un autre projet | 1440 × 680 |
| [BarreErreur](captures/BarreErreur.jpg) | Jamais publié, une erreur du modèle | 1440 × 680 |
| [BarreVersion](captures/BarreVersion.jpg) | Version, sans brouillon, Awa lectrice | 1440 × 680 |
| [BarreTablette](captures/BarreTablette.jpg) | 1024 px, menu replié | 1024 × 680 |
| [BarreSombre](captures/BarreSombre.jpg) | Thème sombre | 1440 × 680 |

### 6. Qui a la main

| Capture | Écran | Taille |
|---|---|---|
| [Projet](captures/Projet.jpg) | 1. J'ai la main (Awa) | 1440 × 900 |
| [MainAutre](captures/MainAutre.jpg) | 2a. Awa modifie, vu par Moussa, responsable | 1440 × 900 |
| [MainLecteur](captures/MainLecteur.jpg) | 2b. Awa modifie, vu par Fatou, lectrice | 1440 × 900 |
| [MainLibre](captures/MainLibre.jpg) | 3. La main s'est libérée (Moussa) | 1440 × 900 |
| [MainConfirmation](captures/MainConfirmation.jpg) | 4. Reprendre la main (Moussa, responsable) | 1440 × 900 |
| [MainReprise](captures/MainReprise.jpg) | 5a. Ma main a été reprise, saisie en cours gardée (Awa) | 1440 × 900 |
| [MainRepriseEnregistree](captures/MainRepriseEnregistree.jpg) | 5b. Ma main a été reprise, tout est enregistré (Awa) | 1440 × 900 |
| [MainRemettre](captures/MainRemettre.jpg) | 6. La main est libre, remettre ma saisie (Awa) | 1440 × 900 |
| [MainRepriseSombre](captures/MainRepriseSombre.jpg) | 5a en sombre | 1440 × 900 |
| [MainRepriseTablette](captures/MainRepriseTablette.jpg) | 5a à 1024 px | 1024 × 900 |
| [MainConfirmationTablette](captures/MainConfirmationTablette.jpg) | 4 à 1024 px | 1024 × 900 |

### 7. Publier

| Capture | Écran | Taille |
|---|---|---|
| [PublierPret](captures/PublierPret.jpg) | Prêt à publier, un scénario en échec (Moussa) | 1440 × 1000 |
| [PublierConfirmation](captures/PublierConfirmation.jpg) | Confirmation | 1440 × 1100 |
| [PublierFait](captures/PublierFait.jpg) | Version publiée | 1440 × 820 |
| [PublierManque](captures/PublierManque.jpg) | Phrase oubliée | 1440 × 1000 |
| [PublierErreur](captures/PublierErreur.jpg) | Une erreur du modèle empêche de publier (Moussa) | 1440 × 820 |
| [PublierOccupe](captures/PublierOccupe.jpg) | Awa modifie encore (Moussa) | 1440 × 900 |
| [PublierDemander](captures/PublierDemander.jpg) | Demander la publication (Awa, conceptrice) | 1440 × 1000 |
| [PublierDemandee](captures/PublierDemandee.jpg) | Publication demandée (Awa) | 1440 × 1000 |
| [PublierTiers](captures/PublierTiers.jpg) | Le projet exige une autre personne (Moussa a modifié) | 1440 × 1000 |
| [PublierBrouillon](captures/PublierBrouillon.jpg) | Entrée depuis la page Brouillon (Moussa) | 1440 × 820 |
| [PublierSombre](captures/PublierSombre.jpg) | 1024 px, sombre | 1024 × 1000 |

### 8. Versions

| Capture | Écran | Taille |
|---|---|---|
| [VersionsListe](captures/VersionsListe.jpg) | Versions et différences (Moussa) | 1440 × 820 |
| [VersionsRepartir](captures/VersionsRepartir.jpg) | Repartir d'une version | 1440 × 820 |
| [VersionsRepartie](captures/VersionsRepartie.jpg) | Le brouillon ouvert à partir de cette version | 1440 × 820 |
| [VersionsBrouillon](captures/VersionsBrouillon.jpg) | Un brouillon est en cours (Moussa) | 1440 × 820 |
| [VersionsLecteur](captures/VersionsLecteur.jpg) | Vu par Fatou, lectrice | 1440 × 820 |
| [VersionsAucune](captures/VersionsAucune.jpg) | Jamais publié | 1440 × 680 |
| [VersionsTablette](captures/VersionsTablette.jpg) | 1024 px | 1024 × 900 |
| [VersionsSombre](captures/VersionsSombre.jpg) | Thème sombre | 1440 × 820 |

### 9. Membres

| Capture | Écran | Taille |
|---|---|---|
| [MembresGerer](captures/MembresGerer.jpg) | Gérer les membres (Moussa) | 1440 × 1080 |
| [MembresRetrait](captures/MembresRetrait.jpg) | Retirer une personne qui a la main | 1440 × 1240 |
| [MembresLecture](captures/MembresLecture.jpg) | Vu par Awa, conceptrice | 1440 × 680 |
| [MembresSans](captures/MembresSans.jpg) | Assistant non autorisé dans le studio : pas de colonne | 1440 × 1080 |
| [MembresTablette](captures/MembresTablette.jpg) | 1024 px, sombre | 1024 × 1080 |

### 10. Administration

| Capture | Écran | Taille |
|---|---|---|
| [Admin](captures/Admin.jpg) | Personnes | 1440 × 820 |
| [AdminRetrait](captures/AdminRetrait.jpg) | Retirer un accès : le seul responsable | 1440 × 980 |
| [AdminProjets](captures/AdminProjets.jpg) | Projets, sans leur contenu | 1440 × 820 |
| [AdminLimites](captures/AdminLimites.jpg) | Limites | 1440 × 820 |
| [AdminAssistant](captures/AdminAssistant.jpg) | Assistant autorisé | 1440 × 900 |
| [AdminJournal](captures/AdminJournal.jpg) | Journal des actes | 1440 × 820 |
| [AdminLien](captures/AdminLien.jpg) | Personne ajoutée : le lien, montré une seule fois | 1440 × 960 |
| [AdminNouveauLien](captures/AdminNouveauLien.jpg) | Nouveau lien : mot de passe oublié | 1440 × 900 |
| [AdminTablette](captures/AdminTablette.jpg) | 1024 px, sombre | 1024 × 820 |

### 11. Sans assistant

| Capture | Écran | Taille |
|---|---|---|
| [SansObjets](captures/SansObjets.jpg) | Concevoir sans assistant (Awa) | 1440 × 900 |
| [SansArrivee](captures/SansArrivee.jpg) | Commencer sans assistant (Awa) | 1440 × 820 |
| [SansEnsemble](captures/SansEnsemble.jpg) | Vue d'ensemble sans assistant (Awa) | 1440 × 820 |
| [SansTablette](captures/SansTablette.jpg) | 1024 px, sombre | 1024 × 820 |

### 12. États

| Capture | Écran | Taille |
|---|---|---|
| [EtatChargement](captures/EtatChargement.jpg) | Chargement de l'accueil | 1440 × 680 |
| [EtatOuverture](captures/EtatOuverture.jpg) | Projet qui s'ouvre | 1440 × 680 |
| [EtatArchive](captures/EtatArchive.jpg) | Projet archivé (Awa) | 1440 × 680 |
| [Etat](captures/Etat.jpg) | Introuvable ou non autorisé, même message | 1440 × 680 |
| [EtatPanne](captures/EtatPanne.jpg) | Service indisponible pendant un travail | 1440 × 900 |
| [EtatIndisponible](captures/EtatIndisponible.jpg) | Service indisponible à l'arrivée | 1440 × 680 |
| [EtatTaille](captures/EtatTaille.jpg) | Limite atteinte : taille du projet | 1440 × 900 |
| [EtatLimite](captures/EtatLimite.jpg) | Limite atteinte : projets ouverts | 1440 × 680 |
| [EtatSombre](captures/EtatSombre.jpg) | Service indisponible, 1024 px, sombre | 1024 × 900 |

### Essayer

| Capture | Écran | Taille |
|---|---|---|
| [Essai](captures/Essai.jpg) | Essayer | 1440 × 820 |
| [EssaiTelephone](captures/EssaiTelephone.jpg) | 390 px | 390 × 844 |
| [EssaiTelephoneSombre](captures/EssaiTelephoneSombre.jpg) | 390 px, sombre | 390 × 844 |
| [EssaiVide](captures/EssaiVide.jpg) | Projet sans écran, 390 px | 390 × 844 |

### Composants

| Capture | Écran | Taille |
|---|---|---|
| [Publication](captures/Publication.jpg) | Panneau de publication, seul | 1000 × 900 |
| [Versions](captures/Versions.jpg) | Liste des versions, seule | 1120 × 900 |
| [Membres](captures/Membres.jpg) | Membres, seuls | 1120 × 960 |
| [Composants](captures/Composants.jpg) | Composants nouveaux | 1440 × 1960 |
