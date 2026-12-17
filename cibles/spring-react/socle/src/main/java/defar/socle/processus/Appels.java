package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Nommage;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Temps;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;
import defar.socle.primitives.Reponses;
import defar.socle.primitives.RequeteSortante;

/**
 * Appels sortants (docs/execution.md, « Appels sortants » ; portage du branchement de
 * {@code src/execution/appels.js}). La réaction {@code callService} n'appelle rien : elle construit et contrôle
 * la requête, puis écrit l'appel dans la file ({@code defar_appel}), dans la transaction de la réaction. Les
 * tentatives sont faites :
 * <ul>
 * <li>à l'essai, contre le simulateur du jeu d'essai, avant la réponse ({@link #tenterALEssai}) : aucun client
 * HTTP n'existe ;</li>
 * <li>en production, par l'{@link Expediteur} sur son propre pool : l'appel est pris dans une courte
 * transaction ({@code FOR UPDATE SKIP LOCKED}, état {@code en_cours}, bail), la requête est faite hors de toute
 * transaction, puis l'issue est écrite par une mise à jour conditionnelle ({@code WHERE id = ? AND tentative = ?
 * AND etat = 'en_cours'}) : si le bail a expiré entre-temps et que l'appel a été repris, l'issue est jetée.</li>
 * </ul>
 * L'issue, le nouvel état, l'entrée du journal ({@code defar_tentative}) et l'événement de résultat sont écrits
 * ensemble : {@code onSuccess} et {@code onFailure} sont émis exactement une fois.
 */
final class Appels {

    private static final org.slf4j.Logger JOURNAL = org.slf4j.LoggerFactory.getLogger(Appels.class);

    private static final String TABLE = citer(Nommage.TABLE_APPELS);
    private static final String TENTATIVES = citer(Nommage.TABLE_TENTATIVES);
    private static final String COLONNES = "\"id\", \"service\", \"operation\", \"methode\", \"chemin\", \"corps\", \"cle\", \"etat\", \"tentative\","
            + " \"profondeur\", \"evenement\", \"evenement_id\", \"abonnement\", \"entite\", \"enregistrement\", \"valeurs\"";
    /** Marge du bail au-delà du délai d'une tentative. */
    static final long MARGE_DU_BAIL_MS = 30_000;

    /** Appel de la file, tel qu'il est lu. */
    record Appel(String id, String service, String operation, String methode, String chemin, Object corps, String cle, String etat, int tentative,
            int profondeur, String evenement, String evenementId, String abonnement, String entite, String enregistrement,
            Map<String, Object> valeurs) {
    }

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final Evenements evenements;
    /** Réponses simulées (essai) : service → opération → simulation. */
    private volatile Map<String, Map<String, Object>> simulations = Map.of();
    /** Réveil de l'expéditeur (production) ; sans effet tant qu'il n'y en a pas. */
    private volatile Runnable reveil = () -> { };

    Appels(Moteur moteur, Evenements evenements) {
        this.moteur = moteur;
        this.jdbc = moteur.magasin().jdbc();
        this.evenements = evenements;
        JeuEtSimulations.verifierLeJeu(moteur);
        if (moteur.essai() != null) {
            this.simulations = JeuEtSimulations.copie(moteur.essai().services());
        }
    }

    /** Instant de référence : l'horloge de l'application à l'essai, celle de la base en production. */
    Instant maintenant() {
        if (moteur.modeEssai()) {
            return moteur.maintenant();
        }
        return jdbc.queryForObject("SELECT now()", OffsetDateTime.class).toInstant().truncatedTo(ChronoUnit.MILLIS);
    }

    void brancherReveil(Runnable reveil) {
        this.reveil = reveil == null ? () -> { } : reveil;
    }

    /** Réveille l'expéditeur : des appels sont peut-être dus. */
    void reveiller() {
        reveil.run();
    }

    /** Simulations de l'essai : celles du jeu d'essai, puis celles données (par opération) par-dessus. */
    void simuler(Map<String, Map<String, Object>> donnees) {
        Map<String, Map<String, Object>> fusion = JeuEtSimulations.copie(moteur.essai() == null ? Map.of() : moteur.essai().services());
        if (donnees != null) {
            donnees.forEach((service, operations) -> fusion.computeIfAbsent(service, s -> new LinkedHashMap<>()).putAll(operations));
        }
        this.simulations = fusion;
    }

