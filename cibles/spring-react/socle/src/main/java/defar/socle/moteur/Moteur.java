package defar.socle.moteur;

import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BiPredicate;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.function.Supplier;

import defar.socle.donnees.Filtre;
import defar.socle.donnees.FiltresDeRegle;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.donnees.TraducteurFiltres;
import defar.socle.expressions.Contexte;
import defar.socle.expressions.ErreurEvaluation;
import defar.socle.expressions.Evaluateur;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Utilisateur;
import defar.socle.expressions.Valeurs;
import defar.socle.ilots.ContexteApi;
import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.DonneesEnEcriture;
import defar.socle.ilots.IlotApi;
import defar.socle.ilots.IlotApprobateur;
import defar.socle.ilots.IlotCalcul;
import defar.socle.ilots.IlotCondition;
import defar.socle.ilots.IlotFiltre;
import defar.socle.ilots.IlotReaction;
import defar.socle.ilots.IlotValidation;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.modele.Application;
import defar.socle.modele.Entite;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Ressources;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.Regle;
import defar.socle.modele.RoleModule;
import defar.socle.modele.RoleModule.Droits;
import defar.socle.modele.RoleModule.FiltreDeRole;
import defar.socle.modele.SorteRelation;
import defar.socle.modele.Usage;
import defar.socle.moteur.Acces.RoleSur;

/**
 * Moteur d'exécution : il exécute le modèle résolu sur PostgreSQL avec les mêmes droits, règles et
 * erreurs que le moteur de référence, dont il est le portage ({@code src/execution/moteur.js}). Cette
 * classe porte l'horloge, les utilisateurs, les vues, les règles, les parties à implémenter et les
 * droits ; l'écriture, la validation, la lecture et le chargement de données sont dans les classes
 * voisines, qu'elle expose.
 */
public final class Moteur {

    /** Auteur d'une action du système dans l'audit. */
    static final String AUTEUR_SYSTEME = "système";
    private static final String REGLE_UTILISATEUR_COURANT = FiltresDeRegle.UTILISATEUR_COURANT;
    private static final String REGLE_MEMBRES_DU_ROLE = "roleMembers";

    final Modele modele;
    final Magasin magasin;
    final ZoneId fuseau;
    private final Ilots ilots;
    private final Processus processus;
    private final JeuDEssai essai;

    private final Annuaire annuaire;
    private final Set<String> nonImplementes = ConcurrentHashMap.newKeySet();
    private final Map<String, List<Map<String, Object>>> workflowsDe = new LinkedHashMap<>();
    /**
     * Attributs numérotés à la création, par entité : ceux qui portent {@code sequence} et qu'aucune action
     * {@code assign} d'un workflow de l'entité ne cite (docs/execution.md, « Références séquentielles »).
     */
    private final Map<String, List<String>> numerotesALaCreation = new LinkedHashMap<>();
    private volatile Instant horlogeFigee;
    /** Instant fixé pour le fil courant ({@link #aLInstant}), prioritaire sur les horloges. */
    private final ThreadLocal<Instant> instantDuFil = new ThreadLocal<>();
    /**
     * Enregistrement de référence d'une désignation en cours sur le fil ({@link #avecReferenceDeDesignation}) : la règle
     * {@code roleMembers} le prend quand les données évaluées ne sont pas une vue (charge utile d'un événement).
     */
    private final ThreadLocal<ReferenceDeDesignation> referenceDeDesignation = new ThreadLocal<>();

    /** Enregistrement de référence d'une désignation (décision 9c) : son entité et l'enregistrement. */
    private record ReferenceDeDesignation(Entite entite, Map<String, Object> enregistrement) {
    }

    /**
     * Chargement de données en cours sur ce fil (jeu d'essai, données de référence, {@code given}) : l'historique
     * n'écrit rien (docs/execution.md, « Historique » ; {@code chargementEnCours} de la référence).
     */
    private final ThreadLocal<Boolean> chargementEnCours = ThreadLocal.withInitial(() -> false);

    /** Validation en cours sur le fil : {@code false} tant qu'aucune partie à implémenter n'y a lu les données ; {@code null} hors validation. */
    private final ThreadLocal<Boolean> tourDeControle = new ThreadLocal<>();

    private final Validation validation = new Validation(this);
    private final Ecriture ecriture = new Ecriture(this, validation);
    private final Lecture lecture = new Lecture(this);
    private volatile Ressources ressources;
    private volatile Map<String, Object> theme;
    private final Agregation agregation = new Agregation(this);
    private final Chargement chargement = new Chargement(this, ecriture);
    private final ParametresApplicatifs parametres = new ParametresApplicatifs(this);
    private final Reprises reprises = new Reprises(this);
    private final Exports exports = new Exports(this);
    private final Journal journal = new Journal(this);
    /** Organisation en service : rôles réservés à une structure, garde de son écriture ({@code null} avant le constructeur). */
    private final Rattachements rattachements;
    /** Cloisonnement des données par structure ({@code dataScope}, {@code scope}) ; inactif sans entité cloisonnée. */
    private final Cloisonnement cloisonnement;

    /**
     * @param processus fabrique du workflow et des événements, qui reçoit le moteur (ils s'appellent l'un l'autre)
     * @param essai     jeu d'essai du projet, ou {@code null}. Avec lui, le moteur est en mode essai : les
     *                  personas sont ses utilisateurs, l'horloge est figée, et une partie à implémenter
     *                  absente prend le comportement par défaut de son usage au lieu d'échouer.
     */
    public Moteur(Modele modele, Magasin magasin, Ilots ilots, Function<Moteur, Processus> processus, JeuDEssai essai) {
        this(modele, magasin, ilots, processus, essai, new AnnuaireEnMemoire());
    }

    /**
     * @param annuaire annuaire des utilisateurs : en mémoire à l'essai (les personas y sont inscrits), rangé
     *                 dans la base en production ({@link AnnuairePersistant})
     */
    public Moteur(Modele modele, Magasin magasin, Ilots ilots, Function<Moteur, Processus> processus, JeuDEssai essai, Annuaire annuaire) {
        this.modele = modele;
        this.annuaire = annuaire;
        this.magasin = magasin;
        this.fuseau = modele.app().fuseau();
        this.ilots = ilots;
        this.essai = essai;
        for (Map<String, Object> workflow : modele.workflows()) {
            workflowsDe.computeIfAbsent((String) workflow.get("entity"), ref -> new ArrayList<>()).add(workflow);
        }
        for (Entite e : modele.entites().values()) {
            Set<String> cites = new java.util.HashSet<>();
            for (Map<String, Object> w : workflowsDe.getOrDefault(e.ref(), List.of())) {
                if (w.get("transitions") instanceof List<?> transitions) {
                    for (Object t : transitions) {
                        if (t instanceof Map<?, ?> transition && transition.get("onComplete") instanceof List<?> actions) {
                            actions.forEach(a -> {
                                if (a instanceof Map<?, ?> action && action.get("assign") instanceof String nom) {
                                    cites.add(nom);
                                }
                            });
                        }
                    }
                }
            }
            List<String> noms = e.membres().values().stream().filter(m -> m.estAttribut() && m.formatDeSequence() != null && !cites.contains(m.nom()))
                    .map(Membre::nom).toList();
            if (!noms.isEmpty()) {
                numerotesALaCreation.put(e.ref(), noms);
            }
        }
        this.rattachements = new Rattachements(this);
        this.cloisonnement = new Cloisonnement(this);
        if (essai != null) {
            // Inscription seule : la session se calcule à la requête (les rôles réservés lisent les données).
            essai.personas().forEach(p -> annuaire.inscrire(new Annuaire.Personne(p.id(), p.login(), p.label(), p.roles())));
        }
        this.processus = processus.apply(this);
    }

    public Modele modele() {
        return modele;
    }

    public Magasin magasin() {
        return magasin;
    }

    public Processus processus() {
        return processus;
    }

    /** Export d'un tableau d'écran (docs/execution.md, « Export d'un tableau »). */
    public Exports exports() {
        return exports;
    }

    /** Journal des modifications des entités suivies. */
    public Journal journal() {
        return journal;
    }

