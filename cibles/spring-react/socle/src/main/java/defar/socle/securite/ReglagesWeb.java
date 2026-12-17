package defar.socle.securite;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Exposition web ({@code defar.web.*}).
 *
 * @param originesAutorisees origines admises par CORS (ex. {@code https://portail.exemple.org}) ; vide par
 *                           défaut : l'interface est servie par l'application elle-même, et aucune autre
 *                           origine ne peut appeler l'API depuis un navigateur
 * @param adressePublique    adresse publique de l'application (ex. {@code https://salles.exemple.org}) : elle
 *                           nomme la ressource protégée dans ses métadonnées (RFC 9728) et dans
 *                           {@code WWW-Authenticate} ; sans elle, ces adresses se déduisent de la requête
 *                           (en-tête {@code Host}, que le client choisit)
 */
@ConfigurationProperties("defar.web")
public record ReglagesWeb(@DefaultValue List<String> originesAutorisees, String adressePublique) {

    public ReglagesWeb {
        if (adressePublique != null) {
            adressePublique = adressePublique.isBlank() ? null : adressePublique.trim().replaceAll("/+$", "");
        }
    }
}
