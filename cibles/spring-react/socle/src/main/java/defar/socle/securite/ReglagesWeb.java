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
 */
@ConfigurationProperties("defar.web")
public record ReglagesWeb(@DefaultValue List<String> originesAutorisees) {
}
