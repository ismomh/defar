package defar.socle.securite;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Date;
import java.util.Map;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;

/**
 * Émetteur de jetons pour les tests : une clé RSA engendrée pour l'occasion, dont la partie publique
 * est écrite dans un fichier JWKS local ({@code defar.oidc.jwk-set-uri=file:…}).
 */
final class JetonsDeTest {

    static final String EMETTEUR = "https://identite.exemple.test/realms/defar";
    /** Audience posée par défaut : le nom de l'application de test (gestion-salles), audience exigée par défaut. */
    static final String AUDIENCE = "gestion-salles";

    private final RSAKey cle;

    private JetonsDeTest(String identifiant) {
        try {
            this.cle = new RSAKeyGenerator(2048).keyID(identifiant).generate();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    static JetonsDeTest nouveau(String identifiant) {
        return new JetonsDeTest(identifiant);
    }

    /** Écrit les clés publiques dans un fichier JWKS ; rend son adresse {@code file:}. */
    String ecrireJwks(Path dossier) {
        try {
            Path fichier = dossier.resolve("jwks-" + cle.getKeyID() + ".json");
            Files.writeString(fichier, new JWKSet(cle.toPublicJWK()).toString(), StandardCharsets.UTF_8);
            return fichier.toUri().toString();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Jeton signé de l'émetteur, valable une heure, avec ces revendications en plus. */
    String jeton(Map<String, Object> revendications) {
        return jeton(EMETTEUR, Instant.now().plusSeconds(3600), revendications);
    }

    String jeton(String emetteur, Instant expiration, Map<String, Object> revendications) {
        // Délivré avant son expiration, même pour un jeton déjà expiré (sinon il serait illisible, pas expiré).
        Instant delivrance = Instant.now().minusSeconds(60);
        if (!delivrance.isBefore(expiration)) {
            delivrance = expiration.minusSeconds(300);
        }
        JWTClaimsSet.Builder contenu = new JWTClaimsSet.Builder().issuer(emetteur).subject("sujet")
                .issueTime(Date.from(delivrance)).expirationTime(Date.from(expiration));
        if (!revendications.containsKey("aud")) {
            contenu.audience(AUDIENCE);
        }
        revendications.forEach(contenu::claim);
        return signer(null, contenu.build());
    }

    /** Jeton signé de ces revendications exactement (rien d'ajouté), avec ce type d'en-tête ({@code typ}) ou sans. */
    String signer(String type, JWTClaimsSet contenu) {
        JWSHeader.Builder entete = new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(cle.getKeyID());
        if (type != null) {
            entete.type(new JOSEObjectType(type));
        }
        SignedJWT jeton = new SignedJWT(entete.build(), contenu);
        try {
            jeton.sign(new RSASSASigner(cle));
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
        return jeton.serialize();
    }
}
