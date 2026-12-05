package defar.socle.ilots;

/** Partie à implémenter d'usage {@code validation}. */
@FunctionalInterface
public interface IlotValidation {

    /** L'enregistrement respecte-t-il la règle ? */
    boolean valider(ContexteIlot contexte);
}
