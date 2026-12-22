package defar.socle.securite;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import defar.socle.modele.Application;
import defar.socle.modele.Modeles;

class IdentiteDuJetonTest {

    private static final Set<String> ROLES = Set.of("agent", "directeur", "gestionnaire-salles");
    private static final Application GESTION_SALLES = Modeles.gestionSalles().app();

    private static Application avec(String revendicationLogin, String revendicationRoles) {
        Application a = GESTION_SALLES;
        Application.Utilisateurs u = a.utilisateurs();
        return new Application(a.nom(), a.libelle(), a.description(), a.version(), a.langue(), a.fuseau(), a.devise(), a.designSystem(), a.cible(),
                a.fournisseurIdentite(), new Application.Utilisateurs(u.entite(), u.identifiant(), u.courriel(), revendicationLogin), revendicationRoles, a.courrielsSansContenu());
    }

    @Test
    void parDefautPreferredUsernameEtRoles() {
        IdentiteDuJeton identite = IdentiteDuJeton.lire(Map.of("preferred_username", "A001", "name", "Awa Diop", "roles", List.of("offline_access", "agent")),
                GESTION_SALLES, ROLES);
        assertEquals(new IdentiteDuJeton("A001", "Awa Diop", List.of("agent")), identite);
    }

    @Test
    void sansRolesLesRolesDuRoyaumeKeycloakSontLus() {
        IdentiteDuJeton identite = IdentiteDuJeton.lire(Map.of("preferred_username", "A001", "realm_access", Map.of("roles", List.of("directeur", "uma_authorization"))),
                GESTION_SALLES, ROLES);
        assertEquals(List.of("directeur"), identite.roles());
        assertEquals("A001", identite.libelle());
    }

    @Test
    void lesRevendicationsDuModeleLEmportent() {
        Map<String, Object> revendications = Map.of("preferred_username", "awa", "matricule", "A001", "roles", List.of("directeur"),
                "resource_access", Map.of("gestion-salles", Map.of("roles", List.of("agent", "gestionnaire-salles"))));
        IdentiteDuJeton identite = IdentiteDuJeton.lire(revendications, avec("matricule", "resource_access.gestion-salles.roles"), ROLES);
        assertEquals(new IdentiteDuJeton("A001", "A001", List.of("agent", "gestionnaire-salles")), identite);
    }

    @Test
    void desRolesEnTexteSontAdmis() {
        assertEquals(List.of("agent", "directeur"),
                IdentiteDuJeton.lire(Map.of("preferred_username", "A001", "groupes", "agent directeur,inconnu"), avec(null, "groupes"), ROLES).roles());
    }

    @Test
    void unJetonSansIdentifiantDeConnexionEstRefuse() {
        IllegalArgumentException refus = assertThrows(IllegalArgumentException.class,
                () -> IdentiteDuJeton.lire(Map.of("preferred_username", "A001"), avec("matricule", null), ROLES));
        assertEquals("le jeton ne porte pas l'identifiant de connexion (revendication « matricule »)", refus.getMessage());
    }
}
