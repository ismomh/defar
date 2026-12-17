package defar.socle.migrations;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;

/**
 * Compare la base (schéma courant de la connexion) au {@link Schema} que demande le modèle : tables,
 * colonnes et leurs types, obligation, index d'unicité, clés étrangères, codes permis, séquence et
 * collation du socle. Un manque ou un désaccord est un <b>écart</b> : l'application refuse de démarrer.
 * Ce que la base a en plus (table ou colonne qu'une migration n'a pas encore supprimée) n'est qu'un
 * avertissement : sa suppression est une décision humaine.
 *
 * @param ecarts         ce qui empêche le socle de servir le modèle
 * @param avertissements ce qui est en trop dans la base
 */
public record VerificationDeLaBase(List<String> ecarts, List<String> avertissements) {

    /** Table de l'historique de Flyway : elle n'appartient pas au modèle. */
    static final String HISTORIQUE_FLYWAY = "flyway_schema_history";

    private static final Map<String, String> TYPES = Map.of(
            "timestamp with time zone", "timestamptz",
            "time without time zone", "time",
            "character varying", "varchar");
    private static final Pattern LITTERAL = Pattern.compile("'((?:[^']|'')*)'");

    /** Vrai si la base correspond au modèle. */
    public boolean conforme() {
        return ecarts.isEmpty();
    }

