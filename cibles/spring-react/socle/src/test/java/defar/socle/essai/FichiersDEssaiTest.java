package defar.socle.essai;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.ilots.Ilots;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.JeuDEssai;
import defar.socle.modele.JeuDeDonnees;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.modele.Ressources;
import defar.socle.moteur.Moteur;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Ressources transportées avec le modèle (docs/modele-resolu.md, « Ressources ») : vérification au
 * démarrage (nom et empreinte), citations du jeu d'essai, chargement d'un fichier d'essai dans la table des
 * fichiers, sous l'identifiant qu'en déduit aussi le moteur de référence.
 */
class FichiersDEssaiTest {

    /** Une image fictive : la signature PNG suivie de quelques octets (le socle ne relit pas le format). */
    private static final byte[] PHOTO = concat(new byte[] { (byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n' },
            "photo fictive d'une salle".getBytes(StandardCharsets.UTF_8));
    private static final String EMPREINTE = Ressources.empreinte(PHOTO);

    private JdbcTemplate administration;
    private String schema;

    private static byte[] concat(byte[] a, byte[] b) {
        byte[] r = new byte[a.length + b.length];
        System.arraycopy(a, 0, r, 0, a.length);
        System.arraycopy(b, 0, r, a.length, b.length);
        return r;
    }

    private static Ressources ressources() {
        return Ressources.verifier(Map.of(EMPREINTE + ".png", PHOTO));
    }

    @AfterEach
    void fermer() {
        if (administration != null) {
            administration.execute("DROP SCHEMA " + Nommage.citer(schema) + " CASCADE");
        }
    }

    @Test
    void uneRessourceBienNommeeEstServieParSonEmpreinte() {
        Ressources r = ressources();
        assertEquals(1, r.taille());
        assertEquals("image/png", r.ressource(EMPREINTE).typeDeContenu());
        assertArrayEquals(PHOTO, r.ressource(EMPREINTE).octets());
    }

    @Test
    void uneRessourceAltereeOuMalNommeeEmpecheLeDemarrage() {
        byte[] alteree = PHOTO.clone();
        alteree[alteree.length - 1] ^= 1;
        ErreurModele refus = assertThrows(ErreurModele.class, () -> Ressources.verifier(Map.of(EMPREINTE + ".png", alteree)));
        assertTrue(refus.getMessage().contains("altérée"), refus.getMessage());
        refus = assertThrows(ErreurModele.class, () -> Ressources.verifier(Map.of("photo.png", PHOTO)));
        assertTrue(refus.getMessage().contains("mal nommée"), refus.getMessage());
        refus = assertThrows(ErreurModele.class, () -> Ressources.verifier(Map.of(EMPREINTE + ".svg", PHOTO)));
        assertTrue(refus.getMessage().contains("mal nommée"), refus.getMessage());
    }

    @Test
    void unJeuDEssaiQuiCiteUnFichierAbsentEstRefuse() {
        String essai = "{\"personas\":{},\"data\":[{\"entity\":\"reservations:Salle\",\"rows\":[{\"nom\":\"Fictive\",\"photo\":"
                + "{\"resource\":\"" + EMPREINTE + "\",\"name\":\"fictive.png\",\"mediaType\":\"image/png\"}}]}]}";
        ErreurModele refus = assertThrows(ErreurModele.class,
                () -> JeuDEssai.charger(new ByteArrayInputStream(essai.getBytes(StandardCharsets.UTF_8)), Ressources.AUCUNE));
        assertTrue(refus.getMessage().contains(EMPREINTE), refus.getMessage());
        assertEquals(1, JeuDEssai.charger(new ByteArrayInputStream(essai.getBytes(StandardCharsets.UTF_8)), ressources()).donnees().size());
        // Un objet qui n'a pas la forme d'une citation résolue (empreinte hexadécimale, clés fermées) n'en est pas une.
        String autre = "{\"personas\":{},\"data\":[{\"entity\":\"x:Y\",\"rows\":[{\"z\":{\"resource\":\"data/files/a.png\"}},"
                + "{\"z\":{\"resource\":\"" + EMPREINTE + "\",\"autre\":1}}]}]}";
        assertEquals(1, JeuDEssai.charger(new ByteArrayInputStream(autre.getBytes(StandardCharsets.UTF_8)), Ressources.AUCUNE).donnees().size());
    }

    @Test
    @SuppressWarnings("unchecked")
    void unFichierDEssaiCiteEstDeposeUneFoisSousUnIdentifiantDeduit() throws IOException {
        String adresse = BaseDeTest.adresseOuIgnorer();
        schema = BaseDeTest.nouveauSchema();
        administration = new JdbcTemplate(new DriverManagerDataSource(adresse));
        administration.execute("CREATE SCHEMA " + Nommage.citer(schema));
        DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + schema);
        JdbcTemplate jdbc = new JdbcTemplate(donnees);
        Modele modele = Modeles.gestionSalles();
        Magasin magasin = new Magasin(jdbc, new DataSourceTransactionManager(donnees), modele);
        JeuDEssai lu;
        try (InputStream flux = FichiersDEssaiTest.class.getResourceAsStream("/defar/gestion-salles/essai.json")) {
            lu = JeuDEssai.charger(flux, ressources());
        }
        // Deux salles citent la même photo, sous le même nom : un seul dépôt.
        Map<String, Object> citation = Map.of("resource", EMPREINTE, "name", "salle.png", "mediaType", "image/png");
        List<JeuDeDonnees> jeux = new ArrayList<>();
        for (JeuDeDonnees jeu : lu.donnees()) {
            if (!jeu.entite().equals("reservations:Salle")) {
                jeux.add(jeu);
                continue;
            }
            List<Map<String, Object>> lignes = new ArrayList<>();
            for (int i = 0; i < jeu.lignes().size(); i++) {
                Map<String, Object> ligne = new LinkedHashMap<>(jeu.lignes().get(i));
                if (i < 2) {
                    ligne.put("photo", citation);
                }
                lignes.add(ligne);
            }
            jeux.add(new JeuDeDonnees(jeu.entite(), lignes));
        }
        JeuDEssai essai = new JeuDEssai(lu.horloge(), lu.personas(), jeux, lu.services(), lu.ressources());
        Moteur moteur = new Moteur(modele, magasin, new Ilots(List.of()), MoteurDeProcessus::new, essai);
        magasin.recreerSchema();
        moteur.chargement().reinitialiser(null, List.of());

        String id = Identifiants.deTexte("fichier-d-essai:" + EMPREINTE + ":salle.png");
        Magasin.Fichier fichier = magasin.contenuDuFichier(id);
        assertNotNull(fichier, "le fichier d'essai est déposé");
        assertEquals("salle.png", fichier.nom());
        assertEquals("image/png", fichier.typeDeContenu());
        assertArrayEquals(PHOTO, fichier.contenu());
        assertEquals(1L, jdbc.queryForObject("SELECT count(*) FROM " + Nommage.citer(Nommage.TABLE_FICHIERS), Long.class));
        assertEquals(2L, jdbc.queryForObject("SELECT count(*) FROM reservations_salle WHERE photo_id = ?::uuid", Long.class, id));
        // Même identifiant que sur le moteur de référence (identifiantDe de magasin.js, même texte, calculé par node).
        assertEquals("ab94205ba4af561e99be91d96f7d7f8477f9753da7e6ae3b61fcec65a2d82adf", EMPREINTE);
        assertEquals("00b5bef0-d4eb-5d2b-839d-fc674be6e486", id);
    }
}
