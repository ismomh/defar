package defar.socle.donnees;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.expressions.Contexte;
import defar.socle.expressions.ErreurEvaluation;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Utilisateur;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.modele.RoleModule.FiltreDeRole;

/**
 * Ce que les vecteurs ne couvrent pas, faute de registre de règles : filtres des rôles, règles nommées
 * (expression, appel, plateforme, à implémenter), paramètres de règle, refus de ce qui n'est pas
 * traduisible. Chaque condition est exécutée sur une vraie base ; quand le filtre s'évalue aussi en
 * mémoire sans registre de règles, les deux résultats sont comparés.
 */
class TraducteurFiltresTest {

    private static final Modele MODELE = Modeles.vecteurs();
    private static final Entite RESERVATION = MODELE.entite("vecteurs:Reservation");

    private static final String ST1 = uuid("st1");
    private static final String A1 = uuid("a1");
    private static final String R1 = uuid("r1");
    private static final String R2 = uuid("r2");
    private static final String R3 = uuid("r3");

    private static final Map<String, Object> STRUCTURE_DSI = Map.of("id", ST1, "code", "DSI");
    private static final Map<String, Object> AWA = Map.of("id", A1, "nomComplet", "Awa Diop", "structure", STRUCTURE_DSI);
    private static final Map<String, Object> MOUSSA = Map.of("id", uuid("a2"), "nomComplet", "Moussa Fall", "structure", Map.of("id", uuid("st2"), "code", "DAF"));
    private static final List<Map<String, Object>> RESERVATIONS = List.of(
            Map.of("id", R1, "objet", "Point projet", "statut", "VALIDEE", "participants", 8, "demandeur", AWA,
                    "salle", Map.of("id", uuid("s1"), "nom", "Baobab", "capacite", 12)),
            Map.of("id", R2, "objet", "Séminaire", "statut", "SOUMISE", "participants", 60, "demandeur", MOUSSA,
                    "salle", Map.of("id", uuid("s2"), "nom", "Teranga", "capacite", 50)),
            Map.of("id", R3, "objet", "Assemblée", "statut", "VALIDEE", "participants", 80));

    private static final Contexte ANONYME = Contexte.de(Map.of()).avecHorloge(Instant.parse("2027-01-11T10:00:00Z"));
    private static final Contexte POUR_AWA = ANONYME.avecUtilisateur(new Utilisateur(AWA, List.of("vecteurs:demandeur")));

    private static BaseDeTest base;

    /** Appels reçus par la partie à implémenter « memeStructure ». */
    private final List<Map<String, Object>> appels = new ArrayList<>();
    private final FiltresDeRegle filtres = new FiltresDeRegle(MODELE, this::memeStructure);
    private final TraducteurFiltres traducteur = new TraducteurFiltres(filtres);

    /** Comme l'implémentation de référence de rh-socle:sameStructureAs. */
    private Filtre memeStructure(String element, Map<String, Object> params, Contexte contexte) {
        assertEquals("vecteurs:rules.memeStructure", element);
        appels.add(params);
        Object structure = contexte.utilisateur() == null ? null : contexte.utilisateur().enregistrement().get("structure");
        if (!(structure instanceof Map<?, ?> enregistrement)) {
            return Filtre.RIEN;
        }
        return Filtre.de(Expression.de(Map.of("==", List.of(Map.of("var", params.get("field") + ".structure"), enregistrement.get("id")))), Map.of());
    }

    private static String uuid(String nom) {
        return UUID.nameUUIDFromBytes(nom.getBytes(StandardCharsets.UTF_8)).toString();
    }

    @BeforeAll
    static void chargerLaBase() throws SQLException {
        base = BaseDeTest.avecSchema(MODELE);
        VecteursFiltresSqlTest.charger(base, MODELE, RESERVATION, RESERVATIONS, ZoneOffset.UTC);
    }

    @AfterAll
    static void supprimerLeSchema() throws SQLException {
        if (base != null) {
            base.close();
        }
    }

    private Fragment condition(Filtre filtre, Contexte contexte) {
        return traducteur.traduire(filtre, new Jointures(MODELE, RESERVATION), contexte);
    }

