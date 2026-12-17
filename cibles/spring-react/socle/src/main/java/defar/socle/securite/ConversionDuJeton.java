package defar.socle.securite;

import java.util.Set;

import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import defar.socle.modele.Modele;

/**
 * Jeton vérifié → authentification Spring Security dont le nom est l'identifiant de connexion et le
 * détail l'{@link IdentiteDuJeton}. Un jeton sans identifiant de connexion est refusé ({@code 401}).
 * Les rôles sont aussi rendus comme autorités ({@code ROLE_<rôle>}) pour qui voudrait s'en servir
 * dans une API d'application ; les droits du modèle, eux, sont appliqués par le moteur.
 */
final class ConversionDuJeton implements Converter<Jwt, AbstractAuthenticationToken> {

    private final Modele modele;
    private final Set<String> rolesApplicatifs;

    ConversionDuJeton(Modele modele) {
        this.modele = modele;
        this.rolesApplicatifs = modele.roles().keySet();
    }

    @Override
    public AbstractAuthenticationToken convert(Jwt jeton) {
        IdentiteDuJeton identite;
        try {
            identite = IdentiteDuJeton.lire(jeton.getClaims(), modele.app(), rolesApplicatifs);
        } catch (IllegalArgumentException e) {
            throw new IdentiteIllisible(e.getMessage());
        }
        JwtAuthenticationToken authentification = new JwtAuthenticationToken(jeton,
                AuthorityUtils.createAuthorityList(identite.roles().stream().map(role -> "ROLE_" + role).toArray(String[]::new)), identite.login());
        authentification.setDetails(identite);
        return authentification;
    }
}
