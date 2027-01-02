package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.ilots.Ilots;
import defar.socle.modele.Modele;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Session;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Migration des tables du système de la version 5 à la version 6 (docs/conception-documents.md, décision 13 et
 * section 14) : la table {@code defar_historique} est créée et les circuits déjà clos de {@code defar_approbation}
 * y sont reconstitués, marqués « reconstitue », sur une base de version 5 de {@code gestion-salles}. Sur une base
 * déjà en version 6, un membre renommé par l'outillage renomme aussi les clés de {@code valeurs} (section 4).
 */
class MigrationDeLHistoriqueTest {

    private static final String ENTITE = "reservations:Reservation";
    private static final String WORKFLOW = "reservations:reserver-salle/workflow";

    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private String schema;

    @BeforeEach
    void ouvrir() {
        String adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        source = new SingleConnectionDataSource(adresse, true);
        jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE SCHEMA " + Nommage.citer(schema));
        jdbc.execute("SET search_path TO " + Nommage.citer(schema));
    }

    @AfterEach
    void fermer() {
        if (jdbc != null) {
            jdbc.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
            source.destroy();
        }
    }

    private void circuit(UUID enregistrement, String statut, String closePar, String closeLe, String ouverteLe, String etapes) {
        jdbc.update("INSERT INTO defar_approbation (id, entite, enregistrement, workflow, transition, circuit, statut, ouverte_par, ouverte_le, close_par, close_le, etapes)"
                + " VALUES (gen_random_uuid(), ?, ?, ?, 'soumettre', 'circuit-validation', ?, 'awa', ?::timestamptz, ?, ?::timestamptz, ?::jsonb)",
                ENTITE, enregistrement, WORKFLOW, statut, ouverteLe, closePar, closeLe, etapes);
    }

    private static String etape(String libelle, String statut, String par, String le, String ouverteLe) {
        return "{\"label\": \"" + libelle + "\", \"status\": \"" + statut + "\", \"approvers\": [], \"openedAt\": " + texte(ouverteLe)
                + ", \"by\": " + texte(par) + ", \"at\": " + texte(le) + ", \"reminders\": 0, \"escalated\": false}";
    }

    private static String texte(String valeur) {
        return valeur == null ? "null" : "\"" + valeur + "\"";
    }

    @Test
    void uneBaseEnVersion5RecoitLHistoriqueEtSesCircuitsClosReconstitues() {
        Modele modele = Versions.de("gestion-salles").charger();
        jdbc.execute(Migration.initiale(Schema.de(modele, 5), "v1, socle des paramètres").sql());
        assertEquals(List.of("colonne « defar_fichier.produit_document » absente (text)", "colonne « defar_fichier.produit_enregistrement » absente (text)",
                "colonne « defar_fichier.produit_sha256 » absente (text)", "colonne « defar_fichier.produit_code » absente (text)",
                "colonne « defar_fichier.specimen » absente (boolean)", "index « ix_defar_fichier_produit_code » absent", "colonne « defar_approbation.auteur_declare » absente (text)", "colonne « defar_approbation.definition » absente (text)",
                "index « ix_defar_approbation_etapes » absent", "index « ix_defar_notification_boite » absent", "index « ix_defar_notification_non_lues » absent",
                "colonne « defar_echec.rejeu_demande_le » absente (timestamptz)", "colonne « defar_echec.rejoue_le » absente (timestamptz)", "table « defar_historique » absente",
                "table « defar_compteur » absente", "table « defar_courriel » absente", "table « defar_remplacement » absente", "table « defar_modification » absente", "table « defar_reprise » absente", "table « defar_reprise_ligne » absente", "table « defar_version » absente"),
                VerificationDeLaBase.verifier(jdbc, Schema.de(modele)).ecarts());
        jdbc.update("INSERT INTO defar_utilisateur (login, libelle, roles, premiere_connexion, derniere_connexion) VALUES"
                + " ('moussa', 'Moussa Exemple', '[]', now(), now()), ('fatou', 'Fatou Exemple', '[]', now(), now())");
        UUID approuvee = UUID.randomUUID();
        UUID rejetee = UUID.randomUUID();
        UUID annulee = UUID.randomUUID();
        UUID ouverte = UUID.randomUUID();
        // Approuvé : deux accords, la troisième étape passée à son ouverture (sans openedAt).
        circuit(approuvee, "approved", "fatou", "2026-03-02T10:00:00Z", "2026-03-01T08:00:00Z", "["
                + etape("Chef de service", "approved", "moussa", "2026-03-01T09:00:00Z", "2026-03-01T08:00:00Z") + ", "
                + etape("Gestionnaire des salles", "approved", "fatou", "2026-03-02T10:00:00Z", null) + ", "
                + etape("Directeur", "skipped", null, null, null) + "]");
        // Rejeté à la deuxième étape par un login absent de l'annuaire.
        circuit(rejetee, "rejected", "inconnu", "2026-03-04T11:00:00Z", "2026-03-03T08:00:00Z", "["
                + etape("Chef de service", "approved", "moussa", "2026-03-03T09:00:00Z", "2026-03-03T08:00:00Z") + ", "
                + etape("Gestionnaire des salles", "rejected", "inconnu", "2026-03-04T11:00:00Z", "2026-03-03T09:00:00Z") + ", "
                + etape("Directeur", "waiting", null, null, null) + "]");
        // Annulé pendant la première étape : seule la clôture.
        circuit(annulee, "cancelled", "awa", "2026-03-05T12:00:00Z", "2026-03-05T08:00:00Z", "["
                + etape("Chef de service", "cancelled", null, null, "2026-03-05T08:00:00Z") + "]");
        // Ouvert : non repris.
        circuit(ouverte, "open", null, null, "2026-03-06T08:00:00Z", "["
                + etape("Chef de service", "approved", "moussa", "2026-03-06T09:00:00Z", "2026-03-06T08:00:00Z") + ", "
                + etape("Gestionnaire des salles", "pending", null, null, "2026-03-06T09:00:00Z") + "]");

        Migration migration = Migration.suivante(modele, 5, modele, Renommages.AUCUN, "v1, historique des actes");
        assertEquals(List.of(), migration.aDecider());
        assertEquals(List.of(ReconstitutionDesCircuits.REMARQUE), migration.aSavoir());
        assertTrue(migration.sql().contains("CREATE TABLE \"defar_historique\" (\n"), migration.sql());
        assertTrue(migration.sql().contains("-- SELECT count(*) FROM \"defar_historique\" WHERE \"source\" = 'reconstitue';"), migration.sql());
        jdbc.execute(migration.sql());
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(modele));
        assertEquals(List.of(), verification.ecarts());

