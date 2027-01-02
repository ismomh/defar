package defar.socle.moteur;

import java.util.List;
import java.util.Map;

import defar.socle.donnees.Fragment;
import defar.socle.donnees.Jointures;
import defar.socle.donnees.Requete;

/**
 * Ce que le moteur de données attend du workflow et des événements — les appels que
 * {@code src/execution/moteur.js} et {@code api.js} font à {@code workflow.js} et {@code evenements.js}.
 * Mis en œuvre par {@code defar.socle.processus.MoteurDeProcessus}.
 */
public interface Processus {

    // ---------------------------------------------------------------- lecture

    /** L'utilisateur est-il, ou a-t-il été, approbateur désigné d'un circuit de cet enregistrement ? */
    boolean estApprobateur(Session session, String entite, String id);

    /** Condition SQL « l'utilisateur est approbateur d'un circuit de cette ligne », ou {@code null} s'il ne l'est d'aucune. */
    Fragment conditionApprobateur(Session session, Requete requete);

    /** Même condition, que la base évalue sur les seules lignes parcourues, sans la calculer d'avance pour toute la table. */
    Fragment conditionApprobateurLigneALigne(Session session, Requete requete);

    /**
     * Transitions de l'enregistrement pour l'utilisateur : {@code { transitions, unavailable }}, celles qu'il
     * peut déclencher maintenant et le motif de chacune des autres ({@code { code, message, rule? }}).
     */
    Map<String, Object> transitionsPermises(Session session, String entite, Map<String, Object> enr, Acces acces);

    /**
     * Permissions d'un enregistrement neuf, à l'état initial ({@code _allowed} de {@code GET …/defaults}) :
     * {@code { transitions, unavailable }}, gardes non évaluées, transitions à approbation exclues.
     */
    Map<String, Object> transitionsALaCreation(Session session, String entite);

    /** La transition appartient-elle à un workflow de l'entité ? */
    boolean estTransition(String entite, String transition);

    /** Circuit d'approbation en cours tel que le voit l'utilisateur ({@code _approval}), ou {@code null}. */
    Map<String, Object> approbationEnCours(Session session, String entite, Map<String, Object> enr);

    /** Identifiants de connexion dont une décision est attendue sur l'enregistrement. */
    List<String> attendus(String id);

    /**
     * Expression du filtre d'une partie à implémenter que le moteur de workflow fournit lui-même
     * ({@code business-lifecycle:rules.awaitingDecision}) ; {@code null} si ce n'en est pas une.
     */
    Object filtreIntegre(String element, Session session);

    /** Le moteur de workflow fournit-il lui-même cette partie à implémenter ? */
    boolean fournit(String element);

    // ---------------------------------------------------------------- écriture (dans la transaction en cours)

    /** Ouvre les circuits des transitions soumises à approbation qui partent de l'état de l'enregistrement. */
    void ouvrirCircuits(String entite, String id, Session session, boolean chargement);

    /**
     * Ferme les circuits ouverts de l'enregistrement que {@code suppression} supprime : l'historique consigne leur
     * clôture à son nom, {@code closedBy} « deleted », avec les {@code roles} qui lui permettent de supprimer.
     */
    void fermerCircuits(String entite, String id, String statut, Session suppression, List<String> roles);

    /**
     * Historique : création d'un enregistrement, dans la transaction de la création (rien pour une entité sans
     * cycle de vie, ni pendant un chargement de données) ; {@code roles} : ceux qui la permettent.
     */
    void consignerCreation(String entite, String id, Session session, List<String> roles);

    /**
     * Historique d'une création par une reprise de données (docs/conception-reprise.md, section 8) : entrée
     * {@code created} de source {@code import}, avec la reprise, son libellé, le lot et l'état écrit ; rien pour une
     * entité sans cycle de vie.
     */
    void consignerReprise(String entite, String id, Session session, String reprise, String libelle, String lot, List<String> roles);

    /**
     * Ouvre sans bruit les circuits d'un enregistrement repris ({@code openCircuits}) : ouverts par l'opérateur, l'auteur
     * d'origine déclaré par le fichier ({@code auteurDeclare}) écarté des approbateurs avec lui, sans notification
     * (docs/conception-reprise.md, décision 6).
     */
    void ouvrirCircuitsALaReprise(String entite, String id, Session session, String auteurDeclare);

