package defar.socle.essai;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Locale;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.HttpHeaders;

import defar.socle.api.Authentification;

/**
 * Authentification du mode essai (docs/contrat-api.md, « Authentification ») : HTTP Basic, dont le nom
 * d'utilisateur est un persona du jeu d'essai ou son identifiant de connexion ; le mot de passe est
 * ignoré. Réservée au profil {@code essai}.
 */
public final class AuthentificationEssai implements Authentification {

    private static final String PREFIXE = "basic ";

    @Override
    public String identifiant(HttpServletRequest requete) {
        String entete = requete.getHeader(HttpHeaders.AUTHORIZATION);
        if (entete == null || !entete.toLowerCase(Locale.ROOT).startsWith(PREFIXE)) {
            return null;
        }
        String decode;
        try {
            decode = new String(Base64.getDecoder().decode(entete.substring(PREFIXE.length()).trim()), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            return null;
        }
        int separateur = decode.indexOf(':');
        String utilisateur = separateur < 0 ? decode : decode.substring(0, separateur);
        return utilisateur.isEmpty() ? null : utilisateur;
    }

    @Override
    public String defi() {
        return "Basic realm=\"essai\", charset=\"UTF-8\"";
    }
}
