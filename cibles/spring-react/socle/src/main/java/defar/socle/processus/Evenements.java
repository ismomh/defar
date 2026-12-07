package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Json;
import defar.socle.modele.ApiDeclaree;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.moteur.Cles;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;
import defar.socle.moteur.Vue;

/**
 * Événements et abonnements (portage de {@code src/execution/evenements.js}). Un événement est d'abord
 * consigné dans {@code defar_evenement}, dans la transaction de l'action qui l'émet ; il est livré aux
 * abonnés une fois l'action enregistrée, dans la même requête. Chaque événement est livré dans sa propre
 * transaction, et chaque réaction derrière un point de reprise : une réaction qui échoue est annulée
 * seule et son échec est consigné dans {@code defar_echec}. Un événement resté en attente (arrêt du
 * serveur pendant la livraison) est repris par {@link ReprisePeriodique}.
 */
final class Evenements {

    private static final Logger JOURNAL = LoggerFactory.getLogger(Evenements.class);
    /** Au-delà, des réactions se répondent sans fin. */
    static final int MAX_EVENEMENTS_EN_CHAINE = 500;

    private static final String TABLE = citer(Nommage.TABLE_EVENEMENTS);
    private static final String COLONNES = "\"id\", \"evenement\", \"version\", \"entite\", \"enregistrement\", \"charge\", \"emis_le\"";
    private static final String TABLE_ECHECS = citer(Nommage.TABLE_ECHECS);

    /** Événement consigné. */
    record Evenement(String id, String nom, int version, String entite, String enregistrement, Map<String, Object> charge, String emisLe) {

        Map<String, Object> enJson() {
            Map<String, Object> json = new LinkedHashMap<>();
            json.put("id", id);
            json.put("event", nom);
            json.put("version", version);
            json.put("entity", entite);
            json.put("record", enregistrement);
            json.put("payload", charge);
            json.put("at", emisLe);
            return json;
        }
    }

    /** Abonnement typé : sa condition gardée en {@link Expression}. */
    private record Abonnement(String id, Expression quand, Map<String, Object> reaction) {
    }

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final Notifications notifications;
    /** Événements émis par le cycle de vie d'une entité : entité → (référence, définition). */
    private final Map<String, List<Map.Entry<String, Map<String, Object>>>> cycle = new LinkedHashMap<>();
    private final Map<String, List<Abonnement>> abonnes = new LinkedHashMap<>();
    /** Une livraison est-elle en cours sur ce fil ? Une réaction qui émet à son tour ne relance pas de livraison : celle en cours prendra ses événements. */
    private final ThreadLocal<Boolean> livraisonEnCours = ThreadLocal.withInitial(() -> false);

    Evenements(Moteur moteur, Notifications notifications) {
        this.moteur = moteur;
        this.jdbc = moteur.magasin().jdbc();
        this.notifications = notifications;
        moteur.modele().evenements().forEach((ref, ev) -> {
            if (ev.get("lifecycle") instanceof Map<?, ?> && ev.get("entity") instanceof String entite) {
                cycle.computeIfAbsent(entite, e -> new ArrayList<>()).add(Map.entry(ref, ev));
            }
        });
        for (Map<String, Object> a : moteur.modele().abonnements()) {
            abonnes.computeIfAbsent((String) a.get("event"), e -> new ArrayList<>())
                    .add(new Abonnement((String) a.get("id"), Workflows.expression(a, "when"), Workflows.objet(a.get("reaction"))));
        }
    }

    // ---------------------------------------------------------------- émission

    /** Valeur portée par une charge utile : un enregistrement y figure par sa clé métier (à défaut, son identifiant). */
    private Object valeurDeCharge(Object v) {
        if (v instanceof List<?> liste) {
            return liste.stream().map(this::valeurDeCharge).toList();
        }
        if (!(v instanceof Map<?, ?> objet)) {
            return v;
        }
        String cle = v instanceof Vue vue ? moteur.modele().entite(vue.entite()).cle() : null;
        Object valeur = cle == null ? null : objet.get(cle);
        return valeur != null ? valeur : objet.get(Magasin.ID);
    }

