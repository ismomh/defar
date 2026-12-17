package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import defar.socle.donnees.Nommage;
import defar.socle.donnees.SchemaSql;
import defar.socle.json.Json;
import defar.socle.modele.Modele;

/**
 * Reconstitution des circuits déjà clos, une fois, par la migration qui crée l'historique des actes (version 6 des
 * tables du système ; docs/conception-documents.md, décision 13). Chaque ligne close de {@code defar_approbation}
 * donne une entrée {@code step} par étape décidée ou passée (dans l'ordre des étapes) et une entrée {@code closed},
 * marquées {@code source} « reconstitue », dans l'ordre d'ouverture des circuits :
 * <ul>
 * <li>la personne est celle que le circuit a gardée ({@code by} d'une étape, {@code close_par}), le système pour une
 * étape passée ; son nom est lu dans l'annuaire au moment de la migration ({@code defar_utilisateur}), le login à
 * défaut ;</li>
 * <li>le libellé d'une étape est celui gardé par le circuit ; le libellé du circuit et le nom d'une étape sont
 * ceux du modèle migré (au même rang), le nom du circuit à défaut de libellé ;</li>
 * <li>{@code openedAt} : celui gardé par l'étape ; sinon (étape passée dès son ouverture) l'ouverture du circuit,
 * ou en séquence la dernière décision d'une étape précédente ; l'instant d'une étape passée à la clôture est celui
 * de la clôture ;</li>
 * <li>{@code closedBy} : la transition du circuit pour un circuit approuvé, sa transition de refus (modèle migré)
 * pour un circuit rejeté, rien pour un circuit annulé (ni la transition ni la suppression ne sont gardées) ;</li>
 * <li>aucune entrée {@code created} ni {@code transition}, aucune valeur : rien ne les a gardées.</li>
 * </ul>
 * Les circuits encore ouverts ne sont pas repris : leurs décisions suivantes seront écrites par le moteur, mais
 * leurs étapes déjà décidées n'auront pas d'entrée (« À SAVOIR » de la migration).
 */
final class ReconstitutionDesCircuits {

    private ReconstitutionDesCircuits() {
    }

    /** Remarque « À SAVOIR » de la migration qui crée l'historique. */
    static final String REMARQUE = "historique des actes du cycle de vie (tables du système, version 6) : la table « " + Nommage.TABLE_HISTORIQUE
            + " » est créée et les circuits déjà clos de « " + Nommage.TABLE_APPROBATIONS + " » y sont reconstitués une fois (une entrée par étape "
            + "décidée ou passée et une par clôture, marquées « reconstitue », noms lus dans l'annuaire au moment de la migration, le login à défaut) ; "
            + "il n'y a ni création, ni transition, ni valeur pour ce qui précède la migration, et les étapes déjà décidées d'un circuit encore "
            + "ouvert n'y figurent pas ; pour compter les entrées reconstituées";

    /** Requête de la remarque. */
    static final List<String> COMPTE = List.of("SELECT count(*) FROM " + citer(Nommage.TABLE_HISTORIQUE) + " WHERE \"source\" = 'reconstitue'");

