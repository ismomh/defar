package defar.socle.moteur;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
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
 * sont écrits (insertion ou mise à jour), avec la date de la dernière connexion. Pour ne pas écrire à
 * chaque requête, une instance n'écrit que si le libellé ou les rôles ont changé depuis sa dernière
 * écriture pour cette personne, ou si cette écriture date de plus de {@code rafraichissement} : la
 * dernière connexion est donc exacte à cette durée près.</li>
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

    private final JdbcTemplate jdbc;
    private final Clock horloge;
    private final Duration rafraichissement;
    private final Map<String, Personne> declarees;
    private final Map<String, Inscription> inscrites = new ConcurrentHashMap<>();

    /** Ce que cette instance a écrit pour une personne, et quand. */
    private record Inscription(Personne personne, Instant ecrite) {
    }

    /**
     * @param horloge          horloge du système (dernière connexion, fraîcheur de ce que l'instance a écrit)
     * @param rafraichissement durée pendant laquelle une instance n'écrit pas de nouveau une personne inchangée
     * @param declarees        personnes déclarées par la configuration
     */
    public AnnuairePersistant(JdbcTemplate jdbc, Clock horloge, Duration rafraichissement, List<Personne> declarees) {
        this.jdbc = jdbc;
        this.horloge = horloge;
        this.rafraichissement = rafraichissement;
        Map<String, Personne> parLogin = new LinkedHashMap<>();
        declarees.forEach(p -> parLogin.put(p.login(), p));
        this.declarees = Map.copyOf(parLogin);
    }

    @Override
    public void inscrire(Personne personne) {
        Instant maintenant = horloge.instant();
        Inscription precedente = inscrites.get(personne.login());
        if (precedente != null && precedente.personne().equals(personne) && maintenant.isBefore(precedente.ecrite().plus(rafraichissement))) {
            return;
        }
        // Deux instances peuvent inscrire la même personne en même temps : la dernière écriture l'emporte,
        // la première connexion ne bouge pas et la dernière ne recule pas.
        jdbc.update("INSERT INTO " + TABLE + " (\"login\", \"libelle\", \"roles\", \"premiere_connexion\", \"derniere_connexion\")"
                + " VALUES (?, ?, CAST(? AS jsonb), ?, ?) ON CONFLICT (\"login\") DO UPDATE SET \"libelle\" = EXCLUDED.\"libelle\","
                + " \"roles\" = EXCLUDED.\"roles\", \"derniere_connexion\" = GREATEST(" + TABLE + ".\"derniere_connexion\", EXCLUDED.\"derniere_connexion\")",
                personne.login(), personne.libelle(), Json.ecrire(personne.roles()), maintenant.atOffset(ZoneOffset.UTC), maintenant.atOffset(ZoneOffset.UTC));
        inscrites.put(personne.login(), new Inscription(personne, maintenant));
    }

    @Override
    public Personne presentee(String login) {
        Inscription inscrite = inscrites.get(login);
        return inscrite != null ? inscrite.personne() : trouver(login);
    }

    @Override
    public Personne trouver(String login) {
        List<Personne> lues = jdbc.query("SELECT \"login\", \"libelle\", \"roles\" FROM " + TABLE + " WHERE \"login\" = ?", AnnuairePersistant::personne, login);
        return lues.isEmpty() ? declarees.get(login) : lues.get(0);
    }

    @Override
    public List<Personne> personnes() {
        Map<String, Personne> toutes = new TreeMap<>(declarees);
        jdbc.query("SELECT \"login\", \"libelle\", \"roles\" FROM " + TABLE, AnnuairePersistant::personne).forEach(p -> toutes.put(p.login(), p));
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
        List<String> membres = new ArrayList<>(jdbc.queryForList("SELECT \"login\" FROM " + TABLE + " WHERE " + String.join(" OR ", conditions),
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
