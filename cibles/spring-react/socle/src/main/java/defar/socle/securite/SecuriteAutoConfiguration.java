package defar.socle.securite;

import java.net.URI;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.HeaderWriter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import defar.socle.api.Authentification;
import defar.socle.api.SuiviDesRequetes;
import defar.socle.configuration.SocleMoteurAutoConfiguration;
import defar.socle.modele.Modele;
import defar.socle.moteur.Moteur;

/**
 * Sécurité de l'application servie par le socle.
 *
 * <ul>
 * <li>Production (tout profil sauf {@code essai}) : serveur de ressources OIDC. Le jeton porteur est
 * vérifié (signature, émetteur, validité, audience) et l'utilisateur lu dans ses revendications
 * ({@link IdentiteDuJeton}). Sans jeton valide, toute route de {@code /api} répond {@code 401}, sauf
 * {@code /api/meta/public} et {@code /api/meta/assets/*} (logo et police) ; les droits du modèle ({@code 403}) restent au moteur. L'application refuse
 * de démarrer sans fournisseur d'identité configuré.</li>
 * <li>Essai : l'authentification HTTP Basic des personas est lue par le socle lui-même
 * ({@code AuthentificationEssai}) ; le profil refuse de démarrer si une configuration OIDC de production
 * est présente, pour qu'une base réelle ne soit jamais servie avec des personas sans mot de passe.</li>
 * </ul>
 *
 * Dans les deux cas : pas de session HTTP ni de jeton CSRF (l'API est sans état, l'authentification
 * vient de l'en-tête {@code Authorization} et jamais d'un cookie), CORS fermé sauf origines déclarées
 * ({@link ReglagesWeb}), en-têtes de sécurité (politique de contenu, {@code nosniff}, cadres interdits,
 * {@code Referrer-Policy}, HSTS en HTTPS).
 */
@AutoConfiguration(after = SocleMoteurAutoConfiguration.class, beforeName = {
        "org.springframework.boot.security.autoconfigure.web.servlet.ServletWebSecurityAutoConfiguration",
        "org.springframework.boot.security.autoconfigure.actuate.web.servlet.ManagementWebSecurityAutoConfiguration",
        "org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration",
        "org.springframework.boot.security.oauth2.server.resource.autoconfigure.OAuth2ResourceServerAutoConfiguration"})
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@ConditionalOnBean(Moteur.class)
@EnableWebSecurity
@EnableConfigurationProperties({ReglagesOidc.class, ReglagesWeb.class})
public class SecuriteAutoConfiguration {

    private static final Logger JOURNAL = LoggerFactory.getLogger(SecuriteAutoConfiguration.class);

    /** Production. */
    @Configuration(proxyBeanMethods = false)
    @Profile("!" + SocleMoteurAutoConfiguration.PROFIL_ESSAI)
    static class Production {

        @Bean
        JwtDecoder decodeurDeJetons(ReglagesOidc reglagesLus, Modele modele) {
            if (!ReglagesOidc.present(reglagesLus.issuer())) {
                throw new IllegalStateException("Aucun émetteur de jetons n'est configuré : renseignez DEFAR_OIDC_ISSUER (exigé même avec "
                        + "DEFAR_OIDC_JWK_SET_URI : sans lui, un jeton d'un autre émetteur signé par les mêmes clés serait accepté), "
                        + "ou démarrez une application d'essai avec le profil « essai ».");
            }
            // Audience exigée : par défaut le nom de l'application, celle que pose le royaume Keycloak généré.
            ReglagesOidc reglages = reglagesLus.avecAudiencesParDefaut(List.of(modele.app().nom()));
            JOURNAL.info("Jetons porteurs acceptés de l'émetteur {} (clés : {}), audiences {}{}, tolérance d'horloge {}", reglages.issuer(),
                    ReglagesOidc.present(reglages.jwkSetUri()) ? reglages.jwkSetUri() : "découverte OIDC", reglages.audiences(),
                    reglagesLus.audiences().stream().anyMatch(ReglagesOidc::present) ? "" : " (par défaut : DEFAR_OIDC_AUDIENCES non renseignée)",
                    reglages.tolerance());
            if (!ReglagesOidc.present(reglages.clientId())) {
                JOURNAL.warn("DEFAR_OIDC_CLIENT_ID n'est pas renseigné : l'interface web ne pourra pas ouvrir de session "
                        + "(l'API reste servie aux porteurs de jetons).");
            }
            return DecodeurDeJetons.de(reglages);
        }

