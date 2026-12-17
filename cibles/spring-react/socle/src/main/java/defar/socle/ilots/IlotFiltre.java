package defar.socle.ilots;

/** Partie à implémenter d'usage {@code filter} : elle dit quels enregistrements retenir. */
@FunctionalInterface
public interface IlotFiltre {

    /**
     * Expression JSON Logic du filtre, écrite en valeurs Java ({@code Map}, {@code List}, textes, nombres)
     * et limitée au sous-ensemble traduisible en requête (docs/expressions.md) ; {@code null} ou
     * {@code false} : aucun enregistrement n'est retenu.
     */
    Object filtrer(ContexteIlot contexte);
}
