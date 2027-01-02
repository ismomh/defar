# Règles et actions appelables partout, et ce qu'on fait quand il manque une capacité

> **Statut :** proposée le 2 janvier 2027, **à valider par Ismaël**, avec la maquette [UX-FN](design/maquettes/UX-FN/README.md). Aucun code avant. Fiche au registre à la validation.
> **Origine :** Ismaël, 2 janvier 2027 : le code en dernier ressort ; une notion (« action, fonction… ») que l'analyste crée, de plusieurs types, et qu'une règle ou autre chose appelle ; et que le studio, avec l'agent, propose la capacité qui manque au lieu de tout faire développer.
> **Remplace pour le moment** [`conception-espace-developpeur.md`](conception-espace-developpeur.md), mise de côté (F9).

## 1. Ce qui existe, et ce qui manque

Une règle nommée s'appelle déjà d'un calcul, d'un contrôle, d'un circuit, d'un filtre et d'une autre règle. Elle peut recevoir des valeurs. Une action en phrases ([`conception-actions-metier.md`](conception-actions-metier.md)) peut l'appeler aussi.

Essai du 2 janvier, moteur de référence, copie de `suivi-achats` : un calcul « montant avec taxe », qui reçoit un montant et un taux, est appelé par un champ calculé et par une action. 46 scénarios sur 46 passent.

| Ce qui manque | Ce que j'ai constaté |
|---|---|
| Le contrôle ne connaît pas le type de ce qu'une règle reçoit | Avec une date à la place du montant, le modèle est dit valide, et 38 scénarios sur 46 échouent |
| Le studio sait appeler une règle qui reçoit des valeurs, pas la créer | Le composeur n'offre que l'appel |
| Personne ne les voit ensemble | 230 règles nommées dans les exemples : 5 reçoivent des valeurs, 1 seule est un calcul |
| Rien ne signale une répétition | Dans `guichet-epreuve`, une même condition est écrite 30 fois |
| Rien ne dit « il manque un mot à defar » | Le seul recours est une partie à développer, dans une seule application |

## 2. Décisions

### F1. Deux sortes, et pas de troisième mot à l'écran

- Une **règle** répond : vrai ou faux, une valeur, des personnes. Elle n'écrit jamais.
- Une **action** agit : elle trouve, crée, modifie, fait avancer.

Ensemble, c'est la « fonction » d'Ismaël. Le mot ne paraît pas dans le studio : « Fonctions » à côté de « Fonctionnalités », déjà au menu, se confondrait.

- *Écarté, une seule notion qui peut tout faire :* une règle se rejoue à chaque ligne d'une liste et à chaque frappe d'un formulaire. Si elle écrivait, ouvrir une page changerait des données.

### F2. Ce qu'elle reçoit, ce qu'elle rend

Une règle peut déclarer ce qu'elle **reçoit** (un nom, un type, obligatoire ou non) et ce qu'elle **rend** (un type). Les types sont ceux des champs : texte, nombre, montant, date, oui ou non, valeur d'une liste, fiche d'un objet.

Le contrôle compare alors chaque appel : « « Montant avec taxe » attend un montant, et on lui donne une date ». Une règle sans type déclaré reste admise, comme aujourd'hui.

Une action reçoit sa fiche de départ, et rien d'autre pour commencer.

### F3. Qui peut l'appeler

| | Règle | Action |
|---|---|---|
| Un contrôle, un calcul, une condition, une autre règle | oui | non |
| Un droit, un filtre, des approbateurs | oui, si elle se traduit en recherche | non |
| Une étape d'action | oui | par un événement |
| Une étape du cycle de vie, un événement, une échéance | dans la condition | oui |
| Un bouton, sans changer d'état | non | **plus tard** : il faut dire qui a le droit |