    /**
     * Ressources transportées avec le modèle (gabarits des documents) : celles du jeu d'essai à l'essai, celles que
     * la configuration donne par {@link #reglerRessources} en production.
     */
    public Ressources ressources() {
        Ressources reglees = ressources;
        return reglees != null ? reglees : essai != null ? essai.ressources() : Ressources.AUCUNE;
    }

    /** Règle les ressources transportées avec le modèle (configuration du socle). */
    public void reglerRessources(Ressources ressources) {
        this.ressources = ressources;
    }

    /** Thème de l'organisation, tel que servi par {@code /api/meta/public} ; {@code null} : thème standard. */
    public Map<String, Object> theme() {
        return theme;
    }

    /** Règle le thème de l'organisation (configuration du socle). */
    public void reglerTheme(Map<String, Object> theme) {
        this.theme = theme;
    }

    /**
     * Gabarits des documents (docs/conception-documents.md, étape 5) : chacun doit être parmi les ressources reçues avec
     * le modèle, sans quoi l'application ne démarre pas (le rendu échouerait à la première demande). Appelé par la
     * configuration du socle.
     *
     * @throws ErreurModele au premier gabarit qui manque
     */
    public void verifierGabarits() {
        modele.documents().forEach((ref, d) -> {
            Object gabarit = d.get("template") instanceof Map<?, ?> t ? t.get("resource") : null;
            if (!(gabarit instanceof String empreinte) || ressources().ressource(empreinte) == null) {
                throw new ErreurModele("le gabarit du document « " + ref + " » (" + gabarit + ") manque aux ressources transportées");
            }
        });
    }

    /**
     * Ressources du système de design (docs/conception-documents.md, section 7) : empreinte → type de contenu du logo et
     * de la police cités par {@code designSystem}, dans l'ordre logo, police. Seules servies par {@code /api/meta/assets}.
     */
    public Map<String, String> ressourcesDuTheme() {
        Map<String, String> sortie = new LinkedHashMap<>();
        for (String jeton : List.of("logo", "font")) {
            if (modele.app().designSystem().get(jeton) instanceof Map<?, ?> r && r.get("resource") instanceof String empreinte
                    && r.get("mediaType") instanceof String type) {
                sortie.put(empreinte, type);
            }
        }
        return sortie;
    }

    /**
     * Logo et police du système de design : chacun doit être parmi les ressources reçues avec le modèle, sans quoi
     * l'application ne démarre pas (la coquille et les documents en dépendent). Appelé par la configuration du socle.
     *
     * @throws ErreurModele à la première ressource qui manque
     */
    public void verifierRessourcesDuTheme() {
        for (String jeton : List.of("logo", "font")) {
            if (modele.app().designSystem().get(jeton) instanceof Map<?, ?> r && r.get("resource") instanceof String empreinte
                    && ressources().ressource(empreinte) == null) {
                throw new ErreurModele((jeton.equals("logo") ? "le logo" : "la police") + " du système de design (" + empreinte
                        + ") manque aux ressources transportées");
            }
        }
    }

    /**
     * Police des documents (docs/conception-documents.md, décision 10) : celle du système de design, sinon DejaVu Sans,
     * fournie avec le socle.
     */
    public byte[] policeDesDocuments() {
        if (modele.app().designSystem().get("font") instanceof Map<?, ?> r && r.get("resource") instanceof String empreinte) {
            Ressources.Ressource police = ressources().ressource(empreinte);
            if (police == null) {
                throw new IllegalStateException("police du système de design absente des ressources reçues avec le modèle (" + empreinte + ")");
            }
            return police.octets();
        }
        return defar.socle.documents.Pdf.octetsDeLaPoliceParDefaut();
    }

    public JeuDEssai essai() {
        return essai;
    }

    public boolean modeEssai() {
        return essai != null;
    }

    public Ecriture ecriture() {
        return ecriture;
    }

    public Lecture lecture() {
        return lecture;
    }

    public Agregation agregation() {
        return agregation;
    }

    public Chargement chargement() {
        return chargement;
    }

    /** Paramètres applicatifs : valeurs, écriture, journal. */
    /** Reprise de données (docs/conception-reprise.md, étape 3) : routes, fenêtre, jugement des lots. */
    public Reprises reprises() {
        return reprises;
    }

    Validation validation() {
        return validation;
    }

    public ParametresApplicatifs parametres() {
        return parametres;
    }

    /** Un chargement de données est-il en cours sur ce fil ? L'historique n'écrit alors rien. */
    public boolean chargementEnCours() {
        return chargementEnCours.get();
    }

    /** Exécute une action comme un chargement de données ({@link #chargementEnCours}). */
    <T> T pendantUnChargement(Supplier<T> action) {
        boolean avant = chargementEnCours.get();
        chargementEnCours.set(true);
        try {
            return action.get();
        } finally {
            chargementEnCours.set(avant);
        }
    }

    /** Exécute une action du moteur dans une transaction (une transaction déjà ouverte est poursuivie). */
    public <T> T transaction(Supplier<T> action) {
        return magasin.transaction(action);
    }

    /**
     * Acte demandé par une personne : rejoué entier quand une autre transaction a changé entre-temps ce qu'il écrit
     * ({@link Magasin#transactionRejouee}), pour qu'il soit jugé sur les données à jour ; refusé si cela dure.
     */
    public <T> T transactionRejouee(Supplier<T> action) {
        try {
            return magasin.transactionRejouee(action);
        } catch (RuntimeException e) {
            if (!Magasin.estUnConflit(e) || magasin.enTransaction()) {
                throw e;
            }
            Probleme conflit = new Probleme(409, "conflict", "ces données changent en ce moment même : réessayez");
            conflit.initCause(e);
            throw conflit;
        }
    }

    // ---------------------------------------------------------------- références séquentielles

    /** Attributs de l'entité numérotés à sa création (aucune action {@code assign} ne les cite). */
    List<String> numerotesALaCreation(String ref) {
        return numerotesALaCreation.getOrDefault(ref, List.of());
    }

    /**
     * Prochain numéro d'un attribut numéroté, à l'instant présent : le compteur de la période avance dans la transaction
     * en cours ({@code defar_compteur}). Rend le numéro rendu selon le format.
     */
    public String prochainNumero(Entite e, Membre m) {
        String format = m.formatDeSequence();
        String periode = Numerotation.periodeDe(format, maintenant(), fuseau);
        long n = magasin.avancerCompteur(Numerotation.attribut(e.ref(), m.nom()), periode);
        return Numerotation.rendre(format, periode, n);
    }

    /** Valeur à écrire par une action {@code assign} : un numéro si l'attribut est vide, sinon {@code null} (rien à écrire). */
    public String attribuer(Entite e, Map<String, Object> enr, String nom) {
        return vide(enr.get(nom)) ? prochainNumero(e, e.membre(nom)) : null;
    }

    /**
     * Chargement de données (jeu d'essai, données de référence, {@code given}) : chaque compteur est porté au plus grand
     * rang lu dans les lignes chargées, période par période ({@code valeur = max(valeur, n)}) ; une valeur qui ne suit
     * pas le format n'avance aucun compteur.
     */
    void porterCompteurs(Entite e, Map<String, Object> enr) {
        for (Membre m : e.membres().values()) {
            String format = m.estAttribut() ? m.formatDeSequence() : null;
            Numerotation.Lu lu = format == null ? null : Numerotation.relire(format, enr.get(m.nom()));
            if (lu != null) {
                magasin.porterCompteur(Numerotation.attribut(e.ref(), m.nom()), lu.periode(), lu.n());
            }
        }
    }

    // ---------------------------------------------------------------- horloge

    /**
     * Instant courant, à la milliseconde : celui fixé pour le fil par {@link #aLInstant} (exécution d'un
     * minuteur), sinon l'horloge figée du mode essai, sinon celle du système.
     */
    public Instant maintenant() {
        Instant fixe = instantDuFil.get();
        if (fixe != null) {
            return fixe;
        }
        Instant figee = horlogeFigee;
        return figee != null ? figee : Instant.now().truncatedTo(ChronoUnit.MILLIS);
    }

