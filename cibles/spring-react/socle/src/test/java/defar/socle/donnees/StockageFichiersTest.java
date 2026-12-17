package defar.socle.donnees;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class StockageFichiersTest {

    private static final String ID = "3f2c1b9a-6a3e-4c1d-9f5e-2b7a8c9d0e1f";

    @Test
    void surDisqueLeContenuVaDansLeDossierEtPasEnBase(@TempDir Path dossier) throws IOException {
        StockageFichiers stockage = StockageFichiers.surDisque(dossier, 1024);
        byte[] contenu = "compte rendu".getBytes(StandardCharsets.UTF_8);
        assertNull(stockage.ranger(ID, contenu));
        assertTrue(Files.exists(dossier.resolve("3f").resolve(ID)));
        try (var fichiers = Files.list(dossier.resolve("3f"))) {
            assertTrue(fichiers.allMatch(f -> f.getFileName().toString().equals(ID)), "aucun fichier provisoire ne reste");
        }
        assertArrayEquals(contenu, stockage.lire(ID, null));
        // Un fichier déposé quand le stockage était en base reste lisible.
        assertArrayEquals(contenu, stockage.lire(ID, contenu));
    }

    @Test
    void unContenuAbsentDuDossierEstSignale(@TempDir Path dossier) {
        IllegalStateException erreur = assertThrows(IllegalStateException.class, () -> StockageFichiers.surDisque(dossier, 1024).lire(ID, null));
        assertTrue(erreur.getMessage().startsWith("fichier « " + ID + " » : contenu absent"));
    }

    @Test
    void enBaseLeContenuVaDansLaColonne() {
        byte[] contenu = {1, 2, 3};
        StockageFichiers stockage = StockageFichiers.enBase(10);
        assertArrayEquals(contenu, stockage.ranger(ID, contenu));
        assertArrayEquals(contenu, stockage.lire(ID, contenu));
    }
}
