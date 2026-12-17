package defar.socle.donnees;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import defar.socle.donnees.Jointures.Etape;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;

/**
 * Texte d'un attribut (enregistré ou calculé) écrit en SQL, pour la recherche simple d'une liste : la
 * valeur que lit le moteur de référence ({@code String(valeur ?? '')} dans {@code lister}), calculée par la
 * base au lieu de l'évaluateur. Seul un sous-ensemble se traduit, celui dont le texte est certain :
 *
 * <ul>
 * <li>{@code cat} de textes, de nombres et de booléens écrits dans l'expression, et de variables ;</li>
 * <li>une variable : chemin de relations vers un enregistrement (jointures externes, sans filtre de droits,
 * comme une vue) jusqu'à un attribut enregistré de texte (texte, adresse, téléphone, lien, énumération),
 * entier, booléen ou date, ou jusqu'à un autre attribut calculé traduisible ; un décimal seulement dans un
 * {@code cat} (écriture sans exposant ni zéro superflu, comme {@code Nombres.ecrire}).</li>
 * </ul>
 *
 * <p>Écritures : une valeur vide vaut {@code ''} dans un {@code cat} ; un entier {@code CAST(… AS text)} ; un
 * décimal {@code CAST(trim_scale(…) AS text)} ; un booléen {@code 'true'} ou {@code 'false'} ; une date
 * {@code to_char(…, 'YYYY-MM-DD')} (indépendant du réglage {@code DateStyle} de la session). Tout le reste
 * (opérateur, date-heure, heure, relation, fichier, décimal hors d'un {@code cat}, calcul à implémenter,
 * variable avec valeur par défaut) n'est pas traduit : {@link #traduire} rend {@code null} et la recherche
 * se fait en mémoire.
 */
public final class TexteCalcule {

    /** Garde contre des attributs calculés qui se citent en rond. */
    private static final int PROFONDEUR_MAXIMALE = 16;

    /** Le calcul ne se traduit pas : la recherche le fera en mémoire. */
    private static final class NonTraduisible extends RuntimeException {
        private static final long serialVersionUID = 1L;

        NonTraduisible() {
            super(null, null, false, false);
        }
    }

    private final Modele modele;
    private final Jointures jointures;

    private TexteCalcule(Modele modele, Jointures jointures) {
        this.modele = modele;
        this.jointures = jointures;
    }

    /**
     * Texte, en SQL, de la valeur au bout d'un chemin qui s'arrête sur un attribut, enregistré ou calculé
     * (« intitule », « agent.nomComplet », « solde.intitule ») ; {@code null} si elle ne se traduit pas. Les
     * jointures nécessaires sont ajoutées à la requête.
     */
    public static Fragment traduire(Modele modele, Jointures jointures, String chemin) {
        try {
            return new TexteCalcule(modele, jointures).variable(jointures.racine(), chemin, false, 0);
        } catch (NonTraduisible e) {
            return null;
        }
    }

    /**
     * Texte d'une expression : celui que lui donne {@code cat} ({@code dansCat}), ou {@code String(…)} pour la
     * valeur de l'attribut lui-même.
     */
    private Fragment expression(Etape etape, Object arbre, boolean dansCat, int profondeur) {
        if (arbre == null) {
            return constante("");
        }
        if (arbre instanceof String texte) {
            return constante(texte);
        }
        if (arbre instanceof Boolean booleen) {
            return constante(booleen.toString());
        }
        if (arbre instanceof BigDecimal || arbre instanceof Number) {
            if (!dansCat) {
                throw new NonTraduisible(); // String(nombre) peut prendre un exposant : laissé à la mémoire
            }
            return constante(Nombres.ecrire(Nombres.decimal(arbre)));
        }
        if (!(arbre instanceof Map<?, ?> operation) || operation.size() != 1) {
            throw new NonTraduisible();
        }
        Map.Entry<?, ?> entree = operation.entrySet().iterator().next();
        Object arguments = entree.getValue();
        switch (String.valueOf(entree.getKey())) {
            case "cat" -> {
                List<?> morceaux = arguments instanceof List<?> liste ? liste : Collections.singletonList(arguments);
                if (morceaux.isEmpty()) {
                    return constante("");
                }
                List<Object> assemble = new ArrayList<>();
                assemble.add("(");
                for (int i = 0; i < morceaux.size(); i++) {
                    if (i > 0) {
                        assemble.add(" || ");
                    }
                    assemble.add("COALESCE(");
                    assemble.add(expression(etape, morceaux.get(i), true, profondeur));
                    assemble.add(", '')");
                }
                assemble.add(")");
                return Fragment.assembler(assemble.toArray());
            }
            case "var" -> {
                Object nom = arguments instanceof List<?> liste && liste.size() == 1 ? liste.get(0) : arguments;
                if (!(nom instanceof String chemin) || chemin.isEmpty()) {
                    throw new NonTraduisible();
                }
                return variable(etape, chemin, dansCat, profondeur);
            }
            default -> throw new NonTraduisible();
        }
    }

