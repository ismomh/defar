package defar.socle.api;

import java.io.IOException;

import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Interface web construite ({@code clients/web}), rangée par la fabrication dans
 * {@code classpath:/static/} et servie à la racine. C'est une application d'une seule page : une adresse
 * de l'interface ({@code /reservations/mes-reservations}) qui ne désigne aucun fichier rend
 * {@code index.html}, et le client choisit la page. Une adresse qui a l'air d'un fichier
 * ({@code /assets/inconnu.js}) reste introuvable, et {@code /api} n'est jamais concerné : ses routes
 * passent avant les ressources.
 */
public final class InterfaceWeb implements WebMvcConfigurer {

    static final String DOSSIER = "static/";
    static final String PAGE = "index.html";

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registre) {
        registre.addResourceHandler("/**")
                .addResourceLocations("classpath:/" + DOSSIER)
                .resourceChain(true)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String chemin, Resource dossier) throws IOException {
                        Resource demande = dossier.createRelative(chemin);
                        if (demande.exists() && demande.isReadable()) {
                            return demande;
                        }
                        boolean pageDeLInterface = !chemin.startsWith("api/") && !chemin.substring(chemin.lastIndexOf('/') + 1).contains(".");
                        return pageDeLInterface ? new ClassPathResource(DOSSIER + PAGE) : null;
                    }
                });
    }
}
