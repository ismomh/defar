package defar.socle.donnees;

import defar.socle.modele.Membre;

/** Type de la colonne qui enregistre un membre d'une entité. */
public enum TypeSql {
    TEXTE("text", Nature.TEXTE),
    ENTIER("bigint", Nature.NOMBRE),
    DECIMAL("numeric", Nature.NOMBRE),
    BOOLEEN("boolean", Nature.BOOLEEN),
    DATE("date", Nature.DATE),
    INSTANT("timestamptz", Nature.INSTANT),
    HEURE("time", Nature.HEURE),
    /** Identifiant d'un enregistrement : clé primaire, relation vers un enregistrement, fichier. */
    REFERENCE("uuid", Nature.REFERENCE);

    /**
     * Ce qui se compare : deux colonnes de même nature se comparent entre elles, et une constante se
     * compare à une colonne si elle est de sa nature (docs/expressions.md : pas de conversion).
     */
    public enum Nature {
        TEXTE("text"), NOMBRE("numeric"), BOOLEEN("boolean"), DATE("date"), INSTANT("timestamptz"), HEURE("time"), REFERENCE("uuid");

        private final String sql;

        Nature(String sql) {
            this.sql = sql;
        }

        /** Type SQL vers lequel est convertie une constante de cette nature passée en paramètre. */
        public String sql() {
            return sql;
        }
    }

    private final String sql;
    private final Nature nature;

    TypeSql(String sql, Nature nature) {
        this.sql = sql;
        this.nature = nature;
    }

    /** Nom du type dans PostgreSQL. */
    public String sql() {
        return sql;
    }

    public Nature nature() {
        return nature;
    }

    /** Type de la colonne d'un attribut enregistré, ou d'une relation vers un enregistrement. */
    public static TypeSql de(Membre membre) {
        if (membre.estRelation()) {
            return REFERENCE;
        }
        return switch (membre.type()) {
            case TEXT, EMAIL, PHONE, URL, ENUM -> TEXTE;
            case INTEGER -> ENTIER;
            case DECIMAL, AMOUNT -> DECIMAL;
            case BOOLEAN -> BOOLEEN;
            case DATE -> DATE;
            case DATETIME -> INSTANT;
            case TIME -> HEURE;
            case FILE, IMAGE -> REFERENCE;
        };
    }
}
