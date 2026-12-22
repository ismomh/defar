package defar.socle.donnees;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

import defar.socle.modele.Modele;

/**
 * Instructions SQL du {@link Schema} d'une application : création dans une base vide (mode essai,
 * migration initiale), suppression, et les morceaux dont se servent les migrations suivantes.
 */
public final class SchemaSql {

    private SchemaSql() {
    }

    /** Instructions qui créent le schéma complet, dans l'ordre d'exécution. */
    public static List<String> instructions(Modele modele) {
        return instructions(Schema.de(modele));
    }

    /** Instructions qui créent un schéma complet, dans l'ordre d'exécution. */
    public static List<String> instructions(Schema schema) {
        List<String> instructions = new ArrayList<>();
        instructions.add("CREATE SEQUENCE " + citer(Nommage.SEQUENCE_ORDRE));
        instructions.add(collation(schema.langueDuTri()));
        schema.tables().values().forEach(table -> instructions.add(creation(table)));
        schema.tables().values().forEach(table -> table.index().forEach(index -> instructions.add(index(table.nom(), index))));
        schema.tables().values().forEach(table -> table.clesEtrangeres().forEach(cle -> instructions.add(cleEtrangere(table.nom(), cle))));
        return List.copyOf(instructions);
    }

    /**
     * Instructions qui suppriment ce que {@link #instructions} crée, si cela existe : en mode essai, le
     * schéma est refait à chaque démarrage, le modèle ayant pu changer.
     */
    public static List<String> suppression(Modele modele) {
        List<String> instructions = new ArrayList<>();
        tables(modele).forEach(table -> instructions.add("DROP TABLE IF EXISTS " + citer(table) + " CASCADE"));
        instructions.add("DROP SEQUENCE IF EXISTS " + citer(Nommage.SEQUENCE_ORDRE));
        instructions.add("DROP COLLATION IF EXISTS " + citer(Nommage.COLLATION_TRI));
        return List.copyOf(instructions);
    }

    /** Noms de toutes les tables du schéma (entités, liaisons, système), dans l'ordre alphabétique. */
    public static List<String> tables(Modele modele) {
        return Schema.de(modele).tables().keySet().stream().sorted().toList();
    }

    /** Le schéma complet en un seul script. */
    public static String script(Modele modele) {
        return script(instructions(modele));
    }

    /** Des instructions en un seul script. */
    public static String script(List<String> instructions) {
        return instructions.stream().map(instruction -> instruction + ";\n").collect(Collectors.joining());
    }

    // ---------------------------------------------------------------- morceaux

    /**
     * Tri des listes : ordre de la langue de l'application, sans tenir compte de la casse ni des accents
     * (comme {@code localeCompare(…, { sensitivity: 'base' })} du moteur de référence).
     */
    public static String collation(String langue) {
        return "CREATE COLLATION " + citer(Nommage.COLLATION_TRI) + " (provider = icu, locale = " + litteral(langue + "-u-ks-level1")
                + ", deterministic = false)";
    }

    public static String creation(Schema.Table table) {
        List<String> lignes = new ArrayList<>();
        boolean clePrimaireSimple = table.clePrimaire().size() == 1;
        for (Schema.Colonne colonne : table.colonnes()) {
            boolean primaire = clePrimaireSimple && table.clePrimaire().get(0).equals(colonne.nom());
            lignes.add(colonne(table.nom(), colonne, primaire));
        }
        if (!clePrimaireSimple) {
            lignes.add("PRIMARY KEY (" + table.clePrimaire().stream().map(Nommage::citer).collect(Collectors.joining(", ")) + ")");
        }
        return "CREATE TABLE " + citer(table.nom()) + " (\n  " + String.join(",\n  ", lignes) + "\n)";
    }

    /** Définition d'une colonne, telle qu'elle s'écrit dans {@code CREATE TABLE} ou {@code ADD COLUMN}. */
    public static String colonne(String table, Schema.Colonne colonne, boolean primaire) {
        StringBuilder sql = new StringBuilder(citer(colonne.nom())).append(' ').append(colonne.type());
        if (primaire) {
            sql.append(" PRIMARY KEY");
        } else if (colonne.nonNul()) {
            sql.append(" NOT NULL");
        }
        if (colonne.defaut() != null) {
            sql.append(" DEFAULT ").append(colonne.defaut());
        }
        if (colonne.codes() != null) {
            sql.append(" CONSTRAINT ").append(citer(colonne.contrainteDesCodes(table))).append(' ').append(verification(colonne));
        }
        return sql.toString();
    }

    /** Contrainte qui limite un attribut d'énumération aux codes de son énumération. */
    public static String verification(Schema.Colonne colonne) {
        return "CHECK (" + citer(colonne.nom()) + " IN (" + colonne.codes().stream().map(SchemaSql::litteral).collect(Collectors.joining(", ")) + "))";
    }

    public static String index(String table, Schema.Index index) {
        return "CREATE " + (index.unique() ? "UNIQUE " : "") + "INDEX " + citer(index.nom()) + " ON " + citer(table) + " "
                + (index.definition().isEmpty() ? "(" + citer(index.colonne()) + ")" : index.definition())
                + (index.condition().isEmpty() ? "" : " WHERE " + index.condition());
    }

    public static String cleEtrangere(String table, Schema.CleEtrangere cle) {
        return "ALTER TABLE " + citer(table) + " ADD CONSTRAINT " + citer(cle.nom()) + " FOREIGN KEY (" + citer(cle.colonne()) + ") REFERENCES "
                + citer(cle.cible()) + " (" + citer(Nommage.ID) + ")" + (cle.cascade() ? " ON DELETE CASCADE" : "") + " DEFERRABLE INITIALLY DEFERRED";
    }

    /** Littéral de texte : le DDL n'admet pas de paramètre lié ; les codes viennent du modèle validé. */
    public static String litteral(String texte) {
        return "'" + texte.replace("'", "''") + "'";
    }

    /** Expression qui rend le nouveau code d'une valeur : en une fois, pour que deux renommages ne s'enchaînent pas. */
    public static String codesRenommes(String valeur, java.util.Map<String, String> codes) {
        StringBuilder cas = new StringBuilder("CASE ").append(valeur);
        codes.forEach((ancien, nouveau) -> cas.append(" WHEN ").append(litteral(ancien)).append(" THEN ").append(litteral(nouveau)));
        return cas.append(" ELSE ").append(valeur).append(" END").toString();
    }

    /** Liste de littéraux, pour un {@code IN (…)}. */
    public static String litteraux(java.util.Collection<String> valeurs) {
        return String.join(", ", valeurs.stream().map(SchemaSql::litteral).toList());
    }
}
