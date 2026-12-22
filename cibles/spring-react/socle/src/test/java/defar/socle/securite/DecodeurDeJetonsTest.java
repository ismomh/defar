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

    /**
     * docs/contrat-api.md, « Authentification » (écart 56 de dotnet-react) : jeton non signé refusé, {@code nbf}
     * contrôlé s'il est présent ; et les falsifications sondées par la relecture adverse de dotnet-react.
     */
    @Test
    void unJetonForgeOuPasEncoreValableEstRefuse() throws Exception {
        String valable = EMETTEUR.signer(null, contenu().build());
        assertEquals("A003", decodeur().decode(valable).getClaimAsString("preferred_username"));
        String[] parties = valable.split("\\.");
        java.util.Base64.Encoder base64 = java.util.Base64.getUrlEncoder().withoutPadding();
        // Non signé (alg: none).
        String nonSigne = new com.nimbusds.jwt.PlainJWT(contenu().build()).serialize();
        // Charge utile changée après la signature (autre identifiant de connexion).
        String modifie = parties[0] + "." + base64.encodeToString(contenu().claim("preferred_username", "D900").build().toString()
                .getBytes(java.nio.charset.StandardCharsets.UTF_8)) + "." + parties[2];
        // Signature vide.
        String sansSignature = parties[0] + "." + parties[1] + ".";
        // Signé par une autre clé (autre kid), ou par la même identité de clé mais une autre clé.
        String autreCle = JetonsDeTest.nouveau("cle-inconnue").signer(null, contenu().build());
        String usurpe = JetonsDeTest.nouveau("cle-decodeur").signer(null, contenu().build());
        // Confusion d'algorithme : HMAC dont le secret est la clé publique (lue dans le JWKS).
        String jwks = java.nio.file.Files.readString(java.nio.file.Path.of(java.net.URI.create(EMETTEUR.ecrireJwks(dossier))));
        com.nimbusds.jose.JWSObject hmac = new com.nimbusds.jwt.SignedJWT(new com.nimbusds.jose.JWSHeader.Builder(com.nimbusds.jose.JWSAlgorithm.HS256)
                .keyID("cle-decodeur").build(), contenu().build());
        hmac.sign(new com.nimbusds.jose.crypto.MACSigner(jwks.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        // Pas encore valable : nbf dans dix minutes (au-delà de la tolérance de 60 s).
        String plusTard = EMETTEUR.signer(null, contenu().notBeforeTime(Date.from(Instant.now().plusSeconds(600))).build());
        for (String jeton : List.of(nonSigne, modifie, sansSignature, autreCle, usurpe, hmac.serialize(), plusTard)) {
            assertThrows(JwtException.class, () -> decodeur().decode(jeton), jeton);
        }
        // nbf dans la tolérance : accepté.
        String bientot = EMETTEUR.signer(null, contenu().notBeforeTime(Date.from(Instant.now().plusSeconds(20))).build());
        assertEquals("A003", decodeur().decode(bientot).getClaimAsString("preferred_username"));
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

    /**
     * Fournisseur d'identité arrêté au démarrage de l'application : elle démarre, ne fait confiance à aucun jeton (panne, et non
     * refus : pas de BadJwtException), puis l'accepte sans redémarrer dès que la découverte répond ; un jeton faux reste refusé.
     */
    @Test
    void unEmetteurInjoignableAuDemarrageEstRetrouveEnsuite() throws Exception {
        int port;
        try (java.net.ServerSocket libre = new java.net.ServerSocket(0, 1, java.net.InetAddress.getByName("127.0.0.1"))) {
            port = libre.getLocalPort();
        }
        String emetteur = "http://127.0.0.1:" + port;
        JwtDecoder decodeur = DecodeurDeJetons.de(new ReglagesOidc(emetteur, null, "app", "openid", List.of(JetonsDeTest.AUDIENCE), null));
        String jeton = EMETTEUR.jeton(emetteur, Instant.now().plusSeconds(600), Map.of("preferred_username", "A001"));
        JwtException panne = assertThrows(JwtException.class, () -> decodeur.decode(jeton));
        org.junit.jupiter.api.Assertions.assertFalse(panne instanceof org.springframework.security.oauth2.jwt.BadJwtException, "une panne n'est pas un refus");

        String cles = java.nio.file.Files.readString(Path.of(java.net.URI.create(EMETTEUR.ecrireJwks(dossier))));
        com.sun.net.httpserver.HttpServer serveur = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", port), 0);
        servir(serveur, "/.well-known/openid-configuration", "{\"issuer\":\"" + emetteur + "\",\"jwks_uri\":\"" + emetteur + "/cles\"}");
        servir(serveur, "/cles", cles);
        serveur.start();
        try {
            assertEquals("A001", decodeur.decode(jeton).getClaimAsString("preferred_username"));
            assertThrows(org.springframework.security.oauth2.jwt.BadJwtException.class,
                    () -> decodeur.decode(JetonsDeTest.nouveau("cle-inconnue").jeton(emetteur, Instant.now().plusSeconds(600), Map.of())));
        } finally {
            serveur.stop(0);
        }
    }

    private static void servir(com.sun.net.httpserver.HttpServer serveur, String chemin, String json) {
        serveur.createContext(chemin, echange -> {
            byte[] octets = json.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            echange.getResponseHeaders().add("Content-Type", "application/json");
            echange.sendResponseHeaders(200, octets.length);
            echange.getResponseBody().write(octets);
            echange.close();
        });
    }

    /** La panne devient un 503 lisible, sans dévoiler l'adresse du fournisseur ; toute autre erreur suit son cours. */
    @Test
    void unePanneDeLEmetteurEstUn503() throws Exception {
        var reponse = new org.springframework.mock.web.MockHttpServletResponse();
        new EmetteurInjoignable().doFilter(new org.springframework.mock.web.MockHttpServletRequest("GET", "/api/meta/session"), reponse, (q, r) -> {
            throw new org.springframework.security.authentication.AuthenticationServiceException("panne", new java.net.ConnectException("identite.exemple.test"));
        });
        assertEquals(503, reponse.getStatus());
        assertTrue(reponse.getContentAsString().contains("identity-unavailable") && !reponse.getContentAsString().contains("exemple.test"), reponse.getContentAsString());
    }
}
