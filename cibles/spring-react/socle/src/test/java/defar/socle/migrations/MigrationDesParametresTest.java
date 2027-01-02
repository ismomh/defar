package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Schema;
import defar.socle.modele.Modele;

/**
 * Paramètres applicatifs d'une version du modèle à la suivante (docs/conception-parametres.md, section 12 et
 * décision 9), sur PostgreSQL : chaque cas part d'une base du modèle de test {@code parametres} avec des
 * valeurs en service, applique la migration écrite et regarde les valeurs et leur journal. Aucun cas ne
 * demande de décision.
 */
class MigrationDesParametresTest {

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

    private static Versions parametres() {
        return Versions.de("parametres");
    }

    /** Définition d'un paramètre dans une version du modèle. */
    private static Map<String, Object> definition(Map<String, Object> modele, String ref) {
        return Versions.objet(Versions.objet(modele, "settings"), ref);
    }

    /** Base du modèle {@code v1} où des paramètres ont une valeur en service (version 1, posée par fatou), et un changement au journal. */
    private void baseAvecValeurs(Modele v1, Map<String, String> valeurs) {
        jdbc.execute(Migration.initiale(Schema.de(v1), "v1").sql());
        valeurs.forEach((ref, valeur) -> {
            String[] cle = ref.split(":");
            jdbc.update("INSERT INTO defar_parametre (module, nom, valeur, est_defaut, version, modifie_par, modifie_le) VALUES (?, ?, ?::jsonb, false, 1, 'fatou', now())",
                    cle[0], cle[1], valeur);
            jdbc.update("INSERT INTO defar_parametre_journal (id, module, nom, modifie_le, modifie_par, avant, apres, retour_au_defaut)"
                    + " VALUES (gen_random_uuid(), ?, ?, now(), 'fatou', NULL, ?::jsonb, false)", cle[0], cle[1], valeur);
        });
    }

    private Map<String, Object> ligne(String module, String nom) {
        return jdbc.queryForMap("SELECT valeur::text AS valeur, est_defaut, version, modifie_par FROM defar_parametre WHERE module = ? AND nom = ?", module, nom);
    }

    private void conforme(Modele modele) {
        VerificationDeLaBase verification = VerificationDeLaBase.verifier(jdbc, Schema.de(modele));
        assertEquals(List.of(), verification.ecarts(), "écarts");
        assertEquals(List.of(), verification.avertissements(), "avertissements");
    }

    @Test
    void uneBaseEnVersion4RecoitLesTablesDesParametresSansDecision() {
        Modele modele = Versions.de("gestion-salles").charger();
        jdbc.execute(Migration.initiale(Schema.de(modele, 4), "v1, socle des primitives").sql());
        assertEquals(List.of("colonne « defar_fichier.produit_document » absente (text)", "colonne « defar_fichier.produit_enregistrement » absente (text)",
                "colonne « defar_fichier.produit_sha256 » absente (text)", "colonne « defar_fichier.produit_code » absente (text)",
                "colonne « defar_fichier.specimen » absente (boolean)", "index « ix_defar_fichier_produit_code » absent", "colonne « defar_approbation.auteur_declare » absente (text)", "colonne « defar_approbation.definition » absente (text)",
                "index « ix_defar_approbation_etapes » absent", "index « ix_defar_notification_boite » absent", "index « ix_defar_notification_non_lues » absent",
                "colonne « defar_echec.rejeu_demande_le » absente (timestamptz)", "colonne « defar_echec.rejoue_le » absente (timestamptz)", "table « defar_parametre » absente",
                "table « defar_parametre_journal » absente", "table « defar_historique » absente",
                "table « defar_compteur » absente", "table « defar_courriel » absente", "table « defar_remplacement » absente", "table « defar_modification » absente", "table « defar_reprise » absente", "table « defar_reprise_ligne » absente", "table « defar_version » absente"),
                VerificationDeLaBase.verifier(jdbc, Schema.de(modele)).ecarts());
        Migration suivante = Migration.suivante(Schema.de(modele, 4), Schema.de(modele), "v1, socle des paramètres");
        assertEquals(List.of(), suivante.aDecider());
        assertTrue(suivante.sql().contains("CREATE TABLE \"defar_parametre\" (\n"), suivante.sql());
        jdbc.execute(suivante.sql());
        conforme(modele);
    }

