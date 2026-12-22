package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Blancs;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.moteur.MiseEnForme;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;
import defar.socle.moteur.Vue;

/**
 * Notifications : destinataires, rendu des modèles et boîte de chaque utilisateur (portage de la partie
 * « notifications » de {@code src/execution/evenements.js}). Elles sont écrites dans
 * {@code defar_notification}, dans la transaction de l'action qui les produit.
 */
final class Notifications {

    private static final String TABLE = citer(Nommage.TABLE_NOTIFICATIONS);
    private static final String COLONNES = "\"id\", \"destinataire\", \"modele\", \"libelle\", \"canaux\", \"sujet\", \"corps\", \"entite\", "
            + "\"enregistrement\", \"ecran\", \"emise_le\", \"lue\"";
    private static final Pattern VARIABLE = Pattern.compile("\\{\\{[" + Blancs.CLASSE + "]*([^{}" + Blancs.CLASSE + "]+)[" + Blancs.CLASSE + "]*\\}\\}");
    private static final String CANAL_APPLICATION = "inApp";

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final MiseEnForme miseEnForme;

    private final Courriels courriels;

    Notifications(Moteur moteur, Courriels courriels) {
        this.moteur = moteur;
        this.courriels = courriels;
        this.jdbc = moteur.magasin().jdbc();
        this.miseEnForme = new MiseEnForme(moteur.modele());
    }

    // ---------------------------------------------------------------- destinataires

    /** Identifiants de connexion des destinataires : rôle du module, ou expression qui désigne des utilisateurs. */
    List<String> destinataires(Object to, Object donnees, Session session) {
        // Enregistrement de référence de la désignation (décision 9c) : celui de la vue (notify d'un circuit, d'une transition).
        Vue vue = donnees instanceof Vue v ? v : null;
        return destinataires(to, donnees, session, vue == null ? null : moteur.modele().entites().get(vue.entite()), vue);
    }

    /**
     * Destinataires, avec l'enregistrement de référence d'une désignation par rôle (décision 9c) : un rôle désigne ses
     * porteurs dont la portée couvre cet enregistrement, si son entité est cloisonnée.
     */
    List<String> destinataires(Object to, Object donnees, Session session, Entite entite, Map<String, Object> reference) {
        if (to instanceof Map<?, ?> objet && objet.size() == 1 && objet.get("role") instanceof String role) {
            return moteur.membresDuRole(role, entite, reference);
        }
        Set<String> logins = new LinkedHashSet<>();
        // Expression (roleMembers, directement ou par une règle) : même enregistrement de référence, que les données
        // évaluées (la charge utile d'un événement) ne portent pas ; sans enregistrement, pas de réduction.
        Object designes = moteur.avecReferenceDeDesignation(entite, reference, () -> moteur.evaluer(Expression.de(to), donnees, session, null));
        for (Object valeur : enListe(designes)) {
            String login = moteur.loginDe(valeur);
            if (login != null) {
                logins.add(login);
            }
        }
        return List.copyOf(logins);
    }

    static List<?> enListe(Object valeur) {
        if (valeur == null) {
            return List.of();
        }
        return valeur instanceof List<?> liste ? liste : List.of(valeur);
    }

    // ---------------------------------------------------------------- rendu

    /**
     * Produit une notification : le modèle est rendu avec les valeurs de l'enregistrement (ou de la charge
     * utile) ; {@code extra} apporte les valeurs propres au moteur ({@code {{_step}}}, {@code {{_since}}}…).
     */
    void notifier(String to, String refModele, Object donnees, String entite, String enregistrement, Map<String, Object> extra) {
        notifier(to, refModele, donnees, entite, enregistrement, extra, null);
    }

    /** Phrase ajoutée au corps d'un modèle qui ne cite pas {@code chemin}. */
    record Complement(String chemin, String texte) {

        String completer(Map<String, Object> modele) {
            String corps = (String) modele.get("body");
            if (cite((String) modele.get("subject")) || cite(corps)) {
                return corps;
            }
            return corps == null || corps.isEmpty() ? texte : corps + " " + texte;
        }

        private boolean cite(String modele) {
            return modele != null && VARIABLE.matcher(modele).results().anyMatch(m -> m.group(1).equals(chemin));
        }
    }

    /** @param complement phrase à ajouter si le modèle ne la prévoit pas, ou {@code null} */
    void notifier(String to, String refModele, Object donnees, String entite, String enregistrement, Map<String, Object> extra, Complement complement) {
        Map<String, Object> modele = moteur.modele().notifications().get(refModele);
        if (modele == null) {
            throw new IllegalStateException("modèle de notification inconnu : " + refModele);
        }
        String refEntite = donnees instanceof Vue vue ? vue.entite() : null;
        List<?> canaux = modele.get("channels") instanceof List<?> declares ? declares : List.of(CANAL_APPLICATION);
        java.util.UUID id = Identifiants.uuid(Identifiants.nouveau());
        jdbc.update("INSERT INTO " + TABLE + " (" + COLONNES + ") VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?, false)",
                id, to, refModele, modele.get("label"), Json.ecrire(canaux),
                rendre((String) modele.get("subject"), donnees, refEntite, extra), rendre(complement == null ? (String) modele.get("body") : complement.completer(modele), donnees, refEntite, extra),
                entite, enregistrement, modele.get("screen"), moteur.maintenant().atOffset(ZoneOffset.UTC));
        courriels.mettreEnFile(id, canaux);
    }

