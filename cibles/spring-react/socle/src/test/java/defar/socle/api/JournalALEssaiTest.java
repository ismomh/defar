package defar.socle.api;

import static defar.socle.api.SocleDeTest.items;
import static defar.socle.api.SocleDeTest.valeur;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

import defar.socle.ilots.Ilots;
import defar.socle.json.Json;
import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.moteur.Probleme;

/**
 * Journal des modifications par l'API (capacité {@code changes/1} ; docs/conception-journal-probant.md, J2 à J8 ;
 * docs/execution.md, « Journal des modifications »), mêmes attendus que {@code tests/execution-journal.test.js} : le
 * projet d'épreuve du cloisonnement, et gestion-salles dont on suit les salles, effacées pour de bon.
 */
class JournalALEssaiTest {

    private static final String DEMANDES = "/api/data/acces/DemandeMateriel";
    private static final String EQUIPEMENTS = "/api/data/acces/Equipement";
    private static final String SALLES = "/api/data/reservations/Salle";
    private static final String TYPES = "/api/data/reservations/TypeSalle";

    private static SocleDeTest acces;
    private static SocleDeTest salles;

    @BeforeAll
    static void demarrer() {
        acces = SocleDeTest.de("epreuve-cloisonnement", Modeles.epreuveCloisonnement(), new Ilots(List.of()));
        salles = SocleDeTest.de("gestion-salles", sallesSuivies(), new Ilots(List.of()));
    }

    @AfterAll
    static void arreter() {
        for (SocleDeTest s : new SocleDeTest[] { acces, salles }) {
            if (s != null) {
                s.close();
            }
        }
    }

    @BeforeEach
    void reinitialiser() {
        for (SocleDeTest s : List.of(acces, salles)) {
            assertEquals(200, s.appeler("POST", "/api/essai/reinitialiser", null, null).statut());
            assertEquals(0, s.lignes("defar_modification"), "rien au chargement du jeu d'essai");
        }
    }

    @Test
    void uneModificationGardeLAvantEtLApresEtUnRefusNeLaisseRien() {
        Map<?, ?> salle = (Map<?, ?>) items(salles.lire(SALLES, "fatou")).get(0);
        String route = SALLES + "/" + salle.get("id");
        reussi(salles.appeler("PATCH", route, "fatou", Map.of("capacite", salle.get("capacite"))));
        assertEquals(422, salles.appeler("PATCH", route, "fatou", Map.of("capacite", 0)).statut());
        assertEquals(403, salles.appeler("PATCH", route, "awa", Map.of("capacite", 3)).statut());
        assertEquals(0, salles.lignes("defar_modification"));
        for (int capacite : new int[] { 21, 22, 23 }) {
            reussi(salles.appeler("PATCH", route, "fatou", Map.of("capacite", capacite)));
        }
        Reponse lue = reussi(salles.lire(route + "/_changes", "fatou", Map.of("order", "desc", "size", "2")));
        assertEquals("3", String.valueOf(valeur(lue, "total")));
        assertEquals("[{name=capacite, label=Capacité, before=22, after=23}]", String.valueOf(valeur(lue, "items.0.values")));
        assertEquals("[{name=capacite, label=Capacité, before=21, after=22}]", String.valueOf(valeur(lue, "items.1.values")));
        assertEquals("reservations:gestionnaire", valeur(lue, "items.0.roles.0.name"));
        assertEquals(403, salles.lire(route + "/_changes", "awa").statut(), "voir la salle ne suffit pas");
        assertEquals(400, salles.lire(route + "/_changes", "awa", Map.of("order", "hasard")).statut(), "le paramètre est refusé avant l'accès");
        assertEquals(400, salles.lire(route + "/_changes", "fatou", Map.of("kind", "exported")).statut());
        assertEquals(404, salles.lire(TYPES + "/_changes", "fatou", Map.of("kind", "deleted")).statut(), "entité que rien ne suit");
    }

