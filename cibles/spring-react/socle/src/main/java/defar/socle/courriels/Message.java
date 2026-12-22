package defar.socle.courriels;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import defar.socle.modele.Application;

/**
 * Courriel d'une notification (docs/conception-courriels.md, C1 à C5 ; portage de {@code src/courriels.js}, mêmes
 * vecteurs {@code tests/vecteurs/courriels.json}).
 *
 * @param objet objet, sur une ligne, 200 caractères au plus
 * @param texte texte simple, sans HTML
 */
public record Message(String objet, String texte) {

    /** Canal d'une notification envoyée par courriel. */
    public static final String CANAL = "email";
    /** Adresse de l'application dans les courriels composés à l'essai : un domaine réservé, qui ne mène nulle part. */
    public static final String ADRESSE_A_L_ESSAI = "https://application.example";

    private static final int LONGUEUR_DE_L_OBJET = 200;
    private static final String OBJET_SANS_CONTENU = "Une notification vous attend";

    // Une seule adresse, en ASCII : ni nom affiché, ni liste, ni commentaire.
    private static final String ATOME = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
    private static final String ETIQUETTE = "[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?";
    private static final Pattern ADRESSE = Pattern.compile(ATOME + "(?:\\." + ATOME + ")*@" + ETIQUETTE + "(?:\\." + ETIQUETTE + ")+");

    /** La valeur est-elle exactement une adresse électronique ? */
    public static boolean adresseValable(Object valeur) {
        return valeur instanceof String texte && texte.length() <= 254 && ADRESSE.matcher(texte).matches();
    }

    /** Adresse de la notification dans l'application : elle la marque lue, puis ouvre l'enregistrement. */
    public static String lien(String adressePublique, String id) {
        return adressePublique.replaceAll("/+$", "") + "/notifications/" + id;
    }

    /** Compose le courriel d'une notification ({@code id}, libellé, objet et corps déjà rendus). */
    public static Message composer(Application app, String adressePublique, String id, String libelle, String sujet, String corps) {
        String application = surUneLigne(app.libelle() == null ? app.nom() : app.libelle());
        boolean tu = app.courrielsSansContenu();
        String texte = tu ? "Une notification vous attend dans " + application + "." : surPlusieursLignes(corps);
        String objet = tu ? "" : surUneLigne(sujet);
        if (!tu && objet.isEmpty()) {
            objet = surUneLigne(libelle);
        }
        List<String> parties = new ArrayList<>();
        if (!texte.isEmpty()) {
            parties.add(texte);
        }
        parties.add("Ouvrir dans l'application :\n" + lien(adressePublique, id));
        parties.add("Message automatique de " + application + ". Merci de ne pas y répondre.\n");
        return new Message(abreger(objet.isEmpty() ? OBJET_SANS_CONTENU : objet), String.join("\n\n", parties));
    }

    /** Texte sur une seule ligne : aucun saut ni caractère de contrôle ne peut ajouter d'en-tête au message. */
    static String surUneLigne(String texte) {
        return (texte == null ? "" : texte).replaceAll("[\\x{0}-\\x{1f}\\x{7f}-\\x{9f}\\x{2028}\\x{2029}]+", " ").replaceAll(" {2,}", " ").replaceAll("^ | $", "");
    }

    private static String surPlusieursLignes(String texte) {
        return (texte == null ? "" : texte).replaceAll("\\r\\n?|[\\x{85}\\x{2028}\\x{2029}]", "\n")
                .replaceAll("[\\x{0}-\\x{8}\\x{b}-\\x{1f}\\x{7f}-\\x{9f}]", " ")
                .replaceAll("\\A[ \\n\\t]+|[ \\n\\t]+\\z", "");
    }

    private static String abreger(String texte) {
        return texte.codePointCount(0, texte.length()) <= LONGUEUR_DE_L_OBJET ? texte
                : texte.substring(0, texte.offsetByCodePoints(0, LONGUEUR_DE_L_OBJET - 1)) + "…";
    }
}
