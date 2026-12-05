package defar.suiviachats;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Point d'entrée de l'application suivi-achats : tout le reste vient du socle, qui exécute le modèle
 * résolu rangé dans {@code defar/modele.json}.
 */
@SpringBootApplication
public class EssaiSuiviAchats {

    public static void main(String[] arguments) {
        SpringApplication.run(EssaiSuiviAchats.class, arguments);
    }
}
