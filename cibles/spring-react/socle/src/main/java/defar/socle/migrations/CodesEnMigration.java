package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import defar.socle.donnees.Nommage;
import defar.socle.donnees.SchemaSql;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.TypeAttribut;

/**
 * Codes renommés d'une version du modèle à la suivante (docs/conception-mise-a-jour.md, M5) : où la base porte les
 * valeurs d'une liste dont un code change de nom ({@link Correspondance#codes()}). Un état de cycle de vie est un code.
 * Un attribut qui change de liste entre les deux versions n'est pas suivi : ses valeurs relèvent d'une décision.
 *
 * @param colonnes   colonnes à reprendre, sous leurs anciens noms : table → colonne → (ancien code → nouveau)
 * @param historique instructions sur l'historique des actes : états de départ et d'arrivée, valeurs exigées ; les
 *                   libellés figés à l'acte ne changent pas. À exécuter une fois l'entité et ses membres renommés.
 * @param modifications instructions sur le journal des modifications : valeurs d'avant et d'après
 */
record CodesEnMigration(Map<String, Map<String, Map<String, String>>> colonnes, List<String> historique, List<String> modifications) {

    static final CodesEnMigration AUCUN = new CodesEnMigration(Map.of(), List.of(), List.of());

    private static final String HISTORIQUE = citer(Nommage.TABLE_HISTORIQUE);

    static CodesEnMigration de(Modele ancien, int systemeAncien, Modele nouveau, Correspondance c) {
        if (c.codes().isEmpty()) {
            return AUCUN;
        }
        Map<String, Map<String, Map<String, String>>> colonnes = new LinkedHashMap<>();
        List<String> historique = new ArrayList<>();
        List<String> modifications = new ArrayList<>();
        for (Entite e : ancien.entites().values()) {
            String ref = c.entites().getOrDefault(e.ref(), e.ref());
            Entite suivante = nouveau.entites().get(ref);
            if (suivante == null) {
                continue;
            }
            for (Membre m : e.membres().values()) {
                Map<String, String> codes = suivis(e, m, suivante, c);
                if (codes.isEmpty()) {
                    continue;
                }
                if (!m.estCalcule()) {
                    colonnes.computeIfAbsent(Nommage.table(e), t -> new LinkedHashMap<>()).put(Nommage.colonne(m), codes);
                }
                if (systemeAncien >= 15) {
                    modifications.add(JournalEnMigration.codes(ref, c.membre(e.ref(), m.nom()), codes));
                }
                if (systemeAncien >= 6) {
                    String nom = SchemaSql.litteral(c.membre(e.ref(), m.nom()));
                    String valeur = "(\"valeurs\" ->> " + nom + ")";
                    historique.add("UPDATE " + HISTORIQUE + " SET \"valeurs\" = jsonb_set(\"valeurs\", ARRAY[" + nom + "], to_jsonb("
                            + SchemaSql.codesRenommes(valeur, codes) + ")) WHERE \"entite\" = " + SchemaSql.litteral(ref) + " AND " + valeur + " IN ("
                            + SchemaSql.litteraux(codes.keySet()) + ")");
                }
            }
            if (systemeAncien >= 6) {
                etats(ancien, e, suivante, ref, c, historique);
            }
        }
        return new CodesEnMigration(colonnes, List.copyOf(historique), List.copyOf(modifications));
    }

    /** États de départ et d'arrivée des actes d'une entité, d'après l'attribut d'état de chacun de ses cycles de vie. */
    private static void etats(Modele ancien, Entite e, Entite suivante, String ref, Correspondance c, List<String> historique) {
        List<Map<String, Object>> cycles = ancien.workflows().stream().filter(w -> e.ref().equals(w.get("entity"))).toList();
        for (Map<String, Object> cycle : cycles) {
            Membre etat = e.membre(String.valueOf(cycle.get("stateField")));
            Map<String, String> codes = etat == null ? Map.of() : suivis(e, etat, suivante, c);
            if (codes.isEmpty()) {
                continue;
            }
            // Plusieurs cycles sur une entité : chacun ne reprend que les actes de ses transitions.
            String transitions = cycles.size() == 1 ? ""
                    : " AND \"transition\" IN (" + SchemaSql.litteraux(((List<?>) cycle.get("transitions")).stream()
                            .map(t -> String.valueOf(((Map<?, ?>) t).get("id"))).toList()) + ")";
            for (String colonne : List.of("etat_depart", "etat_arrivee")) {
                historique.add("UPDATE " + HISTORIQUE + " SET " + citer(colonne) + " = " + SchemaSql.codesRenommes(citer(colonne), codes)
                        + " WHERE \"entite\" = " + SchemaSql.litteral(ref) + transitions + " AND " + citer(colonne) + " IN ("
                        + SchemaSql.litteraux(codes.keySet()) + ")");
            }
        }
    }

    /** Codes renommés d'un membre qui garde la même liste dans la version suivante ; vide sinon. */
    private static Map<String, String> suivis(Entite e, Membre m, Entite suivante, Correspondance c) {
        Membre apres = suivante.membre(c.membre(e.ref(), m.nom()));
        boolean memeListe = m.type() == TypeAttribut.ENUM && apres != null && Objects.equals(m.enumeration(), apres.enumeration());
        return memeListe ? c.codesDe(m.enumeration()) : Map.of();
    }
}
