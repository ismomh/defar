package {{paquetage}};

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
{{#war}}
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.servlet.support.SpringBootServletInitializer;
{{/war}}

/**
 * Application {{nom}} ({{libelle}}) : le socle defar exécute le modèle résolu rangé dans
 * {@code defar/modele.json} ; les parties à implémenter sont dans le paquetage {@code defar.ilots}.
 * Écrite par la fabrication : à refabriquer, pas à modifier.
 */
@SpringBootApplication
public class Application{{#war}} extends SpringBootServletInitializer{{/war}} {

    public static void main(String[] arguments) {
        SpringApplication.run(Application.class, arguments);
    }
{{#war}}

    /** Démarrage dans un Tomcat existant. */
    @Override
    protected SpringApplicationBuilder configure(SpringApplicationBuilder application) {
        return application.sources(Application.class);
    }
{{/war}}
}
