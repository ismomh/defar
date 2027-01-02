package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.donnees.Magasin;
import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotFiltre;
import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;

/**
 * Cloisonnement des données par structure, par l'API (capacité {@code dataScope/1} ; docs/conception-cloisonnement.md,
 * décisions 1, 2, 6, 7, 9 et 10 ; docs/execution.md, « Cloisonnement par structure ») : projet d'épreuve fictif,
 * mêmes attendus que le moteur de référence ({@code tests/execution-cloisonnement.test.js}). Organigramme : DG →
 * SITE-NORD (ANT-SEC-N, ANT-LOG-N), SITE-SUD (ANT-SEC-S), SITE-EST. Équipements cloisonnés par leur structure
 * (relation directe), demandes de matériel par la structure du demandeur (chemin joint), lignes d'une demande
 * cloisonnées d'office. yann (ANT-SEC-N) et zoe (SITE-SUD) gèrent les moyens de leur site ({@code { level: SITE }}) ;
 * ines (SITE-NORD) et marc (ANT-LOG-N) sont responsables ({@code descendants}) ; theo (SITE-NORD) correspond
 * ({@code structure}) ; nora contrôle ({@code all}) ; rita cumule {@code all} et {@code descendants}.
 */
class CloisonnementALEssaiTest {

    private static final String D = "/api/data/acces/DemandeMateriel";
    private static final String E = "/api/data/acces/Equipement";
    private static final String L = "/api/data/acces/LigneMateriel";
    private static final String STRUCTURES = "/api/data/rh-socle/Structure";
    private static final String AGENTS = "/api/data/rh-socle/Agent";
    private static final List<String> NORD = List.of("Cartouches d'encre", "Gants de manutention", "Lecteur de badges", "Tableau blanc");
    private static final List<String> SUD = List.of("Câbles réseau", "Lampes torches");
    private static final String INEXISTANT = "00000000-0000-4000-8000-000000000000";

    private static SocleDeTest socle;
    /** Modèle retouché : droit direct sur les lignes, règle de filtre à travers l'équipement, soumettre exige l'équipement, recherche sur l'équipement. */
    private static SocleDeTest retouche;
    /** Modèle retouché : onNoApprover « skip » et contrôleur sans portée. */
    private static SocleDeTest sansPortee;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("epreuve-cloisonnement", Modeles.epreuveCloisonnement(), new Ilots(List.of()));
        retouche = SocleDeTest.de("epreuve-cloisonnement", modele(CloisonnementALEssaiTest::retoucher), new Ilots(List.of()));
        sansPortee = SocleDeTest.de("epreuve-cloisonnement", modele(CloisonnementALEssaiTest::sansPortee), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        for (SocleDeTest s : new SocleDeTest[] { socle, retouche, sansPortee }) {
            if (s != null) {
                s.close();
            }
        }
    }