    // ---------------------------------------------------------------- mise en file

    @SuppressWarnings("unchecked")
    private Map<String, Object> service(String ref) {
        Map<String, Object> service = moteur.modele().services().get(ref);
        if (service == null) {
            throw new IllegalStateException("service inconnu : " + ref);
        }
        return service;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> operation(Map<String, Object> service, String nom) {
        Object op = service.get("operations") instanceof Map<?, ?> ops ? ops.get(nom) : null;
        return op instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
    }

    /**
     * Réaction {@code callService}, dans la transaction de la réaction : évalue {@code with} sur la charge utile,
     * construit et contrôle la requête, puis écrit l'appel dans la file. Un contrôle en échec fait échouer la
     * réaction ({@code parametre-invalide}) : aucun appel.
     */
    void mettreEnFile(String abonnement, Evenements.Evenement ev, Map<String, Object> cs) {
        Map<String, Object> service = moteur.modele().services().get(String.valueOf(cs.get("service")));
        Map<String, Object> operation = service == null ? null : operation(service, String.valueOf(cs.get("operation")));
        if (operation == null) {
            throw new IllegalStateException("opération inconnue : " + cs.get("service") + " " + cs.get("operation"));
        }
        Map<String, Object> valeurs = new LinkedHashMap<>();
        Workflows.objet(cs.get("with")).forEach((nom, expr) -> valeurs.put(nom, moteur.evaluer(Expression.de(expr), ev.charge(), Session.SYSTEME, null)));
        RequeteSortante.Construction construction = RequeteSortante.construire(operation, valeurs, moteur.modele().app().fuseau());
        if (construction.problemes() != null) {
            throw new Probleme(422, "parametre-invalide", "requête non conforme à l'opération " + cs.get("operation") + " : "
                    + String.join(" ; ", construction.problemes()));
        }
        RequeteSortante.Requete requete = construction.requete();
        Instant t = maintenant();
        jdbc.update("INSERT INTO " + TABLE + " (\"id\", \"service\", \"operation\", \"methode\", \"chemin\", \"corps\", \"cle\", \"etat\", \"tentative\","
                + " \"prochaine\", \"profondeur\", \"evenement\", \"evenement_id\", \"abonnement\", \"entite\", \"enregistrement\", \"valeurs\", \"cree_le\")"
                + " VALUES (?, ?, ?, ?, ?, CAST(? AS json), ?, 'a_envoyer', 0, ?, ?, ?, ?, ?, ?, ?, CAST(? AS json), ?)",
                Identifiants.uuid(Identifiants.nouveau()), cs.get("service"), cs.get("operation"), requete.methode(), requete.chemin(),
                requete.corps() == null ? null : Json.ecrire(requete.corps()), ev.id() + ":" + abonnement, Timestamp.from(t), ev.profondeur(),
                ev.nom(), Identifiants.uuid(ev.id()), abonnement, ev.entite(), ev.enregistrement(), Json.ecrire(valeurs), Timestamp.from(t));
    }

    // ---------------------------------------------------------------- lecture

    @SuppressWarnings("unchecked")
    private static Appel appel(ResultSet l) throws SQLException {
        String corps = l.getString("corps");
        return new Appel(l.getString("id"), l.getString("service"), l.getString("operation"), l.getString("methode"), l.getString("chemin"),
                corps == null ? null : Json.lire(corps), l.getString("cle"), l.getString("etat"), l.getInt("tentative"), l.getInt("profondeur"),
                l.getString("evenement"), l.getString("evenement_id"), l.getString("abonnement"), l.getString("entite"),
                l.getString("enregistrement"), (Map<String, Object>) Json.lire(l.getString("valeurs")));
    }

    /** Appels dont une tentative est due (à envoyer ou à reprendre, prochaine tentative ≤ maintenant), dans l'ordre de la file. */
    List<Appel> dus() {
        return moteur.transaction(() -> jdbc.query("SELECT " + COLONNES + " FROM " + TABLE
                + " WHERE \"etat\" IN ('a_envoyer', 'a_reprendre') AND \"prochaine\" <= ? ORDER BY \"rang\"", (l, n) -> appel(l),
                Timestamp.from(maintenant())));
    }

    // ---------------------------------------------------------------- essai

    /**
     * Une tentative à l'essai, contre le simulateur : réponse, issue, journal, état et résultat écrits ensemble.
     * L'appel est d'abord relu sous verrou ({@code FOR UPDATE SKIP LOCKED}), dû, dans l'état et à la tentative
     * lus : une autre requête qui le tente en même temps (le socle ne sérialise pas les requêtes à l'essai) l'a
     * déjà pris ou tenté, et il est laissé. Rend {@code false} si la tentative n'a pas été faite.
     */
    boolean tenterALEssai(Appel lu) {
        return moteur.transaction(() -> {
            List<Appel> pris = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"id\" = ? AND \"etat\" IN ('a_envoyer', 'a_reprendre')"
                    + " AND \"tentative\" = ? AND \"prochaine\" <= ? FOR UPDATE SKIP LOCKED", (l, n) -> appel(l), Identifiants.uuid(lu.id()),
                    lu.tentative(), Timestamp.from(maintenant()));
            if (pris.isEmpty()) {
                return false;
            }
            Appel appel = pris.get(0);
            if (echouerSiInconnu(appel)) {
                return true;
            }
            Map<String, Object> service = service(appel.service());
            Map<String, Object> operation = operation(service, appel.operation());
            int tentative = appel.tentative() + 1;
            Object simulation = simulations.getOrDefault(appel.service(), Map.of()).get(appel.operation());
            boolean oauth2 = "oauth2ClientCredentials".equals(Workflows.objet(service.get("auth")).get("kind"));
            Map<String, Object> resultat = Reponses.simuler(simulation, tentative, operation, appel.corps());
            String categorie = Reponses.categorie(resultat, oauth2, false);
            if ("renouveler".equals(categorie)) {
                // Jeton renouvelé, requête refaite aussitôt, dans la même tentative.
                resultat = Reponses.simuler(simulation, tentative, operation, appel.corps());
                categorie = Reponses.categorie(resultat, oauth2, true);
            }
            ecrireIssue(appel, tentative, resultat, categorie, false, false);
            return true;
        });
    }