    /**
     * Exécute une action sur ce fil avec un instant fixé : tout ce qu'elle évalue (règles, {@code today},
     * {@code now}, horodatage des événements) voit cet instant. Sert à exécuter un minuteur à l'instant du passage,
     * lu sur l'horloge de la base en production (docs/execution.md, « Minuteurs »).
     */
    public <T> T aLInstant(Instant instant, Supplier<T> action) {
        Instant avant = instantDuFil.get();
        instantDuFil.set(instant.truncatedTo(ChronoUnit.MILLIS));
        try {
            return action.get();
        } finally {
            if (avant == null) {
                instantDuFil.remove();
            } else {
                instantDuFil.set(avant);
            }
        }
    }

    public String instant() {
        return Temps.iso(maintenant());
    }

    public String aujourdhui() {
        return Temps.dateDansFuseau(maintenant(), fuseau);
    }

    /** Fige l'horloge sur un instant (valeur sans décalage lue dans le fuseau de l'application), ou la libère ({@code null}). */
    public void figerHorloge(Object instant) {
        if (instant == null) {
            horlogeFigee = null;
            return;
        }
        Instant lu = Temps.lireInstant(instant, fuseau);
        if (lu == null) {
            throw Probleme.mauvaiseRequete("instant illisible : " + texte(instant));
        }
        horlogeFigee = lu.truncatedTo(ChronoUnit.MILLIS);
    }

    /** Mode essai : reprend une base gardée après sa mise à jour, à cet instant ; ni donnée rechargée, ni minuteur passé. */
    public void reprendreLEssai(Object instant) {
        figerHorloge(instant);
        transaction(() -> {
            processus.reinitialiserProcessus(Map.of());
            return null;
        });
    }

    /** L'horloge est-elle figée (mode essai) ? */
    public boolean horlogeFigee() {
        return horlogeFigee != null;
    }

    /** Mode essai : avance l'horloge figée d'une durée en millisecondes, puis traite les échéances. */
    public String avancerHorloge(long millisecondes) {
        horlogeFigee = maintenant().plusMillis(millisecondes);
        processus.echeances();
        return instant();
    }

    // ---------------------------------------------------------------- utilisateurs

    /**
     * Inscrit (ou met à jour) un utilisateur dans l'annuaire : en production, à chaque requête authentifiée
     * (libellé et rôles de son jeton) ; à l'essai, les personas.
     */
    public Session inscrire(String id, String login, String label, List<String> rolesApplicatifs) {
        Annuaire.Personne personne = new Annuaire.Personne(id == null ? login : id, login, label, rolesApplicatifs);
        annuaire.inscrire(personne);
        return sessionDe(personne);
    }

    /** L'annuaire des utilisateurs. */
    public Annuaire annuaire() {
        return annuaire;
    }

    /**
     * Session d'une personne de l'annuaire : ses rôles de module se déduisent de ses rôles applicatifs, moins
     * les rôles réservés à une structure à laquelle elle n'est pas rattachée (recalculé à chaque requête).
     */
    private Session sessionDe(Annuaire.Personne personne) {
        Set<String> roles = new LinkedHashSet<>();
        for (String role : personne.roles()) {
            if (modele.roles().get(role) instanceof Map<?, ?> definition && definition.get("includes") instanceof List<?> inclus) {
                inclus.forEach(r -> roles.add((String) r));
            }
        }
        String login = personne.login();
        if (rattachements.actifs() && roles.stream().anyMatch(rattachements::estReserve)) {
            BiPredicate<String, String> vaut = rattachements.filtre();
            roles.removeIf(r -> !vaut.test(login, r));
        }
        return new Session(personne.id(), login, personne.libelle() == null ? login : personne.libelle(), personne.roles(), List.copyOf(roles), false);
    }

    /** Utilisateurs connus de l'annuaire : dans l'ordre de leur inscription à l'essai, par identifiant de connexion sinon. */
    public List<Session> utilisateurs() {
        return annuaire.personnes().stream().map(this::sessionDe).toList();
    }

    /** Session d'un utilisateur désigné par son identifiant de connexion ou (à l'essai) son identifiant de persona. */
    public Session session(String identifiant) {
        Annuaire.Personne personne = annuaire.presentee(identifiant);
        if (personne == null && modeEssai()) {
            personne = annuaire.personnes().stream().filter(p -> p.id().equals(identifiant)).findFirst().orElse(null);
        }
        if (personne == null) {
            throw new Probleme(401, "unauthenticated", "utilisateur inconnu : " + identifiant);
        }
        return sessionDe(personne);
    }

    /**
     * Session d'une autre personne que l'utilisateur de la requête, telle que l'annuaire la connaît (son dernier jeton) :
     * ses droits du moment, sans agir en son nom ; {@code null} si elle est inconnue. Lue une fois par transaction.
     */
    public Session sessionConnue(String login) {
        return magasin.memoriser("session/" + login, () -> {
            Annuaire.Personne personne = personneDe(login);
            return personne == null ? null : sessionDe(personne);
        });
    }

    /** Nom affiché de chaque personne de l'annuaire ({@link #nomDe}), par identifiant de connexion : les fiches sont lues ensemble. */
    public Map<String, String> nomsDesPersonnes() {
        Map<String, String> noms = new LinkedHashMap<>();
        annuaire.personnes().forEach(p -> noms.put(p.login(), p.libelle() == null ? p.login() : p.libelle()));
        Application.Utilisateurs utilisateurs = modele.app().utilisateurs();
        if (utilisateurs != null) {
            Entite entite = modele.entite(utilisateurs.entite());
            List<Map<String, Object>> fiches = magasin.enregistrements(new Requete(modele, entite)).stream()
                    .filter(enr -> noms.containsKey(enr.get(utilisateurs.identifiant()))).toList();
            prechargerLesLiens(entite, fiches, null);
            fiches.forEach(enr -> noms.put((String) enr.get(utilisateurs.identifiant()), affichage(entite, enr)));
        }
        return noms;
    }

    /**
     * Identifiants de connexion des utilisateurs qui ont un rôle de module (un rôle applicatif qui l'inclut),
     * triés ; pour un rôle réservé à une structure, seulement ceux pour qui il vaut.
     */
    public List<String> membresDuRole(String role) {
        return membresDuRole(role, null, null);
    }

    /**
     * Évalue {@code calcul} avec un enregistrement de référence de désignation (décision 9c ; {@code null} : aucun) :
     * {@code roleMembers} le prend quand les données évaluées ne portent pas d'entité (destinataires d'un abonnement).
     */
    public <T> T avecReferenceDeDesignation(Entite entite, Map<String, Object> enr, Supplier<T> calcul) {
        ReferenceDeDesignation precedente = referenceDeDesignation.get();
        referenceDeDesignation.set(entite == null || enr == null ? null : new ReferenceDeDesignation(entite, enr));
        try {
            return calcul.get();
        } finally {
            referenceDeDesignation.set(precedente);
        }
    }

    /**
     * Porteurs d'un rôle désignés par rapport à un enregistrement de référence (décision 9c : approbateurs et escalade
     * d'un circuit, destinataires d'un {@code notify}, {@code roleMembers}) : si son entité est cloisonnée, seuls restent
     * ceux dont la portée du rôle couvre sa structure ; sans enregistrement cloisonné, seul {@code for} réduit.
     *
     * @param entite entité de l'enregistrement de référence, ou {@code null}
     * @param enr    l'enregistrement (du magasin, ou une vue), ou {@code null}
     */
    public List<String> membresDuRole(String role, Entite entite, Map<String, Object> enr) {
        List<String> membres = porteursDuRole(role);
        if (entite == null || enr == null || !cloisonnement.estCloisonnee(entite.ref())) {
            return membres;
        }
        String structure = cloisonnement.structureDe(entite, enr);
        return membres.stream().filter(login -> cloisonnement.ensemble(role, login).contient(structure)).toList();
    }