    /** Identifiants retenus par la requête, dans l'ordre de création. */
    private List<String> enBase(Filtre filtre, Contexte contexte) throws SQLException {
        Jointures jointures = new Jointures(MODELE, RESERVATION);
        Fragment condition = traducteur.traduire(filtre, jointures, contexte);
        return base.lire("SELECT " + jointures.racine().colonne(Nommage.ID) + " FROM " + jointures.origine() + jointures.sql() + " WHERE " + condition.sql()
                + " ORDER BY " + jointures.racine().colonne(Nommage.ORDRE), condition.parametres()).stream().map(Object::toString).toList();
    }

    private static List<String> enMemoire(Filtre filtre, Contexte contexte) {
        return RESERVATIONS.stream().filter(reservation -> filtre.satisfait(reservation, contexte)).map(reservation -> (String) reservation.get("id")).toList();
    }

    /** Résultat de la requête, après avoir vérifié que l'évaluation en mémoire donne le même. */
    private List<String> retenus(Filtre filtre, Contexte contexte) throws SQLException {
        List<String> obtenus = enBase(filtre, contexte);
        assertEquals(enMemoire(filtre, contexte), obtenus, "la requête et l'évaluation en mémoire ne retiennent pas les mêmes enregistrements");
        return obtenus;
    }

    private static Filtre expr(String json) {
        return Filtre.de(Expression.de(Json.lire(json)), Map.of());
    }

    private Filtre duRole(String role, Contexte contexte) {
        FiltreDeRole spec = MODELE.rolesDeModule().get(role).entites().get(RESERVATION.ref()).filtre();
        return filtres.duRole(spec, contexte);
    }

    // ---------------------------------------------------------------- filtres des rôles et règles

    @Test
    void filtresDesRoles() throws SQLException {
        assertEquals(List.of(R1), retenus(duRole("vecteurs:demandeur", POUR_AWA), POUR_AWA));
        // Sans enregistrement lié à l'utilisateur, le filtre ne retient rien (et non les réservations sans demandeur).
        assertEquals(Filtre.RIEN, duRole("vecteurs:demandeur", ANONYME));
        assertEquals(List.of(), retenus(Filtre.RIEN, ANONYME));
        assertEquals(List.of(R2, R3), retenus(duRole("vecteurs:directeur", POUR_AWA), POUR_AWA));
        assertEquals(Filtre.TOUT, duRole("vecteurs:gestionnaire", POUR_AWA));
        assertEquals(List.of(R1, R2, R3), retenus(Filtre.TOUT, POUR_AWA));
    }

    @Test
    void regleDeFiltre() throws SQLException {
        assertEquals(List.of(R1, R3), retenus(filtres.deRegle("vecteurs:validees", Map.of(), ANONYME), ANONYME));
        // Règle qui en appelle une autre : le paramètre transmis (40 + 10) est évalué avant l'appel.
        assertEquals(List.of(R2, R3), retenus(filtres.deRegle("vecteurs:grandes", Map.of(), ANONYME), ANONYME));
        assertEquals(List.of(R1), retenus(filtres.deRegle("vecteurs:lesMiennes", Map.of(), POUR_AWA), POUR_AWA));
        assertEquals(Filtre.RIEN, filtres.deRegle("vecteurs:lesMiennes", Map.of(), ANONYME));
    }

    @Test
    void regleAppeleeDansUnFiltre() throws SQLException {
        assertEquals(List.of(R1), enBase(expr("{\"and\":[{\"rule\":\"vecteurs:validees\"},{\"!\":[{\"rule\":\"vecteurs:grandes\"}]}]}"), ANONYME));
        assertEquals(List.of(R1), enBase(expr("{\"rule\":[\"currentUser\",{\"field\":\"demandeur\"}]}"), POUR_AWA));
        assertEquals(List.of(), enBase(expr("{\"rule\":[\"currentUser\",{\"field\":\"demandeur\"}]}"), ANONYME));
        // Sans utilisateur, la négation retient tout : la règle ne retient rien.
        assertEquals(List.of(R1, R2, R3), enBase(expr("{\"!\":[{\"rule\":\"vecteurs:lesMiennes\"}]}"), ANONYME));
    }

