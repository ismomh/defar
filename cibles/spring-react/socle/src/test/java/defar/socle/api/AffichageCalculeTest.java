package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.text.Collator;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;

/**
 * Attribut d'affichage calculé ({@code display} qui désigne un attribut sans colonne) : le texte qui
 * désigne l'enregistrement ({@code _display}) est la valeur calculée, dans la fiche, dans les liens et
 * dans le tri sur la relation (fait alors en mémoire), comme dans le moteur de référence
 * ({@code tests/execution-conges.test.js}). Modèle de gestion-salles retouché : la salle s'affiche
 * par un intitulé calculé.
 */
class AffichageCalculeTest {

    private static final String S = "/api/data/reservations/Salle";
    private static final String R = "/api/data/reservations/Reservation";
    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("gestion-salles", retouche(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    @SuppressWarnings("unchecked")
    private static Modele retouche() {
        Map<String, Object> modele;
        try (InputStream flux = AffichageCalculeTest.class.getResourceAsStream("/defar/gestion-salles/modele.json")) {
            modele = (Map<String, Object>) modifiable(Json.lire(flux));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Map<String, Object> salle = (Map<String, Object>) ((Map<String, Object>) modele.get("entities")).get("reservations:Salle");
        Map<String, Object> intitule = new LinkedHashMap<>();
        intitule.put("kind", "attribute");
        intitule.put("type", "text");
        intitule.put("name", "intitule");
        intitule.put("label", "Intitulé");
        intitule.put("computed", Map.of("expr", Json.lire("{\"cat\":[\"Salle de \",{\"var\":\"capacite\"},\" — \",{\"var\":\"nom\"}]}")));
        ((Map<String, Object>) salle.get("members")).put("intitule", intitule);
        salle.put("display", "intitule");
        return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(modele).getBytes(StandardCharsets.UTF_8)));
    }

    private static Object modifiable(Object valeur) {
        if (valeur instanceof Map<?, ?> table) {
            Map<String, Object> copie = new LinkedHashMap<>();
            table.forEach((cle, v) -> copie.put((String) cle, modifiable(v)));
            return copie;
        }
        if (valeur instanceof List<?> liste) {
            List<Object> copie = new ArrayList<>();
            liste.forEach(v -> copie.add(modifiable(v)));
            return copie;
        }
        return valeur;
    }

    @Test
    void laFicheEtLaListeDesignentLEnregistrementParSonAttributCalcule() {
        List<?> salles = items(socle.lire(S, "fatou", Map.of("size", "200")));
        assertFalse(salles.isEmpty());
        for (Object item : salles) {
            Map<?, ?> s = (Map<?, ?>) item;
            assertEquals(s.get("intitule"), s.get("_display"));
            assertTrue(((String) s.get("_display")).startsWith("Salle de "), () -> String.valueOf(s.get("_display")));
        }
    }

    @Test
    void unLienEtUnTriSurLaRelationSuiventLAffichageCalcule() {
        List<?> reservations = items(socle.lire(R, "fatou", Map.of("size", "200", "sort", "salle")));
        assertTrue(reservations.size() >= 2, "le jeu d'essai a des réservations");
        List<String> affichages = new ArrayList<>();
        for (Object item : reservations) {
            Map<?, ?> lien = (Map<?, ?>) ((Map<?, ?>) item).get("salle");
            String texte = (String) lien.get("_display");
            assertTrue(texte.startsWith("Salle de "), texte);
            affichages.add(texte);
        }
        Collator collation = Collator.getInstance(Locale.FRENCH);
        collation.setStrength(Collator.PRIMARY);
        List<String> attendu = new ArrayList<>(affichages);
        attendu.sort(collation);
        assertEquals(attendu, affichages);
    }
}
