package defar.gestionsalles;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Point d'entrée de l'application gestion-salles : tout le reste vient du socle, qui exécute le modèle
 * résolu rangé dans {@code defar/modele.json}.
 */
@SpringBootApplication
public class EssaiGestionSalles {

    public static void main(String[] arguments) {
        SpringApplication.run(EssaiGestionSalles.class, arguments);
    }
}
