package defar.socle.api;

/**
 * Réponse de l'API, sans rien savoir de HTTP.
 *
 * @param statut  statut HTTP
 * @param corps   corps JSON, ou {@code null} s'il n'y en a pas
 * @param type    type du contenu
 * @param fichier contenu d'un fichier téléchargé, ou {@code null}
 * @param nom     nom du fichier téléchargé, ou {@code null}
 * @param cache   en-tête {@code Cache-Control} de la réponse, ou {@code null} pour aucun
 */
public record Reponse(int statut, Object corps, String type, byte[] fichier, String nom, String cache) {

    public Reponse(int statut, Object corps, String type, byte[] fichier, String nom) {
        this(statut, corps, type, fichier, nom, null);
    }

    public static final String JSON = "application/json";
    public static final String PROBLEME = "application/problem+json";

    static Reponse ok(Object corps) {
        return new Reponse(200, corps, JSON, null, null);
    }

    static Reponse de(int statut, Object corps) {
        return new Reponse(statut, corps, JSON, null, null);
    }

    static Reponse sansCorps() {
        return new Reponse(204, null, JSON, null, null);
    }
}
