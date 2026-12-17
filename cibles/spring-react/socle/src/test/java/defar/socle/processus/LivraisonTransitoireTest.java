package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.ContexteReaction;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotReaction;
import defar.socle.ilots.Ilots;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;

/**
 * Livraison en production après une action (docs/execution.md, « Événements ») : une erreur transitoire de la
 * base (SQLSTATE 40001, 40P01, 57P01, classe 08) annule toute la livraison de l'événement, qui est reprise une
 * fois ; si elle échoue encore, l'action reste acquise (rien ne remonte) et l'événement reste à livrer, sans
 * échec consigné.
 */
class LivraisonTransitoireTest {

    private static final AtomicInteger APPELS = new AtomicInteger();
    private static volatile int echecsVoulus;

    /** Réaction au départ d'un agent, qui échoue d'abord par une erreur de sérialisation. */
    @Ilot("reservations:subscriptions.liberer-salles-agent-parti")
    static final class Capricieuse implements IlotReaction {
        @Override
        public void reagir(ContexteReaction contexte) {
            if (APPELS.incrementAndGet() <= echecsVoulus) {
                throw new IllegalStateException("écriture annulée", new SQLException("could not serialize access", "40001"));
            }
        }
    }

    private String schema;
    private JdbcTemplate administration;
    private JdbcTemplate base;
    private Moteur moteur;

    @BeforeEach
    void demarrer() {
        String adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        DriverManagerDataSource source = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
        base = new JdbcTemplate(source);
        Modele modele = Modeles.gestionSalles();
        Magasin magasin = new Magasin(base, new DataSourceTransactionManager(source), modele);
        magasin.recreerSchema();
        moteur = new Moteur(modele, magasin, new Ilots(List.of(new Capricieuse())), MoteurDeProcessus::new, null);
        APPELS.set(0);
    }

    @AfterEach
    void arreter() {
        if (administration != null) {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private void emettreEtLivrer() {
        Evenements evenements = ((MoteurDeProcessus) moteur.processus()).evenements();
        moteur.transaction(() -> evenements.emettre("rh-socle:AgentParti", Map.of("matricule", "A001", "structure", "ETU"), null));
        evenements.livrer();
    }

    private int compter(String sql) {
        return base.queryForObject(sql, Integer.class);
    }

    @Test
    void uneErreurTransitoireFaitReprendreLaLivraisonUneFois() {
        echecsVoulus = 1;
        emettreEtLivrer();
        assertEquals(2, APPELS.get(), "réaction rejouée après l'erreur transitoire");
        assertEquals(0, compter("SELECT count(*) FROM \"defar_evenement\" WHERE NOT \"livre\""));
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""), "une erreur transitoire n'est pas un échec de la réaction");
    }

    @Test
    void uneSecondeErreurTransitoireLaisseLEvenementALaReprisePeriodique() {
        echecsVoulus = 2;
        emettreEtLivrer(); // ne lève pas : l'action est acquise
        assertEquals(2, APPELS.get());
        assertEquals(1, compter("SELECT count(*) FROM \"defar_evenement\" WHERE NOT \"livre\""), "l'événement reste à livrer");
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""));
        // La reprise périodique le livre.
        moteur.processus().echeances();
        assertEquals(3, APPELS.get());
        assertEquals(0, compter("SELECT count(*) FROM \"defar_evenement\" WHERE NOT \"livre\""));
    }
}
