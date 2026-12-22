package defar.socle.api;

import static defar.socle.api.SocleDeTest.refus;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import defar.socle.donnees.BaseDeTest;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.StockageFichiers;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Ressources;
import defar.socle.moteur.Moteur;
import defar.socle.processus.MoteurDeProcessus;

/**
 * Documents d'un enregistrement par l'API (capacité {@code documents/1} ; docs/conception-documents.md, décisions 6 à 9
 * et section 14 ; docs/execution.md, « Documents » et « Spécimens de signature ») : projet d'épreuve fictif
 * {@code epreuve-documents} ({@code outils/modeles-de-test.sh}), retouché pour les cas que ses scénarios ne jouent pas,
 * mêmes attendus que le moteur de référence ({@code tests/execution-documents.test.js} et les variantes de
 * {@code tests/fabrication-documents.test.js}). Personas : awa et mariama demandeuses, moussa chef de service, fatou
 * magasinière sans spécimen, ibrahima contrôleur et administrateur (il dépose les spécimens).
 */
class DocumentsALEssaiTest {

    private static final String PROJET = "epreuve-documents";
    private static final String D = "/api/data/materiel/DemandeSortie";
    private static final String S = "/api/data/materiel/Specimen";
    private static final String E = "/api/data/materiel/Equipement";
    private static final String BON = "/_documents/bon-de-sortie";

