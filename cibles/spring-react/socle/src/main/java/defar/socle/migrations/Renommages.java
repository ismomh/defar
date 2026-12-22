package defar.socle.migrations;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import defar.socle.json.Json;

/**
 * Trace des renommages d'entités et de membres faits par l'outillage (opération {@code renommer} de
 * {@code docs/edition.md}), dans l'ordre où ils ont été faits. La fabrication la recueille dans le projet
 * (propositions acceptées, voir {@code src/fabrication/renommages.js}) et la passe à
 * {@link OutilMigrations} ; {@link Correspondance} la rapporte au modèle de la version précédente pour que
 * la migration renomme tables et colonnes au lieu de les supprimer et de les recréer.
 *
 * <p>Format du fichier ({@value #FORMAT}) :
 * <pre>
 * { "format": "defar-renommages/1",
 *   "renommages": [ { "genre": "entite", "module": "reservations", "ancien": "Salle", "nouveau": "Local", "source": "p12" },
 *                   { "genre": "membre", "module": "reservations", "entite": "Local", "ancien": "capacite", "nouveau": "places" } ] }
 * </pre>
 * Les champs sont ceux de l'opération {@code renommer} : pour un membre, {@code entite} est le nom de
 * l'entité au moment du renommage. Un paramètre applicatif ({@code "genre": "parametre"}, module, ancien,
 * nouveau) renomme la clé de sa valeur en service ({@code defar_parametre}, {@code defar_parametre_journal}). Un
 * document ({@code "genre": "document"}, module, ancien, nouveau) renomme la marque des documents déjà figés
 * ({@code defar_fichier.produit_document}), pour que leur code de vérification les retrouve. Une reprise de données
 * ({@code "genre": "reprise"}, module, ancien, nouveau) renomme la référence de ses lots déjà contrôlés ou appliqués
 * ({@code defar_reprise}, {@code defar_reprise_ligne}), pour que la reprise suivante les reconnaisse comme siens. Un
 * code d'une liste de valeurs, dont un état de cycle de vie ({@code "genre": "code"}, module, enumeration, ancien,
 * nouveau), renomme la valeur dans les colonnes, les paramètres et l'historique qui portent cette liste.
 * Les autres genres ({@code role}, {@code regle}) ne touchent pas la base et sont ignorés.
 *
 * @param operations renommages, dans l'ordre où ils ont été faits
 */
public record Renommages(List<Operation> operations) {

    /** Format du fichier de la trace. */
    public static final String FORMAT = "defar-renommages/1";

    /** Aucun renommage tracé. */
    public static final Renommages AUCUN = new Renommages(List.of());

    /**
     * Un renommage tracé.
     *
     * @param genre  {@code entite}, {@code membre}, {@code parametre}, {@code document}, {@code reprise} ou {@code code}
     * @param entite pour un membre : nom de son entité au moment du renommage ; sinon {@code null}
     * @param enumeration pour un code : nom de sa liste de valeurs ; sinon {@code null}
     * @param source d'où vient la trace (proposition, fichier), pour le dire dans la migration ; ou {@code null}
     */
    public record Operation(String genre, String module, String entite, String enumeration, String ancien, String nouveau, String source) {

        /** Renommage d'un autre élément qu'un code. */
        public Operation(String genre, String module, String entite, String ancien, String nouveau, String source) {
            this(genre, module, entite, null, ancien, nouveau, source);
        }

        public boolean surEntite() {
            return "entite".equals(genre);
        }

        public boolean surMembre() {
            return "membre".equals(genre);
        }

        public boolean surParametre() {
            return "parametre".equals(genre);
        }

        public boolean surDocument() {
            return "document".equals(genre);
        }

        public boolean surReprise() {
            return "reprise".equals(genre);
        }

        public boolean surCode() {
            return "code".equals(genre);
        }
    }

    public Renommages {
        operations = List.copyOf(operations);
    }

    /** Lit un fichier de trace ; erreur claire s'il n'a pas la forme attendue. */
    public static Renommages lire(Path fichier) throws IOException {
        Object lu = Json.lire(Files.readString(fichier, StandardCharsets.UTF_8));
        if (!(lu instanceof Map<?, ?> racine) || !FORMAT.equals(racine.get("format")) || !(racine.get("renommages") instanceof List<?> liste)) {
            throw new IllegalArgumentException(fichier + " : trace des renommages attendue (« format » : « " + FORMAT + " », « renommages » : [...])");
        }
        List<Operation> operations = new ArrayList<>();
        for (Object element : liste) {
            if (!(element instanceof Map<?, ?> op)) {
                throw new IllegalArgumentException(fichier + " : chaque renommage est un objet");
            }
            String genre = texte(op, "genre");
            if (!"entite".equals(genre) && !"membre".equals(genre) && !"parametre".equals(genre) && !"document".equals(genre)
                    && !"reprise".equals(genre) && !"code".equals(genre)) {
                continue; // rôles, règles : sans effet sur la base
            }
            String module = texte(op, "module");
            String ancien = texte(op, "ancien");
            String nouveau = texte(op, "nouveau");
            String entite = texte(op, "entite");
            String enumeration = texte(op, "enumeration");
            if (module == null || ancien == null || nouveau == null || ("membre".equals(genre) && entite == null)
                    || ("code".equals(genre) && enumeration == null)) {
                throw new IllegalArgumentException(fichier + " : renommage incomplet (module, ancien, nouveau, entite pour un membre, enumeration pour un code) : " + Json.ecrire(op));
            }
            operations.add(new Operation(genre, module, "membre".equals(genre) ? entite : null, "code".equals(genre) ? enumeration : null, ancien,
                    nouveau, texte(op, "source")));
        }
        return new Renommages(operations);
    }

    private static String texte(Map<?, ?> objet, String cle) {
        return objet.get(cle) instanceof String s && !s.isEmpty() ? s : null;
    }
}
