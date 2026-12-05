package defar.ilots.conges;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotValidation;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Règle conges:rules.soldeSuffisant (validation de DemandeConge) — une demande de congé annuel ni refusée
 * ni annulée ne doit pas faire passer sous zéro le solde de l'agent pour l'année de sa date de début.
 *
 * <p>Total contrôlé : jours ouvrés de la demande + ceux des autres demandes ANNUEL du même agent, même année
 * de début, à l'état SOUMISE ou VALIDEE. Respectée si ce total ne dépasse pas les droits (0 sans solde).
 */
@Ilot("conges:rules.soldeSuffisant")
public class SoldeSuffisant implements IlotValidation {

    @Override
    public boolean valider(ContexteIlot contexte) {
        Map<String, Object> enregistrement = contexte.enregistrement();
        // Maladie, congé exceptionnel : jamais contrôlés.
        if (enregistrement == null || !"ANNUEL".equals(enregistrement.get("type"))) return true;
        Object statut = enregistrement.get("statut");
        if ("REFUSEE".equals(statut) || "ANNULEE".equals(statut)) return true;

        // Jours vides (dates manquantes ou incohérentes) : d'autres contrôles refusent la demande.
        BigDecimal joursDemande = jours(enregistrement);
        Object dateDebut = enregistrement.get("dateDebut");
        if (joursDemande == null || dateDebut == null) return true;

        String texteDebut = dateDebut.toString();
        if (texteDebut.length() < 4) return true;
        int annee;
        try {
            annee = Integer.parseInt(texteDebut.substring(0, 4));
        } catch (NumberFormatException e) {
            return true;
        }

        Object agentId = identifiant(enregistrement.get("agent"));
        BigDecimal droits = BigDecimal.ZERO;
        BigDecimal joursAutres = BigDecimal.ZERO;
        // Sans agent, impossible de retrouver un solde : les droits valent 0.
        if (agentId != null) {
            Map<String, Object> duMemeAgent = Map.of("==", List.of(Map.of("var", "agent.id"), agentId));
            List<Map<String, Object>> soldes = contexte.donnees().chercher("SoldeConge", Map.of("and", List.of(
                    duMemeAgent,
                    Map.of("==", List.of(Map.of("var", "annee"), annee)))));
            if (!soldes.isEmpty() && nombre(soldes.get(0).get("droits")) instanceof BigDecimal d) droits = d;

            // Comparaison de dates AAAA-MM-JJ par textes : seule l'année de la date de début compte, une
            // demande à cheval sur deux années est donc entièrement rattachée à l'année de son début.
            List<Map<String, Object>> autres = contexte.donnees().chercher("DemandeConge", Map.of("and", List.of(
                    duMemeAgent,
                    Map.of("==", List.of(Map.of("var", "type"), "ANNUEL")),
                    Map.of("in", List.of(Map.of("var", "statut"), List.of("SOUMISE", "VALIDEE"))),
                    Map.of(">=", List.of(Map.of("var", "dateDebut"), String.format("%04d-01-01", annee))),
                    Map.of("<=", List.of(Map.of("var", "dateDebut"), String.format("%04d-12-31", annee))))));
            Object idDemande = enregistrement.get("id");
            for (Map<String, Object> autre : autres) {
                // La demande elle-même (déjà enregistrée) n'est comptée qu'une fois, avec ses valeurs en cours.
                if (idDemande != null && Objects.equals(String.valueOf(autre.get("id")), String.valueOf(idDemande))) continue;
                BigDecimal joursAutre = jours(autre);
                if (joursAutre != null) joursAutres = joursAutres.add(joursAutre);
            }
        }

        return joursDemande.add(joursAutres).compareTo(droits) <= 0;
    }

    /** Jours ouvrés d'une demande, ou null s'ils sont vides. */
    private static BigDecimal jours(Map<String, Object> demande) {
        return nombre(demande.get("joursOuvres"));
    }

    /** Valeur numérique en BigDecimal, ou null si ce n'est pas un nombre. */
    private static BigDecimal nombre(Object valeur) {
        if (valeur instanceof BigDecimal b) return b;
        if (valeur instanceof Number n) return new BigDecimal(n.toString());
        return null;
    }

    /** Identifiant d'une relation, qu'elle soit fournie comme enregistrement ou comme simple identifiant. */
    private static Object identifiant(Object relation) {
        return relation instanceof Map<?, ?> m ? m.get("id") : relation;
    }
}
