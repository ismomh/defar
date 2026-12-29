# UX-PR : décider des changements

Maquette du 29 décembre 2026, demandée par Ismaël (« j'aime bien l'idée de proposition du studio, mais je ne comprends pas très [bien] le fonctionnement […] analyse si ce n'est pas possible d'améliorer cela le plus possible »). **Validée par lui le même jour (« Tout coder ») et réalisée** (DA-48, [conception](../../../conception-decider-des-changements.md)). Elle répond aux gestes ; la liste du haut montre six situations. `node construire.mjs <sortie.html>` la construit.

## Constat, sur une proposition suivie de bout en bout

- Propositions et brouillon sont deux pages : le trajet demande, proposition, brouillon, publication ne se voit nulle part.
- Une proposition de cinq lignes demande cinq choix, alors que quatre n'ont de sens qu'ensemble.
- « Garder | Écarter » trompe sur une suppression : « Garder » supprime la photo.
- On ne peut qu'accepter ou écarter ; demander une retouche oblige à tout redire à l'agent.
- Après la décision, rien ne mène à la proposition suivante.
- Fausse péremption et mots trompeurs : corrigés sans maquette (PR #120).

## Proposé

| Situation | Ce qui change |
|---|---|
| Tout sur une page | « À décider », « Dans le brouillon », « Publié », avec leur compte ; le brouillon à côté |
| Relire | Une phrase dit ce que cela change ; ce qui est sensible devient une question avec deux réponses en toutes lettres ; le reste est réuni en blocs qui vont ensemble ; l'écran avant et après |
| Retoucher | « Demander une retouche » sur un bloc ; la version suivante revient sous la même proposition, avec ce qui a changé |
| Après | Essayer, annuler ou passer à la suivante |

## À retenir pour le code

- Les blocs sensibles gardent leur règle : aucune réponse d'avance, jamais appliqués d'office (DA-47). Les blocs ordinaires sont inclus d'avance : cela amende « rien n'est choisi d'avance » de la revue.
- Le résumé et le nom des blocs viennent de l'agent, facultatifs et signalés comme tels ; sans eux, le studio montre ses résumés calculés. Les dépendances entre lignes sont calculées par le studio.
- Le métamodèle ne change pas. S'ajoutent des champs facultatifs à `proposer` (résumé, blocs, proposition remplacée) ; le contexte de l'assistant est proche de son plafond, à remesurer.
