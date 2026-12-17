package defar.socle.migrations;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.List;
import java.util.regex.Pattern;

import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.Location;
import org.flywaydb.core.api.callback.Callback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;

import defar.socle.json.Blancs;

/**
 * Refuse d'appliquer une migration <b>non tranchée</b> : une migration qui porte encore une ligne
 * {@code -- À DÉCIDER : …}. Appliquée telle quelle, Flyway la jouerait sans effet (ses propositions sont en
 * commentaire) et figerait son empreinte : la trancher ensuite ferait échouer la validation de Flyway au
 * démarrage suivant. Trancher, c'est remplacer chaque marque par l'instruction retenue (décommentée) ou par
 * {@code -- DÉCIDÉ : …} (garder la colonne retirée, par exemple), avant de livrer.
 *
 * <p>La marque est reconnue quelle que soit la forme Unicode du texte (un éditeur peut l'avoir réenregistré
 * en forme décomposée) et quels que soient ses blancs (espace insécable avant le deux-points, par exemple). Même règle que dotnet-react ({@code ExecutantMigrations}).
 */
public final class DecisionsEnAttente implements Callback {

    /** Fins de ligne de la référence (JavaScript) : ni U+0085 ni les autres fins de ligne de Java. */
    private static final String FIN_DE_LIGNE = "\\n\\r\\u2028\\u2029";

    /**
     * Ligne d'une décision en attente, après normalisation NFC : la même expression que {@code decisionsEnAttente}
     * de {@code cible.js}, {@code /^\s*--\s*À\s+DÉCIDER\s*:(.*)$/gm}, avec les blancs et les fins de ligne de
     * JavaScript (le {@code \s} de Java ne prend que les blancs ASCII : « À DÉCIDER : » avec une espace insécable
     * passait Flyway alors que la fabrication la signalait).
     */
    static final Pattern MARQUE = Pattern.compile("(?<=^|[" + FIN_DE_LIGNE + "])[" + Blancs.CLASSE + "]*--[" + Blancs.CLASSE + "]*À["
            + Blancs.CLASSE + "]+DÉCIDER[" + Blancs.CLASSE + "]*:([^" + FIN_DE_LIGNE + "]*)");

    /** Décisions en attente d'un texte de migration : la raison de chacune. */
    public static List<String> dans(String sql) {
        String normalise = Normalizer.normalize(sql, Normalizer.Form.NFC);
        return MARQUE.matcher(normalise).results().map(r -> Blancs.sansBlancsAutour(r.group(1)).replaceAll("\\.\\z", "")).toList();
    }

    @Override
    public boolean supports(Event event, Context context) {
        return event == Event.BEFORE_EACH_MIGRATE;
    }

    @Override
    public boolean canHandleInTransaction(Event event, Context context) {
        return true;
    }

    @Override
    public void handle(Event event, Context context) {
        if (context.getMigrationInfo() == null || context.getMigrationInfo().getScript() == null) {
            return;
        }
        String script = context.getMigrationInfo().getScript();
        String sql = lire(context, script);
        if (sql == null) {
            return;
        }
        List<String> decisions = dans(sql);
        if (!decisions.isEmpty()) {
            throw new FlywayException("La migration « " + script + " » n'est pas tranchée : " + decisions.size() + " décision(s) « À DÉCIDER » en attente ("
                    + String.join(" ; ", decisions) + "). Elle n'est pas appliquée : remplacez chaque marque « -- À DÉCIDER : » par l'instruction retenue, "
                    + "décommentée, ou par « -- DÉCIDÉ : … », puis relivrez l'application.");
        }
    }

    @Override
    public String getCallbackName() {
        return "defar-decisions-en-attente";
    }

    /** Texte d'une migration SQL des emplacements de Flyway ({@code classpath:} ou {@code filesystem:}), ou {@code null}. */
    private static String lire(Context context, String script) {
        for (Location emplacement : context.getConfiguration().getLocations()) {
            if (!emplacement.isClassPath() && !emplacement.isFileSystem()) {
                continue;
            }
            try {
                URL adresse = emplacement.isClassPath()
                        ? context.getConfiguration().getClassLoader().getResource(emplacement.getRootPath() + "/" + script)
                        : java.nio.file.Path.of(emplacement.getRootPath(), script).toUri().toURL();
                if (adresse == null) {
                    continue;
                }
                try (InputStream flux = adresse.openStream()) {
                    return new String(flux.readAllBytes(), StandardCharsets.UTF_8);
                }
            } catch (java.nio.file.NoSuchFileException | java.io.FileNotFoundException absent) {
                // pas dans cet emplacement
            } catch (IOException e) {
                throw new UncheckedIOException("migration illisible : " + script, e);
            }
        }
        return null;
    }
}
