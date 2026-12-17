# FicheAvantApres

Fiche d'un objet géré touché par une proposition : en-tête, puis seulement les champs ajoutés, modifiés ou supprimés ; les autres résumés en un lien.

- Carte `bg`, contour `hairline`, rayon `radius-xl`, posée sur `surface-detail`.
- Ligne ajoutée : fond `added-soft`, pastille et mot « Ajouté » en `added`. Modifiée : pastille et mot en `changed` (« Aide modifiée », « Devenu obligatoire »). Supprimée : mot « Supprimé » en `removed`, nom barré.
- Le mot d'état est toujours présent : la couleur seule ne suffit pas.
- Lien final « N champs inchangés » qui déplie la fiche complète. Le nombre vient du modèle.
- Une liste de référence nouvelle a sa propre fiche, avec ses valeurs initiales en `caption`.
