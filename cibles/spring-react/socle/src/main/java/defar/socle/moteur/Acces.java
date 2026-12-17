package defar.socle.moteur;

import java.util.List;

import defar.socle.modele.NiveauAcces;
import defar.socle.modele.RoleModule.Droits;

/**
 * Accès d'une session à un enregistrement : les droits de ses rôles s'additionnent, chaque rôle ne
 * comptant que pour les enregistrements que son filtre lui montre ; l'approbateur d'un circuit voit
 * l'enregistrement en lecture.
 *
 * @param roles       rôles de la session qui montrent l'enregistrement
 * @param approbateur l'utilisateur est, ou a été, approbateur désigné d'un circuit de l'enregistrement
 * @param systeme     accès du système : tout est permis
 */
public record Acces(List<RoleSur> roles, boolean approbateur, boolean systeme) {

    /**
     * Rôle de module et ses droits sur une entité.
     *
     * @param role   référence qualifiée du rôle
     * @param droits ses droits sur l'entité
     */
    public record RoleSur(String role, Droits droits) {
    }

    public static final Acces SYSTEME = new Acces(List.of(), false, true);

    public boolean visible() {
        return systeme || !roles.isEmpty() || approbateur;
    }

    public boolean modification() {
        return systeme || roles.stream().anyMatch(r -> r.droits().modifier());
    }

    public boolean suppression() {
        return systeme || roles.stream().anyMatch(r -> r.droits().supprimer());
    }

    /** Niveau d'accès à un membre de l'enregistrement. */
    public NiveauAcces niveau(String membre) {
        if (systeme) {
            return NiveauAcces.WRITE;
        }
        NiveauAcces niveau = approbateur ? NiveauAcces.READ : NiveauAcces.NONE;
        for (RoleSur role : roles) {
            NiveauAcces duRole = niveauDe(role.droits(), membre);
            niveau = duRole.compareTo(niveau) > 0 ? duRole : niveau;
        }
        return niveau;
    }

    /** Niveau qu'un rôle donne à un membre : celui qu'il déclare pour lui, sinon celui de l'entité. */
    static NiveauAcces niveauDe(Droits droits, String membre) {
        NiveauAcces propre = membre == null ? null : droits.attributs().get(membre);
        return propre == null ? droits.acces() : propre;
    }
}
