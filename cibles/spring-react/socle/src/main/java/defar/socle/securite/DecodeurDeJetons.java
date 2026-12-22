package defar.socle.securite;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.text.ParseException;
import java.util.ArrayList;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.core.io.Resource;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtDecoderInitializationException;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.JwtTypeValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.SupplierJwtDecoder;

import com.nimbusds.jose.KeySourceException;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.proc.JWSAlgorithmFamilyJWSKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;

/**
 * Décodeur des jetons porteurs : signature vérifiée par les clés de l'émetteur, puis émetteur, dates de
 * validité (avec la tolérance d'horloge réglée ; {@code exp} exigée), audience et type de jeton
 * ({@code JWT}, {@code at+jwt} de la RFC 9068, ou absent). Émetteur et audience sont obligatoires : sans
 * eux, un jeton délivré par un autre locataire ou pour une autre application serait accepté.
 */
final class DecodeurDeJetons {

    private static final Logger JOURNAL = LoggerFactory.getLogger(DecodeurDeJetons.class);

    private DecodeurDeJetons() {
    }

    /** Types de jeton admis (en-tête {@code typ}, sans égard à la casse) ; un jeton sans {@code typ} est admis. */
    static final List<String> TYPES_ADMIS = List.of("JWT", "at+jwt", "application/at+jwt");

    static JwtDecoder de(ReglagesOidc reglages) {
        if (!ReglagesOidc.present(reglages.issuer())) {
            throw new IllegalStateException("L'émetteur des jetons n'est pas configuré : renseignez DEFAR_OIDC_ISSUER (defar.oidc.issuer), "
                    + "même quand les clés sont données par DEFAR_OIDC_JWK_SET_URI.");
        }
        if (reglages.audiences().isEmpty()) {
            throw new IllegalStateException("Aucune audience n'est exigée des jetons : renseignez DEFAR_OIDC_AUDIENCES (defar.oidc.audiences).");
        }
        String cles = reglages.jwkSetUri();
        NimbusJwtDecoder decodeur;
        if (!ReglagesOidc.present(cles)) {
            return parDecouverte(reglages);
        } else if (cles.startsWith("file:") || cles.startsWith("classpath:")) {
            decodeur = new NimbusJwtDecoder(processeurLocal(cles));
        } else {
            decodeur = NimbusJwtDecoder.withJwkSetUri(cles).build();
        }
        decodeur.setJwtValidator(validateur(reglages));
        return decodeur;
    }

    /**
     * Clés trouvées par la découverte OIDC de l'émetteur, essayée au démarrage puis, tant qu'elle échoue, à chaque
     * jeton : un fournisseur d'identité arrêté n'empêche pas l'application de démarrer (redémarrage du serveur, ordre
     * des services), et elle le retrouve seule. D'ici là, aucun jeton n'est accepté.
     */
    private static JwtDecoder parDecouverte(ReglagesOidc reglages) {
        SupplierJwtDecoder decodeur = new SupplierJwtDecoder(() -> {
            NimbusJwtDecoder trouve = NimbusJwtDecoder.withIssuerLocation(reglages.issuer()).build();
            trouve.setJwtValidator(validateur(reglages));
            return trouve;
        });
        JwtDecoder patient = jeton -> {
            try {
                return decodeur.decode(jeton);
            } catch (JwtDecoderInitializationException e) {
                // Panne du fournisseur, et non jeton refusé (BadJwtException) : 503, voir EmetteurInjoignable.
                throw new JwtException("découverte OIDC impossible", e);
            }
        };
        try {
            patient.decode("");
        } catch (BadJwtException e) {
            JOURNAL.debug("Découverte OIDC de {} réussie", reglages.issuer());
        } catch (JwtException e) {
            JOURNAL.warn("Le fournisseur d'identité {} ne répond pas ou son adresse est fausse ({}) : personne ne peut se connecter ; nouvel essai à "
                    + "chaque requête.", reglages.issuer(), EmetteurInjoignable.racine(e));
        }
        return patient;
    }

    private static OAuth2TokenValidator<Jwt> validateur(ReglagesOidc reglages) {
        List<OAuth2TokenValidator<Jwt>> validateurs = new ArrayList<>();
        // Dates contrôlées avec la tolérance réglée, date d'expiration exigée (docs/contrat-api.md : « exp
        // exigée » ; Spring l'admet absente par défaut) ; l'empreinte de certificat reste celle de Spring.
        JwtTimestampValidator dates = new JwtTimestampValidator(reglages.tolerance());
        dates.setAllowEmptyExpiryClaim(false);
        validateurs.add(dates);
        // Type : JWT (Keycloak…) ou at+jwt (jetons d'accès de la RFC 9068) ; Spring n'admet que JWT par défaut.
        JwtTypeValidator type = new JwtTypeValidator(TYPES_ADMIS);
        type.setAllowEmpty(true);
        validateurs.add(type);
        validateurs.add(new JwtIssuerValidator(reglages.issuer()));
        validateurs.add(new JwtClaimValidator<List<String>>(JwtClaimNames.AUD,
                audiences -> audiences != null && audiences.stream().anyMatch(reglages.audiences()::contains)));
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
        // Les revendications et le type sont contrôlés par les validateurs de Spring Security, pas par Nimbus
        // (qui n'admettrait que « JWT »), comme dans les décodeurs que construit Spring.
        processeur.setJWTClaimsSetVerifier((revendications, contexte) -> {
        });
        processeur.setJWSTypeVerifier((type, contexte) -> {
        });
        return processeur;
    }
}