    /**
     * Ce qui, dans un appel de la file, n'est plus dans le modèle (appel resté d'une version précédente dont le
     * service, l'opération ou un événement de résultat a été retiré ou renommé) ; {@code null} si tout y est.
     */
    private String inconnuDuModele(Appel appel) {
        Map<String, Object> service = moteur.modele().services().get(appel.service());
        if (service == null) {
            return "le service " + appel.service() + " n'est plus dans le modèle";
        }
        if (operation(service, appel.operation()) == null) {
            return "l'opération " + appel.operation() + " du service " + appel.service() + " n'est plus dans le modèle";
        }
        Map<String, Object> cs = callService(appel.abonnement());
        for (String issue : List.of("onSuccess", "onFailure")) {
            if (cs.get(issue) instanceof Map<?, ?> resultat && !moteur.modele().evenements().containsKey(String.valueOf(resultat.get("emit")))) {
                return "l'événement " + resultat.get("emit") + " (" + issue + ") n'est plus dans le modèle";
            }
        }
        return null;
    }

    /**
     * Appel tenu par la transaction, inconnu du modèle : il passe {@code failed} ({@code service-inconnu}), sans
     * tentative ni événement de résultat, et l'échec est consigné ; la file continue. Rend {@code true} si c'était le cas.
     */
    private boolean echouerSiInconnu(Appel appel) {
        String inconnu = inconnuDuModele(appel);
        if (inconnu == null) {
            return false;
        }
        Map<String, Object> derniere = new LinkedHashMap<>();
        derniere.put("status", null);
        derniere.put("code", "service-inconnu");
        derniere.put("message", inconnu);
        jdbc.update("UPDATE " + TABLE + " SET \"etat\" = 'failed', \"bail\" = NULL, \"derniere_erreur\" = CAST(? AS json), \"termine_le\" = ?"
                + " WHERE \"id\" = ?", Json.ecrire(derniere), Timestamp.from(maintenant()), Identifiants.uuid(appel.id()));
        evenements.consignerEchec(null, appel.abonnement(), appel.evenement(), appel.evenementId(), "service-inconnu",
                "appel " + appel.id() + " abandonné : " + inconnu, List.of());
        return true;
    }

    // ---------------------------------------------------------------- issue (essai et production)

    private static int reprises(Map<String, Object> service) {
        BigDecimal r = Nombres.decimal(service.get("retries"));
        return r == null ? 5 : r.intValue();
    }

