package defar.socle.processus;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import defar.socle.donnees.Fragment;
import defar.socle.donnees.Jointures;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.moteur.Acces;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Processus;
import defar.socle.moteur.Session;

/**
 * Workflow, approbations, événements et notifications sur PostgreSQL : la mise en œuvre de
 * {@link Processus} que le moteur reçoit à sa construction ({@code new Moteur(…, MoteurDeProcessus::new, …)}).
 * Les écritures rejoignent la transaction de l'action en cours ; la livraison des événements et le
 * traitement des échéances ouvrent les leurs.
 */
public final class MoteurDeProcessus implements Processus {

    private static final Logger JOURNAL = LoggerFactory.getLogger(MoteurDeProcessus.class);

    /** Règle de filtre que le moteur de workflow fournit : les enregistrements qui attendent une décision de l'utilisateur. */
    public static final String EN_ATTENTE_DE_DECISION = "business-lifecycle:rules.awaitingDecision";
    /** Parties à implémenter que le moteur de workflow fournit lui-même. */
    public static final Set<String> ILOTS_INTEGRES = Set.of(EN_ATTENTE_DE_DECISION);

    private final Moteur moteur;
    private final MoteurDeWorkflow workflow;
    private final Evenements evenements;
    private final Notifications notifications;
    private final Courriels courriels;
    private final Minuteurs minuteurs;
    private final Appels appels;
    private final Historique historique;
    private final Documents documents;
    private final Remplacements remplacements;
    private final Actions actions;
    /** Conservation des appels réussis avant leur purge ({@code DEFAR_APPELS_CONSERVATION}, 30 jours par défaut). */
    private volatile long conservationDesAppelsMs = 30L * 86_400_000;

    public MoteurDeProcessus(Moteur moteur) {
        this.moteur = moteur;
        this.courriels = new Courriels(moteur);
        this.notifications = new Notifications(moteur, courriels);
        this.evenements = new Evenements(moteur, notifications);
        Workflows workflows = new Workflows(moteur.modele());
        this.historique = new Historique(moteur, workflows, moteur.magasin().jdbc());
        this.documents = new Documents(moteur, historique);
        this.remplacements = new Remplacements(moteur, workflows, notifications);
        this.actions = new Actions(moteur, workflows);
        this.workflow = new MoteurDeWorkflow(moteur, workflows, new Approbations(moteur.magasin().jdbc()), evenements, notifications, historique,
                documents, remplacements, actions);
        remplacements.brancher(workflow);
        actions.brancher(workflow);
        this.minuteurs = new Minuteurs(moteur, evenements);
        this.appels = new Appels(moteur, evenements);
        evenements.brancher(workflow, appels, actions);
    }

    Appels appels() {
        return appels;
    }

    Notifications notifications() {
        return notifications;
    }

    Courriels courriels() {
        return courriels;
    }

    Evenements evenements() {
        return evenements;
    }

    Minuteurs lesMinuteurs() {
        return minuteurs;
    }

    /** Durée de conservation des appels réussis, avant leur purge par la reprise périodique. */
    public void reglerConservationDesAppels(java.time.Duration conservation) {
        this.conservationDesAppelsMs = conservation.toMillis();
    }

    // ---------------------------------------------------------------- lecture

    @Override
    public boolean estApprobateur(Session session, String entite, String id) {
        return workflow.estApprobateur(session, entite, id);
    }

    @Override
    public Fragment conditionApprobateur(Session session, Requete requete) {
        return workflow.conditionApprobateur(session, requete);
    }

    @Override
    public Fragment conditionApprobateurLigneALigne(Session session, Requete requete) {
        return workflow.conditionApprobateurLigneALigne(session, requete);
    }

    @Override
    public Map<String, Object> transitionsPermises(Session session, String entite, Map<String, Object> enr, Acces acces) {
        return workflow.transitionsPermises(session, entite, enr, acces);
    }

    @Override
    public Map<String, Object> approbationEnCours(Session session, String entite, Map<String, Object> enr) {
        return workflow.approbationEnCours(session, entite, enr);
    }

    @Override
    public void prechargerLesCircuits(List<String> ids) {
        workflow.prechargerLesCircuits(ids);
    }

    @Override
    public List<String> attendus(String id) {
        return workflow.attendus(id);
    }

    @Override
    public Map<String, Object> transitionsALaCreation(Session session, String entite) {
        return workflow.transitionsALaCreation(session, entite);
    }

    @Override
    public boolean estTransition(String entite, String transition) {
        return workflow.estTransition(entite, transition);
    }

    @Override
    public Object filtreIntegre(String element, Session session) {
        if (!EN_ATTENTE_DE_DECISION.equals(element)) {
            return null;
        }
        return Map.of("in", List.of(Map.of("var", "id"), workflow.enAttenteDe(session)));
    }

    @Override
    public boolean fournit(String element) {
        return ILOTS_INTEGRES.contains(element);
    }

    // ---------------------------------------------------------------- documents

    @Override
    public boolean avecDocuments() {
        return documents.avecDocuments();
    }

    @Override
    public List<String> documentsPermis(Session session, String entite, Acces acces) {
        return documents.permis(session, entite, acces);
    }

