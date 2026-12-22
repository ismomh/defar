package defar.socle.courriels;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManagerFactory;

/**
 * Serveur SMTP minimal, sur la boucle locale, pour les tests : il garde les messages reçus et répond ce qu'on lui
 * demande ({@code STARTTLS} retiré, identification, expéditeur, destinataire ou contenu refusés, silence).
 */
public final class ServeurSmtpDeTest implements AutoCloseable {

    /** Message reçu : adresse d'enveloppe, texte brut (en-têtes compris), connexion chiffrée ou non. */
    public record Recu(String destinataire, String brut, boolean chiffre) {
    }

    public final List<Recu> recus = new CopyOnWriteArrayList<>();
    public final List<String> commandes = new CopyOnWriteArrayList<>();
    public volatile boolean starttls;
    public volatile String identification = "235 2.7.0 Accepted";
    public volatile String expediteur = "250 OK";
    public volatile String destinataire = "250 OK";
    public volatile String contenu = "250 OK";
    /** Exécuté quand le contenu est reçu, avant la réponse. */
    public volatile Runnable avantLaReponse = () -> { };

    private final ServerSocket ecoute;
    private final SSLContext tls;
    private final boolean tlsImplicite;

    public ServeurSmtpDeTest() throws IOException {
        this(null, false);
    }

    public ServeurSmtpDeTest(SSLContext tls, boolean tlsImplicite) throws IOException {
        this.tls = tls;
        this.tlsImplicite = tlsImplicite;
        this.starttls = tls != null && !tlsImplicite;
        this.ecoute = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        Thread.ofVirtual().start(() -> {
            while (!ecoute.isClosed()) {
                try {
                    Socket client = ecoute.accept();
                    Thread.ofVirtual().start(() -> servir(client));
                } catch (IOException e) {
                    return;
                }
            }
        });
    }

    public int port() {
        return ecoute.getLocalPort();
    }

    @Override
    public void close() throws IOException {
        ecoute.close();
    }

    /** Certificat autosigné pour un nom de machine, fait par {@code keytool}, reconnu par le contexte rendu. */
    public static SSLContext certificat(Path dossier, String nom) throws IOException, InterruptedException, GeneralSecurityException {
        Path magasin = Files.createTempDirectory(dossier, "tls").resolve("magasin.p12");
        Process keytool = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", "keytool").toString(), "-genkeypair", "-alias", "essai", "-keyalg", "EC",
                "-dname", "CN=" + nom, "-ext", "SAN=dns:" + nom, "-storetype", "PKCS12", "-keystore", magasin.toString(), "-storepass", "essai-essai")
                .redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
        if (!keytool.waitFor(30, TimeUnit.SECONDS) || keytool.exitValue() != 0) {
            throw new IOException("keytool n'a pas fait le certificat");
        }
        KeyStore cles = KeyStore.getInstance("PKCS12");
        try (InputStream flux = Files.newInputStream(magasin)) {
            cles.load(flux, "essai-essai".toCharArray());
        }
        KeyManagerFactory serveur = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        serveur.init(cles, "essai-essai".toCharArray());
        KeyStore connus = KeyStore.getInstance("PKCS12");
        connus.load(null, null);
        connus.setCertificateEntry("essai", cles.getCertificate("essai"));
        TrustManagerFactory client = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        client.init(connus);
        SSLContext contexte = SSLContext.getInstance("TLS");
        contexte.init(serveur.getKeyManagers(), client.getTrustManagers(), null);
        return contexte;
    }

    private Socket chiffrer(Socket socket) throws IOException {
        SSLSocket chiffre = (SSLSocket) tls.getSocketFactory().createSocket(socket, null, socket.getPort(), true);
        chiffre.setUseClientMode(false);
        chiffre.startHandshake();
        return chiffre;
    }

    private void servir(Socket connexion) {
        try (Socket brute = connexion) {
            Socket socket = tlsImplicite ? chiffrer(brute) : brute;
            BufferedReader lire = lecteur(socket);
            repondre(socket, "220 essai ESMTP");
            String vers = null;
            for (String ligne = lire.readLine(); ligne != null; ligne = lire.readLine()) {
                String commande = ligne.toUpperCase(java.util.Locale.ROOT);
                commandes.add(commande.split("[ :]")[0]);
                if (commande.startsWith("EHLO")) {
                    repondre(socket, "250-essai", starttls && !(socket instanceof SSLSocket) ? "250-STARTTLS" : "250-8BITMIME", "250 AUTH PLAIN LOGIN");
                } else if (commande.startsWith("STARTTLS")) {
                    repondre(socket, "220 Go");
                    socket = chiffrer(socket);
                    lire = lecteur(socket);
                } else if (commande.startsWith("AUTH")) {
                    repondre(socket, identification);
                } else if (commande.startsWith("MAIL")) {
                    repondre(socket, expediteur);
                } else if (commande.startsWith("RCPT")) {
                    vers = ligne.substring(ligne.indexOf('<') + 1, ligne.indexOf('>'));
                    repondre(socket, destinataire);
                } else if (commande.startsWith("DATA")) {
                    repondre(socket, "354 Go");
                    StringBuilder brut = new StringBuilder();
                    for (String l = lire.readLine(); l != null && !l.equals("."); l = lire.readLine()) {
                        brut.append(l).append("\r\n");
                    }
                    avantLaReponse.run();
                    if (contenu.startsWith("250")) {
                        recus.add(new Recu(vers, brut.toString(), socket instanceof SSLSocket));
                    }
                    repondre(socket, contenu);
                } else if (commande.startsWith("QUIT")) {
                    repondre(socket, "221 Bye");
                    return;
                } else {
                    repondre(socket, "250 OK");
                }
            }
        } catch (IOException e) {
            // Connexion coupée par le client ou par la fin du test.
        }
    }

    private static BufferedReader lecteur(Socket socket) throws IOException {
        return new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
    }

    private static void repondre(Socket socket, String... lignes) throws IOException {
        OutputStream sortie = socket.getOutputStream();
        sortie.write((String.join("\r\n", lignes) + "\r\n").getBytes(StandardCharsets.UTF_8));
        sortie.flush();
    }
}
