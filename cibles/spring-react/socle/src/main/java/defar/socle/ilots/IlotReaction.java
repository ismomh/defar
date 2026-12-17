package defar.socle.ilots;

/**
 * Partie à implémenter d'usage {@code reaction} : ce que fait un abonnement quand l'événement arrive.
 * Elle s'exécute dans sa propre transaction : une exception annule tout ce qu'elle a écrit et l'échec
 * est consigné, sans gêner les autres abonnés.
 */
@FunctionalInterface
public interface IlotReaction {

    void reagir(ContexteReaction contexte);
}