    @Test
    void parametresDeRegle() throws SQLException {
        // Paramètre constant, puis paramètre lu sur l'enregistrement (une colonne, à travers une relation).
        assertEquals(List.of(R2, R3), enBase(expr("{\"rule\":[\"vecteurs:auMoins\",{\"seuil\":60}]}"), ANONYME));
        assertEquals(List.of(R2), enBase(expr("{\"rule\":[\"vecteurs:auMoins\",{\"seuil\":{\"var\":\"salle.capacite\"}}]}"), ANONYME));
        // Le chemin se poursuit au-delà d'un paramètre qui désigne une relation…
        assertEquals(List.of(R1), enBase(expr("{\"rule\":[\"vecteurs:deLaStructure\",{\"agent\":{\"var\":\"demandeur\"},\"code\":\"DSI\"}]}"), ANONYME));
        // … ou un enregistrement connu avant la requête : la condition est alors constante.
        Fragment constante = condition(expr("{\"rule\":[\"vecteurs:deLaStructure\",{\"agent\":{\"currentUser\":[]},\"code\":\"DSI\"}]}"), POUR_AWA);
        assertEquals(Fragment.VRAI, constante);
        // Un paramètre masque l'attribut de même nom, même vide.
        Map<String, Object> participantsVides = new HashMap<>();
        participantsVides.put("participants", null);
        assertEquals(List.of(), enBase(Filtre.de(Expression.de(Json.lire("{\">\":[{\"var\":\"participants\"},0]}")), participantsVides), ANONYME));
    }

    @Test
    void regleAImplementer() throws SQLException {
        Filtre filtre = expr("{\"rule\":[\"vecteurs:memeStructure\",{\"field\":\"demandeur\"}]}");
        assertEquals(List.of(R1), enBase(filtre, POUR_AWA));
        assertEquals(List.of(Map.of("field", "demandeur")), appels);
        assertEquals(List.of(), enBase(filtre, ANONYME));
    }

    // ---------------------------------------------------------------- requêtes produites

    @Test
    void lesValeursSontDesParametresLies() throws SQLException {
        String injection = "x' OR '1'='1";
        Filtre filtre = expr("{\"or\":[{\"==\":[{\"var\":\"objet\"}," + Json.citer(injection) + "]},{\"in\":[" + Json.citer(injection) + ",{\"var\":\"salle.nom\"}]}]}");
        Fragment condition = condition(filtre, ANONYME);
        assertFalse(condition.sql().contains("1'='1"), condition.sql());
        assertEquals(List.of(injection, injection), condition.parametres()); // sous-chaîne : strpos, sans joker ni échappement
        assertEquals(List.of(), retenus(filtre, ANONYME));
    }

    @Test
    void unCheminNEstJointQuUneFois() {
        Jointures jointures = new Jointures(MODELE, RESERVATION);
        Fragment condition = traducteur.traduire(expr("{\"and\":[{\"==\":[{\"var\":\"salle.type.code\"},\"REU\"]},{\">\":[{\"var\":\"salle.capacite\"},10]},"
                + "{\"!=\":[{\"var\":\"demandeur.structure\"},null]}]}"), jointures, ANONYME);
        assertEquals(" LEFT JOIN \"vecteurs_salle\" t1 ON t1.\"id\" = t0.\"salle_id\""
                + " LEFT JOIN \"vecteurs_type_salle\" t2 ON t2.\"id\" = t1.\"type_id\""
                + " LEFT JOIN \"vecteurs_agent\" t3 ON t3.\"id\" = t0.\"demandeur_id\"", jointures.sql());
        assertEquals("((t2.\"code\" = CAST(? AS text)) AND (t1.\"capacite\" > CAST(? AS numeric)) AND ((t3.\"structure_id\" IS NULL) IS NOT TRUE))", condition.sql());
        assertEquals(2, condition.parametres().size());
    }

    @Test
    void identifiantDeLEnregistrement() throws SQLException {
        assertEquals(List.of(R1, R3), retenus(expr("{\"in\":[{\"var\":\"id\"},[" + Json.citer(R3) + "," + Json.citer(R1) + ",\"pas-un-identifiant\"]]}"), ANONYME));
        assertEquals(List.of(R1), retenus(expr("{\"==\":[{\"var\":\"demandeur.id\"}," + Json.citer(A1) + "]}"), ANONYME));
    }

    // ---------------------------------------------------------------- refus

    private void assertRefuse(String messageAttendu, String filtre) {
        ErreurFiltre erreur = assertThrows(ErreurFiltre.class, () -> condition(expr(filtre), POUR_AWA), filtre);
        assertEquals(messageAttendu, erreur.getMessage());
        assertEquals("filtre-non-traduisible", erreur.code());
    }

