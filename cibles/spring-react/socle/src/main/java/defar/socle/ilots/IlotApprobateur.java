package defar.socle.ilots;

/** Partie à implémenter d'usage {@code approver} : elle désigne les approbateurs d'une étape de circuit. */
@FunctionalInterface
public interface IlotApprobateur {

    /**
     * Approbateurs désignés : un enregistrement de l'entité des utilisateurs (ou son identifiant), un
     * identifiant de connexion, une liste de ces valeurs, ou {@code null} si personne n'est désigné.
     */
    Object designer(ContexteIlot contexte);
}
