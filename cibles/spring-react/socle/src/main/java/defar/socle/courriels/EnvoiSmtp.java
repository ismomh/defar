package defar.socle.courriels;

import java.io.UnsupportedEncodingException;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Properties;

import javax.net.ssl.SSLSocketFactory;

import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.eclipse.angus.mail.smtp.SMTPSendFailedException;
import org.eclipse.angus.mail.smtp.SMTPSenderFailedException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import jakarta.mail.MessagingException;
import jakarta.mail.Session;
import jakarta.mail.Transport;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;

/**
 * Remise d'un courriel au serveur SMTP de l'organisation (docs/conception-courriels.md, C6 et C7) : une connexion par
 * message, chiffrée, certificat et nom du serveur vérifiés, délais bornés à dix secondes.
 */
public final class EnvoiSmtp {

    /** Ce que la tentative a donné. */
    public enum Issue {
        /** Le serveur a pris le message. */
        ENVOYE,
        /** Le serveur refuse ce destinataire ou ce message pour de bon. */
        REFUSE,
        /** Refus provisoire de ce message : à reprendre. */
        A_REPRENDRE,
        /** Le serveur lui-même ne répond pas, refuse la connexion, l'identification ou l'adresse d'envoi : aucun message ne passerait. */
        SERVEUR
    }

    /** @param motif ce que le serveur a dit, abrégé et sans adresse ; {@code null} pour un message envoyé */
    public record Resultat(Issue issue, String motif) {
    }

    private static final Logger JOURNAL = LoggerFactory.getLogger(EnvoiSmtp.class);
    private static final String DELAI_MS = "10000";

    private final ReglagesCourriel reglages;
    private final String application;
    private final Session session;

    public EnvoiSmtp(ReglagesCourriel reglages, String application) {
        this(reglages, application, null);
    }

    /** @param autorites fabrique TLS qui reconnaît d'autres autorités que celles de la machine, ou {@code null} */
    EnvoiSmtp(ReglagesCourriel reglages, String application, SSLSocketFactory autorites) {
        this.reglages = reglages;
        this.application = Message.surUneLigne(application);
        Properties proprietes = proprietes(reglages);
        if (autorites != null) {
            proprietes.put("mail.smtp.ssl.socketFactory", autorites);
        }
        this.session = Session.getInstance(proprietes);
    }

    private static Properties proprietes(ReglagesCourriel r) {
        Properties p = new Properties();
        p.setProperty("mail.smtp.auth", String.valueOf(r.utilisateur() != null));
        // STARTTLS exigé : un serveur (ou un intermédiaire) qui le retire fait échouer l'envoi, jamais passer en clair.
        p.setProperty("mail.smtp.starttls.enable", String.valueOf(r.chiffrement().equals("starttls")));
        p.setProperty("mail.smtp.starttls.required", String.valueOf(r.chiffrement().equals("starttls")));
        p.setProperty("mail.smtp.ssl.enable", String.valueOf(r.chiffrement().equals("tls")));
        p.setProperty("mail.smtp.ssl.checkserveridentity", "true");
        p.setProperty("mail.smtp.ssl.protocols", "TLSv1.3 TLSv1.2");
        for (String delai : new String[] {"connectiontimeout", "timeout", "writetimeout"}) {
            p.setProperty("mail.smtp." + delai, DELAI_MS);
        }
        return p;
    }

