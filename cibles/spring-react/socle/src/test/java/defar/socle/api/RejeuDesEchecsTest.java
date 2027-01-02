package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;

/**
 * Action lancée après coup : son échec laisse l'acte acquis, il est consigné, et l'exploitant peut demander qu'elle soit
 * rejouée ({@code exploitation/rejouer.sh}, {@code defar_echec.rejeu_demande_le}).
 */
class RejeuDesEchecsTest {

    private static final String DEMANDE = "/api/data/achats/DemandeAchat";
    private static final String REFUS = "Aucune ligne budgétaire ouverte pour cette catégorie";

    private SocleDeTest socle;

    /** Même modèle qu'{@link ActionsSimultaneesTest}, mais l'abonnement agit après coup. Aucun exercice n'est ouvert. */
    @BeforeEach
    @SuppressWarnings("unchecked")
    void demarrer() {
        Map<String, Object> modele = new LinkedHashMap<>((Map<String, Object>) ActionsALEssaiTest.lire("actions-achats/modele.json"));
        Object abonnements = SocleDeTest.modifiable(modele.get("subscriptions"));
        retirerLeBlocage(abonnements);
        modele.put("subscriptions", abonnements);
        socle = SocleDeTest.de("actions-achats", ActionsALEssaiTest.modele(modele), new Ilots(List.of()));
        ouvrir(false);
    }

    private static void retirerLeBlocage(Object o) {
        if (o instanceof Map<?, ?> m) {
            m.remove("blocking");
            m.values().forEach(RejeuDesEchecsTest::retirerLeBlocage);
        } else if (o instanceof List<?> l) {
            l.forEach(RejeuDesEchecsTest::retirerLeBlocage);
        }
    }

    @AfterEach
    void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    private void ouvrir(boolean ouvert) {
        ecrire("UPDATE %s." + Nommage.citer(Nommage.table(socle.moteur.modele().entite("budget:Exercice"))) + " SET ouvert = " + ouvert + " RETURNING 1");
    }

    private void ecrire(String sql) {
        assertTrue(!socle.lireEnBase(sql, Integer.class).isEmpty());
    }

    private Map<?, ?> echec() {
        List<?> echecs = SocleDeTest.items(socle.lire("/api/essai/echecs", null));
        assertEquals(1, echecs.size(), () -> Json.ecrire(echecs));
        return (Map<?, ?>) echecs.get(0);
    }

    /** L'exploitant demande le rejeu, puis l'application fait son passage. */
    private void rejouer() {
        ecrire("UPDATE %s.defar_echec SET rejeu_demande_le = now() WHERE rejoue_le IS NULL RETURNING 1");
        socle.moteur.processus().echeances();
    }

    private long engagements() {
        return socle.lignes(Nommage.table(socle.moteur.modele().entite("budget:Engagement")));
    }

    @Test
    void unEchecSeRejoueUneFoisLaCauseCorrigee() {
        long avant = engagements();
        Map<?, ?> licences = (Map<?, ?>) SocleDeTest.items(socle.lire(DEMANDE, "fatou", Map.of("size", "100"))).stream()
                .filter(d -> ((String) ((Map<?, ?>) d).get("objet")).startsWith("Licences")).findFirst().orElseThrow();
        Reponse accord = socle.appeler("POST", DEMANDE + "/" + licences.get("id") + "/transitions/approuver", "fatou", Map.of());
        assertEquals(200, accord.statut(), () -> Json.ecrire(accord.corps()));
        assertEquals("APPROUVEE", SocleDeTest.valeur(accord, "statut"));
        assertEquals("action-refused", echec().get("code"));
        assertEquals(REFUS, echec().get("message"));
        assertEquals(avant, engagements());

        // Sans demande, rien n'est rejoué ; la cause toujours là, l'échec reste et la demande est levée.
        socle.moteur.processus().echeances();
        assertEquals(avant, engagements());
        rejouer();
        assertEquals(REFUS, echec().get("message"));
        assertEquals(1, socle.lireEnBase("SELECT 1 FROM %s.defar_echec WHERE rejeu_demande_le IS NULL AND rejoue_le IS NULL", Integer.class).size());

        ouvrir(true);
        rejouer();
        assertEquals(avant + 1, engagements());
        assertEquals(1, socle.lireEnBase("SELECT 1 FROM %s.defar_echec WHERE rejoue_le IS NOT NULL", Integer.class).size());

        // Rejoué une fois pour toutes, et l'événement de l'engagement est livré comme d'habitude.
        socle.moteur.processus().echeances();
        assertEquals(avant + 1, engagements());
        assertEquals(0, socle.lireEnBase("SELECT 1 FROM %s.defar_evenement WHERE NOT livre", Integer.class).size());
    }

    @Test
    void uneReactionRetireeDepuisLeDit() {
        ecrire("INSERT INTO %s.defar_echec (id, abonnement, evenement, evenement_id, survenu_le, code, erreurs, rejeu_demande_le) VALUES (gen_random_uuid(),"
                + " 'reaction-retiree', 'achats:DemandeApprouvee', gen_random_uuid(), now(), 'action-refused', '[]', now()) RETURNING 1");
        socle.moteur.processus().echeances();
        assertEquals("reaction-disparue", echec().get("code"));
        assertNull(echec().get("timer"));
    }
}
