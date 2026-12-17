package defar.socle.tableur;

/**
 * Cellule lue d'un fichier d'import : texte (CSV, chaîne d'un classeur, date ISO {@code t="d"}), nombre brut d'un
 * classeur (double, jamais arrondi), booléen, ou cellule en erreur ({@code t="e"}, formule sans valeur en cache).
 *
 * @param sorte  sorte de la cellule
 * @param valeur {@code String} (texte, erreur), {@code Double} (nombre) ou {@code Boolean} (booléen)
 */
public record Cellule(Sorte sorte, Object valeur) {

    /** Sortes de cellule. */
    public enum Sorte { TEXTE, NOMBRE, BOOLEEN, ERREUR }

    public static Cellule texte(String valeur) {
        return new Cellule(Sorte.TEXTE, valeur);
    }

    public static Cellule nombre(double valeur) {
        return new Cellule(Sorte.NOMBRE, valeur);
    }

    public static Cellule booleen(boolean valeur) {
        return new Cellule(Sorte.BOOLEEN, valeur);
    }

    public static Cellule erreur(String valeur) {
        return new Cellule(Sorte.ERREUR, valeur);
    }
}