    private List<String> porteursDuRole(String role) {
        List<String> rolesApplicatifs = new ArrayList<>();
        modele.roles().forEach((nom, definition) -> {
            if (definition instanceof Map<?, ?> d && d.get("includes") instanceof List<?> inclus && inclus.contains(role)) {
                rolesApplicatifs.add(nom);
            }
        });
        List<String> membres = annuaire.membres(rolesApplicatifs);
        if (!rattachements.estReserve(role)) {
            return membres;
        }
        BiPredicate<String, String> vaut = rattachements.filtre();
        return membres.stream().filter(login -> vaut.test(login, role)).toList();
    }

    /** Organisation en service (rôles réservés, garde de l'écriture de l'organisation). */
    Rattachements rattachements() {
        return rattachements;
    }

    /** Cloisonnement des données par structure. */
    Cloisonnement cloisonnement() {
        return cloisonnement;
    }

    /** Le modèle porte-t-il une entité cloisonnée ({@code dataScope}) ? */
    public boolean avecCloisonnement() {
        return cloisonnement.actif();
    }

    /** L'entité est-elle cloisonnée ({@code behaviors.dataScope}) ? */
    public boolean estCloisonnee(String ref) {
        return cloisonnement.estCloisonnee(ref);
    }

    /**
     * La portée du rôle, pour la personne de la session, couvre-t-elle l'enregistrement (vrai si l'entité n'est pas
     * cloisonnée, ou pour le système) ? Calculée sur un ensemble lu une fois par requête (décision 10).
     */
    public boolean couvre(Session session, String role, Entite entite, Map<String, Object> enr) {
        return session.systeme() || cloisonnement.couvre(role, session.login(), entite, enr);
    }

    /**
     * Cible d'une relation visible pour la session (décision 9, a et d) : si la session a un rôle sur l'entité cible,
     * la cible doit lui être visible ({@link #acces}) ; sinon, sa structure doit être dans la portée d'un des rôles
     * donnés (ceux qui écrivent la source, ou qui la lisent). Toujours vrai pour une cible non cloisonnée.
     */
    public boolean cibleVisible(Session session, Entite cible, Map<String, Object> enr, List<RoleSur> rolesSource) {
        if (session.systeme() || !cloisonnement.estCloisonnee(cible.ref())) {
            return true;
        }
        if (!rolesSur(session, cible.ref()).isEmpty()) {
            return acces(session, cible, enr).visible();
        }
        String structure = cloisonnement.structureDe(cible, enr);
        return rolesSource.stream().anyMatch(r -> cloisonnement.ensemble(r.role(), session.login()).contient(structure));
    }

    /**
     * Une cible nouvelle d'une relation écrite par la session est-elle admise (décision 9a) ? Visible d'elle
     * ({@link #cibleVisible}), avec pour rôles de la source ceux qui écrivent l'entité source, ou la racine de sa
     * composition pour un enfant (que le moteur écrit au nom du système).
     */
    public boolean cibleAdmise(Session session, Entite source, Entite cible, Map<String, Object> enr) {
        if (session.systeme() || !cloisonnement.estCloisonnee(cible.ref())) {
            return true;
        }
        String racine = cloisonnement.racineDeComposition(source.ref());
        List<RoleSur> ecrivains = rolesSur(session, racine).stream().filter(r -> r.droits().creer() || r.droits().modifier()).toList();
        return cibleVisible(session, cible, enr, ecrivains);
    }

    /** Le chemin ({@code demande.motif}) traverse-t-il une relation vers une entité cloisonnée (décision 9b) ? */
    public boolean traverseCloisonnement(String ref, String chemin) {
        return cloisonnement.traverse(ref, chemin);
    }

    /** La structure, avec son parent, dépendrait-elle d'elle-même ? Voir {@link Rattachements#formeUneBoucle}. */
    boolean formeUneBoucle(Map<String, Object> apres) {
        return rattachements.formeUneBoucle(apres);
    }

    /** Garde de l'écriture de l'organisation (décision 5) ; voir {@link Rattachements#garder}. */
    void garderOrganisation(Session session, Entite e, String operation, Map<String, Object> avant, Map<String, Object> apres, List<RoleSur> roles) {
        rattachements.garder(session, e, operation, avant, apres, roles);
    }

    /**
     * Rôles réservés à une structure dont la clé ne désigne aucune structure des données (« rôle → clé ») : à
     * annoncer au démarrage, le rôle ne vaut pour personne.
     */
    public Map<String, String> rolesSansStructure() {
        return rattachements.rolesSansStructure();
    }

    /**
     * Avertissements à journaliser au démarrage, une fois les données en place (mêmes textes que
     * {@code src/execution/demarrage.js}) : rôles réservés à une structure absente des données.
     */
    public List<String> avertissementsDeDemarrage() {
        return rolesSansStructure().entrySet().stream()
                .map(r -> "le rôle " + r.getKey() + " est réservé à la structure « " + r.getValue() + " », absente des données : le rôle ne vaut pour personne")
                .toList();
    }

    /** La personne de l'annuaire d'un identifiant de connexion, lue une fois par transaction ; {@code null} si inconnue. */
    private Annuaire.Personne personneDe(String login) {
        return magasin.memoriser("annuaire/" + login, () -> annuaire.trouver(login));
    }

    /** Enregistrement de l'entité des utilisateurs lié à un identifiant de connexion, ou {@code null}. */
    public Map<String, Object> enregistrementUtilisateur(String login) {
        Application.Utilisateurs utilisateurs = modele.app().utilisateurs();
        if (utilisateurs == null || login == null) {
            return null;
        }
        return magasin.memoriser("utilisateur/" + login, () -> {
            Entite entite = modele.entite(utilisateurs.entite());
            Requete requete = new Requete(modele, entite);
            return magasin.premier(requete.si(magasin.vaut(requete, entite.membre(utilisateurs.identifiant()), login)));
        });
    }

    /**
     * Identifiant de connexion désigné par une valeur : enregistrement de l'entité des utilisateurs (vue
     * ou identifiant), ou texte (identifiant de connexion) ; {@code null} si elle ne désigne personne.
     */
    public String loginDe(Object valeur) {
        Application.Utilisateurs utilisateurs = modele.app().utilisateurs();
        if (valeur instanceof String texte) {
            if (personneDe(texte) != null) {
                return texte;
            }
            Map<String, Object> enr = utilisateurs == null ? null : magasin.lire(modele.entite(utilisateurs.entite()), texte);
            return enr == null ? texte : (String) enr.get(utilisateurs.identifiant());
        }
        if (valeur instanceof Map<?, ?> objet && utilisateurs != null) {
            if (objet.get(utilisateurs.identifiant()) instanceof String login) {
                return login;
            }
            Map<String, Object> enr = objet.get(Magasin.ID) == null ? null : magasin.lire(modele.entite(utilisateurs.entite()), objet.get(Magasin.ID));
            return enr == null ? null : (String) enr.get(utilisateurs.identifiant());
        }
        return null;
    }

    /** Nom affiché d'un utilisateur : celui de son enregistrement, à défaut celui de l'annuaire. */
    public String nomDe(String login) {
        Map<String, Object> enr = enregistrementUtilisateur(login);
        if (enr != null) {
            return affichage(modele.entite(modele.app().utilisateurs().entite()), enr);
        }
        Annuaire.Personne personne = login == null ? null : personneDe(login);
        return personne == null || personne.libelle() == null ? login : personne.libelle();
    }

    private Vue vueUtilisateur(Session session) {
        Application.Utilisateurs utilisateurs = modele.app().utilisateurs();
        Map<String, Object> enr = enregistrementUtilisateur(session.login());
        return utilisateurs == null || enr == null ? null : vue(modele.entite(utilisateurs.entite()), enr, Session.SYSTEME);
    }

    // ---------------------------------------------------------------- modèle

    /** Entité d'une référence qualifiée, ou refus {@code 404}. */
    public Entite entite(String ref) {
        Entite entite = modele.entites().get(ref);
        if (entite == null) {
            throw Probleme.introuvable("entité inconnue : " + ref);
        }
        return entite;
    }

    /** Workflows qui portent sur une entité, tels que le modèle résolu les écrit. */
    public List<Map<String, Object>> workflowsDe(String ref) {
        return workflowsDe.getOrDefault(ref, List.of());
    }

