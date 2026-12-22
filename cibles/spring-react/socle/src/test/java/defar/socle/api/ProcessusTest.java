package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotApprobateur;
import defar.socle.ilots.IlotReaction;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;

/**
 * Le processus de gestion-salles sur PostgreSQL : transitions et ordre de leurs contrôles, circuits
 * d'approbation, tâches, notifications rendues, échéances, événements, réactions et leurs échecs. Les
 * attendus sont ceux du moteur de référence ; la comparaison exhaustive avec lui se fait par
 * {@code outils/comparer-avec-reference.sh}.
 */
class ProcessusTest {

    private static final String R = "/api/data/reservations/Reservation";

    /** Approbateur de test : le responsable de la structure de l'agent, à défaut celui de la structure parente (comme rh-socle:managerOf). */
    @Ilot("rh-socle:rules.managerOf")
    static final class Responsable implements IlotApprobateur {
        @Override
        public Object designer(ContexteIlot contexte) {
            if (!(contexte.params().get("of") instanceof Map<?, ?> agent)) {
                return null;
            }
            Set<Object> vues = new HashSet<>();
            for (Object s = agent.get("structure"); s instanceof Map<?, ?> structure && vues.add(structure.get("id")); s = structure.get("parent")) {
                if (structure.get("responsable") instanceof Map<?, ?> responsable && !Objects.equals(responsable.get("id"), agent.get("id"))) {
                    return responsable;
                }
            }
            return null;
        }
    }

    /**
     * Réaction de test au départ d'un agent : supprime ses brouillons, puis, selon la structure annoncée,
     * échoue après coup (« PANNE » : erreur inattendue ; « REFUS » : refus du contrat).
     */
    @Ilot("reservations:subscriptions.liberer-salles-agent-parti")
    static final class Liberer implements IlotReaction {
        @Override
        public void reagir(ContexteReaction contexte) {
            Map<String, Object> filtre = Map.of("and", List.of(Map.of("==", List.of(Map.of("var", "demandeur.matricule"), contexte.charge().get("matricule"))),
                    Map.of("==", List.of(Map.of("var", "statut"), "BROUILLON"))));
            for (Map<String, Object> brouillon : contexte.donnees().chercher("Reservation", filtre)) {
                contexte.donnees().supprimer("Reservation", (String) brouillon.get("id"));
            }
            if ("PANNE".equals(contexte.charge().get("structure"))) {
                throw new IllegalStateException("panne simulée");
            }
            if ("REFUS".equals(contexte.charge().get("structure"))) {
                throw Probleme.invalide(List.of(Probleme.erreur("matricule", "rule", "refus simulé")));
            }
        }
    }

