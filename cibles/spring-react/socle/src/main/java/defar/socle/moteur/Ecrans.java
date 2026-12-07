package defar.socle.moteur;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Contenu des écrans (nœud = objet à une clé, au format de wf) : composants servis à l'utilisateur et
 * étapes d'un assistant (portage de {@code filtrerContenu} de {@code meta.js} et de
 * {@code etapesDeLAssistant} de {@code moteur.js}).
 */
public final class Ecrans {

    private Ecrans() {
    }

    /**
     * Contenu d'un écran sans les composants réservés à des rôles que l'utilisateur n'a pas, ni les
     * composants agrégés qu'il ne pourrait pas calculer, ni les calendriers qu'il ne pourrait pas remplir
     * (docs/contrat-api.md, « Métadonnées » et « Calendrier »).
     *
     * @param agregeable composant à {@code measure} : est-il calculable ?
     * @param placable   composant {@code calendar} : est-il servi ?
     */
    public static Object filtrer(Object contenu, Set<String> roles, Predicate<Map<?, ?>> agregeable, Predicate<Map<?, ?>> placable) {
        if (contenu instanceof List<?> liste) {
            List<Object> gardes = new ArrayList<>();
            for (Object noeud : liste) {
                Object filtre = filtrerNoeud(noeud, roles, agregeable, placable);
                if (filtre != null) {
                    gardes.add(filtre);
                }
            }
            return gardes;
        }
        return filtrerNoeud(contenu, roles, agregeable, placable);
    }

    /** Contenu d'un écran sans les composants réservés à des rôles que l'utilisateur n'a pas. */
    public static Object filtrerParRoles(Object contenu, Set<String> roles) {
        return filtrer(contenu, roles, corps -> true, corps -> true);
    }

    private static Object filtrerNoeud(Object noeud, Set<String> roles, Predicate<Map<?, ?>> agregeable, Predicate<Map<?, ?>> placable) {
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return noeud;
        }
        Map.Entry<?, ?> composant = objet.entrySet().iterator().next();
        Object corps = composant.getValue();
        Map<String, Object> sortie = new LinkedHashMap<>();
        if (corps instanceof List<?> liste) {
            sortie.put((String) composant.getKey(), filtrer(liste, roles, agregeable, placable));
            return sortie;
        }
        if (!(corps instanceof Map<?, ?> attributs)) {
            return noeud;
        }
        if (attributs.get("roles") instanceof List<?> reserves && reserves.stream().noneMatch(roles::contains)) {
            return null;
        }
        if (attributs.containsKey("measure") && !agregeable.test(attributs)) {
            return null;
        }
        String nom = String.valueOf(composant.getKey());
        if ((nom.equals("calendar") || nom.equals("wf-calendar")) && !placable.test(attributs)) {
            return null;
        }
        Map<String, Object> copie = new LinkedHashMap<>();
        attributs.forEach((cle, valeur) -> copie.put((String) cle, valeur));
        if (copie.containsKey("content")) {
            copie.put("content", filtrer(copie.get("content"), roles, agregeable, placable));
        }
        if (copie.get("slots") instanceof Map<?, ?> emplacements) {
            Map<String, Object> filtres = new LinkedHashMap<>();
            emplacements.forEach((cle, contenu) -> filtres.put((String) cle, filtrer(contenu, roles, agregeable, placable)));
            copie.put("slots", filtres);
        }
        sortie.put(nom, copie);
        return sortie;
    }

    /**
     * Membres liés par chaque étape d'un assistant, dans l'ordre des étapes (étapes masquées comprises) :
     * le premier segment de chaque {@code bind} (chaîne ou liste) d'un composant de l'étape, et la
     * {@code relation} de chaque tableau (dont les {@code bind} désignent alors les membres des lignes). Un
     * composant d'une autre entité ({@code entity}) ne lie rien.
     *
     * @param contenu celui de l'écran tel que servi à l'utilisateur
     */
    public static List<Set<String>> etapesDeLAssistant(Object contenu) {
        List<Set<String>> etapes = new ArrayList<>();
        chercher(contenu, etapes);
        return etapes;
    }

    private static void chercher(Object noeud, List<Set<String>> etapes) {
        if (noeud instanceof List<?> liste) {
            liste.forEach(n -> chercher(n, etapes));
            return;
        }
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return;
        }
        Map.Entry<?, ?> composant = objet.entrySet().iterator().next();
        String nom = String.valueOf(composant.getKey());
        if (!(composant.getValue() instanceof Map<?, ?> corps)) {
            chercher(composant.getValue(), etapes);
            return;
        }
        if (nom.equals("wizard") || nom.equals("wf-wizard")) {
            Object enfants = corps.get("content");
            for (Object enfant : enfants instanceof List<?> liste ? liste : enfants == null ? List.of() : List.of(enfants)) {
                if (!(enfant instanceof Map<?, ?> e) || e.isEmpty()) {
                    continue;
                }
                Map.Entry<?, ?> etape = e.entrySet().iterator().next();
                String cle = String.valueOf(etape.getKey());
                if (!cle.equals("step") && !cle.equals("wf-step")) {
                    continue;
                }
                Set<String> membres = new LinkedHashSet<>();
                lier(etape.getValue() instanceof Map<?, ?> corpsEtape ? corpsEtape.get("content") : null, membres);
                etapes.add(membres);
            }
            return;
        }
        chercher(corps.get("content"), etapes);
        if (corps.get("slots") instanceof Map<?, ?> emplacements) {
            emplacements.values().forEach(c -> chercher(c, etapes));
        }
    }

    private static void lier(Object noeud, Set<String> membres) {
        if (noeud instanceof List<?> liste) {
            liste.forEach(n -> lier(n, membres));
            return;
        }
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return;
        }
        Object valeur = objet.values().iterator().next();
        if (!(valeur instanceof Map<?, ?> corps)) {
            lier(valeur, membres);
            return;
        }
        if (corps.get("relation") instanceof String relation) {
            membres.add(relation.split("\\.", -1)[0]);
        } else if (!corps.containsKey("entity")) {
            Object bind = corps.get("bind");
            for (Object b : bind instanceof List<?> liste ? liste : bind == null ? List.of() : List.of(bind)) {
                if (b instanceof String chemin) {
                    membres.add(chemin.split("\\.", -1)[0]);
                }
            }
        }
        lier(corps.get("content"), membres);
        if (corps.get("slots") instanceof Map<?, ?> emplacements) {
            emplacements.values().forEach(c -> lier(c, membres));
        }
    }
}
