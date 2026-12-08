package defar.socle.processus;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import defar.socle.modele.Modele;

/**
 * Configuration des services sortants (docs/conception-primitives.md, section 8.7) : variables
 * {@code DEFAR_SERVICE__<MODULE>__<SERVICE>__<CLÉ>}, lues par le mécanisme de configuration de Spring (toutes
 * sources : environnement, propriétés système, {@code application.properties}…).
 * <ul>
 * <li>à l'essai, l'application refuse de démarrer si la configuration donne l'adresse d'un service du modèle
 * ({@code …__URL} non vide), en nommant la variable : aucun appel ne doit pouvoir sortir ;</li>
 * <li>en production, elle refuse de démarrer si une valeur obligatoire manque, en la nommant.</li>
 * </ul>
 */
public final class ConfigurationDesServices {

    /** Variable de configuration d'un service : nom complet, usage, obligatoire en production. */
    public record Variable(String nom, String pour, boolean obligatoire) {
    }

    /** Témoin d'une configuration contrôlée au démarrage. */
    public record Verifiee(int services) {
    }

    private ConfigurationDesServices() {
    }

    /** Variables d'un service résolu (même liste que {@code variablesDuService} de {@code src/fabrication/bon-primitives.js}). */
    public static List<Variable> variables(Map<String, Object> service) {
        String prefixe = String.valueOf(service.get("config"));
        List<Variable> liste = new ArrayList<>();
        liste.add(new Variable(prefixe + "__URL", "adresse de base", true));
        Map<String, Object> auth = Workflows.objet(service.get("auth"));
        switch (String.valueOf(auth.getOrDefault("kind", "none"))) {
            case "bearer" -> liste.add(new Variable(prefixe + "__JETON", "jeton (bearer)", true));
            case "basic" -> {
                liste.add(new Variable(prefixe + "__UTILISATEUR", "utilisateur (basic)", true));
                liste.add(new Variable(prefixe + "__MOT_DE_PASSE", "mot de passe (basic)", true));
            }
            case "apiKey" -> liste.add(new Variable(prefixe + "__CLE", "clé d'API, en-tête " + auth.getOrDefault("header", "?"), true));
            case "oauth2ClientCredentials" -> {
                liste.add(new Variable(prefixe + "__CLIENT_ID", "identifiant du client (OAuth 2)", true));
                liste.add(new Variable(prefixe + "__CLIENT_SECRET", "secret du client (OAuth 2)", true));
                liste.add(new Variable(prefixe + "__JETON_URL", "point de jeton", !(auth.get("tokenUrl") instanceof String)));
                liste.add(new Variable(prefixe + "__PORTEE", "portée demandée", false));
                liste.add(new Variable(prefixe + "__METHODE", "authentification du client (client_secret_basic par défaut)", false));
            }
            default -> {
            }
        }
        liste.add(new Variable(prefixe + "__HTTP_ADMIS", "« oui » pour admettre http en production", false));
        return liste;
    }

    /**
     * Contrôle au démarrage ; lève {@link IllegalStateException} en nommant la variable fautive.
     *
     * @param configuration lecture d'une valeur de configuration ({@code null} si absente)
     * @param essai         mode essai
     */
    public static Verifiee verifier(Modele modele, Function<String, String> configuration, boolean essai) {
        List<String> fautes = new ArrayList<>();
        for (Map<String, Object> service : modele.services().values()) {
            for (Variable v : variables(service)) {
                String valeur = configuration.apply(v.nom());
                boolean donnee = valeur != null && !valeur.isEmpty();
                if (essai && v.nom().endsWith("__URL") && donnee) {
                    fautes.add(v.nom() + " donne l'adresse du service « " + service.get("id") + " » : à l'essai, aucun appel ne sort, retirez-la");
                } else if (!essai && v.obligatoire() && !donnee) {
                    fautes.add(v.nom() + " manque (" + v.pour() + " du service « " + service.get("id") + " »)");
                }
            }
        }
        if (!fautes.isEmpty()) {
            throw new IllegalStateException("configuration des services : " + String.join(" ; ", fautes));
        }
        return new Verifiee(modele.services().size());
    }
}
