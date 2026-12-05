package defar.socle.securite;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import defar.socle.api.Authentification;
import defar.socle.moteur.Moteur;

/**
 * Authentification de production : le jeton porteur a été vérifié par Spring Security (signature,
 * émetteur, validité, audience) et l'utilisateur lu par {@link ConversionDuJeton}. L'utilisateur est
 * inscrit dans l'annuaire du moteur à chaque requête : ses rôles sont ceux de son jeton du moment.
 */
public final class AuthentificationOidc implements Authentification {

    private final Moteur moteur;

    public AuthentificationOidc(Moteur moteur) {
        this.moteur = moteur;
    }

    @Override
    public String identifiant(HttpServletRequest requete) {
        Authentication authentification = SecurityContextHolder.getContext().getAuthentication();
        if (authentification == null || !(authentification.getDetails() instanceof IdentiteDuJeton identite)) {
            return null;
        }
        moteur.inscrire(identite.login(), identite.login(), identite.libelle(), identite.roles());
        return identite.login();
    }

    @Override
    public String defi() {
        return "Bearer";
    }
}
