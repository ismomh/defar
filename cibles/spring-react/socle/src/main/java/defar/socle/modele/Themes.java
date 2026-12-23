package defar.socle.modele;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import defar.socle.json.Json;

/**
 * Thèmes d'une organisation (docs/conception-themes-organisation.md) : fichier {@code defar-themes/1} de l'exploitant,
 * hors du modèle, lu au démarrage. Portage de {@code src/themes.js} (lecture et choix ; mêmes phrases), vérifié par
 * {@code tests/vecteurs/themes.json}. Jamais un échec de démarrage : à défaut, le thème standard et une remarque.
 *
 * @param defaut nom du thème par défaut, ou {@code null}
 * @param themes thèmes par nom, tels qu'écrits
 * @param fautes ce qui fait refuser le fichier entier ; aucun thème n'est alors retenu
 */
public record Themes(String defaut, Map<String, Object> themes, List<String> fautes) {

    /** Chemin du fichier de thèmes, donné par l'exploitant. */
    public static final String VARIABLE = "DEFAR_THEMES";

    private static final String FORMAT = "defar-themes/1";
    private static final List<String> ACCENTS = List.of("accent", "accentSoft", "onAccent");
    private static final Set<String> JETONS = Set.of("background", "panel", "raised", "hover", "sunken", "text", "textMuted", "textDisabled",
            "border", "fieldBorder", "focus", "success", "successSoft", "warning", "warningSoft", "error", "errorSoft", "info", "infoSoft",
            "neutral", "neutralSoft");
    private static final Pattern NOM = Pattern.compile("[a-z][a-z0-9-]{0,39}");
    private static final Pattern COULEUR = Pattern.compile("#[0-9A-Fa-f]{6}");

    /**
     * Thème appliqué.
     *
     * @param theme    {@code name}, {@code band}, {@code light}, {@code dark}, tel que servi ; {@code null} : thème standard
     * @param remarque ce que l'exploitant doit savoir, ou {@code null}
     */
    public record Choix(Map<String, Object> theme, String remarque) {
    }

    private static Themes refus(List<String> fautes) {
        return new Themes(null, Map.of(), List.copyOf(fautes));
    }

    /** Lit le texte d'un fichier de thèmes ; une seule faute, et aucun thème n'est retenu. */
    public static Themes lire(String texte) {
        Object lu;
        try {
            lu = Json.lire(texte);
        } catch (RuntimeException e) {
            return refus(List.of("le fichier n'est pas du JSON"));
        }
        if (!(lu instanceof Map<?, ?>) || !FORMAT.equals(objet(lu).get("format"))) {
            return refus(List.of("le format attendu est " + FORMAT));
        }
        Map<String, Object> doc = objet(lu);
        if (!(doc.get("themes") instanceof Map<?, ?>)) {
            return refus(List.of("themes manque"));
        }
        Map<String, Object> themes = objet(doc.get("themes"));
        List<String> fautes = new ArrayList<>();
        inconnues(doc, Set.of("format", "default", "themes"), "", fautes);
        themes.forEach((nom, valeur) -> verifier(nom, valeur, fautes));
        Object defaut = doc.get("default");
        if (doc.containsKey("default") && !(defaut instanceof String d && themes.containsKey(d))) {
            fautes.add("default : ce thème n'est pas dans le fichier");
        }
        return fautes.isEmpty() ? new Themes((String) defaut, themes, List.of()) : refus(fautes);
    }