    @Override
    public Document documentALaDemande(Session session, String entite, String id, String nom, boolean seulementLesValeurs) {
        Documents.Rendu rendu = documents.aLaDemande(session, entite, id, nom, seulementLesValeurs);
        return new Document(rendu.valeurs(), rendu.pdf(), rendu.nom());
    }

    @Override
    public Map<String, Object> verifierDocument(Session session, String code) {
        return documents.verifier(session, code);
    }

    @Override
    public Map<String, Object> observerDocument(String entite, String id, String nom, boolean produit) {
        return documents.observer(entite, id, nom, produit);
    }

    // ---------------------------------------------------------------- remplacements

    @Override
    public boolean avecRemplacements() {
        return remplacements.presents();
    }

    @Override
    public Map<String, Object> metaRemplacements(Session session) {
        return remplacements.meta(session);
    }

    @Override
    public Map<String, Object> remplacements(Session session, Map<String, String> requete) {
        return moteur.transaction(() -> remplacements.lister(session, requete));
    }

    @Override
    public Map<String, Object> candidatsAuRemplacement(Session session, Map<String, String> requete) {
        return moteur.transaction(() -> remplacements.candidats(session, requete));
    }

    @Override
    public Map<String, Object> declarerRemplacement(Session session, Object corps) {
        return moteur.transaction(() -> remplacements.declarer(session, corps));
    }

    @Override
    public Map<String, Object> arreterRemplacement(Session session, String id) {
        return moteur.transaction(() -> remplacements.arreter(session, id));
    }

    // ---------------------------------------------------------------- écriture

    @Override
    public void ouvrirCircuits(String entite, String id, Session session, boolean chargement) {
        workflow.ouvrirCircuits(entite, id, session, chargement, 0, false, null);
    }

    @Override
    public void fermerCircuits(String entite, String id, String statut, Session suppression, List<String> roles) {
        workflow.fermerCircuits(id, statut, null, Session.SYSTEME, suppression, roles);
    }

    @Override
    public void consignerCreation(String entite, String id, Session session, List<String> roles) {
        historique.creation(entite, id, session, roles);
    }

    @Override
    public void consignerReprise(String entite, String id, Session session, String reprise, String libelle, String lot, List<String> roles) {
        historique.reprise(entite, id, session, reprise, libelle, lot, roles);
    }

    @Override
    public void ouvrirCircuitsALaReprise(String entite, String id, Session session, String auteurDeclare) {
        workflow.ouvrirCircuits(entite, id, session, true, 0, false, null, auteurDeclare);
    }

    @Override
    public void ouvrirCircuitsDeLaMiseAJour(String entite, String id, String auteur, String auteurDeclare) {
        workflow.ouvrirCircuits(entite, id, Session.SYSTEME, true, 0, true, auteur, auteurDeclare);
    }

    @Override
    public String previsionDesCircuits(String entite, Map<String, Object> enr, Session session, String auteurDeclare) {
        return workflow.previsionDesCircuits(entite, enr, session.systeme() ? null : session.login(), auteurDeclare);
    }

    @Override
    public Map<String, Integer> nombresDEntrees(String entite) {
        return historique.nombresDEntrees(entite);
    }

    @Override
    public void declencherALaCreation(Session session, String entite, Map<String, Object> enr, String transition) {
        workflow.declencherALaCreation(session, entite, enr, transition);
    }

    @Override
    public void cycleDeVie(String entite, String quoi, Map<String, Object> avant, Map<String, Object> apres, Session personne) {
        Runnable emission = () -> evenements.cycleDeVie(entite, quoi, avant, apres, personne);
        if (quoi.equals("created")) {
            actions.pendant((String) apres.get(Magasin.ID), null, emission); // ses circuits ne sont pas encore ouverts
        } else {
            emission.run();
        }
    }

    @Override
    public void compter() {
        actions.compter();
    }

    // ---------------------------------------------------------------- après la transaction

    @Override
    public void livrer() {
        evenements.livrer();
    }