**Où elle vit** (question d'Ismaël du 2 janvier 2027). Toute règle et toute action appartient à un module. Une règle s'appelle librement dans le sien ; ailleurs, son module l'exporte et l'autre déclare sa dépendance, comme aujourd'hui. Entre projets, elle vit dans un module du catalogue. Une action ne se lance que dans son module : un autre module signale un événement, et le propriétaire y répond. Une règle qui ne nomme aucun objet n'appartient à aucun métier : au premier partage, le studio propose de la ranger dans un module commun du projet, qu'il crée au besoin.

- *Écarté, des règles du projet hors de tout module :* il faudrait une seconde façon de citer, d'exporter et de versionner.

### F4. Comment elle est faite, sans que ceux qui l'appellent le voient

Dans l'ordre où le studio les propose :

1. des blocs ou une phrase ;
2. un tableau de décision ;
3. des étapes, pour une action ;
4. un service extérieur ;
5. du code, en dernier.

Passer de l'un à l'autre ne change ni le nom, ni ce qui est reçu, ni ce qui est rendu. Aucun appel n'est à reprendre.

**Un service extérieur ne répond pas pendant une règle.** L'application ne doit pas s'arrêter parce qu'un autre logiciel est en panne. L'action le demande, la réponse s'écrit sur la fiche quand elle arrive, et la règle lit la fiche. C'est ce que font déjà les automatismes.

### F5. Des exemples, écrits avec elle

« Quand je reçois 100 000 et 18, je rends 118 000. » Une règle porte ses exemples ; le studio les rejoue à chaque changement, la chaîne de fabrication aussi, sur les deux moteurs.

Ils servent trois fois : expliquer la règle à qui la relit, prouver qu'un changement ne casse rien, et juger de la même façon des blocs ou un code.

- *Écarté, les scénarios seuls :* ils prouvent un parcours. Une règle de calcul a besoin de dix valeurs, pas de dix parcours.

### F6. Une page, et la chasse aux répétitions

« Règles et actions » range les deux sortes, avec qui les emploie. Une condition ou un calcul écrit plusieurs fois à l'identique est signalé, avec « En faire une règle » : le studio crée la règle et remplace chaque copie, en une proposition relue.

### F7. Il manque une capacité : on la décrit, on ne la code pas

Quand ni les blocs, ni les tableaux, ni les étapes, ni une règle existante ne suffisent, le studio ou l'agent remplit une **capacité manquante** :

- **le besoin**, avec les mots de l'analyste ;
- **ce qui a été essayé**, et où cela s'arrête ;
- **la forme générale** : « écrire un nombre en toutes lettres », et non « le total du bon de commande en lettres » ;
- **des exemples**, qui deviendront sa preuve (F5) ;
- **le contournement**, s'il y en a un.

La règle est créée tout de suite, avec ce qu'elle reçoit, ce qu'elle rend et ses exemples, et l'état « en attente ». Le reste de l'application peut l'appeler et se construire autour. Comme aujourd'hui pour une partie à développer, l'application ne se livre pas tant qu'elle attend.

Un agent décrit et propose. Il n'ajoute jamais une capacité à defar, et il n'écrit pas de code sans qu'une personne ait choisi cette voie.

### F8. Générale ou unique : trois questions

1. Peut-on la dire sans nommer un objet de cette application ?
2. Une autre application, d'un autre métier, la demanderait-elle ?
3. Peut-on dire ses cas limites en quelques exemples ?

Trois « oui » : elle entre dans defar, pour toutes les applications, par la voie ordinaire (conception, accord d'Ismaël, deux moteurs, vecteurs). Sinon, c'est un cas unique, et le code redevient possible.

La page « Capacités manquantes » du Studio Web réunit celles de tous les projets, pour l'administrateur : combien de projets l'ont demandée, et la décision. Ce qui part du projet est relu par l'analyste avant l'envoi : ni donnée, ni nom de personne.

- *Écarté, ajouter tout ce qui est demandé :* c'est ainsi qu'un outil simple devient compliqué. Une capacité demandée une fois attend une deuxième demande, sauf si son besoin est évident.

### F9. Le code : plus tard, et moins

L'espace développeur n'est pas construit maintenant. On y reviendra si des cas uniques réels s'accumulent. Deux de ses décisions tiennent toujours : un seul fichier JavaScript, et un code isolé (V3 et V4).

D'ici là, rien ne change pour les parties codées existantes : elles vivent dans un projet installé par l'exploitant, et le studio en ligne les refuse.

### F10. Sortir du code

Quand une capacité arrive, le studio cherche les règles qui l'attendaient, et les parties codées qui la demandaient. Il montre les mêmes exemples, refaits avec des blocs, et propose le remplacement.

C'est déjà arrivé une fois, à la main : huit mots ajoutés le 29 décembre ([`conception-regles-avancees.md`](conception-regles-avancees.md)) savent dire 7 des 11 parties codées des exemples. Les actions en phrases en disent 2 de plus.

## 3. Forme dans le modèle

À titre d'exemple ; le schéma sera fixé à l'étape 1. Rien de ce qui existe ne change de sens.

```json
{
  "montantAvecTaxe": {
    "label": "Montant avec taxe",
    "usage": "computation",
    "params": {
      "montant": { "label": "Montant", "type": "amount", "required": true },
      "taux": { "label": "Taux, en %", "type": "decimal", "required": true }
    },
    "returns": { "type": "amount" },
    "expr": { "*": [{ "var": "montant" }, { "+": [1, { "/": [{ "var": "taux" }, 100] }] }] },
    "examples": [{ "with": { "montant": 100000, "taux": 18 }, "result": 118000 }]
  }
}
```

Une règle en attente garde `toImplement` et sa description. Sa capacité manquante vit dans `requirements.json`, à côté des hypothèses, liée à l'exigence d'où elle vient.

## 4. Risques

- **L'agent pourrait décrire une capacité manquante trop vite**, sans avoir bien cherché. « Ce qui a été essayé » est donc obligatoire, et le studio vérifie lui-même si une règle existante a les mêmes entrées et la même sortie.
- **Une règle trop partagée devient difficile à changer.** « Utilisé par » et les exemples sont montrés avant d'enregistrer.
- **Rien de tout cela n'a été essayé dans `spring-react`.** L'essai de la section 1 vaut pour le moteur de référence seul.

## 5. Réalisation proposée

Les actions en phrases d'abord, étapes 1 et 2. Puis, une demande de fusion par étape, soumise à Ismaël :

1. **Types et exemples** : ce qu'une règle reçoit et rend, contrôle des appels, exemples joués par les deux moteurs et au bon de livraison.
2. **Le studio** : page « Règles et actions », créer une règle qui reçoit des valeurs, ses exemples, répétitions.
3. **Capacités manquantes** : description, règle en attente, agent intégré et agents extérieurs, page de l'administrateur.
4. **Sortir du code** : remplacement proposé quand la capacité arrive.

## 6. Hors champ

- L'espace développeur (F9).
- Une action lancée par un bouton, sans cycle de vie (F3).
- Une action qui reçoit d'autres valeurs que sa fiche de départ (F2).
- Une bibliothèque de règles partagée entre projets : les modules du catalogue le font déjà.