    @Test
    void unDefautChangeNeChangePasLaBaseEtLeDit() {
        Modele v1 = parametres().charger();
        Modele v2 = parametres().version("0.2.0").avec(m -> definition(m, "reservations:seuilGrandeReunion").put("default", 60)).charger();
        baseAvecValeurs(v1, Map.of("reservations:seuilGrandeReunion", "80"));
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertTrue(migration.vide(), migration.sql());
        assertEquals(List.of("défaut du paramètre applicatif « reservations:seuilGrandeReunion » passé de 50 à 60 : la valeur change en service s'il est à son défaut"),
                migration.aSavoir());
        assertEquals("80", ligne("reservations", "seuilGrandeReunion").get("valeur"), "la valeur en service reste");
    }

    @Test
    void desBornesResserreesRamenentAuDefautLesValeursQuiNeConviennentPlusEtLeJournalisent() {
        Modele v1 = parametres().charger();
        Modele v2 = parametres().version("0.2.0").avec(m -> {
            definition(m, "reservations:plafondParticipants").put("max", 500);
            definition(m, "reservations:seuilGrandeReunion").put("min", 40);
            // Type changé : de booléen en entier.
            definition(m, "reservations:validationRenforcee").putAll(Map.of("type", "integer", "default", 0, "min", 0, "max", 3));
        }).charger();
        baseAvecValeurs(v1, Map.of("reservations:plafondParticipants", "400", "reservations:seuilGrandeReunion", "30",
                "reservations:validationRenforcee", "true", "reservations:participantsMinPlanning", "5"));
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertEquals(List.of(), migration.aDecider());
        assertEquals(6, migration.automatiques(), migration.sql());
        assertEquals(List.of(
                "paramètre applicatif « reservations:seuilGrandeReunion » : définition resserrée (integer, au moins 40, au plus 500) ; une valeur en service"
                        + " qui ne lui convient plus revient au défaut (50), journalisé « Système »",
                "paramètre applicatif « reservations:plafondParticipants » : définition resserrée (integer, au moins 1, au plus 500) ; une valeur en service"
                        + " qui ne lui convient plus revient au défaut (200), journalisé « Système »",
                "défaut du paramètre applicatif « reservations:validationRenforcee » passé de false à 0 : la valeur change en service s'il est à son défaut",
                "paramètre applicatif « reservations:validationRenforcee » : définition resserrée (integer, au moins 0, au plus 3) ; une valeur en service"
                        + " qui ne lui convient plus revient au défaut (0), journalisé « Système »"), migration.aSavoir());
        assertTrue(migration.sql().contains("-- Paramètres applicatifs : renommages tracés, et valeurs en service devenues invalides ou laissées par un paramètre retiré ramenées au défaut"), migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);

        // 30 < 40 : revenu au défaut, version incrémentée, auteur effacé ; 400 ≤ 500 : gardé ; true n'est pas un entier : revenu au défaut.
        assertEquals(Map.of("est_defaut", true, "version", 2), Map.of("est_defaut", ligne("reservations", "seuilGrandeReunion").get("est_defaut"),
                "version", ligne("reservations", "seuilGrandeReunion").get("version")));
        assertEquals(null, ligne("reservations", "seuilGrandeReunion").get("valeur"));
        assertEquals(null, ligne("reservations", "seuilGrandeReunion").get("modifie_par"));
        assertEquals("400", ligne("reservations", "plafondParticipants").get("valeur"));
        assertEquals(1, ligne("reservations", "plafondParticipants").get("version"));
        assertEquals(true, ligne("reservations", "validationRenforcee").get("est_defaut"));
        assertEquals("5", ligne("reservations", "participantsMinPlanning").get("valeur"));
        // Journal : une ligne du système par valeur ramenée au défaut, avant la valeur, après le nouveau défaut.
        assertEquals(List.of(
                Map.of("nom", "seuilGrandeReunion", "avant", "30", "apres", "50", "retour_au_defaut", true),
                Map.of("nom", "validationRenforcee", "avant", "true", "apres", "0", "retour_au_defaut", true)),
                jdbc.queryForList("SELECT nom, avant::text AS avant, apres::text AS apres, retour_au_defaut FROM defar_parametre_journal"
                        + " WHERE modifie_par IS NULL ORDER BY nom"));
        // Rejouée sur une base déjà migrée (valeurs valides), elle ne change plus rien.
        int journal = jdbc.queryForObject("SELECT count(*) FROM defar_parametre_journal", Integer.class);
        jdbc.execute(migration.sql());
        assertEquals(journal, jdbc.queryForObject("SELECT count(*) FROM defar_parametre_journal", Integer.class));
    }