    /** Modèle retouché : une photo (attribut image ordinaire) sur les équipements, le magasinier lit le registre, une condition sur son écran. */
    private static SocleDeTest socle;
    /** Modèle retouché : une valeur d'export que le gabarit ne propose pas (le rendu échoue). */
    private static SocleDeTest echec;
    /** Jeu d'essai retouché : awa est aussi contrôleur (un rôle qui cite le document, filtré ; un autre qui lit tout sans le citer). */
    private static SocleDeTest deuxRoles;
    /** Modèle et jeu d'essai retouchés : les équipements sont cloisonnés par structure, le demandeur ne voit que ceux de la sienne. */
    private static SocleDeTest cloisonnes;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de(PROJET, modele(DocumentsALEssaiTest::photoEtCondition), new Ilots(List.of()));
        echec = SocleDeTest.de(PROJET, modele(m -> options(m).put("HAUTE", "Inexistante")), new Ilots(List.of()));
        deuxRoles = SocleDeTest.de(PROJET, modele(DocumentsALEssaiTest::lignesEcritesPourElles), new Ilots(List.of()), essai -> objet(objet(essai, "personas"), "awa").put("roles", List.of("demandeur", "controleur")));
        cloisonnes = SocleDeTest.de(PROJET, modele(DocumentsALEssaiTest::cloisonner), new Ilots(List.of()), DocumentsALEssaiTest::structuresDesEquipements);
    }

    @AfterAll
    static void arreter() {
        for (SocleDeTest s : new SocleDeTest[] { socle, echec, deuxRoles, cloisonnes }) {
            if (s != null) {
                s.close();
            }
        }
    }

    @BeforeEach
    void reinitialiser() {
        for (SocleDeTest s : List.of(socle, echec, deuxRoles, cloisonnes)) {
            assertEquals(200, s.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        }
    }

    // ---------------------------------------------------------------- document figé

    /** (a) Un rendu qui échoue fait échouer la transition : 422 {@code document}, rien n'est écrit, ni fichier, ni historique, ni décision. */
    @Test
    void unRenduQuiEchoueFaitEchouerLaTransitionSansRienEcrire() {
        String id = demande(echec, "awa", "DS-2027-0101");
        ok(echec.appeler("POST", D + "/" + id + "/transitions/valider", "moussa", Map.of()));
        long fichiers = echec.lignes("defar_fichier");
        long historique = echec.lignes("defar_historique");
        long decisions = echec.lignes("defar_approbation");
        Reponse r = echec.appeler("POST", D + "/" + id + "/transitions/valider", "fatou", Map.of());
        refus(r, 422, "validation", null);
        assertEquals("document", valeur(r, "errors.0.code"), () -> Json.ecrire(r.corps()));
        Reponse apres = echec.lire(D + "/" + id, "awa");
        assertEquals("SOUMISE", valeur(apres, "statut"));
        assertNull(valeur(apres, "bonSigne"));
        assertEquals(fichiers, echec.lignes("defar_fichier"), "aucun fichier déposé");
        assertEquals(historique, echec.lignes("defar_historique"), "aucune entrée d'historique");
        assertEquals(decisions, echec.lignes("defar_approbation"), "aucun circuit changé");
        assertTrue(((List<?>) valeur(echec.lire(D + "/" + id, "fatou"), "_allowed.transitions")).contains("valider"), "la magasinière peut encore décider");
    }

    /** La validation à blanc d'une transition qui produit le document n'écrit rien qui survive, contenu compris. */
    @Test
    void laValidationABlancDUneTransitionQuiProduitNeLaissePasDeFichier() {
        String id = demande(socle, "awa", "DS-2027-0102");
        ok(socle.appeler("POST", D + "/" + id + "/transitions/valider", "moussa", Map.of()));
        long fichiers = socle.lignes("defar_fichier");
        Reponse r = socle.appeler("POST", D + "/" + id + "/transitions/valider/validate", "fatou", Map.of());
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals(fichiers, socle.lignes("defar_fichier"));
    }

    /**
     * Stockage des fichiers sur disque : un document produit pendant un essai (validation à blanc) n'y laisse rien ; son
     * contenu est gardé avec sa ligne, annulée à la fin de l'essai. Hors d'un essai, le contenu va sur le disque.
     */
    @Test
    void unDepotPendantUnEssaiNeLaissePasDeFichierSurLeDisque(@TempDir Path dossier) throws IOException {
        String adresse = BaseDeTest.adresseOuIgnorer();
        DriverManagerDataSource donnees = new DriverManagerDataSource(adresse + (adresse.contains("?") ? "&" : "?") + "currentSchema=" + socle.schema());
        Magasin magasin = new Magasin(new JdbcTemplate(donnees), new DataSourceTransactionManager(donnees), socle.moteur.modele(),
                StockageFichiers.surDisque(dossier, 1_000_000));
        String essai = Identifiants.nouveau();
        magasin.transaction(() -> magasin.essayer(() -> {
            magasin.deposerFichier(new Magasin.Fichier(essai, "essai.pdf", "application/pdf", 3, new byte[] { 1, 2, 3 }, null), Instant.now());
            assertEquals(3, magasin.contenuDuFichier(essai).contenu().length, "lisible pendant l'essai");
            return null;
        }));
        assertNull(magasin.descriptionDuFichier(essai));
        assertEquals(0, fichiersSur(dossier), "aucun fichier orphelin");
        String garde = Identifiants.nouveau();
        magasin.transaction(() -> {
            magasin.deposerFichier(new Magasin.Fichier(garde, "garde.pdf", "application/pdf", 3, new byte[] { 1, 2, 3 }, null), Instant.now());
            return null;
        });
        assertEquals(1, fichiersSur(dossier), "hors d'un essai, le contenu est rangé sur le disque");
    }

    private static long fichiersSur(Path dossier) throws IOException {
        try (Stream<Path> chemins = Files.walk(dossier)) {
            return chemins.filter(Files::isRegularFile).count();
        }
    }

    // ---------------------------------------------------------------- spécimens de signature

    /**
     * (b) et (c) Un spécimen est servi à son déposant entre le dépôt et l'attache, puis à personne, déposant et titulaire
     * compris, même remplacé ; un ancien spécimen ne devient pas la valeur d'un attribut ordinaire.
     */
    @Test
    void unSpecimenAttacheNEstPlusServiMemeRemplaceEtNeDevientPasUnAttributOrdinaire() {
        String premier = depot("ibrahima", "s1.png");
        assertEquals(200, socle.lire("/api/files/" + premier, "ibrahima").statut(), "avant l'attache, le déposant lit son fichier");
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("titulaire", socle.id("rh-socle:Agent", "A003"));
        corps.put("image", premier);
        String specimen = (String) valeur(ok(socle.appeler("POST", S, "ibrahima", corps)), "id");
        refus(socle.lire("/api/files/" + premier, "ibrahima"), 404, "not-found", "fichier inconnu");
        assertEquals("s1.png", valeur(ok(socle.lire(S + "/" + specimen, "fatou")), "image.name"), "le titulaire lit l'enregistrement");
        assertNull(valeur(socle.lire(S + "/" + specimen, "fatou"), "image.id"), "présenté sans identifiant");
        refus(socle.lire("/api/files/" + premier, "fatou"), 404, "not-found", "fichier inconnu");
        String second = depot("ibrahima", "s2.png");
        ok(socle.appeler("PATCH", S + "/" + specimen, "ibrahima", Map.of("image", second)));
        for (String persona : List.of("ibrahima", "fatou")) {
            refus(socle.lire("/api/files/" + premier, persona), 404, "not-found", "fichier inconnu");
            refus(socle.lire("/api/files/" + second, persona), 404, "not-found", "fichier inconnu");
        }
        String equipement = socle.id("materiel:Equipement", "VID-01");
        Reponse r = socle.appeler("PATCH", E + "/" + equipement, "ibrahima", Map.of("photo", premier));
        refus(r, 422, "validation", null);
        assertEquals(List.of("photo", "format"), List.of(valeur(r, "errors.0.path"), valeur(r, "errors.0.code")));
        assertTrue(((String) valeur(r, "errors.0.message")).contains("fichier inconnu"));
        String photo = depot("ibrahima", "photo.png");
        ok(socle.appeler("PATCH", E + "/" + equipement, "ibrahima", Map.of("photo", photo)));
        assertEquals(200, socle.lire("/api/files/" + photo, "awa").statut(), "un fichier ordinaire se lit");
    }

    /**
     * Seul un fichier que la personne vient de déposer devient un spécimen : un bon figé, le fichier d'une autre personne,
     * la photo d'un équipement et le spécimen d'un autre titulaire sont refusés ({@code 422} « fichier inconnu ») et
     * restent lisibles par qui les lisait.
     */
    @Test
    void seulUnFichierQueLaPersonneVientDeDeposerDevientUnSpecimen() {
        String id = demande(socle, "awa", "DS-2027-0103");
        ok(socle.appeler("POST", D + "/" + id + "/transitions/valider", "moussa", Map.of()));
        String bon = (String) valeur(ok(socle.appeler("POST", D + "/" + id + "/transitions/valider", "fatou", Map.of())), "bonSigne.id");
        assertNotNull(bon);
        String specimen = (String) valeur(ok(socle.lire(S, "ibrahima")), "items.0.id");
        String autre = (String) valeur(socle.lire(S, "ibrahima"), "items.1.id");
        String autreImage = socle.moteur.transaction(() -> (String) ((Map<?, ?>) socle.moteur.magasin()
                .lire(socle.moteur.modele().entite("materiel:Specimen"), autre).get("image")).get("id"));

        refuse(specimen, bon, "document figé");
        assertEquals(200, socle.lire("/api/files/" + bon, "awa").statut(), "le bon reste lisible par la demandeuse");
        String deAwa = depot("awa", "awa.png");
        refuse(specimen, deAwa, "fichier d'une autre personne");
        assertEquals(200, socle.lire("/api/files/" + deAwa, "awa").statut());
        String photo = depot("ibrahima", "photo.png");
        ok(socle.appeler("PATCH", E + "/" + socle.id("materiel:Equipement", "VID-01"), "ibrahima", Map.of("photo", photo)));
        refuse(specimen, photo, "photo d'un équipement");
        assertEquals(200, socle.lire("/api/files/" + photo, "awa").statut());
        refuse(specimen, autreImage, "spécimen d'un autre titulaire");
        String neuf = depot("ibrahima", "neuf.png");
        ok(socle.appeler("PATCH", S + "/" + specimen, "ibrahima", Map.of("image", neuf)));
        refus(socle.lire("/api/files/" + neuf, "ibrahima"), 404, "not-found", "fichier inconnu");
    }

    /** Les conditions d'affichage d'un écran du registre s'évaluent sur un brouillon qui ne pose jamais la marque spécimen. */
    @Test
    void lesConditionsDAffichageNePosentPasLaMarqueSpecimen() {
        String fichier = depot("ibrahima", "brouillon.png");
        Reponse r = socle.appeler("POST", "/api/screens/materiel/specimen-list/conditions", "ibrahima", Map.of("image", fichier));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals(Map.of("materiel:toujours", true), valeur(r, "conditions"));
        assertEquals(200, socle.lire("/api/files/" + fichier, "ibrahima").statut(), "le fichier reste servi à son déposant");
    }

    /**
     * Décision 8 amendée (étape 7) : le formulaire du registre sert le champ de dépôt seul (attribut renderOnly, en
     * écriture pour l'administrateur) ; le spécimen déposé par ce champ est présenté sans identifiant et servi à personne.
     */
    @Test
    @SuppressWarnings("unchecked")
    void leFormulaireDuRegistreSertLeChampDeDepotSeul() {
        Reponse meta = ok(socle.lire("/api/meta/app", "ibrahima"));
        Map<String, Object> image = (Map<String, Object>) valeur(meta, "entities.materiel:Specimen.members.image");
        assertEquals(Map.of("holder", "titulaire"), image.get("renderOnly"));
        assertEquals("write", image.get("access"));
        List<?> contenu = (List<?>) valeur(meta, "screens.materiel:specimen-detail.content");
        assertTrue(Json.ecrire(contenu).contains("{\"field\":{\"bind\":\"image\"}}"), () -> Json.ecrire(contenu));
        String fichier = depot("ibrahima", "specimen-fatou.png");
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("titulaire", socle.id("rh-socle:Agent", "A003"));
        corps.put("image", fichier);
        String specimen = (String) valeur(ok(socle.appeler("POST", S, "ibrahima", corps)), "id");
        Reponse lu = ok(socle.lire(S + "/" + specimen, "ibrahima"));
        assertEquals("specimen-fatou.png", valeur(lu, "image.name"));
        assertNull(valeur(lu, "image.id"), "présenté sans identifiant");
        refus(socle.lire("/api/files/" + fichier, "ibrahima"), 404, "not-found", "fichier inconnu");
    }

    // ---------------------------------------------------------------- démarrage

    /** (d) Un document dont le gabarit manque aux ressources transportées empêche le démarrage. */
    @Test
    void unGabaritAbsentDesRessourcesEmpecheLeDemarrage() {
        Moteur sans = new Moteur(socle.moteur.modele(), socle.moteur.magasin(), new Ilots(List.of()), MoteurDeProcessus::new, null);
        ErreurModele erreur = assertThrows(ErreurModele.class, sans::verifierGabarits);
        assertTrue(erreur.getMessage().contains("le gabarit du document « materiel:bon-de-sortie »"), erreur.getMessage());
        sans.reglerRessources(SocleDeTest.ressources(PROJET));
        sans.verifierGabarits();
        sans.reglerRessources(Ressources.AUCUNE);
        assertThrows(ErreurModele.class, sans::verifierGabarits);
    }

    // ---------------------------------------------------------------- droits du rendu à la demande

    /** (e) Une persona à deux rôles, dont un seul cite le document : elle l'obtient par celui qui lui fait lire l'enregistrement, pas par l'autre. */
    @Test
    void lePersonaADeuxRolesNObtientLeDocumentQueParLeRoleQuiLuiFaitLireLaDemande() {
        String sienne = demande(deuxRoles, "awa", "DS-2027-0104");
        String autre = demande(deuxRoles, "mariama", "DS-2027-0105");
        assertEquals(200, deuxRoles.lire(D + "/" + sienne + BON, "awa", Map.of("format", "values")).statut());
        assertEquals(List.of("bon-de-sortie"), valeur(deuxRoles.lire(D + "/" + sienne, "awa"), "_allowed.documents"));
        assertEquals(200, deuxRoles.lire(D + "/" + autre, "awa").statut(), "elle lit la demande de mariama en contrôleur");
        assertEquals(List.of(), valeur(deuxRoles.lire(D + "/" + autre, "awa"), "_allowed.documents"));
        refus(deuxRoles.lire(D + "/" + autre + BON, "awa", Map.of("format", "values")), 403, "forbidden", null);
        refus(deuxRoles.lire(D + "/" + autre + BON, "awa"), 403, "forbidden", null);
    }

    /** (f) La suite d'un chemin vers un enregistrement hors de la portée de la persona est vide dans son aperçu, remplie pour qui le voit. */
    @Test
    void unEquipementHorsDeLaPorteeEstVideDansLApercu() {
        String id = demande(cloisonnes, "awa", "DS-2027-0106");
        assertEquals("Vidéoprojecteur portable", valeur(cloisonnes.lire(D + "/" + id + BON, "awa", Map.of("format", "values")), "fields.equipement"));
        ok(cloisonnes.appeler("PATCH", E + "/" + cloisonnes.id("materiel:Equipement", "VID-01"), "ibrahima",
                Map.of("structure", cloisonnes.id("rh-socle:Structure", "LOG"))));
        Reponse awa = cloisonnes.lire(D + "/" + id + BON, "awa", Map.of("format", "values"));
        assertEquals(200, awa.statut(), () -> Json.ecrire(awa.corps()));
        assertNull(valeur(awa, "fields.equipement"), "hors de sa portée : vide");
        assertEquals("Vidéoprojecteur portable", valeur(cloisonnes.lire(D + "/" + id + BON, "moussa", Map.of("format", "values")), "fields.equipement"),
                "le chef de service, de portée all, le voit");
    }

    // ---------------------------------------------------------------- lignes répétées (docs/conception-rapports.md, R7)

    /** Une liste ne dépasse pas sa borne, qu'on l'écrive par la demande ou une ligne à la fois ; à la borne, une ligne se modifie. */
    @Test
    void uneListeGardeSonNombreDeLignesAuPlus() {
        String id = demande(deuxRoles, "awa", "DS-2027-0201", false);
        ok(deuxRoles.appeler("PATCH", D + "/" + id, "awa", Map.of("complements", lignes(deuxRoles, 9))));
        Reponse trop = deuxRoles.appeler("PATCH", D + "/" + id, "awa", Map.of("complements", lignes(deuxRoles, 11)));
        refus(trop, 422, "validation", null);
        assertEquals("[{\"path\":\"complements\",\"code\":\"maxItems\",\"message\":\"« Équipements complémentaires » compte 11 lignes : 10 au plus\"}]",
                Json.ecrire(valeur(trop, "errors")));
        assertEquals(9, ((List<?>) valeur(deuxRoles.lire(D + "/" + id, "awa"), "complements")).size(), "rien n'est écrit");
        Map<String, Object> ligne = new LinkedHashMap<>(lignes(deuxRoles, 1).get(0));
        ligne.put(LIEN, id);
        String dixieme = (String) valeur(ok(deuxRoles.appeler("POST", L, "awa", ligne)), "id");
        ok(deuxRoles.appeler("PATCH", L + "/" + dixieme, "awa", Map.of("quantite", 7)));
        Reponse onzieme = deuxRoles.appeler("POST", L, "awa", ligne);
        refus(onzieme, 422, "validation", null);
        assertEquals("maxItems", valeur(onzieme, "errors.0.code"), () -> Json.ecrire(onzieme.corps()));
        assertEquals(LIEN, valeur(onzieme, "errors.0.path"));
    }

    /** Plus de lignes que de rangées (écrites avant la borne) : le document est refusé, sans rien omettre ; corrigée, la demande le produit. */
    @Test
    void plusDeLignesQueDeRangeesRefuseLeDocument() {
        String id = demande(cloisonnes, "awa", "DS-2027-0202", false);
        ok(cloisonnes.appeler("PATCH", D + "/" + id, "awa", Map.of("complements", lignes(cloisonnes, 11))));
        Reponse r = cloisonnes.lire(D + "/" + id + BON, "awa", Map.of("format", "values"));
        refus(r, 422, "validation", null);
        assertEquals("« Bon de sortie de matériel » ne peut pas être produit : « Équipements complémentaires » compte 11 lignes, le gabarit en contient 10 au plus",
                valeur(r, "errors.0.message"));
        ok(cloisonnes.appeler("PATCH", D + "/" + id, "awa", Map.of("complements", lignes(cloisonnes, 2))));
        Map<?, ?> champs = (Map<?, ?>) valeur(cloisonnes.lire(D + "/" + id + BON, "awa", Map.of("format", "values")), "fields");
        assertEquals("1", champs.get("complements.1.quantite"));
        assertEquals("2", champs.get("complements.2.quantite"));
        assertTrue(champs.containsKey("complements.10.fragile"));
        assertNull(champs.get("complements.3.quantite"));
    }

    // ---------------------------------------------------------------- outils

    private static final String L = "/api/data/materiel/LigneComplement";
    private static final String LIEN = "demande";

    private static List<Map<String, Object>> lignes(SocleDeTest s, int nombre) {
        List<Map<String, Object>> lignes = new ArrayList<>();
        for (int i = 1; i <= nombre; i++) {
            lignes.add(Map.of("equipement", s.id("materiel:Equipement", "VID-01"), "quantite", i));
        }
        return lignes;
    }

    /** La ligne désigne sa demande par un membre visible, et le demandeur écrit les lignes elles-mêmes. */
    @SuppressWarnings("unchecked")
    private static void lignesEcritesPourElles(Map<String, Object> m) {
        Map<String, Object> membres = objet(objet(objet(m, "entities"), "materiel:LigneComplement"), "members");
        Map<String, Object> lien = (Map<String, Object>) membres.remove("_DemandeSortie_complements");
        lien.keySet().removeAll(List.of("hidden", "inverse"));
        lien.put("name", LIEN);
        membres.put(LIEN, lien);
        objet(objet(objet(objet(m, "entities"), "materiel:DemandeSortie"), "members"), "complements").put("inverse", LIEN);
        Map<String, Object> droits = objet(objet(objet(m, "moduleRoles"), "materiel:demandeur"), "entities");
        droits.put("materiel:LigneComplement", copie((Map<?, ?>) droits.get("materiel:DemandeSortie")));
        objet(droits, "materiel:LigneComplement").remove("filter");
    }

    private static String demande(SocleDeTest s, String persona, String reference) {
        return demande(s, persona, reference, true);
    }

    private static String demande(SocleDeTest s, String persona, String reference, boolean soumettre) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("reference", reference);
        corps.put("equipement", s.id("materiel:Equipement", "VID-01"));
        corps.put("quantite", 1);
        corps.put("urgent", false);
        corps.put("priorite", "HAUTE");
        corps.put("dateSortie", "2027-01-15");
        corps.put("motif", "Essai fictif");
        String id = (String) valeur(ok(s.appeler("POST", D, persona, corps)), "id");
        if (soumettre) {
            ok(s.appeler("POST", D + "/" + id + "/transitions/soumettre", persona, Map.of()));
        }
        return id;
    }

    private static void refuse(String specimen, String fichier, String quoi) {
        Reponse r = socle.appeler("PATCH", S + "/" + specimen, "ibrahima", Map.of("image", fichier));
        assertEquals(422, r.statut(), () -> quoi + " : " + Json.ecrire(r.corps()));
        assertEquals(List.of("image", "format"), List.of(valeur(r, "errors.0.path"), valeur(r, "errors.0.code")), quoi);
        assertTrue(((String) valeur(r, "errors.0.message")).contains("fichier inconnu"), quoi);
    }

    /** Dépose un PNG fictif (celui du premier spécimen d'essai) ; rend son identifiant. */
    private static String depot(String persona, String nom) {
        byte[] png = SocleDeTest.ressources(PROJET).ressource("38cb9c797f4b08244fb9f22e6a17feb3da8501592898d424e125c9e23512f020").octets();
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("name", nom);
        corps.put("contentType", "image/png");
        corps.put("content", Base64.getEncoder().encodeToString(png));
        return (String) valeur(ok(socle.appeler("POST", "/api/files", persona, corps)), "id");
    }

    private static Reponse ok(Reponse r) {
        assertTrue(r.statut() < 400, () -> r.statut() + " " + Json.ecrire(r.corps()));
        return r;
    }

    @SuppressWarnings("unchecked")
    private static void photoEtCondition(Map<String, Object> m) {
        Map<String, Object> photo = new LinkedHashMap<>();
        photo.put("kind", "attribute");
        photo.put("type", "image");
        photo.put("name", "photo");
        photo.put("label", "Photo");
        objet(objet(objet(m, "entities"), "materiel:Equipement"), "members").put("photo", photo);
        Map<String, Object> lecture = new LinkedHashMap<>(objet(objet(objet(m, "moduleRoles"), "materiel:magasinier"), "entities").get("materiel:Equipement") instanceof Map<?, ?> x
                ? copie(x) : Map.of());
        objet(objet(objet(m, "moduleRoles"), "materiel:magasinier"), "entities").put("materiel:Specimen", lecture);
        Map<String, Object> regle = new LinkedHashMap<>();
        regle.put("module", "materiel");
        regle.put("name", "toujours");
        regle.put("usage", "condition");
        regle.put("entity", "materiel:Specimen");
        regle.put("label", "Toujours");
        regle.put("kind", "expr");
        regle.put("expr", Map.of("==", List.of(1, 1)));
        objet(m, "rules").put("materiel:toujours", regle);
        List<Object> contenu = (List<Object>) objet(objet(m, "screens"), "materiel:specimen-list").get("content");
        objet((Map<String, Object>) contenu.get(1), "heading").put("when", "materiel:toujours");
    }

    private static Map<String, Object> options(Map<String, Object> m) {
        return objet(objet(objet(objet(objet(m, "documents"), "materiel:bon-de-sortie"), "fields"), "priorite"), "options");
    }

    /** Comme {@code equipementsCloisonnes} de tests/fabrication-documents.test.js. */
    @SuppressWarnings("unchecked")
    private static void cloisonner(Map<String, Object> m) {
        List<Object> capacites = new ArrayList<>(new LinkedHashSet<>((List<Object>) m.get("capabilities")));
        capacites.addAll(List.of("organization/1", "dataScope/1"));
        m.put("capabilities", new ArrayList<>(new LinkedHashSet<>(capacites)));
        Map<String, Object> organisation = new LinkedHashMap<>();
        organisation.put("module", "rh-socle");
        organisation.put("entity", "rh-socle:Structure");
        organisation.put("parent", "parent");
        organisation.put("level", "niveau");
        organisation.put("members", Map.of("entity", "rh-socle:Agent", "structure", "structure"));
        m.put("organization", organisation);
        Map<String, Object> equipement = objet(objet(m, "entities"), "materiel:Equipement");
        Map<String, Object> structure = new LinkedHashMap<>();
        structure.put("kind", "relation");
        structure.put("relation", "manyToOne");
        structure.put("target", "rh-socle:Structure");
        structure.put("name", "structure");
        structure.put("label", "Structure");
        objet(equipement, "members").put("structure", structure);
        objet(equipement, "behaviors").put("dataScope", List.of("structure"));
        // Borne plus haute que les rangées du gabarit : une demande écrite avant la borne.
        objet(objet(objet(objet(m, "entities"), "materiel:DemandeSortie"), "members"), "complements").put("maxItems", 12);
        objet(m, "moduleRoles").forEach((nom, r) -> {
            Map<String, Object> role = (Map<String, Object>) r;
            if (role.get("entities") instanceof Map<?, ?> entites && entites.containsKey("materiel:Equipement")) {
                role.put("scope", nom.equals("materiel:demandeur") ? "structure" : "all");
            }
        });
    }

    @SuppressWarnings("unchecked")
    private static void structuresDesEquipements(Map<String, Object> essai) {
        Map<String, String> structures = Map.of("VID-01", "ETU", "PER-02", "LOG", "ECH-03", "DG");
        for (Object jeu : (List<Object>) essai.get("data")) {
            Map<String, Object> j = (Map<String, Object>) jeu;
            if ("materiel:Equipement".equals(j.get("entity"))) {
                for (Object ligne : (List<Object>) j.get("rows")) {
                    Map<String, Object> l = (Map<String, Object>) ligne;
                    l.put("structure", structures.get(l.get("code")));
                }
            }
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Map<String, Object> m, String cle) {
        return (Map<String, Object>) m.get(cle);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> copie(Map<?, ?> m) {
        return (Map<String, Object>) SocleDeTest.modifiable(m);
    }

    @SuppressWarnings("unchecked")
    private static Modele modele(Consumer<Map<String, Object>> retouche) {
        try (InputStream flux = DocumentsALEssaiTest.class.getResourceAsStream("/defar/" + PROJET + "/modele.json")) {
            Map<String, Object> doc = (Map<String, Object>) SocleDeTest.modifiable(Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8)));
            retouche.accept(doc);
            return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(doc).getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