    /** Instruction de la reconstitution, d'après les circuits du modèle migré. */
    static String instruction(Modele modele) {
        List<String> circuits = new ArrayList<>();
        for (Map<String, Object> w : modele.workflows()) {
            if (!(w.get("approvals") instanceof Map<?, ?> approbations)) {
                continue;
            }
            approbations.forEach((id, valeur) -> {
                Map<?, ?> c = valeur instanceof Map<?, ?> objet ? objet : Map.of();
                List<Object> noms = new ArrayList<>();
                for (Object etape : c.get("steps") instanceof List<?> etapes ? etapes : List.of()) {
                    noms.add(etape instanceof Map<?, ?> e ? e.get("name") : null);
                }
                circuits.add("(" + String.join(", ", litteral(w.get("entity")), litteral(w.get("id")), litteral(id), litteral(c.get("label")),
                        litteral(c.get("onReject")), "parallel".equals(c.get("mode")) ? "TRUE" : "FALSE",
                        "CAST(" + SchemaSql.litteral(Json.ecrire(noms)) + " AS jsonb)") + ")");
            });
        }
        String definitions = circuits.isEmpty()
                ? "SELECT CAST(NULL AS text) AS entite, CAST(NULL AS text) AS workflow, CAST(NULL AS text) AS circuit, CAST(NULL AS text) AS libelle, "
                        + "CAST(NULL AS text) AS refus, FALSE AS parallele, CAST(NULL AS jsonb) AS noms WHERE FALSE"
                : "SELECT * FROM (VALUES\n    " + String.join(",\n    ", circuits) + "\n  ) AS v(entite, workflow, circuit, libelle, refus, parallele, noms)";
        String historique = citer(Nommage.TABLE_HISTORIQUE);
        String approbations = citer(Nommage.TABLE_APPROBATIONS);
        String annuaire = citer(Nommage.TABLE_UTILISATEURS);
        return "INSERT INTO " + historique + " (\"id\", \"rang\", \"entite\", \"enregistrement\", \"sorte\", \"instant\", \"par\", \"par_libelle\", \"transition\", "
                + "\"circuit\", \"circuit_ouvert\", \"etape\", \"etape_rang\", \"issue\", \"etape_ouverte_le\", \"libelles\", \"source\")\n"
                + "SELECT gen_random_uuid(), nextval('" + Nommage.SEQUENCE_ORDRE + "'), x.\"entite\", x.\"enregistrement\", x.\"sorte\", x.\"instant\", x.\"par\", "
                + "x.\"par_libelle\", x.\"transition\", x.\"circuit\", x.\"circuit_ouvert\", x.\"etape\", x.\"etape_rang\", x.\"issue\", x.\"etape_ouverte_le\", "
                + "x.\"libelles\", 'reconstitue'\n"
                + "FROM (SELECT y.*, COALESCE((SELECT u.\"libelle\" FROM " + annuaire + " u WHERE u.\"login\" = y.\"par\"), y.\"par\", 'Système') AS par_libelle\n"
                + "FROM (\n"
                + "  WITH d AS (" + definitions + "),\n"
                + "  a AS (SELECT a.*, d.\"libelle\" AS libelle_circuit, d.\"refus\", COALESCE(d.\"parallele\", FALSE) AS parallele, d.\"noms\" FROM " + approbations + " a\n"
                + "    LEFT JOIN d ON d.\"entite\" = a.\"entite\" AND d.\"workflow\" = a.\"workflow\" AND d.\"circuit\" = a.\"circuit\" WHERE a.\"statut\" <> 'open'),\n"
                + "  s AS (SELECT a.*, e.\"valeur\", e.\"n\",\n"
                + "      COALESCE(CAST(e.\"valeur\"->>'openedAt' AS timestamptz),\n"
                + "        CASE WHEN a.\"parallele\" THEN a.\"ouverte_le\" ELSE COALESCE((SELECT max(CAST(p.\"valeur\"->>'at' AS timestamptz))\n"
                + "          FROM jsonb_array_elements(a.\"etapes\") WITH ORDINALITY AS p(\"valeur\", \"n\") WHERE p.\"n\" < e.\"n\"), a.\"ouverte_le\") END) AS ouverte\n"
                + "    FROM a CROSS JOIN LATERAL jsonb_array_elements(a.\"etapes\") WITH ORDINALITY AS e(\"valeur\", \"n\")\n"
                + "    WHERE e.\"valeur\"->>'status' IN ('approved', 'rejected', 'skipped'))\n"
                + "  SELECT s.\"rang\" AS rang_circuit, s.\"n\" AS ordre, s.\"entite\", s.\"enregistrement\", 'step' AS sorte,\n"
                + "      COALESCE(CAST(s.\"valeur\"->>'at' AS timestamptz),\n"
                + "        CASE WHEN s.\"valeur\"->>'openedAt' IS NOT NULL THEN COALESCE(s.\"close_le\", s.\"ouverte\") ELSE s.\"ouverte\" END) AS instant,\n"
                + "      CASE WHEN s.\"valeur\"->>'status' = 'skipped' THEN NULL ELSE s.\"valeur\"->>'by' END AS par, CAST(NULL AS text) AS transition,\n"
                + "      s.\"circuit\", s.\"id\" AS circuit_ouvert, s.\"noms\"->>(CAST(s.\"n\" AS integer) - 1) AS etape, CAST(s.\"n\" AS integer) AS etape_rang,\n"
                + "      s.\"valeur\"->>'status' AS issue, s.\"ouverte\" AS etape_ouverte_le,\n"
                + "      jsonb_build_object('circuitLabel', COALESCE(s.\"libelle_circuit\", s.\"circuit\"), 'stepLabel', s.\"valeur\"->>'label') AS libelles\n"
                + "    FROM s\n"
                + "  UNION ALL\n"
                + "  SELECT a.\"rang\", 2147483647, a.\"entite\", a.\"enregistrement\", 'closed', COALESCE(a.\"close_le\", a.\"ouverte_le\"), a.\"close_par\",\n"
                + "      CASE a.\"statut\" WHEN 'approved' THEN a.\"transition\" WHEN 'rejected' THEN a.\"refus\" END,\n"
                + "      a.\"circuit\", a.\"id\", NULL, NULL, a.\"statut\", NULL, jsonb_build_object('circuitLabel', COALESCE(a.\"libelle_circuit\", a.\"circuit\"))\n"
                + "    FROM a\n"
                + ") y ORDER BY y.\"rang_circuit\", y.\"ordre\") x";
    }

    private static String litteral(Object valeur) {
        return valeur instanceof String texte ? SchemaSql.litteral(texte) : "CAST(NULL AS text)";
    }
}
