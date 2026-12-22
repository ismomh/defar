package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Fragment;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;

/**
 * Circuits d'approbation enregistrés dans {@code defar_approbation}. Les étapes sont une colonne
 * {@code jsonb} : « l'utilisateur est approbateur désigné » se cherche par inclusion
 * ({@code etapes @> [{"approvers": [login]}]}), sans parcourir les circuits en Java.
 */
final class Approbations {

    private static final String TABLE = citer(Nommage.TABLE_APPROBATIONS);
    private static final String COLONNES = "\"id\", \"entite\", \"enregistrement\", \"workflow\", \"transition\", \"circuit\", \"statut\", "
            + "\"ouverte_par\", \"ouverte_le\", \"close_par\", \"close_le\", \"etapes\", \"auteur_declare\", \"definition\"";
    private static final String OUVERTE = "\"statut\" = '" + Approbation.OUVERTE + "'";

    private final JdbcTemplate jdbc;

    Approbations(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    void inserer(Approbation a) {
        jdbc.update("INSERT INTO " + TABLE + " (" + COLONNES + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)",
                Identifiants.uuid(a.id), a.entite, Identifiants.uuid(a.enregistrement), a.workflow, a.transition, a.circuit, a.statut,
                a.ouvertePar, instant(a.ouverteLe), a.closePar, instant(a.closeLe), etapes(a), a.auteurDeclare, a.definition);
    }

    /** Enregistre l'état du circuit et de ses étapes. */
    void enregistrer(Approbation a) {
        jdbc.update("UPDATE " + TABLE + " SET \"statut\" = ?, \"close_par\" = ?, \"close_le\" = ?, \"etapes\" = CAST(? AS jsonb) WHERE \"id\" = ?",
                a.statut, a.closePar, instant(a.closeLe), etapes(a), Identifiants.uuid(a.id));
    }