    /**
     * Écrit l'issue d'une tentative, dans la transaction en cours : nouvel état de l'appel (mise à jour
     * conditionnelle en production), entrée du journal et événement de résultat. Rend {@code false} si la mise à
     * jour conditionnelle ne touche rien (bail expiré, appel repris ailleurs) : l'issue est jetée.
     */
    boolean ecrireIssue(Appel appel, int tentative, Map<String, Object> resultat, String categorie, boolean interrompue, boolean conditionnel) {
        Map<String, Object> service = service(appel.service());
        String issue = Reponses.issue(categorie, tentative, reprises(service));
        Instant t = maintenant();
        boolean delai = Boolean.TRUE.equals(resultat.get("timeout"));
        BigDecimal statutLu = Nombres.decimal(resultat.get("status"));
        Integer statut = delai || interrompue || statutLu == null ? null : statutLu.intValue();
        String etat;
        Timestamp prochaine = null;
        String erreur = null;
        if (issue.equals("succeeded")) {
            etat = "succeeded";
        } else if (issue.equals("retrying")) {
            etat = "a_reprendre";
            prochaine = Timestamp.from(t.plusMillis(Reponses.delaiApres(tentative)));
        } else {
            etat = "failed";
            Map<String, Object> derniere = new LinkedHashMap<>();
            derniere.put("status", statut);
            derniere.put("code", delai ? "timeout" : "http");
            String message = messageDErreur(resultat, statut, delai, interrompue);
            derniere.put("message", message.length() > 500 ? message.substring(0, 500) : message);
            erreur = Json.ecrire(derniere);
        }
        String condition = conditionnel ? " AND \"tentative\" = ? AND \"etat\" = 'en_cours'" : "";
        Timestamp termine = etat.equals("a_reprendre") ? null : Timestamp.from(t);
        Object[] parametres = conditionnel
                ? new Object[] {etat, tentative, prochaine, erreur, termine, Identifiants.uuid(appel.id()), tentative}
                : new Object[] {etat, tentative, prochaine, erreur, termine, Identifiants.uuid(appel.id())};
        int touchees = jdbc.update("UPDATE " + TABLE + " SET \"etat\" = ?, \"tentative\" = ?, \"bail\" = NULL,"
                + " \"prochaine\" = COALESCE(?, \"prochaine\"), \"derniere_erreur\" = COALESCE(CAST(? AS json), \"derniere_erreur\"),"
                + " \"termine_le\" = ? WHERE \"id\" = ?" + condition, parametres);
        if (touchees == 0) {
            return false;
        }
        jdbc.update("INSERT INTO " + TENTATIVES + " (\"id\", \"appel\", \"service\", \"operation\", \"tentative\", \"methode\", \"chemin\", \"corps\", \"cle\","
                + " \"statut\", \"delai_depasse\", \"interrompue\", \"issue\", \"survenue_le\", \"evenement\", \"evenement_id\", \"abonnement\")"
                + " VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS json), ?, ?, ?, ?, ?, ?, ?, ?, ?)", Identifiants.uuid(Identifiants.nouveau()),
                Identifiants.uuid(appel.id()), appel.service(), appel.operation(), tentative, appel.methode(), appel.chemin(),
                appel.corps() == null ? null : Json.ecrire(appel.corps()), appel.cle(), statut, delai, interrompue, issue, Timestamp.from(t),
                appel.evenement(), Identifiants.uuid(appel.evenementId()), appel.abonnement());
        Map<String, Object> cs = callService(appel.abonnement());
        if (issue.equals("succeeded") && cs.get("onSuccess") instanceof Map<?, ?> onSuccess) {
            String emit = (String) onSuccess.get("emit");
            Map<String, Object> champs = Workflows.objet(definitionEvenement(emit).get("payload"));
            emettreResultat(appel, emit, Reponses.chargeDeSucces(resultat.get("body"), champs, Workflows.objet(onSuccess.get("payload"))));
        }
        if (issue.equals("failed") && cs.get("onFailure") instanceof Map<?, ?> onFailure) {
            String emit = (String) onFailure.get("emit");
            Map<String, Object> charge = new LinkedHashMap<>();
            Workflows.objet(definitionEvenement(emit).get("payload")).keySet()
                    .forEach(nom -> charge.put(nom, appel.valeurs() == null ? null : appel.valeurs().get(nom)));
            emettreResultat(appel, emit, charge);
        }
        return true;
    }

