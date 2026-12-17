package defar.socle.moteur;

import java.util.Collection;
import java.util.List;

/**
 * Annuaire des utilisateurs de l'application : ce que le moteur sait d'un identifiant de connexion sans
 * fiche dans l'entité des utilisateurs (son libellé), et qui porte un rôle ({@code roleMembers},
 * approbateurs et destinataires par rôle).
 *
 * <p>À l'essai, l'annuaire est le jeu des personas, en mémoire ({@link AnnuaireEnMemoire}). En production,
 * il est rangé dans la base ({@link AnnuairePersistant}, table {@code defar_utilisateur}) : il connaît les
 * personnes déclarées par la configuration et toutes celles qui se sont présentées avec un jeton valide,
 * depuis n'importe quelle instance et avant le dernier redémarrage ; libellé et rôles sont ceux du dernier
 * jeton présenté.
 */
public interface Annuaire {

    /**
     * Une personne de l'annuaire.
     *
     * @param id      identifiant (clé du persona à l'essai), sinon l'identifiant de connexion
     * @param login   identifiant de connexion
     * @param libelle nom affiché, ou {@code null} (l'identifiant de connexion en tient lieu)
     * @param roles   rôles applicatifs retenus par le modèle
     */
    record Personne(String id, String login, String libelle, List<String> roles) {

        public Personne {
            roles = List.copyOf(roles);
        }
    }

    /** Inscrit une personne, ou met à jour son libellé et ses rôles : à l'essai les personas, en production à chaque jeton. */
    void inscrire(Personne personne);

    /** La personne d'un identifiant de connexion, ou {@code null} si l'annuaire ne la connaît pas. */
    Personne trouver(String login);

    /**
     * La personne telle qu'elle s'est inscrite en dernier auprès de cette instance (l'utilisateur de la
     * requête, que son jeton vient d'inscrire), à défaut {@link #trouver}.
     */
    default Personne presentee(String login) {
        return trouver(login);
    }

    /** Toutes les personnes connues : dans l'ordre d'inscription à l'essai, par identifiant de connexion sinon. */
    List<Personne> personnes();

    /** Identifiants de connexion des personnes qui portent au moins un de ces rôles applicatifs, triés. */
    List<String> membres(Collection<String> rolesApplicatifs);
}
