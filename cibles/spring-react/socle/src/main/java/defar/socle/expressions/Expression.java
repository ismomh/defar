package defar.socle.expressions;

/**
 * Expression du modèle : un arbre JSON Logic (valeurs de {@link defar.socle.json.Json}). Le type
 * distingue une expression d'une donnée, et une expression absente ({@code null}) de l'expression
 * {@code null}, qui est une expression comme une autre.
 *
 * @param arbre l'expression telle qu'elle est écrite dans le modèle
 */
public record Expression(Object arbre) {

    public static Expression de(Object arbre) {
        return new Expression(arbre);
    }
}
