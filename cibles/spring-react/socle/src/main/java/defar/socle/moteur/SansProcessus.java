package defar.socle.moteur;

import java.util.List;
import java.util.Map;

import defar.socle.donnees.Fragment;
import defar.socle.donnees.Requete;

/**
 * Application sans moteur de workflow ni d'événements : aucun circuit d'approbation n'existe, rien n'est
 * émis ni notifié, et une transition est refusée. Tient lieu de {@link Processus} tant que le workflow et
 * les événements ne sont pas portés.
 */
public final class SansProcessus implements Processus {

    @Override
    public boolean estApprobateur(Session session, String entite, String id) {
        return false;
    }

    @Override
    public Fragment conditionApprobateur(Session session, Requete requete) {
        return null;
    }

    @Override
    public List<String> transitionsPossibles(Session session, String entite, Map<String, Object> enr, Acces acces) {
        return List.of();
    }

    @Override
    public Map<String, Object> approbationEnCours(Session session, String entite, String id) {
        return null;
    }

    @Override
    public List<String> attendus(String id) {
        return List.of();
    }

    @Override
    public Object filtreIntegre(String element, Session session) {
        return null;
    }

    @Override
    public void ouvrirCircuits(String entite, String id, Session session, boolean chargement) {
        // aucun circuit sans moteur de workflow
    }

    @Override
    public void fermerCircuits(String entite, String id, String statut) {
        // aucun circuit sans moteur de workflow
    }

    @Override
    public void cycleDeVie(String entite, String quoi, Map<String, Object> avant, Map<String, Object> apres) {
        // aucun événement sans moteur d'événements
    }

    @Override
    public void livrer() {
        // rien n'a été émis
    }

    @Override
    public void echeances() {
        // aucun circuit, aucune échéance
    }

    @Override
    public void declencher(Session session, String entite, String id, String transition, Map<String, Object> corps) {
        throw absent("les transitions");
    }

    @Override
    public List<Map<String, Object>> taches(Session session) {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> notifications(Session session, boolean nonLues) {
        return List.of();
    }

    @Override
    public void marquerLue(Session session, String idNotification) {
        throw Probleme.introuvable("notification inconnue");
    }

    @Override
    public String emettre(String evenement, Map<String, Object> charge, String enregistrement) {
        throw absent("les événements");
    }

    @Override
    public List<Map<String, Object>> journal(String nom) {
        return List.of();
    }

    private static Probleme absent(String quoi) {
        return new Probleme(500, "not-implemented", "cette application n'a pas de moteur de processus : " + quoi + " ne sont pas disponibles");
    }
}
