package defar.socle.courriels;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;
import java.util.stream.Stream;

import javax.net.ssl.SSLContext;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;

import defar.socle.courriels.EnvoiSmtp.Issue;
import defar.socle.modele.Application;
import defar.socle.modele.Modeles;
import defar.socle.vecteurs.Vecteurs;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;

/** Message d'un courriel (vecteurs communs), réglages de l'exploitant et remise à un serveur SMTP local. */
class EnvoiSmtpTest {

    private static final Message MESSAGE = new Message("Réservation validée", "Étape « Chef ».\n\nOuvrir :\nhttps://salles.exemple.org/notifications/n1\n");

    @TempDir
    static Path dossier;
    private static SSLContext pourLocalhost;

    @BeforeAll
    static void certificat() throws Exception {
        pourLocalhost = ServeurSmtpDeTest.certificat(dossier, "localhost");
    }

    // ---------------------------------------------------------------- message

    @TestFactory
    Stream<DynamicTest> adresses() {
        return Vecteurs.lire("courriels.json", "adresses").stream()
                .map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> assertEquals(v.get("valable"), Message.adresseValable(v.get("valeur")))));
    }

    @TestFactory
    Stream<DynamicTest> messages() {
        Application base = Modeles.gestionSalles().app();
        return Vecteurs.lire("courriels.json", "messages").stream().map(v -> DynamicTest.dynamicTest((String) v.get("nom"), () -> {
            Map<?, ?> app = (Map<?, ?>) v.get("app");
            Map<?, ?> n = (Map<?, ?>) v.get("notification");
            boolean tu = app.get("email") instanceof Map<?, ?> email && "notice".equals(email.get("content"));
            Application application = new Application((String) app.get("name"), (String) app.get("label"), null, base.version(), base.langue(), base.fuseau(),
                    base.devise(), base.designSystem(), base.cible(), base.fournisseurIdentite(), base.utilisateurs(), base.revendicationRoles(), tu);
            Message m = Message.composer(application, (String) v.get("adressePublique"), (String) n.get("id"), (String) n.get("label"), (String) n.get("subject"),
                    (String) n.get("body"));
            assertEquals(v.get("attendu"), Map.of("subject", m.objet(), "text", m.texte()));
        }));
    }

    // ---------------------------------------------------------------- réglages

    private static Map<String, String> configuration(String... paires) {
        Map<String, String> c = new HashMap<>(Map.of("DEFAR_COURRIEL_SERVEUR", "localhost", "DEFAR_COURRIEL_EXPEDITEUR", "defar@exemple.org"));
        for (int i = 0; i < paires.length; i += 2) {
            c.put(paires[i], paires[i + 1]);
        }
        return c;
    }

    private static ReglagesCourriel reglages(int port, String... paires) {
        Map<String, String> c = configuration(paires);
        c.put("DEFAR_COURRIEL_PORT", String.valueOf(port));
        return ReglagesCourriel.lire(c::get, "https://salles.exemple.org");
    }

    @Test
    void reglagesParDefautEtRefus() {
        assertNull(ReglagesCourriel.lire(Map.<String, String>of()::get, null), "sans serveur, aucun envoi et aucun refus");
        ReglagesCourriel r = ReglagesCourriel.lire(configuration()::get, "https://salles.exemple.org");
        assertEquals("localhost:587 (starttls) 30", r + " " + r.debit());
        String[][] fautes = {
                {"DEFAR_COURRIEL_EXPEDITEUR", ""}, {"DEFAR_COURRIEL_EXPEDITEUR", "Salles <a@exemple.org>"}, {"DEFAR_COURRIEL_PORT", "0"},
                {"DEFAR_COURRIEL_PORT", "smtp"}, {"DEFAR_COURRIEL_CHIFFREMENT", "facultatif"}, {"DEFAR_COURRIEL_DEBIT", "0"},
                {"DEFAR_COURRIEL_DETOURNER_VERS", "a@x.org,b@x.org"}, {"DEFAR_COURRIEL_UTILISATEUR", "compte"}, {"DEFAR_COURRIEL_SERVEUR", "localhost\r"}};
        for (String[] f : fautes) {
            String message = assertThrows(IllegalStateException.class, () -> ReglagesCourriel.lire(configuration(f)::get, "https://salles.exemple.org")).getMessage();
            assertTrue(message.contains(f[0]), message);
        }
        String clair = assertThrows(IllegalStateException.class, () -> ReglagesCourriel.lire(configuration("DEFAR_COURRIEL_CHIFFREMENT", "aucun",
                "DEFAR_COURRIEL_UTILISATEUR", "compte", "DEFAR_COURRIEL_MOT_DE_PASSE", "s3cret")::get, "https://salles.exemple.org")).getMessage();
        assertTrue(clair.contains("en clair") && !clair.contains("s3cret"), clair);
        for (String adresse : new String[] {null, "", "salles.exemple.org", "ftp://salles.exemple.org"}) {
            assertTrue(assertThrows(IllegalStateException.class, () -> ReglagesCourriel.lire(configuration()::get, adresse)).getMessage().contains("DEFAR_ADRESSE_PUBLIQUE"));
        }
        assertThrows(IllegalStateException.class, () -> ReglagesCourriel.refuserALEssai(configuration()::get));
        assertDoesNotThrow(() -> ReglagesCourriel.refuserALEssai(Map.of("DEFAR_COURRIEL_SERVEUR", "")::get));
    }

    // ---------------------------------------------------------------- remise

    private static EnvoiSmtp.Resultat envoyer(ReglagesCourriel r) {
        return new EnvoiSmtp(r, "Gestion des salles", pourLocalhost.getSocketFactory()).envoyer("n1", "A001", "awa.diop@exemple.org", MESSAGE);
    }

    @Test
    void messageRemisParStarttlsAvecIdentification() throws Exception {
        try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest(pourLocalhost, false)) {
            assertEquals(new EnvoiSmtp.Resultat(Issue.ENVOYE, null),
                    envoyer(reglages(serveur.port(), "DEFAR_COURRIEL_UTILISATEUR", "compte", "DEFAR_COURRIEL_MOT_DE_PASSE", "s3cret")));
            ServeurSmtpDeTest.Recu recu = serveur.recus.get(0);
            assertTrue(recu.chiffre());
            assertTrue(serveur.commandes.indexOf("AUTH") > serveur.commandes.indexOf("STARTTLS"), "identification après le chiffrement");
            MimeMessage m = new MimeMessage(Session.getInstance(new Properties()), new ByteArrayInputStream(recu.brut().getBytes(StandardCharsets.UTF_8)));
            assertEquals("Réservation validée", m.getSubject());
            assertEquals(MESSAGE.texte(), String.valueOf(m.getContent()).replace("\r\n", "\n"));
            assertEquals("Gestion des salles <defar@exemple.org>", m.getFrom()[0].toString());
            assertEquals("awa.diop@exemple.org", m.getAllRecipients()[0].toString());
            assertEquals("<n1@exemple.org>", m.getMessageID());
            assertEquals("auto-generated", m.getHeader("Auto-Submitted", null));
            assertTrue(m.getContentType().startsWith("text/plain"), m.getContentType());
        }
    }

    @Test
    void messageRemisParTlsImpliciteEtDetourne() throws Exception {
        try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest(pourLocalhost, true)) {
            assertEquals(Issue.ENVOYE, envoyer(reglages(serveur.port(), "DEFAR_COURRIEL_CHIFFREMENT", "tls", "DEFAR_COURRIEL_DETOURNER_VERS", "recette@exemple.org")).issue());
            ServeurSmtpDeTest.Recu recu = serveur.recus.get(0);
            assertEquals("recette@exemple.org", recu.destinataire());
            assertFalse(recu.brut().contains("awa.diop"), "l'adresse du vrai destinataire n'y figure pas");
            MimeMessage m = new MimeMessage(Session.getInstance(new Properties()), new ByteArrayInputStream(recu.brut().getBytes(StandardCharsets.UTF_8)));
            assertTrue(String.valueOf(m.getContent()).startsWith("Courriel détourné, destiné à « A001 »."));
        }
    }

    @Test
    void starttlsRetireParLeServeurOuCertificatDUnAutreNom() throws Exception {
        try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest(pourLocalhost, false)) {
            serveur.starttls = false;
            assertEquals(Issue.SERVEUR, envoyer(reglages(serveur.port())).issue());
            assertFalse(serveur.commandes.contains("MAIL"), "rien n'est passé en clair");
        }
        SSLContext autre = ServeurSmtpDeTest.certificat(dossier, "autre.exemple.org");
        for (boolean implicite : new boolean[] {false, true}) {
            try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest(autre, implicite)) {
                ReglagesCourriel r = reglages(serveur.port(), "DEFAR_COURRIEL_CHIFFREMENT", implicite ? "tls" : "starttls");
                // L'autorité est reconnue : seul le nom du serveur est en cause.
                EnvoiSmtp.Resultat resultat = new EnvoiSmtp(r, "Salles", autre.getSocketFactory()).envoyer("n1", "A001", "awa.diop@exemple.org", MESSAGE);
                assertEquals(Issue.SERVEUR, resultat.issue());
                assertFalse(serveur.commandes.contains("MAIL"));
            }
        }
        // Certificat d'une autorité inconnue de la machine.
        try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest(pourLocalhost, false)) {
            assertEquals(Issue.SERVEUR, new EnvoiSmtp(reglages(serveur.port()), "Salles").envoyer("n1", "A001", "awa.diop@exemple.org", MESSAGE).issue());
        }
    }

    @Test
    void refusDuServeurSelonCeQuIlRefuse() throws Exception {
        try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest()) {
            ReglagesCourriel r = reglages(serveur.port(), "DEFAR_COURRIEL_CHIFFREMENT", "aucun");
            serveur.destinataire = "550 5.1.1 <awa.diop@exemple.org> inconnu";
            EnvoiSmtp.Resultat refuse = envoyer(r);
            assertEquals(Issue.REFUSE, refuse.issue());
            assertTrue(refuse.motif().contains("550") && !refuse.motif().contains("awa.diop"), refuse.motif());
            serveur.destinataire = "451 4.7.1 Réessayez";
            assertEquals(Issue.A_REPRENDRE, envoyer(r).issue());
            serveur.destinataire = "250 OK";
            serveur.contenu = "554 5.7.1 Message refusé";
            assertEquals(Issue.REFUSE, envoyer(r).issue());
            serveur.contenu = "452 4.3.1 Plus de place";
            assertEquals(Issue.A_REPRENDRE, envoyer(r).issue());
            serveur.contenu = "250 OK";
            serveur.expediteur = "550 5.7.60 Adresse d'envoi non permise";
            assertEquals(Issue.SERVEUR, envoyer(r).issue(), "réglage de l'exploitant : aucun message ne passerait, aucun n'est perdu");
            serveur.expediteur = "250 OK";
            assertEquals(Issue.ENVOYE, envoyer(r).issue());
            assertEquals(1, serveur.recus.size());
        }
        try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest(pourLocalhost, false)) {
            serveur.identification = "535 5.7.8 Identifiants refusés";
            assertEquals(Issue.SERVEUR, envoyer(reglages(serveur.port(), "DEFAR_COURRIEL_UTILISATEUR", "compte", "DEFAR_COURRIEL_MOT_DE_PASSE", "faux")).issue());
        }
        int ferme;
        try (ServeurSmtpDeTest serveur = new ServeurSmtpDeTest()) {
            ferme = serveur.port();
        }
        assertEquals(Issue.SERVEUR, envoyer(reglages(ferme)).issue(), "serveur injoignable");
    }
}
