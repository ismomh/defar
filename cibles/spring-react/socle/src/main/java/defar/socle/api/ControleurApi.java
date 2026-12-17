package defar.socle.api;

import java.io.IOException;
import java.io.InputStream;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.Part;

import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import defar.socle.json.ErreurJson;
import defar.socle.json.Json;
import defar.socle.moteur.Probleme;

/**
 * Habillage HTTP de l'API ({@link Routeur}) : lit la requête (paramètres, corps JSON ou dépôt
 * {@code multipart/form-data}, utilisateur authentifié) et écrit la réponse, comme
 * {@code src/execution/serveur.js}. Sert aussi la sonde de santé.
 */
@RestController
public class ControleurApi {

    /** Taille maximale d'un corps de requête par défaut, comme le serveur de référence. */
    static final int TAILLE_MAXIMALE = 12 * 1024 * 1024;
    private static final String UTF8 = "; charset=utf-8";

    private final Routeur routeur;
    private final Authentification authentification;
    private final int tailleMaximale;

    public ControleurApi(Routeur routeur, Authentification authentification) {
        this(routeur, authentification, TAILLE_MAXIMALE);
    }

    /**
     * @param tailleMaximale taille maximale d'un corps de requête (ou d'une partie d'un dépôt), en octets ;
     *                       jamais moins que celle du serveur de référence
     */
    public ControleurApi(Routeur routeur, Authentification authentification, long tailleMaximale) {
        this.routeur = routeur;
        this.authentification = authentification;
        this.tailleMaximale = (int) Math.min(Integer.MAX_VALUE - 8, Math.max(TAILLE_MAXIMALE, tailleMaximale));
    }

    @GetMapping("/sante")
    public void sante(HttpServletResponse reponse) throws IOException {
        ecrire(reponse, 200, Reponse.JSON, Map.of("status", "UP"));
    }

    /**
     * Icône que les navigateurs demandent d'office (docs/contrat-api.md, « Fichiers de l'interface web ») :
     * celle de l'interface web si elle en fournit une ({@code classpath:/static/favicon.ico}), sinon {@code 204}
     * sans contenu, pour qu'une page n'affiche aucune erreur de ressource. Tout autre fichier absent reste
     * {@code 404} ({@link InterfaceWeb}).
     */
    @GetMapping("/favicon.ico")
    public void icone(HttpServletResponse reponse) throws IOException {
        ClassPathResource icone = new ClassPathResource(InterfaceWeb.DOSSIER + "favicon.ico");
        if (!icone.isReadable()) {
            reponse.setStatus(HttpServletResponse.SC_NO_CONTENT);
            return;
        }
        try (InputStream flux = icone.getInputStream()) {
            byte[] octets = flux.readAllBytes();
            reponse.setStatus(200);
            reponse.setContentType("image/x-icon");
            reponse.setContentLength(octets.length);
            reponse.getOutputStream().write(octets);
        }
    }

    @RequestMapping("/api/**")
    public void api(HttpServletRequest requete, HttpServletResponse reponse) throws IOException {
        Object corps;
        Map<String, String> parametres;
        try {
            corps = corps(requete);
            parametres = parametres(requete.getQueryString());
        } catch (Probleme probleme) {
            ecrire(reponse, probleme.statut(), Reponse.PROBLEME, probleme.enJson());
            return;
        }
        String chemin = requete.getRequestURI().substring(requete.getContextPath().length());
        Reponse resultat = routeur.traiter(new Routeur.Appel(requete.getMethod(), chemin, parametres, corps,
                authentification.identifiant(requete)));
        if (resultat.statut() == 401 && authentification.defi() != null) {
            reponse.setHeader(HttpHeaders.WWW_AUTHENTICATE, authentification.defi());
        }
        if (resultat.fichier() != null) {
            reponse.setStatus(resultat.statut());
            reponse.setContentType(resultat.type());
            if (resultat.cache() != null) {
                // Document à la demande (docs/contrat-api.md, « Documents ») : jamais gardé en cache.
                reponse.setHeader(HttpHeaders.CACHE_CONTROL, resultat.cache());
            }
            String nom = resultat.nom() == null ? "fichier" : resultat.nom();
            reponse.setHeader(HttpHeaders.CONTENT_DISPOSITION, "inline; filename*=UTF-8''" + URLEncoder.encode(nom, StandardCharsets.UTF_8).replace("+", "%20"));
            reponse.getOutputStream().write(resultat.fichier());
            return;
        }
        if (resultat.statut() == 204 || resultat.corps() == null) {
            reponse.setStatus(resultat.statut());
            return;
        }
        ecrire(reponse, resultat.statut(), resultat.type(), resultat.corps());
    }

    private static void ecrire(HttpServletResponse reponse, int statut, String type, Object corps) throws IOException {
        reponse.setStatus(statut);
        reponse.setContentType(type + UTF8);
        reponse.getOutputStream().write(Json.ecrire(corps).getBytes(StandardCharsets.UTF_8));
    }

