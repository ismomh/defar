package defar.socle.ilots;

/** Partie à implémenter d'usage {@code api} : une API déclarée d'opération {@code custom}. */
@FunctionalInterface
public interface IlotApi {

    /** Réponse de l'API (valeurs JSON : {@code Map}, {@code List}, textes, nombres, booléens), ou {@code null}. */
    Object executer(ContexteApi contexte);
}
