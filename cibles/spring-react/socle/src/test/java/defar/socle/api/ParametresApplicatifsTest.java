package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotReaction;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;

/**
 * Paramètres applicatifs sur le socle (docs/conception-parametres.md, étape 3 ; docs/contrat-api.md,
 * « Paramètres applicatifs »), sur le modèle de test {@code parametres} : gestion-salles et neuf paramètres
 * écrits par le gestionnaire (fatou), dont un lu par le filtre d'une liste et un par la condition d'un
 * abonnement. Routes et refus dans l'ordre du contrat, journal, réinitialisation de l'essai, métadonnées et
 * OpenAPI identiques à celles du moteur de référence, valeur liée dans un filtre, deux premiers {@code PUT}
 * simultanés, deux instances, valeur changée entre deux réactions d'un même lot.
 */
class ParametresApplicatifsTest {

    private static final String S = "/api/settings";
    private static final String PLAFOND = S + "/reservations/plafondParticipants";
    private static final String MIN_PLANNING = S + "/reservations/participantsMinPlanning";
    private static final String SEUIL = S + "/reservations/seuilPreparation";
    private static final String R = "/api/data/reservations/Reservation";

    /** Ce que la réaction au départ d'un agent a lu du seuil de préparation, avant puis après sa modification par un autre. */
    private static final List<Object> LUES = new ArrayList<>();
    private static SocleDeTest socle;