    /**
     * Remet un message au serveur.
     *
     * @param id           identifiant fixe du courriel : un message reparti après un arrêt garde le même {@code Message-ID}
     * @param login        identifiant de connexion du destinataire, nommé si le message est détourné
     * @param destinataire adresse du destinataire
     */
    public Resultat envoyer(String id, String login, String destinataire, Message message) {
        MimeMessage courriel;
        Transport transport;
        try {
            courriel = courriel(id, login, destinataire, message);
            transport = session.getTransport("smtp");
        } catch (MessagingException e) {
            return new Resultat(Issue.REFUSE, motif(e)); // message impossible à écrire : le reprendre n'y changerait rien
        }
        try {
            transport.connect(reglages.serveur(), reglages.port(), reglages.utilisateur(), reglages.motDePasse());
        } catch (MessagingException e) {
            fermer(transport);
            return new Resultat(Issue.SERVEUR, motif(e));
        }
        try {
            transport.sendMessage(courriel, courriel.getAllRecipients());
            return new Resultat(Issue.ENVOYE, null);
        } catch (MessagingException e) {
            return refus(e);
        } finally {
            fermer(transport);
        }
    }

    /** Une fermeture en échec ne change pas l'issue : un message déjà pris par le serveur ne doit pas repartir. */
    private static void fermer(Transport transport) {
        try {
            transport.close();
        } catch (MessagingException e) {
            JOURNAL.debug("Fermeture de la connexion au serveur de courriel : {}", motif(e));
        }
    }

    private MimeMessage courriel(String id, String login, String destinataire, Message message) throws MessagingException {
        String expediteur = reglages.expediteur();
        MimeMessage courriel = new MimeMessage(session) {
            @Override
            protected void updateMessageID() throws MessagingException {
                setHeader("Message-ID", "<" + id + expediteur.substring(expediteur.indexOf('@')) + ">");
            }
        };
        try {
            courriel.setFrom(new InternetAddress(expediteur, application, StandardCharsets.UTF_8.name()));
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
        String detour = reglages.detournerVers();
        courriel.setRecipient(jakarta.mail.Message.RecipientType.TO, new InternetAddress(detour == null ? destinataire : detour, true));
        courriel.setSubject(message.objet(), StandardCharsets.UTF_8.name());
        courriel.setText(detour == null ? message.texte() : "Courriel détourné, destiné à « " + Message.surUneLigne(login) + " ».\n\n" + message.texte(),
                StandardCharsets.UTF_8.name());
        // RFC 3834 : un répondeur automatique ne répond pas à ce message.
        courriel.setHeader("Auto-Submitted", "auto-generated");
        courriel.setSentDate(new Date());
        courriel.saveChanges();
        return courriel;
    }

    /** Refus pendant la remise : du destinataire ou du contenu (5xx, définitif), de l'adresse d'envoi (réglage), ou provisoire. */
    private static Resultat refus(MessagingException e) {
        for (Exception cause = e; cause != null; cause = cause instanceof MessagingException m ? m.getNextException() : null) {
            if (cause instanceof SMTPSenderFailedException) {
                return new Resultat(Issue.SERVEUR, motif(cause));
            }
            int code = cause instanceof SMTPAddressFailedException a ? a.getReturnCode() : cause instanceof SMTPSendFailedException s ? s.getReturnCode() : -1;
            boolean precisee = cause instanceof MessagingException m && (m.getNextException() instanceof SMTPAddressFailedException
                    || m.getNextException() instanceof SMTPSenderFailedException);
            if (code > 0 && !precisee) {
                return new Resultat(code >= 500 ? Issue.REFUSE : Issue.A_REPRENDRE, motif(cause));
            }
        }
        return new Resultat(Issue.A_REPRENDRE, motif(e));
    }

    /** Message d'une erreur pour les journaux et la base : une ligne, 200 caractères au plus, aucune adresse. */
    static String motif(Exception e) {
        StringBuilder dit = new StringBuilder(String.valueOf(e.getMessage()));
        Throwable cause = e instanceof MessagingException m && m.getNextException() != null ? m.getNextException() : e.getCause();
        if (cause != null && cause.getMessage() != null && !dit.toString().contains(cause.getMessage())) {
            dit.append(" : ").append(cause.getMessage());
        }
        String motif = Message.surUneLigne(dit.toString()).replaceAll("[^\\s<>\"']*@[^\\s<>\"']*", "***");
        return motif.length() > 200 ? motif.substring(0, 199) + "…" : motif;
    }
}
