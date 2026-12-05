package defar.socle.donnees;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Assumptions;

import defar.socle.modele.Modele;

/**
 * Base PostgreSQL des tests : son adresse JDBC est lue dans la variable d'environnement
 * {@code DEFAR_TEST_JDBC_URL} (voir {@code outils/postgres-local.sh}). Sans elle, les tests qui
 * demandent une base sont ignorés, avec un message qui le dit. Chaque classe de tests travaille dans un
 * schéma à elle, supprimé à la fin.
 */
public final class BaseDeTest implements AutoCloseable {

    static final String VARIABLE = "DEFAR_TEST_JDBC_URL";

    private final Connection connexion;
    private final String schema;

    private BaseDeTest(Connection connexion, String schema) {
        this.connexion = connexion;
        this.schema = schema;
    }

    /** Adresse JDBC de la base des tests ; ignore les tests (en le disant) si elle n'est pas configurée. */
    public static String adresseOuIgnorer() {
        String adresse = System.getenv(VARIABLE);
        if (adresse == null || adresse.isBlank()) {
            String message = "TESTS IGNORÉS : la variable d'environnement " + VARIABLE + " n'est pas définie. Lancer "
                    + "cibles/spring-react/outils/postgres-local.sh demarrer, puis exporter la variable qu'il affiche.";
            // Écrit aussi sur la sortie d'erreur : un test ignoré ne doit pas passer inaperçu, même avec « mvn -q ».
            System.err.println(message);
            Assumptions.abort(message);
        }
        return adresse;
    }

    /** Nom d'un schéma de test, à usage unique. */
    public static String nouveauSchema() {
        return "defar_test_" + UUID.randomUUID().toString().replace("-", "");
    }

    /** Ouvre la base et y crée le schéma d'un modèle ; ignore les tests si la base n'est pas configurée. */
    static BaseDeTest avecSchema(Modele modele) throws SQLException {
        Connection connexion = DriverManager.getConnection(adresseOuIgnorer());
        String schema = nouveauSchema();
        BaseDeTest base = new BaseDeTest(connexion, schema);
        base.executer("CREATE SCHEMA " + Nommage.citer(schema));
        base.executer("SET search_path TO " + Nommage.citer(schema));
        // Le fuseau de la session ne doit rien changer aux résultats : on en prend un loin de tout.
        base.executer("SET TIME ZONE 'Pacific/Kiritimati'");
        for (String instruction : SchemaSql.instructions(modele)) {
            base.executer(instruction);
        }
        return base;
    }

    Connection connexion() {
        return connexion;
    }

    String schema() {
        return schema;
    }

    void executer(String sql, Object... parametres) throws SQLException {
        if (parametres.length == 0) {
            try (Statement instruction = connexion.createStatement()) {
                instruction.execute(sql);
            }
            return;
        }
        try (PreparedStatement instruction = preparer(sql, List.of(parametres))) {
            instruction.execute();
        }
    }

    /** Première colonne de chaque ligne du résultat. */
    List<Object> lire(String sql, List<Object> parametres) throws SQLException {
        try (PreparedStatement instruction = preparer(sql, parametres); ResultSet lignes = instruction.executeQuery()) {
            List<Object> valeurs = new ArrayList<>();
            while (lignes.next()) {
                valeurs.add(lignes.getObject(1));
            }
            return valeurs;
        }
    }

    private PreparedStatement preparer(String sql, List<Object> parametres) throws SQLException {
        PreparedStatement instruction = connexion.prepareStatement(sql);
        for (int i = 0; i < parametres.size(); i++) {
            instruction.setObject(i + 1, parametres.get(i));
        }
        return instruction;
    }

    @Override
    public void close() throws SQLException {
        try (connexion) {
            if (!connexion.getAutoCommit()) {
                connexion.rollback();
                connexion.setAutoCommit(true);
            }
            executer("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }
}
