package defar.socle.processus;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.InputStream;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.modele.Entite;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Moteur;

/**
 * À l'essai, deux requêtes simultanées livrent et font les tentatives dues (docs/execution.md, « Événements » :
 * un seul livreur à la fois ; « Tentatives et issues » : tentative + 1, issue et résultat écrits ensemble). Une
 * tentative n'est faite qu'une fois : l'appel est relu sous verrou ({@code FOR UPDATE SKIP LOCKED}, état et
 * tentative inchangés) avant d'être tenté, et {@code onSuccess} n'est émis qu'une fois par appel.
 */
class AppelsALEssaiSimultanesTest {

    private static final String DEMANDE = "fournitures:DemandeFourniture";
    private static final int TOURS = 30;

    private String adresse;
    private String schema;
    private JdbcTemplate administration;
    private JdbcTemplate base;

    @BeforeEach
    void creerLeSchema() {
        adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        base = new JdbcTemplate(new DriverManagerDataSource(adresseDuSchema()));
    }

    @AfterEach
    void supprimerLeSchema() {
        if (administration != null) {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    private String adresseDuSchema() {
        return adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema;
    }

    /** L'application d'épreuve en mode essai, sur son jeu d'essai. */
    private Moteur aLEssai() throws Exception {
        Modele modele = Modeles.epreuvePrimitives();
        DriverManagerDataSource source = new DriverManagerDataSource(adresseDuSchema());
        Magasin magasin = new Magasin(new JdbcTemplate(source), new DataSourceTransactionManager(source), modele);
        JeuDEssai jeu;
        try (InputStream flux = getClass().getResourceAsStream("/defar/epreuve-primitives/essai.json")) {
            jeu = JeuDEssai.charger(flux);
        }
        Moteur moteur = new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, jeu);
        magasin.recreerSchema();
        moteur.chargement().reinitialiser(null, List.of());
        return moteur;
    }

    private static MoteurDeProcessus processus(Moteur moteur) {
        return (MoteurDeProcessus) moteur.processus();
    }

    private int compter(String sql) {
        Integer n = base.queryForObject(sql, Integer.class);
        return n == null ? 0 : n;
    }

    /** Une demande créée et commandée (DemandeCommandee émis), sans livraison. */
    private static void creerUneDemandeCommandee(Moteur moteur, String article) {
        Entite entite = moteur.modele().entite(DEMANDE);
        moteur.transaction(() -> {
            Map<String, Object> valeurs = new LinkedHashMap<>();
            valeurs.put("article", article);
            valeurs.put("quantite", 3);
            valeurs.put("dateBesoin", "2027-01-15");
            valeurs.put("service", "DAF");
            Map<String, Object> enr = moteur.ecriture().creerParLeSysteme(entite, valeurs);
            processus(moteur).evenements().emettreDepuis("fournitures:DemandeCommandee", entite, enr, 0);
            return null;
        });
    }

    /** Lance les actions en même temps (barrière) et attend leur fin. */
    private static void ensemble(Runnable... actions) throws Exception {
        CyclicBarrier barriere = new CyclicBarrier(actions.length);
        List<CompletableFuture<Void>> fils = new ArrayList<>();
        for (Runnable action : actions) {
            fils.add(CompletableFuture.runAsync(() -> {
                try {
                    barriere.await(10, TimeUnit.SECONDS);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
                action.run();
            }));
        }
        for (CompletableFuture<Void> f : fils) {
            f.get(60, TimeUnit.SECONDS);
        }
    }

    private static Map<String, Object> succes() {
        Map<String, Object> succes = new LinkedHashMap<>();
        succes.put("status", 201);
        succes.put("body", Map.of("numero", "CMD-9", "livraisonPrevue", "2027-01-20"));
        return succes;
    }

    @Test
    void deuxEcrituresSimultaneesNeFontPasDeuxFoisLaMemeTentative() throws Exception {
        Moteur moteur = aLEssai();
        processus(moteur).appels().simuler(Map.of("fournitures:fournisseur", Map.of("passerCommande", succes())));
        for (int i = 0; i < TOURS; i++) {
            int tour = i;
            ensemble(() -> {
                creerUneDemandeCommandee(moteur, "Tour " + tour + " A");
                processus(moteur).evenements().livrer();
            }, () -> {
                creerUneDemandeCommandee(moteur, "Tour " + tour + " B");
                processus(moteur).evenements().livrer();
            });
        }
        assertEquals(2 * TOURS, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'succeeded' AND \"tentative\" = 1"));
        assertEquals(2 * TOURS, compter("SELECT count(*) FROM \"defar_tentative\""), "une tentative par appel, pas deux");
        assertEquals(2 * TOURS, compter("SELECT count(*) FROM \"defar_evenement\" WHERE \"evenement\" = 'fournitures:CommandeConfirmee'"),
                "onSuccess émis une fois par appel");
        assertEquals(0, compter("SELECT count(*) FROM \"defar_echec\""));
    }

    @Test
    void deuxLivraisonsSimultaneesNeFontPasDeuxFoisLaTentativeDue() throws Exception {
        Moteur moteur = aLEssai();
        processus(moteur).appels().simuler(Map.of("fournitures:fournisseur", Map.of("passerCommande", List.of(Map.of("status", 503), succes()))));
        for (int i = 0; i < TOURS; i++) {
            creerUneDemandeCommandee(moteur, "Tour " + i);
            processus(moteur).evenements().livrer(); // tentative 1 : 503, la suivante une minute plus tard
            moteur.figerHorloge(moteur.maintenant().plus(1, ChronoUnit.MINUTES).toString());
            ensemble(() -> processus(moteur).evenements().livrer(), () -> processus(moteur).evenements().livrer());
        }
        assertEquals(2 * TOURS, compter("SELECT count(*) FROM \"defar_tentative\""), "deux tentatives par appel, pas trois");
        assertEquals(0, compter("SELECT count(*) FROM (SELECT 1 FROM \"defar_tentative\" GROUP BY \"appel\", \"tentative\" HAVING count(*) > 1) t"));
        assertEquals(TOURS, compter("SELECT count(*) FROM \"defar_appel\" WHERE \"etat\" = 'succeeded' AND \"tentative\" = 2"));
        assertEquals(TOURS, compter("SELECT count(*) FROM \"defar_evenement\" WHERE \"evenement\" = 'fournitures:CommandeConfirmee'"));
    }
}
