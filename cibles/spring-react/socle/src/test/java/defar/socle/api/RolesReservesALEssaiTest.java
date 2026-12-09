package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.Modeles;

/**
 * Rôles réservés à une structure et écriture de l'organisation, par l'API (docs/conception-cloisonnement.md,
 * décisions 5 et 8 ; docs/execution.md, « Rôles réservés à une structure ») : projet d'épreuve du cloisonnement,
 * mêmes attendus que le moteur de référence (scénarios et famille de contrôles {@code portee}). Depuis l'étape 5, le
 * modèle embarqué est celui de l'étape 4 : les rôles à portée des demandes de matériel (sans {@code for}) figurent
 * aussi dans la session ; le cloisonnement des données se teste dans {@link CloisonnementALEssaiTest}.
 */
class RolesReservesALEssaiTest {

    private static final String DEMANDES = "/api/data/acces/DemandeAcces";
    private static final String STRUCTURES = "/api/data/rh-socle/Structure";
    private static final String AGENTS = "/api/data/rh-socle/Agent";

    private static SocleDeTest socle;

    @BeforeAll
    static void demarrer() {
        socle = SocleDeTest.de("epreuve-cloisonnement", Modeles.epreuveCloisonnement(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        if (socle != null) {
            socle.close();
        }
    }

    @BeforeEach
    void reinitialiser() {
        assertEquals(200, socle.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
    }

    private static TreeSet<String> rolesDe(String persona) {
        Reponse session = socle.lire("/api/meta/session", persona);
        assertEquals(200, session.statut(), () -> Json.ecrire(session.corps()));
        return new TreeSet<>(((List<?>) valeur(session, "moduleRoles")).stream().map(String::valueOf).toList());
    }

    private static String id(String chemin, String attribut, String valeur) {
        return items(socle.lire(chemin, "nora")).stream().map(x -> (Map<?, ?>) x).filter(x -> valeur.equals(x.get(attribut)))
                .map(x -> (String) x.get("id")).findFirst().orElseThrow(() -> new AssertionError("introuvable : " + valeur));
    }

    private static Reponse modifier(String chemin, String id, String persona, String attribut, Object valeur) {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put(attribut, valeur);
        return socle.appeler("PATCH", chemin + "/" + id, persona, corps);
    }

    @Test
    void unRoleReserveNeVautQuePourLesPersonnesRattachees() {
        assertEquals(new TreeSet<>(List.of("acces:demandeur-materiel", "acces:demandeur-nord")), rolesDe("lea"), "antenne du site Nord : includeDescendants");
        assertEquals(new TreeSet<>(List.of("acces:chef-securite-nord")), rolesDe("hugo"));
        assertEquals(new TreeSet<>(List.of("acces:demandeur-nord", "acces:responsable-materiel", "acces:responsable-nord")), rolesDe("ines"), "rattachée au site Nord même");
        assertEquals(new TreeSet<>(List.of("acces:demandeur-nord", "acces:responsable-materiel")), rolesDe("marc"), "responsable-nord sans includeDescendants : pas pour une antenne");
        assertEquals(new TreeSet<>(List.of("acces:demandeur-materiel")), rolesDe("paul"));
        assertEquals(new TreeSet<>(), rolesDe("sophie"));
        assertEquals(new TreeSet<>(List.of("acces:controleur-materiel", "acces:superviseur", "rh-socle:administrateur")), rolesDe("nora"), "rôles sans for");
        // Mêmes rôles pour les fonctionnalités et les droits : Paul n'a pas le formulaire, Sophie ne lit pas les demandes.
        assertEquals(403, socle.lire(DEMANDES, "paul").statut());
        assertEquals(403, socle.appeler("GET", "/api/services/acces/demandes-soumises", "sophie", null).statut());
        assertEquals(200, socle.appeler("GET", "/api/services/acces/demandes-soumises", "hugo", null).statut());
        assertEquals(List.of(), socle.moteur.avertissementsDeDemarrage());
    }

    @Test
    void lesApprobateursDUnRoleReserveSontCeuxPourQuiIlVaut() {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", "Rangement des archives");
        corps.put("zone", "ENTREPOT");
        corps.put("dateAcces", "2027-01-15");
        Reponse creee = socle.appeler("POST", DEMANDES, "lea", corps);
        assertEquals(201, creee.statut(), () -> Json.ecrire(creee.corps()));
        String demande = (String) valeur(creee, "id");
        Reponse soumise = socle.appeler("POST", DEMANDES + "/" + demande + "/transitions/soumettre", "lea", null);
        assertEquals(200, soumise.statut(), () -> Json.ecrire(soumise.corps()));
        // Hugo (N102) seulement : Sophie (S202), cheffe sécurité du site Sud, a le rôle applicatif mais pas le rôle de module.
        assertEquals(List.of("N102"), socle.moteur.membresDuRole("acces:chef-securite-nord"));
        assertEquals(List.of("N103"), socle.moteur.membresDuRole("acces:responsable-nord"));
        Reponse vu = socle.appeler("POST", "/api/essai/observer", null, Map.of("entity", "acces:DemandeAcces", "id", demande, "paths", List.of()));
        assertEquals(200, vu.statut(), () -> Json.ecrire(vu.corps()));
        assertEquals(List.of("N102"), valeur(vu, "awaiting"), "identifiants de connexion des approbateurs attendus");
    }

    @Test
    void unRattachementChangeVautDesLaRequeteSuivante() {
        assertEquals(new TreeSet<>(), rolesDe("sophie"));
        Reponse mutee = modifier(AGENTS, id(AGENTS, "matricule", "S202"), "nora", "structure", id(STRUCTURES, "code", "ANT-SEC-N"));
        assertEquals(200, mutee.statut(), () -> Json.ecrire(mutee.corps()));
        assertEquals(new TreeSet<>(List.of("acces:chef-securite-nord")), rolesDe("sophie"));
        assertEquals(List.of("N102", "S202"), socle.moteur.membresDuRole("acces:chef-securite-nord"));
        // Déplacer une structure vaut aussi : l'antenne logistique rattachée au site Sud, Léa perd le formulaire.
        Reponse deplacee = modifier(STRUCTURES, id(STRUCTURES, "code", "ANT-LOG-N"), "nora", "parent", id(STRUCTURES, "code", "SITE-SUD"));
        assertEquals(200, deplacee.statut(), () -> Json.ecrire(deplacee.corps()));
        assertEquals(new TreeSet<>(List.of("acces:demandeur-materiel")), rolesDe("lea"));
    }

    @Test
    void personneNeModifieSonPropreRattachement() {
        Reponse r = modifier(AGENTS, id(AGENTS, "matricule", "D001"), "nora", "structure", id(STRUCTURES, "code", "SITE-NORD"));
        assertEquals(403, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals("forbidden", valeur(r, "code"));
        // Sans toucher au rattachement, sa propre fiche reste modifiable par qui en a le droit.
        assertEquals(200, modifier(AGENTS, id(AGENTS, "matricule", "D001"), "nora", "nomComplet", "Nora Lambert-Petit").statut());
    }

    @Test
    void lIdentifiantDeConnexionDUneFicheRattacheeEstUnRattachement() {
        // Changer son propre matricule (identifiant de connexion), ou donner le sien à la fiche d'une autre : ce serait
        // quitter son rattachement, ou prendre celui de l'autre (décision 5, contournement relevé à l'étape 3).
        Reponse sien = modifier(AGENTS, id(AGENTS, "matricule", "S203"), "rita", "matricule", "S203-ANCIEN");
        assertEquals(403, sien.statut(), () -> Json.ecrire(sien.corps()));
        assertEquals("forbidden", valeur(sien, "code"));
        Reponse pris = modifier(AGENTS, id(AGENTS, "matricule", "N103"), "rita", "matricule", "S203");
        assertEquals(403, pris.statut(), () -> Json.ecrire(pris.corps()));
        assertEquals(new TreeSet<>(List.of("acces:controleur-materiel", "acces:responsable-materiel", "acces:superviseur", "rh-socle:administrateur")), rolesDe("rita"));
        // Le matricule d'une autre fiche, sans le sien, reste modifiable par un rôle transverse qui l'écrit.
        Reponse autre = modifier(AGENTS, id(AGENTS, "matricule", "S201"), "nora", "matricule", "S201-B");
        assertEquals(200, autre.statut(), () -> Json.ecrire(autre.corps()));
    }

    @Test
    void personneNeDeplaceNiNeRenommeUneStructureDontDependSonRattachement() {
        String sud = id(STRUCTURES, "code", "SITE-SUD");
        String nord = id(STRUCTURES, "code", "SITE-NORD");
        // Rita (SITE-SUD, rôles réservés au site Nord qu'elle porte sans qu'ils vaillent) : ni déplacer sa structure sous
        // le site Nord, ni renommer les clés pour échanger les sites.
        Reponse deplacee = modifier(STRUCTURES, sud, "rita", "parent", nord);
        assertEquals(403, deplacee.statut(), () -> Json.ecrire(deplacee.corps()));
        assertEquals(403, modifier(STRUCTURES, nord, "rita", "code", "NORD-ANCIEN").statut(), "structure que désigne un for qu'elle porte");
        assertEquals(403, modifier(STRUCTURES, sud, "rita", "code", "SITE-NORD").statut(), "structure de son rattachement");
        assertEquals(new TreeSet<>(List.of("acces:controleur-materiel", "acces:responsable-materiel", "acces:superviseur", "rh-socle:administrateur")), rolesDe("rita"));
        assertEquals(403, modifier(STRUCTURES, id(STRUCTURES, "code", "DG"), "nora", "code", "DG-ANCIENNE").statut(), "Nora, rattachée à la DG");
        // Une structure qui n'est pas des siennes se déplace toujours.
        Reponse libre = modifier(STRUCTURES, id(STRUCTURES, "code", "ANT-SEC-S"), "rita", "parent", nord);
        assertEquals(200, libre.statut(), () -> Json.ecrire(libre.corps()));
    }

    @Test
    void unApprobateurMuteApresLOuvertureDuCircuitNeDecidePlus() {
        Map<String, Object> corps = new LinkedHashMap<>();
        corps.put("objet", "Révision du groupe électrogène");
        corps.put("zone", "LOCAL_TECHNIQUE");
        corps.put("dateAcces", "2027-01-27");
        Reponse creee = socle.appeler("POST", DEMANDES, "lea", corps);
        String demande = (String) valeur(creee, "id");
        assertEquals(200, socle.appeler("POST", DEMANDES + "/" + demande + "/transitions/soumettre", "lea", null).statut());
        assertEquals(1, items(socle.lire("/api/tasks", "hugo")).size());
        assertEquals(200, modifier(AGENTS, id(AGENTS, "matricule", "N102"), "nora", "structure", id(STRUCTURES, "code", "ANT-SEC-S")).statut());
        assertEquals(0, items(socle.lire("/api/tasks", "hugo")).size(), "tâche retirée");
        Reponse lue = socle.lire(DEMANDES + "/" + demande, "hugo");
        assertEquals(200, lue.statut(), "l'ancien approbateur désigné lit toujours la demande");
        assertEquals(false, ((Map<?, ?>) valeur(lue, "_approval")).get("canDecide"));
        Reponse valide = socle.appeler("POST", DEMANDES + "/" + demande + "/transitions/valider", "hugo", null);
        assertEquals(403, valide.statut(), () -> Json.ecrire(valide.corps()));
    }

    @Test
    void uneBoucleDansLOrganisationEstRefusee() {
        Reponse r = modifier(STRUCTURES, id(STRUCTURES, "code", "SITE-NORD"), "nora", "parent", id(STRUCTURES, "code", "ANT-SEC-N"));
        assertEquals(422, r.statut(), () -> Json.ecrire(r.corps()));
        List<?> erreurs = (List<?>) valeur(r, "errors");
        assertEquals(1, erreurs.size(), () -> Json.ecrire(r.corps()));
        assertEquals("parent", ((Map<?, ?>) erreurs.get(0)).get("path"));
        assertEquals("cycle", ((Map<?, ?>) erreurs.get(0)).get("code"));
        assertTrue(String.valueOf(((Map<?, ?>) erreurs.get(0)).get("message")).endsWith("dépendrait d'elle-même"));
        // Elle-même comme parent.
        String nord = id(STRUCTURES, "code", "SITE-NORD");
        assertEquals(422, modifier(STRUCTURES, nord, "nora", "parent", nord).statut());
    }

    @Test
    void uneCleAbsenteDesDonneesEstAnnonceeEtLeRoleNeVautPourPersonne() {
        Reponse r = modifier(STRUCTURES, id(STRUCTURES, "code", "SITE-NORD"), "nora", "code", "SITE-N2");
        assertEquals(200, r.statut(), () -> Json.ecrire(r.corps()));
        assertEquals(List.of(
                "le rôle acces:demandeur-nord est réservé à la structure « SITE-NORD », absente des données : le rôle ne vaut pour personne",
                "le rôle acces:chef-securite-nord est réservé à la structure « SITE-NORD », absente des données : le rôle ne vaut pour personne",
                "le rôle acces:responsable-nord est réservé à la structure « SITE-NORD », absente des données : le rôle ne vaut pour personne"),
                socle.moteur.avertissementsDeDemarrage());
        assertEquals(new TreeSet<>(List.of("acces:demandeur-materiel")), rolesDe("lea"));
        assertEquals(List.of(), socle.moteur.membresDuRole("acces:chef-securite-nord"));
    }
}
