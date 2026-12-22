package defar.socle.migrations;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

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
 * nouveau), renomme la valeur dans les colonnes, les paramètres et l'historique qui portent cette liste. Une
 * transition, un circuit ou une étape nommée ({@code transition}, {@code circuit}, {@code etape} ; module, entite, ancien,
 * nouveau, et circuit pour une étape) renomme les circuits enregistrés et l'historique de l'entité.
 * Une fonctionnalité ({@code "genre": "fonctionnalite"}, module, ancien, nouveau) renomme l'identifiant du cycle de vie
 * gardé avec un circuit et celui de ses minuteurs, qui contiennent son nom.
 * Les autres genres ({@code role}, {@code regle}) ne touchent pas la base et sont ignorés.
 *
 * @param operations renommages, dans l'ordre où ils ont été faits
 */
public record Renommages(List<Operation> operations) {

    /** Format du fichier de la trace. */
    public static final String FORMAT = "defar-renommages/1";

    private static final Set<String> DES_CYCLES = Set.of("transition", "circuit", "etape");
    private static final Set<String> GENRES = Set.of("entite", "membre", "parametre", "document", "reprise", "code", "transition", "circuit", "etape", "fonctionnalite");

    /** Aucun renommage tracé. */
    public static final Renommages AUCUN = new Renommages(List.of());

    /**
     * Un renommage tracé.
     *
     * @param genre  {@code entite}, {@code membre}, {@code parametre}, {@code document}, {@code reprise}, {@code code}, {@code transition}, {@code circuit}, {@code etape} ou {@code fonctionnalite}
     * @param entite pour un membre, une transition, un circuit ou une étape : nom de l'entité au moment du renommage ; sinon {@code null}
     * @param cadre  pour un code : nom de sa liste de valeurs ; pour une étape : son circuit, au moment du renommage ; sinon {@code null}
     * @param source d'où vient la trace (proposition, fichier), pour le dire dans la migration ; ou {@code null}
     */
    public record Operation(String genre, String module, String entite, String cadre, String ancien, String nouveau, String source) {

        /** Renommage d'un élément qui ne vit ni dans une liste ni dans un circuit. */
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

        public boolean surFonctionnalite() {
            return "fonctionnalite".equals(genre);
        }

        /** Nom d'un cycle de vie : transition, circuit ou étape. */
        public boolean surCycle() {
            return DES_CYCLES.contains(genre);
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
            if (genre == null || !GENRES.contains(genre)) {
                continue; // rôles, règles : sans effet sur la base
            }
            String module = texte(op, "module");
            String ancien = texte(op, "ancien");
            String nouveau = texte(op, "nouveau");
            String entite = texte(op, "entite");
            boolean dansUneEntite = "membre".equals(genre) || DES_CYCLES.contains(genre);
            String cadre = "code".equals(genre) ? texte(op, "enumeration") : "etape".equals(genre) ? texte(op, "circuit") : null;
            boolean encadre = "code".equals(genre) || "etape".equals(genre);
            if (module == null || ancien == null || nouveau == null || (dansUneEntite && entite == null) || (encadre && cadre == null)) {
                throw new IllegalArgumentException(fichier + " : renommage incomplet (module, ancien, nouveau ; entite pour un membre, une transition, un circuit ou une étape,"
                        + " enumeration pour un code, circuit pour une étape) : " + Json.ecrire(op));
            }
            operations.add(new Operation(genre, module, dansUneEntite ? entite : null, cadre, ancien, nouveau, texte(op, "source")));
        }
        return new Renommages(operations);
    }

    private static String texte(Map<?, ?> objet, String cle) {
        return objet.get(cle) instanceof String s && !s.isEmpty() ? s : null;
    }
}