    /**
     * Échéances (docs/execution.md, « Échéances » et « Passage à l'essai ») : les remplacements qui commencent, puis un circuit par transaction, pris
     * sans attendre ({@code SKIP LOCKED}). Un circuit dont le traitement échoue est annulé seul et journalisé ;
     * les autres passent. Puis les minuteurs : à l'essai, recalage si l'horloge a reculé, puis minuteurs échus ;
     * en production, minuteurs échus, appels au bail expiré et purge des appels réussis anciens. Puis la
     * livraison de tous les événements en attente (à l'essai, avec les tentatives d'appel dues), et la première
     * erreur est relevée (la reprise périodique la journalise, le passage suivant réessaie le circuit).
     */
    @Override
    public void echeances() {
        RuntimeException premiere = null;
        for (String debut : moteur.transaction(remplacements::debutsAAnnoncer)) {
            try {
                moteur.transaction(() -> {
                    remplacements.annoncerLeDebut(debut);
                    return null;
                });
            } catch (RuntimeException e) {
                JOURNAL.error("Échéances : l'annonce du remplacement {} est en échec, elle est laissée au passage suivant", debut, e);
                premiere = e;
            }
        }
        for (String circuit : moteur.transaction(workflow::circuitsOuverts)) {
            try {
                moteur.magasin().transactionRejouee(() -> {
                    workflow.echeance(circuit);
                    return null;
                });
            } catch (RuntimeException e) {
                JOURNAL.error("Échéances : le circuit {} est en échec, il est laissé au passage suivant ; les autres suivent", circuit, e);
                if (premiere == null) {
                    premiere = e;
                } else {
                    premiere.addSuppressed(e);
                }
            }
        }
        if (moteur.modeEssai()) {
            minuteurs.recaler();
            minuteurs.passer();
        } else {
            minuteurs.passer();
            try {
                appels.reprendreLesBauxExpires();
            } catch (RuntimeException e) {
                JOURNAL.warn("Appels sortants : reprise des baux expirés interrompue, reprise au passage suivant", e);
            }
            try {
                appels.purger(conservationDesAppelsMs);
            } catch (RuntimeException e) {
                JOURNAL.warn("Appels sortants : purge interrompue, reprise au passage suivant", e);
            }
        }
        try {
            evenements.rejouerLesEchecs();
        } catch (RuntimeException e) {
            JOURNAL.warn("Rejeu des réactions en échec interrompu, reprise au passage suivant", e);
        }
        evenements.livrerTout();
        if (premiere != null) {
            throw premiere;
        }
    }

    @Override
    public void installer() {
        minuteurs.initialiser();
    }

    @Override
    public void reinitialiserProcessus(Map<String, Map<String, Object>> simulations) {
        appels.simuler(simulations);
        minuteurs.initialiser();
    }

    @Override
    public List<Map<String, Object>> minuteurs() {
        return moteur.transaction(minuteurs::etat);
    }

    // ---------------------------------------------------------------- API

    @Override
    public void declencher(Session session, String entite, String id, String transition, Map<String, Object> corps) {
        moteur.transactionRejouee(() -> {
            workflow.declencher(session, entite, id, transition, corps);
            return null;
        });
        evenements.livrer();
    }

    @Override
    public List<Map<String, Object>> verifierTransition(Session session, String entite, String id, String transition, Map<String, Object> corps) {
        // Rien n'est livré : les événements émis sont annulés avec le reste.
        return moteur.transactionRejouee(() -> moteur.magasin().essayer(() -> {
            try {
                workflow.declencher(session, entite, id, transition, corps);
                return List.<Map<String, Object>>of();
            } catch (Probleme probleme) {
                if (!probleme.code().equals(Probleme.VALIDATION)) {
                    throw probleme;
                }
                return probleme.erreurs();
            }
        }));
    }

    @Override
    public Jointures.Elements etapesDecidees(String entite) {
        return historique.etapesDecidees(entite);
    }

    @Override
    public Map<String, List<Map<String, Object>>> lireLesEtapesDecidees(String entite, List<String> ids) {
        return historique.lireLesEtapesDecidees(entite, ids);
    }

    @Override
    public boolean aUnHistorique(String entite) {
        return historique.aUnCycleDeVie(entite);
    }

    @Override
    public Map<String, Object> historique(Session session, String entite, String id, String page, String taille, String ordre, String sortes) {
        return moteur.transaction(() -> historique.lire(session, entite, id, page, taille, ordre, sortes));
    }

    @Override
    public List<Map<String, Object>> observerHistorique(String entite, String id) {
        return moteur.transaction(() -> historique.observer(entite, id));
    }

    @Override
    public List<Map<String, Object>> taches(Session session) {
        return moteur.transaction(() -> workflow.taches(session));
    }

    @Override
    public List<Map<String, Object>> avecStructures(Session session, List<Map<String, Object>> taches) {
        return moteur.transaction(() -> workflow.avecStructures(session, taches));
    }

    @Override
    public int nombreDeTaches(Session session) {
        return moteur.transaction(() -> workflow.nombreDeTaches(session));
    }

    @Override
    public List<Map<String, Object>> notifications(Session session, boolean nonLues, int nombre, long debut) {
        return notifications.de(session, nonLues, nombre, debut);
    }

    @Override
    public int nombreDeNotifications(Session session, boolean nonLues) {
        return notifications.nombre(session, nonLues);
    }

    @Override
    public Map<String, Object> notification(Session session, String idNotification) {
        return notifications.lire(session, idNotification);
    }

    @Override
    public void marquerLue(Session session, String idNotification) {
        notifications.marquerLue(session, idNotification);
    }

    @Override
    public String emettre(String evenement, Map<String, Object> charge, String enregistrement) {
        return evenements.emettre(evenement, charge, enregistrement);
    }

    @Override
    public List<Map<String, Object>> journal(String nom) {
        return switch (nom) {
            case "evenements" -> evenements.journal();
            case "notifications" -> notifications.journal();
            case "courriels" -> courriels.journal();
            case "echecs" -> evenements.echecs();
            case "appels" -> appels.journal();
            default -> throw new IllegalArgumentException("journal inconnu : " + nom);
        };
    }
}
