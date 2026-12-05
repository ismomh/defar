package defar.socle.modele;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;
import java.util.function.Function;

/**
 * Lecture typée d'un objet JSON du modèle résolu : chaque accès contrôle la forme de la valeur et, si
 * elle n'est pas celle attendue, dit où (« entities.reservations:Salle.members.nom.type »).
 */
final class Lecture {

    private final Map<String, Object> objet;
    private final String chemin;

    Lecture(Map<String, Object> objet, String chemin) {
        this.objet = objet;
        this.chemin = chemin;
    }

    String chemin() {
        return chemin;
    }

    Map<String, Object> brut() {
        return objet;
    }

    boolean a(String cle) {
        return objet.containsKey(cle);
    }

    Object valeur(String cle) {
        return objet.get(cle);
    }

    ErreurModele erreur(String cle, String attendu) {
        return new ErreurModele("modèle résolu : « " + (chemin.isEmpty() ? cle : chemin + "." + cle) + " » : " + attendu);
    }

    private <T> T typee(String cle, Class<T> type, String attendu, boolean exigee) {
        Object valeur = objet.get(cle);
        if (valeur == null && !exigee) {
            return null;
        }
        if (!type.isInstance(valeur)) {
            throw erreur(cle, attendu + (valeur == null ? " exigé" : " attendu"));
        }
        return type.cast(valeur);
    }

    String texte(String cle) {
        return typee(cle, String.class, "texte", true);
    }

    String texteOuNull(String cle) {
        return typee(cle, String.class, "texte", false);
    }

    boolean booleen(String cle) {
        Boolean valeur = typee(cle, Boolean.class, "booléen", false);
        return valeur != null && valeur;
    }

    @SuppressWarnings("unchecked")
    Lecture objet(String cle) {
        return new Lecture(typee(cle, Map.class, "objet", true), sousChemin(cle));
    }

    Lecture objetOuNull(String cle) {
        return objet.get(cle) == null ? null : objet(cle);
    }

    /** Objet tel qu'il est écrit (vide s'il est absent). */
    @SuppressWarnings("unchecked")
    Map<String, Object> objetBrut(String cle) {
        Map<String, Object> valeur = typee(cle, Map.class, "objet", false);
        return valeur == null ? Map.of() : valeur;
    }

    /** Liste de textes (vide si elle est absente). */
    List<String> textes(String cle) {
        return liste(cle, String.class, "texte");
    }

    /** Liste d'objets tels qu'ils sont écrits (vide si elle est absente). */
    @SuppressWarnings({"unchecked", "rawtypes"})
    List<Map<String, Object>> objetsBruts(String cle) {
        return (List) liste(cle, Map.class, "objet");
    }

    private <T> List<T> liste(String cle, Class<T> type, String attendu) {
        List<?> valeurs = typee(cle, List.class, "liste", false);
        if (valeurs == null) {
            return List.of();
        }
        List<T> elements = new ArrayList<>(valeurs.size());
        for (Object valeur : valeurs) {
            if (!type.isInstance(valeur)) {
                throw erreur(cle, "liste dont chaque élément est un " + attendu);
            }
            elements.add(type.cast(valeur));
        }
        return Collections.unmodifiableList(elements);
    }

    /** Table d'objets tels qu'ils sont écrits (vide si elle est absente). */
    Map<String, Map<String, Object>> tableBrute(String cle) {
        return table(cle, (nom, element) -> element.brut());
    }

    /** Table nom → élément construit depuis l'objet de ce nom (vide si elle est absente), dans l'ordre du modèle. */
    @SuppressWarnings("unchecked")
    <T> Map<String, T> table(String cle, BiFunction<String, Lecture, T> construire) {
        Map<String, Object> valeurs = typee(cle, Map.class, "objet", false);
        if (valeurs == null) {
            return Map.of();
        }
        Map<String, T> table = new LinkedHashMap<>();
        Lecture conteneur = new Lecture(valeurs, sousChemin(cle));
        for (String nom : valeurs.keySet()) {
            table.put(nom, construire.apply(nom, conteneur.objet(nom)));
        }
        return Collections.unmodifiableMap(table);
    }

    /** Liste d'éléments construits depuis les objets de la liste (vide si elle est absente). */
    <T> List<T> elements(String cle, Function<Lecture, T> construire) {
        List<Map<String, Object>> objets = objetsBruts(cle);
        List<T> elements = new ArrayList<>(objets.size());
        for (int i = 0; i < objets.size(); i++) {
            elements.add(construire.apply(new Lecture(objets.get(i), sousChemin(cle) + "." + i)));
        }
        return Collections.unmodifiableList(elements);
    }

    private String sousChemin(String cle) {
        return chemin.isEmpty() ? cle : chemin + "." + cle;
    }
}