    /** Texte de la valeur au bout d'un chemin, depuis une table de la requête. */
    private Fragment variable(Etape depart, String chemin, boolean dansCat, int profondeur) {
        if (profondeur > PROFONDEUR_MAXIMALE) {
            throw new NonTraduisible();
        }
        String[] segments = chemin.split("\\.", -1);
        Etape etape = depart;
        for (int i = 0; i < segments.length; i++) {
            Entite entite = etape.entite();
            Membre membre = entite.membre(segments[i]);
            boolean dernier = i == segments.length - 1;
            if (membre == null) {
                throw new NonTraduisible();
            }
            if (!dernier) {
                if (!membre.estRelation() || !membre.versUn()) {
                    throw new NonTraduisible();
                }
                etape = jointures.suivre(etape, membre);
                continue;
            }
            if (!membre.estAttribut()) {
                throw new NonTraduisible(); // un enregistrement, ou une liste d'enregistrements
            }
            if (membre.estCalcule()) {
                if (membre.calcul().aImplementer() || membre.calcul().expr() == null) {
                    throw new NonTraduisible();
                }
                return expression(etape, membre.calcul().expr().arbre(), dansCat, profondeur + 1);
            }
            return enregistre(etape.colonne(Nommage.colonne(membre)), TypeSql.de(membre), dansCat);
        }
        throw new NonTraduisible();
    }

    /** Texte d'une colonne, comme l'écrit la référence pour la valeur lue. */
    private static Fragment enregistre(String colonne, TypeSql type, boolean dansCat) {
        return switch (type) {
            case TEXTE -> Fragment.de(colonne);
            case ENTIER -> Fragment.de("CAST(" + colonne + " AS text)");
            case DECIMAL -> {
                if (!dansCat) {
                    throw new NonTraduisible();
                }
                yield Fragment.de("CAST(trim_scale(" + colonne + ") AS text)");
            }
            case BOOLEEN -> Fragment.de("(CASE WHEN " + colonne + " THEN 'true' WHEN NOT " + colonne + " THEN 'false' END)");
            case DATE -> Fragment.de("to_char(" + colonne + ", 'YYYY-MM-DD')");
            case INSTANT, HEURE, REFERENCE -> throw new NonTraduisible();
        };
    }

    /**
     * Condition « le texte {@code botte} contient {@code aiguille} sans tenir compte de la casse », comme
     * {@code botte.toLowerCase().includes(aiguille.toLowerCase())} en JavaScript : minuscules d'Unicode
     * complètes (collation ICU racine {@link Nommage#COLLATION_MINUSCULES}, indépendante de la locale de la
     * base), puis recherche exacte des points de code ({@code strpos}, sans joker). Ni les accents ni la
     * forme de normalisation (NFC, NFD) ne sont effacés : « e » ne trouve pas « é », comme dans la référence.
     * La condition est vide (pas vraie) quand l'un des deux textes l'est.
     */
    public static Fragment contient(Fragment botte, Fragment aiguille) {
        String collation = " COLLATE pg_catalog." + Nommage.citer(Nommage.COLLATION_MINUSCULES) + ")";
        return Fragment.assembler("(strpos(lower((", botte, ")" + collation + ", lower((", aiguille, ")" + collation + ") > 0)");
    }

    /**
     * Le texte contient-il le caractère NUL (U+0000) ? PostgreSQL le refuse dans un texte : il ne peut donc ni
     * être enregistré ni être lié en paramètre, et la condition qui le cherche se décide sans la base.
     */
    public static boolean avecNul(String texte) {
        return texte != null && texte.indexOf('\u0000') >= 0;
    }

    private static Fragment constante(String texte) {
        if (avecNul(texte)) {
            throw new NonTraduisible();
        }
        return Fragment.de("CAST(? AS text)").avec(texte);
    }
}