    /** L'enregistrement est-il dans un état où il se modifie et se supprime ? (toujours, sans workflow) */
    public boolean modifiable(String ref, Map<String, Object> enr) {
        return workflowsDe(ref).stream().allMatch(w -> w.get("editableStates") instanceof List<?> etats && etats.contains(enr.get(w.get("stateField"))));
    }

    // ---------------------------------------------------------------- vues (données des expressions)

    /**
     * Vue d'un enregistrement pour les expressions et les parties à implémenter : attributs, attributs
     * calculés et relations, lus à la demande et sans filtre de droits (les règles voient tout).
     */
    public Vue vue(Entite entite, Map<String, Object> enr, Session session) {
        if (enr == null) {
            return null;
        }
        Vue vue = new Vue(entite.ref());
        vue.fixer(Magasin.ID, enr.get(Magasin.ID));
        vue.paresseux("_display", () -> affichage(entite, enr));
        for (Membre membre : entite.membres().values()) {
            String nom = membre.nom();
            if (membre.estAttribut()) {
                if (membre.estCalcule()) {
                    vue.paresseux(nom, () -> calculer(membre, vue, session));
                } else {
                    vue.fixer(nom, enr.get(nom));
                }
            } else if (membre.versUn()) {
                Entite cible = modele.entite(membre.cible());
                vue.paresseux(nom, () -> vue(cible, modele.porteLaRelation(entite, membre) ? magasin.lire(cible, enr.get(nom)) : premierLie(entite, enr, membre), session));
            } else {
                Entite cible = modele.entite(membre.cible());
                vue.paresseux(nom, () -> lies(entite, enr, membre).stream().<Object>map(lie -> vue(cible, lie, session)).toList());
            }
        }
        return vue;
    }

    /**
     * Lit ensemble les enregistrements que désignent ces enregistrements, avant de les présenter ou d'évaluer leurs
     * règles : une requête par relation, quel que soit leur nombre. Ce n'est qu'une lecture d'avance : les droits sont
     * jugés ensuite, enregistrement par enregistrement, comme sans elle.
     *
     * @param chemins membres et chemins voulus ({@code demandeur.structure.libelle}), suivis jusqu'au bout, ou {@code null} :
     *                toutes les relations vers un enregistrement
     */
    public void prechargerLesLiens(Entite entite, List<Map<String, Object>> enrs, List<String> chemins) {
        if (enrs.size() < 2) {
            return;
        }
        for (Membre membre : entite.membres().values()) {
            String nom = membre.nom();
            if (!membre.estRelation() || !membre.versUn() || !modele.porteLaRelation(entite, membre)
                    || chemins != null && chemins.stream().noneMatch(c -> c.equals(nom) || c.startsWith(nom + "."))) {
                continue;
            }
            Entite cible = modele.entite(membre.cible());
            List<Object> ids = enrs.stream().map(enr -> enr.get(nom)).filter(java.util.Objects::nonNull).distinct().toList();
            magasin.precharger(cible, ids);
            List<String> suites = chemins == null ? List.of() : chemins.stream().filter(c -> c.startsWith(nom + ".")).map(c -> c.substring(nom.length() + 1)).toList();
            if (suites.stream().anyMatch(suite -> suite.contains(".") || cible.membre(suite) != null && cible.membre(suite).estRelation())) {
                prechargerLesLiens(cible, ids.stream().map(id -> magasin.lire(cible, id)).filter(java.util.Objects::nonNull).toList(), suites);
            }
        }
    }

    private Map<String, Object> premierLie(Entite entite, Map<String, Object> enr, Membre membre) {
        List<Map<String, Object>> trouves = lies(entite, enr, membre);
        return trouves.isEmpty() ? null : trouves.get(0);
    }

    /** Enregistrements liés par une relation que l'entité ne porte pas, ou à plusieurs-plusieurs (non supprimés, dans l'ordre de création ou de la liste). */
    public List<Map<String, Object>> lies(Entite entite, Map<String, Object> enr, Membre membre) {
        Entite cible = modele.entite(membre.cible());
        if (membre.relation() == SorteRelation.MANY_TO_MANY && modele.porteLaRelation(entite, membre)) {
            List<Map<String, Object>> trouves = new ArrayList<>();
            if (enr.get(membre.nom()) instanceof List<?> ids) {
                for (Object id : ids) {
                    Map<String, Object> lie = magasin.lire(cible, id);
                    if (lie != null && !supprime(lie)) {
                        trouves.add(lie);
                    }
                }
            }
            return trouves;
        }
        Membre inverse = membre.inverse() == null ? null : cible.membre(membre.inverse());
        if (inverse == null) {
            return List.of();
        }
        Requete requete = new Requete(modele, cible);
        return magasin.enregistrements(requete.si(magasin.designe(requete, inverse, enr.get(Magasin.ID))));
    }

    /** Affichages calculés en cours, pour qu'un calcul qui se cite lui-même retombe sur le texte par défaut. */
    private static final ThreadLocal<Set<String>> AFFICHAGES_EN_COURS = ThreadLocal.withInitial(java.util.HashSet::new);

    /**
     * Texte qui désigne un enregistrement ({@code _display}) : la valeur de l'attribut d'affichage,
     * enregistré ou calculé (calcul sans filtre de droits, comme pour les règles). À défaut (pas d'attribut,
     * valeur vide, fichier, relation, calcul en échec ou qui se cite lui-même), le libellé de l'entité suivi
     * de la fin de l'identifiant. Portage de {@code affichage} du moteur de référence.
     */
    public String affichage(Entite entite, Map<String, Object> enr) {
        Membre membre = entite.affichage() == null ? null : entite.membre(entite.affichage());
        Object valeur = null;
        if (membre != null && membre.estAttribut() && !membre.type().estFichier()) {
            valeur = membre.estCalcule() ? affichageCalcule(entite, membre, enr) : enr.get(entite.affichage());
        }
        if (valeur instanceof Map<?, ?> || valeur instanceof List<?>) {
            valeur = null;
        }
        String id = (String) enr.get(Magasin.ID);
        return valeur == null ? entite.singulier() + " " + id.substring(Math.max(0, id.length() - 6)) : texte(valeur);
    }

    private Object affichageCalcule(Entite entite, Membre membre, Map<String, Object> enr) {
        String cle = entite.ref() + "#" + enr.get(Magasin.ID);
        Set<String> enCours = AFFICHAGES_EN_COURS.get();
        if (!enCours.add(cle)) {
            return null;
        }
        try {
            return calculer(membre, vue(entite, enr, Session.SYSTEME), Session.SYSTEME);
        } catch (RuntimeException erreur) {
            return null;
        } finally {
            enCours.remove(cle);
        }
    }

    private Object calculer(Membre membre, Vue vue, Session session) {
        if (membre.calcul().aImplementer()) {
            return ilot(membre.calcul().element(), Usage.CALCUL, vue, Map.of(), session);
        }
        return evaluer(membre.calcul().expr(), vue, session, null);
    }

