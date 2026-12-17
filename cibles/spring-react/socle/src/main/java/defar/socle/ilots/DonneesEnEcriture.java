package defar.socle.ilots;

import java.util.Map;

/**
 * Accès aux données des réactions et des API : en plus de la lecture, les écritures, faites au nom du
 * système (sans contrôle de droits ni d'état modifiable) mais validées comme toute écriture. Elles
 * rejoignent la transaction de la partie qui les fait.
 */
public interface DonneesEnEcriture extends Donnees {

    /** Crée un enregistrement et le rend (vue complète). */
    Map<String, Object> creer(String entite, Map<String, Object> valeurs);

    /** Modifie un enregistrement et le rend. */
    Map<String, Object> modifier(String entite, String id, Map<String, Object> valeurs);

    void supprimer(String entite, String id);

    /** Déclenche une transition au nom du système et rend l'enregistrement. */
    Map<String, Object> transition(String entite, String id, String transition, Map<String, Object> valeurs);

    default Map<String, Object> transition(String entite, String id, String transition) {
        return transition(entite, id, transition, Map.of());
    }
}
