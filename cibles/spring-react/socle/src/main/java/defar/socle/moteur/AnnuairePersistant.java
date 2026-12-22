package defar.socle.moteur;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Nommage;
import defar.socle.json.Json;

/**
 * Annuaire de la production, rangé dans la base (table {@code defar_utilisateur}) et donc partagé par
 * toutes les instances de l'application et gardé d'un démarrage à l'autre.
 *
 * <ul>
 * <li><b>Inscription</b> : à chaque requête authentifiée, le libellé et les rôles applicatifs du jeton
 * sont comparés à la ligne de la base, dans la même instruction ({@code INSERT … ON CONFLICT DO UPDATE …
 * WHERE}) : la ligne n'est réécrite que si le libellé ou les rôles diffèrent de ce qu'elle porte (quelle
 * que soit l'instance qui l'a écrite), ou si sa dernière connexion date de plus de
 * {@code rafraichissement} ; la dernière connexion est donc exacte à cette durée près, et un changement
 * de rôles ou de nom est écrit dès le premier jeton qui le porte.</li>
 * <li><b>Personne sans rôle applicatif</b> (aucun rôle de son jeton n'est déclaré par le modèle) : aucune
 * ligne n'est créée pour elle ; si elle en avait une, ses rôles y sont vidés et son libellé gardé (il sert
 * encore à l'historique : {@code _audit}, approbations passées).</li>
 * <li><b>Conservation</b> ({@code conservation}, facultative) : une ligne dont la dernière connexion est
 * plus ancienne n'est plus retenue (membres d'un rôle, libellé) et elle est supprimée (au plus une fois
 * par {@code rafraichissement}, lors d'une inscription). Une personne citée par un remplacement en cours ou à venir est
 * gardée jusqu'à sa fin (docs/conception-remplacements.md, D13) : un congé plus long que la conservation ne lui fait
 * perdre ni son rôle, ni son remplaçant.</li>
 * <li><b>Lecture</b> : membres d'un rôle et libellés sont toujours lus dans la base (dans la transaction
 * de l'action en cours s'il y en a une), pour voir ce qu'ont inscrit les autres instances. Seule la
 * session de l'utilisateur de la requête vient de la mémoire de l'instance ({@link #presentee}) : son
 * jeton, qui vient de l'inscrire, fait foi.</li>
 * <li><b>Personnes déclarées</b> par la configuration ({@code defar.annuaire.personnes}) : connues avant
 * de s'être présentées ; dès qu'elles se présentent, leur ligne de la base (leur dernier jeton)
 * l'emporte.</li>
 * </ul>
 *
 * Un identifiant de connexion qui ne s'est jamais présenté et n'est pas déclaré est inconnu : il n'est
 * membre d'aucun rôle, et son libellé est l'identifiant lui-même.
 */
public final class AnnuairePersistant implements Annuaire {

    private static final String TABLE = Nommage.citer(Nommage.TABLE_UTILISATEURS);
    private static final String REMPLACEMENTS = Nommage.citer(Nommage.TABLE_REMPLACEMENTS);

    private final JdbcTemplate jdbc;
    private final Clock horloge;
    private final Duration rafraichissement;
    private final Duration conservation;
    private final Map<String, Personne> declarees;
    /** Personne du dernier jeton vu par cette instance, pour la session de l'utilisateur de la requête. */
    private final Map<String, Personne> presentees = new ConcurrentHashMap<>();
    private volatile Instant dernierePurge = Instant.MIN;

    /**
     * @param horloge          horloge du système (dernière connexion)
     * @param rafraichissement durée pendant laquelle une personne inchangée n'est pas réécrite
     * @param declarees        personnes déclarées par la configuration
     */
    public AnnuairePersistant(JdbcTemplate jdbc, Clock horloge, Duration rafraichissement, List<Personne> declarees) {
        this(jdbc, horloge, rafraichissement, null, declarees);
    }

    /**
     * @param conservation durée au-delà de laquelle une personne qui ne s'est pas présentée est oubliée, ou
     *                     {@code null} : gardée sans limite
     */
    public AnnuairePersistant(JdbcTemplate jdbc, Clock horloge, Duration rafraichissement, Duration conservation, List<Personne> declarees) {
        this.jdbc = jdbc;
        this.horloge = horloge;
        this.rafraichissement = rafraichissement;
        this.conservation = conservation;
        Map<String, Personne> parLogin = new LinkedHashMap<>();
        declarees.forEach(p -> parLogin.put(p.login(), p));
        this.declarees = Map.copyOf(parLogin);
    }

