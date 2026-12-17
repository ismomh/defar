package defar.ilots.achats;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotFiltre;

/**
 * Filtre du rôle achats:responsable sur DemandeAchat — « Les demandes des agents de la structure dont
 * l'utilisateur est responsable, et de toutes les structures qui en dépendent, à tous les niveaux. Rien
 * s'il n'est responsable d'aucune structure. »
 *
 * <p>Rend l'expression du filtre, ou {@code false} (rien n'est visible).
 */
@Ilot("achats:roles.responsable.DemandeAchat")
public class DemandesDuPerimetre implements IlotFiltre {

    @Override
    public Object filtrer(ContexteIlot contexte) {
        if (contexte.utilisateur() == null) {
            return false;
        }
        Object utilisateur = contexte.utilisateur().get("id");
        List<Map<String, Object>> structures = contexte.donnees().chercher("rh-socle:Structure", null);
        Set<Object> perimetre = new LinkedHashSet<>();
        for (Map<String, Object> structure : structures) {
            if (Objects.equals(idDe(structure.get("responsable")), utilisateur)) {
                perimetre.add(structure.get("id"));
            }
        }
        if (perimetre.isEmpty()) {
            return false;
        }
        // Descente dans l'organigramme, jusqu'à ne plus rien ajouter.
        for (boolean ajoute = true; ajoute;) {
            ajoute = false;
            for (Map<String, Object> structure : structures) {
                Object parent = idDe(structure.get("parent"));
                if (parent != null && perimetre.contains(parent) && perimetre.add(structure.get("id"))) {
                    ajoute = true;
                }
            }
        }
        List<Object> codes = structures.stream().filter(s -> perimetre.contains(s.get("id"))).map(s -> s.get("code")).toList();
        return Map.of("in", List.of(Map.of("var", "demandeur.structure.code"), codes));
    }

    private static Object idDe(Object relation) {
        return relation instanceof Map<?, ?> cible ? cible.get("id") : null;
    }
}