    private static void verifier(String nom, Object valeur, List<String> fautes) {
        String ou = "themes." + nom;
        if (!NOM.matcher(nom).matches()) {
            fautes.add(ou + " : un nom s'écrit en minuscules, chiffres et tirets");
        }
        if (!(valeur instanceof Map<?, ?>)) {
            fautes.add(ou + " : objet attendu");
            return;
        }
        Map<String, Object> theme = objet(valeur);
        inconnues(theme, Set.of("label", "band", "light", "dark"), ou + ".", fautes);
        if (theme.containsKey("label") && !(theme.get("label") instanceof String)) {
            fautes.add(ou + ".label : texte attendu");
        }
        if (theme.containsKey("band") && !couleur(theme.get("band"))) {
            fautes.add(ou + ".band : couleur #RRGGBB attendue");
        }
        for (String mode : List.of("light", "dark")) {
            if (!theme.containsKey(mode)) {
                continue;
            }
            String lieu = ou + "." + mode;
            if (!(theme.get(mode) instanceof Map<?, ?>)) {
                fautes.add(lieu + " : objet attendu");
                continue;
            }
            Map<String, Object> jetons = objet(theme.get(mode));
            jetons.keySet().stream().filter(j -> !connu(j)).forEach(j -> fautes.add(lieu + "." + j + " : clé inconnue"));
            jetons.forEach((jeton, v) -> {
                if (connu(jeton) && !couleur(v)) {
                    fautes.add(lieu + "." + jeton + " : couleur #RRGGBB attendue");
                }
            });
            if (!jetons.containsKey("accent") && ACCENTS.stream().anyMatch(jetons::containsKey)) {
                fautes.add(lieu + " : accentSoft et onAccent accompagnent accent");
            }
        }
        if (theme.get("dark") instanceof Map<?, ?> sombre && sombre.containsKey("accent")
                && !(theme.get("light") instanceof Map<?, ?> clair && clair.containsKey("accent"))) {
            fautes.add(ou + ".dark.accent : light.accent manque");
        }
    }

    private static boolean connu(String jeton) {
        return ACCENTS.contains(jeton) || JETONS.contains(jeton);
    }

    private static boolean couleur(Object valeur) {
        return valeur instanceof String s && COULEUR.matcher(s).matches();
    }

    private static void inconnues(Map<String, Object> objet, Set<String> admises, String ou, List<String> fautes) {
        objet.keySet().stream().filter(k -> !admises.contains(k)).forEach(k -> fautes.add(ou + k + " : clé inconnue"));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Object valeur) {
        return (Map<String, Object>) valeur;
    }

    /**
     * Thème d'une application.
     *
     * @param themes  fichier lu, ou {@code null} quand l'installation n'en donne pas
     * @param demande {@code designSystem.theme} du modèle, ou {@code null}
     */
    public static Choix choisir(Themes themes, String demande) {
        if (themes != null && !themes.fautes().isEmpty()) {
            return new Choix(null, "fichier de thèmes refusé, thème standard appliqué : " + String.join(" ; ", themes.fautes()));
        }
        if (demande != null && themes != null && themes.themes().containsKey(demande)) {
            return new Choix(themes.servi(demande), null);
        }
        Map<String, Object> theme = themes != null && themes.defaut() != null ? themes.servi(themes.defaut()) : null;
        if (demande == null) {
            return new Choix(theme, null);
        }
        String applique = theme != null ? "thème par défaut « " + theme.get("name") + " » appliqué" : "thème standard appliqué";
        return new Choix(theme, "le thème « " + demande + " » demandé par l'application n'est pas "
                + (themes != null ? "dans le fichier de thèmes : " : "fourni par l'installation : ") + applique);
    }

    /** Choix au démarrage, d'après le chemin donné par l'exploitant ({@link #VARIABLE}). */
    public static Choix auDemarrage(String chemin, String demande) {
        if (chemin == null || chemin.isEmpty()) {
            return choisir(null, demande);
        }
        Themes themes;
        try {
            themes = lire(Files.readString(Path.of(chemin), StandardCharsets.UTF_8));
        } catch (java.io.IOException | java.nio.file.InvalidPathException e) {
            themes = refus(List.of("fichier illisible (" + VARIABLE + ")"));
        }
        return choisir(themes, demande);
    }

    private Map<String, Object> servi(String nom) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("name", nom);
        objet(themes.get(nom)).forEach((cle, valeur) -> {
            if (!"label".equals(cle)) {
                sortie.put(cle, valeur);
            }
        });
        return sortie;
    }
}
