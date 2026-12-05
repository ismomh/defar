package defar.socle.modele;

import java.util.List;
import java.util.Map;

/**
 * API déclarée par une fonctionnalité (rubrique {@code api} de {@code feature.json}), telle que le
 * modèle résolu l'écrit : {@code id}, {@code operation}, {@code entity}, {@code fields}, {@code visibility}…
 *
 * @param fonctionnalite fonctionnalité qui la déclare (ses rôles y donnent accès)
 * @param definition     la déclaration
 */
public record ApiDeclaree(String fonctionnalite, Map<String, Object> definition) {

    /** API d'une référence (« achats:solder-demande »), ou {@code null}. */
    @SuppressWarnings("unchecked")
    public static ApiDeclaree trouver(Modele modele, String ref) {
        for (Map.Entry<String, Map<String, Object>> fonctionnalite : modele.fonctionnalites().entrySet()) {
            for (Object api : fonctionnalite.getValue().get("api") instanceof List<?> declarees ? declarees : List.of()) {
                if (api instanceof Map<?, ?> definition && ref.equals(definition.get("id"))) {
                    return new ApiDeclaree(fonctionnalite.getKey(), (Map<String, Object>) definition);
                }
            }
        }
        return null;
    }

    public String operation() {
        return (String) definition.get("operation");
    }

    /** Champs auxquels l'API se limite, ou {@code null} : tous. */
    public List<?> champs() {
        return definition.get("fields") instanceof List<?> champs ? champs : null;
    }

    /** Partie à implémenter d'une API d'opération {@code custom} (« achats:api.solder-demande »). */
    public String element() {
        return ((String) definition.get("id")).replaceFirst(":", ":api.");
    }
}