    private static SocleDeTest socle;
    private String baobab;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of(new Responsable(), new Liberer())));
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
        baobab = socle.id("reservations:Salle", "Baobab");
    }

    // ---------------------------------------------------------------- outils

    private String reservation(String persona, String objet, String debut, String fin, int participants) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", objet);
        corps.put("debut", debut);
        corps.put("fin", fin);
        corps.put("participants", participants);
        corps.put("salle", baobab);
        Reponse creee = socle.appeler("POST", R, persona, corps);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        return (String) valeur(creee, "id");
    }

    private Reponse transition(String persona, String id, String nom, Object corps) {
        return socle.appeler("POST", R + "/" + id + "/transitions/" + nom, persona, corps);
    }

    private Reponse reussie(String persona, String id, String nom, Object corps) {
        Reponse reponse = transition(persona, id, nom, corps);
        assertEquals(200, reponse.statut(), () -> Json.ecrire(reponse.corps()));
        return reponse;
    }

    private List<?> attendus(String id) {
        return (List<?>) valeur(socle.appeler("POST", "/api/essai/observer", null, Map.of("entity", "reservations:Reservation", "id", id, "paths", List.of())), "awaiting");
    }

    /** Notifications du journal à partir d'un rang, en « destinataire → modèle ». */
    private List<String> notifiees(int depuis) {
        return items(socle.lire("/api/essai/notifications", null, Map.of("depuis", String.valueOf(depuis)))).stream()
                .map(n -> ((Map<?, ?>) n).get("to") + " → " + ((Map<?, ?>) n).get("template")).toList();
    }

    private int nombre(String journal) {
        return ((Number) valeur(socle.lire("/api/essai/" + journal, null), "total")).intValue();
    }

    // ---------------------------------------------------------------- transitions

    @Test
    void lesControlesDUneTransitionSuiventLOrdreDuContrat() {
        String id = reservation("awa", "Revue", "2027-01-11T09:00", "2027-01-11T10:30", 8);
        refus(transition("awa", "00000000-0000-4000-8000-00000000ffff", "soumettre", null), 404, "not-found", null);
        refus(transition("awa", id, "inconnue", null), 404, "not-found", "« inconnue » n'est pas une transition de « Reservation »");
        refus(transition("awa", id, "valider", null), 409, "transition-not-available", "« Valider » n'est pas possible dans l'état « Brouillon »");
        refus(transition("fatou", id, "soumettre", null), 403, "transition-forbidden", "vous ne pouvez pas déclencher « Soumettre » sur « Revue »");
        refus(transition("awa", id, "soumettre", Map.of("_version", 99)), 409, "conflict", null);
        refus(transition("awa", id, "soumettre", Map.of("values", Map.of("commentaire", "non"))), 400, "bad-request",
                "« commentaire » n'est pas attendu par la transition « Soumettre »");
        assertEquals(200, socle.appeler("PATCH", R + "/" + id, "awa", Map.of("participants", 30)).statut());
        Reponse garde = transition("awa", id, "soumettre", null);
        refus(garde, 409, "transition-not-available", null);
        assertEquals("reservations:capaciteMax", valeur(garde, "errors.0.rule"));
        assertEquals("rule", valeur(garde, "errors.0.code"));
        assertEquals(List.of(), valeur(socle.lire(R + "/" + id, "awa"), "_allowed.transitions"));
    }

    @Test
    void unMotifExigeEstObligatoireEtUnEtatNonModifiableBloqueLesEcritures() {
        String id = reservation("awa", "Revue", "2027-01-11T09:00", "2027-01-11T10:30", 8);
        reussie("awa", id, "soumettre", null);
        refus(socle.appeler("PATCH", R + "/" + id, "awa", Map.of("objet", "Autre")), 409, "not-editable", "« Revue » ne se modifie plus dans son état actuel");
        refus(socle.appeler("DELETE", R + "/" + id, "awa", null), 409, "not-editable", "« Revue » ne se supprime plus dans son état actuel");
        Reponse sansMotif = transition("fatou", id, "rejeter", null);
        refus(sansMotif, 422, "validation", "« Commentaire » est obligatoire pour « Rejeter »");
        assertEquals("commentaire", valeur(sansMotif, "errors.0.path"));
        assertEquals("required", valeur(sansMotif, "errors.0.code"));
        Reponse rejetee = reussie("fatou", id, "rejeter", Map.of("values", Map.of("commentaire", "Salle en travaux")));
        assertEquals("REJETEE", valeur(rejetee, "statut"));
        assertEquals("Salle en travaux", valeur(rejetee, "commentaire"));
        assertEquals(List.of(), attendus(id), "le circuit est fermé");
    }

    @Test
    void chaqueTransitionIndisponibleDitPourquoiSansRienDevoilerDePlus() {
        String id = reservation("awa", "Revue", "2027-01-11T09:00", "2027-01-11T10:30", 30);
        Map<?, ?> garde = (Map<?, ?>) valeur(socle.lire(R + "/" + id, "awa"), "_allowed.unavailable.soumettre");
        Reponse refus = transition("awa", id, "soumettre", null);
        assertEquals(Map.of("code", "condition", "message", valeur(refus, "detail"), "rule", "reservations:capaciteMax"), garde);
        // Fatou n'a pas le rôle demandeur : la garde n'est pas évaluée pour elle.
        assertEquals(Map.of("code", "forbidden", "message", "Vous ne pouvez pas déclencher « Soumettre »"),
                valeur(socle.lire(R + "/" + id, "fatou"), "_allowed.unavailable.soumettre"));
        assertEquals(200, socle.appeler("PATCH", R + "/" + id, "awa", Map.of("participants", 8)).statut());
        reussie("awa", id, "soumettre", null);
        Map<?, ?> vue = (Map<?, ?>) valeur(socle.lire(R + "/" + id, "awa"), "_allowed");
        assertEquals(List.of("annuler"), vue.get("transitions"));
        assertEquals(Map.of("soumettre", Map.of("code", "state", "message", "Impossible dans l'état « Soumise »"),
                "valider", Map.of("code", "approval", "message", "En attente d'approbation : « Chef de service »"),
                "rejeter", Map.of("code", "forbidden", "message", "Vous ne pouvez pas déclencher « Rejeter »")), vue.get("unavailable"));
        assertTrue(((List<?>) valeur(socle.lire(R + "/" + id, "moussa"), "_allowed.transitions")).contains("valider"));
    }

    @Test
    void uneTransitionSeValideABlancSansRienChanger() {
        String id = reservation("awa", "Revue", "2027-01-11T09:00", "2027-01-11T10:30", 8);
        reussie("awa", id, "soumettre", null);
        int notifications = nombre("notifications");
        int evenements = nombre("evenements");
        Object version = valeur(socle.lire(R + "/" + id, "fatou"), "_version");
        String chemin = R + "/" + id + "/transitions/rejeter/validate";
        Reponse sansMotif = socle.appeler("POST", chemin, "fatou", null);
        assertEquals(200, sansMotif.statut());
        assertEquals("commentaire", valeur(sansMotif, "errors.0.path"));
        assertEquals("required", valeur(sansMotif, "errors.0.code"));
        assertEquals(Map.of("errors", List.of()), socle.appeler("POST", chemin, "fatou", Map.of("values", Map.of("commentaire", "Salle en travaux"))).corps());
        assertEquals(Map.of("errors", List.of()), socle.appeler("POST", R + "/" + id + "/transitions/valider/validate", "moussa", null).corps());
        Reponse apres = socle.lire(R + "/" + id, "fatou");
        assertEquals("SOUMISE", valeur(apres, "statut"));
        assertEquals(version, valeur(apres, "_version"));
        assertEquals(List.of("A002"), attendus(id), "l'accord à blanc n'a pas fait avancer le circuit");
        assertEquals(notifications, nombre("notifications"));
        assertEquals(evenements, nombre("evenements"));
        refus(socle.appeler("POST", chemin, "awa", null), 403, "transition-forbidden", null);
        refus(socle.appeler("POST", R + "/" + id + "/transitions/soumettre/validate", "awa", null), 409, "transition-not-available", null);
        refus(socle.appeler("POST", R + "/" + id + "/transitions/inconnue/validate", "fatou", null), 404, "not-found", null);
    }

    // ---------------------------------------------------------------- circuits d'approbation

    @Test
    void unCircuitSequentielVaDuChefDeServiceAuGestionnaire() {
        String id = reservation("awa", "Revue", "2027-01-11T09:00", "2027-01-11T10:30", 8);
        int notifications = nombre("notifications");
        Reponse soumise = reussie("awa", id, "soumettre", null);
        assertEquals("SOUMISE", valeur(soumise, "statut"));
        assertEquals(List.of("A002"), attendus(id));
        assertEquals(List.of("A002 → approval-requested"), notifiees(notifications));

        // L'approbateur voit l'enregistrement, peut décider, et a une tâche.
        Reponse vue = socle.lire(R + "/" + id, "moussa");
        assertEquals(200, vue.statut());
        assertEquals(true, valeur(vue, "_approval.canDecide"));
        assertEquals("pending", valeur(vue, "_approval.steps.0.status"));
        assertEquals("Moussa Fall", valeur(vue, "_approval.steps.0.approvers.0.label"));
        assertEquals("waiting", valeur(vue, "_approval.steps.1.status"));
        assertTrue(((List<?>) valeur(vue, "_allowed.transitions")).contains("valider"));
        Reponse taches = socle.lire("/api/tasks", "moussa");
        assertEquals(2, items(taches).size(), "la réservation et le point projet des données d'essai");
        assertEquals(2, valeur(socle.lire("/api/tasks/count", "moussa"), "count"));
        assertEquals(0, valeur(socle.lire("/api/tasks/count", "awa"), "count"));
        Map<?, ?> notification = (Map<?, ?>) items(socle.lire("/api/notifications", "moussa")).get(0);
        assertEquals("Votre décision est attendue : Revue", notification.get("subject"));
        assertEquals("Étape « Chef de service » — Réservation « Revue ».", notification.get("body"));
        // Par son identifiant (lien d'un courriel) : même forme que la liste, au destinataire seul.
        String unique = "/api/notifications/" + notification.get("id");
        assertEquals(notification, socle.lire(unique, "moussa").corps());
        refus(socle.lire(unique, "awa"), 404, "not-found", "notification inconnue");
        refus(socle.lire("/api/notifications/inconnue", "moussa"), 404, "not-found", "notification inconnue");

        refus(transition("fatou", id, "valider", null), 403, "transition-forbidden", null);
        reussie("moussa", id, "valider", null);
        assertEquals(List.of("A003"), attendus(id));
        Reponse validee = reussie("fatou", id, "valider", null);
        assertEquals("VALIDEE", valeur(validee, "statut"));
        assertEquals(List.of(), attendus(id));
        assertNull(valeur(validee, "_approval"));

        // Le demandeur est prévenu, dates écrites dans la langue et le fuseau de l'application.
        Map<?, ?> prevenu = (Map<?, ?>) items(socle.lire("/api/notifications", "awa")).get(0);
        assertEquals("Votre réservation « Revue » est validée", prevenu.get("subject"));
        assertEquals("La salle Baobab vous est réservée du 11/01/2027 09:00 au 11/01/2027 10:30.", prevenu.get("body"));
        List<?> evenements = items(socle.lire("/api/essai/evenements", null));
        Map<?, ?> dernier = (Map<?, ?>) evenements.get(evenements.size() - 1);
        assertEquals("reservations:ReservationValidee", dernier.get("event"));
        assertEquals(id, dernier.get("record"));
        assertEquals("Baobab", ((Map<?, ?>) dernier.get("payload")).get("salle"));
    }

    @Test
    void leDemandeurNEstJamaisSonPropreApprobateurEtUneEtapeSansApprobateurEstPassee() {
        String id = reservation("ibrahima", "Séminaire", "2027-01-13T09:00", "2027-01-13T10:00", 4);
        reussie("ibrahima", id, "soumettre", null);
        // Le directeur n'a pas de chef : l'étape du chef de service est passée.
        assertEquals(List.of("A003"), attendus(id));
        Reponse vue = socle.lire(R + "/" + id, "fatou");
        assertEquals("skipped", valeur(vue, "_approval.steps.0.status"));
    }

    @Test
    void uneRelanceSuitChaqueDelaiEcouleEtLaTacheEstEnRetard() {
        String id = reservation("awa", "Revue", "2027-01-11T09:00", "2027-01-11T10:30", 8);
        reussie("awa", id, "soumettre", null);
        int notifications = nombre("notifications");
        socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "P2DT1H"));
        assertEquals(List.of("A002 → approval-reminder", "A002 → approval-reminder"), notifiees(notifications),
                "le point projet des données d'essai et la nouvelle réservation");
        assertEquals(true, valeur(socle.lire("/api/tasks", "moussa"), "items.0.late"));
        // Échéance de l'étape (docs/conception-suivi-contrat.md, E3) : la même dans la tâche et dans _approval, après since.
        Reponse vue = socle.lire(R + "/" + id, "moussa");
        assertEquals(List.of("label", "status", "since", "dueAt", "late", "approvers"),
                new java.util.ArrayList<>(((Map<?, ?>) valeur(vue, "_approval.steps.0")).keySet()));
        assertEquals(true, valeur(vue, "_approval.steps.0.late"));
        assertEquals(java.time.Instant.parse((String) valeur(vue, "_approval.steps.0.since")).plus(java.time.Duration.ofDays(2)),
                java.time.Instant.parse((String) valeur(vue, "_approval.steps.0.dueAt")));
        assertTrue(valeur(vue, "_approval.run") instanceof String);
        assertEquals(1, valeur(vue, "_approval.round"));
        boolean trouvee = false;
        for (Object t : (List<?>) valeur(socle.lire("/api/tasks", "moussa"), "items")) {
            Map<?, ?> tache = (Map<?, ?>) t;
            if (id.equals(((Map<?, ?>) tache.get("record")).get("id"))) {
                assertEquals(valeur(vue, "_approval.steps.0.dueAt"), tache.get("dueAt"));
                trouvee = true;
            }
        }
        assertTrue(trouvee);
        socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "PT1H"));
        assertEquals(2, notifiees(notifications).size(), "pas de nouvelle relance avant le délai suivant");
    }

    // ---------------------------------------------------------------- notifications

    @Test
    void uneNotificationSeMarqueLueParSonDestinataireSeulement() {
        String id = reservation("awa", "Revue", "2027-01-11T09:00", "2027-01-11T10:30", 8);
        reussie("awa", id, "soumettre", null);
        assertEquals(1, valeur(socle.lire("/api/notifications/count", "moussa"), "count"));
        String notification = (String) valeur(socle.lire("/api/notifications", "moussa"), "items.0.id");
        refus(socle.appeler("POST", "/api/notifications/" + notification + "/read", "awa", null), 404, "not-found", "notification inconnue");
        assertEquals(204, socle.appeler("POST", "/api/notifications/" + notification + "/read", "moussa", null).statut());
        assertEquals(0, valeur(socle.lire("/api/notifications/count", "moussa"), "count"));
        assertEquals(1, items(socle.lire("/api/notifications", "moussa")).size());
        assertEquals(0, items(socle.lire("/api/notifications", "moussa", Map.of("unread", "true"))).size());
    }

    // ---------------------------------------------------------------- événements et réactions

    @Test
    void uneReactionEcritDansLaTransactionDeLaLivraison() {
        long brouillons = brouillonsDAwa();
        assertTrue(brouillons > 0);
        Reponse emis = socle.appeler("POST", "/api/essai/evenement", null, Map.of("event", "rh-socle:AgentParti", "payload", Map.of("matricule", "A001", "structure", "ETU")));
        assertEquals(202, emis.statut());
        assertEquals(0, brouillonsDAwa());
        assertEquals(0, nombre("echecs"));
    }

    @Test
    void uneReactionQuiEchoueEstAnnuleeSeuleEtSonEchecEstConsigne() {
        long brouillons = brouillonsDAwa();
        socle.appeler("POST", "/api/essai/evenement", null, Map.of("event", "rh-socle:AgentParti", "payload", Map.of("matricule", "A001", "structure", "PANNE")));
        assertEquals(brouillons, brouillonsDAwa(), "les suppressions de la réaction sont annulées");
        Map<?, ?> panne = (Map<?, ?>) items(socle.lire("/api/essai/echecs", null)).get(0);
        assertEquals("reservations:liberer-salles-agent-parti", panne.get("subscription"));
        assertEquals("rh-socle:AgentParti", panne.get("event"));
        assertEquals("internal", panne.get("code"));
        assertEquals("panne simulée", panne.get("message"));

        socle.appeler("POST", "/api/essai/evenement", null, Map.of("event", "rh-socle:AgentParti", "payload", Map.of("matricule", "A001", "structure", "REFUS")));
        Map<?, ?> refus = (Map<?, ?>) items(socle.lire("/api/essai/echecs", null, Map.of("depuis", "1"))).get(0);
        assertEquals("validation", refus.get("code"));
        assertEquals("refus simulé", valeur(refus, "errors.0.message"));
        assertEquals(2, nombre("evenements"));
    }

    @Test
    void laSuppressionDUnAgentEmetSonEvenementDeCycleDeVie() {
        // Un agent sans réservation ; aucun persona n'administre les agents : la suppression se fait au nom du système.
        socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("given", List.of(Map.of("entity", "rh-socle:Agent",
                "rows", List.of(Map.of("matricule", "A009", "nomComplet", "Omar Sy", "email", "omar.sy@exemple.org", "structure", "LOG"))))));
        String omar = socle.id("rh-socle:Agent", "A009");
        socle.moteur.ecriture().supprimer(Session.SYSTEME, "rh-socle:Agent", omar);
        Map<?, ?> ev = (Map<?, ?>) items(socle.lire("/api/essai/evenements", null)).get(0);
        assertEquals("rh-socle:AgentParti", ev.get("event"));
        assertEquals(Map.of("matricule", "A009", "structure", "LOG"), ev.get("payload"));
        assertEquals(omar, ev.get("record"));
    }

    @Test
    void lesPartiesFourniesParLeMoteurNeSontPasAImplementer() {
        List<?> elements = items(socle.lire("/api/essai/non-implementes", null)).stream().map(i -> ((Map<?, ?>) i).get("element")).toList();
        assertTrue(!elements.contains("business-lifecycle:rules.awaitingDecision"), elements::toString);
    }

    private long brouillonsDAwa() {
        Map<String, String> requete = Map.of("filter", Json.ecrire(Map.of("==", List.of(Map.of("var", "statut"), "BROUILLON"))));
        return ((Number) valeur(socle.lire(R, "awa", requete), "total")).longValue();
    }
}