    /**
     * Paramètres de l'adresse, comme {@code URLSearchParams} : « + » vaut une espace, et le dernier de
     * deux paramètres de même nom l'emporte.
     */
    static Map<String, String> parametres(String requete) {
        Map<String, String> parametres = new LinkedHashMap<>();
        if (requete == null || requete.isEmpty()) {
            return parametres;
        }
        for (String paire : requete.split("&")) {
            if (paire.isEmpty()) {
                continue;
            }
            int egal = paire.indexOf('=');
            String nom = egal < 0 ? paire : paire.substring(0, egal);
            String valeur = egal < 0 ? "" : paire.substring(egal + 1);
            try {
                parametres.put(URLDecoder.decode(nom, StandardCharsets.UTF_8), URLDecoder.decode(valeur, StandardCharsets.UTF_8));
            } catch (IllegalArgumentException e) {
                throw Probleme.mauvaiseRequete("paramètres de l'adresse illisibles");
            }
        }
        return parametres;
    }

    /**
     * Corps de la requête, lu avant toute résolution (docs/contrat-api.md, « Authentification ») : JSON lu,
     * dépôt de fichier, ou {@code null} (GET, HEAD, OPTIONS, corps vide). {@code DELETE} est lu aussi : il en
     * porte un, facultatif, pour les paramètres applicatifs ({@code { _version }}, docs/contrat-api.md). Un
     * corps fait de blancs n'est pas du JSON : {@code 400}.
     */
    private Object corps(HttpServletRequest requete) throws IOException {
        String methode = requete.getMethod().toUpperCase(Locale.ROOT);
        if (methode.equals("GET") || methode.equals("HEAD") || methode.equals("OPTIONS")) {
            return null;
        }
        String type = requete.getContentType() == null ? "" : requete.getContentType().toLowerCase(Locale.ROOT);
        if (type.startsWith("multipart/form-data")) {
            return depot(requete);
        }
        byte[] brut = lire(requete.getInputStream());
        if (brut.length == 0) {
            return null;
        }
        String texte = new String(brut, StandardCharsets.UTF_8);
        if (texte.isBlank()) {
            // Jackson lit un texte fait de blancs comme un document absent ; JSON.parse le refuse.
            throw Probleme.mauvaiseRequete("corps JSON illisible");
        }
        try {
            return Json.lire(texte);
        } catch (ErreurJson e) {
            throw Probleme.mauvaiseRequete("corps JSON illisible");
        }
    }

    /** L'échec du conteneur vient-il d'une limite de taille (FileSizeLimitExceeded, SizeLimitExceeded) ? */
    private static boolean tropVolumineux(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t.getClass().getSimpleName().contains("SizeLimitExceeded") || t.getClass().getSimpleName().contains("SizeException")) {
                return true;
            }
        }
        return false;
    }

    private byte[] lire(InputStream flux) throws IOException {
        byte[] brut = flux.readNBytes(tailleMaximale + 1);
        if (brut.length > tailleMaximale) {
            throw new Probleme(413, "bad-request", "corps trop volumineux");
        }
        return brut;
    }

    /**
     * Corps reçu en {@code multipart/form-data} : la reprise de données n'accepte que lui (un corps JSON de même forme
     * n'est pas un envoi de fichier).
     */
    static final class Depot extends LinkedHashMap<String, Object> {
        private static final long serialVersionUID = 1L;
    }

    /** Dépôt de fichier en {@code multipart/form-data} → {@code { name, contentType, content (base64), entity, attribute }}. */
    private Map<String, Object> depot(HttpServletRequest requete) throws IOException {
        Map<String, Object> champs = new Depot();
        try {
            for (Part partie : requete.getParts()) {
                if (partie.getName().equals("file") && partie.getSubmittedFileName() != null) {
                    champs.put("name", partie.getSubmittedFileName());
                    champs.put("contentType", partie.getContentType() == null ? "application/octet-stream" : partie.getContentType());
                    try (InputStream flux = partie.getInputStream()) {
                        champs.put("content", Base64.getEncoder().encodeToString(lire(flux)));
                    }
                } else {
                    try (InputStream flux = partie.getInputStream()) {
                        champs.put(partie.getName(), new String(lire(flux), StandardCharsets.UTF_8));
                    }
                }
            }
        } catch (ServletException | IllegalStateException e) {
            // Partie ou envoi plus gros que ce qu'admet le conteneur (MultipartConfigElement) : 413, comme un corps trop volumineux.
            if (tropVolumineux(e)) {
                throw new Probleme(413, "bad-request", "corps trop volumineux");
            }
            throw Probleme.mauvaiseRequete("dépôt de fichier illisible : " + e.getMessage());
        }
        return champs;
    }
}
