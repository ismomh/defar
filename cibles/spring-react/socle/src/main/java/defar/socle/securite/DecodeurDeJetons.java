package defar.socle.securite;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.text.ParseException;
import java.util.ArrayList;
import java.util.List;

import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.core.io.Resource;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

import com.nimbusds.jose.KeySourceException;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.proc.JWSAlgorithmFamilyJWSKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;

/**
 * Décodeur des jetons porteurs : signature vérifiée par les clés de l'émetteur, puis émetteur, dates de
 * validité (avec la tolérance d'horloge réglée) et, si elle est configurée, audience.
 */
final class DecodeurDeJetons {

    private DecodeurDeJetons() {
    }

    static JwtDecoder de(ReglagesOidc reglages) {
        String cles = reglages.jwkSetUri();
        NimbusJwtDecoder decodeur;
        if (!ReglagesOidc.present(cles)) {
            decodeur = NimbusJwtDecoder.withIssuerLocation(reglages.issuer()).build();
        } else if (cles.startsWith("file:") || cles.startsWith("classpath:")) {
            decodeur = new NimbusJwtDecoder(processeurLocal(cles));
        } else {
            decodeur = NimbusJwtDecoder.withJwkSetUri(cles).build();
        }
        decodeur.setJwtValidator(validateur(reglages));
        return decodeur;
    }

    private static OAuth2TokenValidator<Jwt> validateur(ReglagesOidc reglages) {
        List<OAuth2TokenValidator<Jwt>> validateurs = new ArrayList<>();
        // Dates contrôlées avec la tolérance réglée ; type et empreinte de certificat restent ceux de Spring.
        validateurs.add(new JwtTimestampValidator(reglages.tolerance()));
        if (ReglagesOidc.present(reglages.issuer())) {
            validateurs.add(new JwtIssuerValidator(reglages.issuer()));
        }
        if (!reglages.audiences().isEmpty()) {
            validateurs.add(new JwtClaimValidator<List<String>>(JwtClaimNames.AUD,
                    audiences -> audiences != null && audiences.stream().anyMatch(reglages.audiences()::contains)));
        }
        return JwtValidators.createDefaultWithValidators(validateurs);
    }

    /** Clés lues une fois pour toutes dans un fichier JWKS (émetteur injoignable depuis le serveur, essais). */
    private static DefaultJWTProcessor<SecurityContext> processeurLocal(String emplacement) {
        Resource ressource = new DefaultResourceLoader().getResource(emplacement);
        JWKSet cles;
        try (InputStream flux = ressource.getInputStream()) {
            cles = JWKSet.load(flux);
        } catch (IOException e) {
            throw new UncheckedIOException("clés de l'émetteur illisibles : " + emplacement, e);
        } catch (ParseException e) {
            throw new IllegalStateException("clés de l'émetteur illisibles (JWKS attendu) : " + emplacement, e);
        }
        DefaultJWTProcessor<SecurityContext> processeur = new DefaultJWTProcessor<>();
        try {
            processeur.setJWSKeySelector(JWSAlgorithmFamilyJWSKeySelector.fromJWKSource(new ImmutableJWKSet<>(cles)));
        } catch (KeySourceException e) {
            throw new IllegalStateException("aucune clé de signature utilisable dans " + emplacement, e);
        }
        // Les revendications sont contrôlées par les validateurs de Spring Security, pas par Nimbus.
        processeur.setJWTClaimsSetVerifier((revendications, contexte) -> {
        });
        return processeur;
    }
}
