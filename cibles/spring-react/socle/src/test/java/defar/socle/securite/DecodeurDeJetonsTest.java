package defar.socle.securite;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidationException;

/** Tolérance d'horloge et audience du décodeur, sans serveur. */
class DecodeurDeJetonsTest {

    private static final JetonsDeTest EMETTEUR = JetonsDeTest.nouveau("cle-decodeur");

    @TempDir
    Path dossier;

    private JwtDecoder decodeur(Duration tolerance, List<String> audiences) {
        return DecodeurDeJetons.de(new ReglagesOidc(JetonsDeTest.EMETTEUR, EMETTEUR.ecrireJwks(dossier), "app", "openid", audiences, tolerance));
    }

    @Test
    void laToleranceDHorlogeSeRegle() {
        String expireIlYA10s = EMETTEUR.jeton(JetonsDeTest.EMETTEUR, Instant.now().minusSeconds(10), Map.of("preferred_username", "A001"));
        assertEquals("A001", decodeur(null, List.of()).decode(expireIlYA10s).getClaimAsString("preferred_username"));
        JwtValidationException refus = assertThrows(JwtValidationException.class, () -> decodeur(Duration.ZERO, List.of()).decode(expireIlYA10s));
        assertEquals("jeton expiré", ReponsesDeSecurite.enFrancais(refus.getMessage()));
    }

    @Test
    void lAudienceEstControleeQuandElleEstReglee() {
        String jeton = EMETTEUR.jeton(Map.of("preferred_username", "A001", "aud", "gestion-salles"));
        assertEquals("A001", decodeur(null, List.of("gestion-salles")).decode(jeton).getClaimAsString("preferred_username"));
        JwtValidationException refus = assertThrows(JwtValidationException.class, () -> decodeur(null, List.of("autre-application")).decode(jeton));
        assertEquals("audience inattendue", ReponsesDeSecurite.enFrancais(refus.getMessage()));
    }

    @Test
    void uneToleranceNegativeEstRefusee() {
        assertThrows(IllegalArgumentException.class,
                () -> new ReglagesOidc(JetonsDeTest.EMETTEUR, null, null, "openid", List.of(), Duration.ofSeconds(-1)));
        assertEquals(Duration.ofSeconds(60), new ReglagesOidc(null, null, null, "openid", List.of(), null).tolerance());
    }
}
