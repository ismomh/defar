package defar.socle.moteur;

import java.time.Duration;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Annuaire de la production ({@code defar.annuaire.*}, ou {@code DEFAR_ANNUAIRE_*}) ; sans effet à l'essai,
 * où l'annuaire est le jeu des personas.
 *
 * @param rafraichissement durée pendant laquelle une instance ne réécrit pas une personne dont le jeton n'a
 *                         changé ni de libellé ni de rôles (5 minutes par défaut) : précision de la dernière
 *                         connexion
 * @param personnes        personnes connues avant de s'être présentées (approbateurs, destinataires par rôle) ;
 *                         dès qu'une personne se présente, son dernier jeton l'emporte
 * @param conservation     durée au-delà de laquelle une personne qui ne s'est plus présentée est oubliée
 *                         (plus membre d'aucun rôle, libellé = identifiant, ligne supprimée) ; non renseignée :
 *                         gardée sans limite (données personnelles : nom, rôles, dates de connexion)
 */
@ConfigurationProperties("defar.annuaire")
public record ReglagesAnnuaire(@DefaultValue("5m") Duration rafraichissement, List<PersonneDeclaree> personnes, Duration conservation) {

    public ReglagesAnnuaire {
        personnes = personnes == null ? List.of() : List.copyOf(personnes);
        if (rafraichissement.isNegative()) {
            throw new IllegalArgumentException("defar.annuaire.rafraichissement ne peut pas être négatif : " + rafraichissement);
        }
        if (conservation != null && (conservation.isNegative() || conservation.isZero())) {
            throw new IllegalArgumentException("defar.annuaire.conservation doit être positive : " + conservation);
        }
    }

    /**
     * Personne déclarée par la configuration ({@code defar.annuaire.personnes[0].login=…}).
     *
     * @param login   identifiant de connexion (obligatoire)
     * @param libelle nom affiché (à défaut, l'identifiant de connexion)
     * @param roles   rôles applicatifs ; ceux que le modèle ne déclare pas sont ignorés
     */
    public record PersonneDeclaree(String login, String libelle, List<String> roles) {

        public PersonneDeclaree {
            if (login == null || login.isBlank()) {
                throw new IllegalArgumentException("defar.annuaire.personnes : chaque personne déclarée a un identifiant de connexion (login)");
            }
            roles = roles == null ? List.of() : List.copyOf(roles);
        }
    }
}
