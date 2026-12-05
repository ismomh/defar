package defar.socle.ilots;

/** Partie à implémenter d'usage {@code condition}. */
@FunctionalInterface
public interface IlotCondition {

    /** La condition est-elle vraie pour l'enregistrement ? */
    boolean estVraie(ContexteIlot contexte);
}
