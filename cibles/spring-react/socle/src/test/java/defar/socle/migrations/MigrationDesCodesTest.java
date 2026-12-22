package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.modele.Modele;

/**
 * Codes et états renommés d'une version du modèle à la suivante (docs/conception-mise-a-jour.md, M5), sur PostgreSQL :
 * la colonne et sa contrainte, les paramètres en service et leur journal, les états et les valeurs de l'historique.
 */
class MigrationDesCodesTest {

    private static final String ENTITE = "reservations:Reservation";
    private static final String ETATS = "StatutReservation";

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

    /** Base de {@code v1} : une réservation soumise et une en brouillon, un acte à l'historique, un paramètre en service sur la même liste. */
    private void base(Modele v1) {
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        UUID type = UUID.randomUUID();
        UUID salle = UUID.randomUUID();
        UUID soumise = UUID.randomUUID();
        jdbc.update("INSERT INTO reservations_type_salle (id, code, libelle) VALUES (?, 'REUNION', 'Réunion')", type);
        jdbc.update("INSERT INTO reservations_salle (id, nom, type_id, capacite, localisation) VALUES (?, 'Baobab', ?, 12, 'Bâtiment A')", salle, type);
        jdbc.update("INSERT INTO reservations_reservation (id, objet, statut, salle_id) VALUES (?, 'SOUMISE', 'SOUMISE', ?), (gen_random_uuid(), 'Atelier', 'BROUILLON', ?)",
                soumise, salle, salle);
        jdbc.update("INSERT INTO defar_historique (id, entite, enregistrement, sorte, instant, par, par_libelle, transition, etat_depart, etat_arrivee, libelles,"
                + " valeurs, source) VALUES (gen_random_uuid(), ?, ?, 'transition', now(), 'awa', 'Awa Exemple', 'soumettre', 'BROUILLON', 'SOUMISE',"
                + " '{\"toLabel\": \"Soumise\"}', '{\"statut\": \"SOUMISE\", \"objet\": \"SOUMISE\"}', 'engine')", ENTITE, soumise);
        jdbc.update("INSERT INTO defar_parametre (module, nom, valeur, est_defaut, version, modifie_par, modifie_le)"
                + " VALUES ('reservations', 'statutMisEnAvant', '\"SOUMISE\"', false, 1, 'fatou', now())");
        jdbc.update("INSERT INTO defar_parametre_journal (id, module, nom, modifie_le, modifie_par, avant, apres, retour_au_defaut)"
                + " VALUES (gen_random_uuid(), 'reservations', 'statutMisEnAvant', now(), 'fatou', '\"SOUMISE\"', '\"VALIDEE\"', false)");
    }

    @Test
    void unEtatRenommeSuitDansLesEnregistrementsLHistoriqueEtLesParametres() {
        Modele v1 = Versions.de("parametres").charger();
        Modele v2 = Versions.de("parametres").version("0.2.0").renommer("SOUMISE", "DEPOSEE").charger();
        base(v1);
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Versions.traceDuCode(ETATS, "SOUMISE", "DEPOSEE"), "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        assertEquals(List.of("code « SOUMISE » de la liste « reservations:StatutReservation » renommé « DEPOSEE » (test)"), migration.renommages());
        assertEquals(1, migration.aSavoir().size(), migration.aSavoir().toString());
        assertTrue(migration.aSavoir().get(0).startsWith("des codes sont renommés"), migration.aSavoir().toString());
        jdbc.execute(migration.sql());
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(v2));
        assertEquals(List.of(), verification.ecarts());
        assertEquals(List.of(), verification.avertissements());

