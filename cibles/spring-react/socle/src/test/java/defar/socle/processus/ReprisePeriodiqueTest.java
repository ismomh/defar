package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.ilots.Ilots;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Processus;

/** Plusieurs instances : un passage de la reprise ne se fait que sous le verrou consultatif de l'application. */
class ReprisePeriodiqueTest {

    @Test
    void lInstanceQuiNObtientPasLeVerrouPasseSonTour() throws Exception {
        String adresse = BaseDeTest.adresseOuIgnorer();
        Modele modele = Modeles.gestionSalles();
        DriverManagerDataSource source = new DriverManagerDataSource(adresse);
        JdbcTemplate jdbc = new JdbcTemplate(source);
        AtomicInteger passages = new AtomicInteger();
        // Processus réduit à ses échéances, comptées.
        Processus processus = (Processus) Proxy.newProxyInstance(Processus.class.getClassLoader(), new Class<?>[] {Processus.class},
                (objet, methode, arguments) -> {
                    if (methode.getName().equals("echeances")) {
                        passages.incrementAndGet();
                    }
                    return null;
                });
        Moteur moteur = new Moteur(modele, new Magasin(jdbc, new DataSourceTransactionManager(source), modele), new Ilots(List.of()), m -> processus, null);
        ReprisePeriodique reprise = new ReprisePeriodique(moteur, jdbc, Duration.ofHours(1));

        reprise.traiter();
        assertEquals(1, passages.get(), "verrou libre : le passage a lieu");

        long cle = ReprisePeriodique.verrou(modele.app().nom());
        try (Connection autreInstance = DriverManager.getConnection(adresse); PreparedStatement prise = autreInstance.prepareStatement("SELECT pg_advisory_lock(?)")) {
            prise.setLong(1, cle);
            prise.execute();
            reprise.traiter();
            assertEquals(1, passages.get(), "verrou tenu par une autre instance : le passage est sauté");
        }
        reprise.traiter();
        assertEquals(2, passages.get(), "verrou relâché (connexion fermée) : le passage reprend");
        assertNotEquals(cle, ReprisePeriodique.verrou("suivi-achats"));
    }
}