    /** Circuit d'un identifiant, verrouillé jusqu'à la fin de la transaction. */
    Approbation lirePourModifier(String id) {
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"id\" = ? FOR UPDATE",
                lignes -> lignes.next() ? approbation(lignes) : null, Identifiants.uuid(id));
    }

    /**
     * Circuits ouverts sur un enregistrement, dans l'ordre d'ouverture.
     *
     * @param verrouiller pour les modifier : ils restent verrouillés jusqu'à la fin de la transaction
     */
    List<Approbation> ouvertes(String enregistrement, boolean verrouiller) {
        if (Identifiants.uuid(enregistrement) == null) {
            return List.of();
        }
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"enregistrement\" = ? AND " + OUVERTE + " ORDER BY \"rang\""
                + (verrouiller ? " FOR UPDATE" : ""), (ligne, n) -> approbation(ligne), Identifiants.uuid(enregistrement));
    }

    /** Circuits ouverts de plusieurs enregistrements, sans verrou : enregistrement → circuits dans l'ordre d'ouverture (liste vide sans circuit). */
    Map<String, List<Approbation>> ouvertesDe(List<String> enregistrements) {
        Map<String, List<Approbation>> parEnregistrement = new java.util.HashMap<>();
        enregistrements.forEach(id -> parEnregistrement.put(id, new ArrayList<>()));
        jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"enregistrement\" = ANY (CAST(? AS uuid[])) AND " + OUVERTE + " ORDER BY \"rang\"",
                (org.springframework.jdbc.core.RowCallbackHandler) ligne -> {
                    Approbation a = approbation(ligne);
                    parEnregistrement.get(a.enregistrement).add(a);
                }, Identifiants.tableau(enregistrements));
        return parEnregistrement;
    }

    /** Identifiants des circuits ouverts, dans l'ordre d'ouverture, sans verrou. */
    List<String> identifiantsOuverts() {
        return jdbc.query("SELECT \"id\" FROM " + TABLE + " WHERE " + OUVERTE + " ORDER BY \"rang\"", (ligne, n) -> ligne.getString(1));
    }

    /**
     * Circuit d'un identifiant s'il est encore ouvert, verrouillé jusqu'à la fin de la transaction ; {@code null}
     * s'il est clos, ou si une autre transaction le tient (il est laissé au passage suivant, sans attente).
     */
    Approbation ouverteSansAttente(String id) {
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"id\" = ? AND " + OUVERTE + " FOR UPDATE SKIP LOCKED",
                lignes -> lignes.next() ? approbation(lignes) : null, Identifiants.uuid(id));
    }

    /**
     * Tour de chaque circuit ouvert sur un enregistrement, clos compris (docs/conception-suivi-contrat.md, E5) : rang à
     * partir de 1 parmi les circuits du même workflow et du même nom, dans l'ordre d'ouverture. Calculé, jamais stocké.
     */
    Map<String, Integer> tours(String entite, String enregistrement) {
        Map<String, Integer> tours = new java.util.HashMap<>();
        UUID id = Identifiants.uuid(enregistrement);
        if (id == null) {
            return tours;
        }
        Map<String, Integer> compte = new java.util.HashMap<>();
        jdbc.query("SELECT CAST(\"id\" AS text), \"workflow\", \"circuit\" FROM " + TABLE + " WHERE \"entite\" = ? AND \"enregistrement\" = ? ORDER BY \"rang\"",
                (org.springframework.jdbc.core.RowCallbackHandler) ligne -> {
                    int n = compte.merge(ligne.getString(2) + "\u0000" + ligne.getString(3), 1, Integer::sum);
                    tours.put(ligne.getString(1), n);
                }, entite, id);
        return tours;
    }

    /** Tours ({@link #tours}) des circuits de plusieurs enregistrements, en une requête : identifiant du circuit → tour. */
    Map<String, Integer> toursDe(List<String> enregistrements) {
        Map<String, Integer> tours = new java.util.HashMap<>();
        jdbc.query("SELECT CAST(\"id\" AS text), row_number() OVER (PARTITION BY \"entite\", \"enregistrement\", \"workflow\", \"circuit\" ORDER BY \"rang\") FROM "
                + TABLE + " WHERE \"enregistrement\" = ANY (CAST(? AS uuid[]))",
                (org.springframework.jdbc.core.RowCallbackHandler) ligne -> tours.put(ligne.getString(1), ligne.getInt(2)), Identifiants.tableau(enregistrements));
        return tours;
    }

    /** Tous les circuits ouverts, dans l'ordre d'ouverture, sans verrou (lecture). */
    List<Approbation> toutesOuvertes() {
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE " + OUVERTE + " ORDER BY \"rang\"", (ligne, n) -> approbation(ligne));
    }

    /**
     * L'utilisateur est-il, ou a-t-il été, approbateur désigné d'un circuit de cet enregistrement ? Le
     * circuit doit porter sur cette entité : la règle ne dépend pas de l'unicité des identifiants entre entités.
     *
     * @param aRemplace compter aussi les étapes qu'il a décidées à la place d'un approbateur
     */
    boolean estApprobateur(String login, String entite, String enregistrement, boolean aRemplace) {
        UUID id = Identifiants.uuid(enregistrement);
        List<Object> parametres = new ArrayList<>();
        parametres.add(entite);
        parametres.add(id);
        String condition = comprend("", login, aRemplace, parametres);
        return id != null && Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM " + TABLE
                + " WHERE \"entite\" = ? AND \"enregistrement\" = ? AND " + condition + ")", Boolean.class, parametres.toArray()));
    }

    /** Condition « une étape désigne l'utilisateur » ou, si {@code aRemplace}, « il en a décidé une » ; ajoute ses paramètres. */
    private static String comprend(String alias, String login, boolean aRemplace, List<Object> parametres) {
        String inclusion = alias + "\"etapes\" @> CAST(? AS jsonb)";
        parametres.add(designe(login));
        if (!aRemplace) {
            return inclusion;
        }
        parametres.add(Json.ecrire(List.of(Map.of("by", login))));
        return "(" + inclusion + " OR " + inclusion + ")";
    }

    /** L'utilisateur est-il, ou a-t-il été, approbateur désigné d'au moins un circuit d'une entité ? */
    boolean estApprobateurSur(String login, String entite, boolean aRemplace) {
        List<Object> parametres = new ArrayList<>(List.of(entite));
        String condition = comprend("", login, aRemplace, parametres);
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM " + TABLE + " WHERE \"entite\" = ? AND " + condition + ")",
                Boolean.class, parametres.toArray()));
    }

    /**
     * Condition SQL « l'utilisateur est approbateur désigné d'un circuit de cette ligne ». {@code ligneALigne} : la base
     * l'évalue sur chaque ligne parcourue ({@code OFFSET 0} l'empêche de lire d'avance tous les circuits de l'utilisateur).
     */
    Fragment conditionApprobateur(String login, Requete requete, boolean ligneALigne, boolean aRemplace) {
        List<Object> parametres = new ArrayList<>(List.of(requete.entite().ref()));
        String condition = comprend("a.", login, aRemplace, parametres);
        return new Fragment("EXISTS (SELECT 1 FROM " + TABLE + " a WHERE a.\"entite\" = ? AND a.\"enregistrement\" = " + requete.colonne(Nommage.ID)
                + " AND " + condition + (ligneALigne ? " OFFSET 0)" : ")"), parametres);
    }

    /** Condition SQL « cette ligne est l'un de ces enregistrements ». */
    static Fragment parmi(List<String> enregistrements, Requete requete) {
        return new Fragment(requete.colonne(Nommage.ID) + " = ANY (CAST(? AS uuid[]))", List.of(Identifiants.tableau(enregistrements)));
    }

    /** Circuits ouverts dont une étape ouverte compte l'une de ces personnes parmi ses approbateurs, dans l'ordre d'ouverture, sans verrou. */
    List<Approbation> ouvertesPour(List<String> logins) {
        String attendues = logins.stream().map(login -> "\"etapes\" @> CAST(? AS jsonb)").collect(Collectors.joining(" OR "));
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE " + OUVERTE + " AND (" + attendues + ") ORDER BY \"rang\"",
                (ligne, n) -> approbation(ligne), logins.stream().map(Approbations::attendue).toArray());
    }

    /** Identifiants des enregistrements qui attendent une décision de l'utilisateur. */
    List<String> enAttenteDe(String login) {
        return jdbc.queryForList("SELECT CAST(\"enregistrement\" AS text) FROM " + TABLE + " WHERE " + OUVERTE
                + " AND \"etapes\" @> CAST(? AS jsonb) GROUP BY \"enregistrement\" ORDER BY min(\"rang\")", String.class, attendue(login));
    }

    /** Motif d'inclusion : une étape ouverte dont les approbateurs comprennent l'utilisateur. */
    private static String attendue(String login) {
        return Json.ecrire(List.of(Map.of("status", Approbation.Etape.OUVERTE, "approvers", List.of(login))));
    }

    /** Motif d'inclusion : une étape dont les approbateurs comprennent l'utilisateur. */
    private static String designe(String login) {
        return Json.ecrire(List.of(Map.of("approvers", List.of(login))));
    }

    private static String etapes(Approbation a) {
        return Json.ecrire(a.etapes.stream().map(Approbation.Etape::enJson).toList());
    }

    private static OffsetDateTime instant(String iso) {
        return iso == null ? null : Temps.lireInstant(iso, ZoneOffset.UTC).atOffset(ZoneOffset.UTC);
    }

    private static String iso(ResultSet ligne, String colonne) throws SQLException {
        OffsetDateTime instant = ligne.getObject(colonne, OffsetDateTime.class);
        return instant == null ? null : Temps.iso(instant.toInstant());
    }

    private static Approbation approbation(ResultSet ligne) throws SQLException {
        List<Approbation.Etape> etapes = Workflows.liste(Json.lire(ligne.getString("etapes"))).stream()
                .map(e -> Approbation.Etape.deJson(Workflows.objet(e))).collect(Collectors.toCollection(ArrayList::new));
        Approbation a = new Approbation(ligne.getString("id"), ligne.getString("entite"), ligne.getString("enregistrement"), ligne.getString("workflow"),
                ligne.getString("transition"), ligne.getString("circuit"), ligne.getString("statut"), ligne.getString("ouverte_par"),
                iso(ligne, "ouverte_le"), ligne.getString("close_par"), iso(ligne, "close_le"), etapes);
        a.auteurDeclare = ligne.getString("auteur_declare");
        a.definition = ligne.getString("definition");
        return a;
    }
}
