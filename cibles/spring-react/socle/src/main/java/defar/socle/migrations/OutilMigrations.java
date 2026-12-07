package defar.socle.migrations;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

import defar.socle.donnees.Schema;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;

/**
 * Commande qui écrit une migration Flyway depuis le modèle résolu ; la fabrication
 * ({@code cibles/spring-react/fabriquer.js}) l'appelle et numérote les versions.
 *
 * <pre>
 * initiale &lt;modele.json&gt; &lt;migration.sql&gt;                     schéma complet
 * suivante &lt;ancien-modele.json&gt; &lt;modele.json&gt; &lt;migration.sql&gt; [&lt;version système ancienne&gt;]
 *                                                                ce qui change entre deux versions
 * </pre>
 *
 * La version des tables du système ({@link Schema#VERSION_SYSTEME}) est écrite dans l'en-tête de chaque
 * migration (« {@value #ENTETE_SYSTEME} n. ») : la fabrication la relit dans la dernière migration de
 * l'historique et la passe à {@code suivante} (1 si l'en-tête ne la dit pas : migration écrite avant
 * l'annuaire persistant), pour que la migration suivante ajoute les tables du système qui manquent.
 *
 * Écrit sur la sortie standard un objet JSON : {@code { "ecrite", "automatiques", "aDecider": [...], "systeme" }}.
 * Sans changement, aucun fichier n'est écrit ({@code "ecrite": false}).
 */
public final class OutilMigrations {

    /** Début de la ligne d'en-tête qui donne la version des tables du système. */
    public static final String ENTETE_SYSTEME = "Tables du système : version";

    private OutilMigrations() {
    }

    public static void main(String[] arguments) throws IOException {
        Migration migration;
        Path sortie;
        if (arguments.length == 3 && arguments[0].equals("initiale")) {
            Modele modele = charger(Path.of(arguments[1]));
            migration = Migration.initiale(Schema.de(modele), "Migration initiale : application « " + modele.app().nom() + " » version "
                    + modele.app().version() + ".\nÉcrite depuis le modèle résolu par defar ; à relire, pas à modifier.\n" + enteteSysteme());
            sortie = Path.of(arguments[2]);
        } else if ((arguments.length == 4 || arguments.length == 5) && arguments[0].equals("suivante")) {
            Modele ancien = charger(Path.of(arguments[1]));
            Modele nouveau = charger(Path.of(arguments[2]));
            int systemeAncien = arguments.length == 5 ? Integer.parseInt(arguments[4]) : Schema.VERSION_SYSTEME;
            migration = Migration.suivante(Schema.de(ancien, systemeAncien), Schema.de(nouveau), "Migration : application « " + nouveau.app().nom()
                    + " », version " + ancien.app().version() + " → " + nouveau.app().version()
                    + ".\nÉcrite par comparaison des deux modèles résolus ; les ajouts sont appliqués, le reste attend une décision.\n"
                    + (systemeAncien == Schema.VERSION_SYSTEME ? "" : "Tables du système mises à jour depuis la version " + systemeAncien + ".\n")
                    + enteteSysteme());
            sortie = Path.of(arguments[3]);
        } else {
            System.err.println("Usage : initiale <modele.json> <migration.sql> | suivante <ancien-modele.json> <modele.json> <migration.sql> [<version système ancienne>]");
            System.exit(2);
            return;
        }
        if (!migration.vide()) {
            Files.createDirectories(sortie.toAbsolutePath().getParent());
            Files.writeString(sortie, migration.sql(), StandardCharsets.UTF_8);
        }
        Map<String, Object> bilan = new LinkedHashMap<>();
        bilan.put("ecrite", !migration.vide());
        bilan.put("automatiques", migration.automatiques());
        bilan.put("aDecider", migration.aDecider());
        bilan.put("systeme", Schema.VERSION_SYSTEME);
        System.out.println(Json.ecrire(bilan));
    }

    private static String enteteSysteme() {
        return ENTETE_SYSTEME + " " + Schema.VERSION_SYSTEME + ".";
    }

    private static Modele charger(Path fichier) throws IOException {
        try (InputStream flux = Files.newInputStream(fichier)) {
            return ChargeurModele.charger(flux);
        }
    }
}
