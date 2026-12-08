package defar.socle.moteur;

import java.math.BigDecimal;
import java.util.regex.Pattern;

import defar.socle.expressions.Valeurs;
import defar.socle.json.Blancs;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.TypeAttribut;

/**
 * Clés métier (docs/metamodele.md, « Clé métier ») : forme canonique de comparaison, portage de
 * {@code src/cles.js}. Elle sert partout où une clé est comparée ou dérive un identifiant (chargement des
 * données, essai/resoudre, relation d'une charge utile d'événement) : la cible trouve la même ligne que la
 * référence pour la même écriture (« 5 » et 5 pour un entier, AAAA-MM-JJ pour une date).
 */
public final class Cles {

    private static final Pattern ENTIER = Pattern.compile("^[" + Blancs.CLASSE + "]*-?\\d+(\\.0*)?[" + Blancs.CLASSE + "]*$");
    private static final Pattern DATE = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");
    private static final BigDecimal MAX_SUR = BigDecimal.valueOf(9007199254740991L);

    private Cles() {
    }

    /** Une chaîne AAAA-MM-JJ désigne-t-elle une date du calendrier (2027-02-30 non) ? */
    public static boolean estDateDuCalendrier(Object valeur) {
        if (!(valeur instanceof String texte)) {
            return false;
        }
        var m = DATE.matcher(texte);
        if (!m.matches()) {
            return false;
        }
        int a = Integer.parseInt(m.group(1));
        int mois = Integer.parseInt(m.group(2));
        int j = Integer.parseInt(m.group(3));
        if (mois < 1 || mois > 12 || j < 1) {
            return false;
        }
        boolean bissextile = (a % 4 == 0 && a % 100 != 0) || a % 400 == 0;
        int[] jours = {31, bissextile ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
        return j <= jours[mois - 1];
    }

    /**
     * Forme canonique d'une valeur de clé selon le type de l'attribut clé : texte → la chaîne ; entier →
     * l'écriture décimale sans fraction ; date → AAAA-MM-JJ d'une date du calendrier. {@code null} si la
     * valeur ne peut pas être une clé de ce type.
     */
    public static String canonique(TypeAttribut type, Object valeur) {
        if (valeur == null) {
            return null;
        }
        if (type == TypeAttribut.INTEGER) {
            BigDecimal n = null;
            if (Valeurs.estNombre(valeur)) {
                n = Nombres.decimal(valeur);
            } else if (valeur instanceof String texte && ENTIER.matcher(texte).matches()) {
                n = new BigDecimal(Blancs.sansBlancsAutour(texte));
            }
            if (n == null || n.stripTrailingZeros().scale() > 0 || n.abs().compareTo(MAX_SUR) > 0) {
                return null;
            }
            return n.setScale(0).toPlainString().equals("-0") ? "0" : n.setScale(0).toPlainString();
        }
        if (type == TypeAttribut.DATE) {
            return estDateDuCalendrier(valeur) ? (String) valeur : null;
        }
        if (valeur instanceof String texte) {
            return texte;
        }
        if (Valeurs.estNombre(valeur)) {
            return Moteur.texte(valeur);
        }
        return valeur instanceof Boolean ? String.valueOf(valeur) : null;
    }

    /** Forme canonique d'une valeur de clé de l'entité, ou {@code null} (pas de clé, valeur impossible). */
    public static String de(Entite e, Object valeur) {
        if (e.cle() == null) {
            return null;
        }
        Membre m = e.membre(e.cle());
        return m == null ? null : canonique(m.type(), valeur);
    }

    /** Valeur à comparer en base pour une clé : l'entier sous forme de nombre, sinon la forme canonique. */
    public static Object pourRequete(Entite e, Object valeur) {
        String cle = de(e, valeur);
        if (cle == null) {
            return valeur;
        }
        Membre m = e.membre(e.cle());
        return m.type() == TypeAttribut.INTEGER ? new BigDecimal(cle) : cle;
    }
}
