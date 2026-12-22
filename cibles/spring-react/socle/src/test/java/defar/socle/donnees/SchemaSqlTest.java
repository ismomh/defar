package defar.socle.donnees;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.SQLException;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;

/** Le schéma de l'application d'exemple, créé sur une vraie base PostgreSQL. */
class SchemaSqlTest {

    private static final Modele MODELE = Modeles.gestionSalles();
    private static BaseDeTest base;

    @BeforeAll
    static void creerLeSchema() throws SQLException {
        base = BaseDeTest.avecSchema(MODELE);
    }

    @AfterAll
    static void supprimerLeSchema() throws SQLException {
        if (base != null) {
            base.close();
        }
    }

    private List<Object> lire(String sql, Object... parametres) throws SQLException {
        return base.lire(sql, List.of(parametres));
    }

    @Test
    void uneTableParEntiteEtLesTablesDuSysteme() throws SQLException {
        assertEquals(List.of("defar_appel", "defar_approbation", "defar_compteur", "defar_courriel", "defar_donnee_initiale", "defar_echec", "defar_evenement", "defar_fichier", "defar_historique",
                "defar_minuteur", "defar_modification", "defar_notification", "defar_parametre", "defar_parametre_journal", "defar_remplacement", "defar_reprise", "defar_reprise_ligne", "defar_tentative", "defar_utilisateur", "defar_version", "reservations_reservation", "reservations_salle", "reservations_type_salle", "rh_socle_agent", "rh_socle_structure"),
                lire("SELECT table_name FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name", base.schema()));
    }

    @Test
    void colonnesTypeesDUneEntite() throws SQLException {
        assertEquals(List.of("id uuid", "_ordre bigint", "_version integer", "_supprime boolean", "_cree_par text",
                "_cree_le timestamp with time zone", "_modifie_par text", "_modifie_le timestamp with time zone", "objet text",
                "debut timestamp with time zone", "fin timestamp with time zone", "participants bigint", "statut text",
                "commentaire text", "salle_id uuid", "demandeur_id uuid"),
                lire("SELECT column_name || ' ' || data_type FROM information_schema.columns WHERE table_schema = ? AND table_name = ?"
                        + " ORDER BY ordinal_position", base.schema(), "reservations_reservation"));
        // L'attribut calculé « duree » n'est pas enregistré ; la photo d'une salle désigne un fichier.
        assertEquals(List.of("uuid"), lire("SELECT data_type FROM information_schema.columns WHERE table_schema = ? AND table_name = ?"
                + " AND column_name = ?", base.schema(), "reservations_salle", "photo_id"));
    }

    @Test
    void clesEtrangeresIndexEtContraintes() throws SQLException {
        assertEquals(List.of("fk_reservations_reservation_demandeur_id", "fk_reservations_reservation_salle_id", "fk_reservations_salle_photo_id",
                "fk_reservations_salle_type_id", "fk_rh_socle_agent_structure_id", "fk_rh_socle_structure_parent_id",
                "fk_rh_socle_structure_responsable_id"),
                lire("SELECT constraint_name FROM information_schema.table_constraints WHERE table_schema = ? AND constraint_type = 'FOREIGN KEY'"
                        + " ORDER BY constraint_name", base.schema()));
        // L'unicité ne porte que sur les enregistrements vivants.
        List<Object> unicite = lire("SELECT indexdef FROM pg_indexes WHERE schemaname = ? AND indexname = ?", base.schema(), "ux_rh_socle_agent_matricule");
        assertEquals(1, unicite.size());
        assertTrue(unicite.get(0).toString().contains("UNIQUE") && unicite.get(0).toString().contains("WHERE (NOT _supprime)"), unicite.get(0).toString());
        // rh-socle 1.5.0 : le niveau d'une structure (énumération NiveauStructure, docs/conception-cloisonnement.md).
        assertEquals(List.of("ck_reservations_reservation_statut", "ck_rh_socle_structure_niveau"),
                lire("SELECT constraint_name FROM information_schema.table_constraints WHERE table_schema = ? AND constraint_type = 'CHECK'"
                        + " AND constraint_name LIKE 'ck\\_%' ORDER BY constraint_name", base.schema()));
    }

    @Test
    void integriteGardeeParLaBase() throws SQLException {
        UUID structure = UUID.randomUUID();
        UUID agent = UUID.randomUUID();
        base.connexion().setAutoCommit(false);
        try {
            // Deux entités qui se désignent l'une l'autre se chargent dans la même transaction, dans n'importe quel ordre.
            base.executer("INSERT INTO rh_socle_structure (id, code, libelle, responsable_id) VALUES (?, 'DSI', 'Direction', ?)", structure, agent);
            base.executer("INSERT INTO rh_socle_agent (id, matricule, \"nom_complet\", structure_id) VALUES (?, 'A001', 'Awa Diop', ?)", agent, structure);
            base.connexion().commit();

            // Un matricule est unique parmi les agents vivants, et se libère à la suppression logique.
            assertThrows(SQLException.class, () -> base.executer(
                    "INSERT INTO rh_socle_agent (id, matricule, structure_id) VALUES (?, 'A001', ?)", UUID.randomUUID(), structure));
            base.connexion().rollback();
            base.executer("UPDATE rh_socle_agent SET _supprime = true WHERE id = ?", agent);
            base.executer("INSERT INTO rh_socle_agent (id, matricule, structure_id) VALUES (?, 'A001', ?)", UUID.randomUUID(), structure);
            base.connexion().commit();

            // Une relation ne désigne qu'un enregistrement qui existe : le refus tombe à la fin de la transaction.
            base.executer("INSERT INTO rh_socle_agent (id, matricule, structure_id) VALUES (?, 'A002', ?)", UUID.randomUUID(), UUID.randomUUID());
            assertThrows(SQLException.class, () -> base.connexion().commit());
            base.connexion().rollback();

            // Un état hors de l'énumération est refusé.
            assertThrows(SQLException.class, () -> base.executer(
                    "INSERT INTO reservations_reservation (id, objet, statut) VALUES (?, 'Comité', 'INCONNU')", UUID.randomUUID()));
            base.connexion().rollback();

            // L'ordre de création suit l'insertion, toutes tables confondues.
            assertEquals(List.of(true), lire("SELECT (SELECT max(_ordre) FROM rh_socle_agent) > (SELECT max(_ordre) FROM rh_socle_structure)"));
        } finally {
            base.connexion().rollback();
            base.connexion().setAutoCommit(true);
        }
    }

    @Test
    void scriptComplet() {
        String script = SchemaSql.script(MODELE);
        assertTrue(script.startsWith("CREATE SEQUENCE \"defar_ordre\";\n"), script.substring(0, 60));
        assertEquals(SchemaSql.instructions(MODELE).size(), script.split(";\n").length);
    }
}
