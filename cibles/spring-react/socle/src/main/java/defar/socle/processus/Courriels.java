package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.courriels.EnvoiSmtp;
import defar.socle.courriels.Message;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Nommage;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.modele.Application;
import defar.socle.moteur.Moteur;

/**
 * File des courriels ({@code defar_courriel}, docs/conception-courriels.md, C6) : une ligne par notification qui porte le
 * canal {@code email}, écrite dans la transaction de la notification, et seulement si un serveur est configuré. Le texte
 * se lit dans la notification et l'adresse sur la fiche de la personne, au moment d'envoyer ; ni l'un ni l'autre n'est
 * recopié. L'{@link ExpediteurDeCourriels} prend une ligne sous bail, envoie hors de toute transaction, puis écrit
 * l'issue par une mise à jour conditionnelle.
 */
final class Courriels {

    private static final Logger JOURNAL = LoggerFactory.getLogger(Courriels.class);

    private static final String TABLE = citer(Nommage.TABLE_COURRIELS);
    private static final String NOTIFICATIONS = citer(Nommage.TABLE_NOTIFICATIONS);
    /** Attente après chaque tentative, en minutes ; la dernière vaut pour toutes les suivantes. */
    private static final int[] REPRISES_MIN = {1, 5, 15, 60, 240};
    /** Au-delà, une notification n'aide plus personne. */
    private static final int ABANDON_H = 24;
    /** Bail d'une tentative : bien plus que la somme des délais d'une remise. */
    private static final int BAIL_MIN = 5;
    private static final int CONSERVATION_J = 30;

    /** Courriel pris sous bail, prêt à partir. */
    record Pris(String id, int tentative, String notification, String login, String adresse, Message message) {
    }

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    /** Adresse de l'application, base des liens ; {@code null} tant que l'envoi n'est pas activé. */
    private volatile String adressePublique;

    Courriels(Moteur moteur) {
        this.moteur = moteur;
        this.jdbc = moteur.magasin().jdbc();
    }

    /** Active la mise en file : un serveur est configuré. */
    void activer(String adressePublique) {
        this.adressePublique = adressePublique;
    }

    /** Range le courriel d'une notification, dans la transaction en cours ; sans effet si l'envoi n'est pas activé. */
    void mettreEnFile(UUID notification, List<?> canaux) {
        if (adressePublique != null && canaux.contains(Message.CANAL)) {
            jdbc.update("INSERT INTO " + TABLE + " (\"id\", \"notification\", \"etat\", \"tentative\", \"prochaine\", \"cree_le\")"
                    + " VALUES (?, ?, 'a_envoyer', 0, now(), now())", Identifiants.uuid(Identifiants.nouveau()), notification);
        }
    }

    /** Adresse de la personne, lue sur sa fiche ({@code auth.user.email}) ; {@code null} sans exactement une adresse. */
    private String adresseDe(String login) {
        Application.Utilisateurs utilisateurs = moteur.modele().app().utilisateurs();
        Map<String, Object> fiche = utilisateurs == null || utilisateurs.courriel() == null ? null : moteur.enregistrementUtilisateur(login);
        Object adresse = fiche == null ? null : fiche.get(utilisateurs.courriel());
        return Message.adresseValable(adresse) ? (String) adresse : null;
    }

    // ---------------------------------------------------------------- envoi

    /** Prend le prochain courriel dû ; {@code null} s'il n'y en a pas. Ceux qui n'ont plus à partir sont clos au passage. */
    Pris prendre() {
        while (true) {
            Object suite = moteur.transaction(this::examinerUn);
            if (!Boolean.TRUE.equals(suite)) {
                return (Pris) suite;
            }
        }
    }

    /** Le courriel pris, {@code true} s'il a été clos sans partir, {@code null} s'il n'y en a pas de dû. */
    private Object examinerUn() {
        List<Map<String, Object>> dus = jdbc.queryForList("SELECT c.\"id\"::text AS \"id\", c.\"tentative\", c.\"cree_le\" < now() - interval '" + ABANDON_H
                + " hours' AS \"vieux\", n.\"id\"::text AS \"notification\", n.\"destinataire\", n.\"libelle\", n.\"sujet\", n.\"corps\", n.\"lue\" FROM " + TABLE
                + " c JOIN " + NOTIFICATIONS + " n ON n.\"id\" = c.\"notification\" WHERE c.\"termine_le\" IS NULL AND c.\"etat\" <> 'en_cours' AND c.\"prochaine\" <= now()"
                + " ORDER BY c.\"prochaine\", c.\"rang\" LIMIT 1 FOR UPDATE OF c SKIP LOCKED");
        if (dus.isEmpty()) {
            return null;
        }
        Map<String, Object> c = dus.get(0);
        String id = (String) c.get("id");
        String login = (String) c.get("destinataire");
        String adresse = null;
        String clos = null;
        if (Boolean.TRUE.equals(c.get("lue"))) {
            clos = "inutile";
        } else if (Boolean.TRUE.equals(c.get("vieux"))) {
            clos = "expire";
        } else {
            adresse = adresseDe(login);
            clos = adresse == null ? "sans-adresse" : null;
        }
        if (clos != null) {
            jdbc.update("UPDATE " + TABLE + " SET \"etat\" = ?, \"termine_le\" = now() WHERE \"id\" = ?", clos, Identifiants.uuid(id));
            if (!clos.equals("inutile")) {
                JOURNAL.warn("Courriel {} à « {} » : {}", id, login, clos.equals("expire") ? "abandonné après " + ABANDON_H + " heures"
                        : "aucune adresse valable sur la fiche de la personne");
            }
            return true;
        }
        int tentative = ((Number) c.get("tentative")).intValue() + 1;
        jdbc.update("UPDATE " + TABLE + " SET \"etat\" = 'en_cours', \"tentative\" = ?, \"bail\" = now() + interval '" + BAIL_MIN + " minutes' WHERE \"id\" = ?",
                tentative, Identifiants.uuid(id));
        String notification = (String) c.get("notification");
        return new Pris(id, tentative, notification, login, adresse, Message.composer(moteur.modele().app(), adressePublique, notification,
                (String) c.get("libelle"), (String) c.get("sujet"), (String) c.get("corps")));
    }