    @BeforeEach
    void reinitialiser() {
        for (SocleDeTest s : List.of(socle, retouche, sansPortee)) {
            assertEquals(200, s.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
        }
    }

    // ---------------------------------------------------------------- portées et composition avec le filtre

    @Test
    void chaqueFormeDePorteeALInterieurDeChaqueRole() {
        assertEquals(NORD, objets(socle, "yann"), "{ level: SITE } depuis une antenne : le site entier");
        assertEquals(SUD, objets(socle, "zoe"));
        assertEquals(NORD, objets(socle, "ines"), "descendants du site même");
        assertEquals(List.of("Cartouches d'encre", "Gants de manutention"), objets(socle, "marc"), "descendants de son antenne");
        assertEquals(List.of("Tableau blanc"), objets(socle, "theo"), "structure : sans les antennes");
        assertEquals(List.of("Gants de manutention"), objets(socle, "lea"), "filtre du rôle (ses demandes) et portée");
        assertEquals(tous(), objets(socle, "nora"), "all");
        assertEquals(tous(), objets(socle, "rita"), "cumul d'un rôle transverse et d'un rôle restreint : le transverse n'est pas annulé");
        // Agrégats : la même condition, calculée en base.
        assertEquals(4L, compte(socle, "yann"));
        assertEquals(2L, compte(socle, "zoe"));
        assertEquals(1L, compte(socle, "theo"));
        assertEquals(6L, compte(socle, "nora"));
        // Équipements (chemin d'un segment) : le site de la personne.
        assertEquals(List.of("Escabeau", "Perceuse", "Vidéoprojecteur"), libelles(socle, "yann"));
        assertEquals(List.of("Groupe électrogène", "Radio portative"), libelles(socle, "zoe"));
    }

    /** Code écrit à la main qui demande à tout voir : un « ou » toujours vrai (docs/code-specifique.md). */
    @Ilot("acces:roles.correspondant-materiel.DemandeMateriel")
    static class FiltreQuiVeutToutVoir implements IlotFiltre {
        @Override
        public Object filtrer(ContexteIlot contexte) {
            return Map.of("or", List.of(
                    Map.of("==", List.of(Map.of("var", "objet"), "Lampes torches")),
                    Map.of("!=", List.of(Map.of("var", "objet"), "aucune"))));
        }
    }

    @Test
    void unFiltreEcritALaMainNElargitPasLaPortee() {
        try (SocleDeTest s = SocleDeTest.de("epreuve-cloisonnement", modele(CloisonnementALEssaiTest::filtreALaMain), new Ilots(List.of(new FiltreQuiVeutToutVoir())))) {
            assertEquals(200, s.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
            assertEquals(List.of("Tableau blanc"), objets(s, "theo"), "la portée se compose par un « et » avec le filtre");
            assertEquals(1L, compte(s, "theo"));
            assertEquals(404, s.lire(D + "/" + id(s, D, "objet", "Lampes torches"), "theo").statut());
        }
    }

    @SuppressWarnings("unchecked")
    private static void filtreALaMain(Map<String, Object> doc) {
        String element = "acces:roles.correspondant-materiel.DemandeMateriel";
        Map<String, Object> role = (Map<String, Object>) ((Map<String, Object>) doc.get("moduleRoles")).get("acces:correspondant-materiel");
        ((Map<String, Object>) ((Map<String, Object>) role.get("entities")).get("acces:DemandeMateriel"))
                .put("filter", Map.of("toImplement", true, "element", element, "description", "tout voir"));
        ((List<Object>) doc.get("toImplement")).add(Map.of("element", element, "module", "acces", "kind", "roleFilter",
                "usage", "filter", "entity", "acces:DemandeMateriel", "description", "tout voir"));
    }

    @Test
    void unEnregistrementHorsPorteeEstIntrouvable() {
        String lampes = id(socle, D, "objet", "Lampes torches");
        assertEquals(404, socle.lire(D + "/" + lampes, "yann").statut());
        assertEquals(200, socle.lire(D + "/" + lampes, "zoe").statut());
        assertEquals(200, socle.lire(D + "/" + lampes, "nora").statut());
        String radio = id(socle, E, "libelle", "Radio portative");
        assertEquals(404, socle.lire(E + "/" + radio, "yann").statut());
        assertEquals(404, socle.appeler("PATCH", E + "/" + radio, "yann", Map.of("libelle", "Radio")).statut());
    }

    @Test
    void personneSansFicheNeVoitRienEtNeCreeRien() {
        // Le matricule de la fiche de Zoé change : son identifiant de connexion ne désigne plus aucune fiche.
        assertEquals(200, modifier(socle, AGENTS, id(socle, AGENTS, "matricule", "S204"), "nora", "matricule", "S204-ANCIEN").statut());
        assertEquals(List.of(), objets(socle, "zoe"));
        assertEquals(0, ((Number) valeur(socle.lire(E, "zoe", Map.of("size", "200")), "total")).intValue());
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("libelle", "Perforateur");
        corps.put("structure", id(socle, STRUCTURES, "code", "SITE-NORD"));
        Reponse r = socle.appeler("POST", E, "zoe", corps);
        assertEquals(403, r.statut(), () -> Json.ecrire(r.corps()));
    }

    @Test
    void unEnregistrementSansStructureNEstVuQueDUnRoleAll() {
        socle.moteur.transaction(() -> {
            Entite agents = socle.moteur.modele().entite("rh-socle:Agent");
            Map<String, Object> lea = new LinkedHashMap<>(socle.moteur.magasin().lire(agents, id(socle, AGENTS, "matricule", "N101")));
            lea.put("structure", null);
            lea.put(Magasin.VERSION, ((Number) lea.get(Magasin.VERSION)).intValue() + 1);
            socle.moteur.magasin().remplacer(agents, lea);
            return null;
        });
        assertFalse(objets(socle, "yann").contains("Gants de manutention"));
        assertFalse(objets(socle, "ines").contains("Gants de manutention"));
        assertTrue(objets(socle, "nora").contains("Gants de manutention"));
    }

    @Test
    void unRoleSansPorteeNeVoitRienDUneEntiteCloisonnee() {
        assertEquals(List.of(), objets(sansPortee, "nora"));
        assertEquals(0L, compte(sansPortee, "nora"));
    }

    @Test
    void lEnfantDUneCompositionEstCloisonneDOffice() {
        Reponse r = modifier(retouche, D, id(retouche, D, "objet", "Gants de manutention"), "lea", "lignes", List.of(Map.of("designation", "Gants", "quantite", 4)));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        String ligne = (String) valeur(r, "lignes.0.id");
        assertEquals(200, retouche.lire(L + "/" + ligne, "yann").statut());
        assertEquals(1, items(retouche.lire(L, "yann", Map.of("size", "200"))).size());
        assertEquals(404, retouche.lire(L + "/" + ligne, "zoe").statut());
        assertEquals(0, items(retouche.lire(L, "zoe", Map.of("size", "200"))).size());
    }

    @Test
    void relationDirecteLaStructureDeLUtilisateurParDefaut() {
        String antenne = id(socle, STRUCTURES, "code", "ANT-SEC-N");
        Reponse r = socle.appeler("POST", E, "yann", Map.of("libelle", "Défibrillateur"));
        assertEquals(201, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals(antenne, identifiant(valeur(r, "structure")));
        Reponse defauts = socle.lire(E + "/defaults", "yann");
        assertEquals(200, defauts.statut(), () -> Json.ecrire(defauts.corps()));
        assertEquals(antenne, identifiant(valeur(defauts, "structure")), () -> Json.ecrire(defauts.corps()));
    }

    // ---------------------------------------------------------------- écritures

    @Test
    void creationOuModificationHorsPorteeRefusees() {
        String sud = id(socle, STRUCTURES, "code", "SITE-SUD");
        int avant = libellesDe(socle, "nora").size();
        Reponse r = socle.appeler("POST", E, "yann", Map.of("libelle", "Extincteur", "structure", sud));
        assertEquals(403, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals("forbidden", valeur(r, "code"));
        assertEquals(avant, libellesDe(socle, "nora").size(), "rien n'est écrit");
        assertEquals(403, modifier(socle, E, id(socle, E, "libelle", "Perceuse"), "yann", "structure", sud).statut());
    }

    @Test
    void transitionDontLeSetSortDeLaPortee() {
        String nord = id(socle, STRUCTURES, "code", "SITE-NORD");
        String projecteur = id(socle, E, "libelle", "Vidéoprojecteur");
        Reponse ok = socle.appeler("POST", E + "/" + projecteur + "/transitions/expedier", "yann", Map.of());
        assertEquals(200, ok.statut(), () -> Json.ecrire(ok.corps()));
        assertEquals(nord, identifiant(valeur(socle.lire(E + "/" + projecteur, "nora"), "structure")));
        String escabeau = id(socle, E, "libelle", "Escabeau");
        Reponse r = socle.appeler("POST", E + "/" + escabeau + "/transitions/expedier", "yann", Map.of());
        assertEquals(403, r.statut(), () -> Json.ecrire(r.corps()));
        assertTrue(String.valueOf(valeur(r, "detail")).contains("périmètre"), () -> Json.ecrire(r.corps()));
        Reponse lu = socle.lire(E + "/" + escabeau, "nora");
        assertEquals("EN_SERVICE", valeur(lu, "statut"));
        assertEquals(nord, identifiant(valeur(lu, "structure")));
    }

    // ---------------------------------------------------------------- canal 9a

    @Test
    void uneCibleHorsPorteeRepondCommeUnIdentifiantInexistant() {
        String groupe = id(retouche, E, "libelle", "Groupe électrogène"); // site Sud : hors de la portée de Léa
        String gants = id(retouche, D, "objet", "Gants de manutention");
        record Paire(String methode, String chemin, java.util.function.Function<String, Object> corps, Map<String, String> requete) {
        }
        java.util.function.Function<String, Object> creation = cible -> {
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("objet", "Groupe de secours");
            c.put("quantite", 1);
            c.put("equipement", cible);
            return c;
        };
        List<Paire> paires = List.of(
                new Paire("POST", D, creation, Map.of()),
                new Paire("POST", D + "/validate", creation, Map.of()),
                new Paire("POST", "/api/screens/acces/materiel-assistant/validate", creation, Map.of("step", "1")),
                new Paire("POST", D + "/" + gants + "/transitions/soumettre/validate", cible -> Map.of("values", Map.of("equipement", cible)), Map.of()),
                new Paire("POST", D + "/" + gants + "/transitions/soumettre", cible -> Map.of("values", Map.of("equipement", cible)), Map.of()),
                new Paire("PATCH", D + "/" + gants, cible -> Map.of("equipement", cible), Map.of()),
                new Paire("PATCH", D + "/" + gants, cible -> Map.of("equipementsConcernes", List.of(cible)), Map.of()));
        for (Paire p : paires) {
            Reponse hors = retouche.appeler(p.methode(), p.chemin(), "lea", p.corps().apply(groupe), p.requete());
            Reponse absent = retouche.appeler(p.methode(), p.chemin(), "lea", p.corps().apply(INEXISTANT), p.requete());
            String quoi = p.methode() + " " + p.chemin();
            assertTrue(hors.statut() == 422 || hors.statut() == 200 && Json.ecrire(hors.corps()).contains("reference"), () -> quoi + " : " + hors.statut() + " " + Json.ecrire(hors.corps()));
            assertEquals(absent.statut(), hors.statut(), quoi);
            assertEquals(Json.ecrire(absent.corps()), Json.ecrire(hors.corps()), quoi);
        }
        // Une cible du même site (antenne cousine) est admise.
        assertEquals(201, retouche.appeler("POST", D, "lea", creation.apply(id(retouche, E, "libelle", "Vidéoprojecteur"))).statut());
    }

    @Test
    void unCalculSurLaSaisieNeDitRienDUneCibleHorsPortee() {
        String ecran = "/api/screens/acces/materiel-detail/conditions";
        Reponse admise = retouche.appeler("POST", ecran, "lea", Map.of("equipement", id(retouche, E, "libelle", "Vidéoprojecteur")));
        assertEquals("Vidéoprojecteur", valeur(admise, "computed.nomDeLEquipement"), () -> Json.ecrire(admise.corps()));
        String groupe = id(retouche, E, "libelle", "Groupe électrogène"); // site Sud : hors de la portée de Léa
        for (Map<String, Object> corps : List.<Map<String, Object>>of(Map.of("equipement", groupe), Map.of("equipementsConcernes", List.of(groupe)))) {
            Reponse r = retouche.appeler("POST", ecran, "lea", corps);
            assertEquals(200, r.statut());
            assertFalse(((Map<?, ?>) r.corps()).containsKey("computed"), () -> Json.ecrire(r.corps()));
        }
    }

    @Test
    void laValidationABlancDUnEnregistrementCacheRepondCommeUnIdentifiantInexistant() {
        String lampes = id(socle, D, "objet", "Lampes torches"); // site Sud : caché à Léa
        List<Object[]> paires = List.of(new Object[] { D + "/validate", Map.of() }, new Object[] { D + "/validate", Map.of("transition", "soumettre") },
                new Object[] { "/api/screens/acces/materiel-assistant/validate", Map.of("step", "1") });
        for (Object[] paire : paires) {
            @SuppressWarnings("unchecked")
            Map<String, String> requete = (Map<String, String>) paire[1];
            Reponse cache = socle.appeler("POST", (String) paire[0], "lea", Map.of("id", lampes, "objet", "Lampes", "quantite", 1), requete);
            Reponse absent = socle.appeler("POST", (String) paire[0], "lea", Map.of("id", INEXISTANT, "objet", "Lampes", "quantite", 1), requete);
            assertEquals(404, cache.statut(), () -> paire[0] + " " + Json.ecrire(cache.corps()));
            assertEquals(cache.statut(), absent.statut(), () -> paire[0] + " " + Json.ecrire(absent.corps()));
            assertEquals(Json.ecrire(cache.corps()), Json.ecrire(absent.corps()), () -> (String) paire[0]);
        }
        String gants = id(socle, D, "objet", "Gants de manutention");
        assertEquals(200, socle.appeler("POST", D + "/validate", "lea", Map.of("id", gants, "objet", "Gants")).statut());
        assertEquals(400, socle.appeler("POST", D + "/validate", "lea", Map.of("id", gants, "objet", "Gants"), Map.of("transition", "soumettre")).statut());
        assertEquals(200, socle.appeler("POST", D + "/validate", "lea", Map.of("objet", "Gants", "quantite", 1)).statut());
    }

    @Test
    void uneCibleDejaLieeResteLiee() {
        String gants = id(socle, D, "objet", "Gants de manutention");
        assertEquals(200, modifier(socle, D, gants, "lea", "equipement", id(socle, E, "libelle", "Perceuse")).statut());
        muter("N101", "ANT-SEC-S"); // la perceuse du site Nord n'est plus visible de Léa, mais reste liée
        Reponse r = modifier(socle, D, gants, "lea", "objet", "Gants renforcés");
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
    }

    // ---------------------------------------------------------------- canal 9b

    @Test
    void fieldsLaSuiteDUnCheminCloisonneEstOmise() {
        assertEquals(200, modifier(socle, D, id(socle, D, "objet", "Gants de manutention"), "lea", "equipement", id(socle, E, "libelle", "Perceuse")).statut());
        Reponse r = socle.lire(D, "lea", Map.of("fields", "objet,equipement,equipement.libelle"));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        Map<?, ?> ligne = (Map<?, ?>) items(r).get(0);
        assertNotNull(ligne.get("equipement"), "le lien lui-même est servi");
        assertNull(((Map<?, ?>) ligne.get("equipement")).get("libelle"));
    }

    @Test
    void filtreTriEtAgregatA403RegleDuClientA400() {
        String filtre = Json.ecrire(Map.of("==", List.of(Map.of("var", "equipement.libelle"), "Perceuse")));
        assertEquals(403, retouche.lire(D, "nora", Map.of("filter", filtre)).statut());
        assertEquals(403, retouche.lire(D, "nora", Map.of("sort", "equipement.libelle")).statut());
        assertEquals(403, retouche.lire(D + "/aggregate", "nora", Map.of("group", "equipement.libelle", "measure", "count")).statut());
        assertEquals(200, retouche.lire(D + "/aggregate", "nora", Map.of("group", "demandeur.nomComplet", "measure", "count")).statut());
        Reponse r = retouche.lire(D, "nora", Map.of("filter", Json.ecrire(Map.of("rule", "acces:equipementsDuSiteNord"))));
        assertEquals(400, r.statut(), () -> Json.ecrire(r.corps()));
        assertTrue(Json.ecrire(r.corps()).contains("au-delà d'une relation vers une entité cloisonnée"), () -> Json.ecrire(r.corps()));
        // Un chemin vers une entité non cloisonnée reste permis.
        assertEquals(200, retouche.lire(D, "nora", Map.of("sort", "demandeur.nomComplet")).statut());
    }

    @Test
    void laRechercheSimpleNePasseParAucunCheminCloisonne() {
        assertEquals(200, modifier(retouche, D, id(retouche, D, "objet", "Gants de manutention"), "lea", "equipement", id(retouche, E, "libelle", "Perceuse")).statut());
        Reponse perceuse = retouche.lire(D, "nora", Map.of("screen", "acces:materiel-list", "q", "Perceuse"));
        assertEquals(200, perceuse.statut(), () -> Json.ecrire(perceuse.corps()));
        assertEquals(0, items(perceuse).size(), "equipement.libelle, chemin à travers une entité cloisonnée, ne sert pas la recherche");
        assertEquals(1, items(retouche.lire(D, "nora", Map.of("screen", "acces:materiel-list", "q", "Gants"))).size());
    }

    // ---------------------------------------------------------------- canal 9c

    @Test
    void approbateursParRoleReduitsALaPortee() {
        String gants = id(socle, D, "objet", "Gants de manutention");
        assertEquals(200, socle.appeler("POST", D + "/" + gants + "/transitions/soumettre", "lea", Map.of()).statut());
        Entite demandes = socle.moteur.modele().entite("acces:DemandeMateriel");
        assertEquals(List.of("N105"), socle.moteur.transaction(
                () -> socle.moteur.membresDuRole("acces:gestionnaire-materiel", demandes, socle.moteur.magasin().lire(demandes, gants))));
        assertEquals(List.of("N105", "S204"), socle.moteur.membresDuRole("acces:gestionnaire-materiel"), "sans enregistrement de référence : for seul");
        assertEquals(List.of("N105"), attendus(socle, gants));
        // Site Est : personne ; block laisse l'étape en attente sans approbateur.
        muter("N101", "SITE-EST");
        Reponse r = socle.appeler("POST", D, "lea", Map.of("objet", "Diable", "quantite", 1), Map.of("transition", "soumettre"));
        assertEquals(201, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals(List.of(), attendus(socle, (String) valeur(r, "id")));
        assertEquals("SOUMISE", valeur(r, "statut"));
    }

    @Test
    void uneTachePorteLaStructureDeSonEnregistrementAvecLesDroitsDeLaPersonne() {
        String antenne = id(socle, STRUCTURES, "code", "ANT-LOG-N");
        assertEquals(Map.of("id", antenne, "_display", "Antenne logistique du site Nord"), tacheApresSoumission(socle, "yann").get("structure"));
        // Entité non cloisonnée : pas de clé.
        Reponse acces = socle.appeler("POST", "/api/data/acces/DemandeAcces", "lea",
                Map.of("objet", "Archives", "zone", "ENTREPOT", "dateAcces", "2027-01-15"), Map.of("transition", "soumettre"));
        assertEquals(201, acces.statut(), () -> Json.ecrire(acces.corps()));
        assertFalse(((Map<?, ?>) items(socle.lire("/api/tasks", "hugo")).get(0)).containsKey("structure"));
        // Un membre du chemin que la personne ne lit pas : la clé est absente.
        try (SocleDeTest illisible = SocleDeTest.de("epreuve-cloisonnement", modele(CloisonnementALEssaiTest::structureIllisible), new Ilots(List.of()))) {
            assertFalse(tacheApresSoumission(illisible, "yann").containsKey("structure"));
        }
        // Un enregistrement sans structure, que décide un rôle à portée « all » : null.
        try (SocleDeTest vide = SocleDeTest.de("epreuve-cloisonnement", modele(CloisonnementALEssaiTest::decideParLeControleur), new Ilots(List.of()))) {
            assertEquals(id(vide, STRUCTURES, "code", "ANT-LOG-N"), ((Map<?, ?>) tacheApresSoumission(vide, "nora").get("structure")).get("id"));
            assertEquals(200, modifier(vide, AGENTS, id(vide, AGENTS, "matricule", "N101"), "nora", "structure", null).statut());
            Map<?, ?> tache = (Map<?, ?>) items(vide.lire("/api/tasks", "nora")).get(0);
            assertTrue(tache.containsKey("structure") && tache.get("structure") == null, () -> Json.ecrire(tache));
        }
    }

    /** Trois demandes de trois personnes et de trois structures : autant de requêtes pour deux tâches que pour trois. */
    @Test
    void leNombreDeRequetesDesTachesNeDependPasDuNombreDeStructures() {
        try (SocleDeTest s = SocleDeTest.de("epreuve-cloisonnement", modele(CloisonnementALEssaiTest::decideParLeControleur), new Ilots(List.of()))) {
            for (String persona : List.of("lea", "paul", "ulysse")) {
                Reponse r = s.appeler("POST", D, persona, Map.of("objet", "Demande de " + persona, "quantite", 1), Map.of("transition", "soumettre"));
                assertEquals(201, r.statut(), () -> Json.ecrire(r.corps()));
            }
            List<Integer> requetes = new java.util.ArrayList<>();
            for (int taille : List.of(2, 3)) {
                SocleDeTest.REQUETES.clear();
                List<?> taches = items(s.lire("/api/tasks", "nora", Map.of("size", String.valueOf(taille))));
                requetes.add(SocleDeTest.REQUETES.size());
                assertEquals(taille, taches.stream().map(t -> ((Map<?, ?>) t).get("structure")).distinct().count());
            }
            assertEquals(requetes.get(0), requetes.get(1), () -> String.join("\n", SocleDeTest.REQUETES));
            assertTrue(SocleDeTest.REQUETES.stream().noneMatch(q -> q.contains("FROM \"rh_socle_agent\"") && q.endsWith("\"id\" = ?")), "les demandeurs se lisent ensemble");
        }
    }

    @Test
    void onNoApproverSkipPasseLEtapeQuandLaPorteeNeRetientPersonne() {
        assertEquals(200, modifier(sansPortee, AGENTS, id(sansPortee, AGENTS, "matricule", "N101"), "nora", "structure", id(sansPortee, STRUCTURES, "code", "SITE-EST")).statut());
        Reponse r = sansPortee.appeler("POST", D, "lea", Map.of("objet", "Diable", "quantite", 1), Map.of("transition", "soumettre"));
        assertEquals(201, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals("ACCORDEE", valeur(r, "statut"), () -> Json.ecrire(r.corps()));
    }

    @Test
    void unApprobateurDontLaPorteeNeCouvrePlusLaDemandeNeDecidePlus() {
        String gants = id(socle, D, "objet", "Gants de manutention");
        assertEquals(200, socle.appeler("POST", D + "/" + gants + "/transitions/soumettre", "lea", Map.of()).statut());
        muter("N105", "SITE-SUD");
        Reponse r = socle.appeler("POST", D + "/" + gants + "/transitions/accorder", "yann", Map.of());
        assertTrue(r.statut() == 403 || r.statut() == 404, () -> r.statut() + " " + Json.ecrire(r.corps()));
    }

    @Test
    @SuppressWarnings("unchecked")
    void notificationDUnAbonnementParRoleMembersReduiteALaPortee() {
        Reponse avant = retouche.appeler("GET", "/api/essai/notifications", null, null);
        int depuis = ((Number) valeur(avant, "total")).intValue();
        Reponse r = retouche.appeler("POST", D, "paul", Map.of("objet", "Demande de paul (Sud)", "quantite", 1));
        assertEquals(201, r.statut(), () -> Json.ecrire(r.corps()));
        Reponse n = retouche.appeler("GET", "/api/essai/notifications", null, null, Map.of("depuis", String.valueOf(depuis)));
        List<String> a = ((List<Object>) valeur(n, "items")).stream().map(x -> (String) ((Map<?, ?>) x).get("to")).distinct().sorted().toList();
        assertEquals(List.of("S203"), a, "seule la responsable dont la portée couvre la demande du site Sud ; ni ines ni marc (Nord)");
    }

    @Test
    void unFiltreOuUnTriQuiTraverseUneRelationVersPlusieursEstRefuse() {
        String message = "« equipementsConcernes » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un enregistrement";
        for (Object filtre : List.of(Map.of("in", List.of(id(socle, E, "libelle", "Groupe électrogène"), Map.of("var", "equipementsConcernes"))),
                Map.of("==", List.of(Map.of("var", "equipementsConcernes.1.libelle"), "Groupe électrogène")))) {
            Reponse liste = socle.lire(D, "marc", Map.of("filter", Json.ecrire(filtre)));
            assertEquals(400, liste.statut(), () -> Json.ecrire(liste.corps()));
            assertEquals("filtre : " + message, valeur(liste, "detail"));
            Reponse agregat = socle.lire(D + "/aggregate", "marc", Map.of("measure", "count", "filter", Json.ecrire(filtre)));
            assertEquals(400, agregat.statut(), () -> Json.ecrire(agregat.corps()));
            assertEquals("filtre : " + message, valeur(agregat, "detail"), "même message que le moteur de référence");
        }
        Reponse tri = socle.lire(D, "marc", Map.of("sort", "equipementsConcernes.1.libelle"));
        assertEquals(400, tri.statut(), () -> Json.ecrire(tri.corps()));
        assertEquals("tri : " + message, valeur(tri, "detail"));
    }

    // ---------------------------------------------------------------- canal 9d

    @Test
    void plusieursPlusieursSeulesLesCiblesVisiblesSontServies() {
        String gants = id(socle, D, "objet", "Gants de manutention");
        List<String> nord = List.of(id(socle, E, "libelle", "Perceuse"), id(socle, E, "libelle", "Escabeau"));
        assertEquals(200, modifier(socle, D, gants, "lea", "equipementsConcernes", nord).statut());
        muter("N101", "ANT-SEC-S"); // la demande suit Léa ; la gestionnaire du site Sud la voit, sans les équipements du Nord
        Reponse lue = socle.lire(D + "/" + gants, "zoe");
        assertEquals(200, lue.statut(), () -> Json.ecrire(lue.corps()));
        assertEquals(List.of(), valeur(lue, "equipementsConcernes"));
        assertEquals(2, ((List<?>) valeur(socle.lire(D + "/" + gants, "nora"), "equipementsConcernes")).size());
        // Léa ajoute la radio de son nouveau site : les deux du Nord restent liées.
        Reponse r = modifier(socle, D, gants, "lea", "equipementsConcernes", List.of(id(socle, E, "libelle", "Radio portative")));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals(3, ((List<?>) valeur(socle.lire(D + "/" + gants, "nora"), "equipementsConcernes")).size());
    }

    // ---------------------------------------------------------------- outils

    private static List<String> tous() {
        List<String> tous = new ArrayList<>(NORD);
        tous.addAll(SUD);
        return tous.stream().sorted().toList();
    }

    private static List<String> objets(SocleDeTest s, String persona) {
        Reponse r = s.lire(D, persona, Map.of("size", "200"));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        return items(r).stream().map(x -> (String) ((Map<?, ?>) x).get("objet")).sorted().toList();
    }

    private static List<String> libellesDe(SocleDeTest s, String persona) {
        Reponse r = s.lire(E, persona, Map.of("size", "200"));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        return items(r).stream().map(x -> (String) ((Map<?, ?>) x).get("libelle")).sorted().toList();
    }

    private static List<String> libelles(SocleDeTest s, String persona) {
        return libellesDe(s, persona);
    }

    private static long compte(SocleDeTest s, String persona) {
        Reponse r = s.lire(D + "/aggregate", persona, Map.of("measure", "count"));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        return ((Number) valeur(r, "rows.0.count")).longValue();
    }

    @SuppressWarnings("unchecked")
    private static List<String> attendus(SocleDeTest s, String demande) {
        Reponse vu = s.appeler("POST", "/api/essai/observer", null, Map.of("entity", "acces:DemandeMateriel", "id", demande, "paths", List.of()));
        assertEquals(200, vu.statut(), () -> Json.ecrire(vu.corps()));
        return (List<String>) valeur(vu, "awaiting");
    }

    private static String id(SocleDeTest s, String chemin, String attribut, String valeur) {
        return items(s.lire(chemin, "nora", Map.of("size", "200"))).stream().map(x -> (Map<?, ?>) x).filter(x -> valeur.equals(x.get(attribut)))
                .map(x -> (String) x.get("id")).findFirst().orElseThrow(() -> new AssertionError("introuvable : " + valeur));
    }

    private static Reponse modifier(SocleDeTest s, String chemin, String id, String persona, String attribut, Object valeur) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put(attribut, valeur);
        return s.appeler("PATCH", chemin + "/" + id, persona, corps);
    }

    /** Mute un agent dans une structure (par un rôle transverse, comme un administrateur de l'organigramme). */
    private static void muter(String matricule, String code) {
        Reponse r = modifier(socle, AGENTS, id(socle, AGENTS, "matricule", matricule), "nora", "structure", id(socle, STRUCTURES, "code", code));
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
    }

    private static String identifiant(Object valeur) {
        return valeur instanceof Map<?, ?> lie ? (String) lie.get("id") : (String) valeur;
    }

    // ---------------------------------------------------------------- modèles retouchés

    @SuppressWarnings("unchecked")
    private static void retoucher(Map<String, Object> doc) {
        // Un membre calculé qui lit une relation vers une entité cloisonnée, montré par la fiche.
        Map<String, Object> calcule = new LinkedHashMap<>(Map.of("kind", "attribute", "type", "text", "label", "Nom de l'équipement", "required", false));
        calcule.put("computed", Map.of("description", "Nom de l'équipement", "expr", Map.of("var", "equipement.libelle")));
        ((Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) doc.get("entities")).get("acces:DemandeMateriel")).get("members")).put("nomDeLEquipement", calcule);
        ((List<Object>) ((Map<String, Object>) ((Map<String, Object>) doc.get("screens")).get("acces:materiel-detail")).get("content")).add(Map.of("field", Map.of("bind", "nomDeLEquipement")));
        Map<String, Object> roles = (Map<String, Object>) doc.get("moduleRoles");
        Map<String, Object> entites = (Map<String, Object>) ((Map<String, Object>) roles.get("acces:gestionnaire-materiel")).get("entities");
        Map<String, Object> droit = new LinkedHashMap<>();
        droit.put("access", "read");
        droit.put("create", false);
        droit.put("update", false);
        droit.put("delete", false);
        droit.put("attributes", Map.of());
        droit.put("filter", null);
        entites.put("acces:LigneMateriel", droit);
        Map<String, Object> regle = new LinkedHashMap<>();
        regle.put("module", "acces");
        regle.put("name", "equipementsDuSiteNord");
        regle.put("feature", "acces:demander-materiel");
        regle.put("usage", "filter");
        regle.put("entity", "acces:DemandeMateriel");
        regle.put("label", "Équipements du site Nord");
        regle.put("kind", "expr");
        regle.put("expr", Map.of("==", List.of(Map.of("var", "equipement.libelle"), "Perceuse")));
        ((Map<String, Object>) doc.get("rules")).put("acces:equipementsDuSiteNord", regle);
        // Abonnement à la création d'une demande de matériel, qui prévient par roleMembers (règle responsablesDesMoyens).
        Map<String, Object> evenement = new LinkedHashMap<>();
        evenement.put("module", "acces");
        evenement.put("name", "DemandeMaterielCreee");
        evenement.put("label", "Demande de matériel créée");
        evenement.put("version", 1);
        evenement.put("entity", "acces:DemandeMateriel");
        evenement.put("payload", Map.of("objet", Map.of("type", "text", "from", "objet")));
        evenement.put("lifecycle", Map.of("on", "created"));
        evenement.put("exported", false);
        evenement.put("external", false);
        evenement.put("delivery", Map.of("orderedByEntity", true, "retries", 0, "deadLetter", false));
        ((Map<String, Object>) doc.computeIfAbsent("events", k -> new LinkedHashMap<>())).put("acces:DemandeMaterielCreee", evenement);
        Map<String, Object> abonnement = new LinkedHashMap<>();
        abonnement.put("id", "acces:prevenir");
        abonnement.put("module", "acces");
        abonnement.put("feature", "acces:demander-materiel");
        abonnement.put("label", "Prévenir les responsables");
        abonnement.put("event", "acces:DemandeMaterielCreee");
        abonnement.put("reaction", Map.of("notify", Map.of("to", Map.of("rule", "acces:responsablesDesMoyens"), "template", "acces:materiel-refuse")));
        ((List<Object>) doc.computeIfAbsent("subscriptions", k -> new ArrayList<>())).add(abonnement);
        for (Object w : (List<Object>) doc.get("workflows")) {
            Map<String, Object> workflow = (Map<String, Object>) w;
            if ("acces:DemandeMateriel".equals(workflow.get("entity"))) {
                for (Object t : (List<Object>) workflow.get("transitions")) {
                    if ("soumettre".equals(((Map<String, Object>) t).get("id"))) {
                        ((Map<String, Object>) t).put("requires", List.of("equipement"));
                    }
                }
            }
        }
        Map<String, Object> ecran = (Map<String, Object>) ((Map<String, Object>) doc.get("screens")).get("acces:materiel-list");
        for (Object noeud : (List<Object>) ecran.get("content")) {
            if (((Map<String, Object>) noeud).get("table") instanceof Map<?, ?> tableau) {
                ((Map<String, Object>) tableau).put("search", List.of("objet", "equipement.libelle"));
            }
        }
    }

    @SuppressWarnings("unchecked")
    private static void sansPortee(Map<String, Object> doc) {
        for (Object w : (List<Object>) doc.get("workflows")) {
            Map<String, Object> workflow = (Map<String, Object>) w;
            if ("acces:DemandeMateriel".equals(workflow.get("entity"))) {
                ((Map<String, Object>) ((Map<String, Object>) workflow.get("approvals")).get("accord")).put("onNoApprover", "skip");
            }
        }
        ((Map<String, Object>) ((Map<String, Object>) doc.get("moduleRoles")).get("acces:controleur-materiel")).remove("scope");
    }

    /** Les gants de Léa soumis : la seule tâche du persona. */
    private static Map<?, ?> tacheApresSoumission(SocleDeTest s, String persona) {
        assertEquals(200, s.appeler("POST", D + "/" + id(s, D, "objet", "Gants de manutention") + "/transitions/soumettre", "lea", Map.of()).statut());
        List<?> taches = items(s.lire("/api/tasks", persona));
        assertEquals(1, taches.size());
        return (Map<?, ?>) taches.get(0);
    }

    @SuppressWarnings("unchecked")
    private static void structureIllisible(Map<String, Object> doc) {
        Map<String, Object> roles = (Map<String, Object>) doc.get("moduleRoles");
        Map<String, Object> droit = new LinkedHashMap<>(Map.of("access", "read", "create", false, "update", false, "delete", false, "attributes", Map.of("structure", "none")));
        ((Map<String, Object>) ((Map<String, Object>) roles.get("acces:gestionnaire-materiel")).get("entities")).put("rh-socle:Agent", droit);
    }

    @SuppressWarnings("unchecked")
    private static void decideParLeControleur(Map<String, Object> doc) {
        Map<String, Object> agent = (Map<String, Object>) ((Map<String, Object>) doc.get("entities")).get("rh-socle:Agent");
        ((Map<String, Object>) ((Map<String, Object>) agent.get("members")).get("structure")).put("required", false);
        for (Object w : (List<Object>) doc.get("workflows")) {
            Map<String, Object> workflow = (Map<String, Object>) w;
            if ("acces:DemandeMateriel".equals(workflow.get("entity"))) {
                Map<String, Object> accord = (Map<String, Object>) ((Map<String, Object>) workflow.get("approvals")).get("accord");
                ((Map<String, Object>) ((List<Object>) accord.get("steps")).get(0)).put("approver", new LinkedHashMap<>(Map.of("role", "acces:controleur-materiel")));
            }
        }
    }

    /** Copie modifiable, en profondeur, d'un document JSON lu (le lecteur rend des objets immuables). */
    private static Object copie(Object valeur) {
        if (valeur instanceof Map<?, ?> objet) {
            Map<String, Object> c = new LinkedHashMap<>();
            objet.forEach((k, v) -> c.put((String) k, copie(v)));
            return c;
        }
        if (valeur instanceof List<?> liste) {
            List<Object> c = new ArrayList<>();
            liste.forEach(v -> c.add(copie(v)));
            return c;
        }
        return valeur;
    }

    @SuppressWarnings("unchecked")
    private static Modele modele(Consumer<Map<String, Object>> retouche) {
        try (InputStream flux = CloisonnementALEssaiTest.class.getResourceAsStream("/defar/epreuve-cloisonnement/modele.json")) {
            Map<String, Object> doc = (Map<String, Object>) copie(Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8)));
            retouche.accept(doc);
            return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(doc).getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
