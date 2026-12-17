package defar.socle.donnees;

import java.nio.file.Path;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.util.unit.DataSize;

/**
 * Fichiers déposés ({@code defar.fichiers.*}, ou {@code DEFAR_FICHIERS_*}).
 *
 * @param stockage       {@code base} (par défaut) ou {@code disque}
 * @param dossier        dossier du stockage {@code disque}, partagé par les instances
 * @param tailleMaximale taille maximale d'un fichier déposé (12 Mo par défaut) ; elle règle aussi la taille
 *                       admise d'un dépôt {@code multipart/form-data}
 */
@ConfigurationProperties("defar.fichiers")
public record ReglagesFichiers(@DefaultValue("base") Stockage stockage, Path dossier, @DefaultValue("12MB") DataSize tailleMaximale) {

    /** Où vit le contenu. */
    public enum Stockage {
        BASE, DISQUE
    }

    public StockageFichiers enOeuvre() {
        if (stockage == Stockage.DISQUE) {
            if (dossier == null) {
                throw new IllegalStateException("defar.fichiers.stockage=disque demande defar.fichiers.dossier (DEFAR_FICHIERS_DOSSIER)");
            }
            return StockageFichiers.surDisque(dossier.toAbsolutePath(), tailleMaximale.toBytes());
        }
        return StockageFichiers.enBase(tailleMaximale.toBytes());
    }
}