    public static VerificationDeLaBase verifier(JdbcTemplate jdbc, Schema attendu) {
        List<String> ecarts = new ArrayList<>();
        List<String> avertissements = new ArrayList<>();

        Map<String, Map<String, String[]>> colonnes = new HashMap<>();
        jdbc.query("SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = current_schema()",
                (ligne) -> {
                    colonnes.computeIfAbsent(ligne.getString(1), t -> new HashMap<>())
                            .put(ligne.getString(2), new String[] {TYPES.getOrDefault(ligne.getString(3), ligne.getString(3)), ligne.getString(4)});
                });
        Map<String, Boolean> index = new HashMap<>();
        jdbc.query("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = current_schema()",
                (ligne) -> {
                    index.put(ligne.getString(1), ligne.getString(2).startsWith("CREATE UNIQUE"));
                });
        Map<String, String> contraintes = new HashMap<>();
        jdbc.query("SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND contype IN ('f', 'c')",
                (ligne) -> {
                    contraintes.put(ligne.getString(1), ligne.getString(2));
                });
        if (jdbc.queryForList("SELECT 1 FROM information_schema.sequences WHERE sequence_schema = current_schema() AND sequence_name = ?",
                Nommage.SEQUENCE_ORDRE).isEmpty()) {
            ecarts.add("séquence « " + Nommage.SEQUENCE_ORDRE + " » absente");
        }
        if (jdbc.queryForList("SELECT 1 FROM pg_collation WHERE collnamespace = current_schema()::regnamespace AND collname = ?",
                Nommage.COLLATION_TRI).isEmpty()) {
            ecarts.add("collation « " + Nommage.COLLATION_TRI + " » absente");
        }
        if (jdbc.queryForList("SELECT 1 FROM pg_collation WHERE collnamespace = 'pg_catalog'::regnamespace AND collname = ? AND collprovider = 'i'",
                Nommage.COLLATION_MINUSCULES).isEmpty()) {
            ecarts.add("collation ICU « pg_catalog." + Nommage.COLLATION_MINUSCULES + " » absente (PostgreSQL sans ICU) : la recherche des listes en a besoin");
        }

        for (Schema.Table table : attendu.tables().values()) {
            Map<String, String[]> presentes = colonnes.get(table.nom());
            if (presentes == null) {
                ecarts.add("table « " + table.nom() + " » absente");
                continue;
            }
            for (Schema.Colonne colonne : table.colonnes()) {
                String[] presente = presentes.get(colonne.nom());
                String nom = table.nom() + "." + colonne.nom();
                if (presente == null) {
                    ecarts.add("colonne « " + nom + " » absente (" + colonne.type() + ")");
                    continue;
                }
                if (!presente[0].equals(colonne.type())) {
                    ecarts.add("colonne « " + nom + " » de type " + presente[0] + " dans la base, " + colonne.type() + " dans le modèle");
                }
                if (colonne.nonNul() && "YES".equals(presente[1])) {
                    ecarts.add("colonne « " + nom + " » sans NOT NULL dans la base");
                }
                // Une table du système dont l'obligation a été relâchée (version 4 : defar_echec) : sans la migration,
                // l'écriture d'un échec de minuteur échouerait.
                if (!colonne.nonNul() && "NO".equals(presente[1]) && table.nom().startsWith("defar_")) {
                    ecarts.add("colonne « " + nom + " » NOT NULL dans la base, facultative dans le modèle");
                }
                if (colonne.codes() != null) {
                    String definition = contraintes.get(colonne.contrainteDesCodes(table.nom()));
                    if (definition == null) {
                        ecarts.add("codes permis de « " + nom + " » : contrainte « " + colonne.contrainteDesCodes(table.nom()) + " » absente");
                    } else if (!codes(definition).equals(new HashSet<>(colonne.codes()))) {
                        ecarts.add("codes permis de « " + nom + " » : " + codes(definition) + " dans la base, " + colonne.codes() + " dans le modèle");
                    }
                }
            }
            for (String enTrop : presentes.keySet().stream().filter(c -> table.colonne(c) == null).sorted().toList()) {
                if (enTrop.equals(Nommage.SUPPRIME) && "boolean".equals(presentes.get(enTrop)[0]) && Boolean.TRUE.equals(jdbc.queryForObject(
                        "SELECT EXISTS (SELECT 1 FROM " + Nommage.citer(table.nom()) + " WHERE " + Nommage.citer(Nommage.SUPPRIME) + ")", Boolean.class))) {
                    // Suppression logique retirée du modèle : les enregistrements supprimés redeviendraient visibles.
                    ecarts.add("colonne « " + table.nom() + "." + enTrop + " » en trop, avec des enregistrements supprimés logiquement : la suppression logique "
                            + "a été retirée du modèle et ils redeviendraient visibles ; décidez (DELETE … WHERE \"_supprime\", puis DROP COLUMN, ou DROP COLUMN seul)");
                    continue;
                }
                avertissements.add("colonne « " + table.nom() + "." + enTrop + " » en trop (absente du modèle)");
            }
            for (Schema.Index attenduIndex : table.index()) {
                Boolean unique = index.get(attenduIndex.nom());
                if (unique == null) {
                    ecarts.add("index « " + attenduIndex.nom() + " » absent");
                } else if (unique != attenduIndex.unique()) {
                    ecarts.add("index « " + attenduIndex.nom() + " » " + (attenduIndex.unique() ? "non unique" : "unique") + " dans la base");
                }
            }
            for (Schema.CleEtrangere cle : table.clesEtrangeres()) {
                String definition = contraintes.get(cle.nom());
                if (definition == null) {
                    ecarts.add("clé étrangère « " + cle.nom() + " » absente");
                } else if (!definition.contains("REFERENCES " + cle.cible() + "(") && !definition.contains("REFERENCES " + Nommage.citer(cle.cible()) + "(")) {
                    ecarts.add("clé étrangère « " + cle.nom() + " » : désigne autre chose que « " + cle.cible() + " » (" + definition + ")");
                }
            }
        }
        colonnes.keySet().stream().filter(t -> !attendu.tables().containsKey(t) && !t.equals(HISTORIQUE_FLYWAY)).sorted()
                .forEach(t -> avertissements.add("table « " + t + " » en trop (absente du modèle)"));
        return new VerificationDeLaBase(List.copyOf(ecarts), List.copyOf(avertissements));
    }

    /** Codes cités par une contrainte {@code CHECK} telle que PostgreSQL la restitue. */
    private static Set<String> codes(String definition) {
        Set<String> codes = new HashSet<>();
        Matcher litteral = LITTERAL.matcher(definition);
        while (litteral.find()) {
            codes.add(litteral.group(1).replace("''", "'"));
        }
        return codes;
    }
}
