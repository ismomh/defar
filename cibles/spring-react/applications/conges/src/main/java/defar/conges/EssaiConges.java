package defar.conges;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Point d'entrée de l'application conges : tout le reste vient du socle, qui exécute le modèle
 * résolu rangé dans {@code defar/modele.json}.
 */
@SpringBootApplication
public class EssaiConges {

    public static void main(String[] arguments) {
        SpringApplication.run(EssaiConges.class, arguments);
    }
}
