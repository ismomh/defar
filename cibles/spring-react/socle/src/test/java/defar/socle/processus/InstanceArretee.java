package defar.socle.processus;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.Magasin;
import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotReaction;
import defar.socle.ilots.Ilots;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;

/**
 * Instance de production lancée dans un processus à part par {@link PannesDeLivraisonTest}, qui s'arrête net
 * ({@link Runtime#halt} : ni fermeture, ni annulation, comme une coupure de courant) au point demandé :
 * {@code apres-l-action}, {@code pendant-la-reaction}, ou {@code appel} (le test tue lui-même le processus pendant la
 * requête). Arguments : point, adresse JDBC du schéma, adresse du service ({@code appel}).
 */
final class InstanceArretee {

    static final int ARRET_VOULU = 77;

    private InstanceArretee() {
    }

    /**
     * Réaction au départ d'un agent : crée un enregistrement au code tiré au hasard. Deux exécutions pour un même
     * événement donneraient donc deux enregistrements, qu'aucune contrainte ne masquerait.
     */
    @Ilot("reservations:subscriptions.liberer-salles-agent-parti")
    static final class Temoin implements IlotReaction {

        private final Runnable apresEcriture;
        private final String visee;

        /** @param apresEcriture ce qui survient après l'écriture de la réaction, pour l'agent {@code visee} */
        Temoin(String visee, Runnable apresEcriture) {
            this.visee = visee;
            this.apresEcriture = apresEcriture;
        }

        @Override
        public void reagir(ContexteReaction contexte) {
            String matricule = (String) contexte.charge().get("matricule");
            contexte.donnees().creer("TypeSalle", Map.of("code", UUID.randomUUID().toString().substring(0, 13), "libelle", matricule));
            if (matricule.equals(visee)) {
                apresEcriture.run();
            }
        }
    }

    static Moteur moteur(Modele modele, javax.sql.DataSource source, Ilots ilots) {
        return new Moteur(modele, new Magasin(new JdbcTemplate(source), new DataSourceTransactionManager(source), modele), ilots,
                MoteurDeProcessus::new, null);
    }

    static Evenements evenements(Moteur moteur) {
        return ((MoteurDeProcessus) moteur.processus()).evenements();
    }

    /** Une action qui annonce le départ de deux agents, dans cet ordre, sans livrer. */
    static void annoncerDeuxDeparts(Moteur moteur) {
        moteur.transaction(() -> {
            evenements(moteur).emettre("rh-socle:AgentParti", Map.of("matricule", "A001", "structure", "ETU"), null);
            evenements(moteur).emettre("rh-socle:AgentParti", Map.of("matricule", "A002", "structure", "ETU"), null);
            return null;
        });
    }

    /** Une demande de fournitures commandée : l'appel au fournisseur est mis en file. */
    static void commander(Moteur moteur) {
        Entite entite = moteur.modele().entite("fournitures:DemandeFourniture");
        moteur.transaction(() -> {
            Map<String, Object> valeurs = new LinkedHashMap<>();
            valeurs.put("article", "Ramettes de papier");
            valeurs.put("quantite", 12);
            valeurs.put("dateBesoin", "2027-01-15");
            valeurs.put("service", "DAF");
            Map<String, Object> enr = moteur.ecriture().creerParLeSysteme(entite, valeurs);
            evenements(moteur).emettreDepuis("fournitures:DemandeCommandee", entite, enr, 0);
            return null;
        });
        evenements(moteur).livrer();
    }

    static Expediteur expediteur(Moteur moteur, String url) {
        String prefixe = "DEFAR_SERVICE__FOURNITURES__FOURNISSEUR";
        return new Expediteur(moteur, Map.of(prefixe + "__URL", url, prefixe + "__JETON", "jeton-d-essai", prefixe + "__HTTP_ADMIS", "oui")::get, 1);
    }

    public static void main(String[] args) {
        DriverManagerDataSource source = new DriverManagerDataSource(args[1]);
        if (args[0].equals("appel")) {
            Moteur moteur = moteur(Modeles.epreuvePrimitives(), source, new Ilots(List.of()));
            commander(moteur);
            expediteur(moteur, args[2]).envoyerUn();
            return; // le test a dû tuer ce processus avant
        }
        Runnable arret = () -> Runtime.getRuntime().halt(ARRET_VOULU);
        Moteur moteur = moteur(Modeles.gestionSalles(), source, new Ilots(List.of(new Temoin("A002", arret))));
        annoncerDeuxDeparts(moteur);
        if (args[0].equals("apres-l-action")) {
            arret.run();
        }
        evenements(moteur).livrer();
    }
}