        List<Map<String, Object>> lignes = jdbc.queryForList("SELECT enregistrement, sorte, to_char(instant AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI') AS instant,"
                + " par, par_libelle, transition, circuit, etape, etape_rang, issue, to_char(etape_ouverte_le AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI') AS ouverte,"
                + " libelles::text AS libelles, valeurs, source FROM defar_historique ORDER BY rang");
        assertEquals(List.of(
                List.of(approuvee, "step", "2026-03-01T09:00", "moussa", "Moussa Exemple", "", 1, "approved", "2026-03-01T08:00",
                        "{\"stepLabel\": \"Chef de service\", \"circuitLabel\": \"Validation d'une réservation\"}"),
                List.of(approuvee, "step", "2026-03-02T10:00", "fatou", "Fatou Exemple", "", 2, "approved", "2026-03-01T09:00",
                        "{\"stepLabel\": \"Gestionnaire des salles\", \"circuitLabel\": \"Validation d'une réservation\"}"),
                List.of(approuvee, "step", "2026-03-02T10:00", "", "Système", "", 3, "skipped", "2026-03-02T10:00",
                        "{\"stepLabel\": \"Directeur\", \"circuitLabel\": \"Validation d'une réservation\"}"),
                List.of(approuvee, "closed", "2026-03-02T10:00", "fatou", "Fatou Exemple", "soumettre", 0, "approved", "",
                        "{\"circuitLabel\": \"Validation d'une réservation\"}"),
                List.of(rejetee, "step", "2026-03-03T09:00", "moussa", "Moussa Exemple", "", 1, "approved", "2026-03-03T08:00",
                        "{\"stepLabel\": \"Chef de service\", \"circuitLabel\": \"Validation d'une réservation\"}"),
                List.of(rejetee, "step", "2026-03-04T11:00", "inconnu", "inconnu", "", 2, "rejected", "2026-03-03T09:00",
                        "{\"stepLabel\": \"Gestionnaire des salles\", \"circuitLabel\": \"Validation d'une réservation\"}"),
                List.of(rejetee, "closed", "2026-03-04T11:00", "inconnu", "inconnu", "rejeter", 0, "rejected", "",
                        "{\"circuitLabel\": \"Validation d'une réservation\"}"),
                List.of(annulee, "closed", "2026-03-05T12:00", "awa", "awa", "", 0, "cancelled", "",
                        "{\"circuitLabel\": \"Validation d'une réservation\"}")),
                lignes.stream().map(l -> List.of(l.get("enregistrement"), l.get("sorte"), l.get("instant"), vide(l.get("par")), l.get("par_libelle"),
                        vide(l.get("transition")), l.get("etape_rang") == null ? 0 : l.get("etape_rang"), l.get("issue"), vide(l.get("ouverte")),
                        l.get("libelles"))).toList());
        assertTrue(lignes.stream().allMatch(l -> "reconstitue".equals(l.get("source")) && l.get("valeurs") == null && l.get("etape") == null
                && "circuit-validation".equals(l.get("circuit"))), "ni valeur ni nom d'étape (les étapes de gestion-salles n'en ont pas)");
    }

    @Test
    void uneBaseDejaEnVersion6NeReconstituePasDeuxFois() {
        Modele modele = Versions.de("gestion-salles").charger();
        Migration migration = Migration.suivante(modele, Schema.VERSION_SYSTEME, modele, Renommages.AUCUN, "v1");
        assertTrue(migration.vide(), migration.sql());
        assertEquals(List.of(), migration.aSavoir());
    }

    @Test
    void unMembreRenommeRenommeLesClesDesValeursDeLHistorique() {
        Modele v1 = Versions.de("gestion-salles").charger();
        // L'attribut exigé par « rejeter » ; « Commentaire » (le libellé) ne change pas : le renommage est sensible à la casse.
        Modele v2 = Versions.de("gestion-salles").version("0.2.0").renommer("commentaire", "motif").charger();
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        UUID type = UUID.randomUUID();
        UUID salle = UUID.randomUUID();
        UUID reservation = UUID.randomUUID();
        jdbc.update("INSERT INTO reservations_type_salle (id, code, libelle) VALUES (?, 'REUNION', 'Réunion')", type);
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite, localisation) VALUES (?, 'Baobab', ?, 12, 'Bâtiment A')", salle, type);
        jdbc.update("INSERT INTO reservations_reservation (id, objet, statut, commentaire, salle_id) VALUES (?, 'Comité', 'REJETEE', 'Salle trop grande', ?)",
                reservation, salle);
        jdbc.update("INSERT INTO defar_historique (id, entite, enregistrement, sorte, instant, par, par_libelle, transition, etat_depart, etat_arrivee, libelles,"
                + " valeurs, source) VALUES (gen_random_uuid(), ?, ?, 'transition', now(), 'moussa', 'Moussa Exemple', 'rejeter', 'SOUMISE', 'REJETEE',"
                + " '{\"transitionLabel\": \"Rejeter\", \"fromLabel\": \"Soumise\", \"toLabel\": \"Rejetée\"}', '{\"commentaire\": \"Salle trop grande\"}', 'engine')",
                ENTITE, reservation);

        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2,
                Versions.trace("membre", "reservations", "Reservation", "commentaire", "motif"), "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        assertTrue(migration.sql().contains("ALTER TABLE \"reservations_reservation\" RENAME COLUMN \"commentaire\" TO \"motif\";\n"), migration.sql());
        assertTrue(migration.sql().contains("UPDATE \"defar_historique\" SET \"valeurs\" = (SELECT jsonb_object_agg(CASE \"k\" WHEN 'commentaire' THEN 'motif'"
                + " ELSE \"k\" END, \"v\") FROM jsonb_each(\"valeurs\") AS \"x\"(\"k\", \"v\")) WHERE \"entite\" = 'reservations:Reservation'"
                + " AND (\"valeurs\" - ARRAY['commentaire']) <> \"valeurs\";\n"), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());

        // Le journal servi par le moteur du modèle nouveau garde le motif, sous le nom nouveau.
        Moteur moteur = new Moteur(v2, new Magasin(jdbc, new DataSourceTransactionManager(source), v2), new Ilots(List.of()), MoteurDeProcessus::new, null);
        MoteurDeProcessus processus = (MoteurDeProcessus) moteur.processus();
        Map<?, ?> servi = processus.historique(Session.SYSTEME, ENTITE, reservation.toString(), null, null, null, null);
        Map<?, ?> entree = (Map<?, ?>) ((List<?>) servi.get("items")).get(0);
        assertEquals(Map.of("motif", "Salle trop grande"), entree.get("values"), entree.toString());
        assertEquals(Map.of("motif", "Salle trop grande"), processus.observerHistorique(ENTITE, reservation.toString()).get(0).get("values"));
    }

    private static Object vide(Object valeur) {
        return valeur == null ? "" : valeur;
    }
}
