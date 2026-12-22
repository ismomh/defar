package defar.socle.processus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Circuit d'approbation ouvert sur un enregistrement (une ligne de {@code defar_approbation}, un élément
 * de {@code _approvals} dans le moteur de référence). Il se modifie en mémoire, puis s'enregistre par
 * {@link Approbations#enregistrer}.
 */
final class Approbation {

    static final String OUVERTE = "open";

    final String id;
    final String entite;
    final String enregistrement;
    final String workflow;
    final String transition;
    final String circuit;
    /** Auteur de la demande (écarté des approbateurs), ou {@code null} (système, chargement de données). */
    final String ouvertePar;
    final String ouverteLe;
    final List<Etape> etapes;
    /**
     * Auteur d'origine déclaré par le fichier d'une reprise de données ({@code openCircuits.author}), écarté des
     * approbateurs comme l'auteur de la demande ; {@code null} hors d'une reprise (docs/conception-reprise.md, décision 6).
     */
    String auteurDeclare;
    /**
     * Version dont le circuit suit encore la définition ({@code formerCircuits} du modèle), ou {@code null} pour celle de
     * la version servie (docs/conception-mise-a-jour.md, M7). Écrite par la migration seule.
     */
    String definition;
    String statut;
    String closePar;
    String closeLe;

    /** Étape du circuit, au même rang que dans sa définition. */
    static final class Etape {

        static final String EN_ATTENTE = "waiting";
        static final String OUVERTE = "pending";
        static final String APPROUVEE = "approved";
        static final String PASSEE = "skipped";
        static final String REJETEE = "rejected";
        static final String ANNULEE = "cancelled";

        final String libelle;
        String statut = EN_ATTENTE;
        List<String> approbateurs = new ArrayList<>();
        String ouverteLe;
        String par;
        /** Personne à la place de laquelle {@link #par} a décidé, ou {@code null} : en son nom. */
        String pour;
        String le;
        int relances;
        boolean escaladee;

        Etape(String libelle) {
            this.libelle = libelle;
        }

        /** L'étape attend-elle une décision de cet utilisateur ? */
        boolean attend(String login) {
            return OUVERTE.equals(statut) && login != null && approbateurs.contains(login);
        }

        boolean enCours() {
            return OUVERTE.equals(statut) || EN_ATTENTE.equals(statut);
        }

        /** Forme enregistrée (et celle du moteur de référence). */
        Map<String, Object> enJson() {
            Map<String, Object> json = new LinkedHashMap<>();
            json.put("label", libelle);
            json.put("status", statut);
            json.put("approvers", approbateurs);
            json.put("openedAt", ouverteLe);
            json.put("by", par);
            if (pour != null) {
                json.put("onBehalfOf", pour);
            }
            json.put("at", le);
            json.put("reminders", relances);
            json.put("escalated", escaladee);
            return json;
        }

        static Etape deJson(Map<String, Object> json) {
            Etape etape = new Etape((String) json.get("label"));
            etape.statut = (String) json.get("status");
            etape.approbateurs = new ArrayList<>(Workflows.textes(json.get("approvers")));
            etape.ouverteLe = (String) json.get("openedAt");
            etape.par = (String) json.get("by");
            etape.pour = (String) json.get("onBehalfOf");
            etape.le = (String) json.get("at");
            etape.relances = json.get("reminders") instanceof Number n ? n.intValue() : 0;
            etape.escaladee = Boolean.TRUE.equals(json.get("escalated"));
            return etape;
        }
    }

    Approbation(String id, String entite, String enregistrement, String workflow, String transition, String circuit, String statut,
            String ouvertePar, String ouverteLe, String closePar, String closeLe, List<Etape> etapes) {
        this.id = id;
        this.entite = entite;
        this.enregistrement = enregistrement;
        this.workflow = workflow;
        this.transition = transition;
        this.circuit = circuit;
        this.statut = statut;
        this.ouvertePar = ouvertePar;
        this.ouverteLe = ouverteLe;
        this.closePar = closePar;
        this.closeLe = closeLe;
        this.etapes = etapes;
    }
}