    /**
     * Ouvre, sans notification, les circuits d'un enregistrement qu'une mise à jour a déplacé d'un état retiré, ou dont
     * elle fait recommencer le circuit (docs/conception-mise-a-jour.md, M7 et M8) ; {@code auteur}, celui de la demande, et
     * {@code auteurDeclare}, celui d'une reprise de données, sont écartés des approbateurs.
     */
    void ouvrirCircuitsDeLaMiseAJour(String entite, String id, String auteur, String auteurDeclare);

    /**
     * Les circuits qu'ouvrirait une reprise sur l'enregistrement s'ouvriraient-ils sans passage automatique ?
     * {@code null}, ou {@code circuit-franchi}, ou {@code circuit-sans-approbateur}.
     */
    String previsionDesCircuits(String entite, Map<String, Object> enr, Session session, String auteurDeclare);

    /** Nombre d'entrées d'historique par enregistrement d'une entité (identifiant → nombre), dans la transaction en cours. */
    Map<String, Integer> nombresDEntrees(String entite);

    /**
     * Déclenche une transition sur l'enregistrement qui vient d'être créé, dans la transaction de la
     * création, sans livrer les événements ({@code POST …?transition=t}).
     */
    void declencherALaCreation(Session session, String entite, Map<String, Object> enr, String transition);

    /** Émet les événements du cycle de vie ({@code created}, {@code updated}, {@code deleted}) ; {@code personne} : qui a fait le geste. */
    void cycleDeVie(String entite, String quoi, Map<String, Object> avant, Map<String, Object> apres, Session personne);

    /** Une fiche de plus créée, modifiée ou supprimée : compte pour l'action métier en cours, s'il y en a une. */
    void compter();

    // ---------------------------------------------------------------- après la transaction

    /** Livre les événements émis, jusqu'au repos. */
    void livrer();

    /** Traite les échéances des circuits (relances, escalades) après un changement d'horloge. */
    void echeances();

    // ---------------------------------------------------------------- API

    /** Déclenche une transition (corps : {@code values}, {@code _version}). */
    void declencher(Session session, String entite, String id, String transition, Map<String, Object> corps);

    /**
     * Validation à blanc d'une transition : les contrôles de {@link #declencher}, puis tout est annulé.
     * Rend les erreurs de validation (422) ; les autres refus remontent.
     */
    List<Map<String, Object>> verifierTransition(Session session, String entite, String id, String transition, Map<String, Object> corps);

    /** L'entité a-t-elle un historique des actes, c'est-à-dire un cycle de vie ? */
    boolean aUnHistorique(String entite);

    /**
     * Historique d'un enregistrement servi à l'utilisateur ({@code GET …/{id}/_history}) : {@code { items, page, size,
     * total }}, permis à qui lit l'enregistrement ; {@code 404} pour une entité sans cycle de vie.
     */
    Map<String, Object> historique(Session session, String entite, String id, String page, String taille, String ordre, String sortes);

    /**
     * Étapes décidées des circuits de l'entité (accord ou refus), à joindre à ses enregistrements
     * (docs/contrat-api.md, « Délais par étape ») ; {@code null} pour une entité sans circuit.
     */
    Jointures.Elements etapesDecidees(String entite);

    /** Les mêmes, lues pour ces enregistrements : valeurs de chaque membre, par identifiant, dans l'ordre des décisions. */
    Map<String, List<Map<String, Object>>> lireLesEtapesDecidees(String entite, List<String> ids);

    /** Mode essai : toutes les entrées de l'historique, sans contrôle de droits, même d'un enregistrement supprimé. */
    List<Map<String, Object>> observerHistorique(String entite, String id);

    // ---------------------------------------------------------------- documents d'un enregistrement

    /**
     * Document rendu à la demande.
     *
     * @param valeurs valeurs canoniques ({@code defar-document-valeurs/1})
     * @param pdf     octets du PDF, ou {@code null} quand seules les valeurs sont demandées ({@code format=values})
     * @param nom     nom du fichier ({@code <nom>.pdf})
     */
    record Document(Map<String, Object> valeurs, byte[] pdf, String nom) {
    }

    /** Le modèle déclare-t-il au moins un document ? */
    boolean avecDocuments();