        // Un texte libre égal au code ne change pas ; seul ce qui porte la liste est repris.
        assertEquals(List.of(Map.of("objet", "Atelier", "statut", "BROUILLON"), Map.of("objet", "SOUMISE", "statut", "DEPOSEE")),
                jdbc.queryForList("SELECT objet, statut FROM reservations_reservation ORDER BY objet"));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("UPDATE reservations_reservation SET statut = 'SOUMISE'"));
        assertEquals(Map.of("etat_depart", "BROUILLON", "etat_arrivee", "DEPOSEE", "statut", "DEPOSEE", "objet", "SOUMISE", "libelle", "Soumise"),
                jdbc.queryForMap("SELECT etat_depart, etat_arrivee, valeurs ->> 'statut' AS statut, valeurs ->> 'objet' AS objet,"
                        + " libelles ->> 'toLabel' AS libelle FROM defar_historique"));
        // La valeur en service est gardée, pas ramenée au défaut.
        assertEquals(Map.of("valeur", "\"DEPOSEE\"", "est_defaut", false, "version", 1),
                jdbc.queryForMap("SELECT valeur::text AS valeur, est_defaut, version FROM defar_parametre"));
        assertEquals(List.of(Map.of("avant", "\"DEPOSEE\"", "apres", "\"VALIDEE\"")),
                jdbc.queryForList("SELECT avant::text AS avant, apres::text AS apres FROM defar_parametre_journal"));
    }

    @Test
    void unCodeRenommeSuitAvecSonEntiteSonMembreEtUnCodeAjoute() {
        Modele v1 = Versions.de("parametres").charger();
        Modele v2 = Versions.de("parametres").version("0.2.0").renommer("SOUMISE", "DEPOSEE").renommer("statut", "etat")
                .renommer(ENTITE, "reservations:Demande").avec(m -> {
                    Map<String, Object> liste = Versions.objet(Versions.objet(m, "enums"), "reservations:" + ETATS);
                    @SuppressWarnings("unchecked")
                    List<Object> valeurs = (List<Object>) liste.get("values");
                    valeurs.add(new LinkedHashMap<>(Map.of("code", "ARCHIVEE", "label", "Archivée")));
                }).charger();
        base(v1);
        List<Renommages.Operation> trace = new java.util.ArrayList<>(Versions.traceDuCode(ETATS, "SOUMISE", "DEPOSEE").operations());
        trace.addAll(Versions.trace("membre", "reservations", "Reservation", "statut", "etat", "entite", "reservations", null, "Reservation", "Demande").operations());
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, new Renommages(trace), "v2");
        assertEquals(List.of(), migration.aDecider(), migration.sql());
        jdbc.execute(migration.sql());
        assertEquals(List.of(), VerificationDeLaBase.verifier(jdbc, Schema.de(v2)).ecarts());
        assertEquals(List.of("BROUILLON", "DEPOSEE"), jdbc.queryForList("SELECT etat FROM reservations_demande ORDER BY etat", String.class));
        assertEquals(Map.of("entite", "reservations:Demande", "etat_arrivee", "DEPOSEE", "etat", "DEPOSEE"),
                jdbc.queryForMap("SELECT entite, etat_arrivee, valeurs ->> 'etat' AS etat FROM defar_historique"));
        jdbc.update("UPDATE reservations_demande SET etat = 'ARCHIVEE'");
    }

    @Test
    void sansTraceOuAvecUneTraceAmbigueUnCodeRetireResteADecider() {
        Modele v1 = Versions.de("parametres").charger();
        Modele v2 = Versions.de("parametres").version("0.2.0").renommer("SOUMISE", "DEPOSEE").charger();
        Migration sansTrace = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertFalse(sansTrace.aDecider().isEmpty());
        // La trace dit VALIDEE, qui existait déjà : écartée, et dite.
        Modele v3 = Versions.de("parametres").version("0.2.0").avec(m -> {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> valeurs = (List<Map<String, Object>>) Versions.objet(Versions.objet(m, "enums"), "reservations:NiveauDAlerte").get("values");
            valeurs.remove(0);
            Versions.objet(Versions.objet(m, "settings"), "reservations:niveauDAlerte").put("default", "HAUT");
        }).charger();
        Migration ambigue = Migration.suivante(v1, Schema.VERSION_SYSTEME, v3, Versions.traceDuCode("NiveauDAlerte", "BAS", "HAUT"), "v3");
        assertEquals(List.of(), ambigue.renommages());
        assertTrue(ambigue.aSavoir().contains("renommage tracé du code « BAS » de la liste « reservations:NiveauDAlerte » en « HAUT » écarté : « HAUT » existait déjà (test)"),
                ambigue.aSavoir().toString());
    }

    @Test
    void laTraceDUnCodeSeLitAvecSaListe(@TempDir Path dossier) throws Exception {
        Path fichier = dossier.resolve("renommages.json");
        String ligne = "{ \"format\": \"defar-renommages/1\", \"renommages\": [ { \"genre\": \"code\", \"module\": \"reservations\", %s\"ancien\": \"A\", \"nouveau\": \"B\" } ] }";
        Files.writeString(fichier, ligne.formatted("\"enumeration\": \"Etat\", "), StandardCharsets.UTF_8);
        assertEquals(List.of(new Renommages.Operation("code", "reservations", null, "Etat", "A", "B", null)), Renommages.lire(fichier).operations());
        Files.writeString(fichier, ligne.formatted(""), StandardCharsets.UTF_8);
        assertThrows(IllegalArgumentException.class, () -> Renommages.lire(fichier));
    }
}
