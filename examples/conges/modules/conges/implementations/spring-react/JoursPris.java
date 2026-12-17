package defar.ilots.conges;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotCalcul;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * Attribut calculé conges:SoldeConge.joursPris — somme des jours ouvrés des demandes de congé annuel
 * (type ANNUEL) de l'agent, à l'état VALIDEE, dont la date de début tombe dans l'année du solde.
 * Une demande aux jours ouvrés vides compte pour zéro ; zéro s'il n'y a aucune demande.
 */
@Ilot("conges:entities.SoldeConge.attributes.joursPris")
public class JoursPris implements IlotCalcul {

    @Override
    public Object calculer(ContexteIlot contexte) {
        Map<String, Object> enregistrement = contexte.enregistrement();
        if (enregistrement == null) return BigDecimal.ZERO;
        Object agentId = identifiant(enregistrement.get("agent"));
        Integer annee = entier(enregistrement.get("annee"));
        // Sans agent ni année, aucune demande ne peut être rattachée au solde.
        if (agentId == null || annee == null) return BigDecimal.ZERO;

        // Dates AAAA-MM-JJ comparées comme textes : seule l'année de la date de début compte, si bien qu'une
        // demande à cheval sur deux années est entièrement rattachée à l'année de son début.
        Object filtre = Map.of("and", List.of(
                Map.of("==", List.of(Map.of("var", "agent.id"), agentId)),
                Map.of("==", List.of(Map.of("var", "type"), "ANNUEL")),
                Map.of("==", List.of(Map.of("var", "statut"), "VALIDEE")),
                Map.of(">=", List.of(Map.of("var", "dateDebut"), String.format("%04d-01-01", annee))),
                Map.of("<=", List.of(Map.of("var", "dateDebut"), String.format("%04d-12-31", annee)))));

        BigDecimal total = BigDecimal.ZERO;
        for (Map<String, Object> demande : contexte.donnees().chercher("DemandeConge", filtre)) {
            // Jours ouvrés vides (dates manquantes ou incohérentes) : la demande compte pour zéro.
            BigDecimal jours = nombre(demande.get("joursOuvres"));
            if (jours != null) total = total.add(jours);
        }
        return total;
    }

    /** Valeur numérique en BigDecimal, ou null si ce n'est pas un nombre. */
    private static BigDecimal nombre(Object valeur) {
        if (valeur instanceof BigDecimal b) return b;
        if (valeur instanceof Number n) {
            try {
                return new BigDecimal(n.toString());
            } catch (NumberFormatException e) {
                return null; // NaN ou infini
            }
        }
        return null;
    }

    /** Année entière (nombre ou texte numérique), ou null si absente ou non entière. */
    private static Integer entier(Object valeur) {
        BigDecimal nombre = nombre(valeur);
        if (nombre == null && valeur instanceof String texte) {
            try {
                nombre = new BigDecimal(texte.trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        if (nombre == null) return null;
        try {
            return nombre.intValueExact();
        } catch (ArithmeticException e) {
            return null;
        }
    }

    /** Identifiant d'une relation, qu'elle soit fournie comme enregistrement ou comme simple identifiant. */
    private static Object identifiant(Object relation) {
        return relation instanceof Map<?, ?> m ? m.get("id") : relation;
    }
}
