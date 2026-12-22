package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.donnees.Nommage;
import defar.socle.donnees.SchemaSql;

/**
 * Renommages suivis dans le journal des modifications ({@code defar_modification}, docs/conception-journal-probant.md) :
 * le nom des attributs, des entités qui contiennent un enregistrement et des compositions qui le portent, et les codes
 * d'avant et d'après. Les transitions suivent comme celles de l'historique ({@link CycleRenomme}). Ce qui est écrit pour
 * être lu (libellés, rôles, attributs filtrés d'un export) reste tel que la personne l'a vu.
 */
final class JournalEnMigration {

    private static final String TABLE = citer(Nommage.TABLE_MODIFICATIONS);

    private JournalEnMigration() {
    }

    /** Instructions pour les entités et les membres renommés, la colonne {@code entite} portant déjà la référence nouvelle. */
    static List<String> noms(Correspondance c) {
        List<String> instructions = new ArrayList<>();
        c.membres().forEach((refAncienne, noms) -> {
            Map<String, String> renommes = renommes(noms);
            if (renommes.isEmpty()) {
                return;
            }
            String ref = c.entites().getOrDefault(refAncienne, refAncienne);
            // Les attributs changés de l'entité, puis la composition qui porte une ligne : ses contenants citent encore l'ancienne référence.
            instructions.add(reecrire("valeurs", "jsonb_set(\"x\", '{name}', to_jsonb(" + SchemaSql.codesRenommes("(\"x\" ->> 'name')", renommes) + "))",
                    dans("(\"x\" ->> 'name')", renommes.keySet()), " AND \"entite\" = " + SchemaSql.litteral(ref)));
            instructions.add(reecrire("contenants", "jsonb_set(\"x\", '{member}', to_jsonb(" + SchemaSql.codesRenommes("(\"x\" ->> 'member')", renommes) + "))",
                    "\"x\" ->> 'entity' = " + SchemaSql.litteral(refAncienne) + " AND " + dans("(\"x\" ->> 'member')", renommes.keySet()), ""));
        });
        Map<String, String> entites = renommes(c.entites());
        if (!entites.isEmpty()) {
            instructions.add(reecrire("contenants", "jsonb_set(\"x\", '{entity}', to_jsonb(" + SchemaSql.codesRenommes("(\"x\" ->> 'entity')", entites) + "))",
                    dans("(\"x\" ->> 'entity')", entites.keySet()), ""));
        }
        return instructions;
    }

    /** Instruction pour les codes renommés d'un attribut ({@code membre}, sous son nom nouveau). */
    static String codes(String ref, String membre, Map<String, String> codes) {
        String apres = "\"x\"";
        for (String cle : List.of("before", "after")) {
            String valeur = "(\"x\" ->> '" + cle + "')";
            apres = "CASE WHEN " + dans(valeur, codes.keySet()) + " THEN jsonb_set(" + apres + ", '{" + cle + "}', to_jsonb(" + SchemaSql.codesRenommes(valeur, codes)
                    + ")) ELSE " + apres + " END";
        }
        return reecrire("valeurs", apres, "\"x\" ->> 'name' = " + SchemaSql.litteral(membre) + " AND (" + dans("(\"x\" ->> 'before')", codes.keySet()) + " OR "
                + dans("(\"x\" ->> 'after')", codes.keySet()) + ")", " AND \"entite\" = " + SchemaSql.litteral(ref));
    }

    /** Réécrit, dans une liste {@code jsonb}, les éléments {@code x} que retient la condition, sans changer leur ordre. */
    private static String reecrire(String colonne, String element, String condition, String lignes) {
        String elements = "jsonb_array_elements(" + citer(colonne) + ")";
        return "UPDATE " + TABLE + " SET " + citer(colonne) + " = (SELECT jsonb_agg(CASE WHEN " + condition + " THEN " + element + " ELSE \"x\" END ORDER BY \"n\") FROM "
                + elements + " WITH ORDINALITY AS \"e\"(\"x\", \"n\")) WHERE EXISTS (SELECT 1 FROM " + elements + " AS \"e\"(\"x\") WHERE " + condition + ")" + lignes;
    }

    private static String dans(String valeur, Collection<String> noms) {
        return valeur + " IN (" + SchemaSql.litteraux(noms) + ")";
    }

    private static Map<String, String> renommes(Map<String, String> noms) {
        Map<String, String> renommes = new LinkedHashMap<>();
        noms.forEach((avant, apres) -> {
            if (!avant.equals(apres)) {
                renommes.put(avant, apres);
            }
        });
        return renommes;
    }
}