        /** Bean nommé « identite » : le nom du contributeur dans {@code /actuator/health}. */
        @Bean
        SanteIdentite identite(ReglagesOidc reglages) {
            return new SanteIdentite(reglages);
        }

        @Bean
        Authentification authentificationOidc(Moteur moteur) {
            return new AuthentificationOidc(moteur);
        }

        @Bean
        SecurityFilterChain filtresDeProduction(HttpSecurity http, JwtDecoder decodeur, Modele modele, ReglagesOidc reglages,
                ReglagesWeb web, CorsConfigurationSource cors) throws Exception {
            ReponsesDeSecurite refus = new ReponsesDeSecurite(web.adressePublique());
            communs(http, cors, reglages.issuer());
            http.oauth2ResourceServer(serveur -> serveur
                    .jwt(jwt -> jwt.decoder(decodeur).jwtAuthenticationConverter(new ConversionDuJeton(modele)))
                    // Métadonnées de la ressource protégée (RFC 9728), annoncées par WWW-Authenticate : le
                    // fournisseur d'identité qui délivre les jetons acceptés.
                    .protectedResourceMetadata(metadonnees -> metadonnees.protectedResourceMetadataCustomizer(m -> {
                        m.resourceName(modele.app().libelle() != null ? modele.app().libelle() : modele.app().nom());
                        // Aucun jeton lié à un certificat n'est exigé (RFC 8705) : ne pas l'annoncer.
                        m.tlsClientCertificateBoundAccessTokens(false);
                        if (web.adressePublique() != null) {
                            m.resource(web.adressePublique());
                        }
                        if (ReglagesOidc.present(reglages.issuer())) {
                            m.authorizationServer(reglages.issuer());
                        }
                    }))
                    .authenticationEntryPoint(refus));
            http.exceptionHandling(erreurs -> erreurs.authenticationEntryPoint(refus));
            http.addFilterBefore(new EmetteurInjoignable(), BearerTokenAuthenticationFilter.class);
            http.authorizeHttpRequests(acces -> acces
                    .requestMatchers("/api/meta/public", "/api/meta/assets/*").permitAll()
                    .requestMatchers("/api/**").authenticated()
                    // Interface web construite, sonde de santé : publiques.
                    .anyRequest().permitAll());
            return http.build();
        }
    }

    /** Mode essai. */
    @Configuration(proxyBeanMethods = false)
    @Profile(SocleMoteurAutoConfiguration.PROFIL_ESSAI)
    static class Essai {

        @Bean
        GardeDuModeEssai gardeDuModeEssai(ReglagesOidc reglages, Environment environnement) {
            return new GardeDuModeEssai(reglages, environnement);
        }

        @Bean
        SecurityFilterChain filtresDEssai(HttpSecurity http, CorsConfigurationSource cors) throws Exception {
            communs(http, cors, null);
            http.authorizeHttpRequests(acces -> acces.anyRequest().permitAll());
            return http.build();
        }
    }

    /** Origines admises par CORS : aucune par défaut. */
    @Bean
    CorsConfigurationSource sourcesCors(ReglagesWeb reglages) {
        UrlBasedCorsConfigurationSource sources = new UrlBasedCorsConfigurationSource();
        if (!reglages.originesAutorisees().isEmpty()) {
            CorsConfiguration configuration = new CorsConfiguration();
            configuration.setAllowedOrigins(reglages.originesAutorisees());
            configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
            configuration.setAllowedHeaders(List.of("Authorization", "Content-Type"));
            configuration.setExposedHeaders(List.of("Location", "Content-Disposition", "WWW-Authenticate", SuiviDesRequetes.ENTETE));
            configuration.setAllowCredentials(false);
            sources.registerCorsConfiguration("/api/**", configuration);
            JOURNAL.info("CORS ouvert aux origines {}", reglages.originesAutorisees());
        }
        return sources;
    }