    /** Charge utile d'un événement alimentée depuis un enregistrement (champs « from »). */
    private Map<String, Object> chargeDepuis(Map<String, Object> ev, Vue vue) {
        Map<String, Object> charge = new LinkedHashMap<>();
        Workflows.objet(ev.get("payload")).forEach((nom, champ) -> {
            Object depuis = Workflows.objet(champ).get("from");
            charge.put(nom, depuis instanceof String chemin ? valeurDeCharge(Notifications.auChemin(vue, chemin)) : null);
        });
        return charge;
    }

    /** Consigne un événement dans la transaction en cours ; il sera livré par {@link #livrer()}. Rend son identifiant. */
    String emettre(String ref, Map<String, Object> charge, String enregistrement) {
        Map<String, Object> ev = moteur.modele().evenements().get(ref);
        if (ev == null) {
            throw new IllegalStateException("événement inconnu : " + ref);
        }
        String id = Identifiants.nouveau();
        jdbc.update("INSERT INTO " + TABLE + " (" + COLONNES + ") VALUES (?, ?, ?, ?, ?, CAST(? AS json), ?)", Identifiants.uuid(id), ref,
                ev.get("version") instanceof Number version ? version.intValue() : 1, ev.get("entity"), enregistrement, Json.ecrire(charge),
                moteur.maintenant().atOffset(ZoneOffset.UTC));
        return id;
    }

    /** Émet un événement du module à propos d'un enregistrement (action {@code emit} d'une transition). */
    void emettreDepuis(String refEvenement, Entite entite, Map<String, Object> enr) {
        Map<String, Object> ev = moteur.modele().evenements().get(refEvenement);
        if (ev == null) {
            throw new IllegalStateException("événement inconnu : " + refEvenement);
        }
        emettre(refEvenement, chargeDepuis(ev, moteur.vue(entite, enr, Session.SYSTEME)), (String) enr.get(Magasin.ID));
    }

    /** Événements émis par le cycle de vie d'une entité ({@code lifecycle}) : {@code created}, {@code updated}, {@code deleted}. */
    void cycleDeVie(String ref, String quoi, Map<String, Object> avant, Map<String, Object> apres) {
        for (Map.Entry<String, Map<String, Object>> entree : cycle.getOrDefault(ref, List.of())) {
            Map<String, Object> lifecycle = Workflows.objet(entree.getValue().get("lifecycle"));
            if (!quoi.equals(lifecycle.get("on"))) {
                continue;
            }
            if (quoi.equals("updated") && lifecycle.get("fields") instanceof List<?> champs
                    && champs.stream().noneMatch(f -> !Json.ecrire(valeur(avant, f)).equals(Json.ecrire(valeur(apres, f))))) {
                continue;
            }
            Map<String, Object> enr = apres != null ? apres : avant;
            Entite entite = moteur.modele().entite(ref);
            emettre(entree.getKey(), chargeDepuis(entree.getValue(), moteur.vue(entite, enr, Session.SYSTEME)), (String) enr.get(Magasin.ID));
        }
    }

    private static Object valeur(Map<String, Object> enr, Object champ) {
        return enr == null ? null : enr.get(String.valueOf(champ));
    }

    // ---------------------------------------------------------------- livraison

    /**
     * Livre les événements en attente à leurs abonnés, jusqu'à ce qu'il n'en reste plus (une réaction peut
     * en émettre d'autres). Sans effet si une livraison est déjà en cours sur ce fil : elle les prendra.
     * Un seul livreur à la fois, toutes instances confondues (verrou consultatif de transaction) : celui qui
     * attend reprend au premier événement non livré.
     */
    void livrer() {
        if (livraisonEnCours.get()) {
            return;
        }
        livraisonEnCours.set(true);
        try {
            int livres = 0;
            while (true) {
                boolean auDela = livres >= MAX_EVENEMENTS_EN_CHAINE;
                if (!moteur.transaction(() -> livrerLeSuivant(auDela))) {
                    return;
                }
                livres++;
            }
        } finally {
            livraisonEnCours.set(false);
        }
    }

