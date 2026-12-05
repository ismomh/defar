package defar.socle.modele;

import java.util.Map;

/**
 * Partie « à implémenter » : ce que le modèle décrit sans pouvoir l'exprimer, et qu'une classe de
 * l'application implémente derrière une interface du socle.
 *
 * @param element     référence de l'élément (« reservations:rules.pasDeChevauchement »)
 * @param module      module qui la déclare
 * @param sorte       {@code rule}, {@code computed}, {@code roleFilter}, {@code reaction} ou {@code api}
 * @param usage       ce qu'elle rend
 * @param entite      entité concernée, ou {@code null}
 * @param evenement   événement auquel elle réagit, ou {@code null}
 * @param description ce qu'elle doit faire, en langage naturel
 * @param definition  la partie telle qu'elle est écrite dans le modèle résolu (paramètres, entrées, sorties…)
 */
public record PartieAImplementer(String element, String module, String sorte, Usage usage, String entite,
        String evenement, String description, Map<String, Object> definition) {
}
