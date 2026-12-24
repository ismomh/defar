# Conception : journal des modifications et rôle exercé (journal probant)

> **Statut :** proposée le 22 décembre 2026, choix retenus **par délégation** (DA-33 du [registre](decisions/registre.md)). Étapes 1 à 3 (rôle exercé, journal dans la référence et dans `spring-react`) **réalisées** le même jour ; les écrans attendent leur maquette. Ismaël peut revenir sur chacun ; la section 9 liste ceux qui engagent le plus.
> **Origine :** DA-05 (journal probant, validée le 15 décembre 2026), D-H4 (rôle exercé, DA-17), recommandation SEC-04.
> **Périmètre :** savoir qui a changé quoi, quand et à quel titre. Ni purge, ni trace des consultations, ni preuve contre un administrateur de la base (section 8).

## 1. Le besoin et l'existant

Trois questions reviennent lors d'un contrôle : qui a changé cette quantité, quelle était la valeur avant, et de quel droit ?

| Ce qui existe | Ce qui manque |
|---|---|
| `_audit` : auteur et date de la **dernière** écriture | Les écritures précédentes |
| L'historique (`_history`) : création, transitions, décisions d'étape, clôtures, en ajout seul | Les modifications de valeurs, les suppressions, et le rôle au titre duquel la personne a agi |
| Les paramètres et les lots de reprise ont leur propre journal | Rien : ils ne changent pas |
| `behaviors.history` est accepté par le schéma (« Historisation des versions »), sans effet, et relevé comme tel | Son exécution |

## 2. Le principe

**J1. Deux traces, chacune son sujet.** L'historique garde les **actes** du cycle de vie. Le journal garde les **valeurs** changées. Le rôle exercé entre dans l'historique, comme D-H4 l'a décidé, et dans le journal sous la même forme.

- Une transition ou une décision d'étape qui change des valeurs (saisie exigée, `set`) écrit une entrée au journal, qui cite la transition. L'attribut d'état n'y est pas répété : l'historique le dit déjà. Si lui seul change, le journal ne reçoit rien.
- *Écarté :* une seule table pour tout. L'historique se lit par tous ceux qui lisent la fiche ; les anciennes valeurs demandent un droit de plus (J6).

**J2. L'analyste choisit les objets suivis, par la propriété qui existe déjà.** `behaviors.history: true` prend effet : « garder la trace des modifications ». Aucune propriété nouvelle sur l'objet.

