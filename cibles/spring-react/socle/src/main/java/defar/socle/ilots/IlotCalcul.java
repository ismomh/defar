package defar.socle.ilots;

/** Partie à implémenter d'usage {@code computation}. */
@FunctionalInterface
public interface IlotCalcul {

    /** Valeur calculée pour l'enregistrement, ou {@code null}. */
    Object calculer(ContexteIlot contexte);
}
