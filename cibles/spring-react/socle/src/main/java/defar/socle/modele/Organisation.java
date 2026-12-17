package defar.socle.modele;

/**
 * Organisation de l'application (rubrique {@code organization} d'un modèle {@code defar-modele/2}, capacité
 * {@code organization/1} ; docs/modele-resolu.md, docs/conception-cloisonnement.md, décision 4) : l'arbre des
 * structures déclaré par un module du catalogue, et le rattachement des personnes à une structure.
 *
 * @param module            module du catalogue qui la déclare
 * @param entite            entité des structures (référence qualifiée)
 * @param parent            relation vers-un de l'entité des structures vers elle-même (la structure parente)
 * @param niveau            attribut d'énumération du niveau d'une structure, ou {@code null}
 * @param entitePersonnes   entité des personnes (celle de {@code auth.user}, référence qualifiée)
 * @param structurePersonnes relation vers-un de l'entité des personnes vers leur structure de rattachement
 */
public record Organisation(String module, String entite, String parent, String niveau, String entitePersonnes, String structurePersonnes) {
}
