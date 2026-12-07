package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.Identifiants;
import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotValidation;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * L'API du socle sur PostgreSQL, avec le modèle et le jeu d'essai de gestion-salles : formes des
 * réponses, droits, listes traduites en SQL, écritures et leurs contrôles, erreurs du contrat. Les
 * attendus sont ceux du moteur de référence (mêmes codes, mêmes messages) ; la comparaison exhaustive
 * avec lui se fait par {@code outils/comparer-avec-reference.sh}.
 */
class RouteurTest {

    private static final String R = "/api/data/reservations/Reservation";
    private static final String S = "/api/data/reservations/Salle";
    private static final String T = "/api/data/reservations/TypeSalle";
    private static final String A = "/api/data/rh-socle/Agent";

    /**
     * Validation de test qui lit le magasin : une salle n'accueille qu'une réservation par objet. Elle
     * remplace la règle pasDeChevauchement de l'exemple, dont l'implémentation Java vit avec l'exemple.
     */
    @Ilot("reservations:rules.pasDeChevauchement")
    static final class ObjetUniqueParSalle implements IlotValidation {
        @Override
        public boolean valider(ContexteIlot contexte) {
            Map<String, Object> reservation = contexte.enregistrement();
            if (!(reservation.get("salle") instanceof Map<?, ?> salle)) {
                return true;
            }
            return contexte.donnees().compter("Reservation", Map.of("and", List.of(
                    Map.of("!=", List.of(Map.of("var", "id"), reservation.get("id"))),
                    Map.of("==", List.of(Map.of("var", "salle"), salle.get("id"))),
                    Map.of("==", List.of(Map.of("var", "objet"), reservation.get("objet")))))) == 0;
        }
    }

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.gestionSalles(new Ilots(List.of(new ObjetUniqueParSalle())));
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
    }

    // ---------------------------------------------------------------- outils

    private static List<Object> champ(Reponse reponse, String nom) {
        return items(reponse).stream().<Object>map(item -> ((Map<?, ?>) item).get(nom)).toList();
    }

    private static Map<String, Object> reservation(String objet, String debut, String fin, String salle) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", objet);
        corps.put("debut", debut);
        corps.put("fin", fin);
        corps.put("salle", salle);
        return corps;
    }

    // ---------------------------------------------------------------- mode essai et erreurs du contrat

    @Test
    void leModeEssaiDecritSesPersonasEtSesDonnees() {
        Reponse personas = socle.lire("/api/essai/personas", null);
        assertEquals(List.of("awa", "moussa", "fatou", "ibrahima", "mariama"), List.copyOf(((Map<?, ?>) valeur(personas, "personas")).keySet()));
        assertEquals("A003", valeur(personas, "personas.fatou.login"));
        assertEquals(List.of("agent", "gestionnaire-salles"), valeur(personas, "personas.fatou.roles"));

        Reponse remise = socle.appeler("POST", "/api/essai/reinitialiser", null, Map.of("clock", "2027-02-01T10:00"));
        assertEquals("2027-02-01T10:00:00Z", valeur(remise, "instant"));
        // Mêmes identifiants que sur le moteur de référence : ils se déduisent des données.
        assertEquals(Identifiants.deTexte("reservations:Reservation/ref:comite-direction"), valeur(remise, "refs.comite-direction.id"));
        assertEquals(Identifiants.deTexte("reservations:Salle/cle:Baobab"), socle.id("reservations:Salle", "Baobab"));

        assertEquals(Map.of("instant", "2027-02-01T10:00:00Z", "frozen", true), socle.lire("/api/essai/horloge", null).corps());
        assertEquals("2027-02-02T10:00:00Z", valeur(socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "P1D")), "instant"));
        assertEquals(Map.of("instant", "2027-02-02T10:00:00Z", "frozen", true), socle.lire("/api/essai/horloge", null).corps());
        Map<String, Object> liberer = new LinkedHashMap<>();
        liberer.put("instant", null);
        assertEquals(false, valeur(socle.appeler("POST", "/api/essai/horloge", null, liberer), "frozen"));
        assertEquals(false, valeur(socle.lire("/api/essai/horloge", null), "frozen"));
        refus(socle.appeler("POST", "/api/essai/horloge", null, Map.of("avancer", "demain")), 400, "bad-request", "durée illisible : demain");
        Map<String, Object> observation = new LinkedHashMap<>();
        observation.put("entity", "reservations:Reservation");
        observation.put("id", valeur(remise, "refs.point-projet.id"));
        observation.put("paths", List.of("salle", "duree", "demandeur.structure.code"));
        Reponse observee = socle.appeler("POST", "/api/essai/observer", null, observation);
        assertEquals(true, valeur(observee, "exists"));
        assertEquals("Baobab", valeur(observee, "values.salle.key"));
        assertEquals(0, new BigDecimal("1").compareTo((BigDecimal) valeur(observee, "values.duree")));
        assertEquals("ETU", ((Map<?, ?>) valeur(observee, "values")).get("demandeur.structure.code"));
    }

    @Test
    void lesErreursDuContratOntLaFormeDeLaRfc9457() {
        refus(socle.lire("/api/meta/session", null), 401, "unauthenticated", "authentification requise");
        refus(socle.lire("/api/meta/session", "inconnu"), 401, "unauthenticated", "utilisateur inconnu : inconnu");
        refus(socle.lire("/api/inconnu", "awa"), 404, "not-found", "chemin inconnu : /api/inconnu");
        refus(socle.appeler("DELETE", "/api/meta/public", null, null), 405, "bad-request", "méthode DELETE non admise sur /api/meta/public");
        refus(socle.lire("/api/data/reservations/Inconnue", "awa"), 404, "not-found", "entité inconnue : reservations:Inconnue");
        refus(socle.appeler("POST", S, "fatou", List.of(1)), 400, "bad-request", "le corps de la requête est un objet JSON");
        assertEquals("Requête invalide", valeur(socle.appeler("POST", S, "fatou", List.of(1)), "title"));
    }

    @Test
    void lesMetadonneesNeMontrentQueCeQueLUtilisateurPeutVoir() {
        Reponse publique = socle.lire("/api/meta/public", null);
        assertEquals("essai", valeur(publique, "auth.mode"));
        assertEquals(true, valeur(publique, "trial"));

        Reponse session = socle.lire("/api/meta/session", "fatou");
        assertEquals("A003", valeur(session, "login"));
        assertEquals("Fatou Ndiaye", valeur(session, "label"));
        assertEquals(List.of("reservations:demandeur", "reservations:gestionnaire", "rh-socle:lecteur"), valeur(session, "moduleRoles"));
        assertEquals("Fatou Ndiaye", valeur(session, "record._display"));

        Reponse deFatou = socle.lire("/api/meta/app", "fatou");
        assertEquals("defar-meta/1", valeur(deFatou, "format"));
        Map<?, ?> agent = (Map<?, ?>) valeur(deFatou, "entities.rh-socle:Agent");
        assertFalse(((Map<?, ?>) agent.get("members")).containsKey("email"), "l'adresse est cachée au lecteur RH");
        assertEquals("read", agent.get("access"));
        assertTrue(((Map<?, ?>) valeur(deFatou, "entities.reservations:Reservation")).containsKey("key"), "la clé métier est servie, même vide");

        Map<?, ?> entitesDAwa = (Map<?, ?>) valeur(socle.lire("/api/meta/app", "awa"), "entities");
        assertFalse(entitesDAwa.containsKey("rh-socle:Agent"));
        assertEquals("read", valeur(entitesDAwa, "reservations:Reservation.members.duree.access"));
    }

    // ---------------------------------------------------------------- lecture

    @Test
    void unEnregistrementSeLitSousLaFormeDuContrat() {
        String id = (String) valeur(socle.appeler("POST", "/api/essai/reinitialiser", null, null), "refs.atelier-budget.id");
        Reponse lu = socle.lire(R + "/" + id, "awa");
        assertEquals(200, lu.statut());
        Map<?, ?> enr = (Map<?, ?>) lu.corps();
        assertEquals(List.of("id", "_display", "_version", "_audit", "_allowed", "_approval", "objet", "debut", "fin", "participants", "statut",
                "commentaire", "duree", "salle", "demandeur"), List.copyOf(enr.keySet()));
        assertEquals("Atelier budget", enr.get("_display"));
        assertEquals(1, ((Number) enr.get("_version")).intValue());
        assertEquals(List.of("login", "label"), List.copyOf(((Map<?, ?>) valeur(enr, "_audit.createdBy")).keySet()));
        assertEquals("Système", valeur(enr, "_audit.createdBy.label"));
        assertEquals(null, valeur(enr, "_audit.createdBy.login"));
        assertEquals("2027-01-04T08:00:00Z", valeur(enr, "_audit.createdAt"));
        Map<String, Object> etat = Map.of("code", "state", "message", "Impossible dans l'état « Brouillon »");
        assertEquals(Map.of("update", true, "delete", true, "transitions", List.of("soumettre"),
                "unavailable", Map.of("valider", etat, "rejeter", etat, "annuler", etat)), enr.get("_allowed"));
        assertEquals(List.of("valider", "rejeter", "annuler"), List.copyOf(((Map<?, ?>) valeur(enr, "_allowed.unavailable")).keySet()));
        assertEquals("2027-01-07T14:00:00Z", enr.get("debut"));
        assertEquals(0, new BigDecimal(2).compareTo((BigDecimal) enr.get("duree")));
        assertEquals(Map.of("id", socle.id("reservations:Salle", "Fromager"), "_display", "Fromager"), enr.get("salle"));
    }

    @Test
    void sansDroitSurLEntiteC403SinonC404() {
        String id = (String) valeur(socle.appeler("POST", "/api/essai/reinitialiser", null, null), "refs.atelier-budget.id");
        refus(socle.lire(R + "/" + id, "mariama"), 404, "not-found", "L'enregistrement n'existe pas ou ne vous est pas visible");
        refus(socle.lire(A, "awa"), 403, "forbidden", "vous n'avez pas accès aux agents");
        refus(socle.lire(R + "/pas-un-identifiant", "awa"), 404, "not-found", null);
        // Le lecteur RH ne voit pas l'adresse des agents.
        assertFalse(((Map<?, ?>) socle.lire(A + "/" + socle.id("rh-socle:Agent", "A001"), "fatou").corps()).containsKey("email"));
    }

    @Test
    void laVisibiliteDesRolesSeTraduitEnSql() {
        assertEquals(List.of("Point projet SI", "Atelier budget"), champ(socle.lire(R, "awa"), "objet"));
        assertEquals(2L, ((Number) valeur(socle.lire(R, "awa"), "total")).longValue());
        assertEquals(4L, ((Number) valeur(socle.lire(R, "fatou"), "total")).longValue());
        assertEquals(1L, ((Number) valeur(socle.lire(R, "mariama"), "total")).longValue());
    }

    @Test
    void lesListesSeTrientSeCherchentEtSePaginentDansLaBase() {
        assertEquals(List.of("Teranga", "Flamboyant", "Baobab", "Fromager"), champ(socle.lire(S, "awa", Map.of("sort", "-capacite")), "nom"));
        // Tri d'une relation sur son texte d'affichage, dans l'ordre de la langue.
        assertEquals(List.of("Baobab", "Fromager", "Flamboyant", "Teranga"), champ(socle.lire(S, "awa", Map.of("sort", "-type,nom")), "nom"));
        assertEquals(List.of("Flamboyant", "Teranga"), champ(socle.lire(S, "awa", Map.of("q", "BÂTIMENT b")), "nom"));
        assertEquals(List.of(), champ(socle.lire(S, "awa", Map.of("q", "%")), "nom"));

        Reponse page = socle.lire(S, "awa", Map.of("sort", "nom", "size", "3", "page", "2"));
        assertEquals(List.of("Teranga"), champ(page, "nom"));
        assertEquals(4L, ((Number) valeur(page, "total")).longValue());
        assertEquals(2, ((Number) valeur(page, "page")).intValue());
        assertEquals(3, ((Number) valeur(page, "size")).intValue());
        assertEquals(200, ((Number) valeur(socle.lire(S, "awa", Map.of("size", "500")), "size")).intValue());
        // La première page est la page 1 ; 0, négatif ou illisible : page 1.
        Reponse premiere = socle.lire(S, "awa", Map.of("sort", "nom", "size", "3", "page", "1"));
        for (String illisible : List.of("0", "-2", "x", "0.5", "1e400")) {
            assertEquals(premiere.corps(), socle.lire(S, "awa", Map.of("sort", "nom", "size", "3", "page", illisible)).corps());
        }
        // Taille tronquée ; nulle une fois tronquée, ou non finie (au-delà des doubles) : la taille par défaut, comme la référence.
        assertEquals(20, ((Number) valeur(socle.lire(S, "awa", Map.of("size", "0.5")), "size")).intValue());
        assertEquals(20, ((Number) valeur(socle.lire(S, "awa", Map.of("size", "1e400")), "size")).intValue());
        assertEquals(3, ((Number) valeur(socle.lire(S, "awa", Map.of("size", "3.9")), "size")).intValue());
        assertEquals(1, ((Number) valeur(premiere, "page")).intValue());

        Map<?, ?> restreint = (Map<?, ?>) items(socle.lire(S, "awa", Map.of("sort", "nom", "fields", "nom,type.libelle"))).get(0);
        assertEquals(List.of("id", "_display", "_version", "_audit", "_allowed", "_approval", "nom", "type"), List.copyOf(restreint.keySet()));
        assertEquals("Salle de réunion", valeur(restreint, "type.libelle"));
        // Un chemin qui mène à plusieurs enregistrements est omis (la liste citerait des enregistrements cachés).
        Map<?, ?> reservation = (Map<?, ?>) items(socle.lire(R, "fatou", Map.of("fields", "objet,salle.reservations,salle.nom"))).get(0);
        assertEquals(List.of("id", "_display", "nom"), List.copyOf(((Map<?, ?>) reservation.get("salle")).keySet()));

        refus(socle.lire(S, "awa", Map.of("sort", "inconnu")), 400, "bad-request", "tri : « inconnu » n'est pas un attribut de « Salle »");
    }

    @Test
    void lesFiltresDeLAppelantSontControlesPuisTraduits() {
        assertEquals(List.of("Baobab", "Fromager"), champ(socle.lire(S, "awa", Map.of("filter", "{\"<\":[{\"var\":\"capacite\"},20]}")), "nom"));
        assertEquals(List.of("Flamboyant"), champ(socle.lire(S, "awa", Map.of("filter", "{\"==\":[{\"var\":\"type.code\"},\"FORMATION\"]}")), "nom"));
        refus(socle.lire(S, "awa", Map.of("filter", "{ illisible")), 400, "bad-request", "filter : expression JSON illisible");
        refus(socle.lire(S, "awa", Map.of("filter", "{\"var\":\"inconnu\"}")), 400, "bad-request", "filtre : « inconnu » n'est pas un attribut de « Salle »");
        refus(socle.lire(S, "awa", Map.of("filter", "{\"map\":[[1],{\"var\":\"\"}]}")), 400, "bad-request",
                "filtre : « map » ne peut pas servir dans le filtre d'une liste (docs/expressions.md)");
        refus(socle.lire(A, "fatou", Map.of("filter", "{\"!\":{\"var\":\"email\"}}")), 403, "forbidden", "filtre sur un attribut que vous ne pouvez pas lire : email");
    }

    @Test
    void unEcranDonneSonFiltreSonTriEtSaRecherche() {
        Reponse ecran = socle.lire(S, "fatou", Map.of("screen", "reservations:salle-list"));
        assertEquals(200, ecran.statut());
        refus(socle.lire(S, "awa", Map.of("screen", "reservations:salle-list")), 403, "forbidden", null);
        refus(socle.lire(S, "fatou", Map.of("screen", "reservations:inconnu")), 404, "not-found", "écran inconnu : reservations:inconnu");
    }

    // ---------------------------------------------------------------- écriture

    @Test
    void uneCreationValideRendLEnregistrementEtLAudit() {
        Reponse creee = socle.appeler("POST", R, "awa", reservation("Point d'équipe", "2027-01-11T09:00", "2027-01-11T10:30", socle.id("reservations:Salle", "Baobab")));
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        assertEquals("BROUILLON", valeur(creee, "statut"));
        assertEquals("Awa Diop", valeur(creee, "demandeur._display"));
        assertEquals("2027-01-11T09:00:00Z", valeur(creee, "debut"));
        assertEquals(0, new BigDecimal("1.5").compareTo((BigDecimal) valeur(creee, "duree")));
        assertEquals(Map.of("login", "A001", "label", "Awa Diop"), valeur(creee, "_audit.createdBy"));
        assertEquals(3L, ((Number) valeur(socle.lire(R, "awa"), "total")).longValue());
    }

    @Test
    void uneCreationInvalideRendToutesSesErreursEtNEcritRien() {
        Reponse vide = socle.appeler("POST", R, "awa", Map.of());
        refus(vide, 422, "validation", "4 erreurs");
        assertEquals(List.of("objet", "debut", "fin", "salle"), ((List<?>) valeur(vide, "errors")).stream().map(e -> ((Map<?, ?>) e).get("path")).toList());
        assertEquals("« Objet » est obligatoire", valeur(vide, "errors.0.message"));

        Map<String, Object> malFormee = reservation("Mal formée", "demain", "2027-01-11T10:00", "Baobab");
        malFormee.put("participants", 1.5);
        Reponse format = socle.appeler("POST", R, "awa", malFormee);
        refus(format, 422, "validation", null);
        // Les valeurs mal formées d'abord, puis les autres erreurs (ici, la salle désignée par son nom n'existe pas).
        assertEquals(List.of("debut", "participants", "salle"), ((List<?>) valeur(format, "errors")).stream().map(e -> ((Map<?, ?>) e).get("path")).toList());
        assertEquals("« Participants » : un nombre entier est attendu", valeur(format, "errors.1.message"));
        assertEquals("reference", valeur(format, "errors.2.code"));

        Reponse aLEnvers = socle.appeler("POST", R, "awa", reservation("À l'envers", "2027-01-12T10:00", "2027-01-12T09:00", socle.id("reservations:Salle", "Teranga")));
        refus(aLEnvers, 422, "validation", "La fin doit être après le début");
        assertEquals("after", valeur(aLEnvers, "errors.0.code"));
        assertEquals(2L, ((Number) valeur(socle.lire(R, "awa"), "total")).longValue());
    }

    @Test
    void uneRegleAImplementerRefuseAvecLeMessageDuModele() {
        Reponse doublon = socle.appeler("POST", R, "awa", reservation("Point projet SI", "2027-01-20T10:00", "2027-01-20T11:00", socle.id("reservations:Salle", "Baobab")));
        refus(doublon, 422, "validation", "La salle est déjà réservée sur ce créneau");
        assertEquals("reservations:pasDeChevauchement", valeur(doublon, "errors.0.rule"));
        assertEquals("rule", valeur(doublon, "errors.0.code"));
        // Vérification à blanc : mêmes erreurs, rien n'est écrit.
        Reponse aBlanc = socle.appeler("POST", R + "/validate", "awa", reservation("Point projet SI", "2027-01-20T10:00", "2027-01-20T11:00", socle.id("reservations:Salle", "Baobab")));
        assertEquals(200, aBlanc.statut());
        assertEquals("rule", valeur(aBlanc, "errors.0.code"));
        assertEquals(List.of(), valeur(socle.appeler("POST", R + "/validate", "awa", reservation("Autre", "2027-01-20T10:00", "2027-01-20T11:00", socle.id("reservations:Salle", "Baobab"))), "errors"));
        assertEquals(2L, ((Number) valeur(socle.lire(R, "awa"), "total")).longValue());
    }

    @Test
    void lesMembresDuSystemeNeSeSaisissentPas() {
        Map<String, Object> statut = reservation("Statut", "2027-01-13T10:00", "2027-01-13T11:00", socle.id("reservations:Salle", "Teranga"));
        statut.put("statut", "VALIDEE");
        refus(socle.appeler("POST", R, "awa", statut), 403, "attribute-not-writable", "« Statut » ne se saisit pas");
        refus(socle.appeler("POST", R, "awa", Map.of("inconnu", 1)), 400, "bad-request", "« inconnu » n'est ni un attribut ni une relation de « Reservation »");
        refus(socle.appeler("POST", T, "awa", Map.of("code", "X", "libelle", "X")), 403, "forbidden", "vous ne pouvez pas créer de type de salle");
    }

    @Test
    void uneModificationSuitLeVerrouOptimisteEtLeWorkflow() {
        Map<?, ?> refs = (Map<?, ?>) valeur(socle.appeler("POST", "/api/essai/reinitialiser", null, null), "refs");
        String atelier = (String) valeur(refs, "atelier-budget.id");
        Reponse modifiee = socle.appeler("PATCH", R + "/" + atelier, "awa", Map.of("objet", "Atelier budget 2027", "_version", 1));
        assertEquals(200, modifiee.statut(), () -> Json.ecrire(modifiee.corps()));
        assertEquals(2, ((Number) valeur(modifiee, "_version")).intValue());
        assertEquals(Map.of("login", "A001", "label", "Awa Diop"), valeur(modifiee, "_audit.updatedBy"));
        refus(socle.appeler("PATCH", R + "/" + atelier, "awa", Map.of("objet", "Encore", "_version", 1)), 409, "conflict",
                "cet enregistrement a été modifié entre-temps : rechargez-le");
        // Une réservation soumise ne se modifie plus.
        refus(socle.appeler("PATCH", R + "/" + valeur(refs, "point-projet.id"), "awa", Map.of("objet", "Autre")), 409, "not-editable",
                "« Point projet SI » ne se modifie plus dans son état actuel");
        refus(socle.appeler("PATCH", R + "/" + atelier, "awa", Map.of("demandeur", socle.id("rh-socle:Agent", "A005"))), 403, "attribute-not-writable",
                "« Demandeur » ne se modifie pas");
    }

    @Test
    void laSuppressionEstLogiqueEtRefuseeQuandLEnregistrementSert() {
        refus(socle.appeler("DELETE", S + "/" + socle.id("reservations:Salle", "Teranga"), "fatou", null), 409, "in-use",
                "« Teranga » est utilisé par des réservations");
        Reponse type = socle.appeler("POST", T, "fatou", Map.of("code", "AMPHI", "libelle", "Amphithéâtre"));
        assertEquals(201, type.statut());
        refus(socle.appeler("POST", T, "fatou", Map.of("code", "AMPHI", "libelle", "Autre")), 422, "validation",
                "« Code » : la valeur « AMPHI » est déjà utilisée");
        String id = (String) valeur(type, "id");
        assertEquals(204, socle.appeler("DELETE", T + "/" + id, "fatou", null).statut());
        refus(socle.lire(T + "/" + id, "fatou"), 404, "not-found", null);
        // Supprimé logiquement : le code se réutilise.
        assertEquals(201, socle.appeler("POST", T, "fatou", Map.of("code", "AMPHI", "libelle", "Amphithéâtre")).statut());
    }

    @Test
    void lesValeursParDefautPreparentUnFormulaire() {
        Reponse defauts = socle.lire(R + "/defaults", "awa");
        assertEquals(200, defauts.statut());
        assertEquals("BROUILLON", valeur(defauts, "statut"));
        assertEquals("Awa Diop", valeur(defauts, "demandeur._display"));
        refus(socle.lire(T + "/defaults", "awa"), 403, "forbidden", "vous ne pouvez pas créer de type de salle");
    }

    @Test
    void unFichierSeDeposePuisSeLitParCeuxQuiVoientSonEnregistrement() {
        byte[] contenu = "image".getBytes(StandardCharsets.UTF_8);
        Map<String, Object> depot = new LinkedHashMap<>();
        depot.put("name", "plan.png");
        depot.put("contentType", "image/png");
        depot.put("content", Base64.getEncoder().encodeToString(contenu));
        depot.put("entity", "reservations:Salle");
        depot.put("attribute", "photo");
        Reponse depose = socle.appeler("POST", "/api/files", "fatou", depot);
        assertEquals(201, depose.statut());
        assertEquals(Map.of("id", valeur(depose, "id"), "name", "plan.png", "size", 5L, "contentType", "image/png"), normaliserTaille(depose.corps()));

        Map<String, Object> refuse = new LinkedHashMap<>(depot);
        refuse.put("contentType", "text/plain");
        refus(socle.appeler("POST", "/api/files", "fatou", refuse), 422, "validation", "« Photo » : type de fichier non admis (image/png, image/jpeg)");

        String fichier = (String) valeur(depose, "id");
        refus(socle.lire("/api/files/" + fichier, "awa"), 404, "not-found", "fichier inconnu");
        Map<String, Object> salle = new LinkedHashMap<>();
        salle.put("nom", "Kapok");
        salle.put("type", socle.id("reservations:TypeSalle", "REUNION"));
        salle.put("capacite", 30);
        salle.put("photo", fichier);
        Reponse creee = socle.appeler("POST", S, "fatou", salle);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        assertEquals("plan.png", valeur(creee, "photo.name"));
        Reponse lu = socle.lire("/api/files/" + fichier, "awa");
        assertEquals(200, lu.statut());
        assertEquals("image/png", lu.type());
        assertEquals("plan.png", lu.nom());
        assertNotNull(lu.fichier());
        assertEquals("image", new String(lu.fichier(), StandardCharsets.UTF_8));
    }

    private static Map<?, ?> normaliserTaille(Object corps) {
        Map<String, Object> copie = new LinkedHashMap<>();
        ((Map<?, ?>) corps).forEach((cle, v) -> copie.put((String) cle, cle.equals("size") ? ((Number) v).longValue() : v));
        return copie;
    }
}
