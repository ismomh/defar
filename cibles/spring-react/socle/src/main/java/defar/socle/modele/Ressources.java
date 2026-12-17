package defar.socle.modele;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Ressources transportées avec le modèle résolu ({@code ressources/<empreinte>.<extension>}, à côté de
 * {@code modele.json} : gabarits, logos, polices et, en mode essai, fichiers d'essai ; docs/modele-resolu.md,
 * « Ressources »). Une ressource est désignée par l'empreinte SHA-256 de ses octets ; le socle la vérifie
 * au démarrage et refuse de démarrer sur un fichier mal nommé ou altéré.
 */
public final class Ressources {

    /** Aucune ressource : modèle sans ressource, ou application de test. */
    public static final Ressources AUCUNE = new Ressources(Map.of());

    /** Nom d'une ressource transportée : 64 chiffres hexadécimaux, puis son extension. */
    private static final Pattern NOM = Pattern.compile("([0-9a-f]{64})\\.(pdf|png|jpg|ttf|otf|csv|xlsx)");

    /** Empreinte SHA-256 en hexadécimal minuscule. */
    private static final Pattern EMPREINTE = Pattern.compile("[0-9a-f]{64}");
    /** Clés d'une citation de fichier d'essai résolue ({@code essai.json}). */
    private static final java.util.Set<String> CLES_D_UNE_CITATION = java.util.Set.of("resource", "name", "mediaType");

    private static final Map<String, String> TYPES = Map.of(
            "pdf", "application/pdf", "png", "image/png", "jpg", "image/jpeg", "ttf", "font/ttf", "otf", "font/otf",
            "csv", "text/csv", "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    /**
     * Ressource vérifiée.
     *
     * @param empreinte    SHA-256 des octets, en hexadécimal minuscule
     * @param extension    extension du fichier transporté
     * @param typeDeContenu type de contenu déduit de l'extension
     * @param octets       contenu
     */
    public record Ressource(String empreinte, String extension, String typeDeContenu, byte[] octets) {
    }

    private final Map<String, Ressource> parEmpreinte;

    private Ressources(Map<String, Ressource> parEmpreinte) {
        this.parEmpreinte = parEmpreinte;
    }

    /**
     * Vérifie des fichiers transportés (nom du fichier → octets) : chaque nom doit être
     * {@code <empreinte>.<extension>} et l'empreinte celle des octets.
     *
     * @throws ErreurModele au premier fichier mal nommé ou altéré
     */
    public static Ressources verifier(Map<String, byte[]> fichiers) {
        Map<String, Ressource> parEmpreinte = new LinkedHashMap<>();
        for (Map.Entry<String, byte[]> fichier : fichiers.entrySet()) {
            Matcher nom = NOM.matcher(fichier.getKey());
            if (!nom.matches()) {
                throw new ErreurModele("ressource transportée mal nommée : « " + fichier.getKey()
                        + " » (attendu : l'empreinte SHA-256 des octets, puis l'extension)");
            }
            String empreinte = empreinte(fichier.getValue());
            if (!empreinte.equals(nom.group(1))) {
                throw new ErreurModele("ressource transportée altérée : « " + fichier.getKey() + " » a pour empreinte " + empreinte
                        + " ; refaites la fabrication plutôt que de modifier ce fichier");
            }
            parEmpreinte.put(empreinte, new Ressource(empreinte, nom.group(2), TYPES.get(nom.group(2)), fichier.getValue()));
        }
        return new Ressources(Collections.unmodifiableMap(parEmpreinte));
    }

    /** SHA-256 des octets, en hexadécimal minuscule. */
    public static String empreinte(byte[] octets) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(octets));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** La ressource de cette empreinte, ou {@code null}. */
    public Ressource ressource(String empreinte) {
        return parEmpreinte.get(empreinte);
    }

    public int taille() {
        return parEmpreinte.size();
    }

    /**
     * Vérifie que chaque fichier d'essai cité par le jeu d'essai ({@code { "resource": <empreinte>, … }})
     * est parmi les ressources.
     *
     * @throws ErreurModele à la première citation sans ressource
     */
    public void verifierCitations(JeuDEssai essai) {
        if (essai == null) {
            return;
        }
        for (JeuDeDonnees jeu : essai.donnees()) {
            for (String empreinte : citations(jeu.lignes())) {
                if (!parEmpreinte.containsKey(empreinte)) {
                    throw new ErreurModele("jeu d'essai : le fichier d'essai " + empreinte + " cité par « " + jeu.entite()
                            + " » manque aux ressources transportées (ressources/" + empreinte + ".…)");
                }
            }
        }
    }

    /** Empreintes citées par des lignes de données, compositions comprises. */
    private static List<String> citations(Object valeur) {
        List<String> trouvees = new ArrayList<>();
        if (valeur instanceof Map<?, ?> objet) {
            if (objet.get("resource") instanceof String empreinte && EMPREINTE.matcher(empreinte).matches()
                    && CLES_D_UNE_CITATION.containsAll(objet.keySet())) {
                trouvees.add(empreinte);
            } else {
                objet.values().forEach(v -> trouvees.addAll(citations(v)));
            }
        } else if (valeur instanceof List<?> liste) {
            liste.forEach(v -> trouvees.addAll(citations(v)));
        }
        return trouvees;
    }
}
