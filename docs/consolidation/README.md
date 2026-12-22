# Consolidation de la vision, de l'architecture et de la feuille de route

> Mission du 15 décembre 2026 : s'approprier l'existant, diagnostiquer les 96 recommandations de la revue v14 au regard de la charte (`ARCHITECTURE-PRINCIPLES.md`), consolider vision et feuille de route, préparer le travail UX dans Claude Design. **Analyse et documentation seulement** : aucun changement de code, de schéma ou de moteur.
> Statut de l'ensemble : **proposition soumise à Ismaël**. Aucun principe de la charte n'a été modifié.

## Livrables

| | Document | Contenu | Statut |
|---|---|---|---|
| A | [A-diagnostic.md](A-diagnostic.md) | vérifications lancées, cartographie, forces, risques R1–R12, maturité par pilier, contradictions | à relire |
| B | [B-matrice-recommandations.md](B-matrice-recommandations.md) | les 96 recommandations, une fiche chacune : 12 couvertes, 51 partielles, 25 à faire, 2 à expérimenter, 6 à arbitrer | à relire |
| C | [../../VISION.md](../../VISION.md) | vision consolidée, sept piliers, frontières | à valider |
| D | [../feuille-de-route.md](../feuille-de-route.md) | feuille de route unique en lots L0–L12, rapprochée des rangs validés le 8 décembre | validée le 22 décembre 2026 |
| E | [../decisions/registre.md](../decisions/registre.md) | décisions validées, déléguées à revoir, proposées DA-01 à DA-14, gabarit | à trancher |
| F | [F-plan-ux-ui.md](F-plan-ux-ui.md) | plan UX/UI et briefs prêts à coller dans Claude Design | à valider |
| G | [G-premier-lot.md](G-premier-lot.md) | premier lot recommandé et critères d'acceptation | à valider |

## Organisation documentaire proposée

Chaque sujet a une seule place ; les autres documents y renvoient sans recopier.

| Rôle | Document | Remarque |
|---|---|---|
| Charte (principes) | `ARCHITECTURE-PRINCIPLES.md` | 20 principes validés ; ne se modifie que par une décision au registre |
| Vision | `VISION.md` | ce que defar est et n'est pas, piliers, frontières |
| Architecture réalisée | `CLAUDE.md` (organisation du dépôt), `docs/metamodele.md`, `modele-resolu.md`, `execution.md`, `contrat-api.md`, `fabrication.md`, `docs/cibles/*.md`, `studio.md`, `assistant.md` | inchangé ; c'est la spécification qui fait foi |
| Feuille de route | `docs/feuille-de-route.md` | si validée, `orientation.md` et `programme-version-utilisable.md` y renvoient pour l'ordre et gardent leurs constats |
| Conceptions de chantier | `docs/conception-<sujet>.md` | inchangé |
| Décisions | `docs/decisions/registre.md` (+ ADR au besoin sous `docs/decisions/`) | `CLAUDE.md` garde la liste courte des décisions prises et renvoie au registre |
| Suivi des recommandations | revue v14 + matrice B | proposition : déplacer la revue sous `docs/revues/` (non fait, à décider) |
| Preuves de vérification | bons de livraison, artefacts de CI, `AVANCEMENT.md` des chantiers, mesures du banc | inchangé ; A cite celles de ce jour |

## Vérifications faites le 15 décembre 2026

- `npm test` : 3 931 tests, 3 926 réussis, 5 ignorés, 0 échec.
- Validation et scénarios des sept projets d'exemple avec `examples/catalogue` : 0 erreur, 279 scénarios sur 279.
- CI de la branche de départ : six jobs verts (dont `spring-react`, Keycloak, migrations de bout en bout, studio, client web) ; `dotnet-react` rouge sur l'alerte NU1903 d'une dépendance (cible en pause).
- Suite Maven non rejouée localement : la preuve retenue est la CI.
