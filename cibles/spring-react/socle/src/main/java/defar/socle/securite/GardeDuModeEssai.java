package defar.socle.securite;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.core.env.Environment;

/**
 * Garde-fou du profil {@code essai} : n'importe qui s'y connecte sous n'importe quel persona, sans mot de
 * passe, et les données sont effacées à chaque démarrage. Le profil refuse donc de démarrer si une
 * configuration OIDC de production est présente (signe qu'on l'active par erreur sur un serveur réel),
 * et l'application prévient dans son journal, une fois prête, qu'elle est à l'essai.
 */
public final class GardeDuModeEssai implements ApplicationListener<ApplicationReadyEvent> {

    private static final Logger JOURNAL = LoggerFactory.getLogger(GardeDuModeEssai.class);

    /** Réglages qui désignent un fournisseur d'identité de production. */
    static final List<String> REGLAGES_DE_PRODUCTION = List.of("defar.oidc.issuer", "defar.oidc.jwk-set-uri",
            "spring.security.oauth2.resourceserver.jwt.issuer-uri", "spring.security.oauth2.resourceserver.jwt.jwk-set-uri");

    public GardeDuModeEssai(ReglagesOidc reglages, Environment environnement) {
        List<String> presents = REGLAGES_DE_PRODUCTION.stream().filter(nom -> ReglagesOidc.present(environnement.getProperty(nom))).toList();
        if (reglages.configure() && presents.isEmpty()) {
            presents = List.of("defar.oidc");
        }
        if (!presents.isEmpty()) {
            throw new IllegalStateException("Le profil « essai » refuse de démarrer : une configuration OIDC de production est présente ("
                    + String.join(", ", presents) + "). Le mode essai ouvre l'application à tous, sans mot de passe, et efface "
                    + "ses données à chaque démarrage : retirez cette configuration ou démarrez sans le profil « essai ».");
        }
    }

    @Override
    public void onApplicationEvent(ApplicationReadyEvent evenement) {
        JOURNAL.warn("""

                ****************************************************************************************
                *  MODE ESSAI : connexion sans mot de passe sous n'importe quel persona, horloge figée,  *
                *  données d'essai rechargées à chaque démarrage. NE JAMAIS EXPOSER CETTE APPLICATION.   *
                ****************************************************************************************""");
    }
}
