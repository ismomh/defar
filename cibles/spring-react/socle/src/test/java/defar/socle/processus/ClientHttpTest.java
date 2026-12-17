package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/**
 * Client HTTP de l'expéditeur (docs/execution.md, « Appels sortants » ; docs/conception-primitives.md, 8.5 et 8.7)
 * contre un serveur local : jeton OAuth 2 gardé puis renouvelé sur 401 dans la même tentative, authentification
 * du client au point de jeton, redirections non suivies, https exigé, corps lu seulement pour un 2xx et borné à
 * 1 Mo, délai total de la tentative.
 */
class ClientHttpTest {

    private HttpServer serveur;
    private String base;
    private final AtomicInteger jetonsDelivres = new AtomicInteger();
    private final List<String> requetesDeJeton = Collections.synchronizedList(new ArrayList<>());
    private final List<String> autorisations = Collections.synchronizedList(new ArrayList<>());
    private volatile String jetonValide = "jeton-1";
    private volatile int refusSuivants;

    @BeforeEach
    void demarrer() throws IOException {
        serveur = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        serveur.createContext("/jeton", e -> {
            requetesDeJeton.add(e.getRequestHeaders().getFirst("Authorization") + " | " + new String(e.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            jetonValide = "jeton-" + jetonsDelivres.incrementAndGet();
            repondre(e, 200, "{\"access_token\":\"" + jetonValide + "\",\"token_type\":\"Bearer\",\"expires_in\":3600}");
        });
        serveur.createContext("/commandes", e -> {
            String autorisation = e.getRequestHeaders().getFirst("Authorization");
            autorisations.add(autorisation);
            if (refusSuivants > 0) {
                refusSuivants--;
                repondre(e, 401, "{}");
            } else if (!("Bearer " + jetonValide).equals(autorisation)) {
                repondre(e, 401, "{}");
            } else {
                repondre(e, 201, "{\"numero\":\"CMD-1\"}");
            }
        });
        serveur.createContext("/ailleurs", e -> {
            e.getResponseHeaders().add("Location", base + "/commandes");
            repondre(e, 302, "");
        });
        serveur.createContext("/gros", e -> repondre(e, 200, "\"" + "x".repeat(1024 * 1024) + "\""));
        serveur.createContext("/erreur-grosse", e -> repondre(e, 500, "x".repeat(2 * 1024 * 1024)));
        serveur.createContext("/illisible", e -> repondre(e, 200, "{pas du json"));
        serveur.createContext("/lent", e -> {
            try {
                Thread.sleep(3000);
            } catch (InterruptedException ignore) {
                Thread.currentThread().interrupt();
            }
            repondre(e, 201, "{}");
        });
        serveur.setExecutor(Executors.newCachedThreadPool());
        serveur.start();
        base = "http://127.0.0.1:" + serveur.getAddress().getPort();
    }

    @AfterEach
    void arreter() {
        serveur.stop(0);
    }

    private static void repondre(HttpExchange e, int statut, String corps) throws IOException {
        byte[] octets = corps.getBytes(StandardCharsets.UTF_8);
        e.getResponseHeaders().add("Content-Type", "application/json");
        e.sendResponseHeaders(statut, octets.length == 0 ? -1 : octets.length);
        if (octets.length > 0) {
            try (OutputStream sortie = e.getResponseBody()) {
                sortie.write(octets);
            }
        }
        e.close();
    }

    private static Map<String, Object> service(Map<String, Object> auth, String timeout) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("id", "m:fournisseur");
        s.put("config", "DEFAR_SERVICE__M__FOURNISSEUR");
        s.put("auth", auth);
        s.put("timeout", timeout);
        return s;
    }

    private static Appels.Appel appel(String chemin) {
        return new Appels.Appel("a1", "m:fournisseur", "passerCommande", "POST", chemin, Map.of("article", "x"), "ev:abonnement", "en_cours", 1, 0,
                "m:Ev", "e1", "abonnement", null, null, Map.of());
    }

    private Map<String, String> configuration(boolean httpAdmis) {
        Map<String, String> c = new HashMap<>();
        c.put("DEFAR_SERVICE__M__FOURNISSEUR__URL", base);
        c.put("DEFAR_SERVICE__M__FOURNISSEUR__CLIENT_ID", "client défar");
        c.put("DEFAR_SERVICE__M__FOURNISSEUR__CLIENT_SECRET", "secret:du/client");
        c.put("DEFAR_SERVICE__M__FOURNISSEUR__JETON_URL", base + "/jeton");
        c.put("DEFAR_SERVICE__M__FOURNISSEUR__PORTEE", "commandes ecriture");
        if (httpAdmis) {
            c.put("DEFAR_SERVICE__M__FOURNISSEUR__HTTP_ADMIS", "oui");
        }
        return c;
    }

    @Test
    void jetonOAuth2GardePuisRenouveleSur401DansLaMemeTentative() {
        Map<String, String> conf = configuration(true);
        ClientHttp client = new ClientHttp(conf::get);
        Map<String, Object> service = service(Map.of("kind", "oauth2ClientCredentials"), "PT10S");

        ClientHttp.Tentative premiere = client.tenter(service, appel("/commandes"));
        assertEquals("succes", premiere.categorie());
        assertEquals(Map.of("numero", "CMD-1"), premiere.resultat().get("body"));
        assertEquals(1, jetonsDelivres.get());
        // client_secret_basic par défaut : identifiant et secret encodés (formulaire) puis en Basic ; portée demandée.
        String attendu = "Basic " + Base64.getEncoder().encodeToString("client+d%C3%A9far:secret%3Adu%2Fclient".getBytes(StandardCharsets.UTF_8));
        assertEquals(attendu + " | grant_type=client_credentials&scope=commandes+ecriture", requetesDeJeton.get(0));

        assertEquals("succes", client.tenter(service, appel("/commandes")).categorie());
        assertEquals(1, jetonsDelivres.get(), "jeton gardé en mémoire jusqu'à 60 s avant son expiration");

        // Jeton révoqué : 401, nouveau jeton, requête refaite aussitôt, dans la même tentative.
        refusSuivants = 1;
        ClientHttp.Tentative renouvelee = client.tenter(service, appel("/commandes"));
        assertEquals("succes", renouvelee.categorie());
        assertEquals(2, jetonsDelivres.get());
        assertEquals("Bearer jeton-2", autorisations.get(autorisations.size() - 1));

        // Un second 401 après renouvellement est définitif.
        refusSuivants = 2;
        assertEquals("definitif", client.tenter(service, appel("/commandes")).categorie());
    }

    @Test
    void secretDuClientDansLeCorpsAvecClientSecretPost() {
        Map<String, String> conf = configuration(true);
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__METHODE", "client_secret_post");
        conf.remove("DEFAR_SERVICE__M__FOURNISSEUR__PORTEE");
        ClientHttp client = new ClientHttp(conf::get);
        assertEquals("succes", client.tenter(service(Map.of("kind", "oauth2ClientCredentials"), "PT10S"), appel("/commandes")).categorie());
        assertEquals("null | grant_type=client_credentials&client_id=client+d%C3%A9far&client_secret=secret%3Adu%2Fclient", requetesDeJeton.get(0));
    }

    @Test
    void pointDeJetonInjoignableOuEnErreur() {
        Map<String, String> conf = configuration(true);
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__JETON_URL", base + "/inconnu");
        ClientHttp client = new ClientHttp(conf::get);
        ClientHttp.Tentative t = client.tenter(service(Map.of("kind", "oauth2ClientCredentials"), "PT10S"), appel("/commandes"));
        assertEquals(404, t.resultat().get("jeton"));
        assertEquals("definitif", t.categorie());
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__JETON_URL", "http://127.0.0.1:1/jeton");
        ClientHttp.Tentative injoignable = new ClientHttp(conf::get).tenter(service(Map.of("kind", "oauth2ClientCredentials"), "PT10S"), appel("/commandes"));
        assertEquals("injoignable", injoignable.resultat().get("jeton"), () -> injoignable.resultat().toString());
        assertTrue(autorisations.isEmpty(), "aucune requête au service sans jeton");
        assertEquals("transitoire", injoignable.categorie());
    }

    @Test
    void redirectionNonSuivieEtHttpsExige() {
        Map<String, String> conf = configuration(true);
        Map<String, Object> sansAuth = service(Map.of("kind", "none"), "PT10S");
        ClientHttp.Tentative redirigee = new ClientHttp(conf::get).tenter(sansAuth, appel("/ailleurs"));
        assertEquals(302, redirigee.resultat().get("status"));
        assertEquals("definitif", redirigee.categorie());
        assertEquals(0, autorisations.size(), "la redirection n'est pas suivie");

        Map<String, String> sansHttp = configuration(false);
        ClientHttp.Tentative refusee = new ClientHttp(sansHttp::get).tenter(sansAuth, appel("/commandes"));
        assertEquals(Boolean.TRUE, refusee.resultat().get("reseau"));
        assertTrue(String.valueOf(refusee.resultat().get("message")).contains("https"));
        assertEquals(0, autorisations.size(), "rien n'est envoyé en http sans HTTP_ADMIS=oui");
    }

    @Test
    void corpsLuSeulementPourUn2xxEtBorneAUnMo() {
        Map<String, String> conf = configuration(true);
        ClientHttp client = new ClientHttp(conf::get);
        Map<String, Object> sansAuth = service(Map.of("kind", "none"), "PT10S");
        ClientHttp.Tentative gros = client.tenter(sansAuth, appel("/gros"));
        assertEquals(Boolean.TRUE, gros.resultat().get("tropGros"));
        assertEquals("definitif", gros.categorie());
        ClientHttp.Tentative erreur = client.tenter(sansAuth, appel("/erreur-grosse"));
        assertEquals("transitoire", erreur.categorie(), "un 5xx reste transitoire quel que soit son corps");
        assertFalse(erreur.resultat().containsKey("tropGros"));
        assertNull(erreur.resultat().get("body"));
        ClientHttp.Tentative illisible = client.tenter(sansAuth, appel("/illisible"));
        assertEquals(Boolean.TRUE, illisible.resultat().get("illisible"));
        assertEquals("definitif", illisible.categorie());
    }

    @Test
    void delaiTotalDeLaTentative() {
        Map<String, String> conf = configuration(true);
        long debut = System.nanoTime();
        ClientHttp.Tentative lente = new ClientHttp(conf::get).tenter(service(Map.of("kind", "none"), "PT1S"), appel("/lent"));
        long ms = (System.nanoTime() - debut) / 1_000_000;
        assertEquals(Boolean.TRUE, lente.resultat().get("timeout"));
        assertEquals("transitoire", lente.categorie());
        assertTrue(ms < 2500, "délai dépassé après 1 s : " + ms + " ms");
    }

    @Test
    void pointDeJetonEnHttpSansHttpAdmisAucuneRequete() {
        // Service en https, point de jeton en http, sans HTTP_ADMIS : le secret du client ne doit pas partir en clair.
        Map<String, String> conf = configuration(false);
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__URL", "https://127.0.0.1:1/api");
        for (String methode : List.of("client_secret_basic", "client_secret_post")) {
            conf.put("DEFAR_SERVICE__M__FOURNISSEUR__METHODE", methode);
            ClientHttp.Tentative t = new ClientHttp(conf::get).tenter(service(Map.of("kind", "oauth2ClientCredentials"), "PT5S"), appel("/commandes"));
            assertTrue(requetesDeJeton.isEmpty(), methode + " : aucune demande de jeton en http sans HTTP_ADMIS=oui");
            assertEquals("injoignable", t.resultat().get("jeton"), () -> t.resultat().toString());
            assertTrue(String.valueOf(t.resultat().get("message")).contains("https"), () -> t.resultat().toString());
            assertEquals("transitoire", t.categorie());
        }
        // tokenUrl du contrat en http : même refus.
        conf.remove("DEFAR_SERVICE__M__FOURNISSEUR__JETON_URL");
        ClientHttp.Tentative t = new ClientHttp(conf::get).tenter(service(Map.of("kind", "oauth2ClientCredentials", "tokenUrl", base + "/jeton"), "PT5S"),
                appel("/commandes"));
        assertTrue(requetesDeJeton.isEmpty());
        assertEquals("injoignable", t.resultat().get("jeton"));
        // Avec HTTP_ADMIS=oui, le point de jeton en http est admis.
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__HTTP_ADMIS", "oui");
        new ClientHttp(conf::get).tenter(service(Map.of("kind", "oauth2ClientCredentials", "tokenUrl", base + "/jeton"), "PT5S"), appel("/commandes"));
        assertEquals(1, requetesDeJeton.size());
    }

    @Test
    void secretOuAdresseMalFormesSansExceptionNiSecretDansLeMessage() {
        // Fin de ligne CRLF d'un fichier .env : la valeur se termine par \r.
        Map<String, String> conf = configuration(true);
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__JETON", "JETON-SECRET\r");
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__CLE", "CLE-SECRETE\r");
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__MOT_DE_PASSE", "MOT-SECRET");
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__UTILISATEUR", "moi\n");
        ClientHttp client = new ClientHttp(conf::get);
        for (Map<String, Object> auth : List.<Map<String, Object>>of(Map.of("kind", "bearer"), Map.of("kind", "apiKey", "header", "X-Api-Key"),
                Map.of("kind", "apiKey", "header", "En-tête invalide"))) {
            ClientHttp.Tentative t = client.tenter(service(auth, "PT5S"), appel("/commandes"));
            String texte = t.resultat().toString();
            assertEquals(Boolean.TRUE, t.resultat().get("reseau"), texte);
            assertTrue(String.valueOf(t.resultat().get("message")).contains("en-tête"), texte);
            assertFalse(texte.contains("SECRET") || texte.contains("SECRETE"), texte);
            assertEquals("transitoire", t.categorie());
        }
        assertTrue(autorisations.isEmpty(), "rien n'est envoyé avec un en-tête invalide");
        // Adresse sans hôte : pas d'exception non plus.
        conf.put("DEFAR_SERVICE__M__FOURNISSEUR__URL", "http:///sans-hote");
        ClientHttp.Tentative sansHote = new ClientHttp(conf::get).tenter(service(Map.of("kind", "none"), "PT5S"), appel("/commandes"));
        assertEquals(Boolean.TRUE, sansHote.resultat().get("reseau"), sansHote.resultat().toString());
    }

    @Test
    void jetonMalFormeRenduParLePointDeJetonSansException() {
        serveur.removeContext("/jeton");
        serveur.createContext("/jeton", e -> repondre(e, 200, "{\"access_token\":\"JETON-RENDU\\r\",\"expires_in\":3600}"));
        Map<String, String> conf = configuration(true);
        ClientHttp.Tentative t = new ClientHttp(conf::get).tenter(service(Map.of("kind", "oauth2ClientCredentials"), "PT5S"), appel("/commandes"));
        assertFalse(t.resultat().toString().contains("JETON-RENDU"), t.resultat().toString());
        assertEquals("transitoire", t.categorie());
        assertTrue(autorisations.isEmpty());
    }
}
