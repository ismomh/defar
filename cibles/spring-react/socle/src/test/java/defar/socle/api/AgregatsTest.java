package defar.socle.api;

import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;

/**
 * Agrégats servis par l'API (docs/contrat-api.md, « Agrégat »), sur l'exemple conges en mode essai : ordre
 * des refus, « lisible partout », cohérence avec les listes, repli en mémoire sur un attribut calculé,
 * composants retirés de /api/meta/app, chemin dans le document OpenAPI. Les parties à implémenter sont
 * absentes (comportement par défaut du mode essai) : les valeurs métier se vérifient par les scénarios.
 */
class AgregatsTest {

    private static final String DEMANDES = "/api/data/conges/DemandeConge/aggregate";
    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("conges", Modeles.conges(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    private static Reponse agreger(SocleDeTest s, String chemin, String persona, Map<String, String> requete) {
        return s.lire(chemin, persona, requete);
    }

    @Test
    void refusDansLOrdre() {
        assertEquals(404, agreger(socle, "/api/data/conges/Inconnue/aggregate", "khady", Map.of("measure", "count")).statut());
        // Sans accès à l'entité, même une requête mal formée est refusée pour l'accès.
        assertEquals(403, agreger(socle, "/api/data/rh-socle/Structure/aggregate", "awa", Map.of("measure", "sum:inconnu", "group", "a,b,c")).statut());
        assertEquals(403, agreger(socle, "/api/data/rh-socle/Structure/aggregate", "awa", Map.of("measure", "count", "filter", "{ illisible")).statut());
        Map<Map<String, String>, String> malformees = new LinkedHashMap<>();
        malformees.put(Map.of("group", "type"), "au moins une mesure (measure) est attendue");
        malformees.put(Map.of("measure", "count", "group", "type,statut,agent"), "au plus 2 regroupements (group), pas 3");
        malformees.put(Map.of("measure", "total:joursOuvres"), "mesure « total:joursOuvres » : attendu count, ou countDistinct:, sum:, avg:, min:, max: devant un chemin");
        malformees.put(Map.of("measure", "count", "limit", "0"), "limit : un entier de 1 à 500 est attendu");
        malformees.put(Map.of("measure", "count", "limit", "501"), "limit : un entier de 1 à 500 est attendu");
        malformees.put(Map.of("measure", "count", "group", "type", "sort", "statut"), "tri « statut » : on trie sur une colonne de group ou de measure (type, count)");
        malformees.put(Map.of("measure", "count", "group", "service"), "regroupement « service » : « service » n'est ni un attribut ni une relation de « DemandeConge »");
        malformees.put(Map.of("measure", "sum:statut"), "mesure « sum:statut » : une somme porte sur un nombre, « Statut » est une énumération");
        malformees.put(Map.of("measure", "count", "group", "month:type"),
                "regroupement « month:type » : une granularité (month) s'applique à une date ou une date-heure, « Type de congé » est une énumération");
        malformees.put(Map.of("measure", "count", "filter", "{\"==\":[{\"var\":\"inconnu\"},1]}"), "filtre : « inconnu » n'est pas un attribut de « DemandeConge »");
        malformees.put(Map.of("measure", "count", "filter", "{\"==\":"), "filter : expression JSON illisible");
        malformees.forEach((requete, detail) -> refus(agreger(socle, DEMANDES, "khady", requete), 400, "bad-request", detail));
        // Un chemin traverse les relations vers un seul enregistrement, jusque dans un autre module.
        assertEquals(200, agreger(socle, DEMANDES, "khady", Map.of("measure", "count", "group", "agent.structure.parent")).statut());
    }

    @Test
    void lisiblePartout() {
        // La DRH lit les agents par rh-socle:lecteur, qui ferme « email ».
        refus(agreger(socle, "/api/data/rh-socle/Agent/aggregate", "khady", Map.of("measure", "countDistinct:email")), 403, "forbidden",
                "agrégat sur un attribut que vous ne pouvez pas lire partout : email");
        assertEquals(200, agreger(socle, "/api/data/rh-socle/Agent/aggregate", "khady", Map.of("measure", "count", "group", "structure")).statut());
    }

    @Test
    void cheminsATraversLesRelations() {
        // La DRH lit rh-socle:Agent par rh-socle:lecteur, qui ferme « email » : pas d'accès par un chemin non plus.
        for (Map<String, String> requete : List.of(Map.of("measure", "count", "group", "agent.email"), Map.of("measure", "countDistinct:agent.email"),
                Map.of("measure", "count", "filter", "{\"==\":[{\"var\":\"agent.email\"},\"x\"]}"))) {
            refus(agreger(socle, DEMANDES, "khady", requete), 403, "forbidden", "agrégat sur un attribut que vous ne pouvez pas lire partout : agent.email");
        }
        // Un chef de service sans rôle sur rh-socle:Agent : relations et attribut d'affichage, rien d'autre.
        assertEquals(200, agreger(socle, DEMANDES, "moussa", Map.of("measure", "count", "group", "agent.structure")).statut());
        assertEquals(200, agreger(socle, DEMANDES, "moussa", Map.of("measure", "count", "group", "agent.structure.libelle")).statut());
        assertEquals(200, agreger(socle, DEMANDES, "moussa", Map.of("measure", "count", "group", "agent.nomComplet")).statut());
        refus(agreger(socle, DEMANDES, "moussa", Map.of("measure", "count", "group", "agent.matricule")), 403, "forbidden",
                "agrégat sur un attribut que vous ne pouvez pas lire partout : agent.matricule");
        refus(agreger(socle, DEMANDES, "khady", Map.of("measure", "count", "filter", "{\"==\":[{\"var\":\"agent.inconnu\"},1]}")), 400, "bad-request",
                "filtre : « inconnu » n'est pas un attribut de « Agent »");
        // Les listes suivent la même règle (au moins un rôle qui lit) : filtre et tri refusés, champ omis.
        String liste = "/api/data/conges/DemandeConge";
        refus(socle.lire(liste, "moussa", Map.of("filter", "{\"==\":[{\"var\":\"agent.matricule\"},\"x\"]}")), 403, "forbidden",
                "filtre sur un attribut que vous ne pouvez pas lire : agent.matricule");
        refus(socle.lire(liste, "moussa", Map.of("sort", "agent.matricule")), 403, "forbidden", "tri sur un attribut que vous ne pouvez pas lire : agent.matricule");
        Reponse r = socle.lire(liste, "moussa", Map.of("fields", "agent,agent.matricule,agent.nomComplet", "size", "1"));
        assertNotNull(valeur(r, "items.0.agent.nomComplet"));
        assertTrue(!((Map<?, ?>) valeur(r, "items.0.agent")).containsKey("matricule"));
    }

    @Test
    void lesComptesDUnRegroupementFontLeTotalDeLaListe() {
        for (String persona : List.of("khady", "moussa", "fatou", "awa")) {
            for (String filtre : new String[] {null, "{\"rule\":\"conges:demandesValidees\"}", "{\"==\":[{\"var\":\"type\"},\"ANNUEL\"]}"}) {
                Map<String, String> requete = new LinkedHashMap<>(Map.of("measure", "count", "group", "type"));
                Map<String, String> liste = new LinkedHashMap<>(Map.of("size", "1"));
                if (filtre != null) {
                    requete.put("filter", filtre);
                    liste.put("filter", filtre);
                }
                Reponse agregat = agreger(socle, DEMANDES, persona, requete);
                assertEquals(200, agregat.statut(), () -> Json.ecrire(agregat.corps()));
                int somme = ((List<?>) valeur(agregat, "rows")).stream().mapToInt(r -> ((Number) ((Map<?, ?>) r).get("count")).intValue()).sum();
                assertEquals(((Number) valeur(socle.lire("/api/data/conges/DemandeConge", persona, liste), "total")).intValue(), somme, persona + " " + filtre);
            }
        }
    }

    @Test
    void reponseDecriteEtGroupesRanges() {
        Reponse r = agreger(socle, DEMANDES, "khady", Map.of("measure", "count", "group", "statut,year:dateDebut", "sort", "-count", "limit", "2"));
        assertEquals(200, r.statut());
        assertEquals("conges:DemandeConge", valeur(r, "entity"));
        assertEquals(Map.of("key", "statut", "kind", "group", "path", "statut", "label", "Statut", "type", "enum", "enum", "conges:StatutDemande"),
                valeur(r, "columns.0"));
        assertEquals(Map.of("key", "year:dateDebut", "kind", "group", "granularity", "year", "path", "dateDebut", "label", "Date de début (année)", "type", "text"),
                valeur(r, "columns.1"));
        assertEquals(2, ((List<?>) valeur(r, "rows")).size());
        assertTrue(((Number) valeur(r, "total")).intValue() >= 2);
        assertEquals(((Number) valeur(r, "total")).intValue() > 2, valeur(r, "truncated"));
        BigDecimal premier = new BigDecimal(valeur(r, "rows.0.count").toString());
        BigDecimal second = new BigDecimal(valeur(r, "rows.1.count").toString());
        assertTrue(premier.compareTo(second) >= 0, "tri décroissant sur count");
    }

    @Test
    void attributCalculeCalculeEnMemoire() {
        // joursOuvres est calculé (partie à implémenter) : l'agrégat passe par le repli en mémoire, et le
        // compte de chaque groupe reste celui du calcul en SQL.
        Reponse enMemoire = agreger(socle, DEMANDES, "khady", Map.of("measure", "count,sum:joursOuvres", "group", "type"));
        Reponse enSql = agreger(socle, DEMANDES, "khady", Map.of("measure", "count", "group", "type"));
        assertEquals(200, enMemoire.statut(), () -> Json.ecrire(enMemoire.corps()));
        List<Object> comptes = new ArrayList<>();
        ((List<?>) valeur(enMemoire, "rows")).forEach(x -> comptes.add(List.of(((Map<?, ?>) x).get("type"), ((Map<?, ?>) x).get("count").toString())));
        List<Object> attendus = new ArrayList<>();
        ((List<?>) valeur(enSql, "rows")).forEach(x -> attendus.add(List.of(((Map<?, ?>) x).get("type"), ((Map<?, ?>) x).get("count").toString())));
        assertEquals(attendus, comptes);
    }

    /**
     * docs/contrat-api.md, « Agrégat », point 3 (écart 32 de dotnet-react, non vérifié jusque-là sur ce socle) :
     * la somme d'un décimal est arrondie à l'échelle de sa colonne, ici un attribut calculé sans échelle
     * (1,25 + 1,25 → 3) ; la moyenne garde deux décimales de plus.
     */
    @Test
    void laSommeDUnDecimalEstArrondieALEchelleDeSaColonne() {
        try (SocleDeTest salles = SocleDeTest.gestionSalles(new Ilots(List.of()))) {
            for (String objet : List.of("Somme A", "Somme B")) {
                Map<String, Object> corps = new java.util.LinkedHashMap<>();
                corps.put("objet", objet);
                corps.put("debut", "2027-03-01T09:00");
                corps.put("fin", "2027-03-01T10:15");
                corps.put("salle", salles.id("reservations:Salle", objet.endsWith("A") ? "Baobab" : "Teranga"));
                Reponse creee = salles.appeler("POST", "/api/data/reservations/Reservation", "awa", corps);
                assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
            }
            Reponse r = agreger(salles, "/api/data/reservations/Reservation/aggregate", "awa", Map.of("measure", "sum:duree,avg:duree",
                    "filter", Json.ecrire(Map.of("in", List.of(Map.of("var", "objet"), List.of("Somme A", "Somme B"))))));
            assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
            Map<?, ?> rangee = (Map<?, ?>) ((List<?>) valeur(r, "rows")).get(0);
            assertEquals("3", rangee.get("sum:duree").toString());
            assertEquals("1.25", rangee.get("avg:duree").toString());
        }
    }

    @Test
    void metaRetireLesComposantsIncalculables() {
        assertNotNull(composant(ecran(socle, "moussa"), "absences-par-service"));
        try (SocleDeTest ferme = SocleDeTest.de("conges", retouche(m -> roleEntite(m, "conges:responsable", "conges:DemandeConge").put("attributes",
                Map.of("joursOuvres", "none"))), new Ilots(List.of()))) {
            Object servi = ecran(ferme, "moussa");
            assertNull(composant(servi, "absences-par-service"));
            assertNull(composant(servi, "jours-par-service"));
            assertNotNull(composant(servi, "demandes-par-etat"), "un compte par état reste calculable");
            assertNotNull(composant(ecran(ferme, "khady"), "absences-par-service"), "la DRH garde le sien");
        }
    }

    @Test
    void cheminDansLeDocumentOpenApi() {
        Object chemin = valeur(socle.lire("/api/openapi.json", "khady"), "paths./api/data/conges/DemandeConge/aggregate.get");
        assertEquals("agreger.conges.DemandeConge", ((Map<?, ?>) chemin).get("operationId"));
        assertNotNull(valeur(socle.lire("/api/openapi.json", "khady"), "components.schemas.Agregat"));
    }

    // ---------------------------------------------------------------- outils

    private static Object ecran(SocleDeTest s, String persona) {
        return valeur(s.lire("/api/meta/app", persona), "screens.conges:tableau-absences.content");
    }

    /** Composant d'id donné dans le contenu d'un écran (format wf), ou null. */
    private static Object composant(Object noeud, String id) {
        if (noeud instanceof List<?> liste) {
            for (Object x : liste) {
                Object trouve = composant(x, id);
                if (trouve != null) {
                    return trouve;
                }
            }
            return null;
        }
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return null;
        }
        Object corps = objet.values().iterator().next();
        if (corps instanceof List<?>) {
            return composant(corps, id);
        }
        if (!(corps instanceof Map<?, ?> attributs)) {
            return null;
        }
        if (id.equals(attributs.get("id"))) {
            return corps;
        }
        Object trouve = composant(attributs.get("content"), id);
        if (trouve == null && attributs.get("slots") instanceof Map<?, ?> emplacements) {
            for (Object c : emplacements.values()) {
                trouve = trouve == null ? composant(c, id) : trouve;
            }
        }
        return trouve;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> roleEntite(Map<String, Object> modele, String role, String entite) {
        return (Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) modele.get("moduleRoles")).get(role)).get("entities")).get(entite);
    }

    @SuppressWarnings("unchecked")
    private static Modele retouche(Consumer<Map<String, Object>> retouche) {
        Map<String, Object> modele;
        try (InputStream flux = AgregatsTest.class.getResourceAsStream("/defar/conges/modele.json")) {
            modele = (Map<String, Object>) modifiable(Json.lire(flux));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        retouche.accept(modele);
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8)));
    }

    private static Object modifiable(Object valeur) {
        if (valeur instanceof Map<?, ?> table) {
            Map<String, Object> copie = new LinkedHashMap<>();
            table.forEach((cle, v) -> copie.put((String) cle, modifiable(v)));
            return copie;
        }
        if (valeur instanceof List<?> liste) {
            return new ArrayList<>(liste.stream().map(AgregatsTest::modifiable).toList());
        }
        return valeur;
    }
}