    static boolean supprime(Map<String, Object> enr) {
        return Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME));
    }

    // ---------------------------------------------------------------- expressions et règles

    Contexte contexte(Session session, Object donnees, Map<String, Object> params) {
        Utilisateur utilisateur = session.systeme() ? new Utilisateur(null, List.of()) : new Utilisateur(vueUtilisateur(session), session.roles());
        // Paramètres applicatifs : lus une fois par transaction (null sans paramètre dans le modèle).
        return new Contexte(donnees, params, maintenant(), fuseau, utilisateur, (ref, valeurs, ctx) -> appelerRegle(ref, valeurs, ctx.donnees(), session), null,
                parametres.valeursALaDemande()).avecEnregistrements(new Mesures(this, session));
    }

    /** Évalue une expression ; un refus du contrat d'API levé par une règle appelée ressort tel quel. */
    public Object evaluer(Expression expression, Object donnees, Session session, Map<String, Object> params) {
        return sansEnveloppe(() -> Evaluateur.evaluer(expression, contexte(session, donnees, params)));
    }

    /** Évalue une expression écrite en valeurs JSON. */
    public Object evaluer(Object arbre, Object donnees, Session session) {
        return sansEnveloppe(() -> Evaluateur.evaluer(arbre, contexte(session, donnees, null)));
    }

    /** Évalue une expression écrite dans une action : « self » y lit la fiche de départ, « found » une fiche trouvée. */
    public Object evaluer(Expression expression, Object donnees, Contexte.ActionEnCours action) {
        return sansEnveloppe(() -> Evaluateur.evaluer(expression, contexte(Session.SYSTEME, donnees, null).avecAction(action)));
    }

    /** Enregistrements vivants d'une entité qui remplissent une condition, sans filtre de droits. */
    public List<Map<String, Object>> retenusParLaCondition(Entite entite, Object condition) {
        if (Boolean.FALSE.equals(condition)) {
            return List.of();
        }
        Expression expression = Expression.de(condition);
        Contexte contexte = contexte(Session.SYSTEME, null, null).pourLaMesureDe(null);
        return new Mesures(this, Session.SYSTEME).enregistrements(entite, condition, contexte).stream()
                .filter(enr -> Valeurs.estVrai(evaluer(expression, vue(entite, enr, Session.SYSTEME), Session.SYSTEME, null))).toList();
    }

    /** Un enregistrement vivant remplit-il la condition ? Compté par la base quand elle sait la juger entière. */
    public boolean existeSelonLaCondition(Entite entite, Object condition) {
        if (Boolean.FALSE.equals(condition)) {
            return false;
        }
        Long nombre = new Mesures(this, Session.SYSTEME).compter(entite.ref(), condition, contexte(Session.SYSTEME, null, null).pourLaMesureDe(null));
        return nombre != null ? nombre > 0 : !retenusParLaCondition(entite, condition).isEmpty();
    }

    private static <T> T sansEnveloppe(Supplier<T> evaluation) {
        try {
            return evaluation.get();
        } catch (ErreurEvaluation e) {
            if (e.getCause() instanceof Probleme probleme) {
                throw probleme;
            }
            throw e;
        }
    }

    /** Appel d'une règle nommée sur des données : rend sa valeur (booléen, valeur calculée, approbateurs). */
    public Object appelerRegle(String ref, Map<String, Object> params, Object donnees, Session session) {
        Regle regle = modele.regles().get(ref);
        if (regle == null) {
            throw new IllegalArgumentException("règle inconnue : " + ref);
        }
        return switch (regle.sorte()) {
            case PLATEFORME -> {
                if (ref.equals(REGLE_UTILISATEUR_COURANT)) {
                    yield satisfait(filtres(session).deRegle(ref, params, contexte(session, donnees, null)), donnees, session);
                }
                if (ref.equals(REGLE_MEMBRES_DU_ROLE)) {
                    // L'enregistrement de chaque membre, à défaut son identifiant de connexion.
                    Application.Utilisateurs utilisateurs = modele.app().utilisateurs();
                    // Désignation réduite par la portée (décision 9c) : la vue de l'appel porte son entité.
                    // À défaut, celui d'une désignation en cours (destinataires d'un abonnement : la charge utile n'a pas d'entité).
                    Vue vueDeReference = donnees instanceof Vue vueDeLAppel ? vueDeLAppel : null;
                    ReferenceDeDesignation enCours = referenceDeDesignation.get();
                    Entite entiteDeReference = vueDeReference != null ? modele.entites().get(vueDeReference.entite()) : enCours == null ? null : enCours.entite();
                    Map<String, Object> reference = vueDeReference != null ? vueDeReference : enCours == null ? null : enCours.enregistrement();
                    yield membresDuRole((String) params.get("role"), entiteDeReference, reference).stream().<Object>map(login -> {
                        Map<String, Object> enr = enregistrementUtilisateur(login);
                        return enr == null ? login : vue(modele.entite(utilisateurs.entite()), enr, Session.SYSTEME);
                    }).toList();
                }
                throw new IllegalArgumentException("règle de la plateforme inconnue : " + ref);
            }
            case EXPRESSION -> evaluer(regle.expr(), donnees, session, params);
            case APPEL -> appelerRegle(regle.regleAppelee(), sansEnveloppe(() -> FiltresDeRegle.transmis(regle, contexte(session, donnees, params))), donnees, session);
            // À implémenter : une règle de filtre rend une expression, évaluée ici sur les données.
            case A_IMPLEMENTER -> regle.usage() == Usage.FILTRE
                    ? satisfait(filtres(session).deRegle(ref, params, contexte(session, donnees, null)), donnees, session)
                    : ilot(regle.element(), regle.usage(), donnees, params, session);
        };
    }

    /**
     * Implémentation d'une partie à implémenter, ou {@code null} si elle n'en a pas : échec explicite,
     * sauf à l'essai où l'absence est consignée et où l'appelant applique le comportement par défaut de
     * l'usage (validation et condition passent, un filtre ne montre rien, un calcul est vide, personne
     * n'approuve, une réaction ne fait rien).
     */
    private Object implementation(String element) {
        Object implementation = ilots.de(element);
        if (implementation == null) {
            if (!modeEssai()) {
                throw new Probleme(500, "not-implemented", "la partie à implémenter « " + element + " » n'a pas d'implémentation");
            }
            nonImplementes.add(element);
        }
        return implementation;
    }

    private static String moduleDe(String element) {
        return element.substring(0, element.indexOf(':'));
    }

    private static IllegalStateException mauvaiseInterface(String element, Usage usage, Object implementation) {
        return new IllegalStateException("la partie « " + element + " » est d'usage « " + usage.code() + " » : la classe "
                + implementation.getClass().getName() + " n'implémente pas l'interface de cet usage");
    }

    /** Appelle une partie à implémenter qui porte sur un enregistrement et des paramètres (validation, condition, calcul, filtre, approbateur). */
    @SuppressWarnings("unchecked")
    Object ilot(String element, Usage usage, Object enregistrement, Map<String, Object> params, Session session) {
        Object implementation = implementation(element);
        if (implementation == null) {
            return switch (usage) {
                case VALIDATION, CONDITION -> true;
                case FILTRE -> false;
                default -> null;
            };
        }
        ContexteIlot contexte = new ContexteIlot(enregistrement instanceof Map<?, ?> objet ? (Map<String, Object>) objet : Map.of(),
                params == null ? Map.of() : params, accesDonnees(moduleDe(element)), instant(), aujourdhui(),
                session.systeme() ? null : vueUtilisateur(session), session.roles());
        if (usage == Usage.VALIDATION && implementation instanceof IlotValidation validationIlot) {
            return validationIlot.valider(contexte);
        }
        if (usage == Usage.CONDITION && implementation instanceof IlotCondition condition) {
            return condition.estVraie(contexte);
        }
        if (usage == Usage.CALCUL && implementation instanceof IlotCalcul calcul) {
            return calcul.calculer(contexte);
        }
        if (usage == Usage.FILTRE && implementation instanceof IlotFiltre filtre) {
            return filtre.filtrer(contexte);
        }
        if (usage == Usage.APPROBATEUR && implementation instanceof IlotApprobateur approbateur) {
            return approbateur.designer(contexte);
        }
        throw mauvaiseInterface(element, usage, implementation);
    }

    /**
     * Exécute la réaction à implémenter d'un abonnement, dans la transaction en cours.
     *
     * @param evenement {@code name}, {@code version}, {@code at}, {@code record}
     */
    public void reagir(String element, Map<String, Object> charge, Map<String, Object> evenement) {
        Object implementation = implementation(element);
        if (implementation == null) {
            return;
        }
        if (!(implementation instanceof IlotReaction reaction)) {
            throw mauvaiseInterface(element, Usage.REACTION, implementation);
        }
        reaction.reagir(new ContexteReaction(charge, evenement, accesDonnees(moduleDe(element)), instant(), aujourdhui()));
    }

    /** Exécute une API déclarée d'opération {@code custom}, dans la transaction en cours ; rend sa réponse. */
    public Object executerApi(String element, Map<String, Object> entree, Session session) {
        Object implementation = implementation(element);
        if (implementation == null) {
            return null;
        }
        if (!(implementation instanceof IlotApi api)) {
            throw mauvaiseInterface(element, Usage.API, implementation);
        }
        return api.executer(new ContexteApi(entree, accesDonnees(moduleDe(element)), instant(), aujourdhui(),
                session.systeme() ? null : vueUtilisateur(session), session.roles()));
    }

    /** Déclenche une transition et rend l'enregistrement tel que le voit l'utilisateur ({@code { id }} s'il ne le voit plus). */
    public Map<String, Object> transition(Session session, String ref, String id, String transition, Map<String, Object> corps) {
        Entite entite = entite(ref);
        processus.declencher(session, ref, id, transition, corps);
        return transaction(() -> {
            Map<String, Object> enr = magasin.lire(entite, id);
            Acces acces = enr == null || supprime(enr) ? null : acces(session, entite, enr);
            return acces != null && acces.visible() ? lecture.presenter(session, entite, enr, acces, null, false) : Map.<String, Object>of("id", id);
        });
    }

    /** Validation à blanc d'une transition : {@code { errors }} (docs/contrat-api.md, « Workflow »). */
    public Map<String, Object> verifierTransition(Session session, String ref, String id, String transition, Map<String, Object> corps) {
        entite(ref);
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("errors", processus.verifierTransition(session, ref, id, transition, corps));
        return sortie;
    }

    /** Parties à implémenter appelées sans implémentation depuis la dernière réinitialisation (mode essai). */
    public Set<String> nonImplementes() {
        return nonImplementes;
    }

    /** Une partie à implémenter a-t-elle une implémentation dans l'application ? */
    public boolean implemente(String element) {
        return ilots.de(element) != null || processus.fournit(element);
    }

    /**
     * Juge un enregistrement écrit. Une partie à implémenter ou une mesure (« measure ») qui lit alors d'autres enregistrements attend d'abord son
     * tour ({@link Magasin#attendreSonTourDeControle}) ; les contrôles qui n'en lisent pas ne prennent aucun verrou.
     */
    <T> T enControle(Supplier<T> controle) {
        Boolean precedent = tourDeControle.get();
        tourDeControle.set(false);
        try {
            return controle.get();
        } finally {
            if (precedent == null) {
                tourDeControle.remove();
            } else {
                tourDeControle.set(precedent);
            }
        }
    }

    void avantDeLire() {
        if (Boolean.FALSE.equals(tourDeControle.get())) {
            magasin.attendreSonTourDeControle();
            tourDeControle.set(true);
        }
    }

    /**
     * Accès aux données offert aux parties à implémenter d'un module : sans filtre de droits ; les
     * écritures (réservées aux réactions et aux API par leur interface) se font au nom du système.
     */
    private DonneesEnEcriture accesDonnees(String module) {
        return new DonneesEnEcriture() {
            private Entite designee(String ref) {
                String qualifiee = ref.contains(":") ? ref : module + ":" + ref;
                Entite entite = modele.entites().get(qualifiee);
                if (entite == null) {
                    throw new IllegalArgumentException("entité inconnue : " + qualifiee);
                }
                return entite;
            }

            @Override
            public Map<String, Object> lire(String ref, String id) {
                Entite entite = designee(ref);
                avantDeLire();
                Map<String, Object> enr = magasin.lire(entite, id);
                return enr == null || supprime(enr) ? null : vue(entite, enr, Session.SYSTEME);
            }

            private Requete requete(Entite entite, Object filtre) {
                avantDeLire();
                Requete requete = new Requete(modele, entite);
                if (filtre != null) {
                    requete.si(traducteur(Session.SYSTEME).traduire(Filtre.de(Expression.de(filtre), Map.of()), requete.jointures(),
                            contexte(Session.SYSTEME, Map.of(), null)));
                }
                return requete;
            }

            @Override
            public List<Map<String, Object>> chercher(String ref, Object filtre, List<String> tri, Integer limite) {
                Entite entite = designee(ref);
                Requete requete = requete(entite, filtre);
                lecture.trier(requete, traducteur(Session.SYSTEME), tri);
                if (limite != null) {
                    requete.tranche(limite, 0);
                }
                return magasin.enregistrements(requete).stream().<Map<String, Object>>map(enr -> vue(entite, enr, Session.SYSTEME)).toList();
            }

            @Override
            public long compter(String ref, Object filtre) {
                return magasin.compter(requete(designee(ref), filtre));
            }

            private Map<String, Object> relu(Entite entite, Object id) {
                return vue(entite, magasin.lire(entite, id), Session.SYSTEME);
            }

            @Override
            public Map<String, Object> creer(String ref, Map<String, Object> valeurs) {
                Entite entite = designee(ref);
                return relu(entite, ecriture.creerParLeSysteme(entite, valeurs).get(Magasin.ID));
            }

            @Override
            public Map<String, Object> modifier(String ref, String id, Map<String, Object> valeurs) {
                Entite entite = designee(ref);
                return relu(entite, ecriture.modifierParLeSysteme(entite, id, valeurs).get(Magasin.ID));
            }

            @Override
            public void supprimer(String ref, String id) {
                ecriture.supprimer(Session.SYSTEME, designee(ref).ref(), id);
            }

            @Override
            public Map<String, Object> transition(String ref, String id, String transition, Map<String, Object> valeurs) {
                Entite entite = designee(ref);
                processus.declencher(Session.SYSTEME, entite.ref(), id, transition, Map.of("values", valeurs));
                return relu(entite, id);
            }
        };
    }

    /**
     * Enregistrements vivants d'une entité que retient une règle de filtre, lus sans droits (minuteur
     * {@code forEach}, docs/execution.md, « Minuteurs ») : au plus {@code limite} (le minuteur en demande un de
     * plus que le maximum admis, pour savoir s'il est dépassé).
     */
    public List<Map<String, Object>> retenusParLaRegle(Entite entite, String regle, int limite) {
        Requete requete = new Requete(modele, entite);
        requete.si(traducteur(Session.SYSTEME).traduire(Filtre.de(Expression.de(Map.of("rule", regle)), Map.of()), requete.jointures(),
                contexte(Session.SYSTEME, Map.of(), null)));
        requete.tranche(limite, 0);
        return magasin.enregistrements(requete);
    }

    // ---------------------------------------------------------------- filtres

    /** Résolution des filtres pour une session : les règles de filtre à implémenter passent par ses îlots. */
    FiltresDeRegle filtres(Session session) {
        return new FiltresDeRegle(modele, (element, params, contexte) -> {
            Object integre = processus.filtreIntegre(element, session);
            Object expr = integre != null ? integre : ilot(element, Usage.FILTRE, Map.of(), params, session);
            return expr == null || Boolean.FALSE.equals(expr) ? Filtre.RIEN : Filtre.de(Expression.de(expr), Map.of());
        });
    }

    TraducteurFiltres traducteur(Session session) {
        return new TraducteurFiltres(filtres(session));
    }

    /** Filtre désigné par une règle de type filter, appelée sans données. */
    Filtre filtreDeRegle(String ref, Map<String, Object> params, Session session) {
        return sansEnveloppe(() -> filtres(session).deRegle(ref, params, contexte(session, Map.of(), null)));
    }

    /** Filtre d'un rôle sur une entité pour une session. */
    Filtre filtreDuRole(FiltreDeRole spec, Session session) {
        return sansEnveloppe(() -> filtres(session).duRole(spec, contexte(session, Map.of(), null)));
    }

    boolean satisfait(Filtre filtre, Object donnees, Session session) {
        return sansEnveloppe(() -> filtre.satisfait(donnees, contexte(session, donnees, null)));
    }

    // ---------------------------------------------------------------- droits

    /** Rôles de la session qui donnent un accès à l'entité. */
    public List<RoleSur> rolesSur(Session session, String ref) {
        List<RoleSur> trouves = new ArrayList<>();
        for (String role : session.roles()) {
            RoleModule definition = modele.rolesDeModule().get(role);
            Droits droits = definition == null ? null : definition.entites().get(ref);
            if (droits != null && droits.acces() != NiveauAcces.NONE) {
                trouves.add(new RoleSur(role, droits));
            }
        }
        return trouves;
    }

    /** Accès d'une session à un enregistrement (voir {@link Acces}). */
    public Acces acces(Session session, Entite entite, Map<String, Object> enr) {
        if (session.systeme()) {
            return Acces.SYSTEME;
        }
        return acces(session, entite, enr, () -> processus.estApprobateur(session, entite.ref(), (String) enr.get(Magasin.ID)));
    }

    private Acces acces(Session session, Entite entite, Map<String, Object> enr, java.util.function.BooleanSupplier approbateur) {
        Vue vue = vue(entite, enr, session);
        // Cloisonnement (décision 1) : la portée de chaque rôle se compose par un « et » avec son filtre.
        boolean cloisonnee = cloisonnement.estCloisonnee(entite.ref());
        String structure = cloisonnee ? cloisonnement.structureDe(entite, enr) : null;
        List<RoleSur> roles = rolesSur(session, entite.ref()).stream()
                .filter(role -> !cloisonnee || cloisonnement.ensemble(role.role(), session.login()).contient(structure))
                .filter(role -> satisfait(filtreDuRole(role.droits().filtre(), session), vue, session)).toList();
        return new Acces(roles, approbateur.getAsBoolean(), false);
    }

    /** Niveau d'accès à un attribut tous enregistrements confondus (pour les métadonnées et la création). */
    public NiveauAcces niveauEntite(Session session, String ref, String membre, Predicate<Droits> seulement) {
        if (session.systeme()) {
            return NiveauAcces.WRITE;
        }
        NiveauAcces niveau = NiveauAcces.NONE;
        for (RoleSur role : rolesSur(session, ref)) {
            NiveauAcces duRole = Acces.niveauDe(role.droits(), membre);
            if (seulement.test(role.droits()) && duRole.compareTo(niveau) > 0) {
                niveau = duRole;
            }
        }
        return niveau;
    }

    public NiveauAcces niveauEntite(Session session, String ref, String membre) {
        return niveauEntite(session, ref, membre, droits -> true);
    }

    /**
     * Refus d'un chemin au-delà de son premier membre.
     *
     * @param chemin  le chemin jusqu'au membre refusé ({@code fournisseur.evaluation})
     * @param membre  le membre refusé
     * @param entite  le nom court de son entité
     * @param inconnu le membre n'existe pas (sinon : il n'est pas lisible)
     */
    public record RefusDeChemin(String chemin, String membre, String entite, boolean inconnu) {
    }

    /**
     * Suite d'un chemin au-delà de son premier membre ({@code fournisseur.evaluation}), contrôlée sur chaque
     * entité traversée par une relation vers un enregistrement (le premier membre est contrôlé par
     * l'appelant). Si la session a des rôles sur l'entité traversée, le membre doit y être lisible : par au
     * moins un de ces rôles, ou par chacun avec {@code partout} (agrégats). Sans rôle sur elle, seuls une
     * relation et l'attribut d'affichage sont admis : ce que montre déjà le {@code _display} d'une relation.
     * Portage de {@code suiteIllisible} du moteur de référence.
     *
     * @return le refus, ou {@code null} ({@code id} est toujours admis)
     */
    public RefusDeChemin suiteIllisible(Session session, String ref, String chemin, boolean partout) {
        String[] segments = chemin.split("\\.", -1);
        Entite depart = modele.entites().get(ref);
        Membre m = depart == null ? null : depart.membre(segments[0]);
        for (int i = 1; i < segments.length; i++) {
            if (m == null || !m.versUn()) {
                return null;
            }
            String cible = m.cible();
            Entite e = modele.entites().get(cible);
            String nom = segments[i];
            if (e == null || nom.equals(Magasin.ID)) {
                return null;
            }
            m = e.membre(nom);
            String jusque = String.join(".", java.util.Arrays.copyOfRange(segments, 0, i + 1));
            if (m == null || m.cache()) {
                return new RefusDeChemin(jusque, nom, e.nom(), true);
            }
            if (session.systeme()) {
                continue;
            }
            // Au-delà d'une relation vers une entité cloisonnée, rien ne se lit (décision 9b).
            if (cloisonnement.estCloisonnee(cible)) {
                return new RefusDeChemin(jusque, nom, e.nom(), false);
            }
            List<RoleSur> roles = rolesSur(session, cible);
            Predicate<RoleSur> lit = r -> Acces.niveauDe(r.droits(), nom) != NiveauAcces.NONE;
            boolean lisible = roles.isEmpty() ? m.estRelation() || nom.equals(e.affichage())
                    : partout ? roles.stream().allMatch(lit) : roles.stream().anyMatch(lit);
            if (!lisible) {
                return new RefusDeChemin(jusque, nom, e.nom(), false);
            }
        }
        return null;
    }

    /**
     * Structure d'un enregistrement d'une entité cloisonnée, telle que la lit la session (tâches ;
     * docs/conception-structure-des-taches.md).
     *
     * @param lien {@code { id, _display }}, ou {@code null} si l'enregistrement n'a pas de structure
     */
    public record StructureLue(Map<String, Object> lien) {
    }

    /**
     * Structure de l'enregistrement si la session la lit ; {@code null} si l'entité n'est pas cloisonnée, ou si un
     * membre du chemin n'est pas lisible : les droits sont ceux de {@code fields=demandeur.structure} sur la fiche.
     * Portage de {@code structureLisible} du moteur de référence. L'enregistrement est celui d'une tâche de la session :
     * elle en est donc approbatrice désignée, sans avoir à le redemander à la base.
     */
    public StructureLue structureLisible(Session session, Entite entite, Map<String, Object> enr) {
        List<String> chemin = cloisonnement.cheminDe(entite.ref());
        if (chemin == null || enr == null) {
            return null;
        }
        Membre premier = entite.membre(chemin.get(0));
        if (premier == null || premier.cache() || acces(session, entite, enr, () -> true).niveau(chemin.get(0)) == NiveauAcces.NONE
                || suiteIllisible(session, entite.ref(), String.join(".", chemin), false) != null) {
            return null;
        }
        String id = cloisonnement.structureDe(entite, enr);
        Entite structures = modele.entite(modele.organisation().entite());
        Map<String, Object> structure = id == null ? null : magasin.lire(structures, id);
        if (structure == null) {
            return new StructureLue(null);
        }
        Map<String, Object> lien = new LinkedHashMap<>();
        lien.put("id", structure.get(Magasin.ID));
        lien.put("_display", affichage(structures, structure));
        return new StructureLue(lien);
    }

    /** Lit ensemble ce que {@link #structureLisible} lira pour ces enregistrements d'une entité cloisonnée. */
    public void prechargerLesStructures(Entite entite, List<Map<String, Object>> enrs) {
        prechargerLesLiens(entite, enrs, List.of(String.join(".", cloisonnement.cheminDe(entite.ref()))));
    }

    /** Fonctionnalités ouvertes à la session par ses rôles. */
    public Set<String> fonctionnalitesDe(Session session) {
        Set<String> ouvertes = new LinkedHashSet<>();
        for (String role : session.roles()) {
            RoleModule definition = modele.rolesDeModule().get(role);
            if (definition != null) {
                ouvertes.addAll(definition.fonctionnalites());
            }
        }
        return ouvertes;
    }

    /** Refus {@code 403} quand la session n'a aucun droit sur l'entité. */
    Probleme sansAcces(Entite entite) {
        return Probleme.interdit("vous n'avez pas accès aux " + entite.pluriel().toLowerCase(Locale.ROOT));
    }

    // ---------------------------------------------------------------- valeurs

    /** Valeur vide : absente, chaîne vide ou liste vide. */
    static boolean vide(Object valeur) {
        return valeur == null || "".equals(valeur) || (valeur instanceof List<?> liste && liste.isEmpty());
    }

    /** Deux valeurs JSON s'écrivent-elles de la même façon ? (1 et 1.0 sont le même nombre) */
    static boolean memeJson(Object a, Object b) {
        return Json.ecrire(a).equals(Json.ecrire(b));
    }

    /** Texte d'une valeur dans un message, comme l'écrit le moteur de référence. */
    public static String texte(Object valeur) {
        if (valeur instanceof String chaine) {
            return chaine;
        }
        return Valeurs.estNombre(valeur) ? Nombres.ecrire(Nombres.decimal(valeur)) : String.valueOf(valeur);
    }
}