    @Test
    void unLienGardeSonLibelleUnFichierSonEmpreinteEtUneSuppressionLesDernieresValeurs() throws Exception {
        String type = (String) valeur(reussi(salles.appeler("POST", TYPES, "fatou", Map.of("code", "STUDIO", "libelle", "Studio"))), "id");
        byte[] octets = HexFormat.of().parseHex("89504e470d0a1a0a0000000d49484452");
        String photo = (String) valeur(reussi(salles.appeler("POST", "/api/files", "fatou",
                Map.of("name", "salle.png", "contentType", "image/png", "content", Base64.getEncoder().encodeToString(octets)))), "id");
        String id = (String) valeur(reussi(salles.appeler("POST", SALLES, "fatou", Map.of("nom", "Éphémère", "type", type, "capacite", 4))), "id");
        reussi(salles.appeler("PATCH", SALLES + "/" + id, "fatou", Map.of("photo", photo)));
        reussi(salles.appeler("PATCH", TYPES + "/" + type, "fatou", Map.of("libelle", "Studio son")));
        String empreinte = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(octets));
        assertEquals("{name=salle.png, sha256=" + empreinte + "}",
                String.valueOf(valeur(salles.lire(SALLES + "/" + id + "/_changes", "fatou"), "items.1.values.0.after")));
        assertTrue(salles.appeler("DELETE", SALLES + "/" + id, "fatou", null).statut() == 204);
        assertEquals(404, salles.lire(SALLES + "/" + id + "/_changes", "fatou").statut());
        Reponse supprimees = reussi(salles.lire(SALLES + "/_changes", "fatou", Map.of("kind", "deleted")));
        assertEquals("Éphémère", valeur(supprimees, "items.0.record.key"));
        List<?> valeurs = (List<?>) valeur(supprimees, "items.0.values");
        assertEquals(List.of("nom", "type", "capacite", "photo", "active"), valeurs.stream().map(v -> valeur(v, "name")).toList());
        assertTrue(valeurs.stream().noneMatch(v -> ((Map<?, ?>) v).containsKey("after")), valeurs.toString());
        assertEquals(400, salles.lire(SALLES + "/_changes", "fatou").statut(), "kind est obligatoire");
        assertEquals(true, valeur(salles.lire("/api/meta/app", "fatou"), "entities.reservations:Salle.entityChanges"));
        assertEquals(null, valeur(salles.lire("/api/meta/app", "awa"), "entities.reservations:Salle.entityChanges"));
        assertEquals(403, salles.lire(SALLES + "/_changes", "awa", Map.of("kind", "deleted")).statut());
    }

    @Test
    void uneLigneSuitSaDemandeEtUneValeurTueNEstNullePart() {
        String id = (String) valeur(reussi(acces.appeler("POST", DEMANDES, "lea",
                Map.of("objet", "Siège adapté", "quantite", 1, "lignes", List.of(Map.of("designation", "Siège", "quantite", 1))))), "id");
        reussi(acces.appeler("PATCH", DEMANDES + "/" + id, "lea", Map.of("objet", "Siège médical")));
        Reponse lue = reussi(acces.lire(DEMANDES + "/" + id + "/_changes", "nora"));
        assertEquals(List.of("created acces:DemandeMateriel", "created acces:LigneMateriel", "updated acces:DemandeMateriel"),
                items(lue).stream().map(n -> valeur(n, "kind") + " " + valeur(n, "entity")).toList());
        assertEquals(id, valeur(lue, "items.1.parent.id"));
        assertEquals("[{name=objet, label=Objet, concealed=true}]", String.valueOf(valeur(lue, "items.2.values")));
        List<String> enBase = acces.lireEnBase("SELECT m::text FROM %s.defar_modification m", String.class);
        assertEquals(3, enBase.size());
        assertTrue(enBase.stream().noneMatch(l -> l.contains("Siège adapté") || l.contains("Siège médical")), enBase.toString());
    }

    @Test
    void unExportSInscritSansCeQuOnYCherchaitEtSeLitAvecLaReferenceDeSaRequete() {
        String ecran = "acces/" + acces.moteur.modele().ecrans().keySet().stream().filter(e -> e.contains("equipement") && e.endsWith("list")).findFirst().orElseThrow().split(":")[1];
        MDC.put(Probleme.CLE_DE_REQUETE, "0123456789abcdef");
        try {
            reussi(acces.lire("/api/screens/" + ecran + "/export", "nora", Map.of("format", "values", "q", "Perceuse")));
        } finally {
            MDC.remove(Probleme.CLE_DE_REQUETE);
        }
        Reponse lue = reussi(acces.lire(EQUIPEMENTS + "/_changes", "nora", Map.of("kind", "exported")));
        assertEquals(1, items(lue).size());
        assertEquals("1", String.valueOf(valeur(lue, "items.0.lines")));
        assertEquals(true, valeur(lue, "items.0.search"));
        assertEquals("0123456789abcdef", valeur(lue, "items.0.request"));
        assertFalse(Json.ecrire(lue.corps()).contains("Perceuse"));
        assertNull(((Map<?, ?>) items(lue).get(0)).get("record"));
        assertEquals(403, acces.lire(EQUIPEMENTS + "/_changes", "yann", Map.of("kind", "exported")).statut(), "un droit borné à son site n'ouvre pas le journal de tous");
    }

    /** J8 : un refus d'accès laisse une ligne au journal technique, sans valeur, et rien en base. */
    @Test
    void unRefusDAccesSeLitDansLeJournalTechnique() {
        Logger journal = (Logger) LoggerFactory.getLogger(Routeur.class);
        ListAppender<ILoggingEvent> lignes = new ListAppender<>();
        lignes.start();
        journal.addAppender(lignes);
        try {
            Map<?, ?> equipement = (Map<?, ?>) items(acces.lire(EQUIPEMENTS, "lea")).get(0);
            assertEquals(403, acces.appeler("PATCH", EQUIPEMENTS + "/" + equipement.get("id"), "lea", Map.of("libelle", "Texte confidentiel")).statut());
            assertEquals(404, acces.lire(EQUIPEMENTS + "/inconnu", "lea").statut());
        } finally {
            journal.detachAppender(lignes);
        }
        assertEquals(1, lignes.list.size());
        String ligne = lignes.list.get(0).getFormattedMessage();
        assertTrue(ligne.matches("Accès refusé à \\S+ : PATCH /api/data/acces/Equipement/[0-9a-f-]{36} \\(forbidden\\)"), ligne);
        assertFalse(ligne.contains("confidentiel"));
        assertEquals(List.of("utilisateur", "code"), lignes.list.get(0).getKeyValuePairs().stream().map(p -> p.key).toList());
        assertEquals(0, acces.lignes("defar_modification"));
    }

    /** gestion-salles dont les salles sont suivies, lues par le gestionnaire, et effacées pour de bon. */
    @SuppressWarnings("unchecked")
    private static Modele sallesSuivies() {
        try (InputStream flux = JournalALEssaiTest.class.getResourceAsStream("/defar/gestion-salles/modele.json")) {
            Map<String, Object> doc = (Map<String, Object>) SocleDeTest.modifiable(Json.lire(new String(flux.readAllBytes(), StandardCharsets.UTF_8)));
            doc.put("format", Modele.FORMAT_2);
            doc.put("capabilities", Arrays.asList("changes/1"));
            ((Map<String, Object>) valeur(doc, "entities.reservations:Salle.behaviors")).putAll(Map.of("history", true, "softDelete", false));
            ((Map<String, Object>) valeur(doc, "moduleRoles.reservations:gestionnaire.entities.reservations:Salle")).put("history", true);
            return ChargeurModele.charger(new ByteArrayInputStream(Json.ecrire(doc).getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Reponse reussi(Reponse r) {
        assertTrue(r.statut() < 300, () -> r.statut() + " " + Json.ecrire(r.corps()));
        return r;
    }
}