    /** Écrit l'issue d'une tentative ; sans effet si le bail a expiré et que le courriel a été repris ailleurs. */
    void conclure(Pris pris, EnvoiSmtp.Resultat resultat) {
        boolean clos = resultat.issue() == EnvoiSmtp.Issue.ENVOYE || resultat.issue() == EnvoiSmtp.Issue.REFUSE;
        String etat = switch (resultat.issue()) {
            case ENVOYE -> "envoye";
            case REFUSE -> "echec";
            case A_REPRENDRE, SERVEUR -> "a_reprendre";
        };
        int attente = REPRISES_MIN[Math.min(pris.tentative(), REPRISES_MIN.length) - 1];
        int touchees = moteur.transaction(() -> jdbc.update("UPDATE " + TABLE + " SET \"etat\" = ?, \"bail\" = NULL, \"derniere_erreur\" = ?,"
                + " \"prochaine\" = CASE WHEN ? THEN \"prochaine\" ELSE now() + (? * interval '1 minute') END, \"termine_le\" = CASE WHEN ? THEN now() END"
                + " WHERE \"id\" = ? AND \"etat\" = 'en_cours' AND \"tentative\" = ?", etat, resultat.motif(), clos, attente, clos,
                Identifiants.uuid(pris.id()), pris.tentative()));
        if (touchees == 0) {
            JOURNAL.info("Courriel {} : issue de la tentative {} jetée, le bail avait expiré et le courriel a été repris", pris.id(), pris.tentative());
        } else if (etat.equals("echec")) {
            JOURNAL.warn("Courriel {} à « {} » refusé par le serveur : {}", pris.id(), pris.login(), resultat.motif());
        } else if (!clos) {
            JOURNAL.warn("Courriel {} à « {} » : tentative {} sans succès, nouvel essai dans {} min : {}", pris.id(), pris.login(), pris.tentative(),
                    attente, resultat.motif());
        }
    }

    /** Remet en file les courriels d'une instance arrêtée en plein envoi, et efface les lignes closes depuis trente jours. */
    void entretenir() {
        int repris = jdbc.update("UPDATE " + TABLE + " SET \"etat\" = 'a_reprendre', \"bail\" = NULL, \"prochaine\" = now(),"
                + " \"derniere_erreur\" = 'tentative interrompue' WHERE \"etat\" = 'en_cours' AND \"bail\" < now()");
        if (repris > 0) {
            JOURNAL.warn("Courriels : {} tentative(s) interrompue(s) reprise(s) ; un message déjà pris par le serveur peut arriver deux fois", repris);
        }
        jdbc.update("DELETE FROM " + TABLE + " WHERE \"termine_le\" < now() - interval '" + CONSERVATION_J + " days'");
    }

    // ---------------------------------------------------------------- suivi et essai

    /** Nombre de courriels par état, sur la durée de conservation. */
    Map<String, Long> parEtat() {
        Map<String, Long> comptes = new LinkedHashMap<>();
        jdbc.query("SELECT \"etat\", count(*) FROM " + TABLE + " GROUP BY \"etat\"", ligne -> {
            comptes.put(ligne.getString(1), ligne.getLong(2));
        });
        return comptes;
    }

    /** Âge du plus ancien courriel qui n'est pas parti, en secondes ; zéro si la file est vide. */
    double ageDuPlusAncien() {
        Double age = jdbc.queryForObject("SELECT COALESCE(EXTRACT(EPOCH FROM now() - min(\"cree_le\")), 0)::float8 FROM " + TABLE + " WHERE \"termine_le\" IS NULL",
                Double.class);
        return age == null ? 0 : age;
    }

    /** Mode essai : le courriel exact de chaque notification au canal {@code email}, sans aucun envoi (C9). */
    List<Map<String, Object>> journal() {
        List<Map<String, Object>> journal = new ArrayList<>();
        for (Map<String, Object> n : jdbc.queryForList("SELECT \"id\"::text AS \"id\", \"destinataire\", \"modele\", \"libelle\", \"sujet\", \"corps\", \"emise_le\" FROM "
                + NOTIFICATIONS + " WHERE \"canaux\" @> CAST(? AS jsonb) ORDER BY \"rang\"", Json.ecrire(List.of(Message.CANAL)))) {
            String login = (String) n.get("destinataire");
            String adresse = moteur.transaction(() -> adresseDe(login));
            Message message = adresse == null ? null : Message.composer(moteur.modele().app(), Message.ADRESSE_A_L_ESSAI, (String) n.get("id"),
                    (String) n.get("libelle"), (String) n.get("sujet"), (String) n.get("corps"));
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("notification", n.get("id"));
            c.put("to", login);
            c.put("template", n.get("modele"));
            c.put("at", Temps.iso(instant(n.get("emise_le"))));
            c.put("status", message == null ? "no-address" : "composed");
            c.put("address", adresse);
            c.put("subject", message == null ? null : message.objet());
            c.put("text", message == null ? null : message.texte());
            journal.add(c);
        }
        return journal;
    }

    private static java.time.Instant instant(Object valeur) {
        return valeur instanceof OffsetDateTime t ? t.toInstant() : ((java.sql.Timestamp) valeur).toInstant();
    }
}
