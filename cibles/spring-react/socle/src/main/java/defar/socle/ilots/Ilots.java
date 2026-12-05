package defar.socle.ilots;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** Registre des parties à implémenter présentes dans l'application : référence de l'élément → implémentation. */
public final class Ilots {

    private final Map<String, Object> parElement = new HashMap<>();

    /** Registre des objets donnés, chacun d'une classe annotée {@link Ilot}. */
    public Ilots(Collection<?> implementations) {
        for (Object implementation : implementations) {
            Ilot ilot = implementation.getClass().getAnnotation(Ilot.class);
            if (ilot == null) {
                throw new IllegalArgumentException(implementation.getClass().getName() + " : l'annotation @Ilot manque");
            }
            Object deja = parElement.put(ilot.value(), implementation);
            if (deja != null) {
                throw new IllegalArgumentException("la partie « " + ilot.value() + " » a deux implémentations : "
                        + deja.getClass().getName() + " et " + implementation.getClass().getName());
            }
        }
    }

    /** Implémentation d'un élément, ou {@code null}. */
    public Object de(String element) {
        return parElement.get(element);
    }

    public Set<String> elements() {
        return Set.copyOf(parElement.keySet());
    }
}
