package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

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
 *
 * <p>Chaque événement porte une <b>profondeur</b> (docs/execution.md, « Événements ») : 0 pour une action,
 * un minuteur ou un tiers ; celle de l'événement livré + 1 pour ce qu'émet une réaction. Au-delà de
 * {@link #PROFONDEUR_MAX}, l'événement n'est pas livré ({@code chaine-trop-longue}). En production, la
 * livraison qui suit une requête est <b>bornée</b> : les événements émis par la requête, leurs descendants,
 * et avant chacun les événements en attente plus anciens du même enregistrement ; le reste est livré par la
 * reprise périodique. À l'essai, tout est livré avant la réponse, puis les tentatives d'appel dues.
 */
final class Evenements {

    private static final Logger JOURNAL = LoggerFactory.getLogger(Evenements.class);
    /** Profondeur au-delà de laquelle un événement n'est pas livré (des réactions se répondent sans fin). */
    static final int PROFONDEUR_MAX = 32;
    /** Tentatives d'appel au plus par requête, à l'essai ; la suivante fait répondre 500. */
    static final int MAX_TENTATIVES_PAR_REQUETE = 500;

    private static final String TABLE = citer(Nommage.TABLE_EVENEMENTS);
    private static final String COLONNES = "\"id\", \"evenement\", \"version\", \"entite\", \"enregistrement\", \"charge\", \"emis_le\", \"profondeur\"";
    private static final String TABLE_ECHECS = citer(Nommage.TABLE_ECHECS);

    /** Événement consigné. */
    record Evenement(String id, String nom, int version, String entite, String enregistrement, Map<String, Object> charge, String emisLe,
            int profondeur) {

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
    private record Abonnement(String id, Expression quand, Map<String, Object> reaction, boolean bloquant) {
    }

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final Notifications notifications;
    /** Événements émis par le cycle de vie d'une entité : entité → (référence, définition). */
    private final Map<String, List<Map.Entry<String, Map<String, Object>>>> cycle = new LinkedHashMap<>();
    private final Map<String, List<Abonnement>> abonnes = new LinkedHashMap<>();
    /** Une livraison est-elle en cours sur ce fil ? Une réaction qui émet à son tour ne relance pas de livraison : celle en cours prendra ses événements. */
    private final ThreadLocal<Boolean> livraisonEnCours = ThreadLocal.withInitial(() -> false);
    /** Profondeur de ce qu'émet le fil : celle de l'événement livré + 1 pendant une réaction, 0 sinon. */
    private final ThreadLocal<Integer> profondeur = ThreadLocal.withInitial(() -> 0);
    /** Événements émis sur ce fil depuis la dernière livraison : ceux que livre une livraison bornée. */
    private final ThreadLocal<List<String>> emis = ThreadLocal.withInitial(ArrayList::new);
    private MoteurDeWorkflow workflow;
    private Appels appels;
    private Actions actions;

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
                    .add(new Abonnement((String) a.get("id"), Workflows.expression(a, "when"), Workflows.objet(a.get("reaction")),
                            Boolean.TRUE.equals(a.get("blocking"))));
        }
    }

    /** Branche le moteur de workflow (réaction {@code transition}), la file des appels (réaction {@code callService}) et les actions métier ({@code run}). */
    void brancher(MoteurDeWorkflow workflow, Appels appels, Actions actions) {
        this.workflow = workflow;
        this.appels = appels;
        this.actions = actions;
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

    /**
     * Consigne un événement dans la transaction en cours, à la profondeur du fil ; il sera livré par
     * {@link #livrer()}. Rend son identifiant.
     */
    String emettre(String ref, Map<String, Object> charge, String enregistrement) {
        return emettre(ref, charge, enregistrement, profondeur.get());
    }

    /** Consigne un événement à une profondeur donnée (minuteur : 0 ; résultat d'un appel : celle de l'appel + 1). */
    String emettre(String ref, Map<String, Object> charge, String enregistrement, int profondeurDeLEvenement) {
        return emettre(ref, charge, enregistrement, profondeurDeLEvenement, null);
    }

    /**
     * Les abonnés en tout ou rien ({@code blocking}) réagissent ici même, dans la transaction de l'émetteur : leur échec est
     * le sien. {@code personne} : qui a fait le geste, ou {@code null}.
     */
    private String emettre(String ref, Map<String, Object> charge, String enregistrement, int profondeurDeLEvenement, Session personne) {
        Map<String, Object> ev = moteur.modele().evenements().get(ref);
        if (ev == null) {
            throw new IllegalStateException("événement inconnu : " + ref);
        }
        String id = Identifiants.nouveau();
        jdbc.update("INSERT INTO " + TABLE + " (" + COLONNES + ") VALUES (?, ?, ?, ?, ?, CAST(? AS json), ?, ?)", Identifiants.uuid(id), ref,
                ev.get("version") instanceof Number version ? version.intValue() : 1, ev.get("entity"), enregistrement, Json.ecrire(charge),
                moteur.maintenant().atOffset(ZoneOffset.UTC), profondeurDeLEvenement);
        emis.get().add(id);
        for (Abonnement a : abonnes.getOrDefault(ref, List.of())) {
            if (a.bloquant() && (a.quand() == null || Valeurs.estVrai(moteur.evaluer(a.quand(), charge, Session.SYSTEME, null)))) {
                actions.lancer((String) a.reaction().get("run"), (String) ev.get("entity"), enregistrement, personne);
            }
        }
        return id;
    }

    /** Émet un événement du module à propos d'un enregistrement (action {@code emit} d'une transition). */
    void emettreDepuis(String refEvenement, Entite entite, Map<String, Object> enr, Session personne) {
        emettreDepuis(refEvenement, entite, enr, profondeur.get(), personne);
    }

    /** Émet un événement à propos d'un enregistrement, à une profondeur donnée (minuteur {@code forEach} : 0). */
    void emettreDepuis(String refEvenement, Entite entite, Map<String, Object> enr, int profondeurDeLEvenement) {
        emettreDepuis(refEvenement, entite, enr, profondeurDeLEvenement, null);
    }

    private void emettreDepuis(String refEvenement, Entite entite, Map<String, Object> enr, int profondeurDeLEvenement, Session personne) {
        Map<String, Object> ev = moteur.modele().evenements().get(refEvenement);
        if (ev == null) {
            throw new IllegalStateException("événement inconnu : " + refEvenement);
        }
        emettre(refEvenement, chargeDepuis(ev, moteur.vue(entite, enr, Session.SYSTEME)), (String) enr.get(Magasin.ID), profondeurDeLEvenement,
                personne);
    }

    /** Charge utile d'un événement sans enregistrement : chaque champ déclaré à {@code null}. */
    Map<String, Object> chargeVide(String ref) {
        Map<String, Object> charge = new LinkedHashMap<>();
        Map<String, Object> ev = moteur.modele().evenements().get(ref);
        if (ev == null) {
            throw new IllegalStateException("événement inconnu : " + ref);
        }
        Workflows.objet(ev.get("payload")).keySet().forEach(nom -> charge.put(nom, null));
        return charge;
    }

    /** Événements émis par le cycle de vie d'une entité ({@code lifecycle}) : {@code created}, {@code updated}, {@code deleted}. */
    void cycleDeVie(String ref, String quoi, Map<String, Object> avant, Map<String, Object> apres, Session personne) {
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
            emettre(entree.getKey(), chargeDepuis(entree.getValue(), moteur.vue(entite, enr, Session.SYSTEME)), (String) enr.get(Magasin.ID),
                    profondeur.get(), personne);
        }
    }

    private static Object valeur(Map<String, Object> enr, Object champ) {
        return enr == null ? null : enr.get(String.valueOf(champ));
    }

    // ---------------------------------------------------------------- livraison

    /**
     * Livraison qui suit une action (écriture, transition, API, événement de tiers). À l'essai : tous les
     * événements en attente, puis, tant que des tentatives d'appel sont dues, les tentatives contre le
     * simulateur (chacune relue sous verrou : une requête simultanée ne refait pas une tentative déjà prise) et
     * une nouvelle livraison (au plus {@link #MAX_TENTATIVES_PAR_REQUETE} tentatives : au-delà,
     * erreur, les appels restant dans la file). En production : livraison bornée aux événements émis sur ce
     * fil et à leurs descendants ; une erreur transitoire de la base fait reprendre la livraison une fois, et
     * aucune erreur n'en remonte (l'action est acquise, la reprise périodique reprendra l'événement). Sans
     * effet si une livraison est déjà en cours sur ce fil : elle prendra ces événements.
     */
    void livrer() {
        if (livraisonEnCours.get()) {
            return;
        }
        livraisonEnCours.set(true);
        try {
            if (moteur.modeEssai()) {
                emis.remove();
                int tentatives = 0;
                while (true) {
                    livrerToutSansGarde();
                    List<Appels.Appel> dus = appels.dus();
                    boolean tente = false;
                    for (Appels.Appel appel : dus) {
                        if (tentatives >= MAX_TENTATIVES_PAR_REQUETE) {
                            throw new IllegalStateException("plus de " + MAX_TENTATIVES_PAR_REQUETE
                                    + " tentatives d'appel en une requête : les appels restent dans la file");
                        }
                        if (appels.tenterALEssai(appel)) {
                            tentatives++;
                            tente = true;
                        }
                    }
                    if (!tente) {
                        break; // rien de dû, ou tout est tenté par une requête simultanée
                    }
                }
                return;
            }
            Set<String> cibles = new LinkedHashSet<>(emis.get());
            emis.remove();
            for (int essai = 1;; essai++) {
                try {
                    livrerBorne(cibles);
                    break;
                } catch (RuntimeException e) {
                    emis.remove(); // émis par la transaction annulée : ils n'existent pas
                    boolean transitoire = ErreursTransitoires.est(e);
                    if (transitoire && essai == 1) {
                        JOURNAL.info("Livraison interrompue par une erreur transitoire de la base : reprise", e);
                        continue;
                    }
                    JOURNAL.warn("Livraison interrompue{} : les événements restent à livrer (reprise périodique)",
                            transitoire ? " par une erreur transitoire de la base" : "", e);
                    break;
                }
            }
        } finally {
            livraisonEnCours.set(false);
            emis.remove();
        }
        if (appels != null) {
            appels.reveiller();
        }
    }

    /**
     * Livre tous les événements en attente, dans l'ordre d'émission (reprise périodique ; passage des minuteurs
     * et échéances à l'essai). Sans effet si une livraison est déjà en cours sur ce fil.
     */
    void livrerTout() {
        if (moteur.modeEssai()) {
            livrer();
            return;
        }
        if (livraisonEnCours.get()) {
            return;
        }
        livraisonEnCours.set(true);
        try {
            livrerToutSansGarde();
        } finally {
            livraisonEnCours.set(false);
            emis.remove();
        }
        if (appels != null) {
            appels.reveiller();
        }
    }

    private void livrerToutSansGarde() {
        while (moteur.magasin().transactionRejouee(this::livrerLeSuivant)) {
            emis.remove();
        }
    }

    /**
     * Livraison bornée (production) : les événements émis sur ce fil, leurs descendants (émis sur ce fil par
     * les réactions), et avant chacun les événements en attente plus anciens du même enregistrement.
     */
    private void livrerBorne(Set<String> cibles) {
        while (!cibles.isEmpty()) {
            String livre = moteur.magasin().transaction(() -> livrerUneCible(cibles));
            if (livre == null) {
                return;
            }
            cibles.remove(livre);
            cibles.addAll(emis.get());
            emis.remove();
        }
    }

    /** Livre la plus ancienne cible en attente (ou, avant elle, un événement plus ancien du même enregistrement) ; rend son identifiant. */
    private String livrerUneCible(Set<String> cibles) {
        verrouDeLivraison();
        List<Object> ids = cibles.stream().<Object>map(Identifiants::uuid).toList();
        List<Evenement> trouves = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE NOT \"livre\" AND \"id\" IN ("
                + String.join(", ", Collections.nCopies(ids.size(), "?")) + ") ORDER BY \"rang\" LIMIT 1 FOR UPDATE SKIP LOCKED",
                (ligne, n) -> evenement(ligne), ids.toArray());
        if (trouves.isEmpty()) {
            return null;
        }
        Evenement ev = trouves.get(0);
        if (ev.entite() != null && ev.enregistrement() != null) {
            List<Evenement> anterieurs = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE NOT \"livre\" AND \"entite\" = ? AND \"enregistrement\" = ?"
                    + " AND \"rang\" < (SELECT \"rang\" FROM " + TABLE + " WHERE \"id\" = ?) ORDER BY \"rang\" LIMIT 1 FOR UPDATE SKIP LOCKED",
                    (ligne, n) -> evenement(ligne), ev.entite(), ev.enregistrement(), Identifiants.uuid(ev.id()));
            if (!anterieurs.isEmpty()) {
                livrerCelui(anterieurs.get(0));
                return anterieurs.get(0).id();
            }
        }
        livrerCelui(ev);
        return ev.id();
    }

    /**
     * Un seul livreur à la fois (docs/execution.md, « Événements ») : sans ce verrou, un second livreur (appel
     * simultané, autre instance, reprise) sauterait l'événement en cours de livraison (SKIP LOCKED) et livrerait
     * le suivant avant lui. Verrou de transaction, propre au schéma de l'application, même clé que dotnet-react.
     */
    private void verrouDeLivraison() {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext('defar_evenement'), hashtext(current_schema()))", ligne -> null);
    }

    /** Livre le plus ancien événement en attente ; rend {@code false} s'il n'y en a plus. */
    private boolean livrerLeSuivant() {
        verrouDeLivraison();
        List<Evenement> suivant = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE NOT \"livre\" ORDER BY \"rang\" LIMIT 1 FOR UPDATE SKIP LOCKED",
                (ligne, n) -> evenement(ligne));
        if (suivant.isEmpty()) {
            return false;
        }
        livrerCelui(suivant.get(0));
        return true;
    }

    /** Livre un événement tenu par la transaction : marqué livré, puis chaque réaction, ou l'échec chaine-trop-longue. */
    private void livrerCelui(Evenement ev) {
        jdbc.update("UPDATE " + TABLE + " SET \"livre\" = true WHERE \"id\" = ?", Identifiants.uuid(ev.id()));
        if (ev.profondeur() > PROFONDEUR_MAX) {
            consignerEchec(null, null, ev.nom(), ev.id(), "chaine-trop-longue", "l'événement " + ev.nom() + " n'est pas livré : plus de "
                    + PROFONDEUR_MAX + " réactions en chaîne (des réactions se répondent sans fin ?)", List.of());
            return;
        }
        for (Abonnement abonnement : abonnes.getOrDefault(ev.nom(), List.of())) {
            if (!abonnement.bloquant()) {
                reagir(abonnement, ev);
            }
        }
    }

    /**
     * Rejoue les réactions en échec dont l'exploitant a demandé le rejeu ({@code exploitation/rejouer.sh}), dans l'ordre de
     * leurs échecs : l'échec avait annulé tout ce que la réaction avait écrit, elle recommence donc entière, sur les
     * données d'aujourd'hui et la charge de l'événement. Réussie, l'échec est daté de son rejeu ; en échec, la demande est
     * levée et l'échec dit la raison du jour.
     */
    void rejouerLesEchecs() {
        while (moteur.magasin().transactionRejouee(this::rejouerLeSuivant)) {
            emis.remove(); // livrés par la reprise qui suit
        }
    }

    private boolean rejouerLeSuivant() {
        verrouDeLivraison();
        List<Map.Entry<UUID, UUID>> demandes = jdbc.query("SELECT \"id\", \"evenement_id\" FROM " + TABLE_ECHECS + " WHERE \"rejeu_demande_le\" IS NOT NULL"
                + " AND \"rejoue_le\" IS NULL AND \"abonnement\" IS NOT NULL AND \"evenement_id\" IS NOT NULL ORDER BY \"rang\" LIMIT 1 FOR UPDATE SKIP LOCKED",
                (ligne, n) -> Map.entry(ligne.getObject(1, UUID.class), ligne.getObject(2, UUID.class)));
        if (demandes.isEmpty()) {
            return false;
        }
        UUID echec = demandes.get(0).getKey();
        String id = jdbc.queryForObject("SELECT \"abonnement\" FROM " + TABLE_ECHECS + " WHERE \"id\" = ?", String.class, echec);
        List<Evenement> evs = jdbc.query("SELECT " + COLONNES + " FROM " + TABLE + " WHERE \"id\" = ?", (ligne, n) -> evenement(ligne), demandes.get(0).getValue());
        Abonnement abonnement = evs.isEmpty() ? null : abonnes.getOrDefault(evs.get(0).nom(), List.of()).stream()
                .filter(a -> a.id().equals(id) && !a.bloquant()).findFirst().orElse(null);
        RuntimeException erreur = abonnement == null ? new Probleme(409, "reaction-disparue", "cette réaction n'existe plus dans la version en service")
                : tenter(abonnement, evs.get(0));
        if (erreur == null) {
            jdbc.update("UPDATE " + TABLE_ECHECS + " SET \"rejoue_le\" = ? WHERE \"id\" = ?", moteur.maintenant().atOffset(ZoneOffset.UTC), echec);
            JOURNAL.info("Réaction de l'abonnement {} à l'événement {} rejouée", id, demandes.get(0).getValue());
        } else {
            Probleme probleme = erreur instanceof Probleme p ? p : null;
            jdbc.update("UPDATE " + TABLE_ECHECS + " SET \"rejeu_demande_le\" = NULL, \"survenu_le\" = ?, \"code\" = ?, \"message\" = ?, \"erreurs\" = CAST(? AS json)"
                    + " WHERE \"id\" = ?", moteur.maintenant().atOffset(ZoneOffset.UTC), probleme != null ? probleme.code() : "internal", erreur.getMessage(),
                    Json.ecrire(probleme != null ? probleme.erreurs() : List.of()), echec);
        }
        return true;
    }

    /** Consigne un échec (réaction, minuteur, chaîne trop longue) dans la transaction en cours. */
    void consignerEchec(String minuteur, String abonnement, String evenement, String evenementId, String code, String message,
            List<Map<String, Object>> erreurs) {
        jdbc.update("INSERT INTO " + TABLE_ECHECS + " (\"id\", \"minuteur\", \"abonnement\", \"evenement\", \"evenement_id\", \"survenu_le\", \"code\","
                + " \"message\", \"erreurs\") VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS json))", Identifiants.uuid(Identifiants.nouveau()), minuteur,
                abonnement, evenement, evenementId == null ? null : Identifiants.uuid(evenementId), moteur.maintenant().atOffset(ZoneOffset.UTC), code,
                message, Json.ecrire(erreurs == null ? List.of() : erreurs));
    }

    /** Exécute la réaction d'un abonnement ; un échec annule cette réaction seule et est consigné. */
    private void reagir(Abonnement abonnement, Evenement ev) {
        RuntimeException e = tenter(abonnement, ev);
        if (e != null) {
            Probleme probleme = e instanceof Probleme p ? p : null;
            consignerEchec(null, abonnement.id(), ev.nom(), ev.id(), probleme != null ? probleme.code() : "internal", e.getMessage(),
                    probleme != null ? probleme.erreurs() : List.of());
        }
    }

    /** Exécute une réaction derrière un point de reprise ; rend l'erreur qui l'a annulée, ou {@code null}. */
    private RuntimeException tenter(Abonnement abonnement, Evenement ev) {
        int avant = profondeur.get();
        profondeur.set(ev.profondeur() + 1);
        try {
            moteur.magasin().pointDeReprise(() -> {
                if (abonnement.quand() == null || Valeurs.estVrai(moteur.evaluer(abonnement.quand(), ev.charge(), Session.SYSTEME, null))) {
                    moteur.journal().pendantLaReaction(abonnement.id(), () -> executer(abonnement, abonnement.reaction(), ev));
                }
                return null;
            });
            return null;
        } catch (RuntimeException e) {
            if (ErreursTransitoires.est(e)) {
                throw e; // toute la livraison de l'événement est annulée, puis reprise
            }
            if (!(e instanceof Probleme)) {
                JOURNAL.warn("Réaction de l'abonnement {} à l'événement {} en échec", abonnement.id(), ev.id(), e);
            }
            return e;
        } finally {
            profondeur.set(avant);
        }
    }

    private void executer(Abonnement abonnement, Map<String, Object> r, Evenement ev) {
        if (r.get("notify") instanceof Map<?, ?> notify) {
            // Enregistrement de référence de la désignation (décision 9c) : celui de l'événement.
            Entite entite = ev.entite() == null || ev.enregistrement() == null ? null : moteur.modele().entites().get(ev.entite());
            Map<String, Object> reference = entite == null ? null : moteur.magasin().lire(entite, ev.enregistrement());
            for (String login : notifications.destinataires(notify.get("to"), ev.charge(), Session.SYSTEME, entite, reference)) {
                notifications.notifier(login, (String) notify.get("template"), ev.charge(), ev.entite(), ev.enregistrement(), Map.of());
            }
        } else if (r.get("create") instanceof Map<?, ?> create) {
            Entite entite = moteur.entite((String) create.get("entity"));
            Map<String, Object> valeurs = new LinkedHashMap<>();
            Workflows.objet(create.get("set")).forEach((nom, expr) -> valeurs.put(nom, moteur.evaluer(Expression.de(expr), ev.charge(), Session.SYSTEME, null)));
            moteur.ecriture().creerParLeSysteme(entite, designerLesLiens(entite, valeurs));
        } else if (r.get("callApi") instanceof String refApi) {
            appelerApi(refApi, ev);
        } else if (r.get("callService") instanceof Map<?, ?> callService) {
            appels.mettreEnFile(abonnement.id(), ev, Workflows.objet(callService));
        } else if (r.containsKey("transition")) {
            // Transition directe, au nom du système, sur l'enregistrement de l'événement (system: true admis).
            if (ev.entite() == null || ev.enregistrement() == null) {
                throw new IllegalStateException("la réaction « " + abonnement.id() + " » franchit une transition : l'événement " + ev.nom()
                        + " doit porter un enregistrement");
            }
            workflow.declencher(Session.SYSTEME, ev.entite(), ev.enregistrement(), String.valueOf(r.get("transition")), Map.of("values", Map.of()));
        } else if (r.get("run") instanceof String action) {
            actions.lancer(action, ev.entite(), ev.enregistrement(), null);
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
        return jdbc.query("SELECT \"id\", \"minuteur\", \"abonnement\", \"evenement\", \"evenement_id\", \"survenu_le\", \"code\", \"message\","
                + " \"erreurs\" FROM " + TABLE_ECHECS + " ORDER BY \"rang\"", (ligne, n) -> {
                    Map<String, Object> echec = new LinkedHashMap<>();
                    echec.put("id", ligne.getString("id"));
                    if (ligne.getString("minuteur") != null) {
                        echec.put("timer", ligne.getString("minuteur"));
                    }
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
                Temps.iso(ligne.getObject("emis_le", OffsetDateTime.class).toInstant()), ligne.getInt("profondeur"));
    }
}
