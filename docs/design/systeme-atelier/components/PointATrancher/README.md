# PointATrancher

Une ligne signalée d'une proposition (ajoutée par hypothèse, ou hors du périmètre de la demande) que l'analyste doit explicitement garder ou écarter.

- Fond `surface-muted`, rayon 10 px. Étiquette en `label` : « Hypothèse de l'assistant » en `assumption`, « Hors de la demande » en `changed` ; puis l'intitulé (`body-strong`) et la raison (`ink-secondary`).
- Un Segmente Garder / Écarter, **sans option active au départ**.
- Le titre du groupe compte ce qui reste (« 2 sur 2 en attente de votre décision », en `changed` ; « tout est tranché », en `added`).
- Tant qu'un point attend, le bouton principal de la colonne est inactif et le texte de la barre d'action dit pourquoi.
- Écarter une hypothèse la retire aussi de l'aperçu « Ce que verra l'utilisateur ».