    private String rendre(String texte, Object donnees, String refEntite, Map<String, Object> extra) {
        if (texte == null) {
            return "";
        }
        Matcher m = VARIABLE.matcher(texte);
        StringBuilder rendu = new StringBuilder();
        while (m.find()) {
            String chemin = m.group(1);
            String valeur = extra.containsKey(chemin) ? formater(extra.get(chemin), null)
                    : formater(auChemin(donnees, chemin), refEntite == null ? null : membreAuChemin(refEntite, chemin));
            m.appendReplacement(rendu, Matcher.quoteReplacement(valeur));
        }
        m.appendTail(rendu);
        return rendu.toString();
    }

    /** Valeur au bout d'un chemin (« salle.nom ») dans un enregistrement ou une charge utile ; {@code null} si une étape manque. */
    static Object auChemin(Object donnees, String chemin) {
        Object v = donnees;
        for (String segment : chemin.split("\\.", -1)) {
            if (!(v instanceof Map<?, ?> objet) || !objet.containsKey(segment)) {
                return null;
            }
            v = objet.get(segment);
        }
        return v;
    }

    /** Définition du membre au bout d'un chemin depuis une entité, ou {@code null}. */
    private Membre membreAuChemin(String ref, String chemin) {
        Entite entite = moteur.modele().entites().get(ref);
        Membre membre = null;
        for (String segment : chemin.split("\\.", -1)) {
            membre = entite == null ? null : entite.membre(segment);
            if (membre == null) {
                return null;
            }
            entite = membre.estRelation() ? moteur.modele().entites().get(membre.cible()) : null;
        }
        return membre;
    }

    /** Écrit une valeur dans un message : nombres, dates et heures dans la langue et le fuseau de l'application. */
    private String formater(Object v, Membre membre) {
        return miseEnForme.formater(v, membre);
    }

    // ---------------------------------------------------------------- boîte de l'utilisateur

    private static String boite(boolean nonLues) {
        return " FROM " + TABLE + " WHERE \"destinataire\" = ? AND \"canaux\" @> CAST(? AS jsonb)" + (nonLues ? " AND NOT \"lue\"" : "");
    }

    /** Notifications d'un utilisateur affichées dans l'application, les plus récentes d'abord : {@code nombre} au plus, après les {@code debut} premières. */
    List<Map<String, Object>> de(Session session, boolean nonLues, int nombre, long debut) {
        if (session.login() == null) {
            return List.of();
        }
        return jdbc.query("SELECT " + COLONNES + boite(nonLues) + " ORDER BY \"rang\" DESC LIMIT ? OFFSET ?",
                (ligne, n) -> notification(ligne, false, true), session.login(), Json.ecrire(List.of(CANAL_APPLICATION)), nombre, debut);
    }

    /** Nombre de notifications d'un utilisateur affichées dans l'application. */
    int nombre(Session session, boolean nonLues) {
        Integer nombre = session.login() == null ? null
                : jdbc.queryForObject("SELECT count(*)" + boite(nonLues), Integer.class, session.login(), Json.ecrire(List.of(CANAL_APPLICATION)));
        return nombre == null ? 0 : nombre;
    }

    /** Une notification de l'utilisateur, quel que soit son canal ; celle d'autrui n'existe pas pour lui ({@code 404}). */
    Map<String, Object> lire(Session session, String id) {
        if (Identifiants.uuid(id) == null || session.login() == null) {
            throw Probleme.introuvable("notification inconnue");
        }
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"id\" = ? AND \"destinataire\" = ?", (ligne, n) -> notification(ligne, false, true),
                Identifiants.uuid(id), session.login()).stream().findFirst().orElseThrow(() -> Probleme.introuvable("notification inconnue"));
    }

    void marquerLue(Session session, String id) {
        int lues = Identifiants.uuid(id) == null || session.login() == null ? 0
                : jdbc.update("UPDATE " + TABLE + " SET \"lue\" = true WHERE \"id\" = ? AND \"destinataire\" = ?", Identifiants.uuid(id), session.login());
        if (lues == 0) {
            throw Probleme.introuvable("notification inconnue");
        }
    }

    /** Mode essai : toutes les notifications, dans l'ordre d'écriture, avec leur destinataire. */
    List<Map<String, Object>> journal() {
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " ORDER BY \"rang\"", (ligne, n) -> notification(ligne, true, false));
    }

    private static Map<String, Object> notification(ResultSet ligne, boolean avecDestinataire, boolean avecLecture) throws SQLException {
        Map<String, Object> n = new LinkedHashMap<>();
        n.put("id", ligne.getString("id"));
        if (avecDestinataire) {
            n.put("to", ligne.getString("destinataire"));
        }
        n.put("template", ligne.getString("modele"));
        n.put("label", ligne.getString("libelle"));
        n.put("channels", Json.lire(ligne.getString("canaux")));
        n.put("subject", ligne.getString("sujet"));
        n.put("body", ligne.getString("corps"));
        n.put("entity", ligne.getString("entite"));
        n.put("record", ligne.getString("enregistrement"));
        n.put("screen", ligne.getString("ecran"));
        n.put("at", Temps.iso(ligne.getObject("emise_le", OffsetDateTime.class).toInstant()));
        if (avecLecture) {
            n.put("read", ligne.getBoolean("lue"));
        }
        return n;
    }
}
