package defar.socle.securite;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidationException;

import com.nimbusds.jwt.JWTClaimsSet;

/** Tolérance d'horloge, audience, émetteur, date d'expiration et type du décodeur, sans serveur. */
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
        assertEquals("A001", decodeur(null, List.of(JetonsDeTest.AUDIENCE)).decode(expireIlYA10s).getClaimAsString("preferred_username"));
        JwtValidationException refus = assertThrows(JwtValidationException.class, () -> decodeur(Duration.ZERO, List.of(JetonsDeTest.AUDIENCE)).decode(expireIlYA10s));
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

    private JwtDecoder decodeur() {
        return decodeur(null, List.of(JetonsDeTest.AUDIENCE));
    }

    private static JWTClaimsSet.Builder contenu() {
        Instant maintenant = Instant.now();
        return new JWTClaimsSet.Builder().issuer(JetonsDeTest.EMETTEUR).audience(JetonsDeTest.AUDIENCE).claim("preferred_username", "A003")
                .issueTime(Date.from(maintenant.minusSeconds(10))).expirationTime(Date.from(maintenant.plusSeconds(600)));
    }

    private String raisonDuRefus(String jeton) {
        JwtException refus = assertThrows(JwtException.class, () -> decodeur().decode(jeton));
        return ReponsesDeSecurite.enFrancais(refus.getMessage());
    }

    @Test
    void unJetonSansDateDExpirationEstRefuse() {
        assertEquals("jeton sans date d'expiration", raisonDuRefus(EMETTEUR.signer(null, contenu().expirationTime(null).issueTime(null).build())));
        assertEquals("jeton sans date d'expiration", raisonDuRefus(EMETTEUR.signer(null, contenu().expirationTime(null).build())));
    }

    @Test
    void lesJetonsDAccesTypesAtJwtSontAcceptesUnAutreTypeEstRefuse() {
        for (String type : List.of("JWT", "at+jwt", "application/at+jwt", "AT+JWT")) {
            assertEquals("A003", decodeur().decode(EMETTEUR.signer(type, contenu().build())).getClaimAsString("preferred_username"), type);
        }
        assertEquals("A003", decodeur().decode(EMETTEUR.signer(null, contenu().build())).getClaimAsString("preferred_username"), "sans typ");
        assertEquals("type de jeton refusé", raisonDuRefus(EMETTEUR.signer("logout+jwt", contenu().build())));
    }

    @Test
    void unJetonSansAudienceOuPourUneAutreApplicationEstRefuse() {
        assertEquals("audience inattendue", raisonDuRefus(EMETTEUR.signer(null, contenu().audience((String) null).build())));
        assertEquals("audience inattendue", raisonDuRefus(EMETTEUR.signer(null, contenu().audience("autre-app").build())));
    }

    @Test
    void unJetonSansEmetteurEstRefuse() {
        assertEquals("émetteur inattendu", raisonDuRefus(EMETTEUR.signer(null, contenu().issuer(null).build())));
    }

    @Test
    void leDecodeurExigeUnEmetteurEtUneAudience() {
        String cles = EMETTEUR.ecrireJwks(dossier);
        IllegalStateException sansEmetteur = assertThrows(IllegalStateException.class,
                () -> DecodeurDeJetons.de(new ReglagesOidc(null, cles, "app", "openid", List.of(JetonsDeTest.AUDIENCE), null)));
        assertTrue(sansEmetteur.getMessage().contains("DEFAR_OIDC_ISSUER"), sansEmetteur.getMessage());
        IllegalStateException sansAudience = assertThrows(IllegalStateException.class,
                () -> DecodeurDeJetons.de(new ReglagesOidc(JetonsDeTest.EMETTEUR, cles, "app", "openid", List.of(), null)));
        assertTrue(sansAudience.getMessage().contains("DEFAR_OIDC_AUDIENCES"), sansAudience.getMessage());
    }

    @Test
    void lAudienceParDefautEstCelleQuOnDonneQuandAucuneNEstReglee() {
        ReglagesOidc sans = new ReglagesOidc(JetonsDeTest.EMETTEUR, null, null, "openid", List.of(" ", ""), null);
        assertEquals(List.of("gestion-salles"), sans.avecAudiencesParDefaut(List.of("gestion-salles")).audiences());
        ReglagesOidc avec = new ReglagesOidc(JetonsDeTest.EMETTEUR, null, null, "openid", List.of("api://salles"), null);
        assertEquals(List.of("api://salles"), avec.avecAudiencesParDefaut(List.of("gestion-salles")).audiences());
    }
}
