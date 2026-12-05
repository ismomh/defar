package defar.ilots.reservations;

import java.util.List;
import java.util.Map;

import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotReaction;

/**
 * Réaction reservations:liberer-salles-agent-parti à l'événement rh-socle:AgentParti — « Annuler les
 * réservations soumises ou validées dont l'agent est le demandeur et qui n'ont pas encore commencé,
 * et supprimer ses brouillons. Les réservations déjà commencées ou closes ne changent pas. »
 *
 * <p>charge : {@code matricule}, {@code structure}.
 */
@Ilot("reservations:subscriptions.liberer-salles-agent-parti")
public class LibererSallesAgentParti implements IlotReaction {

    @Override
    public void reagir(ContexteReaction contexte) {
        Map<String, Object> duDemandeur = Map.of("==", List.of(Map.of("var", "demandeur.matricule"), contexte.charge().get("matricule")));
        List<Map<String, Object>> brouillons = contexte.donnees().chercher("Reservation",
                Map.of("and", List.of(duDemandeur, Map.of("==", List.of(Map.of("var", "statut"), "BROUILLON")))));
        for (Map<String, Object> reservation : brouillons) {
            contexte.donnees().supprimer("Reservation", (String) reservation.get("id"));
        }
        List<Map<String, Object>> aVenir = contexte.donnees().chercher("Reservation", Map.of("and", List.of(duDemandeur,
                Map.of("in", List.of(Map.of("var", "statut"), List.of("SOUMISE", "VALIDEE"))),
                Map.of(">", List.of(Map.of("var", "debut"), Map.of("now", List.of()))))));
        for (Map<String, Object> reservation : aVenir) {
            contexte.donnees().transition("Reservation", (String) reservation.get("id"), "annuler");
        }
    }
}