    /**
     * Réaction au départ d'un agent, retouchée pour l'essai : elle lit le seuil de préparation, le fait changer
     * par fatou dans une autre transaction (une autre requête), le relit, puis émet un événement
     * ReservationValidee dont l'abonnement preparer-salle lit ce seuil : seconde réaction du même lot.
     */
    @Ilot("reservations:subscriptions.liberer-salles-agent-parti")
    static final class SeuilChangeEnCoursDeLot implements IlotReaction {
        @Override
        public void reagir(ContexteReaction contexte) {
            if (!"SEUIL".equals(contexte.charge().get("structure"))) {
                return;
            }
            LUES.add(socle.moteur.parametres().valeursCourantes().get("reservations:seuilPreparation"));
            Reponse changee = CompletableFuture.supplyAsync(() -> socle.appeler("PUT", SEUIL, "fatou", Map.of("value", 40))).join();
            assertEquals(200, changee.statut(), () -> Json.ecrire(changee.corps()));
            LUES.add(socle.moteur.parametres().valeursCourantes().get("reservations:seuilPreparation"));
            socle.moteur.processus().emettre("reservations:ReservationValidee",
                    Map.of("objet", "Grand oral", "participants", 30, "debut", "2027-01-20T09:00:00Z", "fin", "2027-01-20T10:00:00Z"), null);
        }
    }

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("parametres", Modeles.parametres(), new Ilots(List.of(new SeuilChangeEnCoursDeLot())));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        LUES.clear();
    }

    private static Map<String, Object> corps(Object... paires) {
        Map<String, Object> corps = new LinkedHashMap<>();
        for (int i = 0; i < paires.length; i += 2) {
            corps.put((String) paires[i], paires[i + 1]);
        }
        return corps;
    }

    private static Object ressource(String chemin) {
        try (InputStream flux = ParametresApplicatifsTest.class.getResourceAsStream(chemin)) {
            return Json.lire(flux);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Object json(Reponse reponse) {
        return Json.lire(Json.ecrire(reponse.corps()));
    }

    private static int nombre(Object valeur) {
        return ((Number) valeur).intValue();
    }

    // ---------------------------------------------------------------- capacité, métadonnées, OpenAPI

    @Test
    void leSocleConnaitLaCapaciteEtLitLesDefinitionsEtLesDroits() {
        Modele modele = socle.moteur.modele();
        assertEquals(List.of("changes/1", "settings/1"), modele.capacites());
        assertEquals(List.of("reservations:seuilGrandeReunion", "reservations:plafondParticipants", "reservations:participantsMinPlanning",
                "reservations:validationRenforcee", "reservations:statutMisEnAvant", "reservations:seuilPreparation", "reservations:ouverturePlanning",
                "reservations:tarifParticipant", "reservations:niveauDAlerte"), List.copyOf(modele.parametres().keySet()));
        assertEquals("write", modele.rolesDeModule().get("reservations:gestionnaire").parametres().get("reservations:plafondParticipants"));
        assertEquals(Map.of(), modele.rolesDeModule().get("reservations:demandeur").parametres());
    }

    @Test
    void metaEtOpenApiSontCeuxDuMoteurDeReferencePourChaquePersona() {
        for (String persona : List.of("awa", "moussa", "fatou", "ibrahima", "mariama")) {
            assertEquals(ressource("/defar/parametres/meta/" + persona + ".json"), json(socle.lire("/api/meta/app", persona)), "meta de " + persona);
            assertEquals(ressource("/defar/parametres/openapi/" + persona + ".json"), json(socle.lire("/api/openapi.json", persona)), "OpenAPI de " + persona);
        }
        assertEquals(9, ((List<?>) valeur(socle.lire("/api/meta/app", "fatou"), "settings")).size());
        assertEquals(List.of(), valeur(socle.lire("/api/meta/app", "awa"), "settings"));
        // L'énumération d'un paramètre est servie même qu'aucun membre ne la cite, après les autres (page /parametres du client).
        Map<?, ?> enums = (Map<?, ?>) valeur(socle.lire("/api/meta/app", "awa"), "enums");
        assertEquals("reservations:NiveauDAlerte", List.copyOf(enums.keySet()).get(enums.size() - 1));
    }

    @Test
    void sansParametreLesRoutesLaCleEtLesCheminsNExistentPas() {
        try (SocleDeTest salles = SocleDeTest.gestionSalles(new Ilots(List.of()))) {
            refus(salles.lire(S, "fatou"), 404, "not-found", "chemin inconnu : /api/settings");
            refus(salles.appeler("PUT", PLAFOND, "fatou", Map.of("value", 1)), 404, "not-found", null);
            assertFalse(((Map<?, ?>) salles.lire("/api/meta/app", "fatou").corps()).containsKey("settings"));
            assertNull(((Map<?, ?>) valeur(salles.lire("/api/openapi.json", "fatou"), "paths")).get("/api/settings"));
            refus(salles.appeler("POST", "/api/essai/reinitialiser", null, Map.of("settings", Map.of("reservations:plafondParticipants", 10))), 400,
                    "bad-request", "settings : paramètre applicatif inconnu : reservations:plafondParticipants");
        }
    }

    // ---------------------------------------------------------------- lecture et écriture

    @Test
    void toutUtilisateurConnecteLitLesValeursEditableSelonLeDroit() {
        Reponse awa = socle.lire(S, "awa");
        assertEquals(200, awa.statut());
        assertEquals(Json.lire("{\"id\":\"reservations:seuilGrandeReunion\",\"module\":\"reservations\",\"name\":\"seuilGrandeReunion\","
                + "\"label\":\"Participants au-delà desquels une réunion est grande\",\"type\":\"integer\",\"default\":50,\"min\":1,\"max\":500,"
                + "\"unit\":\"participants\",\"value\":50,\"isDefault\":true,\"editable\":false,\"_version\":0}"), Json.lire(Json.ecrire(items(awa).get(0))));
        assertEquals("reservations:StatutReservation", valeur(awa, "items.4.enum"));
        assertTrue(items(socle.lire(S, "fatou")).stream().allMatch(p -> Boolean.TRUE.equals(((Map<?, ?>) p).get("editable"))));
        refus(socle.lire(S, null), 401, "unauthenticated", null);
    }

    @Test
    void lesRefusSuiventLOrdreDuContrat() {
        refus(socle.appeler("PUT", S + "/reservations/absent", "awa", Map.of("value", 1)), 404, "not-found", "paramètre applicatif inconnu : reservations:absent");
        refus(socle.appeler("PUT", PLAFOND, "awa", List.of(1)), 400, "bad-request", "le corps de la requête est un objet JSON");
        refus(socle.appeler("PUT", PLAFOND, "fatou", null), 400, "bad-request", "le corps de la requête est un objet JSON");
        refus(socle.appeler("PUT", PLAFOND, "awa", corps("value", 9999, "_version", 7)), 403, "forbidden",
                "vous ne pouvez pas modifier le paramètre « Participants au plus par réservation »");
        refus(socle.appeler("DELETE", PLAFOND, "awa", null), 403, "forbidden", null);
        refus(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 9999, "_version", 7)), 409, "conflict",
                "le paramètre « Participants au plus par réservation » a été modifié entre-temps (version 0, reçue 7)");
        refus(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 10, "_version", "0")), 409, "conflict", null);
        refus(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 0)), 422, "validation", "« Participants au plus par réservation » doit être au moins 1");
        refus(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 1001)), 422, "validation", "« Participants au plus par réservation » doit être au plus 1000");
        refus(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 1.5)), 422, "validation", "« Participants au plus par réservation » attend un nombre entier, pas 1.5");
        refus(socle.appeler("PUT", PLAFOND, "fatou", Map.of()), 422, "validation", "« Participants au plus par réservation » attend un nombre entier, pas undefined");
        Reponse unite = socle.appeler("PUT", S + "/reservations/seuilGrandeReunion", "fatou", corps("value", 501));
        refus(unite, 422, "validation", "« Participants au-delà desquels une réunion est grande » doit être au plus 500 participants");
        assertEquals(List.of(Map.of("path", "value", "code", "range", "message", "« Participants au-delà desquels une réunion est grande » doit être au plus 500 participants")),
                valeur(unite, "errors"));
        refus(socle.appeler("PUT", S + "/reservations/statutMisEnAvant", "fatou", corps("value", "?")), 422, "validation",
                "« Statut mis en avant » : « ? » n'est pas une valeur possible (BROUILLON, SOUMISE, VALIDEE, REJETEE, ANNULEE)");
        refus(socle.appeler("PUT", S + "/reservations/validationRenforcee", "fatou", corps("value", "oui")), 422, "validation",
                "« Validation renforcée » attend un booléen (true ou false), pas \"oui\"");
        // Rien n'a été écrit : ni valeur, ni ligne verrouillée laissée derrière, ni journal.
        assertEquals(0, socle.moteur.magasin().jdbc().queryForObject("SELECT count(*) FROM defar_parametre", Integer.class));
        assertEquals(0, socle.moteur.magasin().jdbc().queryForObject("SELECT count(*) FROM defar_parametre_journal", Integer.class));
    }

    @Test
    void modifierRevenirAuDefautEtLeJournal() {
        Reponse modifie = socle.appeler("PUT", PLAFOND, "fatou", corps("value", 1000, "_version", 0));
        assertEquals(200, modifie.statut(), () -> Json.ecrire(modifie.corps()));
        assertEquals(Map.of("value", 1000, "isDefault", false, "_version", 1), Map.of("value", nombre(valeur(modifie, "value")),
                "isDefault", valeur(modifie, "isDefault"), "_version", nombre(valeur(modifie, "_version"))));
        // Même valeur : 200 sans écriture ni journal.
        assertEquals(1, nombre(valeur(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 1000.0, "_version", 1)), "_version")));
        assertEquals(2, nombre(valeur(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 300)), "_version")));
        refus(socle.appeler("DELETE", PLAFOND, "fatou", corps("_version", 1)), 409, "conflict", null);
        Reponse defaut = socle.appeler("DELETE", PLAFOND, "fatou", corps("_version", 2));
        assertEquals(Map.of("value", 200, "isDefault", true, "_version", 3), Map.of("value", nombre(valeur(defaut, "value")),
                "isDefault", valeur(defaut, "isDefault"), "_version", nombre(valeur(defaut, "_version"))));
        // Déjà au défaut : sans écriture ; corps absent admis.
        assertEquals(3, nombre(valeur(socle.appeler("DELETE", PLAFOND, "fatou", null), "_version")));
        // Jamais changé : le retour au défaut ne laisse pas de ligne.
        assertEquals(0, nombre(valeur(socle.appeler("DELETE", MIN_PLANNING, "fatou", Map.of()), "_version")));
        assertEquals(0, socle.moteur.magasin().jdbc().queryForObject("SELECT count(*) FROM defar_parametre WHERE nom = 'participantsMinPlanning'", Integer.class));

        Reponse journal = socle.lire(PLAFOND + "/history", "fatou");
        assertEquals(200, journal.statut());
        assertEquals(3, nombre(valeur(journal, "total")));
        assertEquals(Json.lire("[{\"at\":\"2027-01-04T08:00:00Z\",\"by\":{\"login\":\"A003\",\"label\":\"Fatou Ndiaye\"},\"before\":300,\"after\":200,\"reset\":true},"
                + "{\"at\":\"2027-01-04T08:00:00Z\",\"by\":{\"login\":\"A003\",\"label\":\"Fatou Ndiaye\"},\"before\":1000,\"after\":300,\"reset\":false},"
                + "{\"at\":\"2027-01-04T08:00:00Z\",\"by\":{\"login\":\"A003\",\"label\":\"Fatou Ndiaye\"},\"before\":200,\"after\":1000,\"reset\":false}]"),
                Json.lire(Json.ecrire(valeur(journal, "items"))));
        assertEquals(300, nombre(valeur(socle.lire(PLAFOND + "/history", "fatou", Map.of("size", "1", "page", "2")), "items.0.after")));
        refus(socle.lire(PLAFOND + "/history", "awa"), 403, "forbidden", "vous ne pouvez pas consulter le journal du paramètre « Participants au plus par réservation »");
        refus(socle.lire(S + "/reservations/absent/history", "fatou"), 404, "not-found", null);
    }

    /**
     * Date bornée et montant (relecture de l'étape 3) : la suite de requêtes de {@code parite.json}, jouée par le
     * moteur de référence à la génération (outils/modele-parametres.mjs), est rejouée dans le même ordre ; chaque
     * statut et chaque réponse (une liste par ses enregistrements affichés) sont ceux de la référence : refus
     * {@code format} et {@code range}, bornes comprises, version, journal, filtre lié en SQL, réinitialisation.
     */
    @Test
    @SuppressWarnings("unchecked")
    void dateBorneeEtMontantRendentCeQueRendLaReference() {
        List<Map<String, Object>> parite = (List<Map<String, Object>>) ressource("/defar/parametres/parite.json");
        assertEquals(40, parite.size());
        int rang = 0;
        for (Map<String, Object> attendu : parite) {
            rang++;
            Map<String, String> requete = attendu.get("requete") instanceof Map<?, ?> r ? (Map<String, String>) r : Map.of();
            Reponse reponse = socle.appeler((String) attendu.get("methode"), (String) attendu.get("chemin"), (String) attendu.get("persona"), attendu.get("corps"), requete);
            String quoi = rang + ". " + attendu.get("methode") + " " + attendu.get("chemin") + " " + Json.ecrire(attendu.get("corps"));
            assertEquals(nombre(attendu.get("statut")), reponse.statut(), () -> quoi + " → " + Json.ecrire(reponse.corps()));
            if (attendu.containsKey("affiches")) {
                assertEquals(attendu.get("affiches"), items(reponse).stream().map(e -> ((Map<?, ?>) e).get("_display")).toList(), quoi);
            } else if (attendu.containsKey("reponse")) {
                assertEquals(attendu.get("reponse"), json(reponse), quoi);
            }
        }
    }

    /**
     * Un nombre que JSON.parse ne lit pas en valeur finie (au-delà de Double.MAX_VALUE) est refusé en
     * {@code format}, écrit {@code null} comme le fait la référence (relecture de l'étape 3), et non jugé sur
     * ses bornes : la référence le lit {@code Infinity}.
     */
    @Test
    void unNombreHorsDeLaPorteeDUnDoubleEstRefuseEnFormatCommeDansLaReference() {
        refus(socle.appeler("PUT", S + "/reservations/tarifParticipant", "fatou", corps("value", new java.math.BigDecimal("1e400"))), 422, "validation",
                "« Tarif par participant » attend un nombre, pas null");
        refus(socle.appeler("PUT", S + "/reservations/tarifParticipant", "fatou", corps("value", new java.math.BigDecimal("-1e400"))), 422, "validation",
                "« Tarif par participant » attend un nombre, pas null");
        refus(socle.appeler("PUT", PLAFOND, "fatou", corps("value", new java.math.BigDecimal("1e400"))), 422, "validation",
                "« Participants au plus par réservation » attend un nombre entier, pas null");
        assertEquals("format", valeur(socle.appeler("PUT", PLAFOND, "fatou", corps("value", new java.math.BigDecimal("1e400"))), "errors.0.code"));
        // À la limite : JSON.parse lit 1.7976931348623158e308 comme Double.MAX_VALUE (fini, hors bornes), 1.7976931348623159e308 comme Infinity.
        assertEquals("range", valeur(socle.appeler("PUT", S + "/reservations/tarifParticipant", "fatou", corps("value", new java.math.BigDecimal("1.7976931348623158e308"))), "errors.0.code"));
        assertEquals("format", valeur(socle.appeler("PUT", S + "/reservations/tarifParticipant", "fatou", corps("value", new java.math.BigDecimal("1.7976931348623159e308"))), "errors.0.code"));
        refus(socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("settings", Map.of("reservations:tarifParticipant", new java.math.BigDecimal("1e400")))), 400,
                "bad-request", "settings : reservations:tarifParticipant : « Tarif par participant » attend un nombre, pas null");
    }

    /**
     * Fixer un paramètre jamais changé à sa valeur par défaut est un changement effectif (isDefault passe à faux,
     * conception section 8) : une entrée de journal où {@code before} et {@code after} sont égaux et
     * {@code reset} faux, la seule forme qui le dise (contrat-api.md) ; le paramètre ne suit plus le défaut.
     */
    @Test
    void fixerAuDefautUnParametreJamaisChangeSeLitAuJournal() {
        Reponse fixe = socle.appeler("PUT", PLAFOND, "fatou", corps("value", 200, "_version", 0));
        assertEquals(Map.of("value", 200, "isDefault", false, "_version", 1), Map.of("value", nombre(valeur(fixe, "value")),
                "isDefault", valeur(fixe, "isDefault"), "_version", nombre(valeur(fixe, "_version"))));
        assertEquals(Json.lire("[{\"at\":\"2027-01-04T08:00:00Z\",\"by\":{\"login\":\"A003\",\"label\":\"Fatou Ndiaye\"},\"before\":200,\"after\":200,\"reset\":false}]"),
                Json.lire(Json.ecrire(valeur(socle.lire(PLAFOND + "/history", "fatou"), "items"))));
        assertEquals(1, nombre(valeur(socle.appeler("PUT", PLAFOND, "fatou", corps("value", 200)), "_version")), "puis inchangé : rien n'est écrit");
    }

    @Test
    void laReinitialisationPoseLesValeursDuScenarioEtVideLeJournal() {
        socle.appeler("PUT", PLAFOND, "fatou", corps("value", 300));
        refus(socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("settings", Map.of("reservations:plafondParticipants", 0))), 400, "bad-request",
                "settings : reservations:plafondParticipants : « Participants au plus par réservation » doit être au moins 1");
        assertEquals(300, nombre(valeur(socle.lire(S, "awa"), "items.1.value")), "une réinitialisation refusée ne change rien");
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("settings", Map.of("reservations:participantsMinPlanning", 10))).statut());
        Reponse lu = socle.lire(S, "fatou");
        assertEquals(200, nombre(valeur(lu, "items.1.value")), "les autres partent du défaut");
        assertEquals(Map.of("value", 10, "_version", 1), Map.of("value", nombre(valeur(lu, "items.2.value")), "_version", nombre(valeur(lu, "items.2._version"))));
        assertEquals(0, nombre(valeur(socle.lire(PLAFOND + "/history", "fatou"), "total")));
        assertEquals(0, nombre(valeur(socle.lire(MIN_PLANNING + "/history", "fatou"), "total")));
    }

    // ---------------------------------------------------------------- effet : filtre, instances, concurrence, lot

    private List<Object> planifiees(Routeur routeur) {
        Reponse liste = routeur.traiter(new Routeur.Appel("GET", R, Map.of("filter", "{\"rule\":\"reservations:reservationsPlanifiees\"}"), null, "fatou"));
        assertEquals(200, liste.statut(), () -> Json.ecrire(liste.corps()));
        return items(liste).stream().<Object>map(r -> ((Map<?, ?>) r).get("objet")).toList();
    }

    @Test
    void leFiltreDUneListeLitLaValeurCouranteLieeDansLaRequete() {
        assertEquals(List.of("Comité de direction", "Point projet SI"), planifiees(socle.routeur));
        assertEquals(200, socle.appeler("PUT", MIN_PLANNING, "fatou", corps("value", 10)).statut());
        assertEquals(List.of("Comité de direction"), planifiees(socle.routeur), "6 participants < 10");
        assertEquals(200, socle.appeler("PUT", MIN_PLANNING, "fatou", corps("value", 41)).statut());
        assertEquals(List.of(), planifiees(socle.routeur));
    }

    @Test
    void deuxInstancesVoientLaMemeValeurSansInvalidation() {
        Routeur autre = socle.autreInstance(new Ilots(List.of()));
        assertEquals(List.of("Comité de direction", "Point projet SI"), planifiees(autre));
        assertEquals(200, autre.traiter(new Routeur.Appel("PUT", MIN_PLANNING, Map.of(), corps("value", 10, "_version", 0), "fatou")).statut());
        assertEquals(List.of("Comité de direction"), planifiees(socle.routeur), "l'instance qui n'a pas écrit lit la valeur de l'autre");
        refus(socle.appeler("PUT", MIN_PLANNING, "fatou", corps("value", 20, "_version", 0)), 409, "conflict", null);
        assertEquals(200, socle.appeler("PUT", MIN_PLANNING, "fatou", corps("value", 20, "_version", 1)).statut());
        assertEquals(20, nombre(valeur(autre.traiter(new Routeur.Appel("GET", S, Map.of(), null, "awa")), "items.2.value")));
    }

    @Test
    void deDeuxPremiersPutSimultanesLeSecondRend409EtJamais500() throws Exception {
        try (Connection tierce = DriverManager.getConnection(BaseDeTest.adresseOuIgnorer())) {
            tierce.setAutoCommit(false);
            try (Statement s = tierce.createStatement()) {
                s.execute("SET search_path TO " + Nommage.citer(socle.schema()));
                // Une première écriture en cours tient la ligne naissante du paramètre : les deux PUT attendent ensemble.
                s.execute("INSERT INTO defar_parametre (module, nom, est_defaut, version) VALUES ('reservations', 'plafondParticipants', true, 0)");
            }
            CompletableFuture<Reponse> premier = CompletableFuture.supplyAsync(() -> socle.appeler("PUT", PLAFOND, "fatou", corps("value", 300, "_version", 0)));
            CompletableFuture<Reponse> second = CompletableFuture.supplyAsync(() -> socle.appeler("PUT", PLAFOND, "fatou", corps("value", 400, "_version", 0)));
            Thread.sleep(500);
            assertFalse(premier.isDone() || second.isDone(), "les deux écritures attendent la ligne");
            tierce.rollback();
            List<Integer> statuts = new ArrayList<>(List.of(premier.get(30, TimeUnit.SECONDS).statut(), second.get(30, TimeUnit.SECONDS).statut()));
            statuts.sort(null);
            assertEquals(List.of(200, 409), statuts, () -> Json.ecrire(premier.join().corps()) + " / " + Json.ecrire(second.join().corps()));
        }
        assertEquals(1, nombre(valeur(socle.lire(PLAFOND + "/history", "fatou"), "total")));
        assertEquals(1, nombre(valeur(socle.lire(S, "fatou"), "items.1._version")));
    }

    @Test
    void uneValeurChangeeEntreDeuxReactionsDUnMemeLotEstLueParLaSeconde() {
        // Témoin : au défaut (20), l'abonnement preparer-salle prévient les gestionnaires d'une réunion de 30 participants.
        assertEquals(202, socle.appeler("POST", "/api/essai/evenement", null, Map.of("event", "reservations:ReservationValidee",
                "payload", Map.of("objet", "Témoin", "participants", 30, "debut", "2027-01-20T09:00:00Z", "fin", "2027-01-20T10:00:00Z"))).statut());
        long temoins = items(socle.lire("/api/essai/notifications", null)).stream().filter(n -> "reservations:preparer-salle".equals(((Map<?, ?>) n).get("template"))).count();
        assertTrue(temoins > 0);

        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        Reponse emis = socle.appeler("POST", "/api/essai/evenement", null, Map.of("event", "rh-socle:AgentParti",
                "payload", Map.of("matricule", "A001", "structure", "SEUIL")));
        assertEquals(202, emis.statut(), () -> Json.ecrire(emis.corps()));
        // Première réaction : une lecture par transaction, la valeur changée par un autre n'y est pas vue.
        assertEquals(List.of(20, 20), LUES.stream().map(ParametresApplicatifsTest::nombre).toList());
        // Seconde réaction du même lot, dans sa transaction : elle lit 40, et 30 participants ne dépassent plus le seuil.
        assertTrue(items(socle.lire("/api/essai/evenements", null)).stream().anyMatch(e -> Json.ecrire(e).contains("Grand oral")),
                "l'événement émis par la première réaction a été livré");
        assertEquals(0, items(socle.lire("/api/essai/notifications", null)).stream()
                .filter(n -> "reservations:preparer-salle".equals(((Map<?, ?>) n).get("template"))).count());
        assertEquals(0, nombre(valeur(socle.lire("/api/essai/echecs", null), "total")));
        assertEquals(40, nombre(valeur(socle.lire(S, "fatou"), "items.5.value")));
    }
}