- Par défaut, rien n'est suivi, comme aujourd'hui : une trace de tout garderait des données personnelles sans raison.
- `rh-socle` l'active sur `Agent` et `Structure` dans une version mineure : l'organigramme et le rattachement décident de la portée de chacun.
- Un objet contenu dans un autre (les lignes d'une demande) se suit avec lui : son entrée cite l'enregistrement parent. L'activer sur le parent suffit.
- Le modèle résolu requiert alors la capacité d'exécution `changes/1`. Une cible qui ne la sert pas refuse de démarrer, au lieu de perdre la trace en silence. Aucun projet d'exemple n'active `history` aujourd'hui : aucun modèle existant ne change.
- *Écarté :* déléguer à la journalisation de PostgreSQL. Elle ne connaît ni la personne, ni son rôle, ni le nom des attributs.

## 3. Ce que garde une entrée

**J3. Les seuls attributs changés, avant et après.**

| Écriture | Ce qui est gardé |
|---|---|
| Création | le fait, sans les valeurs : l'enregistrement les porte, et le premier changement gardera celles d'avant |
| Modification | pour chaque attribut changé, la valeur avant et la valeur après ; rien si aucun ne change |
| Suppression | le fait ; et les dernières valeurs si l'objet se supprime vraiment (`softDelete: false`) |

Chaque entrée fige l'instant, la personne (identifiant et nom), les rôles, la source et la clé métier de l'enregistrement. La source dit d'où vient l'écriture : `user`, `import` (avec le lot), `reaction` (avec l'abonnement), `system`. Une relation garde l'identifiant et le libellé affiché au moment de l'acte. `spring-react` ajoute la référence de la requête (`X-Request-Id`), qui mène au journal technique.

**J4. Certaines valeurs ne sont jamais copiées.** L'entrée dit que l'attribut a changé, sans dire ses valeurs, dans trois cas :

- un attribut masqué, ou un spécimen de signature (`renderOnly`) ;
- un fichier : son nom et son empreinte, jamais son contenu ;
- un attribut que l'analyste marque `historyValues: false`, par exemple un motif médical. C'est la seule propriété nouvelle, facultative.

**J5. L'entrée est écrite dans la transaction de l'écriture.** Si l'une échoue, l'autre aussi : pas d'écriture sans trace, pas de trace d'une écriture annulée. Aucune route ni aucune partie à implémenter ne modifie ou n'efface une entrée.

## 4. Qui lit

**J6. Lire les anciennes valeurs est un droit à part.** Un rôle le reçoit par `history: true` sur l'objet, dans `roles.json`. Il ne vaut que sur les enregistrements que la personne voit déjà : filtre et portée s'appliquent.

- Route : `GET /api/data/<module>/<Entité>/<id>/_changes`, paginée, avec `order` comme l'historique. Sans le droit : `403`. Enregistrement invisible : `404`, comme partout.
- Une fiche supprimée se lit par `GET /api/data/<module>/<Entité>/_changes?kind=deleted`, réservée aux rôles qui ont ce droit **sans filtre et sur toutes les structures** : on ne sait plus calculer la portée d'une fiche qui n'est plus là.
- Les deux routes entrent dans la [matrice des accès](matrice-acces.md).
- *Écarté :* ouvrir le journal à tous ceux qui lisent la fiche. Une valeur corrigée, parce que saisie par erreur, redeviendrait visible de tous.

## 5. Le rôle exercé

**J7. L'historique et le journal notent les rôles qui ont permis l'acte.** Une liste `roles` de rôles du module (nom et libellé figés), car plusieurs rôles peuvent permettre le même acte.

| Acte | Rôles notés |
|---|---|
| Création, modification, suppression, transition | ceux de la personne qui accordent cet acte sur **cet** enregistrement, portée comprise |
| Décision d'étape | le rôle qui a désigné la personne ; absent si une règle ou une relation l'a désignée (« responsable de la structure ») |
| Décision en remplacement ([DA-32](conception-remplacements.md)) | celui de la personne remplacée ; `onBehalfOf` dit pour qui |
| Suppression d'un enregistrement à cycle de vie | dans l'historique, sur la clôture du circuit ouvert, faute d'entrée propre |
| Acte du système | aucun |

Ajout additif au contrat : les entrées déjà écrites n'ont pas de `roles`, et l'écran n'affiche alors rien. Cette partie vaut pour toute application, sans rien déclarer.

## 6. Refus et exports

**J8. Un refus s'inscrit au journal technique, pas en base.** Une ligne structurée par refus `403` d'une personne connectée : identifiant, route sans ses valeurs, code du refus, référence de la requête. Elle s'écrit hors de la transaction, puisque celle-ci est annulée.

- *Écarté :* une table. Quelqu'un qui insiste la remplirait. La conservation du journal technique relève de l'exploitant, et le README de l'application le dira.
- Un `404` n'est pas inscrit : il ne distingue pas une fiche absente d'une fiche cachée, et noierait le reste.

**J9. Un export s'inscrit en base.** Un export Excel ou CSV fait sortir les données : une entrée `export` garde la personne, l'écran, le format, le nombre de lignes et les noms des filtres, sans leurs valeurs. Elle est écrite dès que l'objet exporté est suivi.

## 7. Vérification et mise en service

- **Vecteurs communs** : comparaison avant et après (date, décimal, relation, liste, fichier, valeur tue), rejoués par les deux moteurs.
- **Famille de contrôles `journal`** : une écriture acceptée laisse exactement une entrée fidèle ; une écriture refusée n'en laisse aucune ; la lecture est refusée sans le droit et hors de la portée. Trois mutants au moins : entrée oubliée, valeur tue écrite, droit non vérifié.
- **Scénarios** : un constat `changes`, comme `history`.
- **Bon** : la liste des objets suivis et des attributs tus, et une ligne fixe sur la conservation. Le relevé cesse de dire `history` sans effet.
- **Mise à jour** : une table du système en plus, vide au départ. Le journal commence à la version qui l'active et ne reconstitue rien. Les renommages d'objets et d'attributs y sont suivis comme dans l'historique. Désactiver garde les entrées.
- **Taille** : une ligne par écriture suivie. Pour 100 000 demandes par an modifiées trois fois, compter de l'ordre de 300 000 lignes par an. C'est une estimation : le [banc de charge](tenue-en-charge.md) la mesurera, avec le coût d'une écriture.

## 8. Ce que ce journal ne fait pas

- Il ne résiste pas à un administrateur de la base, qui peut modifier toute table (niveau de preuve fixé par DA-05). Le bon l'écrit.
- Il n'est pas purgé : la durée de conservation relève du chantier 23, obligatoire avant toute donnée sensible réelle.
- Il ne note pas les consultations (SEC-04 enrichi, L6).
- Il ne permet pas de revenir à une version antérieure.
- `dotnet-react`, en pause, refusera les modèles qui l'activent.

## 9. Étapes, et ce sur quoi Ismaël peut revenir

1. Rôle exercé dans l'historique : référence, puis `spring-react`. **Fait** ([`execution.md`](execution.md), « Rôle exercé ») : clé `roles` des entrées, constat `roles` des scénarios, contrôles de la famille `historique`. L'écran l'affiche depuis l'étape 5.
2. Journal dans la référence : `history` et `historyValues`, droit de lecture, routes, scénarios. **Fait** ([`execution.md`](execution.md), « Journal des modifications »).
3. Journal dans `spring-react`, avec la ligne de refus et l'entrée d'export ; famille `journal` ; bon. **Fait** ([`cibles/spring-react.md`](cibles/spring-react.md), « Journal des modifications »).
4. Maquette UX-J, **validée par Ismaël le 24 décembre 2026** : onglet « Modifications » d'une fiche, « en qualité de » dans l'historique, case et droit dans le studio.
5. Écrans du client : **faits** ([`client-web.md`](client-web.md), « Modifications » ; `entityChanges` de `/api/meta/app` dit qui lit les suppressions et les exports). Écrans du studio : **faits** ([`studio.md`](studio.md), « Trace des modifications »). `rh-socle` 1.7.0 suit `Agent` et `Structure` : **fait**.

Les étapes 1 à 3 touchent les mêmes fichiers que le remplacement d'un approbateur (DA-32) : elles suivent sa fusion.

Précisions prises en réalisant les étapes 2 et 3 :

- Pas de fichier de vecteurs communs : les mêmes attendus sont tenus par les scénarios d'`epreuve-cloisonnement`, joués par les deux moteurs, par la famille `journal` et par deux suites de tests jumelles (`tests/execution-journal.test.js`, `JournalALEssaiTest`).
- Une création n'écrit pas ses valeurs, une suppression garde les dernières si l'enregistrement disparaît.
- La clé et le libellé d'un enregistrement sont tus s'ils donneraient à lire une valeur tue.
- La mise à jour d'une application d'une version à la suivante n'écrit rien au journal.
- `rh-socle` 1.7.0 suit `Agent` et `Structure`, et donne la lecture à son seul rôle « Administrateur RH ». Tout projet qui en dépend requiert donc `changes/1` à sa prochaine fabrication, et son modèle passe en `defar-modele/2`. Un projet qui a désactivé la capacité `changes` reçoit une erreur du validateur, qui dit de l'activer.
- Donner ou retirer le droit de lire le journal est un changement sensible, signalé à la revue. Cesser de suivre un objet l'est aussi (« Trace retirée »), pour l'objet et pour ses lignes.
- Le coût a été mesuré au banc de charge ([`tenue-en-charge.md`](tenue-en-charge.md), section 5 ter) : environ 1 ms par écriture suivie, et 105 Mo par an pour 100 000 demandes.

Trois choix engagent le plus :

- rien n'est suivi tant que l'analyste ne le demande pas (J2) ;
- lire les anciennes valeurs demande un droit à part (J6) ;
- les refus vont au journal technique, pas en base (J8).

**Grille EXT-02.** Une propriété existante suffit pour l'objet ; une propriété et un droit s'ajoutent, facultatifs (question 1). Deux cas : l'organigramme, et les demandes corrigées après coup (2). L'analyste lit « garder la trace des modifications » (3). Vecteurs et scénarios (4). Capacité activable, table vide pour qui ne l'active pas (5). Principes P-13, P-14, P-15, P-18 et P-20, aucun modifié (6).
