package defar.socle.modele;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import defar.socle.json.Json;

/**
 * Jeu d'essai d'un projet ({@code essai.json}, produit par {@code bin/resoudre.js}) : les utilisateurs
 * fictifs, l'horloge et les données du mode essai. Les scénarios, que joue le lanceur de la fabrique, ne
 * sont pas lus.
 *
 * @param horloge  instant sur lequel l'horloge est figée (sans décalage : lu dans le fuseau de l'application), ou {@code null}
 * @param personas utilisateurs fictifs, dans l'ordre du jeu d'essai
 * @param donnees  données d'essai, chargées après les données de référence
 * @param services réponses simulées des services appelés (service qualifié → opération → simulation), telles qu'écrites
 * @param ressources ressources transportées, d'où se chargent les fichiers d'essai que citent les données
 *                   ({@code { "resource": <empreinte>, "name", "mediaType" }})
 */
public record JeuDEssai(String horloge, List<Persona> personas, List<JeuDeDonnees> donnees, Map<String, Map<String, Object>> services,
        Ressources ressources) {

    /**
     * Utilisateur fictif.
     *
     * @param id    nom du persona
     * @param login identifiant de connexion
     * @param label description
     * @param roles rôles applicatifs
     */
    public record Persona(String id, String login, String label, List<String> roles) {
    }

    /** Charge un jeu d'essai (UTF-8) sans ressource ; le flux n'est pas fermé. */
    public static JeuDEssai charger(InputStream flux) {
        return charger(flux, Ressources.AUCUNE);
    }

    /**
     * Charge un jeu d'essai (UTF-8) ; le flux n'est pas fermé. Chaque fichier d'essai cité doit être parmi
     * les ressources transportées.
     *
     * @throws ErreurModele sinon
     */
    @SuppressWarnings("unchecked")
    public static JeuDEssai charger(InputStream flux, Ressources ressources) {
        if (!(Json.lire(flux) instanceof Map<?, ?> document)) {
            throw new ErreurModele("jeu d'essai : un objet JSON est attendu");
        }
        Lecture racine = new Lecture((Map<String, Object>) document, "");
        List<Persona> personas = new ArrayList<>(racine.table("personas", (id, p) -> new Persona(id,
                p.texteOuNull("login") == null ? id : p.texte("login"), p.texteOuNull("label") == null ? id : p.texte("label"), p.textes("roles"))).values());
        JeuDEssai essai = new JeuDEssai(racine.texteOuNull("clock"), List.copyOf(personas),
                racine.elements("data", jeu -> new JeuDeDonnees(jeu.texte("entity"), jeu.objetsBruts("rows"))), racine.tableBrute("services"),
                ressources);
        ressources.verifierCitations(essai);
        return essai;
    }
}
