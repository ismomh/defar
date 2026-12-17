package defar.socle.securite;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class GardeDuModeEssaiTest {

    private static final ReglagesOidc SANS_OIDC = new ReglagesOidc(null, null, null, "openid profile", List.of(), null);

    @Test
    void sansConfigurationOidcLEssaiDemarre() {
        assertDoesNotThrow(() -> new GardeDuModeEssai(SANS_OIDC, new MockEnvironment().withProperty("defar.oidc.issuer", "")));
    }

    @Test
    void uneConfigurationOidcDeProductionEmpecheLEssaiDeDemarrer() {
        IllegalStateException refus = assertThrows(IllegalStateException.class, () -> new GardeDuModeEssai(
                new ReglagesOidc("https://identite.exemple.org", null, "app", "openid", List.of(), null),
                new MockEnvironment().withProperty("defar.oidc.issuer", "https://identite.exemple.org")));
        assertTrue(refus.getMessage().startsWith("Le profil « essai » refuse de démarrer : une configuration OIDC de production est présente (defar.oidc.issuer)"),
                refus.getMessage());
    }

    @Test
    void laConfigurationOidcDeSpringSecurityCompteAussi() {
        assertThrows(IllegalStateException.class, () -> new GardeDuModeEssai(SANS_OIDC,
                new MockEnvironment().withProperty("spring.security.oauth2.resourceserver.jwt.issuer-uri", "https://identite.exemple.org")));
    }
}