    /** Noms courts des documents que la session obtient à la demande sur un enregistrement ({@code _allowed.documents}). */
    List<String> documentsPermis(Session session, String entite, Acces acces);

    /**
     * Document à la demande ({@code GET …/{id}/_documents/{nom}}) : 404 si l'enregistrement n'est pas visible, 403 si
     * aucun rôle qui cite le document ne le voit lui-même ; rien n'est conservé.
     */
    Document documentALaDemande(Session session, String entite, String id, String nom, boolean seulementLesValeurs);

    /** Vérification d'un document figé par son code ({@code GET /api/documents/verification/{code}}). */
    Map<String, Object> verifierDocument(Session session, String code);

    /**
     * Mode essai : valeurs canoniques d'un document, sans contrôle de droits ({@code { valeurs }} ou {@code { erreur }}) ;
     * {@code produit} lit celles jointes au document figé.
     */
    Map<String, Object> observerDocument(String entite, String id, String nom, boolean produit);

    // ---------------------------------------------------------------- remplacement d'un approbateur absent

    /** Un circuit du modèle admet-il un remplaçant ({@code delegation/1}) ? */
    boolean avecRemplacements();

    /** Clé {@code replacements} de {@code /api/meta/app} : modules concernés, et ceux que l'utilisateur gère. */
    Map<String, Object> metaRemplacements(Session session);

    /** Remplacements donnés et reçus par l'utilisateur, ou ceux des modules qu'il gère ({@code scope=managed}), paginés. */
    Map<String, Object> remplacements(Session session, Map<String, String> requete);

    /** Personnes de l'annuaire qu'un circuit admettrait comme remplaçant ({@code q}, {@code modules}, {@code role}). */
    Map<String, Object> candidatsAuRemplacement(Session session, Map<String, String> requete);

    /** Nomme un remplaçant pour une période ; rend le remplacement déclaré. */
    Map<String, Object> declarerRemplacement(Session session, Object corps);

    /** Met fin à un remplacement en cours ou à venir ; le rend arrêté. */
    Map<String, Object> arreterRemplacement(Session session, String id);

    /** Étapes d'approbation qui attendent une décision de l'utilisateur, les plus anciennes d'abord. */
    List<Map<String, Object>> taches(Session session);

    /** Ajoute à chaque tâche d'une page la structure de son enregistrement, quand la session la lit. */
    List<Map<String, Object>> avecStructures(Session session, List<Map<String, Object>> taches);

    /** Nombre d'étapes que rend {@link #taches}. */
    int nombreDeTaches(Session session);

    /** Notifications de l'utilisateur, les plus récentes d'abord : {@code nombre} au plus, après les {@code debut} premières. */
    List<Map<String, Object>> notifications(Session session, boolean nonLues, int nombre, long debut);

    int nombreDeNotifications(Session session, boolean nonLues);

    /**
     * Lit en une requête les circuits en cours de plusieurs enregistrements, avant de les présenter (page d'une liste).
     * Gardés jusqu'à la première écriture de la transaction.
     */
    void prechargerLesCircuits(List<String> ids);

    /** Une notification de l'utilisateur, tous canaux ; {@code 404} si elle est à un autre. */
    Map<String, Object> notification(Session session, String idNotification);

    void marquerLue(Session session, String idNotification);

    /** Mode essai : émet un événement comme le ferait un tiers ; rend son identifiant. */
    String emettre(String evenement, Map<String, Object> charge, String enregistrement);

    /** Mode essai : journal ({@code evenements}, {@code notifications}, {@code courriels}, {@code echecs}, {@code appels}), dans l'ordre d'écriture. */
    List<Map<String, Object>> journal(String nom);

    // ---------------------------------------------------------------- primitives d'exécution

    /** Initialise l'état des minuteurs qui n'en ont pas (démarrage en production), sans exécution. */
    default void installer() {
    }

    /**
     * Fin de la réinitialisation de l'essai : simulations des services (celles du jeu d'essai, puis celles données
     * par opération par-dessus), puis initialisation des minuteurs à l'instant de l'horloge.
     */
    default void reinitialiserProcessus(Map<String, Map<String, Object>> simulations) {
    }

    /** État des minuteurs ({@code GET /api/essai/minuteurs}) : {@code { id, last, next, runs }}, dans l'ordre du modèle. */
    default List<Map<String, Object>> minuteurs() {
        return List.of();
    }
}
