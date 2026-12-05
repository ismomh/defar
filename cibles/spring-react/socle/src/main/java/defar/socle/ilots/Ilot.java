package defar.socle.ilots;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import org.springframework.core.annotation.AliasFor;
import org.springframework.stereotype.Component;

/**
 * Désigne la classe qui implémente une partie « à implémenter » du modèle. La classe implémente
 * l'interface de l'usage de la partie ({@link IlotValidation}, {@link IlotCondition}, {@link IlotCalcul},
 * {@link IlotFiltre}, {@link IlotApprobateur}, {@link IlotReaction}, {@link IlotApi}) ; elle est rangée dans un sous-paquetage de {@code defar.ilots}, où le socle la
 * trouve au démarrage. La référence de l'élément sert aussi de nom au composant Spring.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Component
public @interface Ilot {

    /** Référence de l'élément implémenté, telle que le modèle résolu l'écrit (« reservations:rules.pasDeChevauchement »). */
    @AliasFor(annotation = Component.class)
    String value();
}
