package defar.socle.modele;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;

/**
 * Tableaux d'un écran que le serveur sait exporter (docs/conception-rapports.md, décision R1), dans un contenu au format
 * de wf (nœud = objet à une clé). Portage de {@code src/tableaux-exportes.js}.
 */
public final class Tableaux {

    private Tableaux() {
    }

    /** Appelle {@code visite(nom, corps)} pour chaque composant d'un contenu, dans l'ordre du document. */
    private static void parcourir(Object contenu, BiConsumer<String, Map<?, ?>> visite) {
        if (contenu instanceof List<?> liste) {
            liste.forEach(n -> parcourir(n, visite));
            return;
        }
        if (!(contenu instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return;
        }
        Map.Entry<?, ?> composant = objet.entrySet().iterator().next();
        if (!(composant.getValue() instanceof Map<?, ?> corps)) {
            parcourir(composant.getValue(), visite);
            return;
        }
        visite.accept(String.valueOf(composant.getKey()), corps);
        parcourir(corps.get("content"), visite);
        if (corps.get("slots") instanceof Map<?, ?> emplacements) {
            emplacements.values().forEach(c -> parcourir(c, visite));
        }
    }

    /** Synthèse (tableau agrégé), et non liste. */
    public static boolean estAgrege(Map<?, ?> corps) {
        return corps.containsKey("measure");
    }

    /** Tableaux exportables d'un contenu : listes liées ({@code bind}) et synthèses ({@code measure}), sans relation. */
    private static List<Map<?, ?>> exportables(Object contenu) {
        List<Map<?, ?>> trouves = new ArrayList<>();
        parcourir(contenu, (nom, corps) -> {
            if ((nom.equals("table") || nom.equals("wf-table")) && !corps.containsKey("relation") && (estAgrege(corps) || corps.get("bind") instanceof List<?>)) {
                trouves.add(corps);
            }
        });
        return trouves;
    }

    /** Tableau exporté : celui d'id donné, sinon la première liste, à défaut la première synthèse ; {@code null} s'il n'y en a pas. */
    public static Map<?, ?> aExporter(Object contenu, String id) {
        List<Map<?, ?>> tableaux = exportables(contenu);
        if (id != null) {
            return tableaux.stream().filter(t -> t.containsKey("id") && id.equals(String.valueOf(t.get("id")))).findFirst().orElse(null);
        }
        return tableaux.stream().filter(t -> !estAgrege(t)).findFirst().orElse(tableaux.isEmpty() ? null : tableaux.get(0));
    }

    /** Un contenu a-t-il un bouton d'export ({@code operation: "export"}) qui désigne son tableau par {@code target} ? */
    static boolean designeUnTableauAExporter(Object contenu) {
        boolean[] trouve = {false};
        parcourir(contenu, (nom, corps) -> trouve[0] |= "export".equals(corps.get("operation")) && corps.containsKey("target"));
        return trouve[0];
    }

    /** Un contenu calcule-t-il des délais, par un composant agrégé de source {@code steps} ? */
    static boolean calculeDesDelais(Object contenu) {
        boolean[] trouve = {false};
        parcourir(contenu, (nom, corps) -> trouve[0] |= SourceDesEtapes.NOM.equals(corps.get("source")) && estAgrege(corps));
        return trouve[0];
    }
}
