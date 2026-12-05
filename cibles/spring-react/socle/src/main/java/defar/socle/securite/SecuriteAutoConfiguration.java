package defar.socle.securite;

import java.net.URI;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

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
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import defar.socle.api.Authentification;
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
 * {@code /api/meta/public} ; les droits du modèle ({@code 403}) restent au moteur. L'application refuse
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
        JwtDecoder decodeurDeJetons(ReglagesOidc reglages) {
            if (!reglages.configure()) {
                throw new IllegalStateException("Aucun fournisseur d'identité n'est configuré : renseignez DEFAR_OIDC_ISSUER "
                        + "(et au besoin DEFAR_OIDC_JWK_SET_URI), ou démarrez une application d'essai avec le profil « essai ».");
            }
            JOURNAL.info("Jetons porteurs acceptés de l'émetteur {} (clés : {}){}", reglages.issuer(),
                    ReglagesOidc.present(reglages.jwkSetUri()) ? reglages.jwkSetUri() : "découverte OIDC",
                    reglages.audiences().isEmpty() ? "" : ", audiences " + reglages.audiences());
            return DecodeurDeJetons.de(reglages);
        }

        @Bean
        Authentification authentificationOidc(Moteur moteur) {
            return new AuthentificationOidc(moteur);
        }

        @Bean
        SecurityFilterChain filtresDeProduction(HttpSecurity http, JwtDecoder decodeur, Modele modele, ReglagesOidc reglages,
                CorsConfigurationSource cors) throws Exception {
            ReponsesDeSecurite refus = new ReponsesDeSecurite();
            communs(http, cors, politiqueDeContenu(reglages.issuer()));
            http.oauth2ResourceServer(serveur -> serveur
                    .jwt(jwt -> jwt.decoder(decodeur).jwtAuthenticationConverter(new ConversionDuJeton(modele)))
                    .authenticationEntryPoint(refus));
            http.exceptionHandling(erreurs -> erreurs.authenticationEntryPoint(refus));
            http.authorizeHttpRequests(acces -> acces
                    .requestMatchers("/api/meta/public").permitAll()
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
            communs(http, cors, politiqueDeContenu(null));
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
            configuration.setAllowedMethods(List.of("GET", "POST", "PATCH", "DELETE"));
            configuration.setAllowedHeaders(List.of("Authorization", "Content-Type"));
            configuration.setExposedHeaders(List.of("Location", "Content-Disposition", "WWW-Authenticate"));
            configuration.setAllowCredentials(false);
            sources.registerCorsConfiguration("/api/**", configuration);
            JOURNAL.info("CORS ouvert aux origines {}", reglages.originesAutorisees());
        }
        return sources;
    }

    private static void communs(HttpSecurity http, CorsConfigurationSource cors, String politique) throws Exception {
        http.csrf(csrf -> csrf.disable())
                .sessionManagement(sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(basic -> basic.disable())
                .formLogin(formulaire -> formulaire.disable())
                .logout(sortie -> sortie.disable())
                .requestCache(cache -> cache.disable())
                .cors(c -> c.configurationSource(cors))
                .headers(entetes -> entetes
                        .contentSecurityPolicy(csp -> csp.policyDirectives(politique))
                        .referrerPolicy(referent -> referent.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN))
                        .frameOptions(cadres -> cadres.deny())
                        .httpStrictTransportSecurity(Customizer.withDefaults()));
    }

    /**
     * Politique de contenu de l'interface web : tout vient de l'application, sauf l'émetteur des jetons,
     * que l'interface appelle (découverte, jetons) et ouvre dans un cadre caché pour renouveler la session.
     * Les styles en ligne sont admis : la bibliothèque de composants les produit.
     */
    static String politiqueDeContenu(String emetteur) {
        String origine = origine(emetteur);
        String connexions = Stream.of("'self'", origine).filter(s -> s != null).collect(Collectors.joining(" "));
        return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; "
                + "connect-src " + connexions + "; frame-src " + (origine == null ? "'none'" : origine) + "; frame-ancestors 'none'; "
                + "base-uri 'self'; form-action " + connexions + "; object-src 'none'";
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
