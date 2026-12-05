package defar.socle.donnees;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Morceau de requête SQL et ses paramètres liés, dans l'ordre des « ? » du texte. Aucune valeur n'est
 * jamais écrite dans le texte.
 *
 * <p>Un fragment qui sert de condition est vrai ({@code TRUE}) exactement quand la condition est
 * vraie ; quand elle ne l'est pas il peut valoir {@code FALSE} ou {@code NULL}. Les conditions se
 * combinent donc par {@link #et} et {@link #ou}, et se nient par {@link #non()} ({@code IS NOT TRUE}),
 * jamais par un {@code NOT} écrit à la main : la logique à trois valeurs de SQL ferait perdre les
 * enregistrements dont une valeur est vide.
 *
 * @param sql        texte SQL
 * @param parametres valeurs des « ? » (certaines peuvent être {@code null})
 */
public record Fragment(String sql, List<Object> parametres) {

    public static final Fragment VRAI = new Fragment("TRUE", List.of());
    public static final Fragment FAUX = new Fragment("FALSE", List.of());

    public Fragment {
        parametres = Collections.unmodifiableList(new ArrayList<>(parametres));
    }

    /** Fragment sans paramètre. */
    public static Fragment de(String sql) {
        return new Fragment(sql, List.of());
    }

    public static Fragment de(boolean condition) {
        return condition ? VRAI : FAUX;
    }

    /** Assemble des morceaux (textes ou fragments), dans l'ordre. */
    public static Fragment assembler(Object... morceaux) {
        StringBuilder sql = new StringBuilder();
        List<Object> parametres = new ArrayList<>();
        for (Object morceau : morceaux) {
            if (morceau instanceof Fragment fragment) {
                sql.append(fragment.sql());
                parametres.addAll(fragment.parametres());
            } else {
                sql.append(morceau);
            }
        }
        return new Fragment(sql.toString(), parametres);
    }

    /** Conjonction de conditions ; vraie s'il n'y en a aucune. */
    public static Fragment et(List<Fragment> conditions) {
        return combiner(conditions, " AND ", VRAI);
    }

    /** Disjonction de conditions ; fausse s'il n'y en a aucune. */
    public static Fragment ou(List<Fragment> conditions) {
        return combiner(conditions, " OR ", FAUX);
    }

    private static Fragment combiner(List<Fragment> conditions, String liaison, Fragment neutre) {
        if (conditions.isEmpty()) {
            return neutre;
        }
        if (conditions.size() == 1) {
            return conditions.get(0);
        }
        return new Fragment(conditions.stream().map(Fragment::sql).collect(Collectors.joining(liaison, "(", ")")),
                conditions.stream().flatMap(condition -> condition.parametres().stream()).toList());
    }

    /** Le même fragment, avec un paramètre de plus (celui de son dernier « ? »). */
    public Fragment avec(Object parametre) {
        List<Object> tous = new ArrayList<>(parametres);
        tous.add(parametre);
        return new Fragment(sql, tous);
    }

    /** Négation d'une condition : vraie quand la condition ne l'est pas, valeur vide comprise. */
    public Fragment non() {
        return new Fragment("(" + sql + " IS NOT TRUE)", parametres);
    }
}