    @Test
    void desBornesElargiesNeDemandentRien() {
        Modele v1 = parametres().charger();
        Modele v2 = parametres().version("0.2.0").avec(m -> {
            definition(m, "reservations:plafondParticipants").put("max", 2000);
            definition(m, "reservations:participantsMinPlanning").putAll(Map.of("type", "decimal"));
        }).charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertTrue(migration.vide(), migration.sql());
        assertEquals(List.of(), migration.aSavoir());
    }

    @Test
    void unCodeRetireDeLEnumerationRameneAuDefaut() {
        Modele v1 = parametres().charger();
        // Le paramètre désigne une autre énumération, sans le code en service.
        Modele v2 = parametres().version("0.2.0").avec(m -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> enums = Versions.objet(m, "enums");
            enums.put("reservations:StatutMisEnAvant", Map.of("module", "reservations", "name", "StatutMisEnAvant", "label", "Statut mis en avant",
                    "values", List.of(Map.of("code", "SOUMISE", "label", "Soumise"), Map.of("code", "VALIDEE", "label", "Validée"))));
            definition(m, "reservations:statutMisEnAvant").put("enum", "reservations:StatutMisEnAvant");
        }).charger();
        baseAvecValeurs(v1, Map.of("reservations:statutMisEnAvant", "\"ANNULEE\""));
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        assertEquals(List.of("paramètre applicatif « reservations:statutMisEnAvant » : définition resserrée (codes SOUMISE, VALIDEE) ; une valeur en"
                + " service qui ne lui convient plus revient au défaut (\"SOUMISE\"), journalisé « Système »"), migration.aSavoir());
        jdbc.execute(migration.sql());
        assertEquals(true, ligne("reservations", "statutMisEnAvant").get("est_defaut"));
    }

    @Test
    void unRenommageTraceGardeLaValeurEtSonJournal() {
        Modele v1 = parametres().charger();
        Modele v2 = parametres().version("0.2.0").renommer("reservations:seuilPreparation", "reservations:seuilLogistique").charger();
        assertTrue(v2.parametres().containsKey("reservations:seuilLogistique"));
        baseAvecValeurs(v1, Map.of("reservations:seuilPreparation", "30"));
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2,
                Versions.trace("parametre", "reservations", null, "seuilPreparation", "seuilLogistique"), "v2");
        assertEquals(List.of(), migration.aDecider());
        assertEquals(List.of(), migration.aSavoir());
        assertEquals(List.of("paramètre applicatif « reservations:seuilPreparation » renommé « reservations:seuilLogistique » (test)"), migration.renommages());
        // Effacement d'une éventuelle ligne laissée sous le nom d'arrivée, puis renommage de la valeur et de son journal.
        assertEquals(3, migration.automatiques());
        assertTrue(migration.sql().contains("--   paramètre applicatif « reservations:seuilPreparation » renommé « reservations:seuilLogistique » (test)\n"),
                migration.sql());
        jdbc.execute(migration.sql());
        conforme(v2);
        assertEquals("30", ligne("reservations", "seuilLogistique").get("valeur"));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM defar_parametre WHERE nom = 'seuilPreparation'", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM defar_parametre_journal WHERE nom = 'seuilLogistique'", Integer.class));
    }

    @Test
    void sansTraceUnRenommageEstUnRetraitEtUnAjoutLaValeurEstGardeeEtIgnoree() {
        Modele v1 = parametres().charger();
        Modele v2 = parametres().version("0.2.0").renommer("reservations:seuilPreparation", "reservations:seuilLogistique").charger();
        baseAvecValeurs(v1, Map.of("reservations:seuilPreparation", "30"));
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2, Renommages.AUCUN, "v2");
        // Le nom d'arrivée est un paramètre ajouté : une valeur laissée sous ce nom reviendrait au défaut (aucune ici).
        assertEquals(2, migration.automatiques(), migration.sql());
        assertEquals(List.of("paramètre applicatif « reservations:seuilPreparation » retiré : sa valeur en service, s'il en a une, reste dans la base"
                + " (defar_parametre) et n'est plus lue", "paramètre applicatif « reservations:seuilLogistique » ajouté : une valeur laissée sous ce nom par une"
                + " version antérieure du modèle, s'il en reste une, revient au défaut (20), journalisé « Système »"), migration.aSavoir());
        jdbc.execute(migration.sql());
        assertEquals("30", ligne("reservations", "seuilPreparation").get("valeur"));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM defar_parametre WHERE nom = 'seuilLogistique'", Integer.class));
    }

    /** Le modèle {@code parametres} sans le paramètre {@code ref} (définition et droit du gestionnaire). */
    private static Versions sans(Versions versions, String ref) {
        return versions.avec(m -> {
            Versions.objet(m, "settings").remove(ref);
            Versions.objet(Versions.objet(Versions.objet(m, "moduleRoles"), "reservations:gestionnaire"), "settings").remove(ref);
        });
    }

    /**
     * Un paramètre retiré garde sa ligne (section 12) ; revenu plus tard sous le même nom avec une autre
     * définition, sa vieille valeur ne doit pas reparaître (décision 9) : la migration qui l'ajoute ramène au
     * défaut, journalisé « Système », une valeur laissée sous ce nom (relecture de l'étape 3).
     */
    @Test
    void unParametreRetirePuisRevenuNeRetrouvePasSaVieilleValeur() {
        Modele b = parametres().charger();
        Modele a = sans(parametres().version("0.2.0"), "reservations:validationRenforcee").charger();
        Modele c = parametres().version("0.3.0").avec(m -> definition(m, "reservations:validationRenforcee")
                .putAll(Map.of("type", "integer", "default", 0, "min", 0, "max", 3))).charger();
        baseAvecValeurs(b, Map.of("reservations:validationRenforcee", "true", "reservations:plafondParticipants", "400"));
        jdbc.execute(Migration.suivante(b, Schema.VERSION_SYSTEME, a, Renommages.AUCUN, "v2").sql());
        Migration retour = Migration.suivante(a, Schema.VERSION_SYSTEME, c, Renommages.AUCUN, "v3");
        assertEquals(List.of(), retour.aDecider());
        assertEquals(2, retour.automatiques(), retour.sql());
        assertEquals(List.of("paramètre applicatif « reservations:validationRenforcee » ajouté : une valeur laissée sous ce nom par une version antérieure"
                + " du modèle, s'il en reste une, revient au défaut (0), journalisé « Système »"), retour.aSavoir());
        jdbc.execute(retour.sql());
        conforme(c);
        assertEquals(Map.of("valeur", "null", "est_defaut", true, "version", 2), Map.of(
                "valeur", String.valueOf(ligne("reservations", "validationRenforcee").get("valeur")),
                "est_defaut", ligne("reservations", "validationRenforcee").get("est_defaut"),
                "version", ligne("reservations", "validationRenforcee").get("version")));
        assertEquals(List.of(Map.of("avant", "true", "apres", "0", "retour_au_defaut", true)),
                jdbc.queryForList("SELECT avant::text AS avant, apres::text AS apres, retour_au_defaut FROM defar_parametre_journal"
                        + " WHERE nom = 'validationRenforcee' AND modifie_par IS NULL"));
        assertEquals("400", ligne("reservations", "plafondParticipants").get("valeur"), "les autres valeurs restent");
        // Rejouée, elle ne change plus rien.
        int journal = jdbc.queryForObject("SELECT count(*) FROM defar_parametre_journal", Integer.class);
        jdbc.execute(retour.sql());
        assertEquals(journal, jdbc.queryForObject("SELECT count(*) FROM defar_parametre_journal", Integer.class));
    }

    /**
     * Un renommage tracé vers le nom d'un paramètre retiré dont la ligne est restée : la ligne laissée sous ce
     * nom est effacée avant le renommage (sinon la clé primaire refuse l'{@code UPDATE} et la migration échoue
     * au déploiement) ; la valeur renommée est gardée (relecture de l'étape 3).
     */
    @Test
    void unRenommageTraceVersLeNomDUnParametreRetireReussit() {
        Modele b = parametres().charger();
        Versions sansAncien = sans(parametres().version("0.2.0"), "reservations:validationRenforcee");
        Modele a = sansAncien.charger();
        Modele c = sansAncien.copie().version("0.3.0").renommer("reservations:seuilPreparation", "reservations:validationRenforcee").charger();
        assertTrue(c.parametres().containsKey("reservations:validationRenforcee"));
        baseAvecValeurs(b, Map.of("reservations:validationRenforcee", "true", "reservations:seuilPreparation", "30"));
        jdbc.execute(Migration.suivante(b, Schema.VERSION_SYSTEME, a, Renommages.AUCUN, "v2").sql());
        Migration migration = Migration.suivante(a, Schema.VERSION_SYSTEME, c,
                Versions.trace("parametre", "reservations", null, "seuilPreparation", "validationRenforcee"), "v3");
        assertEquals(List.of(), migration.aDecider());
        assertEquals(List.of("paramètre applicatif « reservations:seuilPreparation » renommé « reservations:validationRenforcee » (test)"), migration.renommages());
        jdbc.execute(migration.sql());
        conforme(c);
        assertEquals("30", ligne("reservations", "validationRenforcee").get("valeur"));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM defar_parametre WHERE nom = 'validationRenforcee'", Integer.class));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM defar_parametre WHERE nom = 'seuilPreparation'", Integer.class));
    }

    @Test
    void unRenommageTraceAmbiguEstEcarte() {
        Modele v1 = parametres().charger();
        // Le nouveau nom existe déjà dans l'ancien modèle.
        Modele v2 = parametres().version("0.2.0").charger();
        Migration migration = Migration.suivante(v1, Schema.VERSION_SYSTEME, v2,
                Versions.trace("parametre", "reservations", null, "seuilPreparation", "seuilGrandeReunion"), "v2");
        assertTrue(migration.vide());
        assertEquals(List.of("renommage tracé du paramètre applicatif « reservations:seuilPreparation » en « reservations:seuilGrandeReunion » écarté :"
                + " « reservations:seuilGrandeReunion » existait déjà (test)"), migration.aSavoir());
    }

    @Test
    void laTraceLueParLOutilGardeLesRenommagesDeParametres(@TempDir Path dossier) throws Exception {
        Path fichier = dossier.resolve("renommages.json");
        Files.writeString(fichier, "{\"format\":\"defar-renommages/1\",\"renommages\":["
                + "{\"genre\":\"regle\",\"module\":\"reservations\",\"ancien\":\"a\",\"nouveau\":\"b\"},"
                + "{\"genre\":\"parametre\",\"module\":\"reservations\",\"ancien\":\"seuilPreparation\",\"nouveau\":\"seuilLogistique\",\"source\":\"p3\"}]}",
                StandardCharsets.UTF_8);
        assertEquals(List.of(new Renommages.Operation("parametre", "reservations", null, "seuilPreparation", "seuilLogistique", "p3")),
                Renommages.lire(fichier).operations());
        Files.writeString(fichier, "{\"format\":\"defar-renommages/1\",\"renommages\":[{\"genre\":\"parametre\",\"module\":\"reservations\",\"ancien\":\"x\"}]}",
                StandardCharsets.UTF_8);
        assertThrows(IllegalArgumentException.class, () -> Renommages.lire(fichier));
    }
}
