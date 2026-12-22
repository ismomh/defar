package defar.socle.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.FilterChain;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

import defar.socle.moteur.Probleme;

/** Référence d'une requête, lignes de journal de l'exploitant, et ce qu'elles ne disent pas. */
class SuiviDesRequetesTest {

    private static final String ID = "0b6f0a5e-3f0e-4c55-9a53-0d6c2f1f7a11";

    private final Logger journal = (Logger) LoggerFactory.getLogger(SuiviDesRequetes.class);
    private final ListAppender<ILoggingEvent> lignes = new ListAppender<>();

    @BeforeEach
    void ecouter() {
        lignes.start();
        journal.addAppender(lignes);
    }

    @AfterEach
    void cesser() {
        journal.detachAppender(lignes);
    }

    private static MockHttpServletResponse passer(SuiviDesRequetes suivi, MockHttpServletRequest requete, FilterChain suite) throws Exception {
        MockHttpServletResponse reponse = new MockHttpServletResponse();
        suivi.doFilter(requete, reponse, suite);
        return reponse;
    }

    @Test
    void uneErreurDuServeurPorteLaReferenceDeSaLigneDeJournal() throws Exception {
        Map<String, Object> corps = new HashMap<>();
        MockHttpServletRequest requete = new MockHttpServletRequest("GET", "/api/data/reservations/Salle/BAOBAB");
        requete.setQueryString("q=secret");
        MockHttpServletResponse reponse = passer(new SuiviDesRequetes(Duration.ofMinutes(1)), requete, (q, r) -> {
            corps.putAll(new Probleme(500, "internal", "erreur inattendue").enJson());
            ((MockHttpServletResponse) r).setStatus(500);
        });
        String reference = reponse.getHeader(SuiviDesRequetes.ENTETE);
        assertTrue(reference.matches("[0-9a-f]{16}"), reference);
        assertEquals(reference, corps.get("requestId"));
        assertEquals(1, lignes.list.size());
        assertEquals(reference, lignes.list.get(0).getMDCPropertyMap().get(Probleme.CLE_DE_REQUETE));
        assertTrue(lignes.list.get(0).getFormattedMessage().startsWith("Requête en échec : GET /api/data/reservations/Salle/…, réponse 500 en "),
                lignes.list.get(0).getFormattedMessage());
        assertNull(MDC.get(Probleme.CLE_DE_REQUETE));
    }

    @Test
    void unRefusNAnnoncePasDeReferenceEtNeSeJournalisePas() throws Exception {
        MockHttpServletResponse reponse = passer(new SuiviDesRequetes(Duration.ZERO), new MockHttpServletRequest("GET", "/api/tasks"), (q, r) -> {
            assertFalse(new Probleme(403, "forbidden", "non").enJson().containsKey("requestId"));
            ((MockHttpServletResponse) r).setStatus(403);
        });
        assertEquals(403, reponse.getStatus());
        assertEquals(List.of(), lignes.list);
    }

    @Test
    void uneRequeteLenteEstJournalisee() throws Exception {
        passer(new SuiviDesRequetes(Duration.ofNanos(1)), new MockHttpServletRequest("GET", "/api/tasks"), (q, r) -> {
        });
        assertTrue(lignes.list.get(0).getFormattedMessage().startsWith("Requête lente : GET /api/tasks, réponse 200"));
    }

    @Test
    void uneReferenceRecueNEstRepriseQueBienFormee() throws Exception {
        for (Map.Entry<String, Boolean> cas : Map.of("appelant-42_a", true, "court", false, "avec espace et \"guillemets\"", false, "x".repeat(65), false).entrySet()) {
            MockHttpServletRequest requete = new MockHttpServletRequest("GET", "/api/tasks");
            requete.addHeader(SuiviDesRequetes.ENTETE, cas.getKey());
            String rendue = passer(new SuiviDesRequetes(Duration.ZERO), requete, (q, r) -> {
            }).getHeader(SuiviDesRequetes.ENTETE);
            if (cas.getValue()) {
                assertEquals(cas.getKey(), rendue);
            } else {
                assertNotEquals(cas.getKey(), rendue);
            }
        }
    }

    @Test
    void leCheminJournaliseNePorteQueDesIdentifiantsTechniques() {
        Map.of("/api/data/m/Agent/A003", "/api/data/m/Agent/…",
                "/api/data/m/Agent/A003/transitions/m.valider", "/api/data/m/Agent/…/transitions/m.valider",
                "/api/data/m/Agent/" + ID + "/_history", "/api/data/m/Agent/" + ID + "/_history",
                "/api/data/m/Agent/aggregate", "/api/data/m/Agent/aggregate",
                "/api/data/m/Agent", "/api/data/m/Agent",
                "/api/documents/verification/7K2P-93QX", "/api/documents/verification/…",
                "/api/external/v1/m/agents/A003", "/api/external/v1/m/agents/…",
                "/api/services/m/agents/A003", "/api/services/m/agents/…",
                "/taches", "/taches").forEach((chemin, attendu) -> assertEquals(attendu, SuiviDesRequetes.sansValeur(chemin)));
    }
}
