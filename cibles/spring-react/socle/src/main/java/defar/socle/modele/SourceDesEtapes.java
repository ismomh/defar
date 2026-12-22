package defar.socle.modele;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Délais par étape (docs/conception-rapports.md, décision R6 ; portage de {@code src/delais.js}) : un composant agrégé
 * de source {@code steps} compte les étapes décidées des circuits d'une entité au lieu de ses enregistrements. Chaque
 * rangée comptée porte les membres de l'enregistrement et ceux de l'étape, décrits ici. La personne qui a décidé n'en
 * est pas un : jamais de délai par personne.
 */
public final class SourceDesEtapes {

    public static final String NOM = "steps";
    public static final String CAPACITE = "stepDurations/1";

    /** Membres propres d'une étape décidée, dans l'ordre du contrat. */
    public static final Map<String, Membre> MEMBRES = membres();

    /** Libellés de {@code outcome}. */
    public static final String ACCORD = "Accord";
    public static final String REFUS = "Refus";

    private SourceDesEtapes() {
    }

    private static Map<String, Membre> membres() {
        Map<String, Membre> membres = new LinkedHashMap<>();
        ajouter(membres, "step", "Étape", TypeAttribut.TEXT, Map.of());
        ajouter(membres, "circuit", "Circuit", TypeAttribut.TEXT, Map.of());
        ajouter(membres, "outcome", "Décision", TypeAttribut.TEXT, Map.of());
        ajouter(membres, "round", "Tour", TypeAttribut.INTEGER, Map.of());
        ajouter(membres, "openedAt", "Attendue depuis", TypeAttribut.DATETIME, Map.of());
        ajouter(membres, "decidedAt", "Décidée le", TypeAttribut.DATETIME, Map.of());
        ajouter(membres, "duration", "Délai", TypeAttribut.DECIMAL, Map.of("scale", 2, "unit", "hours"));
        return Collections.unmodifiableMap(membres);
    }

    private static void ajouter(Map<String, Membre> membres, String nom, String libelle, TypeAttribut type, Map<String, Object> options) {
        membres.put(nom, new Membre(nom, type, null, null, false, libelle, false, true, false, null, null, null, null, false, null, false, false, options));
    }

    /** L'entité vue par la source : ses membres, puis ceux de l'étape. */
    public static Entite entite(Entite e) {
        Map<String, Membre> tous = new LinkedHashMap<>(e.membres());
        tous.putAll(MEMBRES);
        return new Entite(e.ref(), e.module(), e.nom(), e.singulier(), e.pluriel(), e.description(), e.affichage(), e.cle(), e.listeDeReference(),
                e.comportements(), tous, e.contraintes(), e.validations(), e.workflows());
    }

    /** Premier membre de l'entité qui porte le nom d'un membre propre des étapes, ou {@code null} : la source y serait ambiguë. */
    public static String membreAmbigu(Entite e) {
        return MEMBRES.keySet().stream().filter(nom -> e.membre(nom) != null).findFirst().orElse(null);
    }
}
