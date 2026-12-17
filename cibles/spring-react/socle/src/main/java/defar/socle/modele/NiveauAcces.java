package defar.socle.modele;

import java.util.Locale;

/** Niveau d'accès d'un rôle à une entité ou à un attribut, du plus faible au plus fort. */
public enum NiveauAcces {
    NONE, READ, WRITE;

    /** Niveau d'un nom du modèle ({@code none}, {@code read}, {@code write}), ou {@code null}. */
    public static NiveauAcces deCode(String code) {
        for (NiveauAcces niveau : values()) {
            if (niveau.code().equals(code)) {
                return niveau;
            }
        }
        return null;
    }

    /** Nom du niveau dans le modèle. */
    public String code() {
        return name().toLowerCase(Locale.ROOT);
    }
}