    @Test
    void ceQuiNEstPasTraduisibleEstRefuse() {
        assertRefuse("« + » ne peut pas servir dans le filtre d'une liste (docs/expressions.md)", "{\">\":[{\"+\":[{\"var\":\"participants\"},1]},10]}");
        assertRefuse("« var » ne peut pas servir dans le filtre d'une liste (docs/expressions.md)", "{\"==\":[{\"var\":[\"participants\",0]},0]}");
        assertRefuse("« inconnu » n'est pas un attribut de « Reservation »", "{\"==\":[{\"var\":\"inconnu\"},1]}");
        assertRefuse("« couleur » n'est pas un attribut de « Salle »", "{\"==\":[{\"var\":\"salle.couleur\"},1]}");
        assertRefuse("« duree » est un attribut calculé de « Reservation » : il ne peut pas servir dans le filtre d'une liste", "{\">\":[{\"var\":\"duree\"},2]}");
        assertRefuse("« reservations » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un enregistrement",
                "{\"!!\":[{\"var\":\"salle.reservations\"}]}");
        assertRefuse("« objet » n'est pas une relation de « Reservation » : le chemin ne peut pas la traverser", "{\"==\":[{\"var\":\"objet.longueur\"},1]}");
        assertRefuse("la règle « vecteurs:sansChevauchement » est à implémenter et n'est pas un filtre : elle ne peut pas servir dans le filtre d'une liste",
                "{\"rule\":\"vecteurs:sansChevauchement\"}");
        assertRefuse("la règle « vecteurs:memeStructure » reçoit dans « field » une valeur de l'enregistrement : elle ne peut pas servir dans le filtre d'une liste",
                "{\"rule\":[\"vecteurs:memeStructure\",{\"field\":{\"var\":\"objet\"}}]}");
        assertRefuse("la règle « roleMembers » de la plateforme ne désigne pas un filtre", "{\"rule\":[\"roleMembers\",{\"role\":\"vecteurs:directeur\"}]}");
        assertRefuse("les règles du filtre s'appellent en rond (« vecteurs:enRond »)", "{\"rule\":\"vecteurs:enRond\"}");
        assertRefuse("un filtre compare des attributs et des valeurs connues avant la requête : « {\"rule\":\"vecteurs:validees\"} » n'est ni l'un ni l'autre",
                "{\"==\":[{\"rule\":\"vecteurs:validees\"},true]}");
    }

    @Test
    void expressionFautiveRefuseeCommeEnMemoire() {
        assertEquals("operateur-inconnu", assertThrows(ErreurEvaluation.class, () -> condition(expr("{\"contient\":[{\"var\":\"objet\"},\"x\"]}"), ANONYME)).code());
        assertEquals("arite-operateur", assertThrows(ErreurEvaluation.class, () -> condition(expr("{\"==\":[{\"var\":\"objet\"}]}"), ANONYME)).code());
        assertEquals("arite-operateur", assertThrows(ErreurEvaluation.class, () -> condition(expr("{\"!\":[{\"var\":\"urgente\"},true]}"), ANONYME)).code());
        assertTrue(assertThrows(RuntimeException.class, () -> condition(expr("{\"rule\":\"vecteurs:inconnue\"}"), ANONYME)).getMessage().contains("règle inconnue"));
    }

    @Test
    void unTexteAvecNulNEstJamaisLieEnParametre() throws SQLException {
        // PostgreSQL refuse NUL dans un texte ; aucun texte enregistré n'en contient. Paramètre de filtre connu
        // avant la requête : la colonne est cherchée dans chacun des morceaux.
        Filtre dansLeParametre = Filtre.de(Expression.de(Json.lire("{\"in\":[{\"var\":\"objet\"},{\"var\":\"p\"}]}")),
                Map.of("p", "Séminaire\u0000Point projet"));
        assertEquals(List.of(R1, R2), retenus(dansLeParametre, ANONYME));
        assertEquals(List.of(), retenus(Filtre.de(Expression.de(Json.lire("{\"in\":[{\"var\":\"p\"},{\"var\":\"objet\"}]}")),
                Map.of("p", "Point\u0000")), ANONYME));
        assertEquals(List.of(R1, R3), retenus(Filtre.de(Expression.de(Json.lire("{\"<\":[{\"var\":\"objet\"},{\"var\":\"p\"}]}")),
                Map.of("p", "Point projet\u0000")), ANONYME));
    }
}
