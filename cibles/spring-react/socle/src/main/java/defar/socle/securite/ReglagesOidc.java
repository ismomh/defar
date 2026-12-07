package defar.socle.securite;

import java.time.Duration;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Fournisseur d'identité de production ({@code defar.oidc.*}, ou les variables d'environnement
 * {@code DEFAR_OIDC_*}).
 *
 * @param issuer    émetteur des jetons (revendication {@code iss}) ; c'est aussi l'adresse que l'interface
 *                  web utilise pour ouvrir une session
 * @param jwkSetUri clés publiques de l'émetteur : adresse {@code https:} ; ou fichier JWKS local
 *                  ({@code file:}, {@code classpath:}) quand le serveur ne doit pas joindre l'émetteur ;
 *                  sans elle, les clés sont trouvées par la découverte OIDC de l'émetteur, au premier jeton
 * @param clientId  client public que l'interface web présente à l'émetteur
 * @param scope     portée demandée par l'interface web
 * @param audiences audiences admises (revendication {@code aud}) ; vide : le nom de l'application
 *                  ({@code app.json}, {@code name}), audience que pose le royaume Keycloak généré
 * @param tolerance écart d'horloge toléré avec l'émetteur sur les dates du jeton ({@code exp}, {@code nbf}) :
 *                  60 s par défaut, comme Spring Security ; un jeton reste donc accepté jusqu'à une minute
 *                  après son expiration
 */
@ConfigurationProperties("defar.oidc")
public record ReglagesOidc(String issuer, String jwkSetUri, String clientId, @DefaultValue("openid profile") String scope,
        @DefaultValue List<String> audiences, @DefaultValue("60s") Duration tolerance) {

    public ReglagesOidc {
        audiences = audiences == null ? List.of() : List.copyOf(audiences);
        if (tolerance == null) {
            tolerance = Duration.ofSeconds(60);
        }
        if (tolerance.isNegative()) {
            throw new IllegalArgumentException("defar.oidc.tolerance ne peut pas être négative : " + tolerance);
        }
    }

    /** Mêmes réglages, avec ces audiences si aucune n'est réglée (les valeurs vides sont ignorées). */
    public ReglagesOidc avecAudiencesParDefaut(List<String> parDefaut) {
        List<String> reglees = audiences.stream().filter(ReglagesOidc::present).map(String::trim).toList();
        return new ReglagesOidc(issuer, jwkSetUri, clientId, scope, reglees.isEmpty() ? List.copyOf(parDefaut) : reglees, tolerance);
    }

    /** Vrai si une configuration de production est présente. */
    public boolean configure() {
        return present(issuer) || present(jwkSetUri);
    }

    static boolean present(String valeur) {
        return valeur != null && !valeur.isBlank();
    }
}