    /**
     * Livre le plus ancien événement en attente ; rend {@code false} s'il n'y en a plus.
     *
     * @param auDela la limite d'événements en chaîne est atteinte : un événement de plus est une erreur
     */
    private boolean livrerLeSuivant(boolean auDela) {
        // Un seul livreur à la fois (docs/execution.md, « Événements ») : sans ce verrou, un second livreur (appel
        // simultané, autre instance, reprise) sauterait l'événement en cours de livraison (SKIP LOCKED) et livrerait
        // le suivant avant lui. Verrou de transaction, propre au schéma de l'application, même clé que dotnet-react.
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext('defar_evenement'), hashtext(current_schema()))", ligne -> null);
        List<Evenement> suivant = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE NOT \"livre\" ORDER BY \"rang\" LIMIT 1 FOR UPDATE SKIP LOCKED",
                (ligne, n) -> evenement(ligne));
        if (suivant.isEmpty()) {
            return false;
        }
        if (auDela) {
            throw new IllegalStateException("plus de " + MAX_EVENEMENTS_EN_CHAINE + " événements en chaîne : des réactions se répondent sans fin");
        }
        Evenement ev = suivant.get(0);
        jdbc.update("UPDATE " + TABLE + " SET \"livre\" = true WHERE \"id\" = ?", Identifiants.uuid(ev.id()));
        for (Abonnement abonnement : abonnes.getOrDefault(ev.nom(), List.of())) {
            reagir(abonnement, ev);
        }
        return true;
    }

    /** Exécute la réaction d'un abonnement ; un échec annule cette réaction seule et est consigné. */
    private void reagir(Abonnement abonnement, Evenement ev) {
        try {
            moteur.magasin().pointDeReprise(() -> {
                if (abonnement.quand() == null || Valeurs.estVrai(moteur.evaluer(abonnement.quand(), ev.charge(), Session.SYSTEME, null))) {
                    executer(abonnement.reaction(), ev);
                }
                return null;
            });
        } catch (RuntimeException e) {
            Probleme probleme = e instanceof Probleme p ? p : null;
            if (probleme == null) {
                JOURNAL.warn("Réaction de l'abonnement {} à l'événement {} en échec", abonnement.id(), ev.id(), e);
            }
            jdbc.update("INSERT INTO " + TABLE_ECHECS + " (\"id\", \"abonnement\", \"evenement\", \"evenement_id\", \"survenu_le\", \"code\", \"message\", \"erreurs\")"
                    + " VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS json))", Identifiants.uuid(Identifiants.nouveau()), abonnement.id(), ev.nom(),
                    Identifiants.uuid(ev.id()), moteur.maintenant().atOffset(ZoneOffset.UTC), probleme != null ? probleme.code() : "internal",
                    e.getMessage(), Json.ecrire(probleme != null ? probleme.erreurs() : List.of()));
        }
    }

    private void executer(Map<String, Object> r, Evenement ev) {
        if (r.get("notify") instanceof Map<?, ?> notify) {
            for (String login : notifications.destinataires(notify.get("to"), ev.charge(), Session.SYSTEME)) {
                notifications.notifier(login, (String) notify.get("template"), ev.charge(), ev.entite(), ev.enregistrement(), Map.of());
            }
        } else if (r.get("create") instanceof Map<?, ?> create) {
            Entite entite = moteur.entite((String) create.get("entity"));
            Map<String, Object> valeurs = new LinkedHashMap<>();
            Workflows.objet(create.get("set")).forEach((nom, expr) -> valeurs.put(nom, moteur.evaluer(Expression.de(expr), ev.charge(), Session.SYSTEME, null)));
            moteur.ecriture().creerParLeSysteme(entite, designerLesLiens(entite, valeurs));
        } else if (r.get("callApi") instanceof String refApi) {
            appelerApi(refApi, ev);
        } else {
            Map<String, Object> evenement = new LinkedHashMap<>();
            evenement.put("name", ev.nom());
            evenement.put("version", ev.version());
            evenement.put("at", ev.emisLe());
            evenement.put("record", ev.enregistrement());
            moteur.reagir((String) r.get("element"), ev.charge(), evenement);
        }
    }

    /**
     * Valeurs tirées d'une charge utile, pour créer ou modifier un enregistrement : un enregistrement lié y
     * est désigné par sa clé métier, à défaut par son identifiant ; il redevient ici un identifiant. Une
     * valeur qui ne désigne rien est laissée telle quelle : la validation la refusera.
     */
    private Map<String, Object> designerLesLiens(Entite e, Map<String, Object> valeurs) {
        Map<String, Object> designees = new LinkedHashMap<>();
        valeurs.forEach((nom, v) -> {
            Membre m = e.membre(nom);
            if (m == null || !m.estRelation() || m.composition()) {
                designees.put(nom, v);
            } else {
                designees.put(nom, v instanceof List<?> liste ? liste.stream().map(x -> designer(m, x)).toList() : designer(m, v));
            }
        });
        return designees;
    }

    private Object designer(Membre m, Object v) {
        if (v == null || v instanceof Map) {
            return v;
        }
        Entite cible = moteur.modele().entite(m.cible());
        Map<String, Object> existe = v instanceof String ? moteur.magasin().lire(cible, v) : null;
        if (existe != null && !Boolean.TRUE.equals(existe.get(Magasin.SUPPRIME))) {
            return v;
        }
        if (cible.cle() == null) {
            return v;
        }
        Requete requete = new Requete(moteur.modele(), cible);
        Map<String, Object> parCle = moteur.magasin().premier(requete.si(moteur.magasin().vaut(requete, cible.membre(cible.cle()), Cles.pourRequete(cible, v))));
        return parCle != null ? parCle.get(Magasin.ID) : v;
    }

    /** Réaction {@code callApi} : appelle une API déclarée par le module, avec la charge utile en entrée. */
    private void appelerApi(String refApi, Evenement ev) {
        ApiDeclaree api = ApiDeclaree.trouver(moteur.modele(), refApi);
        if (api == null) {
            throw new IllegalStateException("API inconnue : " + refApi);
        }
        String operation = api.operation();
        Entite entite = api.definition().get("entity") instanceof String ref ? moteur.entite(ref) : null;
        Map<String, Object> entree = new LinkedHashMap<>(ev.charge());
        if (api.champs() != null) {
            entree.keySet().retainAll(api.champs());
        }
        if (operation.equals("custom")) {
            moteur.executerApi(api.element(), ev.charge(), Session.SYSTEME);
        } else if (operation.equals("create")) {
            moteur.ecriture().creerParLeSysteme(entite, designerLesLiens(entite, entree));
        } else if (operation.equals("transition") && ev.enregistrement() != null) {
            moteur.processus().declencher(Session.SYSTEME, entite.ref(), ev.enregistrement(), (String) api.definition().get("transition"), Map.of("values", Map.of()));
        } else if (operation.equals("update") && ev.enregistrement() != null) {
            moteur.ecriture().modifierParLeSysteme(entite, ev.enregistrement(), designerLesLiens(entite, entree));
        } else {
            throw new IllegalStateException("l'API « " + refApi + " » (" + operation + ") ne peut pas être appelée en réaction à un événement");
        }
    }

    // ---------------------------------------------------------------- journaux (mode essai)

    List<Map<String, Object>> journal() {
        return jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " ORDER BY \"rang\"", (ligne, n) -> evenement(ligne).enJson());
    }

    List<Map<String, Object>> echecs() {
        return jdbc.query("SELECT \"id\", \"abonnement\", \"evenement\", \"evenement_id\", \"survenu_le\", \"code\", \"message\", \"erreurs\" FROM "
                + TABLE_ECHECS + " ORDER BY \"rang\"", (ligne, n) -> {
                    Map<String, Object> echec = new LinkedHashMap<>();
                    echec.put("id", ligne.getString("id"));
                    echec.put("subscription", ligne.getString("abonnement"));
                    echec.put("event", ligne.getString("evenement"));
                    echec.put("eventId", ligne.getString("evenement_id"));
                    echec.put("at", Temps.iso(ligne.getObject("survenu_le", OffsetDateTime.class).toInstant()));
                    echec.put("code", ligne.getString("code"));
                    echec.put("message", ligne.getString("message"));
                    echec.put("errors", Json.lire(ligne.getString("erreurs")));
                    return echec;
                });
    }

    @SuppressWarnings("unchecked")
    private static Evenement evenement(ResultSet ligne) throws SQLException {
        return new Evenement(ligne.getString("id"), ligne.getString("evenement"), ligne.getInt("version"), ligne.getString("entite"),
                ligne.getString("enregistrement"), (Map<String, Object>) Objects.requireNonNullElse(Json.lire(ligne.getString("charge")), Map.of()),
                Temps.iso(ligne.getObject("emis_le", OffsetDateTime.class).toInstant()));
    }
}
