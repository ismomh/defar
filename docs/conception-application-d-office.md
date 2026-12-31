# Appliquer sans relire une à une, et annuler une proposition

Décision DA-47. Demandé par Ismaël le 29 décembre 2026 : « Sur demande ou autorisation j'aimerais avoir la possibilité d'auto approuver les propositions d'un agent ou de l'assistant, ainsi pas besoin de revoir 1 à 1. Si c'est possible d'annuler une proposition effectuée je serais preneur. » Choix de détail par délégation, à revoir par lui. Mode d'emploi : [`studio.md`](studio.md) et [`studio-web.md`](studio-web.md), « Agents extérieurs ».

## 1. Ce qui est décidé

| | Décision | Raison |
|---|---|---|
| O1 | C'est **la personne qui autorise**, jamais l'IA : pour un agent, le droit « Lire, proposer et appliquer » ; pour l'assistant, la case « Appliquer d'office au brouillon » ; sur demande, le bouton « Ajouter les N simples au brouillon » de la page « Changements ». Rien n'est choisi d'avance | l'IA propose, l'humain décide (P-05) : il décide ici d'avance, et dans un périmètre qu'il connaît |
| O2 | L'application va **dans le brouillon**, jamais dans le projet publié. La proposition est rejouée sur l'état actuel et appliquée en entier | publier reste une décision relue, sur la différence entière |
| O3 | Une **liste fermée** attend quand même une personne : changement sensible (droit, règle, circuit, attente d'un scénario), suppression, débordement de la demande, erreur introduite, scénario qui ne passe plus, modèle changé depuis, proposition déjà annulée une fois ou retouchée (DA-48). Un droit ajouté à un rôle applicatif qui existait compte comme changement sensible, même par un rôle né dans la proposition (DA-49). La raison est écrite dans la liste et rendue à l'agent ; elle distingue la retouche que la personne a demandée de la version que l'IA a corrigée d'elle-même | ce sont les changements qu'on ne voit pas en essayant l'application |
| O4 | Une ligne faite **par hypothèse** s'applique, et le brouillon rappelle de la vérifier avant de publier. L'IA peut demander elle-même une relecture (`aRelire`), pour une variante ou un doute | retenir toute hypothèse viderait la fonction de son intérêt ; elle n'est jamais confirmée pour autant |
| O5 | Tout se voit : étiquette « Appliquée d'office » sur la proposition et l'étape, décision `office: true` au registre, lignes au journal du Studio Web | on sait toujours ce que personne n'a relu |
| O6 | **Annuler** défait une seule proposition du brouillon et garde ce qui a été fait depuis. C'est une étape de plus ; la proposition repasse à décider | revenir à une étape antérieure retirait aussi toute la suite |
| O7 | L'annulation est **refusée sans rien écrire** quand un changement postérieur touche la même chose, s'appuie dessus, ou renomme un élément. Le refus dit quoi, et propose le retour à l'étape d'avant | deviner donnerait un modèle que personne n'a voulu |
| O8 | Dans le Studio Web, appliquer et annuler prennent **la main** au nom de la personne, puis la rendent si elle ne l'avait pas. Si une autre personne l'a, la proposition attend. Une demande de publication en cours est annulée | le brouillon ne change jamais sous les yeux de quelqu'un d'autre |

## 2. Comment l'annulation calcule

Trois états : celui d'après l'étape, l'état actuel, et celui d'avant l'étape. `src/defaire.js` (pur) porte la différence du premier au troisième sur le deuxième, propriété par propriété et élément par élément. Une liste rapproche ses éléments par leur contenu ou leur nom. Deux changements au même endroit font un conflit, jamais un choix. Le résultat est ensuite validé : une erreur nouvelle fait refuser l'annulation.

Revenir à une étape antérieure à une annulation rétablit la proposition annulée, avec sa décision d'origine.

## 3. Limites

- Une proposition **publiée** ne s'annule plus une à une : on repart d'une version antérieure du projet, ou on propose le changement inverse.
- L'état avant et après chaque étape doit avoir été gardé : une étape d'un ancien brouillon peut ne pas s'annuler.
- L'IA n'annule que ce qui a été **appliqué d'office**, et qui vient d'elle : ce qu'une personne a accepté elle-même ne se défait pas sans elle.
- Un agent autorisé à appliquer n'accepte pas une proposition d'une autre personne, ne publie pas et ne confirme aucune hypothèse.
- Un texte du modèle pourrait contenir un ordre adressé à l'IA. Avec l'application d'office, son effet atteindrait le brouillon, dans les bornes d'O3 ; il s'annule, et la publication reste à une personne.
- L'autorisation de l'assistant vaut pour l'onglet et le projet ; celle d'un agent dure jusqu'à ce que la personne la change.

## 4. Preuves

`tests/application-d-office.test.js`, `tests/studio-web-agents.test.js`, `clients/studio/e2e/office.spec.ts`.
