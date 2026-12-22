package defar.socle.modele;

import java.time.ZoneId;
import java.util.Map;

/**
 * Identité et réglages de l'application (rubrique {@code app} du modèle résolu).
 *
 * @param nom          nom technique
 * @param libelle      nom affiché
 * @param description  description, ou {@code null}
 * @param version      version de l'application
 * @param langue       langue des libellés et des messages
 * @param fuseau       fuseau de l'application : celui de « today » et des dates-heures sans décalage
 * @param devise       devise des montants, ou {@code null}
 * @param designSystem réglages d'apparence, servis à l'interface ; logo et police y sont des ressources {@code { resource, mediaType }}, servies sous {@code /api/meta/assets/<empreinte>}
 * @param cible        rubrique {@code target} du manifeste, telle quelle
 * @param fournisseurIdentite nom du fournisseur d'identité, ou {@code null}
 * @param utilisateurs entité des utilisateurs, ou {@code null} si l'application n'en déclare pas
 * @param revendicationRoles revendication du jeton qui porte les rôles applicatifs, ou {@code null}
 * @param courrielsSansContenu {@code email.content} vaut {@code notice} : un courriel ne cite rien de la notification
 */
public record Application(String nom, String libelle, String description, String version, String langue, ZoneId fuseau,
        String devise, Map<String, Object> designSystem, Map<String, Object> cible, String fournisseurIdentite,
        Utilisateurs utilisateurs, String revendicationRoles, boolean courrielsSansContenu) {

    /**
     * Entité des utilisateurs ({@code auth.user} du manifeste).
     *
     * @param entite      référence de l'entité (« rh-socle:Agent »)
     * @param identifiant attribut qui porte l'identifiant de connexion
     * @param courriel    attribut qui porte l'adresse électronique, ou {@code null}
     * @param revendication revendication du jeton qui porte l'identifiant de connexion, ou {@code null}
     *                    (le serveur prend alors {@code preferred_username})
     */
    public record Utilisateurs(String entite, String identifiant, String courriel, String revendication) {
    }
}
