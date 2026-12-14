# Formulaire de fiche

Formulaire d'une création ou d'un geste à plusieurs champs sur une fiche du groupe « Modèle » (édition directe, [`conception-edition-directe.md`](../../../../conception-edition-directe.md), section 6) : ajouter un attribut, une relation, une contrainte ou une valeur de liste, créer un objet géré, une liste pour un attribut, renommer. Il s'ouvre dans la fiche, sous son en-tête, depuis le Menu d'actions (ou le bouton de la surface d'un module), à la place d'une fenêtre : la fiche reste lisible autour.

- Un groupe (`role="group"`, `aria-labelledby` sur son titre en `body-strong`), une aide d'une ligne en `caption` `ink-secondary`, puis ses Champs en grille (deux colonnes dès 480 px, une seule en dessous : `minmax(min(100%, 240px), 1fr)`), sur `surface-muted` avec un filet `hairline` et `radius-lg`.
- Deux boutons : l'action, nommée par son effet (« Ajouter l'attribut », « Créer l'objet », « Ajouter la valeur »), en `primary` ; « Annuler » en `ghost`, qui referme sans rien écrire. Le focus va au premier champ à l'ouverture.
- Les contrôles locaux passent avant l'envoi (champ obligatoire, nom technique) : un champ en défaut reçoit son message et rien ne part. Un refus du serveur s'écrit sous le champ qu'il nomme, sinon dans la ligne d'état du formulaire (`role="status"`).
- Une création réussie ouvre l'élément créé (l'attribut dans la fiche de son objet, l'objet dans la colonne) ; un geste qui en enchaîne deux (créer une liste, puis l'attribut qui la prend) part en une file, dans l'ordre.
- Pas de JSON, pas de formule : une contrainte se dit par une **phrase guidée**. La sorte (« doit être après », « entre », « obligatoire sous condition »…) choisit les champs qui suivent ; une condition se compose d'un champ, d'un test (« est », « n'est pas », « est renseigné ») et d'une valeur, ou nomme une règle du module. La phrase écrite se relit dans la liste des contraintes (« « Plage horaire » est obligatoire quand « Zone » est « BROUILLON » »).
- Un code de valeur se tire de son libellé (« Première valeur » → `PREMIERE_VALEUR`) : l'analyste ne tape pas de code.
- Une suppression ou un renommage passe par la Confirmation, jamais directement par le formulaire.

Pourquoi pas `wf-modal` : une fenêtre cache la fiche dont l'analyste a besoin pour remplir le formulaire (les attributs existants, les contraintes déjà là), et la mise au point du focus d'une fenêtre demanderait du code de plus ; le formulaire dans la fiche suit l'ordre de lecture.