    @Override
    public void inscrire(Personne personne) {
        Instant maintenant = horloge.instant();
        presentees.put(personne.login(), personne);
        OffsetDateTime instant = maintenant.atOffset(ZoneOffset.UTC);
        OffsetDateTime ancienne = maintenant.minus(rafraichissement).atOffset(ZoneOffset.UTC);
        String roles = Json.ecrire(personne.roles());
        // La comparaison avec la ligne se fait dans la base (et non avec ce que cette instance a écrit) : une
        // autre instance a pu l'écrire entre-temps. Deux instances qui écrivent en même temps : la dernière
        // l'emporte, la première connexion ne bouge pas et la dernière ne recule pas.
        String changee = " WHERE " + TABLE + ".\"roles\" IS DISTINCT FROM EXCLUDED.\"roles\" OR " + TABLE + ".\"libelle\" IS DISTINCT FROM EXCLUDED.\"libelle\""
                + " OR " + TABLE + ".\"derniere_connexion\" <= ?";
        if (personne.roles().isEmpty()) {
            // Personne sans rôle de l'application : pas de ligne pour elle ; la sienne, si elle en a une, perd ses rôles.
            jdbc.update("UPDATE " + TABLE + " SET \"libelle\" = ?, \"roles\" = CAST(? AS jsonb), \"derniere_connexion\" = GREATEST(\"derniere_connexion\", ?)"
                    + " WHERE \"login\" = ? AND (\"roles\" IS DISTINCT FROM CAST(? AS jsonb) OR \"libelle\" IS DISTINCT FROM ? OR \"derniere_connexion\" <= ?)",
                    personne.libelle(), roles, instant, personne.login(), roles, personne.libelle(), ancienne);
        } else {
            jdbc.update("INSERT INTO " + TABLE + " (\"login\", \"libelle\", \"roles\", \"premiere_connexion\", \"derniere_connexion\")"
                    + " VALUES (?, ?, CAST(? AS jsonb), ?, ?) ON CONFLICT (\"login\") DO UPDATE SET \"libelle\" = EXCLUDED.\"libelle\","
                    + " \"roles\" = EXCLUDED.\"roles\", \"derniere_connexion\" = GREATEST(" + TABLE + ".\"derniere_connexion\", EXCLUDED.\"derniere_connexion\")"
                    + changee,
                    personne.login(), personne.libelle(), roles, instant, instant, ancienne);
        }
        purgerSiLeMoment(maintenant);
    }

    /** Supprime les personnes qui ne se sont pas présentées depuis la durée de conservation (au plus une fois par {@code rafraichissement}). */
    private void purgerSiLeMoment(Instant maintenant) {
        if (conservation == null || maintenant.isBefore(dernierePurge.plus(rafraichissement))) {
            return;
        }
        dernierePurge = maintenant;
        List<Object> parametres = new ArrayList<>();
        String condition = retenue(parametres);
        jdbc.update("DELETE FROM " + TABLE + " WHERE NOT (" + condition + ")", parametres.toArray());
    }

    /** Dernière connexion la plus ancienne qu'on retient encore (conservation), ou {@code null}. */
    private OffsetDateTime limite() {
        return conservation == null ? null : horloge.instant().minus(conservation).atOffset(ZoneOffset.UTC);
    }

    /** Condition SQL sur la dernière connexion (conservation), à ajouter à une clause {@code WHERE}. */
    private String retenue(List<Object> parametres) {
        if (conservation == null) {
            return "TRUE";
        }
        parametres.add(limite());
        // La veille en temps universel : le dernier jour du remplacement n'est fini dans aucun fuseau.
        LocalDate finAuPlusTot = LocalDate.ofInstant(horloge.instant(), ZoneOffset.UTC).minusDays(1);
        parametres.add(finAuPlusTot);
        return "(\"derniere_connexion\" >= ? OR EXISTS (SELECT 1 FROM " + REMPLACEMENTS + " r WHERE r.\"arrete_le\" IS NULL AND r.\"au\" >= ? AND "
                + TABLE + ".\"login\" IN (r.\"absent\", r.\"remplacant\")))";
    }

    @Override
    public Personne presentee(String login) {
        Personne presentee = presentees.get(login);
        return presentee != null ? presentee : trouver(login);
    }

    @Override
    public Personne trouver(String login) {
        List<Object> parametres = new ArrayList<>(List.of(login));
        String condition = retenue(parametres);
        List<Personne> lues = jdbc.query("SELECT \"login\", \"libelle\", \"roles\" FROM " + TABLE + " WHERE \"login\" = ? AND " + condition,
                AnnuairePersistant::personne, parametres.toArray());
        if (!lues.isEmpty()) {
            return lues.get(0);
        }
        return declarees.get(login);
    }

    @Override
    public List<Personne> personnes() {
        Map<String, Personne> toutes = new TreeMap<>(declarees);
        List<Object> parametres = new ArrayList<>();
        String condition = retenue(parametres);
        jdbc.query("SELECT \"login\", \"libelle\", \"roles\" FROM " + TABLE + " WHERE " + condition, AnnuairePersistant::personne, parametres.toArray())
                .forEach(p -> toutes.put(p.login(), p));
        return List.copyOf(toutes.values());
    }

    @Override
    public List<String> membres(Collection<String> rolesApplicatifs) {
        if (rolesApplicatifs.isEmpty()) {
            return List.of();
        }
        List<String> conditions = new ArrayList<>();
        List<Object> parametres = new ArrayList<>();
        for (String role : rolesApplicatifs) {
            conditions.add("\"roles\" @> CAST(? AS jsonb)");
            parametres.add(Json.ecrire(List.of(role)));
        }
        String condition = retenue(parametres);
        List<String> membres = new ArrayList<>(jdbc.queryForList("SELECT \"login\" FROM " + TABLE + " WHERE (" + String.join(" OR ", conditions) + ") AND " + condition,
                String.class, parametres.toArray()));
        for (Personne declaree : declarees.values()) {
            if (declaree.roles().stream().anyMatch(rolesApplicatifs::contains) && !membres.contains(declaree.login())
                    && jdbc.queryForList("SELECT 1 FROM " + TABLE + " WHERE \"login\" = ?", Integer.class, declaree.login()).isEmpty()) {
                membres.add(declaree.login());
            }
        }
        return membres.stream().sorted().toList();
    }

    private static Personne personne(ResultSet ligne, int numero) throws SQLException {
        List<String> roles = new ArrayList<>();
        if (Json.lire(ligne.getString("roles")) instanceof List<?> lus) {
            lus.forEach(r -> roles.add(String.valueOf(r)));
        }
        String login = ligne.getString("login");
        return new Personne(login, login, ligne.getString("libelle"), roles);
    }
}
