package defar.socle.api;

import static defar.socle.api.SocleDeTest.refus;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;

/**
 * Relecture adverse du calendrier et de l'assistant (décembre 2026) : le calendrier appelle sa règle dans le
 * filtre d'une liste ({"rule": …}). Une règle inconnue (adresse forgée) rendait 500 avec la pile Java ; elle
 * rend 400 comme la référence (tests/execution-relecture-calendrier.test.js).
 */
class RelectureCalendrierTest {

    private static final String RESERVATIONS = "/api/data/reservations/Reservation";
    private static SocleDeTest salles;
    private static SocleDeTest achats;

    @BeforeAll
    static void demarrer() {
        salles = SocleDeTest.gestionSalles(new Ilots(List.of()));
        achats = SocleDeTest.suiviAchats(new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (salles != null) {
            salles.close();
        }
        if (achats != null) {
            achats.close();
        }
    }

    /**
     * Une composition reçue sous une autre forme qu'une liste, à la modification (le corps que renvoie un
     * assistant ouvert sur un enregistrement existant) : erreur format (422) comme à la création et comme la
     * référence (docs/execution.md, « Compositions »), et non 400 « se renseigne depuis » (côté non porteur).
     */
    @Test
    void compositionMalFormeeALaModification() {
        Map<String, Object> demande = new java.util.LinkedHashMap<>();
        demande.put("objet", "Chaises");
        demande.put("categorie", achats.id("achats:CategorieAchat", "MOB"));
        demande.put("dateBesoin", "2027-02-01");
        demande.put("lignes", List.of());
        Reponse creee = achats.appeler("POST", "/api/data/achats/DemandeAchat", "awa", demande);
        assertEquals(201, creee.statut());
        String id = (String) SocleDeTest.valeur(creee, "id");
        Reponse r = achats.appeler("PATCH", "/api/data/achats/DemandeAchat/" + id, "awa", Map.of("lignes", "x"));
        refus(r, 422, "validation", "« Lignes » : une liste est attendue");
        assertEquals("lignes", SocleDeTest.valeur(r, "errors.0.path"));
        assertEquals("format", SocleDeTest.valeur(r, "errors.0.code"));
    }

    private static Reponse filtrer(String chemin, String filtre) {
        return salles.lire(chemin, "fatou", Map.of("size", "200", "measure", "count", "filter", filtre));
    }

    @Test
    void regleInconnueDansLeFiltreDUneListeOuDUnAgregat() {
        for (String chemin : List.of(RESERVATIONS, RESERVATIONS + "/aggregate")) {
            for (String filtre : List.of("{\"rule\":\"reservations:inconnue\"}", "{\"and\":[{\"==\":[1,1]},{\"rule\":[\"reservations:inconnue\",{}]}]}")) {
                refus(filtrer(chemin, filtre), 400, "bad-request", "filtre : la règle « reservations:inconnue » a échoué : règle inconnue : reservations:inconnue");
            }
        }
    }

    @Test
    void regleAImplementerQuiNEstPasUnFiltre() {
        // chefDuDemandeur appelle rh-socle:managerOf : le refus nomme la règle à implémenter atteinte.
        Map<String, String> regles = Map.of("reservations:pasDeChevauchement", "reservations:pasDeChevauchement",
                "reservations:chefDuDemandeur", "rh-socle:managerOf", "rh-socle:managerOf", "rh-socle:managerOf");
        for (var regle : regles.entrySet()) {
            for (String chemin : List.of(RESERVATIONS, RESERVATIONS + "/aggregate")) {
                refus(filtrer(chemin, "{\"rule\":\"" + regle.getKey() + "\"}"), 400, "bad-request",
                        "filtre : la règle « " + regle.getValue() + " » est à implémenter et n'est pas un filtre : elle ne peut pas servir dans le filtre d'une liste");
            }
        }
    }

    @Test
    void reglesDeFiltreEtDeConditionAdmises() {
        for (String regle : List.of("reservations:reservationsPlanifiees", "reservations:aTraiter", "reservations:capaciteMax")) {
            assertEquals(200, filtrer(RESERVATIONS, "{\"rule\":\"" + regle + "\"}").statut());
        }
    }
}
