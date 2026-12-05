package defar.socle.moteur;

import java.util.AbstractMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

/**
 * Vue d'un enregistrement pour les expressions et les parties à implémenter : attributs, attributs
 * calculés et relations, lus à la demande (une fois) et sans filtre de droits. C'est une table en
 * lecture seule ; deux vues ne sont égales que si elles sont la même, pour que les comparer ne lise rien.
 */
public final class Vue extends AbstractMap<String, Object> {

    private final String entite;
    private final Map<String, Supplier<Object>> calculs = new LinkedHashMap<>();
    private final Map<String, Object> valeurs = new HashMap<>();

    Vue(String entite) {
        this.entite = entite;
    }

    /** Référence de l'entité de l'enregistrement. */
    public String entite() {
        return entite;
    }

    void fixer(String nom, Object valeur) {
        calculs.put(nom, null);
        valeurs.put(nom, valeur);
    }

    void paresseux(String nom, Supplier<Object> calcul) {
        calculs.put(nom, calcul);
    }

    @Override
    public Object get(Object nom) {
        if (!valeurs.containsKey(nom)) {
            Supplier<Object> calcul = calculs.get(nom);
            if (calcul == null) {
                return null;
            }
            valeurs.put((String) nom, calcul.get());
        }
        return valeurs.get(nom);
    }

    @Override
    public boolean containsKey(Object nom) {
        return calculs.containsKey(nom);
    }

    @Override
    public Set<String> keySet() {
        return calculs.keySet();
    }

    @Override
    public int size() {
        return calculs.size();
    }

    @Override
    public Set<Entry<String, Object>> entrySet() {
        Set<Entry<String, Object>> entrees = new LinkedHashSet<>();
        for (String nom : calculs.keySet()) {
            entrees.add(new SimpleImmutableEntry<>(nom, get(nom)));
        }
        return entrees;
    }

    @Override
    public boolean equals(Object autre) {
        return this == autre;
    }

    @Override
    public int hashCode() {
        return System.identityHashCode(this);
    }

    @Override
    public String toString() {
        return "Vue(" + entite + " " + valeurs.get("id") + ")";
    }
}
