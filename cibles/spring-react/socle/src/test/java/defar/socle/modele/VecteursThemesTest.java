package defar.socle.modele;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;

import defar.socle.vecteurs.Vecteurs;

/** Thèmes d'une organisation : {@code tests/vecteurs/themes.json}, puis la lecture du fichier de l'exploitant. */
class VecteursThemesTest {

    private static final String FICHIER = "themes.json";

    @TestFactory
    Stream<DynamicTest> lectures() {
        return Vecteurs.lire(FICHIER, "lectures").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"),
                () -> assertEquals(v.get("fautes"), Themes.lire((String) v.get("texte")).fautes())));
    }

    @TestFactory
    Stream<DynamicTest> choix() {
        return Vecteurs.lire(FICHIER, "choix").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Themes themes = v.get("fichier") == null ? null : Themes.lire((String) v.get("fichier"));
            Themes.Choix choix = Themes.choisir(themes, (String) v.get("demande"));
            assertEquals(v.get("theme"), choix.theme());
            assertEquals(v.get("remarque"), choix.remarque());
        }));
    }

    @Test
    void unFichierAbsentOuIllisibleLaisseLeThemeStandard(@TempDir Path dossier) throws Exception {
        assertNull(Themes.auDemarrage("", null).remarque());
        assertEquals("fichier de thèmes refusé, thème standard appliqué : fichier illisible (DEFAR_THEMES)",
                Themes.auDemarrage(dossier.resolve("absent.json").toString(), null).remarque());
        Path fichier = Files.writeString(dossier.resolve("themes.json"), "{\"format\":\"defar-themes/1\",\"default\":\"a\",\"themes\":{\"a\":{\"band\":\"#E8AD19\"}}}");
        assertEquals("a", Themes.auDemarrage(fichier.toString(), null).theme().get("name"));
    }
}