    private static String messageDErreur(Map<String, Object> resultat, Integer statut, boolean delai, boolean interrompue) {
        if (interrompue) {
            return "bail expiré : la tentative n'a pas abouti";
        }
        if (delai) {
            return "délai dépassé";
        }
        if (resultat.get("jeton") != null) {
            String motif = resultat.get("message") instanceof String m ? m : "injoignable";
            return "point de jeton : " + ("injoignable".equals(resultat.get("jeton")) ? motif : "réponse " + resultat.get("jeton"));
        }
        if (Boolean.TRUE.equals(resultat.get("reseau"))) {
            return "erreur de réseau" + (resultat.get("message") == null ? "" : " : " + resultat.get("message"));
        }
        if (Boolean.TRUE.equals(resultat.get("tropGros"))) {
            return "corps de réponse de plus de 1 Mo";
        }
        if (Boolean.TRUE.equals(resultat.get("illisible"))) {
            return "corps de réponse illisible";
        }
        return "réponse " + statut;
    }

    private Map<String, Object> definitionEvenement(String ref) {
        Map<String, Object> ev = moteur.modele().evenements().get(ref);
        if (ev == null) {
            throw new IllegalStateException("événement inconnu : " + ref);
        }
        return ev;
    }

    private Map<String, Object> callService(String abonnement) {
        for (Map<String, Object> a : moteur.modele().abonnements()) {
            if (abonnement.equals(a.get("id"))) {
                return Workflows.objet(Workflows.objet(a.get("reaction")).get("callService"));
            }
        }
        return Map.of();
    }

    /** Événement de résultat : l'enregistrement d'origine si l'événement a une entité, profondeur de l'appel + 1. */
    private void emettreResultat(Appel appel, String ref, Map<String, Object> charge) {
        Map<String, Object> ev = definitionEvenement(ref);
        evenements.emettre(ref, charge, ev.get("entity") != null ? appel.enregistrement() : null, appel.profondeur() + 1);
    }

    // ---------------------------------------------------------------- production

    /** Délai d'une tentative du service, en millisecondes ({@code timeout}, 10 s par défaut). */
    static long delai(Map<String, Object> service) {
        Long ms = Temps.dureeEnMs(service.get("timeout"));
        return ms == null ? 10_000 : ms;
    }

