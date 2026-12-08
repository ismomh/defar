package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/**
 * Contrôle de la configuration des services au démarrage, en production (docs/conception-primitives.md, 8.6 et
 * 8.7) : une valeur qui contient un caractère de contrôle est refusée en nommant la variable, jamais sa valeur ;
 * une adresse ou un point de jeton en http est refusé sans {@code …__HTTP_ADMIS=oui}.
 */
class ConfigurationDesServicesTest {

    private static final String P = "DEFAR_SERVICE__M__FOURNISSEUR";

    private static Map<String, Object> service(Map<String, Object> auth) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("id", "m:fournisseur");
        s.put("config", P);
        s.put("auth", auth);
        return s;
    }

    private static Map<String, String> oauth2() {
        Map<String, String> c = new HashMap<>();
        c.put(P + "__URL", "https://fournisseur.example/api");
        c.put(P + "__CLIENT_ID", "client");
        c.put(P + "__CLIENT_SECRET", "SECRET-DU-CLIENT");
        c.put(P + "__JETON_URL", "https://jetons.example/token");
        return c;
    }

    private static IllegalStateException refus(Map<String, Object> service, Map<String, String> conf) {
        return assertThrows(IllegalStateException.class, () -> ConfigurationDesServices.verifierLesServices(List.of(service), conf::get, false));
    }

    @Test
    void configurationCompleteEnHttpsAdmise() {
        assertDoesNotThrow(() -> ConfigurationDesServices.verifierLesServices(List.of(service(Map.of("kind", "oauth2ClientCredentials"))),
                oauth2()::get, false));
    }

    @Test
    void secretAvecUnCaractereDeControleRefuseSansSaValeur() {
        Map<String, String> conf = oauth2();
        conf.put(P + "__CLIENT_SECRET", "SECRET-DU-CLIENT\r");
        IllegalStateException e = refus(service(Map.of("kind", "oauth2ClientCredentials")), conf);
        assertTrue(e.getMessage().contains(P + "__CLIENT_SECRET"), e.getMessage());
        assertFalse(e.getMessage().contains("SECRET-DU-CLIENT"), e.getMessage());
        // À l'essai, les secrets ne servent pas : pas de refus pour eux.
        conf.remove(P + "__URL");
        assertDoesNotThrow(() -> ConfigurationDesServices.verifierLesServices(List.of(service(Map.of("kind", "oauth2ClientCredentials"))), conf::get, true));
    }

    @Test
    void pointDeJetonOuAdresseEnHttpRefusesSansHttpAdmis() {
        Map<String, String> conf = oauth2();
        conf.put(P + "__JETON_URL", "http://jetons.example/token");
        IllegalStateException e = refus(service(Map.of("kind", "oauth2ClientCredentials")), conf);
        assertTrue(e.getMessage().contains(P + "__JETON_URL"), e.getMessage());
        assertTrue(e.getMessage().contains(P + "__HTTP_ADMIS"), e.getMessage());

        Map<String, String> sansJetonUrl = oauth2();
        sansJetonUrl.remove(P + "__JETON_URL");
        IllegalStateException contrat = refus(service(Map.of("kind", "oauth2ClientCredentials", "tokenUrl", "http://jetons.example/token")), sansJetonUrl);
        assertTrue(contrat.getMessage().contains("tokenUrl"), contrat.getMessage());

        Map<String, String> adresse = oauth2();
        adresse.put(P + "__URL", "HTTP://fournisseur.example/api");
        assertTrue(refus(service(Map.of("kind", "oauth2ClientCredentials")), adresse).getMessage().contains(P + "__URL"));

        conf.put(P + "__HTTP_ADMIS", "oui");
        conf.put(P + "__URL", "http://fournisseur.example/api");
        assertDoesNotThrow(() -> ConfigurationDesServices.verifierLesServices(List.of(service(Map.of("kind", "oauth2ClientCredentials"))), conf::get, false));
    }
}
