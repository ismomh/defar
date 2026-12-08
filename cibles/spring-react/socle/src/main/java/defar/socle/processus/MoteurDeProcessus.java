package defar.socle.processus;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import defar.socle.donnees.Fragment;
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

    public MoteurDeProcessus(Moteur moteur) {
        this.moteur = moteur;
        this.notifications = new Notifications(moteur);
        this.evenements = new Evenements(moteur, notifications);
        this.workflow = new MoteurDeWorkflow(moteur, new Workflows(moteur.modele()), new Approbations(moteur.magasin().jdbc()), evenements, notifications);
    }

    // ---------------------------------------------------------------- lecture

    @Override
    public boolean estApprobateur(Session session, String entite, String id) {
        return workflow.estApprobateur(session, id);
    }

    @Override
    public Fragment conditionApprobateur(Session session, Requete requete) {
        return workflow.conditionApprobateur(session, requete);
    }

    @Override
    public Map<String, Object> transitionsPermises(Session session, String entite, Map<String, Object> enr, Acces acces) {
        return workflow.transitionsPermises(session, entite, enr, acces);
    }

    @Override
    public Map<String, Object> approbationEnCours(Session session, String entite, String id) {
        return workflow.approbationEnCours(session, id);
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

    // ---------------------------------------------------------------- écriture

    @Override
    public void ouvrirCircuits(String entite, String id, Session session, boolean chargement) {
        workflow.ouvrirCircuits(entite, id, session, chargement, 0, false, null);
    }

    @Override
    public void fermerCircuits(String entite, String id, String statut) {
        workflow.fermerCircuits(id, statut, null, Session.SYSTEME);
    }

    @Override
    public void declencherALaCreation(Session session, String entite, Map<String, Object> enr, String transition) {
        workflow.declencherALaCreation(session, entite, enr, transition);
    }

    @Override
    public void cycleDeVie(String entite, String quoi, Map<String, Object> avant, Map<String, Object> apres) {
        evenements.cycleDeVie(entite, quoi, avant, apres);
    }

    // ---------------------------------------------------------------- après la transaction

    @Override
    public void livrer() {
        evenements.livrer();
    }

    /**
     * Échéances (docs/execution.md, « Échéances ») : un circuit par transaction, pris sans attendre
     * ({@code SKIP LOCKED}). Un circuit dont le traitement échoue est annulé seul et journalisé ; les autres
     * passent, leurs événements sont livrés, puis la première erreur est relevée (la reprise périodique la
     * journalise, le passage suivant réessaie le circuit).
     */
    @Override
    public void echeances() {
        RuntimeException premiere = null;
        for (String circuit : moteur.transaction(workflow::circuitsOuverts)) {
            try {
                moteur.transaction(() -> {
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
        evenements.livrer();
        if (premiere != null) {
            throw premiere;
        }
    }

    // ---------------------------------------------------------------- API

    @Override
    public void declencher(Session session, String entite, String id, String transition, Map<String, Object> corps) {
        moteur.transaction(() -> {
            workflow.declencher(session, entite, id, transition, corps);
            return null;
        });
        evenements.livrer();
    }

    @Override
    public List<Map<String, Object>> verifierTransition(Session session, String entite, String id, String transition, Map<String, Object> corps) {
        // Rien n'est livré : les événements émis sont annulés avec le reste.
        return moteur.transaction(() -> moteur.magasin().essayer(() -> {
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
    public List<Map<String, Object>> taches(Session session) {
        return moteur.transaction(() -> workflow.taches(session));
    }

    @Override
    public List<Map<String, Object>> notifications(Session session, boolean nonLues) {
        return notifications.de(session, nonLues);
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
            case "echecs" -> evenements.echecs();
            default -> throw new IllegalArgumentException("journal inconnu : " + nom);
        };
    }
}
