package defar.socle.migrations;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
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
 * suivante &lt;ancien-modele.json&gt; &lt;modele.json&gt; &lt;migration.sql&gt; [&lt;version système ancienne&gt;] [--renommages &lt;fichier&gt;]
 *                                                                ce qui change entre deux versions
 * </pre>
 *
 * La version des tables du système ({@link Schema#VERSION_SYSTEME}) est écrite dans l'en-tête de chaque
 * migration (« {@value #ENTETE_SYSTEME} n. ») : la fabrication la relit dans la dernière migration de
 * l'historique et la passe à {@code suivante} (1 si l'en-tête ne la dit pas : migration écrite avant
 * l'annuaire persistant), pour que la migration suivante ajoute les tables du système qui manquent.
 *
 * Avec {@code --renommages}, la trace des renommages faits par l'outillage depuis l'ancien modèle
 * ({@link Renommages}) : les tables et colonnes renommées le sont par {@code ALTER … RENAME}, données gardées.
 *
 * Avec {@code --decisions}, les réponses de l'analyste ({@link Decisions}) : ce qu'il a tranché est écrit dans la
 * migration, le reste attend.
 *
 * Écrit sur la sortie standard un objet JSON :
 * {@code { "ecrite", "automatiques", "aDecider": [...], "renommages": [...], "aSavoir": [...], "systeme" }}.
 * La migration inscrit la version servie dans {@code defar_version}. Sans changement de schéma ni de version,
 * aucun fichier n'est écrit ({@code "ecrite": false}).
 */
public final class OutilMigrations {

    /** Début de la ligne d'en-tête qui donne la version des tables du système. */
    public static final String ENTETE_SYSTEME = "Tables du système : version";

    private OutilMigrations() {
    }

    public static void main(String[] arguments) throws IOException {
        List<String> args = new ArrayList<>(List.of(arguments));
        Renommages renommages = Renommages.AUCUN;
        int option = args.indexOf("--renommages");
        if (option >= 0 && option + 1 < args.size()) {
            renommages = Renommages.lire(Path.of(args.get(option + 1)));
            args.subList(option, option + 2).clear();
        }
        List<Decisions.Reponse> decisions = List.of();
        option = args.indexOf("--decisions");
        if (option >= 0 && option + 1 < args.size()) {
            decisions = Decisions.lire(Path.of(args.get(option + 1)));
            args.subList(option, option + 2).clear();
        }
        Migration migration;
        Path sortie;
        if (args.size() == 3 && args.get(0).equals("initiale")) {
            Modele modele = charger(Path.of(args.get(1)));
            String entete = "Migration initiale : application « " + modele.app().nom() + " » version " + modele.app().version()
                    + ".\nÉcrite depuis le modèle résolu par defar ; à relire, pas à modifier.\n" + enteteSysteme();
            migration = Migration.initiale(Schema.de(modele), entete)
                    .avecVersion(modele.app().nom(), modele.app().version(), empreinte(Path.of(args.get(1))), true, entete);
            sortie = Path.of(args.get(2));
        } else if ((args.size() == 4 || args.size() == 5) && args.get(0).equals("suivante")) {
            Modele ancien = charger(Path.of(args.get(1)));
            Modele nouveau = charger(Path.of(args.get(2)));
            int systemeAncien = args.size() == 5 ? Integer.parseInt(args.get(4)) : Schema.VERSION_SYSTEME;
            String entete = "Migration : application « " + nouveau.app().nom()
                    + " », version " + ancien.app().version() + " → " + nouveau.app().version()
                    + ".\nÉcrite par comparaison des deux modèles résolus ; les ajouts sont appliqués, le reste attend une décision.\n"
                    + (systemeAncien == Schema.VERSION_SYSTEME ? "" : "Tables du système mises à jour depuis la version " + systemeAncien + ".\n")
                    + enteteSysteme();
            migration = Migration.suivante(ancien, systemeAncien, nouveau, renommages, decisions, entete).avecVersion(nouveau.app().nom(), nouveau.app().version(),
                    empreinte(Path.of(args.get(2))), !nouveau.app().version().equals(ancien.app().version()), entete);
            sortie = Path.of(args.get(3));
        } else {
            System.err.println("Usage : initiale <modele.json> <migration.sql> | suivante <ancien-modele.json> <modele.json> <migration.sql> "
                    + "[<version système ancienne>] [--renommages <renommages.json>] [--decisions <update.json>]");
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
        bilan.put("renommages", migration.renommages());
        bilan.put("aSavoir", migration.aSavoir());
        bilan.put("systeme", Schema.VERSION_SYSTEME);
        // Bilan en UTF-8 quelle que soit la locale de la machine (la fabrication le lit comme tel).
        new java.io.PrintStream(new java.io.FileOutputStream(java.io.FileDescriptor.out), true, StandardCharsets.UTF_8).println(Json.ecrire(bilan));
    }

    private static String enteteSysteme() {
        return ENTETE_SYSTEME + " " + Schema.VERSION_SYSTEME + ".";
    }

    private static String empreinte(Path fichier) throws IOException {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(fichier)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Modele charger(Path fichier) throws IOException {
        try (InputStream flux = Files.newInputStream(fichier)) {
            return ChargeurModele.charger(flux);
        }
    }
}