    private static void communs(HttpSecurity http, CorsConfigurationSource cors, String emetteur) throws Exception {
        EntetesDeCadres cadres = new EntetesDeCadres(politiqueDeContenu(emetteur, false), politiqueDeContenu(emetteur, true));
        http.csrf(csrf -> csrf.disable())
                .sessionManagement(sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(basic -> basic.disable())
                .formLogin(formulaire -> formulaire.disable())
                .logout(sortie -> sortie.disable())
                .requestCache(cache -> cache.disable())
                .cors(c -> c.configurationSource(cors))
                .headers(entetes -> entetes
                        .frameOptions(options -> options.disable())
                        .addHeaderWriter(cadres)
                        .referrerPolicy(referent -> referent.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN))
                        .httpStrictTransportSecurity(Customizer.withDefaults()));
    }

    /**
     * Chemin de retour du fournisseur d'identité dans l'interface web ({@code CHEMIN_DE_RETOUR} de
     * {@code clients/web/src/session/oidc.ts}). Le renouvellement silencieux de la session y revient dans un
     * cadre caché de l'interface elle-même : c'est la seule page que l'application accepte de voir encadrée,
     * et seulement par elle-même.
     */
    static final String CHEMIN_DE_RETOUR = "/oidc/retour";

    /**
     * {@code Content-Security-Policy} et {@code X-Frame-Options} : tout cadre interdit, sauf le chemin de
     * retour, encadrable par l'application seule ({@code frame-ancestors 'self'}, {@code SAMEORIGIN}).
     */
    private record EntetesDeCadres(String politique, String politiqueDuRetour) implements HeaderWriter {
        @Override
        public void writeHeaders(HttpServletRequest requete, HttpServletResponse reponse) {
            boolean retour = CHEMIN_DE_RETOUR.equals(requete.getRequestURI());
            if (!reponse.containsHeader("Content-Security-Policy")) {
                reponse.setHeader("Content-Security-Policy", retour ? politiqueDuRetour : politique);
            }
            if (!reponse.containsHeader("X-Frame-Options")) {
                reponse.setHeader("X-Frame-Options", retour ? "SAMEORIGIN" : "DENY");
            }
        }
    }

    /**
     * Politique de contenu de l'interface web : tout vient de l'application, sauf l'émetteur des jetons,
     * que l'interface appelle (découverte, jetons) et ouvre dans un cadre caché pour renouveler la session ;
     * ce cadre revient ensuite sur le chemin de retour de l'application ({@code frame-src 'self'}).
     * Les styles en ligne sont admis : la bibliothèque de composants les produit.
     *
     * @param retour politique du chemin de retour : encadrable par l'application elle-même
     */
    static String politiqueDeContenu(String emetteur, boolean retour) {
        String origine = origine(emetteur);
        String connexions = Stream.of("'self'", origine).filter(s -> s != null).collect(Collectors.joining(" "));
        return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; "
                + "connect-src " + connexions + "; frame-src " + (origine == null ? "'none'" : connexions) + "; "
                + "frame-ancestors " + (retour ? "'self'" : "'none'") + "; base-uri 'self'; form-action " + connexions + "; object-src 'none'";
    }

    private static String origine(String adresse) {
        if (!ReglagesOidc.present(adresse)) {
            return null;
        }
        try {
            URI uri = URI.create(adresse);
            return uri.getScheme() == null || uri.getHost() == null ? null
                    : uri.getScheme() + "://" + uri.getHost() + (uri.getPort() < 0 ? "" : ":" + uri.getPort());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