    /**
     * Prend un appel dû (courte transaction, {@code FOR UPDATE SKIP LOCKED}) : il passe {@code en_cours},
     * tentative + 1, bail = maintenant + délai + 30 s. Rend {@code null} s'il n'y en a pas.
     */
    Appel prendre() {
        return moteur.transaction(() -> {
            while (true) {
                List<Appel> lus = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"etat\" IN ('a_envoyer', 'a_reprendre') AND \"prochaine\" <= now()"
                        + " ORDER BY \"prochaine\", \"rang\" LIMIT 1 FOR UPDATE SKIP LOCKED", (l, n) -> appel(l));
                if (lus.isEmpty()) {
                    return null;
                }
                Appel a = lus.get(0);
                if (echouerSiInconnu(a)) {
                    continue; // passé failed dans cette transaction : il n'est plus dû
                }
                long bail = delai(service(a.service())) + MARGE_DU_BAIL_MS;
                jdbc.update("UPDATE " + TABLE + " SET \"etat\" = 'en_cours', \"tentative\" = \"tentative\" + 1,"
                        + " \"bail\" = now() + (? * interval '1 millisecond') WHERE \"id\" = ?", bail, Identifiants.uuid(a.id()));
                return new Appel(a.id(), a.service(), a.operation(), a.methode(), a.chemin(), a.corps(), a.cle(), "en_cours", a.tentative() + 1,
                        a.profondeur(), a.evenement(), a.evenementId(), a.abonnement(), a.entite(), a.enregistrement(), a.valeurs());
            }
        });
    }

    /**
     * Conclut une tentative faite hors transaction : issue écrite par mise à jour conditionnelle. Rend
     * {@code false} si elle a été jetée (bail expiré et appel repris ailleurs).
     */
    boolean conclure(Appel prisEnCours, Map<String, Object> resultat, String categorie) {
        return moteur.transaction(() -> ecrireIssue(prisEnCours, prisEnCours.tentative(), resultat, categorie, false, true));
    }

    /**
     * Appels {@code en_cours} dont le bail a expiré (instance arrêtée, requête bloquée) : chacun compte comme une
     * tentative en échec transitoire ({@code interrupted}, statut {@code null}), puis reprise selon la table des
     * délais. Rend le nombre d'appels repris.
     */
    int reprendreLesBauxExpires() {
        List<String> expires = jdbc.queryForList("SELECT \"id\"::text FROM " + TABLE + " WHERE \"etat\" = 'en_cours' AND \"bail\" < now() ORDER BY \"rang\"",
                String.class);
        int repris = 0;
        for (String id : expires) {
            try {
                // Chacun dans sa transaction, relu sous verrou : un appel en échec n'empêche ni les autres ni la purge.
                Boolean un = moteur.transaction(() -> {
                    List<Appel> lus = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"id\" = ? AND \"etat\" = 'en_cours' AND \"bail\" < now()"
                            + " FOR UPDATE SKIP LOCKED", (l, n) -> appel(l), Identifiants.uuid(id));
                    if (lus.isEmpty()) {
                        return false; // conclu entre-temps, ou repris par une autre instance
                    }
                    Appel a = lus.get(0);
                    if (echouerSiInconnu(a)) {
                        return false;
                    }
                    Map<String, Object> resultat = new LinkedHashMap<>();
                    resultat.put("reseau", true);
                    return ecrireIssue(a, a.tentative(), resultat, "transitoire", true, true);
                });
                if (Boolean.TRUE.equals(un)) {
                    repris++;
                }
            } catch (RuntimeException e) {
                JOURNAL.warn("Appel {} au bail expiré : reprise interrompue{}, retentée au passage suivant", id,
                        ErreursTransitoires.est(e) ? " par une erreur transitoire de la base" : "", e);
            }
        }
        return repris;
    }

    /** Purge des appels réussis plus anciens que la durée de conservation, et de leurs tentatives. */
    int purger(long conservationMs) {
        return moteur.transaction(() -> {
            jdbc.update("DELETE FROM " + TENTATIVES + " WHERE \"appel\" IN (SELECT \"id\" FROM " + TABLE
                    + " WHERE \"etat\" = 'succeeded' AND \"termine_le\" < now() - (? * interval '1 millisecond'))", conservationMs);
            return jdbc.update("DELETE FROM " + TABLE + " WHERE \"etat\" = 'succeeded' AND \"termine_le\" < now() - (? * interval '1 millisecond')",
                    conservationMs);
        });
    }

    Map<String, Object> definitionDuService(String ref) {
        return service(ref);
    }

    Map<String, Object> definitionDeLOperation(String service, String operation) {
        return operation(service(service), operation);
    }

    // ---------------------------------------------------------------- journal (mode essai)

    /** Tentatives, une entrée par tentative, dans l'ordre (GET /api/essai/appels). */
    List<Map<String, Object>> journal() {
        return jdbc.query("SELECT \"id\", \"appel\", \"service\", \"operation\", \"tentative\", \"methode\", \"chemin\", \"corps\", \"cle\", \"statut\","
                + " \"delai_depasse\", \"interrompue\", \"issue\", \"survenue_le\", \"evenement\", \"evenement_id\", \"abonnement\" FROM " + TENTATIVES
                + " ORDER BY \"rang\"", (l, n) -> {
                    Map<String, Object> t = new LinkedHashMap<>();
                    t.put("id", l.getString("id"));
                    t.put("call", l.getString("appel"));
                    t.put("service", l.getString("service"));
                    t.put("operation", l.getString("operation"));
                    t.put("attempt", l.getInt("tentative"));
                    t.put("method", l.getString("methode"));
                    t.put("path", l.getString("chemin"));
                    String corps = l.getString("corps");
                    t.put("body", corps == null ? null : Json.lire(corps));
                    t.put("key", l.getString("cle"));
                    Object statut = l.getObject("statut");
                    t.put("status", statut == null ? null : ((Number) statut).intValue());
                    t.put("timeout", l.getBoolean("delai_depasse"));
                    t.put("interrupted", l.getBoolean("interrompue"));
                    t.put("outcome", l.getString("issue"));
                    t.put("at", Temps.iso(l.getObject("survenue_le", OffsetDateTime.class).toInstant()));
                    t.put("event", l.getString("evenement"));
                    t.put("eventId", l.getString("evenement_id"));
                    t.put("subscription", l.getString("abonnement"));
                    return t;
                });
    }
}
